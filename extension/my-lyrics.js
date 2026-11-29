// Arrow Mode: ethereal, Apple Music-style synced lyrics for Spotify (Spicetify extension)
// Opens fullscreen from its own "Arrow Mode" button in the player bar. Spotify's own lyrics
// view is never modified. Settings are saved under "my-lyrics:settings".
//
// Visual Themes follow the same principle as Default: one source image drives everything.
//   Default   -> the album cover (blurred background, sampled glow).
//   Painted   -> the theme's painting (from arrow-art.js, built by build-arrow-art.sh). Its colours are
//                sampled for the glow and shimmer, and its own bright areas (lamps, fire, neon, moon, stars)
//                are extracted into soft light layers that breathe slowly.
// Every theme uses the same clean font and neutral glass controls; each has its own progress bar.

(async function MyLyrics() {
  // Wait until Spicetify has finished loading
  while (!(window.Spicetify && Spicetify.Player && Spicetify.Player.addEventListener && Spicetify.CosmosAsync)) {
    await new Promise((r) => setTimeout(r, 300));
  }
  // Spotify's player has no state until something has played, and these calls throw until then
  const safe = (fn, fallback) => { try { return fn() ?? fallback; } catch { return fallback; } };
  const isPlaying = () => safe(() => Spicetify.Player.isPlaying(), false);
  const getProgress = () => safe(() => Spicetify.Player.getProgress(), 0);
  const getDuration = () => safe(() => Spicetify.Player.getDuration(), 0);
  // Small deterministic random generator (stable textures from a seed)
  const seeded = (a) => () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const reducedMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  // ---------- Themes (single source of truth) ----------
  const TRISHUL =
    '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">' +
    '<path d="M12 3v18M7 5c0 4 2 6.5 5 6.5S17 9 17 5"/></g>' +
    '<path d="M12 1.5l-1.6 2.6h3.2zM6.2 3.6L7 6.2 8.4 4.4zM17.8 3.6L17 6.2 15.6 4.4z" fill="currentColor"/>' +
    '<path d="M9.6 14.2h4.8L12 16.4zM9.6 18.6h4.8L12 16.4z" fill="currentColor"/></svg>';
  // text: near-white lyric tint. glow/shimmer are sampled from the painting (fallbacks given).
  // fx: small canvas effects positioned on the painting (regions/emitters in ART_LAYOUT). Amounts follow the ambience slider.
  const THEMES = [
    { id: "default", label: "Default" },
    { id: "maryjane", label: "Mary Jane", text: "#f5ecdb", glow: "#e0a050", icon: TRISHUL,
      fx: { motes: { n: 14, rgb: "255,214,150", region: "rays", speed: 0.22 }, leaves: { n: 4, region: "canopy" }, smoke: { emit: "incense", rate: 2.6 }, jointSmoke: true } },
    { id: "lofi", label: "Lo-Fi", text: "#f7ecdc", glow: "#e3a76a",
      fx: { rain: { n: 40, region: "win" }, drops: { n: 8, region: "win" }, smoke: { emit: "steam", rate: 2.2 } } },
    { id: "neon", label: "Neon City", text: "#ecf7ff", glow: "#3fd6ff", fx: { rain: { n: 30 } } },
    { id: "cosmic", label: "Cosmic", text: "#efeffb", glow: "#9d8cff", shootingStars: true, fx: {} },
    { id: "zen", label: "Zen Night", text: "#f4f0e6", glow: "#f2b8c8",
      fx: { petals: { n: 9, region: "blossom" }, motes: { n: 9, rgb: "255,226,150", region: "ferns", speed: 0.1 } } },
  ];
  const THEME = Object.fromEntries(THEMES.map((t) => [t.id, t]));
  // Where things are on each painting, in % of the image (so they line up at any window size)
  const ART_LAYOUT = {
    maryjane: { emit: [["incense", 36, 64.5]], regions: [["rays", 2, 0, 40, 48], ["canopy", 0, 0, 45, 35]], lights: { th: 0.6, warm: [0.35, 0.8, 5.5], cool: [0.15, 0.4, 9] } },
    lofi: { emit: [["steam", 51, 66.5]], regions: [["win", 10, 2, 38, 68]], lights: { th: 0.58, warm: [0.35, 0.8, 7], cool: [0.3, 0.75, 6] } },
    neon: { emit: [], regions: [], lights: { th: 0.5, warm: [0.35, 0.75, 8], cool: [0.4, 0.85, 4.5] } },
    cosmic: { emit: [], regions: [], lights: { th: 0.5, warm: [0.3, 0.7, 9], cool: [0.3, 0.85, 6.5] } },
    zen: { emit: [], regions: [["blossom", 0, 0, 40, 45], ["ferns", 58, 55, 30, 30], ["pond", 16, 66, 38, 22]], lights: { th: 0.58, warm: [0.45, 0.9, 5], cool: [0.3, 0.6, 10] } },
  };
  const WATERMARK = [0.912, 0.844]; // the image generator's sparkle mark, covered on load
  const artFor = (id) => (window.ArrowArt && window.ArrowArt[id] && window.ArrowArt[id].background ? window.ArrowArt[id] : null);

  // ---------- Settings ----------
  const KEY = "my-lyrics:settings";
  const BG_STYLES = [
    ["moving", "Moving art"],
    ["still", "Still art"],
    ["aurora", "Aurora"],
    ["solid", "Solid color"],
    ["black", "Black"],
  ];
  const DEFAULTS = {
    focus: true,           // lyric display options: independent, combinable
    fill: false,
    three: false,
    fontSize: 44,
    showInfo: true,
    textColor: "#ffffff",
    shimmer: true,
    shimmerColor: "#c9a8ff",
    shimmerSpeed: 3.4,     // seconds per sweep (when not following the lyrics)
    shimmerSync: true,     // sweep across each line as it's sung
    glowStrength: 1,       // 0 = off, 2 = strong
    glowFromAlbum: true,
    glowColor: "#cdb8ff",
    bgStyle: "moving",
    bgBlur: 90,
    bgDim: 0.45,
    bgSpeed: 1,
    bgColor: "#1a1530",
    particles: 80,         // Default: floating lights. Painted themes: ambience amount. 0 = off
    theme: "default",
    artBlur: 5,            // painted themes: background blur (px)
    artDim: 0.42,          // painted themes: darkening (stronger behind the lyrics)
    artMotion: true,       // painted themes: slow camera drift + mouse parallax + breathing light
    eggs: true,            // easter eggs on/off
    vizSongs: [],          // songs (URIs) with the Visualizer switched on
    vizCoverOnly: false,   // Visualizer: hide the lyrics and put the cover dead centre
  };
  const settings = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    Object.assign(settings, saved);
    // Migrations from earlier versions
    const themeMap = { sadhu: "maryjane", cyberpunk: "neon", synthwave: "neon", gothic: "default", noir: "default" };
    if (saved.mode420 && !saved.theme) settings.theme = "maryjane";
    if (themeMap[settings.theme]) settings.theme = themeMap[settings.theme];
    if (saved.mode && saved.focus === undefined) {
      settings.focus = saved.mode === "focus";
      settings.fill = saved.mode === "fill";
      settings.three = saved.mode === "three";
    }
    if (saved.shimmerColor === "#ffd9f6") settings.shimmerColor = DEFAULTS.shimmerColor; // old default was too pale to see
    if (saved.partySongs && !saved.vizSongs) settings.vizSongs = saved.partySongs; // Party mode became the Visualizer
  } catch {}
  for (const k of ["mode420", "mode", "orbs", "partySongs"]) delete settings[k];
  if (!THEME[settings.theme]) settings.theme = "default";
  const save = () => localStorage.setItem(KEY, JSON.stringify(settings));

  // ---------- Styles ----------
  document.getElementById("my-lyrics-style")?.remove();
  const style = document.createElement("style");
  style.id = "my-lyrics-style";
  const chevron = 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6'><path d='M1 1l4 4 4-4' fill='none' stroke='white' stroke-width='1.5'/></svg>") + '")';
  style.textContent = `
#ml-pl-button{all:unset;cursor:pointer;display:inline-flex;align-items:center;height:26px;padding:0 11px;border-radius:999px;flex:none;margin:0 4px;
  font-size:11px;font-weight:700;letter-spacing:.02em;white-space:nowrap;color:var(--text-subdued,#b3b3b3);
  box-shadow:0 0 0 1px rgba(255,255,255,.25) inset;transition:color .15s,box-shadow .15s,transform .15s}
#ml-pl-button:hover{color:#fff;transform:scale(1.04);box-shadow:0 0 0 1px rgba(255,255,255,.6) inset}
#ml-pl-button.ml-on{color:#000;background:var(--text-bright-accent,#1ed760);box-shadow:0 0 12px rgba(30,215,96,.5)}

#ml-root{position:fixed;inset:0;z-index:9999;overflow:hidden;color:var(--ml-text);display:none;background:#0c0b12;user-select:none;
  --ml-glow:#cdb8ff;--c1:#6c5ce7;--c2:#e17aa8;--c3:#3fb6c9;--ml-art:none}
#ml-root.ml-show{display:block;animation:ml-in .6s ease}
@keyframes ml-in{from{opacity:0;transform:scale(1.02)}to{opacity:1;transform:none}}

/* ----- Default background: the album cover ----- */
.ml-bg,.ml-aura,.ml-shade{transition:opacity .9s ease,visibility 0s}
#ml-root[data-art="1"] :is(.ml-bg,.ml-aura,.ml-shade){opacity:0;visibility:hidden;transition:opacity .9s ease,visibility 0s .9s}
.ml-bg{position:absolute;inset:-6%;pointer-events:none}
.ml-blob{position:absolute;background-image:var(--ml-art);background-size:cover;background-position:center;
  filter:blur(var(--bg-blur,90px)) saturate(1.9);will-change:transform}
.ml-blob.a{left:-25%;top:-25%;width:150%;height:150%;opacity:.9;animation:ml-spin calc(70s / var(--bg-speed,1)) linear infinite}
.ml-blob.b{left:-20%;top:-45%;width:110%;height:110%;opacity:.55;mix-blend-mode:screen;animation:ml-spin calc(50s / var(--bg-speed,1)) linear infinite reverse}
.ml-blob.c{left:30%;top:35%;width:100%;height:100%;opacity:.6;animation:ml-drift calc(36s / var(--bg-speed,1)) ease-in-out infinite alternate}
@keyframes ml-spin{to{transform:rotate(360deg)}}
@keyframes ml-drift{0%{transform:translate(-15%,-10%) rotate(0deg) scale(1)}100%{transform:translate(-45%,-35%) rotate(140deg) scale(1.35)}}
#ml-root[data-bg="still"] .ml-blob{animation:none}
#ml-root[data-bg="aurora"] .ml-blob{background-size:100% 100%;filter:blur(var(--bg-blur,90px)) saturate(1.3)}
#ml-root[data-bg="aurora"] .ml-blob.a{background-image:radial-gradient(circle at 30% 35%,var(--c1),transparent 55%),radial-gradient(circle at 75% 70%,var(--c2),transparent 50%);opacity:.95}
#ml-root[data-bg="aurora"] .ml-blob.b{background-image:radial-gradient(ellipse at 50% 50%,var(--c3),transparent 60%);opacity:.7}
#ml-root[data-bg="aurora"] .ml-blob.c{background-image:radial-gradient(circle at 50% 50%,var(--c2),transparent 60%);opacity:.6}
#ml-root[data-art="0"][data-bg="solid"]{background:var(--bg-color)}
#ml-root[data-art="0"][data-bg="black"]{background:#040406}
#ml-root[data-bg="solid"] .ml-bg,#ml-root[data-bg="black"] .ml-bg{display:none}
.ml-aura{position:absolute;width:75vmax;height:75vmax;border-radius:50%;pointer-events:none;mix-blend-mode:screen;filter:blur(30px)}
.ml-aura.x{left:-25vmax;top:-30vmax;background:radial-gradient(circle,var(--ml-glow) 0%,transparent 62%);opacity:.28;
  animation:ml-float1 calc(30s / var(--bg-speed,1)) ease-in-out infinite alternate}
.ml-aura.y{right:-30vmax;bottom:-35vmax;background:radial-gradient(circle,#ffffff 0%,transparent 58%);opacity:.09;
  animation:ml-float2 calc(38s / var(--bg-speed,1)) ease-in-out infinite alternate}
@keyframes ml-float1{to{transform:translate(28vmax,22vmax) scale(1.2)}}
@keyframes ml-float2{to{transform:translate(-22vmax,-18vmax) scale(.85)}}
#ml-root[data-bg="still"] .ml-aura{animation:none}
.ml-shade{position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(ellipse at 60% 50%,rgba(0,0,0,calc(var(--bg-dim,.45) * .3)),rgba(0,0,0,calc(var(--bg-dim,.45) + .15)))}
#ml-root.ml-paused .ml-blob,#ml-root.ml-paused .ml-aura{animation-play-state:paused}
canvas.ml-fx{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;transition:opacity .9s ease}

/* ----- Painted theme scenes ----- */
.ml-scenes{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.ml-scene{position:absolute;inset:0;overflow:hidden;transition:opacity .9s ease}
.ml-scene.ml-entering,.ml-scene.ml-leaving{opacity:0}
.art-stage{position:absolute;left:50%;top:50%;width:max(106vw,calc(106vh * var(--ar,1.7917)));height:max(106vh,calc(106vw / var(--ar,1.7917)));transform:translate(-50%,-50%)}
.art-layer{position:absolute;inset:0;will-change:transform;transform:translate(calc(var(--mx,0) * -12px),calc(var(--my,0) * -8px))}
.art-kb{position:absolute;inset:0;will-change:transform;animation:art-kb 70s ease-in-out infinite alternate}
@keyframes art-kb{from{transform:scale(1.015) translate(0,0)}to{transform:scale(1.045) translate(-.6%,-.4%)}}
.art-kb > *{position:absolute}
.art-kb canvas{inset:0;width:100%;height:100%}
.art-bg{filter:blur(var(--art-blur,5px)) saturate(1.04);transform:scale(1.02);transition:filter .5s ease}
.art-light{mix-blend-mode:screen;transform:scale(1.02);filter:blur(calc(var(--art-blur,5px) + 4px));will-change:opacity;
  animation:art-breathe var(--t,6s) ease-in-out var(--d,0s) infinite alternate}
@keyframes art-breathe{from{opacity:var(--o1,.3)}to{opacity:var(--o2,.8)}}
.art-dim{position:absolute;inset:0;pointer-events:none;transition:background .5s ease;
  background:radial-gradient(ellipse 46% 58% at var(--lyr-x,60%) 50%,rgba(3,5,8,calc(var(--art-dim,.42) * 1.25)),rgba(3,5,8,calc(var(--art-dim,.42) * .6)) 72%,rgba(0,0,0,calc(var(--art-dim,.42) * .85)))}
#ml-root[data-info="0"] .art-dim{--lyr-x:50%}
#ml-root[data-art-motion="0"] :is(.art-kb,.art-light){animation:none}
/* Shooting star: big and slow enough to click (a wish happens only if you click it) */
.cs-shoot{position:absolute;width:30vmin;height:3px;border-radius:2px;opacity:0;pointer-events:none;
  background:linear-gradient(90deg,#fff 0,rgba(228,222,255,.9) 5%,rgba(185,172,255,.35) 42%,rgba(185,172,255,0));filter:drop-shadow(0 0 6px rgba(205,195,255,.8))}
.cs-shoot::before{content:"";position:absolute;left:-6px;top:50%;width:12px;height:12px;border-radius:50%;transform:translateY(-50%);
  background:radial-gradient(circle,#fff 0 30%,rgba(222,216,255,.75) 55%,transparent 72%);box-shadow:0 0 16px 6px rgba(210,200,255,.55)}
.cs-shoot.go{animation:cs-shoot 4.8s cubic-bezier(.35,.1,.6,.9)}
@keyframes cs-shoot{0%{opacity:0;transform:rotate(-25deg) translateX(0)}10%{opacity:1}85%{opacity:.95}100%{opacity:0;transform:rotate(-25deg) translateX(-62vmin)}}

/* ----- Toolbar and bottom controls: Default's neutral glass, in every theme ----- */
.ml-toolbar,.ml-controls{transition:opacity .4s;background:rgba(0,0,0,.22);backdrop-filter:blur(14px);box-shadow:0 0 0 1px rgba(255,255,255,.08) inset}
.ml-toolbar{position:absolute;top:18px;right:18px;z-index:4;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;align-items:center;padding:5px;
  border-radius:999px;max-width:calc(100% - 36px);box-sizing:border-box}
.ml-toolbar button,.ml-controls button,.ml-panel button{all:unset;cursor:pointer}
.ml-toolbar button{font-size:12px;font-weight:600;padding:6px 12px;border-radius:999px;color:rgba(255,255,255,.85);white-space:nowrap;transition:background .2s,color .2s}
.ml-toolbar button:hover{background:rgba(255,255,255,.14);color:#fff}
.ml-toolbar button.on{background:rgba(255,255,255,.92);color:#000;box-shadow:0 0 14px rgba(255,255,255,.4)}
.ml-toolbar .ml-chk{display:inline-flex;align-items:center;gap:6px}
.ml-toolbar .ml-chk::before{content:"";width:9px;height:9px;border-radius:3px;box-shadow:0 0 0 1.5px currentColor inset;flex:none}
.ml-toolbar .ml-chk.on::before{box-shadow:none;background:center/contain no-repeat
  ${'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent("<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 10 10'><rect width='10' height='10' rx='3' fill='#111'/><path d='M2.4 5.2l1.7 1.7 3.5-3.7' stroke='white' stroke-width='1.6' fill='none' stroke-linecap='round'/></svg>") + '")'}}
.ml-sep{width:1px;height:18px;background:rgba(255,255,255,.22);margin:0 4px}
.ml-select{all:unset;cursor:pointer;font-size:12px;font-weight:600;color:rgba(255,255,255,.9);padding:6px 28px 6px 12px;border-radius:999px;
  background:rgba(255,255,255,.08) ${chevron} no-repeat right 11px center;box-shadow:0 0 0 1px rgba(255,255,255,.14) inset;white-space:nowrap}
.ml-select:hover{background-color:rgba(255,255,255,.16)}
.ml-select option{background:#1b1824;color:#fff}
.ml-controls{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);z-index:3;display:flex;align-items:center;gap:12px;
  padding:8px 18px;border-radius:999px;width:min(620px,84%);box-sizing:border-box;color:#fff}
.ml-controls button{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;color:#fff;opacity:.85;flex:none}
.ml-controls button:hover{opacity:1;background:rgba(255,255,255,.12)}
.ml-controls button.ml-play{width:40px;height:40px;background:rgba(255,255,255,.92);color:#000;opacity:1;box-shadow:0 0 16px rgba(255,255,255,.4)}
.ml-controls button svg{width:16px;height:16px;fill:currentColor}
.ml-prog-thumb svg{display:block;width:100%;height:100%}
.ml-time{font-size:11px;opacity:.7;font-variant-numeric:tabular-nums;min-width:36px;text-align:center;flex:none}
#ml-root.ml-idle{cursor:none}
#ml-root.ml-idle .ml-toolbar,#ml-root.ml-idle .ml-controls{opacity:0;pointer-events:none}

/* ----- Progress bar: shared structure (Default look); themes restyle it below ----- */
.ml-prog{flex:1;height:24px;position:relative;cursor:pointer;--frac:0}
.ml-prog > div{position:absolute;pointer-events:none}
.ml-prog-track{left:0;right:0;top:50%;height:4px;transform:translateY(-50%);border-radius:2px;background:rgba(255,255,255,.2)}
.ml-prog-fill{left:0;top:50%;height:4px;width:calc(var(--frac) * 100%);transform:translateY(-50%);border-radius:2px;background:#fff;box-shadow:0 0 10px rgba(255,255,255,.8)}
.ml-prog-extra{inset:0}
.ml-prog-thumb{top:50%;left:calc(var(--frac) * 100%);width:10px;height:10px;transform:translate(-50%,-50%);border-radius:50%;background:#fff;opacity:0;transition:opacity .2s}
.ml-prog:hover .ml-prog-thumb{opacity:1}
#ml-root.ml-paused .ml-prog *,#ml-root.ml-paused .ml-prog *::before,#ml-root.ml-paused .ml-prog *::after{animation-play-state:paused}

/* Mary Jane: a joint burning from left to right; filter (crutch) fixed on the right */
#ml-root[data-theme="maryjane"] .ml-prog{--ex:calc(var(--frac) * (100% - 26px))}
#ml-root[data-theme="maryjane"] .ml-prog-track{height:1px;background:linear-gradient(90deg,rgba(210,200,180,.1),rgba(210,200,180,.22))}
#ml-root[data-theme="maryjane"] .ml-prog-fill{height:1.6px;width:var(--ex);border-radius:1px;box-shadow:none;
  background:repeating-linear-gradient(90deg,rgba(150,146,138,.5) 0 2px,transparent 2px 6px)}
#ml-root[data-theme="maryjane"] .ml-prog-thumb{display:none}
.mj-paper{position:absolute;top:50%;height:12px;left:var(--ex);right:26px;transform:translateY(-50%);overflow:hidden}
.mj-roll{position:absolute;right:0;top:0;bottom:0;width:calc(var(--pw,300px) - 26px);
  clip-path:polygon(0 6%,100% 20%,100% 80%,0 94%);
  background:linear-gradient(180deg,rgba(255,255,255,.55) 0,transparent 30%),
    repeating-linear-gradient(112deg,transparent 0 15px,rgba(140,124,96,.2) 15px 16px),
    linear-gradient(180deg,transparent 45%,rgba(104,124,74,.10) 62%,transparent 80%),
    linear-gradient(180deg,#fbf7ee 0%,#efe7d6 48%,#d2c7ae 100%)}
.mj-filter{position:absolute;top:50%;right:0;width:26px;height:7.6px;transform:translateY(-50%);border-radius:1px 2.5px 2.5px 1px;
  background:linear-gradient(180deg,rgba(255,255,255,.35),transparent 40%,rgba(0,0,0,.12)),repeating-linear-gradient(90deg,#e6d3ae 0 2px,#d3bc93 2px 3px);
  box-shadow:inset -2px 0 0 rgba(120,96,60,.35)}
.mj-tip{position:absolute;top:50%;left:var(--ex);width:0;height:calc(12px * (.88 - .3 * var(--frac)))}
.mj-ash{position:absolute;right:0;top:4%;bottom:4%;width:6px;border-radius:50% 0 0 50%;
  background:linear-gradient(90deg,rgba(110,106,100,0),#8d8a84 55%,#5d5a56)}
.mj-ember{position:absolute;left:-2px;top:0;bottom:0;width:5px;border-radius:45%;
  background:radial-gradient(ellipse at 40% 50%,#fff1c4 0,#ffb347 32%,#e2561c 68%,#5c1d08 100%);
  box-shadow:0 0 6px 2px rgba(255,138,46,.5),0 0 14px 4px rgba(255,96,30,.2);animation:mj-ember 3.2s ease-in-out infinite alternate}
.mj-char{position:absolute;left:3px;top:0;bottom:0;width:9px;background:linear-gradient(90deg,rgba(54,34,22,.85),rgba(120,84,48,.35) 55%,transparent);
  clip-path:polygon(0 6%,100% 12%,100% 88%,0 94%)}
.mj-tip > *{pointer-events:none}
.mj-tip{transform:translateY(-50%)}
@keyframes mj-ember{from{filter:brightness(.92)}to{filter:brightness(1.1)}}

/* Lo-Fi: a small vinyl record rolling along a warm line */
#ml-root[data-theme="lofi"] .ml-prog-track{height:2px;background:rgba(247,236,220,.22)}
#ml-root[data-theme="lofi"] .ml-prog-fill{height:2px;background:linear-gradient(90deg,rgba(214,164,112,.5),#f3d3a4);box-shadow:0 0 6px rgba(240,190,130,.35)}
#ml-root[data-theme="lofi"] .ml-prog-thumb{opacity:1;width:22px;height:22px;background:none;border-radius:50%}
.lf-vinyl{position:absolute;inset:0;border-radius:50%;will-change:transform;
  background:radial-gradient(circle,#2a1a12 0 6%,#e3ad72 6.5% 20%,#a9733f 20.5% 24%,#141114 24.5% 100%);
  box-shadow:0 2px 6px rgba(0,0,0,.55),inset 0 0 0 1px rgba(255,255,255,.07)}
.lf-vinyl::before{content:"";position:absolute;inset:0;border-radius:50%;background:repeating-radial-gradient(circle,rgba(255,255,255,.07) 0 .5px,transparent .5px 2px);
  -webkit-mask:radial-gradient(circle,transparent 0 26%,#000 27%);mask:radial-gradient(circle,transparent 0 26%,#000 27%)}
.lf-vinyl::after{content:"";position:absolute;left:50%;top:27%;width:2px;height:13%;transform:translateX(-50%);background:rgba(70,40,20,.75);border-radius:1px}
.lf-glare{position:absolute;inset:0;border-radius:50%;
  background:conic-gradient(from 30deg,transparent 0 25deg,rgba(255,255,255,.18) 40deg,transparent 55deg 205deg,rgba(255,255,255,.1) 220deg,transparent 235deg)}

/* Neon City: a small sports car driving along a night road */
#ml-root[data-theme="neon"] .ml-prog-track{height:8px;border-radius:2px;background:#0c0f1b;box-shadow:inset 0 0 0 1px rgba(80,220,255,.22),0 0 10px rgba(0,190,255,.1)}
#ml-root[data-theme="neon"] .ml-prog-track::after{content:"";position:absolute;left:3px;right:3px;top:50%;height:1px;transform:translateY(-50%);
  background:repeating-linear-gradient(90deg,rgba(255,255,255,.38) 0 7px,transparent 7px 16px);animation:nc-lane .9s linear infinite}
@keyframes nc-lane{to{background-position:-16px 0}}
#ml-root[data-theme="neon"] .ml-prog-fill{height:3px;border-radius:2px;background:linear-gradient(90deg,transparent,rgba(255,70,210,.22) 45%,rgba(60,220,255,.8));
  box-shadow:0 0 8px rgba(60,220,255,.45)}
#ml-root[data-theme="neon"] .ml-prog-thumb{opacity:1;width:60px;height:24px;background:none;border-radius:0;transform:translate(-64%,-72%);filter:drop-shadow(0 0 4px rgba(120,220,255,.35))}
.nc-car{display:block;overflow:visible}

/* Cosmic: a comet with a luminous trail */
#ml-root[data-theme="cosmic"] .ml-prog-track{height:1px;background:rgba(220,225,255,.18)}
#ml-root[data-theme="cosmic"] .ml-prog-track::after{content:"";position:absolute;left:0;right:0;top:-3px;height:7px;
  background:radial-gradient(circle,rgba(225,228,255,.55) 0 .7px,transparent 1.2px) 0 50%/23px 7px repeat-x}
#ml-root[data-theme="cosmic"] .ml-prog-fill{height:3px;border-radius:2px;box-shadow:none;filter:blur(.4px);
  background:linear-gradient(90deg,transparent 0,transparent calc(100% - 150px),rgba(140,120,255,.28) calc(100% - 80px),rgba(214,206,255,.75) calc(100% - 14px),rgba(255,255,255,.95))}
#ml-root[data-theme="cosmic"] .ml-prog-thumb{opacity:1;width:9px;height:9px;
  background:radial-gradient(circle,#fff 0 28%,#e2ddff 42%,rgba(160,140,255,.6) 64%,transparent 72%);
  box-shadow:0 0 9px 3px rgba(175,160,255,.5),0 0 22px 8px rgba(120,100,255,.18);animation:cs-head 5s ease-in-out infinite alternate}
@keyframes cs-head{from{filter:brightness(.95)}to{filter:brightness(1.12)}}

/* Zen Night: a meditating Buddha on a lotus, moving along a moonlit line */
#ml-root[data-theme="zen"] .ml-prog-track{height:1px;background:rgba(205,218,255,.3)}
#ml-root[data-theme="zen"] .ml-prog-fill{height:2px;background:linear-gradient(90deg,rgba(255,206,140,.15),rgba(255,214,150,.85));box-shadow:0 0 8px rgba(255,200,130,.3)}
#ml-root[data-theme="zen"] .ml-prog-thumb{opacity:1;width:24px;height:26px;background:none;border-radius:0;transform:translate(-50%,-74%)}
.zn-buddha{display:block;overflow:visible}

/* ----- Customize panel ----- */
.ml-panel{position:absolute;top:66px;right:18px;z-index:5;width:300px;max-height:calc(100% - 170px);overflow-y:auto;box-sizing:border-box;
  padding:0 16px 16px;border-radius:16px;color:#fff;font-size:13px;display:none;
  background:rgba(12,10,20,.6);backdrop-filter:blur(22px) saturate(1.3);box-shadow:0 0 0 1px rgba(255,255,255,.1) inset,0 20px 60px rgba(0,0,0,.4)}
#ml-root.ml-panel-open .ml-panel{display:block}
.ml-panel-head{display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;margin:0 -16px;padding:12px 16px 8px;z-index:1;font-weight:700;font-size:14px;
  background:rgba(22,19,32,.97)}
.ml-panel-head button{padding:2px 8px;border-radius:999px;opacity:.75}
.ml-panel-head button:hover{opacity:1;background:rgba(255,255,255,.12)}
.ml-sec{margin:14px 0 6px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.55}
.ml-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:5px 0}
.ml-row.ml-col{flex-direction:column;align-items:stretch;gap:4px}
.ml-hint{font-size:12px;line-height:1.4;opacity:.6}
.ml-top{display:flex;justify-content:space-between;gap:10px}
.ml-val{opacity:.6;font-variant-numeric:tabular-nums}
.ml-panel input[type=range]{width:100%;accent-color:#fff;margin:0;cursor:pointer}
.ml-panel input[type=color]{width:34px;height:22px;padding:0;border:none;border-radius:6px;background:none;cursor:pointer}
.ml-panel input[type=color]::-webkit-color-swatch-wrapper{padding:0}
.ml-panel input[type=color]::-webkit-color-swatch{border:1px solid rgba(255,255,255,.35);border-radius:6px}
.ml-panel .ml-switch{width:34px;height:20px;border-radius:999px;background:rgba(255,255,255,.22);position:relative;transition:background .2s;flex:none}
.ml-panel .ml-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .2s}
.ml-panel .ml-switch.on{background:rgba(255,255,255,.85)}
.ml-panel .ml-switch.on::after{transform:translateX(14px);background:#111}
.ml-chips{display:flex;flex-wrap:wrap;gap:6px}
.ml-chips button{font-size:12px;padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.1)}
.ml-chips button:hover{background:rgba(255,255,255,.18)}
.ml-chips button.on{background:rgba(255,255,255,.9);color:#000}
.ml-panel .ml-reset{display:block;margin-top:16px;text-align:center;padding:8px;border-radius:10px;background:rgba(255,255,255,.1);font-weight:600}
.ml-panel .ml-reset:hover{background:rgba(255,255,255,.18)}

/* ----- Layout ----- */
.ml-body{position:relative;z-index:2;height:100%;display:grid;grid-template-columns:minmax(200px,30%) 1fr;align-items:center;gap:64px;
  padding:72px 7% 96px;box-sizing:border-box}
#ml-root[data-info="0"] .ml-body{grid-template-columns:1fr}
#ml-root[data-info="0"] .ml-info{display:none}
#ml-root[data-info="0"] .ml-lyrics{width:min(1100px,100%);justify-self:center}
.ml-info{display:flex;flex-direction:column;gap:4px;max-width:420px;min-width:0}
.ml-cover{width:100%;aspect-ratio:1;border-radius:14px;object-fit:cover;margin-bottom:18px;background:rgba(255,255,255,.08);
  box-shadow:0 24px 70px rgba(0,0,0,.45),0 0 calc(50px * var(--glow-k,1)) color-mix(in srgb,var(--ml-glow) calc(45% * min(var(--glow-k,1),2)),transparent)}
.ml-title{font-size:24px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  text-shadow:0 0 calc(18px * var(--glow-k,1)) rgba(255,255,255,calc(.35 * min(var(--glow-k,1),2)))}
.ml-artist{font-size:17px;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* ----- Lyrics -----
   Each line: .ml-g (glow, its own layer, only fades) and .ml-t (text; carries shimmer and fill).
   Display options are independent flags on #ml-root: data-focus, data-fill, data-three (any combination).
     base   : current line bright, others dim
     focus  : others shrink slightly and fade/blur with distance
     three  : only previous/current/next are shown, centred (wins over focus for lines further away)
     fill   : current line fills left to right as it's sung (the text's base layer)
     shimmer: a coloured band of light sweeps across the current line (a layer above the base) */
.ml-lyrics{position:relative;height:100%;overflow:hidden;min-width:0;padding:0 48px;margin:0 -48px;
  -webkit-mask-image:linear-gradient(transparent,#000 18%,#000 82%,transparent);mask-image:linear-gradient(transparent,#000 18%,#000 82%,transparent)}
.ml-list{position:absolute;left:48px;right:48px;top:0;transition:transform .8s cubic-bezier(.22,.9,.3,1);will-change:transform}
.ml-line{position:relative;font-size:var(--ml-size,44px);font-weight:800;line-height:1.22;letter-spacing:-.01em;padding:calc(var(--ml-size,44px) * .28) 0;
  cursor:pointer;transform-origin:left center;opacity:.35;transition:opacity .6s ease,filter .6s ease,transform .6s ease;overflow-wrap:break-word}
.ml-g{position:absolute;inset:0;padding:inherit;color:transparent;pointer-events:none;opacity:0;transition:opacity .7s ease;will-change:opacity;
  text-shadow:0 0 calc(8px * var(--glow-k,1)) rgba(255,255,255,.5),0 0 calc(26px * var(--glow-k,1)) var(--ml-glow)}
.ml-line.active .ml-g{opacity:clamp(0,calc(var(--glow-k,1) * 4),1)}
.ml-t{position:relative}
.ml-line.active{opacity:1}
.ml-line:not(.active):hover{opacity:.75 !important;filter:none !important}
.ml-msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:600;opacity:.75;text-align:center;pointer-events:none}
.ml-msg:empty{display:none}
#ml-root .ml-line.active .ml-t{color:transparent;-webkit-background-clip:text;background-clip:text;background-repeat:no-repeat;
  --base:linear-gradient(var(--ml-text),var(--ml-text));
  background-image:var(--shine,linear-gradient(transparent,transparent)),var(--base);background-size:300% 100%,100% 100%;background-position:100% 0,0 0}
#ml-root[data-fill="1"] .ml-line.active .ml-t{
  --base:linear-gradient(90deg,var(--ml-text) var(--p,0%),color-mix(in srgb,var(--ml-text) 30%,transparent) calc(var(--p,0%) + 4%))}
#ml-root[data-shimmer="1"] .ml-line.active .ml-t{
  --shine:linear-gradient(100deg,transparent 0 40%,color-mix(in srgb,var(--shimmer-color) 55%,transparent) 45%,var(--shimmer-color) 49%,
    color-mix(in srgb,var(--shimmer-color) 40%,#fff) 50%,var(--shimmer-color) 51%,color-mix(in srgb,var(--shimmer-color) 55%,transparent) 55%,transparent 60% 100%);
  animation:ml-shimmer var(--shimmer-speed,3.4s) linear infinite}
@keyframes ml-shimmer{from{background-position:100% 0,0 0}to{background-position:0% 0,0 0}}
#ml-root[data-shimmer="1"][data-shimmer-sync="1"] .ml-line.active .ml-t{animation:none;background-position:calc(83% - var(--p,0%) * .66) 0,0 0;transition:background-position .25s linear}
/* focus */
#ml-root[data-focus="1"] .ml-line{transform:scale(.94)}
#ml-root[data-focus="1"] .ml-line.active{transform:scale(1)}
#ml-root[data-focus="1"] .ml-line[data-d="1"]:not(.active){opacity:.42;filter:blur(.7px)}
#ml-root[data-focus="1"] .ml-line[data-d="2"]{opacity:.3;filter:blur(1.6px)}
#ml-root[data-focus="1"] .ml-line[data-d="3"]{opacity:.22;filter:blur(2.6px)}
#ml-root[data-focus="1"] .ml-line[data-d="4"]{opacity:.15;filter:blur(3.6px)}
/* three lines (after focus, so it wins for lines further than one away) */
#ml-root[data-three="1"] .ml-line{text-align:center;transform-origin:center}
#ml-root[data-three="1"] .ml-line:is([data-d="2"],[data-d="3"],[data-d="4"]){opacity:0;visibility:hidden}
/* unsynced lyrics: plain scrollable list */
.ml-lyrics.ml-unsynced{overflow-y:auto;-webkit-mask-image:none;mask-image:none}
.ml-unsynced .ml-list{position:static;transform:none !important;padding:8vh 0}
#ml-root .ml-unsynced .ml-line{opacity:.9;visibility:visible;transform:none;filter:none;cursor:default;text-align:left}
.ml-note{font-size:14px;font-weight:600;opacity:.6;margin-bottom:24px}

/* ----- Wordmark ----- */
.ml-brand{position:absolute;top:22px;left:26px;z-index:3;display:flex;align-items:center;gap:8px;font-weight:800;font-size:15px;letter-spacing:.02em;
  color:#fff;opacity:.85;text-shadow:0 0 14px rgba(255,255,255,.4);pointer-events:none;transition:opacity .4s}
.ml-brand svg{width:18px;height:18px;flex:none}
#ml-root.ml-idle .ml-brand{opacity:.35}
@media (max-width:1100px){.ml-brand{display:none !important}}

/* ----- Top effects layer (above the controls) and easter eggs ----- */
canvas.ml-fx-top{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4}
#ml-root.ml-idle[data-theme="maryjane"] .ml-controls{opacity:.5}
.egg-whisper{position:absolute;left:50%;bottom:92px;transform:translateX(-50%);z-index:4;font-size:11px;font-weight:700;letter-spacing:.18em;text-transform:uppercase;
  color:#fff;opacity:0;pointer-events:none;text-shadow:0 0 12px var(--ml-glow);transition:opacity .8s ease;white-space:nowrap}
.egg-whisper.on{opacity:.65}
#ml-root[data-eggs="0"] :is(.egg-cat,.egg-flyer,.egg-sat,.egg-moonlight,.egg-lampoff){display:none !important}
/* Mary Jane */
.mj-ember{transition:transform .4s ease}
#ml-root.egg-flare .mj-ember{transform:scale(1.4);filter:brightness(1.8) saturate(1.2) !important}
#ml-root.egg-clock420 .art-light.warm{filter:blur(calc(var(--art-blur,5px) + 4px)) brightness(1.5)}
#ml-root.egg-clock420 .ml-brand::after{content:"· 4:20";margin-left:2px;opacity:.7}
.egg-om{position:absolute;left:62%;top:47%;transform:translate(-50%,-50%);font-size:74vmin;line-height:1;pointer-events:none;color:rgba(255,222,170,.035);
  text-shadow:0 0 50px rgba(255,196,110,.2),0 0 4px rgba(255,226,180,.12);animation:egg-om 9s ease-in-out forwards}
#ml-root[data-info="0"] .egg-om{left:50%}
@keyframes egg-om{0%{opacity:0;transform:translate(-50%,-50%) scale(.96)}30%{opacity:1}70%{opacity:.9}100%{opacity:0;transform:translate(-50%,-50%) scale(1.03)}}
/* Lo-Fi */
.egg-cat{display:none;overflow:visible}
#ml-root.egg-late .egg-cat{display:block}
.egg-tail{transform-box:fill-box;transform-origin:0% 100%;animation:mk-sway 3.8s ease-in-out infinite alternate;--a:9deg}
.egg-eyes{animation:egg-blink 7s steps(1) infinite}
@keyframes egg-blink{0%,93%,97%,100%{opacity:1}94%,96%{opacity:0}}
@keyframes mk-sway{from{transform:rotate(calc(-1 * var(--a,2deg)))}to{transform:rotate(var(--a,2deg))}}
.art-light.warm{transition:filter 1.6s ease}
.art-bg{transition:filter 1.6s ease}
.egg-moonlight,.egg-lampoff{opacity:0;transition:opacity 1.6s ease;pointer-events:none}
.egg-moonlight{inset:0;mix-blend-mode:soft-light;
  background:radial-gradient(ellipse 60% 75% at 28% 28%,rgba(150,180,255,.55),rgba(90,115,200,.3) 55%,rgba(40,55,120,.4))}
.egg-lampoff{left:52%;top:30%;width:44%;height:52%;mix-blend-mode:multiply;
  background:radial-gradient(ellipse 50% 50% at 40% 40%,rgba(20,22,48,.8),rgba(20,22,48,.35) 55%,transparent 75%)}
#ml-root.ml-paused[data-theme="lofi"][data-eggs="1"] :is(.egg-moonlight,.egg-lampoff){opacity:1}
#ml-root.ml-paused[data-theme="lofi"][data-eggs="1"] .art-light.warm{filter:blur(calc(var(--art-blur,5px) + 4px)) brightness(0)}
#ml-root.ml-paused[data-theme="lofi"][data-eggs="1"] .art-bg{filter:blur(var(--art-blur,5px)) saturate(.55) brightness(.66) hue-rotate(-8deg)}
.egg-flash{position:absolute;inset:0;mix-blend-mode:screen;opacity:0;pointer-events:none;
  background:radial-gradient(ellipse 80% 70% at 50% 25%,rgba(205,218,255,.65),rgba(170,190,255,.18) 55%,transparent 80%);animation:egg-flash 1.9s ease-out forwards}
@keyframes egg-flash{0%{opacity:0}5%{opacity:.4}12%{opacity:.08}20%{opacity:.28}45%,100%{opacity:0}}
/* Neon City */
.nc-beam{transform-box:fill-box;transform-origin:0 50%;transition:transform .2s ease,opacity .2s ease}
#ml-root.egg-flash-car .nc-beam{transform:scaleX(3.2) scaleY(1.6);opacity:1}
#ml-root[data-theme="neon"] .ml-prog-track,#ml-root[data-theme="neon"] .ml-prog-fill,#ml-root[data-theme="neon"] .ml-controls{transition:box-shadow .25s ease,background .25s ease}
#ml-root.egg-flash-car[data-theme="neon"] .ml-prog-track{box-shadow:inset 0 0 0 1px #c8fbff,0 0 18px 4px rgba(90,235,255,.9),0 0 46px 12px rgba(90,235,255,.4)}
#ml-root.egg-flash-car[data-theme="neon"] .ml-prog-fill{background:linear-gradient(90deg,rgba(90,235,255,.4),#eaffff);box-shadow:0 0 16px rgba(160,245,255,.95)}
#ml-root.egg-flash-car[data-theme="neon"] .ml-controls{box-shadow:0 0 0 1px rgba(140,240,255,.7) inset,0 0 34px rgba(80,230,255,.5)}
.nc-tail{transform-box:fill-box;transform-origin:center;transition:opacity .4s ease,transform .4s ease}
#ml-root.egg-brake .nc-tail{opacity:1;transform:scale(2.4)}
#ml-root.egg-brake[data-theme="neon"] .ml-prog-track{box-shadow:inset 0 0 0 1px rgba(255,90,110,.8),0 0 16px 3px rgba(255,40,70,.75),0 0 40px 10px rgba(255,40,70,.3)}
#ml-root.egg-brake[data-theme="neon"] .ml-prog-fill{background:linear-gradient(90deg,transparent,rgba(255,40,70,.45) 45%,#ff4a64);box-shadow:0 0 14px rgba(255,50,80,.85)}
#ml-root.egg-brake[data-theme="neon"] .ml-controls{box-shadow:0 0 0 1px rgba(255,90,110,.5) inset,0 0 30px rgba(255,40,70,.35)}
.nc-flame{display:none;transform-box:fill-box;transform-origin:100% 50%}
#ml-root.egg-nitro .nc-flame{display:inline;animation:nc-flame .08s linear infinite alternate}
@keyframes nc-flame{from{transform:scaleX(.7) scaleY(.85)}to{transform:scaleX(1.2) scaleY(1.05)}}
#ml-root.egg-nitro .ml-prog-thumb svg{animation:nc-shake .07s linear infinite alternate}
@keyframes nc-shake{from{transform:translate(0,-.7px)}to{transform:translate(.4px,.7px)}}
#ml-root.egg-nitro[data-theme="neon"] .ml-prog-track{box-shadow:inset 0 0 0 1px #ffb0ec,0 0 18px 4px rgba(255,80,210,.8),0 0 44px 12px rgba(255,120,60,.3)}
#ml-root.egg-nitro[data-theme="neon"] .ml-prog-track::after{animation-duration:.14s}
#ml-root.egg-nitro[data-theme="neon"] .ml-prog-fill{background:linear-gradient(90deg,transparent,rgba(255,130,40,.45) 35%,rgba(255,80,210,.85) 75%,#ffe0f6);box-shadow:0 0 16px rgba(255,90,210,.9)}
#ml-root.egg-nitro[data-theme="neon"] .ml-controls{box-shadow:0 0 0 1px rgba(255,140,230,.6) inset,0 0 36px rgba(255,80,210,.45)}
.egg-flyer{left:-6%;top:22%;width:3vmin;height:2px;border-radius:2px;opacity:0;background:linear-gradient(90deg,transparent,#ffd6a0);box-shadow:0 0 8px #ffb070;
  animation:egg-fly 80s linear infinite}
@keyframes egg-fly{0%,86%{transform:translateX(0);opacity:0}87%,99%{opacity:.9}100%{transform:translateX(115vw);opacity:0}}
/* Cosmic */
.egg-sat{left:-3%;top:16%;width:2px;height:2px;border-radius:50%;background:#fff;box-shadow:0 0 4px #fff;opacity:0;animation:egg-sat 140s linear infinite}
@keyframes egg-sat{0%,80%{transform:translate(0,0);opacity:0}81%,99%{opacity:.8}100%{transform:translate(108vw,6vh);opacity:0}}
.egg-ufo{position:absolute;top:13%;left:-8%;width:5.5vmin;opacity:.8;pointer-events:none;animation:egg-ufo 16s ease-in-out forwards}
@keyframes egg-ufo{0%{transform:translate(0,0)}35%{transform:translate(42vw,3vh)}55%{transform:translate(52vw,2vh)}100%{transform:translate(122vw,-3vh)}}
/* Zen */
.zb-halo{transform-box:fill-box;transform-origin:center;transition:transform 2.5s ease,opacity 2.5s ease}
#ml-root.egg-enlight .zb-halo{transform:scale(1.7)}
/* Every theme */
.ml-cover.egg-spin{animation:egg-spin 1.4s cubic-bezier(.3,.7,.2,1)}
@keyframes egg-spin{from{transform:perspective(900px) rotateY(0)}to{transform:perspective(900px) rotateY(360deg)}}

/* ----- Visualizer mode (per song): arc reactor + ring spectrum around the cover; drops hit hard ----- */
canvas.ml-viz{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;display:none}
#ml-root[data-viz="1"] canvas.ml-viz{display:block}
.viz-glow,.viz-flash{position:absolute;inset:0;pointer-events:none;display:none;mix-blend-mode:screen}
#ml-root[data-viz="1"] :is(.viz-glow,.viz-flash){display:block}
.viz-glow{z-index:1;opacity:calc(var(--energy,0) * .32 + var(--kick,0) * .14);
  background:radial-gradient(circle at var(--fx,30%) var(--fy,50%),var(--ml-glow),transparent 52%)}
.viz-flash{z-index:3;opacity:0;background:radial-gradient(circle at var(--fx,30%) var(--fy,50%),rgba(255,255,255,.95),color-mix(in srgb,var(--ml-glow) 60%,transparent) 32%,transparent 78%)}
.viz-flash.go{animation:viz-flash 1.2s ease-out}
@keyframes viz-flash{0%{opacity:0}5%{opacity:.9}100%{opacity:0}}
#ml-root[data-viz="1"] .ml-cover{border-radius:50%;transform:scale(calc(1 + var(--kick,0) * .035));
  box-shadow:0 0 0 2px rgba(255,255,255,.2),0 0 calc(24px + var(--energy,0) * 70px) color-mix(in srgb,var(--ml-glow) 70%,transparent)}
#ml-root[data-viz="1"] :is(.ml-body,.ml-scenes){transform:translate(var(--shx,0px),var(--shy,0px))}
#ml-root[data-viz="1"] .ml-line.active{transform:scale(calc(1 + var(--kick,0) * .03))}
/* Centred cover: songs without lyrics, or the Visualizer's "Cover only" */
.ml-lyrics{transition:opacity .8s ease}
#ml-root.ml-centered .ml-body{grid-template-columns:1fr;justify-items:center}
#ml-root.ml-centered .ml-lyrics{position:absolute;inset:0;opacity:0;pointer-events:none}
#ml-root.ml-centered .ml-info{display:flex !important;align-items:center;text-align:center;width:min(46vmin,470px);max-width:none;animation:ml-center-in .9s cubic-bezier(.22,.9,.3,1)}
#ml-root.ml-centered :is(.ml-title,.ml-artist){max-width:100%}
@keyframes ml-center-in{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:none}}
.ml-toolbar .ml-cover-btn{display:none}
#ml-root[data-viz="1"] .ml-toolbar .ml-cover-btn{display:inline-flex}
.ml-toolbar .ml-viz-btn.on{background:linear-gradient(90deg,#7ef3ff,#c8a6ff,#ff8fd8);color:#0b0a16;box-shadow:0 0 16px rgba(150,220,255,.6)}

/* ----- Easter egg guide (Customize panel) ----- */
.ml-guide{display:none;margin:6px 0 2px;padding:10px 12px;border-radius:10px;background:rgba(255,255,255,.06);font-size:12px;line-height:1.5}
.ml-guide.open{display:block}
.ml-guide h4{margin:10px 0 4px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;opacity:.75}
.ml-guide h4:first-child{margin-top:0}
.ml-guide h4.here::after{content:" · current";opacity:.6}
.ml-guide ul{margin:0;padding-left:16px}
.ml-guide li{margin:2px 0;opacity:.85}
.ml-guide b{font-weight:700;opacity:1}
.ml-panel .ml-guide-btn{display:block;text-align:center;padding:7px;border-radius:10px;background:rgba(255,255,255,.08);font-weight:600;font-size:12px;margin-top:4px}
.ml-panel .ml-guide-btn:hover{background:rgba(255,255,255,.16)}

@media (prefers-reduced-motion:reduce){
  #ml-root :is(.art-kb,.art-light,.ml-prog *,.ml-bg *,.ml-aura){animation:none !important}
}
`;
  document.head.appendChild(style);

  // ---------- Elements ----------
  const el = (tag, cls, parent) => {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (parent) parent.appendChild(e);
    return e;
  };
  const svg = (path) => `<svg viewBox="0 0 16 16"><path d="${path}"/></svg>`;
  const ICONS = {
    prev: svg("M3.3 1a.7.7 0 0 1 .7.7v5.15l9.95-5.744a.7.7 0 0 1 1.05.606v12.575a.7.7 0 0 1-1.05.607L4 9.149V14.3a.7.7 0 0 1-.7.7H1.7a.7.7 0 0 1-.7-.7V1.7a.7.7 0 0 1 .7-.7h1.6z"),
    next: svg("M12.7 1a.7.7 0 0 0-.7.7v5.15L2.05 1.107A.7.7 0 0 0 1 1.712v12.575a.7.7 0 0 0 1.05.607L12 9.149V14.3a.7.7 0 0 0 .7.7h1.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7h-1.6z"),
    play: svg("M3 1.713a.7.7 0 0 1 1.05-.607l10.89 6.288a.7.7 0 0 1 0 1.212L4.05 14.894A.7.7 0 0 1 3 14.288V1.713z"),
    pause: svg("M2.7 1a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7H2.7zm8 0a.7.7 0 0 0-.7.7v12.6a.7.7 0 0 0 .7.7h2.6a.7.7 0 0 0 .7-.7V1.7a.7.7 0 0 0-.7-.7h-2.6z"),
  };

  const root = el("div");
  root.id = "ml-root";
  const bg = el("div", "ml-bg", root);
  ["a", "b", "c"].forEach((k) => el("div", "ml-blob " + k, bg));
  el("div", "ml-aura x", root);
  el("div", "ml-aura y", root);
  const sceneHost = el("div", "ml-scenes", root);
  const canvas = el("canvas", "ml-fx", root);
  el("div", "ml-shade", root);
  const vizCanvas = el("canvas", "ml-viz", root); // visualizer: arc reactor + ring spectrum
  el("div", "viz-glow", root);
  el("div", "viz-flash", root);
  const brand = el("div", "ml-brand", root);

  // Toolbar: lyric display options are independent checkboxes
  const toolbar = el("div", "ml-toolbar", root);
  const displayToggles = [["focus", "Focus"], ["fill", "Fill"], ["three", "3 Lines"]].map(([key, label]) => {
    const b = el("button", "ml-chk", toolbar);
    b.textContent = label;
    b.title = label + " (combinable)";
    b.setAttribute("role", "checkbox");
    b.onclick = () => set(key, !settings[key]);
    return [key, b];
  });
  const vizBtn = el("button", "ml-viz-btn", toolbar);
  vizBtn.textContent = "◉ Visualizer";
  vizBtn.title = "NCS-style visualizer for this song (remembered per song)";
  vizBtn.setAttribute("role", "checkbox");
  vizBtn.onclick = () => toggleViz();
  const coverBtn = el("button", "ml-chk ml-cover-btn", toolbar);
  coverBtn.textContent = "Cover only";
  coverBtn.title = "Visualizer: hide the lyrics and put the album cover in the centre";
  coverBtn.setAttribute("role", "checkbox");
  coverBtn.onclick = () => set("vizCoverOnly", !settings.vizCoverOnly);
  el("div", "ml-sep", toolbar);
  const smaller = el("button", "", toolbar);
  smaller.textContent = "A−";
  smaller.title = "Smaller text";
  smaller.onclick = () => set("fontSize", Math.max(20, settings.fontSize - 4));
  const bigger = el("button", "", toolbar);
  bigger.textContent = "A+";
  bigger.title = "Bigger text";
  bigger.onclick = () => set("fontSize", Math.min(96, settings.fontSize + 4));
  el("div", "ml-sep", toolbar);
  const infoBtn = el("button", "", toolbar);
  infoBtn.onclick = () => set("showInfo", !settings.showInfo);
  const themeSelect = el("select", "ml-select", toolbar);
  themeSelect.title = "Visual Themes";
  for (const t of THEMES) {
    const o = el("option", "", themeSelect);
    o.value = t.id;
    o.textContent = t.label;
  }
  themeSelect.onchange = () => { set("theme", themeSelect.value); themeSelect.blur(); }; // give focus back so typed easter eggs work
  const customizeBtn = el("button", "", toolbar);
  customizeBtn.textContent = "Customize";
  customizeBtn.onclick = () => setPanel(!panelOpen);
  const fsBtn = el("button", "", toolbar);
  fsBtn.onclick = () => {
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else document.documentElement.requestFullscreen().catch(() => {});
  };
  const closeBtn = el("button", "", toolbar);
  closeBtn.textContent = "✕";
  closeBtn.title = "Close (Esc)";
  closeBtn.onclick = () => close();
  const syncFsLabel = () => { fsBtn.textContent = document.fullscreenElement ? "Exit full screen" : "Full screen"; };
  document.addEventListener("fullscreenchange", syncFsLabel);
  syncFsLabel();

  // ---------- Customize panel ----------
  const panel = el("div", "ml-panel", root);
  let panelOpen = false;
  const setPanel = (open) => {
    panelOpen = open;
    root.classList.toggle("ml-panel-open", open);
    customizeBtn.classList.toggle("on", open);
    wake();
  };
  {
    const head = el("div", "ml-panel-head", panel);
    el("span", "", head).textContent = "Customize";
    const x = el("button", "", head);
    x.textContent = "✕";
    x.title = "Close";
    x.onclick = () => setPanel(false);
  }
  const syncers = [];
  const rows = [];
  const set = (key, value) => { settings[key] = value; save(); applySettings(); };
  const section = (title) => { el("div", "ml-sec", panel).textContent = title; };
  const row = (label, when, col) => {
    const r = el("div", "ml-row" + (col ? " ml-col" : ""), panel);
    const top = col ? el("div", "ml-top", r) : r;
    el("span", "", top).textContent = label;
    if (when) rows.push([r, when]);
    return { r, top };
  };
  const hint = (text, when) => {
    const r = el("div", "ml-row ml-hint", panel);
    r.textContent = text;
    if (when) rows.push([r, when]);
  };
  const slider = (label, key, min, max, step, fmt, when) => {
    const { r, top } = row(label, when, true);
    const val = el("span", "ml-val", top);
    const inp = el("input", "", r);
    Object.assign(inp, { type: "range", min, max, step });
    inp.oninput = () => set(key, Number(inp.value));
    syncers.push(() => { inp.value = settings[key]; val.textContent = fmt(settings[key]); });
  };
  const color = (label, key, when) => {
    const { r } = row(label, when);
    const inp = el("input", "", r);
    inp.type = "color";
    inp.oninput = () => set(key, inp.value);
    syncers.push(() => { inp.value = settings[key]; });
  };
  const toggle = (label, key, when) => {
    const { r } = row(label, when);
    const sw = el("button", "ml-switch", r);
    sw.onclick = () => set(key, !settings[key]);
    syncers.push(() => sw.classList.toggle("on", !!settings[key]));
  };
  const chips = (label, key, options, when) => {
    const { r } = row(label, when, true);
    const wrap = el("div", "ml-chips", r);
    const btns = options.map(([id, text]) => {
      const b = el("button", "", wrap);
      b.textContent = text;
      b.onclick = () => set(key, id);
      return [id, b];
    });
    syncers.push(() => btns.forEach(([id, b]) => b.classList.toggle("on", settings[key] === id)));
  };
  const pct = (v) => Math.round(v * 100) + "%";
  const isDefault = () => settings.theme === "default";
  const painted = () => !isDefault() && !!artFor(settings.theme);
  const usesArt = () => ["moving", "still", "aurora"].includes(settings.bgStyle);

  hint("Visual Themes take their colours from their painting, like Default does from the album cover.", () => !isDefault());

  section("Shimmer");
  toggle("Shimmer on current line", "shimmer");
  color("Shimmer color", "shimmerColor", () => settings.shimmer && isDefault());
  toggle("Follow the lyrics", "shimmerSync", () => settings.shimmer);
  slider("Shimmer speed", "shimmerSpeed", 1, 8, 0.2, (v) => `${v.toFixed(1)}s per sweep`, () => settings.shimmer && !settings.shimmerSync);

  section("Glow");
  slider("Glow strength", "glowStrength", 0, 2, 0.05, pct);
  toggle("Glow color from album", "glowFromAlbum", isDefault);
  color("Glow color", "glowColor", () => isDefault() && !settings.glowFromAlbum);

  section("Lyrics");
  color("Text color", "textColor", isDefault);
  slider("Text size", "fontSize", 20, 96, 2, (v) => v + "px");

  section("Background");
  chips("Style", "bgStyle", BG_STYLES, isDefault);
  color("Background color", "bgColor", () => isDefault() && settings.bgStyle === "solid");
  slider("Blur", "bgBlur", 20, 160, 5, (v) => v + "px", () => isDefault() && usesArt());
  slider("Motion speed", "bgSpeed", 0.25, 3, 0.05, (v) => v.toFixed(2) + "×", () => isDefault() && settings.bgStyle !== "still" && settings.bgStyle !== "black");
  slider("Darkness", "bgDim", 0, 0.9, 0.05, pct, isDefault);
  slider("Background blur", "artBlur", 0, 20, 1, (v) => (v ? v + "px" : "Off"), painted);
  slider("Background darkness", "artDim", 0, 0.85, 0.01, pct, painted);
  toggle("Depth & motion", "artMotion", painted);

  section("Effects");
  slider("Floating lights & ambience", "particles", 0, 200, 5, (v) => (v ? String(v) : "Off"));

  section("Easter eggs");
  toggle("Easter eggs", "eggs");
  const guideBtn = el("button", "ml-guide-btn", panel);
  const guide = el("div", "ml-guide", panel);
  const syncGuideBtn = () => { guideBtn.textContent = guide.classList.contains("open") ? "Hide the secrets" : "Show all the secrets"; };
  guideBtn.onclick = () => { guide.classList.toggle("open"); renderGuide(); syncGuideBtn(); };
  syncGuideBtn();
  function renderGuide() {
    if (!guide.classList.contains("open")) return;
    // Current theme first, then everything else
    const order = EGG_GUIDE.slice().sort((a, b) => (b[0] === settings.theme) - (a[0] === settings.theme));
    guide.innerHTML = order.map(([id, title, items]) =>
      `<h4 class="${id === settings.theme ? "here" : ""}">${title}</h4><ul>${items.map((t) => `<li>${t}</li>`).join("")}</ul>`).join("");
  }
  syncers.push(() => renderGuide());

  const reset = el("button", "ml-reset", panel);
  reset.textContent = "Reset to defaults";
  reset.onclick = () => { Object.assign(settings, DEFAULTS); save(); applySettings(); };

  // Body
  const body = el("div", "ml-body", root);
  const info = el("div", "ml-info", body);
  const cover = el("img", "ml-cover", info);
  cover.alt = "";
  const titleEl = el("div", "ml-title", info);
  const artistEl = el("div", "ml-artist", info);
  const lyricsEl = el("div", "ml-lyrics", body);
  const listEl = el("div", "ml-list", lyricsEl);
  const msgEl = el("div", "ml-msg", lyricsEl);

  // Bottom controls
  const controls = el("div", "ml-controls", root);
  const prevBtn = el("button", "", controls);
  prevBtn.innerHTML = ICONS.prev;
  prevBtn.title = "Previous";
  prevBtn.onclick = () => Spicetify.Player.back();
  const playBtn = el("button", "ml-play", controls);
  playBtn.onclick = () => Spicetify.Player.togglePlay();
  const nextBtn = el("button", "", controls);
  nextBtn.innerHTML = ICONS.next;
  nextBtn.title = "Next";
  nextBtn.onclick = () => Spicetify.Player.next();
  const timeNow = el("div", "ml-time", controls);
  const prog = el("div", "ml-prog", controls);
  el("div", "ml-prog-track", prog);
  el("div", "ml-prog-fill", prog);
  const progExtra = el("div", "ml-prog-extra", prog);
  const progThumb = el("div", "ml-prog-thumb", prog);
  const timeEnd = el("div", "ml-time", controls);
  // Top effects layer: above the controls (joint smoke, smoke rings, sparks), and a whisper line for easter eggs
  const topCanvas = el("canvas", "ml-fx-top", root);
  const tctx = topCanvas.getContext("2d");
  const whisperEl = el("div", "egg-whisper", root);
  // The joint's filter sits past the end of the playable length, so seeking maps over the burnable part only
  const seekInset = () => (settings.theme === "maryjane" ? 26 : 0);
  prog.onclick = (e) => {
    const r = prog.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left) / (r.width - seekInset())));
    Spicetify.Player.seek(Math.max(2, Math.round(f * getDuration())));
  };
  const fmt = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };

  // ---------- Theme progress bars ----------
  const CAR =
    '<svg class="nc-car" viewBox="0 0 80 32" width="60" height="24"><defs>' +
    '<linearGradient id="mlnc-body" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#b48cff"/><stop offset=".35" stop-color="#6a45b0"/><stop offset=".75" stop-color="#2e1d55"/><stop offset="1" stop-color="#140c26"/></linearGradient>' +
    '<linearGradient id="mlnc-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#9ff3ff" stop-opacity=".7"/><stop offset=".4" stop-color="#1b2a44"/><stop offset="1" stop-color="#0a0f1e"/></linearGradient>' +
    '<linearGradient id="mlnc-beam" x1="0" x2="1"><stop offset="0" stop-color="#eaffff" stop-opacity=".55"/><stop offset="1" stop-color="#eaffff" stop-opacity="0"/></linearGradient>' +
    '<radialGradient id="mlnc-rim"><stop offset="0" stop-color="#d8dde8"/><stop offset=".6" stop-color="#6b7080"/><stop offset="1" stop-color="#2a2c34"/></radialGradient>' +
    '<linearGradient id="mlnc-flame" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fff3c4"/><stop offset=".25" stop-color="#ffab3d"/><stop offset=".6" stop-color="#ff4fd8"/><stop offset="1" stop-color="#5ad8ff" stop-opacity="0"/></linearGradient>' +
    '<filter id="mlnc-blur" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="1.6"/></filter></defs>' +
    '<g class="nc-flame"><path d="M5 16.6L-20 14.6Q-10 18.4 -22 21.6L5 20.4Z" fill="url(#mlnc-flame)"/><path d="M5 17.6L-8 17Q-3 18.6 -9 19.8L5 19.6Z" fill="#fffbe8"/></g>' +
    '<ellipse cx="40" cy="26.5" rx="33" ry="2.6" fill="#2fe0ff" opacity=".75" filter="url(#mlnc-blur)"/>' +
    '<path class="nc-beam" d="M76.5 15.5L100 11V22Z" fill="url(#mlnc-beam)"/>' +
    '<path d="M4 22L7.5 16.5Q13 13.4 24 12.4L34.5 7.2Q41 5 53 5.8L63 10.8Q73 11.8 76.5 15L77.6 20.4Q77.6 23.4 74.6 23.4H6.4Q4 23.4 4 22Z" fill="url(#mlnc-body)"/>' +
    '<path d="M34.8 8.6L41 6.6Q47 6.1 53 7L59.6 11.1L30.6 12.3Z" fill="url(#mlnc-glass)"/>' +
    '<path d="M8 17.6Q30 16 74 16.6" stroke="#ff52d9" stroke-width=".9" fill="none" opacity=".85"/>' +
    '<path d="M24 12.4Q44 10.6 63 10.8" stroke="rgba(255,255,255,.35)" stroke-width=".6" fill="none"/>' +
    '<rect x="74.4" y="14.6" width="3.2" height="2" rx=".8" fill="#f2ffff"/><rect x="4.2" y="16.4" width="3" height="2.2" rx=".8" fill="#ff3b6b"/>' +
    '<circle class="nc-tail" cx="5.6" cy="17.5" r="3" fill="#ff3b6b" opacity=".35" filter="url(#mlnc-blur)"/>' +
    '<circle cx="20" cy="23" r="5.2" fill="#07070b"/><circle cx="20" cy="23" r="2.8" fill="url(#mlnc-rim)"/>' +
    '<circle cx="62" cy="23" r="5.2" fill="#07070b"/><circle cx="62" cy="23" r="2.8" fill="url(#mlnc-rim)"/></svg>';
  const BUDDHA =
    '<svg class="zn-buddha" viewBox="0 0 40 44" width="24" height="26"><defs>' +
    '<radialGradient id="mlzb-halo"><stop offset="0" stop-color="rgba(255,222,160,.7)"/><stop offset=".6" stop-color="rgba(255,206,140,.18)"/><stop offset="1" stop-color="rgba(255,206,140,0)"/></radialGradient>' +
    '<linearGradient id="mlzb-bronze" x1=".2" y1="0" x2=".8" y2="1"><stop offset="0" stop-color="#f6d79a"/><stop offset=".45" stop-color="#c48d45"/><stop offset="1" stop-color="#6e4a1c"/></linearGradient>' +
    '<linearGradient id="mlzb-lotus" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7d6dc"/><stop offset="1" stop-color="#c78a96"/></linearGradient></defs>' +
    '<circle class="zb-halo" cx="20" cy="12" r="11" fill="url(#mlzb-halo)"/>' +
    '<g fill="url(#mlzb-lotus)" opacity=".95"><path d="M4 39Q8 34.5 13 38Q8.5 41.5 4 39Z"/><path d="M27 38Q32 34.5 36 39Q31.5 41.5 27 38Z"/>' +
    '<path d="M10 39Q15 33 20 38.4Q15 42 10 39Z"/><path d="M20 38.4Q25 33 30 39Q25 42 20 38.4Z"/><path d="M15 39.4Q20 34 25 39.4Q20 42.6 15 39.4Z"/></g>' +
    '<g fill="url(#mlzb-bronze)"><path d="M6.5 34Q20 28.6 33.5 34Q34.6 37 31.6 37.6H8.4Q5.4 37 6.5 34Z"/>' +
    '<path d="M15.4 16.8Q20 15.2 24.6 16.8Q28.4 18.4 29.2 23Q30.4 28.2 27.8 31H12.2Q9.6 28.2 10.8 23Q11.6 18.4 15.4 16.8Z"/>' +
    '<ellipse cx="20" cy="11.6" rx="4.3" ry="4.9"/><circle cx="20" cy="6.4" r="1.9"/><rect x="18.3" y="15" width="3.4" height="2.4" rx="1"/></g>' +
    '<ellipse cx="20" cy="29.6" rx="5.8" ry="2" fill="#e8bf78" opacity=".8"/>' +
    '<path d="M16.4 19Q18.8 24.6 17 30M23.6 19Q21.2 24.6 23 30" stroke="#7a5222" stroke-width=".55" fill="none" opacity=".55"/></svg>';

  let progW = 0, progBuiltKey = "", spinEls = [], progRect = null;
  function buildProgress() {
    const t = settings.theme;
    const key = t + "|" + progW;
    if (key === progBuiltKey) return;
    progBuiltKey = key;
    progExtra.textContent = "";
    progThumb.innerHTML = "";
    spinEls = [];
    if (t === "maryjane") {
      progExtra.innerHTML = '<div class="mj-paper"><div class="mj-roll"></div></div><div class="mj-filter"></div>' +
        '<div class="mj-tip"><div class="mj-ash"></div><div class="mj-char"></div><div class="mj-ember"></div></div>';
    } else if (t === "lofi") {
      progThumb.innerHTML = '<div class="lf-vinyl"></div><div class="lf-glare"></div>';
      spinEls = [progThumb.querySelector(".lf-vinyl")];
    } else if (t === "neon") {
      progThumb.innerHTML = CAR;
    } else if (t === "zen") {
      progThumb.innerHTML = BUDDHA;
    }
  }
  new ResizeObserver((entries) => {
    progW = Math.round(entries[0].contentRect.width);
    prog.style.setProperty("--pw", progW + "px");
    buildProgress();
    measureProg();
  }).observe(prog);
  function measureProg() {
    if (!visible) return;
    const rr = root.getBoundingClientRect(), b = prog.getBoundingClientRect();
    progRect = { x: b.left - rr.left, y: b.top - rr.top, w: b.width, h: b.height };
  }

  // ---------- Image analysis (shared by album covers and theme paintings) ----------
  // Picks three bright, colourful, different tones
  function paletteOf(source) {
    const c = document.createElement("canvas");
    c.width = c.height = 24;
    const g = c.getContext("2d", { willReadFrequently: true });
    g.drawImage(source, 0, 0, 24, 24);
    const d = g.getImageData(0, 0, 24, 24).data;
    const px = [];
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], gr = d[i + 1], b = d[i + 2];
      const max = Math.max(r, gr, b), min = Math.min(r, gr, b);
      const sat = max ? (max - min) / max : 0;
      let h = 0;
      if (max !== min) {
        if (max === r) h = ((gr - b) / (max - min)) % 6;
        else if (max === gr) h = (b - r) / (max - min) + 2;
        else h = (r - gr) / (max - min) + 4;
        h = (h * 60 + 360) % 360;
      }
      px.push({ rgb: [r, gr, b], h, score: sat * 1.4 + max / 255 });
    }
    px.sort((a, b) => b.score - a.score);
    const picks = [];
    for (const p of px) {
      if (picks.every((q) => Math.min(Math.abs(p.h - q.h), 360 - Math.abs(p.h - q.h)) > 35)) picks.push(p);
      if (picks.length === 3) break;
    }
    while (picks.length < 3) picks.push(px[picks.length] || px[0]);
    return picks.map((p) => p.rgb);
  }
  const lighten = (rgb, k) => "rgb(" + rgb.map((v) => Math.round(v + (255 - v) * k)).join(",") + ")";

  // Paintings: cover the generator watermark, sample the palette, and extract the painting's own lights
  // (warm: lamps, fire, sunset; cool: neon, moon, stars) into two layers that can breathe. Done once per theme.
  const artCache = {};
  function processArt(id) {
    if (artCache[id]) return artCache[id];
    artCache[id] = new Promise((resolve) => {
      const im = new Image();
      im.onload = () => {
        const w = im.naturalWidth, h = im.naturalHeight;
        const bgc = document.createElement("canvas");
        bgc.width = w;
        bgc.height = h;
        const g = bgc.getContext("2d", { willReadFrequently: true });
        g.drawImage(im, 0, 0);
        // Clone a nearby patch over the sparkle, with a feathered edge
        const r = Math.round(w * 0.03), cx = Math.round(w * WATERMARK[0]), cy = Math.round(h * WATERMARK[1]);
        const patch = document.createElement("canvas");
        patch.width = patch.height = r * 2;
        const pg = patch.getContext("2d");
        pg.drawImage(bgc, cx - r * 3.2, cy - r, r * 2, r * 2, 0, 0, r * 2, r * 2);
        pg.globalCompositeOperation = "destination-in";
        const fade = pg.createRadialGradient(r, r, r * 0.5, r, r, r);
        fade.addColorStop(0, "rgba(0,0,0,1)");
        fade.addColorStop(1, "rgba(0,0,0,0)");
        pg.fillStyle = fade;
        pg.fillRect(0, 0, r * 2, r * 2);
        g.drawImage(patch, cx - r, cy - r);

        const picks = paletteOf(bgc);
        // Light maps at half resolution (they are blurred anyway)
        const lw = Math.round(w / 2), lh = Math.round(h / 2);
        const half = document.createElement("canvas");
        half.width = lw;
        half.height = lh;
        const hg = half.getContext("2d", { willReadFrequently: true });
        hg.drawImage(bgc, 0, 0, lw, lh);
        const src = hg.getImageData(0, 0, lw, lh).data;
        const th = (ART_LAYOUT[id] && ART_LAYOUT[id].lights && ART_LAYOUT[id].lights.th) || 0.6;
        const mk = () => { const c = document.createElement("canvas"); c.width = lw; c.height = lh; return c; };
        const warmC = mk(), coolC = mk();
        const wd = warmC.getContext("2d").createImageData(lw, lh), cd = coolC.getContext("2d").createImageData(lw, lh);
        for (let i = 0; i < src.length; i += 4) {
          const R = src[i], G = src[i + 1], B = src[i + 2];
          const lum = (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
          const t = (lum - th) / (1 - th);
          if (t <= 0) continue;
          const a = Math.min(255, Math.round(255 * t * t * 1.6));
          const out = R - B > 12 ? wd.data : cd.data;
          out[i] = R; out[i + 1] = G; out[i + 2] = B; out[i + 3] = a;
        }
        warmC.getContext("2d").putImageData(wd, 0, 0);
        coolC.getContext("2d").putImageData(cd, 0, 0);
        resolve({ bg: bgc, warm: warmC, cool: coolC, ar: w / h, glow: lighten(picks[0], 0.3), shimmer: lighten(picks[0], 0.12) });
      };
      im.onerror = () => resolve(null);
      im.src = artFor(id).background;
    });
    return artCache[id];
  }
  const copyCanvas = (c, cls) => {
    const n = document.createElement("canvas");
    n.width = c.width;
    n.height = c.height;
    n.getContext("2d").drawImage(c, 0, 0);
    n.className = cls;
    return n;
  };

  // ---------- Build a theme's scene (crossfades from the previous one) ----------
  let builtTheme = null, sceneEl = null, shootEl = null, artStage = null, themeFxTimer = 0;
  const themeColors = {};
  function buildTheme(th) {
    builtTheme = th.id;
    sceneHost.querySelectorAll(".ml-scene.ml-leaving").forEach((n) => n.remove());
    if (sceneEl) {
      const old = sceneEl;
      old.classList.add("ml-leaving");
      setTimeout(() => old.remove(), 950);
    }
    sceneEl = null;
    shootEl = null;
    artStage = null;
    const art = th.id !== "default" && artFor(th.id);
    root.dataset.art = art ? "1" : "0";
    if (art) {
      const L = ART_LAYOUT[th.id] || { emit: [], regions: [], lights: {} };
      const scene = el("div", "ml-scene ml-entering", sceneHost);
      sceneEl = scene;
      let marks = "";
      for (const [type, x, y] of L.emit) marks += `<i data-fx-emit="${type}" style="left:${x}%;top:${y}%;width:2px;height:2px"></i>`;
      for (const [name, x, y, w, h] of L.regions) marks += `<div data-fx-region="${name}" style="left:${x}%;top:${y}%;width:${w}%;height:${h}%"></div>`;
      marks += EGG_SCENE[th.id] || "";
      scene.innerHTML = `<div class="art-stage"><div class="art-layer"><div class="art-kb">${marks}</div></div></div><div class="art-dim"></div>` +
        (th.shootingStars ? '<div class="cs-shoot"></div>' : "");
      artStage = scene.querySelector(".art-stage");
      shootEl = scene.querySelector(".cs-shoot");
      processArt(th.id).then((a) => {
        if (!a || sceneEl !== scene) return;
        themeColors[th.id] = { glow: a.glow, shimmer: a.shimmer };
        artStage.style.setProperty("--ar", a.ar.toFixed(4));
        const kb = scene.querySelector(".art-kb");
        const lights = L.lights || {};
        const bgC = copyCanvas(a.bg, "art-bg");
        kb.prepend(bgC);
        [["warm", a.warm], ["cool", a.cool]].forEach(([k, c], i) => {
          const n = copyCanvas(c, "art-light " + k);
          const [o1, o2, t] = lights[k] || [0.3, 0.7, 7];
          n.style.cssText = `--o1:${o1};--o2:${o2};--t:${t}s;--d:-${i * 2.3}s`;
          bgC.after(n);
        });
        applySettings(); // picks up the sampled colours
        scene.classList.remove("ml-entering");
        clearTimeout(themeFxTimer);
        themeFxTimer = setTimeout(() => { measureScene(); fxReset(); canvas.style.opacity = "1"; }, 200);
      });
    }
    brand.innerHTML = (th.icon || "") + "<span>Arrow Mode</span>";
    shootIn = 10 + Math.random() * 10;
    progBuiltKey = "";
    buildProgress();
    canvas.style.opacity = "0";
    clearTimeout(themeFxTimer);
    themeFxTimer = setTimeout(() => { measureScene(); fxReset(); canvas.style.opacity = "1"; }, 450);
  }

  let albumGlow = null;
  function applySettings() {
    const s = settings;
    const th = THEME[s.theme] || THEME.default;
    const isDef = th.id === "default";
    root.dataset.focus = s.focus ? "1" : "0";
    root.dataset.fill = s.fill ? "1" : "0";
    root.dataset.three = s.three ? "1" : "0";
    root.dataset.info = s.showInfo ? "1" : "0";
    root.dataset.shimmer = s.shimmer ? "1" : "0";
    root.dataset.shimmerSync = s.shimmerSync ? "1" : "0";
    root.dataset.bg = s.bgStyle;
    root.dataset.theme = th.id;
    root.dataset.artMotion = s.artMotion && !reducedMotion.matches ? "1" : "0";
    root.dataset.eggs = s.eggs ? "1" : "0";
    if (builtTheme !== th.id) buildTheme(th);
    const tc = themeColors[th.id] || {};
    const v = (k, val) => root.style.setProperty(k, val);
    v("--ml-size", s.fontSize + "px");
    v("--ml-text", isDef ? s.textColor : th.text);
    v("--shimmer-color", isDef ? s.shimmerColor : tc.shimmer || th.glow);
    v("--shimmer-speed", s.shimmerSpeed + "s");
    v("--glow-k", s.glowStrength * (isDef ? 1 : 0.8));
    v("--ml-glow", isDef ? (s.glowFromAlbum && albumGlow ? albumGlow : s.glowColor) : tc.glow || th.glow);
    v("--bg-blur", s.bgBlur + "px");
    v("--bg-dim", s.bgDim);
    v("--bg-speed", s.bgSpeed);
    v("--bg-color", s.bgColor);
    v("--art-blur", s.artBlur + "px");
    v("--art-dim", s.artDim);
    displayToggles.forEach(([k, b]) => { b.classList.toggle("on", !!s[k]); b.setAttribute("aria-checked", s[k] ? "true" : "false"); });
    infoBtn.textContent = s.showInfo ? "Lyrics only" : "Show info";
    infoBtn.title = s.showInfo ? "Hide album art and song info" : "Show album art and song info";
    themeSelect.value = th.id;
    syncViz();
    syncers.forEach((f) => f());
    rows.forEach(([r, when]) => (r.style.display = when() ? "" : "none"));
    fxReset();
    requestAnimationFrame(() => update(true));
  }

  // ---------- Lyrics ----------
  let lines = [];
  let synced = false;
  let active = -2;
  let curUri = null;
  let visible = false;
  let raf = 0;
  const lyricsCache = new Map();

  const imageUrl = (meta) => {
    const u = meta && (meta.image_xlarge_url || meta.image_large_url || meta.image_url);
    if (!u) return "";
    return u.startsWith("spotify:image:") ? "https://i.scdn.co/image/" + u.slice(14) : u;
  };

  async function fetchLyrics(uri) {
    if (lyricsCache.has(uri)) return lyricsCache.get(uri);
    const id = uri.split(":")[2];
    try {
      const res = await Spicetify.CosmosAsync.get(
        `https://spclient.wg.spotify.com/color-lyrics/v2/track/${id}?format=json&vocalRemoval=false&market=from_token`
      );
      const ly = res && res.lyrics;
      const out = ly && ly.lines && ly.lines.length
        ? { synced: ly.syncType === "LINE_SYNCED", lines: ly.lines.map((l) => ({ t: Number(l.startTimeMs) || 0, text: (l.words || "").trim() })) }
        : { none: true };
      lyricsCache.set(uri, out);
      return out;
    } catch {
      return { none: true };
    }
  }

  // Songs without lyrics: say so for a moment, then let the message fade and bring the cover to the centre
  let noLyrics = false, noLyricsTimer = 0;
  function noLyricsSoon(uri) {
    clearTimeout(noLyricsTimer);
    noLyricsTimer = setTimeout(() => { if (uri === curUri) { noLyrics = true; updateCentered(); } }, 2600);
  }
  function updateCentered() {
    const on = noLyrics || (root.dataset.viz === "1" && settings.vizCoverOnly);
    if (on === root.classList.contains("ml-centered")) return;
    root.classList.toggle("ml-centered", on);
    // the reactor follows the cover to its new spot
    setTimeout(measureViz, 60);
    setTimeout(measureViz, 950);
    requestAnimationFrame(() => center());
  }
  function clearLines() {
    clearTimeout(noLyricsTimer);
    lines = [];
    active = -2;
    listEl.textContent = "";
    listEl.style.transform = "";
    lyricsEl.classList.remove("ml-unsynced");
    lastEggLine = -1;
  }

  async function loadTrack() {
    const item = Spicetify.Player.data && Spicetify.Player.data.item;
    if (!item) { curUri = null; clearLines(); msgEl.textContent = "Nothing is playing"; noLyricsSoon(null); return; }
    if (item.uri === curUri) return;
    const uri = (curUri = item.uri);
    const meta = item.metadata || {};
    const img = imageUrl(meta) || (item.images && item.images[0] && item.images[0].url) || "";
    root.style.setProperty("--ml-art", img ? `url("${img}")` : "none");
    cover.src = img;
    cover.style.visibility = img ? "visible" : "hidden";
    titleEl.textContent = meta.title || item.name || "";
    artistEl.textContent = meta.artist_name || (item.artists || []).map((a) => a.name).join(", ");
    loadAlbumColors(uri, img);
    syncViz();

    clearLines();
    if (!uri.startsWith("spotify:track:")) { msgEl.textContent = "No lyrics for this"; noLyricsSoon(uri); return; }
    msgEl.textContent = "Loading lyrics…";
    const res = await fetchLyrics(uri);
    if (uri !== curUri) return;
    if (res.none) { msgEl.textContent = "No lyrics for this song"; noLyricsSoon(uri); return; }

    msgEl.textContent = "";
    if (noLyrics) { noLyrics = false; updateCentered(); } // this song has lyrics: bring them back
    synced = res.synced;
    lyricsEl.classList.toggle("ml-unsynced", !synced);
    if (!synced) el("div", "ml-note", listEl).textContent = "These lyrics aren't synced to the song";
    lines = res.lines.map((l) => {
      const line = el("div", "ml-line", listEl);
      const glow = el("span", "ml-g", line);
      const txt = el("span", "ml-t", line);
      glow.setAttribute("aria-hidden", "true");
      glow.textContent = txt.textContent = l.text || "♪";
      if (synced) line.onclick = () => Spicetify.Player.seek(l.t > 1 ? l.t : 0);
      return { ...l, el: line, txt, lastP: -1 };
    });
    lyricsEl.scrollTop = 0;
    requestAnimationFrame(() => update(true));
  }

  function findActive(pos) {
    let lo = 0, hi = lines.length - 1, ans = -1;
    while (lo <= hi) {
      const m = (lo + hi) >> 1;
      if (lines[m].t <= pos) { ans = m; lo = m + 1; } else hi = m - 1;
    }
    return ans;
  }

  function center() {
    const l = lines[Math.max(active, 0)];
    if (!l) return;
    const y = lyricsEl.clientHeight / 2 - (l.el.offsetTop + l.el.offsetHeight / 2);
    listEl.style.transform = `translateY(${y}px)`;
  }

  function applyActive() {
    const c = Math.max(active, 0);
    lines.forEach((l, i) => {
      const d = Math.abs(i - c);
      l.el.dataset.d = d > 4 ? 4 : d;
      l.el.classList.toggle("active", i === active);
    });
    center();
    if (active >= 0) lyricEgg(active);
  }

  function update(force, pos = getProgress()) {
    if (!synced || !lines.length) return;
    pos += 150;
    const idx = findActive(pos);
    if (idx !== active || force) { active = idx; applyActive(); }
    if ((settings.fill || (settings.shimmer && settings.shimmerSync)) && idx >= 0) {
      const l = lines[idx];
      const next = lines[idx + 1];
      const dur = Math.max(300, Math.min(next ? next.t - l.t : 4000, l.text.length * 110 + 900));
      const p = Math.round(Math.max(0, Math.min(1, (pos - l.t) / dur)) * 250) / 2.5;
      if (p !== l.lastP) { l.lastP = p; l.txt.style.setProperty("--p", p + "%"); }
    }
  }

  // ---------- Album colours (Default) ----------
  function loadAlbumColors(uri, img) {
    if (!img) return;
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      if (uri !== curUri) return;
      try {
        const picks = paletteOf(im);
        root.style.setProperty("--c1", lighten(picks[0], 0.1));
        root.style.setProperty("--c2", lighten(picks[1], 0.1));
        root.style.setProperty("--c3", lighten(picks[2], 0.1));
        albumGlow = lighten(picks[0], 0.35);
        if (settings.glowFromAlbum && settings.theme === "default") root.style.setProperty("--ml-glow", albumGlow);
      } catch {}
    };
    im.src = img;
  }

  // ---------- FX: one canvas, driven by the main loop ----------
  const ctx = canvas.getContext("2d");
  const makeSprite = (inner, mid) => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const sg = c.getContext("2d");
    const g = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, inner);
    g.addColorStop(0.25, mid);
    g.addColorStop(1, "rgba(0,0,0,0)");
    sg.fillStyle = g;
    sg.fillRect(0, 0, 64, 64);
    return c;
  };
  const whiteSprite = makeSprite("rgba(255,255,255,1)", "rgba(255,255,255,.55)");
  const spriteCache = {};
  const tintSprite = (rgb) => (spriteCache[rgb] ||= makeSprite(`rgba(${rgb},1)`, `rgba(${rgb},.42)`));
  const smokeSprites = {
    incense: makeSprite("rgba(226,218,200,.55)", "rgba(206,196,176,.25)"),
    steam: makeSprite("rgba(255,244,232,.5)", "rgba(240,228,214,.2)"),
    joint: makeSprite("rgba(232,228,220,.5)", "rgba(210,206,198,.22)"),
  };
  let W = 0, H = 0;
  const fx = { motes: [], leaves: [], petals: [], rain: [], drops: [], smoke: [] };
  const regions = {};
  let emitters = [];
  let smokeAcc = 0, jointAcc = 0;
  const fxAmount = () => (reducedMotion.matches || !settings.particles ? 0 : Math.max(0.25, Math.min(2, settings.particles / 80)));
  const regionOr = (name) => regions[name] || { x: 0, y: 0, w: W, h: H };

  function resizeCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = root.clientWidth;
    H = root.clientHeight;
    for (const [c, g] of [[canvas, ctx], [topCanvas, tctx], [vizCanvas, vctx]]) {
      c.width = Math.max(1, W * dpr);
      c.height = Math.max(1, H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  function measureScene() {
    for (const k of Object.keys(regions)) delete regions[k];
    emitters = [];
    measureProg();
    measureViz();
    if (!sceneEl || !visible) return;
    const rr = root.getBoundingClientRect();
    sceneEl.querySelectorAll("[data-fx-region]").forEach((n) => {
      const b = n.getBoundingClientRect();
      regions[n.dataset.fxRegion] = { x: b.left - rr.left, y: b.top - rr.top, w: b.width, h: b.height };
    });
    sceneEl.querySelectorAll("[data-fx-emit]").forEach((n) => {
      const b = n.getBoundingClientRect();
      emitters.push({ type: n.dataset.fxEmit, x: b.left - rr.left + b.width / 2, y: b.top - rr.top + b.height / 2 });
    });
  }

  const spawn = {
    mote(p, cfg, anywhere) {
      const R = cfg.region ? regionOr(cfg.region) : { x: 0, y: 0, w: W, h: H };
      p.x = R.x + Math.random() * R.w;
      p.y = anywhere ? R.y + Math.random() * R.h : R.y + R.h + 10;
      p.r = cfg.def ? 1 + Math.random() * 3.5 : 0.7 + Math.random() * 1.6;
      const sp = cfg.speed ?? 1;
      p.vy = -(8 + Math.random() * 22) * sp;
      p.vx = (Math.random() - 0.5) * 8 * sp;
      p.a = 0.25 + Math.random() * 0.6;
      p.tw = Math.random() * 6.28;
      p.R = R;
    },
    leaf(p, cfg, anywhere) {
      const R = regionOr(cfg.region);
      p.x = R.x + Math.random() * R.w;
      p.y = anywhere ? R.y + Math.random() * (H - R.y) : R.y + Math.random() * R.h * 0.5;
      p.wait = anywhere ? Math.random() * 4 : 2 + Math.random() * 9;
      p.vy = 16 + Math.random() * 14;
      p.vx = 10 + Math.random() * 14;
      p.rot = Math.random() * 6.28;
      p.vr = (Math.random() - 0.5) * 0.9;
      p.ph = Math.random() * 6.28;
      p.s = 5 + Math.random() * 3.5;
      p.c = Math.random() < 0.5 ? "58,84,46" : Math.random() < 0.5 ? "110,96,50" : "80,104,54";
    },
    petal(p, cfg, anywhere) {
      const R = regionOr(cfg.region);
      p.x = R.x + Math.random() * R.w;
      p.y = anywhere ? Math.random() * H : R.y + Math.random() * R.h;
      p.wait = anywhere ? 0 : Math.random() * 5;
      p.vy = 14 + Math.random() * 14;
      p.vx = 8 + Math.random() * 14;
      p.rot = Math.random() * 6.28;
      p.vr = (Math.random() - 0.5) * 1.1;
      p.ph = Math.random() * 6.28;
      p.s = 3 + Math.random() * 2.6;
      p.c = Math.random() < 0.6 ? "244,196,210" : "250,218,228";
    },
    rain(p, cfg, anywhere) {
      const R = regionOr(cfg.region);
      p.R = R;
      p.x = R.x + Math.random() * (R.w + 40) - 20;
      p.y = anywhere ? R.y + Math.random() * R.h : R.y - 20 - Math.random() * 60;
      p.vy = 380 + Math.random() * 260;
      p.vx = p.vy * 0.06;
      p.len = 10 + Math.random() * 16;
      p.a = cfg.region ? 0.06 + Math.random() * 0.14 : 0.04 + Math.random() * 0.08;
    },
    drop(p, cfg, anywhere) {
      const R = regionOr(cfg.region);
      p.R = R;
      p.x = R.x + 6 + Math.random() * (R.w - 12);
      p.y = R.y + Math.random() * R.h * (anywhere ? 0.9 : 0.4);
      p.r = 1.1 + Math.random() * 1.8;
      p.hold = 1.5 + Math.random() * 6;
      p.v = 0;
      p.trail = 0;
    },
  };

  let fxKey = "";
  function fxReset() {
    const key = settings.theme + "|" + settings.particles + "|" + W + "x" + H + "|" + Object.keys(regions).join(",") + "|" + emitters.length;
    if (key === fxKey) return;
    fxKey = key;
    for (const k in fx) fx[k].length = 0;
    smokeAcc = 0;
    const th = THEME[settings.theme] || THEME.default;
    const amt = fxAmount();
    if (!amt) return;
    if (th.id === "default") {
      const cfg = { def: true, speed: 1 };
      for (let i = 0; i < settings.particles; i++) { const p = { cfg }; spawn.mote(p, cfg, true); fx.motes.push(p); }
      return;
    }
    const f = th.fx || {};
    const make = (list, kind, cfg) => { for (let i = 0; i < Math.round(cfg.n * amt); i++) { const p = { cfg }; spawn[kind](p, cfg, true); list.push(p); } };
    if (f.motes) make(fx.motes, "mote", f.motes);
    if (f.leaves) make(fx.leaves, "leaf", f.leaves);
    if (f.petals) make(fx.petals, "petal", f.petals);
    if (f.rain) make(fx.rain, "rain", f.rain);
    if (f.drops) make(fx.drops, "drop", f.drops);
  }

  function pushSmoke(x, y, kind, small) {
    fx.smoke.push({ x, y, x0: x, vy: -(small ? 10 : 14) - Math.random() * 8, s: small ? 2.5 : kind === "steam" ? 4 : 3,
      a: (small ? 0.16 : kind === "steam" ? 0.22 : 0.26) + Math.random() * 0.08, life: 0,
      max: small ? 2.6 + Math.random() : kind === "steam" ? 3 + Math.random() * 1.5 : 5.5 + Math.random() * 2.5,
      ph: Math.random() * 6.28, spr: smokeSprites[kind], small });
  }

  function drawFx(dt, t, playing) {
    ctx.clearRect(0, 0, W, H);
    const th = THEME[settings.theme] || THEME.default;
    const f = th.fx || {};
    const amt = fxAmount();

    if (f.smoke && amt && emitters.length) {
      smokeAcc += dt * f.smoke.rate * Math.min(1.5, amt);
      const em = emitters.filter((e) => e.type === f.smoke.emit);
      while (smokeAcc > 1 && fx.smoke.length < 90 && em.length) {
        smokeAcc--;
        const e = em[Math.floor(Math.random() * em.length)];
        pushSmoke(e.x, e.y, f.smoke.emit, false);
      }
    }
    for (let i = fx.smoke.length - 1; i >= 0; i--) {
      const s = fx.smoke[i];
      s.life += dt;
      if (s.life > s.max) { fx.smoke.splice(i, 1); continue; }
      const k = s.life / s.max;
      s.y += s.vy * dt;
      s.x = s.x0 + Math.sin(s.life * 1.3 + s.ph) * ((s.small ? 1 : 2) + (s.small ? 8 : 22) * k) + k * k * (s.small ? 6 : 18);
      s.s += ((s.small ? 3 : 6) + (s.small ? 5 : 10) * k) * dt;
      ctx.globalAlpha = s.a * Math.min(1, s.life * 2.5) * (1 - k) * (1 - k);
      ctx.drawImage(s.spr, s.x - s.s / 2, s.y - s.s / 2, s.s, s.s);
    }

    if (fx.rain.length) {
      const R = fx.rain[0].R;
      ctx.save();
      ctx.beginPath();
      ctx.rect(R.x, R.y, R.w, R.h);
      ctx.clip();
      ctx.strokeStyle = "rgb(220,228,255)";
      ctx.lineWidth = 1;
      for (const p of fx.rain) {
        p.y += p.vy * dt;
        p.x += p.vx * dt;
        if (p.y > p.R.y + p.R.h + 20) { if (p.once) p.dead = 1; else spawn.rain(p, p.cfg, false); }
        ctx.globalAlpha = p.a;
        ctx.beginPath();
        ctx.moveTo(p.x, p.y);
        ctx.lineTo(p.x - p.vx * 0.03, p.y - p.len);
        ctx.stroke();
      }
      for (const p of fx.drops) {
        if (p.hold > 0) p.hold -= dt;
        else { p.v = Math.min(140, p.v + 70 * dt); p.y += p.v * dt; p.trail = Math.min(18, p.trail + p.v * dt * 0.5); }
        if (p.y > p.R.y + p.R.h + 6) spawn.drop(p, p.cfg, false);
        ctx.fillStyle = "rgb(225,232,255)";
        if (p.trail > 1) { ctx.globalAlpha = 0.1; ctx.fillRect(p.x - 0.6, p.y - p.trail, 1.2, p.trail); }
        ctx.globalAlpha = 0.3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.283);
        ctx.fill();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.3, 0, 6.283);
        ctx.fill();
      }
      ctx.restore();
    }

    const flutterers = (list, kind) => {
      for (const p of list) {
        if (p.wait > 0) { p.wait -= dt; continue; }
        p.ph += dt * (kind === "leaf" ? 1.5 : 2);
        p.y += p.vy * dt;
        p.x += p.vx * dt + Math.sin(p.ph) * (kind === "leaf" ? 22 : 14) * dt;
        p.rot += p.vr * dt;
        if (p.y > H + 20 || p.x > W + 20 || p.x < -40) { if (p.once) { p.dead = 1; continue; } spawn[kind](p, p.cfg, false); }
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.ph * 0.8)));
        ctx.globalAlpha = kind === "leaf" ? 0.8 : p.soft ? 0.55 : 0.75;
        ctx.fillStyle = `rgb(${p.c})`;
        ctx.beginPath();
        if (kind === "leaf") {
          ctx.moveTo(0, -p.s);
          ctx.quadraticCurveTo(p.s * 0.55, 0, 0, p.s);
          ctx.quadraticCurveTo(-p.s * 0.55, 0, 0, -p.s);
        } else {
          ctx.ellipse(0, 0, p.s, p.s * 0.6, 0, 0, 6.283);
        }
        ctx.fill();
        ctx.restore();
      }
    };
    if (fx.leaves.length) flutterers(fx.leaves, "leaf");
    if (fx.petals.length) flutterers(fx.petals, "petal");
    // one-off particles from easter eggs leave instead of respawning
    for (const k of ["rain", "petals", "leaves"]) if (fx[k].some((p) => p.dead)) fx[k] = fx[k].filter((p) => !p.dead);

    if (fx.motes.length) {
      ctx.globalCompositeOperation = "lighter";
      const spr = f.motes && f.motes.rgb ? tintSprite(f.motes.rgb) : whiteSprite;
      for (const p of fx.motes) {
        p.y += p.vy * dt;
        p.x += p.vx * dt + Math.sin(t * 0.5 + p.tw) * 0.15;
        const R = p.R;
        if (p.y < R.y - 20 || p.x < R.x - 20 || p.x > R.x + R.w + 20) spawn.mote(p, p.cfg, false);
        const twinkle = 0.6 + 0.4 * Math.sin(t * 1.6 + p.tw);
        const s = p.r * 6;
        ctx.globalAlpha = Math.min(1, p.a * twinkle * (p.cfg.def ? 0.8 : 0.7));
        ctx.drawImage(spr, p.x - s / 2, p.y - s / 2, s, s);
      }
      ctx.globalCompositeOperation = "source-over";
    }
    ctx.globalAlpha = 1;
  }

  // Lo-Fi record: spins up and coasts down with playback (no abrupt start/stop)
  let spin = 0, spinV = 0;
  function driveSpin(dt, playing) {
    if (!spinEls.length) return;
    const target = playing && !reducedMotion.matches ? 198 : 0;
    spinV += (target - spinV) * Math.min(1, dt * (playing ? 1.6 : 0.9));
    if (Math.abs(spinV) < 0.05 && !playing) return;
    spin = (spin + spinV * dt) % 360;
    for (const e of spinEls) e.style.transform = `rotate(${spin.toFixed(2)}deg)`;
  }

  // Painted scenes: the painting eases toward the mouse (plus a slow idle drift)
  let pmx = 0, pmy = 0, tmx = 0, tmy = 0, lastPx = "";
  function driveParallax(dt, t) {
    if (!artStage || root.dataset.artMotion !== "1") return;
    const gx = tmx * 0.8 + Math.sin(t * 0.07) * 0.25, gy = tmy * 0.8 + Math.cos(t * 0.05) * 0.2;
    const k = Math.min(1, dt * 1.8);
    pmx += (gx - pmx) * k;
    pmy += (gy - pmy) * k;
    const key = pmx.toFixed(3) + "," + pmy.toFixed(3);
    if (key === lastPx) return;
    lastPx = key;
    artStage.style.setProperty("--mx", pmx.toFixed(3));
    artStage.style.setProperty("--my", pmy.toFixed(3));
  }

  // Cosmic: an occasional shooting star
  let shootIn = 12;
  function maybeShootingStar(dt) {
    if (!THEME[settings.theme].shootingStars || !shootEl || reducedMotion.matches || root.dataset.artMotion !== "1") return;
    shootIn -= dt;
    if (shootIn > 0) return;
    shootIn = 18 + Math.random() * 18;
    shootEl.classList.remove("go");
    shootEl.style.left = 45 + Math.random() * 45 + "%";
    shootEl.style.top = 5 + Math.random() * 30 + "%";
    void shootEl.offsetWidth;
    shootEl.classList.add("go");
  }

  // =================== Easter eggs ===================
  // Small, theme-related surprises: lyric words, moments in a song, the time of day, typed words,
  // double-clicks and secret clicks. All switchable with the "Easter eggs" setting. Effects are one-off
  // and clean themselves up. EGG_GUIDE (below) is the written list shown in the Customize panel.
  const EGG_CAT =
    '<svg class="egg-cat" viewBox="0 0 60 70" style="left:21%;top:70.6%;width:3.4%">' +
    '<g fill="#100c11"><path d="M30 66C14 66 10 54 14 42C17 33 22 29 22 25L19 10L27 18H33L41 10L38 25C38 29 43 33 46 42C50 54 46 66 30 66Z"/>' +
    '<path class="egg-tail" d="M44 63C57 63 59 50 52 44" stroke="#100c11" stroke-width="5" fill="none" stroke-linecap="round"/></g>' +
    '<g class="egg-eyes" fill="#f2c46a"><ellipse cx="25.5" cy="27.5" rx="1.7" ry="1.1"/><ellipse cx="34.5" cy="27.5" rx="1.7" ry="1.1"/></g></svg>';
  const EGG_SCENE = {
    lofi: EGG_CAT + '<div class="egg-flash-zone" style="left:10%;top:2%;width:38%;height:68%"></div><div class="egg-lampoff"></div><div class="egg-moonlight"></div>',
    neon: '<i class="egg-flyer"></i><i class="egg-flyer" style="top:31%;animation-duration:115s;animation-delay:-50s;background:linear-gradient(90deg,transparent,#9ff3ff);box-shadow:0 0 8px #4fe6ff"></i>',
    cosmic: '<i class="egg-sat"></i>',
  };
  const UFO_SVG =
    '<svg viewBox="0 0 60 32" width="100%"><ellipse cx="30" cy="12" rx="9" ry="7.5" fill="rgba(170,225,255,.55)"/>' +
    '<ellipse cx="30" cy="18" rx="28" ry="6" fill="#26243c"/><ellipse cx="30" cy="16.4" rx="20" ry="3" fill="#47436c"/>' +
    '<g fill="#c8fbff"><circle cx="12" cy="19.5" r="1.3"/><circle cx="22" cy="21" r="1.3"/><circle cx="38" cy="21" r="1.3"/><circle cx="48" cy="19.5" r="1.3"/></g>' +
    '<path d="M22 24L13 32H47L38 24Z" fill="rgba(170,230,255,.14)"/></svg>';
  const LYRIC_EGGS = {
    maryjane: /\b(smok\w*|high|weed|blunts?|joints?|kush|420|blaz\w*|roll\w*|ganja|stoned|lit|light it up)\b/i,
    lofi: /\b(rain\w*|storms?|thunder|cry\w*|tears|lonely|midnight)\b/i,
    neon: /\b(cars?|driv\w*|ride|ridin\w*|riding|fast|speed\w*|lambo\w*|porsche|ferrari|benz|whip|rac\w*|skr+t+|road|highway|engine)\b/i,
    cosmic: /\b(stars?|sky|moon|space|galax\w*|planets?|universe|heaven\w*|comet|astronaut|orbit|mars|wish)\b/i,
    zen: /\b(peace\w*|calm|breathe?|love|flowers?|bloom\w*|moon|soul|spirit\w*|pray\w*|heart|roses?)\b/i,
  };
  const EGG_GUIDE = [
    ["all", "Every theme", [
      "Type <b>arrow</b> for sparkles and a hello.",
      "Click the <b>album cover</b> to flip it.",
      "<b>Double-click</b> the background for a small burst of magic.",
      "<b>◉ Visualizer</b> (toolbar): an NCS-style arc reactor and spectrum around the cover for this song. It builds up before a drop and explodes on it. Remembered per song.",
    ]],
    ["maryjane", "Mary Jane", [
      "Lyrics about <b>smoke, weed, high, blaze, roll</b>… someone exhales from the joint.",
      "At <b>4:20</b> into a song, the ember flares and two smoke rings rise.",
      "When the real time is <b>4:20</b>, the lamps glow brighter.",
      "Type <b>om</b> for a giant, faint ॐ behind the lyrics.",
      "Type <b>puff</b> or <b>pass</b> to blow a smoke ring. Double-click the scene to blow one there.",
      "Now and then, a breeze sends leaves drifting down.",
    ]],
    ["lofi", "Lo-Fi", [
      "Lyrics about <b>rain, storms, tears</b>… a short downpour on the window.",
      "<b>Pause</b> and the desk lamp turns off; the room falls into moonlight.",
      "Type <b>rain</b> for a downpour with lightning glowing outside.",
      "<b>Double-click the window</b> to drop a big raindrop down the glass.",
      "After <b>midnight</b>, a cat sits on the windowsill.",
    ]],
    ["neon", "Neon City", [
      "Lyrics about <b>cars, driving, speed</b>… the headlights flash and the road lights up.",
      "In the <b>last 10 seconds</b>, the brake lights glow and the road turns red.",
      "Type <b>nitro</b> for a 5-second boost.",
      "<b>Double-click</b> for neon sparks. Watch the skyline for flying cars.",
    ]],
    ["cosmic", "Cosmic", [
      "Lyrics about <b>stars, moon, sky, space</b>… a shooting star crosses the sky.",
      "<b>Click a shooting star</b> while it's flying to make a wish.",
      "Type <b>wish</b> to call one, or <b>ufo</b> for a visitor.",
      "When a song ends, the comet bursts into stardust. A satellite passes now and then.",
    ]],
    ["zen", "Zen Night", [
      "Lyrics about <b>peace, love, moon, flowers</b>… petals drift in from the side.",
      "As a song finishes, the Buddha's halo grows.",
      "Type <b>zen</b> or <b>om</b> for ripples on the pond. Double-click to make your own.",
      "Every so often, something stirs the pond.",
    ]],
  ];

  const eggFx = { rings: [], sparks: [], smoke: [], clouds: [], streaks: [], drops: [] };
  const eggCool = {};
  let fired = {}, eggUri = null, prevPos = 0, nextAmbient = 35, lastEggLine = -1, topHad = false, whisperTimer = 0;
  let stormUntil = 0, stormAcc = 0, nitroUntil = 0, streakAcc = 0;
  const eggsOn = () => settings.eggs && !reducedMotion.matches;
  const cooled = (k, s) => { const n = performance.now(); if (eggCool[k] && n - eggCool[k] < s * 1000) return false; eggCool[k] = n; return true; };
  function whisper(t) {
    whisperEl.textContent = t;
    whisperEl.classList.add("on");
    clearTimeout(whisperTimer);
    whisperTimer = setTimeout(() => whisperEl.classList.remove("on"), 3200);
  }
  const flashClass = (c, ms) => { root.classList.add(c); clearTimeout(flashClass[c]); flashClass[c] = setTimeout(() => root.classList.remove(c), ms); };
  const emberPoint = () => (progRect ? [progRect.x + lastFrac * (progRect.w - 26), progRect.y + progRect.h / 2 - 3] : null);
  const smokeRing = (x, y) => eggFx.rings.push({ x, y, life: 0, max: 3.6, vy: -24 });
  // Pond ripples: three concentric rings each, so they read clearly on the water
  const ripple = (x, y) => { for (let i = 0; i < 3; i++) eggFx.rings.push({ x, y, life: -i * 0.45, max: 3.2, flat: true }); };
  function sparks(x, y, cols, n = 16, spread = 1) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283, v = (20 + Math.random() * 60) * spread;
      eggFx.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, life: 0, max: 0.9 + Math.random() * 0.9, c: cols[i % cols.length], s: 1 + Math.random() * 1.6 });
    }
  }
  // Neon sparks: bright streaks with a glow and a little gravity, like a welding spark shower
  function neonSparks(x, y) {
    const cols = ["120,240,255", "255,92,220", "255,255,255", "190,140,255"];
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.283, v = 120 + Math.random() * 240;
      eggFx.sparks.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 60, life: 0, max: 0.5 + Math.random() * 0.6, c: cols[i % cols.length], streak: true });
    }
  }
  // Soft, lumpy cloud puffs (several overlapping blobs per sprite) so smoke has volume rather than looking flat
  const cloudSprites = [0, 1, 2].map((k) => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const g = c.getContext("2d");
    const r = seeded(101 + k);
    for (let i = 0; i < 16; i++) {
      const x = 64 + (r() - 0.5) * 60, y = 64 + (r() - 0.5) * 50, rad = 14 + r() * 30, a = 0.07 + r() * 0.12, tone = 196 + Math.round(r() * 30);
      const gr = g.createRadialGradient(x, y, 0, x, y, rad);
      gr.addColorStop(0, `rgba(${tone},${tone - 3},${tone - 8},${a})`);
      gr.addColorStop(1, `rgba(${tone},${tone - 3},${tone - 8},0)`);
      g.fillStyle = gr;
      g.beginPath();
      g.arc(x, y, rad, 0, 6.283);
      g.fill();
    }
    g.globalCompositeOperation = "destination-in";
    const m = g.createRadialGradient(64, 64, 22, 64, 64, 64);
    m.addColorStop(0, "rgba(0,0,0,1)");
    m.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = m;
    g.fillRect(0, 0, 128, 128);
    return c;
  });
  // Mary Jane: an exhale blown out of the joint's burning (left) end: a billowing cloud that drifts left and up
  function exhale() {
    const start = emberPoint();
    if (!start) return;
    flashClass("egg-flare", 2000);
    let n = 0;
    const iv = setInterval(() => {
      const p = emberPoint() || start;
      // Strong at first, tapering off, like a real exhale; each puff spreads, thins and drifts on its own
      const strength = 1 - n / 22;
      for (let i = 0; i < 3; i++) {
        eggFx.clouds.push({ x: p[0] - 3, y: p[1] - 2, vx: -(30 + Math.random() * 130) * (0.5 + strength), vy: -(8 + Math.random() * 40) * (0.6 + strength * 0.6),
          s: 8 + Math.random() * 8, grow: 34 + Math.random() * 46, rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 0.4,
          a: (0.13 + Math.random() * 0.1) * (0.6 + strength * 0.6), life: 0, max: 5.5 + Math.random() * 2.5, spr: cloudSprites[(n + i) % 3] });
      }
      if (++n >= 22) clearInterval(iv);
    }, 70);
  }
  const oneOff = (list, kind, cfg, n, stagger) => { for (let i = 0; i < n; i++) { const p = { cfg, once: true }; spawn[kind](p, cfg, false); p.wait = i * stagger; list.push(p); } };
  const breeze = () => oneOff(fx.leaves, "leaf", THEME.maryjane.fx.leaves, 4, 0.5);
  // Zen: a few petals drift in from one side, softly
  function petalShower() {
    const cfg = THEME.zen.fx.petals, fromRight = Math.random() < 0.5;
    for (let i = 0; i < 6; i++) {
      const p = { cfg, once: true };
      spawn.petal(p, cfg, false);
      p.x = fromRight ? W + 12 : -12;
      p.y = H * (0.08 + Math.random() * 0.45);
      p.vx = (fromRight ? -1 : 1) * (22 + Math.random() * 16);
      p.vy = 10 + Math.random() * 10;
      p.wait = i * 0.55;
      p.soft = true;
      fx.petals.push(p);
    }
  }
  // Lo-Fi: 5 seconds of heavier rain on the glass (spawned over time, so it starts and stops naturally)
  const downpour = () => { stormUntil = performance.now() + 5000; };
  function lightning() {
    const z = sceneEl && sceneEl.querySelector(".egg-flash-zone");
    if (!z) return;
    const f = el("div", "egg-flash", z);
    setTimeout(() => f.remove(), 2000);
  }
  function bigDrop(x, y) {
    const R = regions.win;
    if (!R || eggFx.drops.length > 6) return;
    eggFx.drops.push({ x, y, x0: x, v: 0, r: 5 + Math.random() * 1.5, life: 0, trail: [], bottom: R.y + R.h, ph: Math.random() * 6.28 });
  }
  function ufo() { const u = el("div", "egg-ufo", sceneHost); u.innerHTML = UFO_SVG; setTimeout(() => u.remove(), 16500); }
  function om() { const o = el("div", "egg-om", sceneHost); o.textContent = "ॐ"; setTimeout(() => o.remove(), 9200); }
  function pondRipples(n) {
    const R = regions.pond;
    if (!R) return;
    for (let i = 0; i < n; i++) setTimeout(() => ripple(R.x + R.w * (0.2 + 0.6 * Math.random()), R.y + R.h * (0.35 + 0.5 * Math.random())), i * 700);
  }
  // Cosmic: is the click on the shooting star (its line, or close to its head)?
  function onShootingStar(cx, cy) {
    if (!shootEl || !shootEl.classList.contains("go")) return null;
    const b = shootEl.getBoundingClientRect();
    const ax = b.left, ay = b.bottom, bx = b.right, by = b.top; // rotated -25deg: head at bottom-left
    const dx = bx - ax, dy = by - ay, t = Math.max(0, Math.min(1, ((cx - ax) * dx + (cy - ay) * dy) / (dx * dx + dy * dy || 1)));
    const d = Math.hypot(cx - (ax + t * dx), cy - (ay + t * dy));
    return d < 26 || Math.hypot(cx - ax, cy - ay) < 40 ? [ax, ay] : null;
  }

  // Lyric words: when a line with a theme word is sung
  function lyricEgg(i) {
    if (i === lastEggLine) return;
    lastEggLine = i;
    const th = settings.theme, re = LYRIC_EGGS[th], text = lines[i] && lines[i].text;
    if (!eggsOn() || !re || !text || !re.test(text) || !cooled("lyric", 7)) return;
    if (th === "maryjane") exhale();
    else if (th === "lofi") { downpour(); if (/thunder|storm/i.test(text)) lightning(); }
    else if (th === "neon") flashClass("egg-flash-car", 1600);
    else if (th === "cosmic") shootIn = 0;
    else if (th === "zen") petalShower();
  }

  // Moments in the song, plus a rare ambient touch every minute or so
  function eggTick(dt, pos, playing) {
    if (curUri !== eggUri) { eggUri = curUri; fired = {}; prevPos = pos; }
    if (!eggsOn()) {
      for (const c of ["egg-brake", "egg-enlight"]) root.classList.remove(c);
      prevPos = pos;
      return;
    }
    const th = settings.theme, dur = getDuration() || 0;
    // Re-arm one-time moments when you go back before them
    if (pos < 255000) fired.t420 = 0;
    if (dur && pos / dur < 0.9) fired.comet = 0;
    if (th === "maryjane" && !fired.t420 && prevPos < 260000 && pos >= 260000 && pos - prevPos < 2000) {
      fired.t420 = 1;
      flashClass("egg-flare", 2600);
      const p = emberPoint();
      if (p) { smokeRing(p[0], p[1] - 6); setTimeout(() => { const q = emberPoint(); if (q) smokeRing(q[0], q[1] - 6); }, 1100); }
      whisper("4:20");
    }
    const brake = th === "neon" && dur > 30000 && dur - pos < 10000;
    if (brake !== root.classList.contains("egg-brake")) root.classList.toggle("egg-brake", brake);
    const enlight = th === "zen" && dur > 0 && pos / dur > 0.97;
    if (enlight !== root.classList.contains("egg-enlight")) root.classList.toggle("egg-enlight", enlight);
    if (th === "cosmic" && !fired.comet && dur > 0 && pos / dur > 0.995 && progRect) {
      fired.comet = 1;
      sparks(progRect.x + progRect.w, progRect.y + progRect.h / 2, ["255,255,255", "210,200,255", "160,140,255"], 22);
    }
    if (playing) {
      nextAmbient -= dt;
      if (nextAmbient <= 0) {
        nextAmbient = 45 + Math.random() * 45;
        if (th === "maryjane") breeze();
        else if (th === "zen") pondRipples(2);
        else if (th === "lofi" && Math.random() < 0.35) lightning();
      }
    }
    prevPos = pos;
  }

  // Time of day
  function clockEggs() {
    const d = new Date(), h = d.getHours(), m = d.getMinutes();
    const t420 = eggsOn() && settings.theme === "maryjane" && h % 12 === 4 && m === 20;
    if (t420 && !root.classList.contains("egg-clock420")) whisper("it's 4:20");
    root.classList.toggle("egg-clock420", t420);
    root.classList.toggle("egg-late", h < 5); // Lo-Fi: a cat appears on the windowsill after midnight
  }
  setInterval(() => { if (visible) clockEggs(); }, 20000);

  // Typed words
  let typed = "";
  function onEggKey(e) {
    if (!eggsOn() || (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) || e.key.length !== 1 || e.metaKey || e.ctrlKey) return;
    typed = (typed + e.key.toLowerCase()).slice(-12);
    const th = settings.theme, has = (w) => typed.endsWith(w);
    const hit = (fn) => { typed = ""; fn(); };
    if (has("arrow")) hit(() => { sparks(90, 30, ["255,255,255", "255,220,160", "200,180,255"], 26); whisper("hey Arrow ✦"); });
    else if (th === "maryjane" && has("om")) hit(om);
    else if (th === "maryjane" && (has("puff") || has("pass"))) hit(() => { const p = emberPoint(); if (p) smokeRing(p[0], p[1] - 6); });
    else if (th === "lofi" && has("rain")) hit(() => { downpour(); lightning(); setTimeout(lightning, 2600); });
    else if (th === "neon" && has("nitro")) hit(() => { nitroUntil = performance.now() + 5000; flashClass("egg-nitro", 5000); flashClass("egg-flash-car", 1200); whisper("nitro"); });
    else if (th === "cosmic" && has("ufo")) hit(ufo);
    else if (th === "cosmic" && has("wish")) hit(() => { shootIn = 0; });
    else if (th === "zen" && (has("zen") || has("om"))) hit(() => pondRipples(3));
  }

  // Double-click on the scene (not on lyrics or controls)
  root.addEventListener("dblclick", (e) => {
    if (!eggsOn() || e.target.closest(".ml-line,.ml-toolbar,.ml-controls,.ml-panel,.ml-cover")) return;
    const rr = root.getBoundingClientRect(), x = e.clientX - rr.left, y = e.clientY - rr.top, th = settings.theme;
    if (th === "maryjane") smokeRing(x, y);
    else if (th === "lofi") {
      const R = regions.win;
      if (R && x > R.x && x < R.x + R.w && y > R.y && y < R.y + R.h) bigDrop(x, y);
    } else if (th === "neon") neonSparks(x, y);
    else if (th === "cosmic") sparks(x, y, ["255,255,255", "210,200,255"], 16, 0.8);
    else if (th === "zen") ripple(x, y);
    else sparks(x, y, ["255,255,255", "230,210,255"], 14, 0.7);
  });

  // Secret clicks: the album cover flips; clicking a shooting star makes a wish
  root.addEventListener("click", (e) => {
    if (!eggsOn()) return;
    if (e.target === cover) { cover.classList.remove("egg-spin"); void cover.offsetWidth; cover.classList.add("egg-spin"); return; }
    if (settings.theme === "cosmic") {
      const head = onShootingStar(e.clientX, e.clientY);
      if (head) {
        const rr = root.getBoundingClientRect();
        sparks(head[0] - rr.left, head[1] - rr.top, ["255,255,255", "210,200,255", "255,230,180"], 30, 1.2);
        shootEl.classList.remove("go");
        whisper("wish made ✦");
      }
    }
  });

  // =================== Visualizer mode ===================
  // NCS-style, per song: an arc-reactor halo and a ring spectrum around the album cover. It is driven by Spotify's
  // analysis of the song (beats, loudness, pitch and timbre per segment, sections), because Spotify doesn't let
  // extensions read the live audio signal. Drops are found ahead of time (a section that jumps in loudness to near
  // the song's peak), so the reactor winds up during the build and everything hits on the drop.
  const vctx = vizCanvas.getContext("2d");
  const audioCache = new Map();
  const NB = 72; // bars per half (mirrored left/right)
  const bars = new Float32Array(NB);
  const vparts = [], waves = [];
  let viz = null, vizUri = null, vc = null, glowRgb = [200, 180, 255];
  let kick = 0, energy = 0, build = 0, shake = 0, spinA = 0, spinB = 0, lastBeat = -1, prevT = 0, afterDrop = 0, vizDrawn = false, shook = false;
  const vizOn = () => root.dataset.viz === "1";
  const lastStartingBefore = (arr, t) => {
    let lo = 0, hi = arr.length - 1, ans = -1;
    while (lo <= hi) { const m = (lo + hi) >> 1; if (arr[m].start <= t) { ans = m; lo = m + 1; } else hi = m - 1; }
    return ans;
  };
  function prepAudio(a) {
    const segs = a.segments || [], beats = a.beats || [], sections = a.sections || [];
    const maxL = sections.reduce((m, s) => Math.max(m, s.loudness), -60);
    const jumps = [];
    for (let i = 1; i < sections.length; i++) {
      const d = sections[i].loudness - sections[i - 1].loudness;
      if (sections[i].start > 8) jumps.push({ t: sections[i].start, build: sections[i - 1].start, d, loud: sections[i].loudness });
    }
    // A drop: a jump of 2.5 dB or more into a section close to the song's loudest. If none qualify, use the single biggest jump.
    let drops = jumps.filter((j) => j.d >= 2.5 && j.loud >= maxL - 3.5);
    if (!drops.length && jumps.length) { const best = jumps.reduce((a, b) => (b.d > a.d ? b : a)); if (best.d >= 1.5) drops = [best]; }
    drops = drops.map((j) => ({ t: j.t, build: Math.max(j.build, j.t - 16), strength: Math.min(1, 0.45 + j.d / 10) }));
    return { segs, beats, drops };
  }
  function parseColor(s) {
    s = (s || "").trim();
    let m = s.match(/rgba?\(([^)]+)\)/);
    if (m) return m[1].split(",").slice(0, 3).map((v) => parseFloat(v));
    m = s.match(/^#([0-9a-f]{6})$/i);
    if (m) return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16));
    return glowRgb;
  }
  function measureViz() {
    if (!visible) return;
    const rr = root.getBoundingClientRect();
    if ((settings.showInfo || root.classList.contains("ml-centered")) && cover.offsetWidth) {
      const b = cover.getBoundingClientRect();
      vc = { x: b.left - rr.left + b.width / 2, y: b.top - rr.top + b.height / 2, r: b.width / 2, dim: false };
    } else {
      vc = { x: W / 2, y: H / 2, r: Math.min(W, H) * 0.15, dim: true }; // lyrics-only: behind the lyrics, softer
    }
    root.style.setProperty("--fx", ((vc.x / Math.max(1, W)) * 100).toFixed(1) + "%");
    root.style.setProperty("--fy", ((vc.y / Math.max(1, H)) * 100).toFixed(1) + "%");
  }
  function syncViz() {
    const on = !!curUri && (settings.vizSongs || []).includes(curUri) && !reducedMotion.matches;
    root.dataset.viz = on ? "1" : "0";
    vizBtn.classList.toggle("on", on);
    vizBtn.setAttribute("aria-checked", on ? "true" : "false");
    glowRgb = parseColor(getComputedStyle(root).getPropertyValue("--ml-glow"));
    coverBtn.classList.toggle("on", !!settings.vizCoverOnly);
    coverBtn.setAttribute("aria-checked", settings.vizCoverOnly ? "true" : "false");
    updateCentered();
    if (!on) {
      if (vizDrawn) { vctx.clearRect(0, 0, W, H); vizDrawn = false; }
      for (const k of ["--kick", "--energy", "--shx", "--shy"]) root.style.removeProperty(k);
      return;
    }
    setTimeout(measureViz, 60);
    if (vizUri === curUri) return;
    const uri = (vizUri = curUri);
    viz = audioCache.get(uri) || null;
    lastBeat = -1;
    bars.fill(0);
    if (!viz) {
      Promise.resolve(safe(() => Spicetify.getAudioData(uri), null))
        .then((a) => { if (a && a.segments && a.segments.length) { const p = prepAudio(a); audioCache.set(uri, p); if (vizUri === uri) viz = p; } })
        .catch(() => {});
    }
  }
  function toggleViz() {
    if (!curUri) return;
    const on = !(settings.vizSongs || []).includes(curUri);
    const list = (settings.vizSongs || []).filter((u) => u !== curUri);
    if (on) list.unshift(curUri);
    set("vizSongs", list.slice(0, 300));
    whisper(on ? "visualizer on for this song" : "visualizer off");
  }
  const vizFlashEl = root.querySelector(".viz-flash");
  function dropHit(strength) {
    kick = 1;
    shake = 10 + strength * 12;
    afterDrop = 14;
    vizFlashEl.classList.remove("go");
    void vizFlashEl.offsetWidth;
    vizFlashEl.classList.add("go");
    for (let i = 0; i < 3; i++) waves.push({ life: -i * 0.12, a: 0.7, big: true });
    burst(180 + Math.round(strength * 120));
  }
  function particle(speed, life) {
    const a = Math.random() * 6.283, r0 = vc.r + 30;
    vparts.push({ x: vc.x + Math.cos(a) * r0, y: vc.y + Math.sin(a) * r0, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed,
      life: 0, max: life, w: 0.8 + Math.random() * 1.6, white: Math.random() < 0.35 });
  }
  function burst(n) { for (let i = 0; i < n && vparts.length < 700; i++) particle(320 + Math.random() * 760, 0.8 + Math.random() * 1.2); }

  function driveViz(dt, posMs, playing) {
    if (!vizOn() || !vc) return;
    const t = posMs / 1000, now = performance.now() / 1000;
    let amp = 0.4, pitches = null, bright = 0.5;
    build = 0;
    if (viz && viz.segs.length) {
      const i = Math.max(0, lastStartingBefore(viz.segs, t)), s = viz.segs[i], nx = viz.segs[i + 1] || s;
      const lt = t - s.start, mt = Math.max(0.001, s.loudness_max_time || 0.001);
      const L = lt < mt ? s.loudness_start + (s.loudness_max - s.loudness_start) * (lt / mt)
        : s.loudness_max + (nx.loudness_start - s.loudness_max) * Math.min(1, (lt - mt) / Math.max(0.01, s.duration - mt));
      amp = Math.pow(Math.max(0, Math.min(1, (L + 36) / 32)), 1.3);
      const f = Math.min(1, lt / Math.max(0.01, s.duration));
      if (s.pitches) pitches = s.pitches.map((p, k) => p + (((nx.pitches || s.pitches)[k] ?? p) - p) * f);
      bright = Math.max(0, Math.min(1, ((s.timbre && s.timbre[1]) || 0) / 120 + 0.5));
      const b = lastStartingBefore(viz.beats, t);
      if (b >= 0 && b !== lastBeat) {
        if (playing && t - viz.beats[b].start < 0.15) {
          const c = viz.beats[b].confidence ?? 0.5;
          kick = Math.max(kick, 0.45 + 0.55 * Math.min(1, c * 1.6));
          if (c > 0.3) waves.push({ life: 0, a: 0.18 + 0.35 * amp });
        }
        lastBeat = b;
      }
      for (const d of viz.drops) {
        if (playing && prevT < d.t && t >= d.t && t - prevT < 1) dropHit(d.strength);
        if (t >= d.build && t < d.t) build = Math.max(build, (t - d.build) / (d.t - d.build));
      }
    } else {
      // Analysis not available (yet): a steady 120 bpm and a gentle pseudo-spectrum
      amp = 0.45 + 0.2 * Math.sin(now * 1.3);
      const b = Math.floor(t * 2);
      if (b !== lastBeat && playing) { lastBeat = b; kick = 0.8; waves.push({ life: 0, a: 0.3 }); }
    }
    prevT = t;
    if (!playing) amp *= 0.15;
    energy += (amp - energy) * Math.min(1, dt * 4);
    for (let k = 0; k < NB; k++) {
      const pos = k / (NB - 1);
      let pv = 0.5;
      if (pitches) { const x = pos * 11, i0 = Math.floor(x), i1 = Math.min(11, i0 + 1); pv = pitches[i0] + (pitches[i1] - pitches[i0]) * (x - i0); }
      const wob = 0.82 + 0.18 * Math.sin(now * (3 + (k % 7)) + k * 1.7);
      let v = amp * (0.25 + 0.75 * pv) * (1 - 0.4 * pos + bright * 0.35 * pos) * wob + kick * Math.pow(1 - pos, 3) * 0.55;
      v = Math.min(1.25, v * (1 + build * 0.3 + (afterDrop > 0 ? 0.15 : 0)));
      bars[k] += (v - bars[k]) * Math.min(1, (v > bars[k] ? 0.5 : 0.1) * dt * 60);
    }
    kick *= Math.pow(0.02, dt);
    shake *= Math.pow(0.006, dt);
    spinA += dt * (0.25 + build * 3 + energy * 0.6);
    spinB -= dt * (0.12 + build * 1.4);
    afterDrop = Math.max(0, afterDrop - dt);
    // Particles stream outward during high energy and for a while after a drop
    if (playing && (energy > 0.72 || afterDrop > 0)) {
      const rate = 40 * energy + (afterDrop > 0 ? 50 : 0);
      for (let n = rate * dt + Math.random(); n >= 1 && vparts.length < 700; n--) particle(140 + Math.random() * 260, 1 + Math.random() * 0.9);
    }
    root.style.setProperty("--kick", kick.toFixed(3));
    root.style.setProperty("--energy", energy.toFixed(3));
    if (shake > 0.3) {
      root.style.setProperty("--shx", ((Math.random() - 0.5) * shake).toFixed(1) + "px");
      root.style.setProperty("--shy", ((Math.random() - 0.5) * shake).toFixed(1) + "px");
      shook = true;
    } else if (shook) {
      root.style.setProperty("--shx", "0px");
      root.style.setProperty("--shy", "0px");
      shook = false;
    }
    drawViz(dt);
  }

  function drawViz(dt) {
    const c = vc, R = c.r, [r, g, b] = glowRgb, A = c.dim ? 0.45 : 1;
    const col = (a) => `rgba(${r},${g},${b},${a * A})`;
    vctx.clearRect(0, 0, W, H);
    vizDrawn = true;
    vctx.globalCompositeOperation = "lighter";
    // Halo
    const halo = vctx.createRadialGradient(c.x, c.y, R * 0.92, c.x, c.y, R * 1.9);
    halo.addColorStop(0, col(0));
    halo.addColorStop(0.12, col(0.16 + energy * 0.3 + kick * 0.22 + build * 0.2));
    halo.addColorStop(1, col(0));
    vctx.fillStyle = halo;
    vctx.beginPath();
    vctx.arc(c.x, c.y, R * 1.9, 0, 6.283);
    vctx.fill();
    // Arc reactor: bright inner ring, segmented ring (spins faster during a build), fine counter-rotating ticks
    vctx.lineCap = "butt";
    for (const [w, a] of [[10 + kick * 10, 0.16], [2 + energy * 2 + kick * 2, 0.85]]) {
      vctx.strokeStyle = a > 0.5 ? `rgba(255,255,255,${(0.45 + kick * 0.45) * A})` : col(a + kick * 0.2);
      vctx.lineWidth = w;
      vctx.beginPath();
      vctx.arc(c.x, c.y, R + 4, 0, 6.283);
      vctx.stroke();
    }
    vctx.strokeStyle = col(0.5 + build * 0.45 + kick * 0.2);
    vctx.lineWidth = 3;
    for (let s = 0; s < 12; s++) {
      const a0 = spinA + (s * 6.283) / 12;
      vctx.beginPath();
      vctx.arc(c.x, c.y, R + 14, a0, a0 + (6.283 / 12) * 0.62);
      vctx.stroke();
    }
    vctx.strokeStyle = col(0.3 + build * 0.3);
    vctx.lineWidth = 1.2;
    for (let s = 0; s < 48; s++) {
      const a0 = spinB + (s * 6.283) / 48;
      vctx.beginPath();
      vctx.arc(c.x, c.y, R + 22, a0, a0 + 0.04);
      vctx.stroke();
    }
    // Ring spectrum, mirrored left/right from the top
    // Bars never run off the window: their length is capped by the space around the reactor
    const room = Math.min(c.x, c.y, W - c.x, H - c.y) - (R + 30) - 10;
    const r0 = R + 30, maxL = Math.max(28, Math.min(R * 0.55, room)), bw = ((Math.PI * r0) / NB) * 0.55;
    vctx.lineCap = "round";
    for (const [mult, style] of [[2.6, col(0.2)], [1, col(0.95)]]) {
      vctx.strokeStyle = style;
      vctx.lineWidth = bw * mult;
      vctx.beginPath();
      for (let k = 0; k < NB; k++) {
        const len = 3 + bars[k] * maxL;
        for (const side of [1, -1]) {
          const th = -Math.PI / 2 + (side * (k + 0.5) * Math.PI) / NB, cs = Math.cos(th), sn = Math.sin(th);
          vctx.moveTo(c.x + cs * r0, c.y + sn * r0);
          vctx.lineTo(c.x + cs * (r0 + len), c.y + sn * (r0 + len));
        }
      }
      vctx.stroke();
    }
    // Shockwaves on strong beats (bigger on drops)
    for (let i = waves.length - 1; i >= 0; i--) {
      const w = waves[i];
      w.life += dt;
      if (w.life < 0) continue;
      const max = w.big ? 1.3 : 0.9;
      if (w.life > max) { waves.splice(i, 1); continue; }
      const k = w.life / max;
      vctx.strokeStyle = w.big ? `rgba(255,255,255,${w.a * (1 - k) * A})` : col(w.a * (1 - k));
      vctx.lineWidth = w.big ? 4 * (1 - k) + 1 : 2;
      vctx.beginPath();
      vctx.arc(c.x, c.y, r0 + k * R * (w.big ? 3 : 1.4), 0, 6.283);
      vctx.stroke();
    }
    // Particles fly outward with short light trails
    for (let i = vparts.length - 1; i >= 0; i--) {
      const p = vparts[i];
      p.life += dt;
      if (p.life > p.max) { vparts.splice(i, 1); continue; }
      p.vx *= Math.pow(0.5, dt);
      p.vy *= Math.pow(0.5, dt);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      const k = p.life / p.max;
      vctx.strokeStyle = p.white ? `rgba(255,255,255,${(1 - k) * A})` : col(1 - k);
      vctx.lineWidth = p.w;
      vctx.beginPath();
      vctx.moveTo(p.x - p.vx * 0.03, p.y - p.vy * 0.03);
      vctx.lineTo(p.x, p.y);
      vctx.stroke();
    }
    vctx.globalCompositeOperation = "source-over";
  }

  // Top layer: joint smoke (continuous), exhale clouds, smoke rings, ripples, raindrops, speed lines, sparks
  function drawTop(dt, playing) {
    const now = performance.now();
    if (settings.theme === "maryjane" && progRect && fxAmount() && visible) {
      // Many small overlapping puffs make one continuous ribbon; a shared slow phase makes it curl as a whole
      jointAcc += dt * (playing ? 18 : 5);
      const p = emberPoint();
      const ph = (now / 1000) * 0.9;
      while (jointAcc > 1) {
        jointAcc--;
        eggFx.smoke.push({ x: p[0], y: p[1], x0: p[0] + (Math.random() - 0.5) * 1.5, vy: -(15 + Math.random() * 7), s: 3.2 + Math.random(), a: 0.2 + Math.random() * 0.07,
          life: 0, max: 3.6 + Math.random() * 1.4, ph: ph + Math.random() * 0.5, wisp: true });
      }
    }
    // Lo-Fi downpour: heavier, brighter streaks on the glass for a few seconds
    if (now < stormUntil && fx.rain.length) {
      stormAcc += dt * 170;
      const cfg = THEME.lofi.fx.rain;
      while (stormAcc > 1) {
        stormAcc--;
        const r = { cfg, once: true };
        spawn.rain(r, cfg, false);
        r.a = 0.14 + Math.random() * 0.16;
        r.len = 18 + Math.random() * 22;
        r.vy *= 1.25;
        fx.rain.push(r);
      }
    }
    // Neon nitro: speed lines rushing past the road
    if (now < nitroUntil && progRect) {
      streakAcc += dt * 55;
      while (streakAcc > 1) {
        streakAcc--;
        eggFx.streaks.push({ x: progRect.x + progRect.w + 30 + Math.random() * 80, y: progRect.y + progRect.h / 2 + (Math.random() - 0.5) * 50,
          len: 30 + Math.random() * 70, v: 900 + Math.random() * 600, c: Math.random() < 0.5 ? "120,240,255" : "255,92,220", life: 0, max: 0.9 });
      }
    }
    const any = eggFx.smoke.length || eggFx.rings.length || eggFx.sparks.length || eggFx.clouds.length || eggFx.streaks.length || eggFx.drops.length;
    if (!any && !topHad) return;
    topHad = !!any;
    tctx.clearRect(0, 0, W, H);
    for (let i = eggFx.smoke.length - 1; i >= 0; i--) {
      const s = eggFx.smoke[i];
      s.life += dt;
      if (s.life > s.max) { eggFx.smoke.splice(i, 1); continue; }
      const k = s.life / s.max;
      s.y += s.vy * dt;
      s.x = s.x0 + Math.sin(s.life * 1.5 + s.ph) * (1 + (s.wisp ? 13 : 16) * k) + k * k * (s.wisp ? 12 : 14);
      s.s += (s.wisp ? 5 + 16 * k : 6 + 10 * k) * dt;
      tctx.globalAlpha = s.a * Math.min(1, s.life * 3) * (1 - k) * (1 - k);
      tctx.drawImage(smokeSprites.joint, s.x - s.s / 2, s.y - s.s / 2, s.s, s.s);
    }
    for (let i = eggFx.clouds.length - 1; i >= 0; i--) {
      const c = eggFx.clouds[i];
      c.life += dt;
      if (c.life > c.max) { eggFx.clouds.splice(i, 1); continue; }
      const k = c.life / c.max;
      c.vx *= Math.pow(0.35, dt);
      c.vy = c.vy * Math.pow(0.6, dt) - 6 * dt; // drag, then a slow buoyant rise
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.s += c.grow * dt * (1 - k * 0.5);
      c.rot += c.vr * dt;
      tctx.save();
      tctx.translate(c.x, c.y);
      tctx.rotate(c.rot);
      tctx.globalAlpha = c.a * Math.min(1, c.life * 5) * Math.pow(1 - k, 1.6);
      tctx.drawImage(c.spr, -c.s / 2, -c.s / 2, c.s, c.s);
      tctx.restore();
    }
    for (let i = eggFx.rings.length - 1; i >= 0; i--) {
      const r = eggFx.rings[i];
      r.life += dt;
      if (r.life <= 0) continue;
      if (r.life > r.max) { eggFx.rings.splice(i, 1); continue; }
      const k = r.life / r.max;
      tctx.beginPath();
      if (r.flat) {
        tctx.globalAlpha = 0.7 * (1 - k) * Math.min(1, r.life * 4);
        tctx.strokeStyle = "rgb(225,238,255)";
        tctx.lineWidth = 1.6;
        const rad = 6 + 90 * k;
        tctx.ellipse(r.x, r.y, rad, rad * 0.3, 0, 0, 6.283);
      } else {
        r.y += r.vy * dt;
        r.x += Math.sin(r.life * 1.3) * 0.3;
        tctx.globalAlpha = 0.42 * (1 - k) * Math.min(1, r.life * 4);
        tctx.strokeStyle = "rgb(232,228,218)";
        tctx.lineWidth = 1 + 3 * (1 - k);
        const rad = 5 + 26 * k;
        tctx.ellipse(r.x, r.y, rad, rad * 0.45, 0, 0, 6.283);
      }
      tctx.stroke();
    }
    // Lo-Fi big raindrops: cling for a moment, then slide down the glass leaving a beaded trail
    for (let i = eggFx.drops.length - 1; i >= 0; i--) {
      const d = eggFx.drops[i];
      d.life += dt;
      if (d.life > 0.35) d.v = Math.min(240, d.v + 180 * dt);
      d.y += d.v * dt;
      d.x = d.x0 + Math.sin(d.life * 3 + d.ph) * 2.5;
      if (d.v > 0 && (!d.trail.length || d.y - d.trail[d.trail.length - 1][1] > 9)) d.trail.push([d.x, d.y - d.r]);
      if (d.y > d.bottom) { eggFx.drops.splice(i, 1); continue; }
      tctx.globalAlpha = 1;
      for (const [tx, ty] of d.trail.slice(-14)) {
        tctx.fillStyle = "rgba(220,230,255,.22)";
        tctx.beginPath();
        tctx.arc(tx, ty, 1.3, 0, 6.283);
        tctx.fill();
      }
      const g = tctx.createRadialGradient(d.x - d.r * 0.3, d.y - d.r * 0.4, 0, d.x, d.y, d.r * 1.3);
      g.addColorStop(0, "rgba(255,255,255,.55)");
      g.addColorStop(0.35, "rgba(200,215,255,.12)");
      g.addColorStop(0.8, "rgba(170,190,240,.35)");
      g.addColorStop(1, "rgba(40,50,90,.45)");
      tctx.fillStyle = g;
      tctx.beginPath();
      tctx.moveTo(d.x, d.y - d.r * 1.9);
      tctx.quadraticCurveTo(d.x + d.r * 1.05, d.y - d.r * 0.2, d.x, d.y + d.r);
      tctx.quadraticCurveTo(d.x - d.r * 1.05, d.y - d.r * 0.2, d.x, d.y - d.r * 1.9);
      tctx.fill();
      tctx.fillStyle = "rgba(255,255,255,.8)";
      tctx.beginPath();
      tctx.arc(d.x - d.r * 0.35, d.y - d.r * 0.35, d.r * 0.22, 0, 6.283);
      tctx.fill();
    }
    tctx.globalCompositeOperation = "lighter";
    for (let i = eggFx.streaks.length - 1; i >= 0; i--) {
      const s = eggFx.streaks[i];
      s.life += dt;
      s.x -= s.v * dt;
      if (s.life > s.max || s.x + s.len < (progRect ? progRect.x - 120 : 0)) { eggFx.streaks.splice(i, 1); continue; }
      tctx.globalAlpha = 0.45 * (1 - s.life / s.max);
      tctx.strokeStyle = `rgb(${s.c})`;
      tctx.lineWidth = 1.2;
      tctx.beginPath();
      tctx.moveTo(s.x, s.y);
      tctx.lineTo(s.x + s.len, s.y);
      tctx.stroke();
    }
    for (let i = eggFx.sparks.length - 1; i >= 0; i--) {
      const p = eggFx.sparks[i];
      p.life += dt;
      if (p.life > p.max) { eggFx.sparks.splice(i, 1); continue; }
      const k = p.life / p.max;
      if (p.streak) {
        p.vy += 260 * dt;
        p.vx *= Math.pow(0.4, dt);
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        tctx.strokeStyle = `rgb(${p.c})`;
        for (const [w, a] of [[4, 0.18], [1.4, 0.95]]) {
          tctx.globalAlpha = a * (1 - k);
          tctx.lineWidth = w;
          tctx.beginPath();
          tctx.moveTo(p.x - p.vx * 0.045, p.y - p.vy * 0.045);
          tctx.lineTo(p.x, p.y);
          tctx.stroke();
        }
        continue;
      }
      p.vy += 30 * dt;
      p.vx *= 0.98;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      tctx.globalAlpha = 1 - k;
      const sz = p.s * 7;
      tctx.drawImage(tintSprite(p.c), p.x - sz / 2, p.y - sz / 2, sz, sz);
    }
    tctx.globalCompositeOperation = "source-over";
    tctx.globalAlpha = 1;
  }

  // ---------- Main loop (writes only; layout is never read here) ----------
  let lastFrame = 0, lastSec = -1, lastPlaying = null, lastFrac = 0, lastFracKey = -1;
  function loop(now) {
    const dt = Math.min(0.05, (now - (lastFrame || now)) / 1000);
    lastFrame = now;
    const pos = getProgress();
    const playing = isPlaying();
    if (playing !== lastPlaying) { lastPlaying = playing; syncPlaying(); }
    update(false, pos);
    drawFx(dt, now / 1000, playing);
    driveSpin(dt, playing);
    driveParallax(dt, now / 1000);
    maybeShootingStar(dt);
    eggTick(dt, pos, playing);
    driveViz(dt, pos, playing);
    drawTop(dt, playing);
    const dur = getDuration() || 0;
    const frac = dur ? Math.round(Math.min(1, pos / dur) * 2000) / 2000 : 0;
    lastFrac = frac;
    if (frac !== lastFracKey) { lastFracKey = frac; prog.style.setProperty("--frac", frac); }
    const sec = Math.floor(pos / 1000);
    if (sec !== lastSec) { lastSec = sec; timeNow.textContent = fmt(pos); timeEnd.textContent = fmt(dur); }
    raf = requestAnimationFrame(loop);
  }

  // ---------- Open / close ----------
  function open() {
    if (visible) return;
    const sb = document.querySelector('[data-testid="lyrics-button"]');
    if (sb && (sb.getAttribute("data-active") === "true" || sb.getAttribute("aria-pressed") === "true")) sb.click();
    if (root.parentElement !== document.body) document.body.appendChild(root);
    root.classList.add("ml-show");
    visible = true;
    plBtn.classList.add("ml-on");
    resizeCanvas();
    loadTrack();
    lastPlaying = null;
    lastFrame = 0;
    lastFracKey = -1;
    setTimeout(() => { measureScene(); fxReset(); }, 80);
    clockEggs();
    if (!raf) raf = requestAnimationFrame(loop);
    setTimeout(() => update(true), 60);
    wake();
  }

  function close() {
    if (!visible) return;
    root.classList.remove("ml-show");
    setPanel(false);
    visible = false;
    plBtn.classList.remove("ml-on");
    cancelAnimationFrame(raf);
    raf = 0;
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  // "Arrow Mode" button in the player bar, placed just left of Spotify's lyrics button.
  const plBtn = document.createElement("button");
  plBtn.id = "ml-pl-button";
  plBtn.title = "Arrow Mode";
  plBtn.setAttribute("aria-label", "Arrow Mode");
  plBtn.textContent = "Arrow Mode";
  plBtn.onclick = () => (visible ? close() : open());
  const placeButton = () => {
    const lb = document.querySelector('[data-testid="lyrics-button"]');
    if (lb && lb.parentElement && (plBtn.parentElement !== lb.parentElement || plBtn.nextElementSibling !== lb)) {
      lb.parentElement.insertBefore(plBtn, lb);
    }
  };
  placeButton();
  setInterval(placeButton, 1000); // Spotify sometimes rebuilds the player bar

  let idleTimer = 0;
  function wake() {
    root.classList.remove("ml-idle");
    clearTimeout(idleTimer);
    idleTimer = setTimeout(() => visible && !panelOpen && root.classList.add("ml-idle"), 2500);
  }
  root.addEventListener("mousemove", (e) => {
    wake();
    if (W && H) { tmx = (e.clientX / W) * 2 - 1; tmy = (e.clientY / H) * 2 - 1; }
  });

  document.addEventListener("keydown", (e) => {
    if (!visible) return;
    if (e.key === "Escape") {
      if (document.fullscreenElement) return;
      if (panelOpen) setPanel(false);
      else close();
      return;
    }
    onEggKey(e);
  });

  function syncPlaying() {
    const playing = isPlaying();
    root.classList.toggle("ml-paused", !playing);
    playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
    playBtn.title = playing ? "Pause" : "Play";
  }
  Spicetify.Player.addEventListener("songchange", () => { if (visible) loadTrack(); });

  let measureTimer = 0;
  window.addEventListener("resize", () => {
    if (!visible) return;
    resizeCanvas();
    center();
    clearTimeout(measureTimer);
    measureTimer = setTimeout(() => { measureScene(); fxReset(); }, 150);
  });
  new ResizeObserver(() => center()).observe(lyricsEl);
  // The camera drift moves the painting slowly; keep smoke sources aligned (cheap, every few seconds)
  setInterval(() => { if (visible && artStage) measureScene(); }, 4000);
  // The art file may load after this extension: rebuild the current scene when it arrives
  window.addEventListener("arrow-art", () => { if (artFor(settings.theme)) { builtTheme = null; applySettings(); } });

  // For troubleshooting from Spotify's developer tools
  window.PLLyrics = {
    state: () => ({ visible, curUri, lines: lines.length, synced, theme: settings.theme, settings: { ...settings } }),
    themes: () => THEMES.map((t) => t.id),
    setTheme: (id) => THEME[id] && set("theme", id),
    set: (k, v) => set(k, v),
    fx: () => ({ ...Object.fromEntries(Object.entries(fx).map(([k, v]) => [k, v.length])), regions: Object.keys(regions), emitters: emitters.length }),
    viz: () => ({ on: vizOn(), hasAnalysis: !!viz, drops: viz ? viz.drops.map((d) => Math.round(d.t)) : [], energy: +energy.toFixed(2), kick: +kick.toFixed(2), particles: vparts.length, center: vc }),
    _noLyrics: () => { clearLines(); msgEl.textContent = "No lyrics for this song"; noLyricsSoon(curUri); }, // simulates a song without lyrics (testing)
    _drop: () => vizOn() && vc && dropHit(1),
    _eggTick: (posMs) => eggTick(0.016, posMs, true), // replays the in-song egg timing at a given position (testing)
    _try: (name) => ({ exhale, downpour, lightning, petalShower, star: () => { shootIn = 0; }, flash: () => flashClass("egg-flash-car", 1600) }[name] || (() => {}))(),
    eggs: () => ({ clouds: eggFx.clouds.length, drops: eggFx.drops.length, streaks: eggFx.streaks.length, rings: eggFx.rings.length, sparks: eggFx.sparks.length, smoke: eggFx.smoke.length, classes: [...root.classList].filter((c) => c.startsWith("egg-")) }),
  };

  applySettings();
  syncPlaying();
})();
