// Arrow Mode: ethereal, Apple Music-style synced lyrics for Spotify (Spicetify extension)
// Opens fullscreen from its own "Arrow Mode" button in the player bar. Spotify's own lyrics
// view is never modified. Settings are saved under "my-lyrics:settings".
//
// Visual Themes
//   THEMES   one entry per theme: palette, effects (fx) and brand icon. The only source of truth.
//   SCENES   one builder per theme returning its layered SVG/CSS environment.
//   CSS      scene classes use a unique prefix per theme (sd-, lf-, cy-, gt-, sw-, cs-, zn-, nr-);
//            lyrics, controls and progress bar are themed through #ml-root[data-theme] variables.
//   FX       one canvas for small particles (leaves, petals, rain, dust, smoke), driven by the one
//            animation loop that also drives lyric sync. The loop never reads layout; positions are
//            measured only when a scene is built or the window is resized.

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
  const reducedMotion = window.matchMedia ? window.matchMedia("(prefers-reduced-motion: reduce)") : { matches: false };

  // ---------- Small helpers ----------
  const svgUrl = (s) => 'url("data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s) + '")';
  const hashStr = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  const seeded = (a) => () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const f1 = (n) => Math.round(n * 10) / 10;
  // Cubic bezier point and tangent angle (degrees), for placing leaves and blossoms along branches
  const bez = (c, t) => {
    const u = 1 - t;
    const k = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t];
    return [k[0] * c[0][0] + k[1] * c[1][0] + k[2] * c[2][0] + k[3] * c[3][0], k[0] * c[0][1] + k[1] * c[1][1] + k[2] * c[2][1] + k[3] * c[3][1]];
  };
  const bezAngle = (c, t) => {
    const a = bez(c, Math.max(0, t - 0.01)), b = bez(c, Math.min(1, t + 0.01));
    return (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  };
  const curvePath = (c) => `M${c[0][0]} ${c[0][1]}C${c[1][0]} ${c[1][1]} ${c[2][0]} ${c[2][1]} ${c[3][0]} ${c[3][1]}`;

  // Static textures, generated locally (no network requests)
  const GRAIN = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='160' height='160'><filter id='g'><feTurbulence type='fractalNoise' baseFrequency='.85' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#g)'/></svg>");
  const WASHI = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='420' height='420'><filter id='w'><feTurbulence type='fractalNoise' baseFrequency='.03 .09' numOctaves='3' seed='3' stitchTiles='stitch'/><feColorMatrix values='0 0 0 0 .55  0 0 0 0 .47  0 0 0 0 .38  0 0 0 -1.2 .95'/></filter><rect width='100%' height='100%' filter='url(#w)'/></svg>");
  const STONE = svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='300' height='300'><filter id='s'><feTurbulence type='fractalNoise' baseFrequency='.05' numOctaves='4' seed='4' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='100%' height='100%' filter='url(#s)'/></svg>");

  // ---------- Visual Themes (single source of truth) ----------
  const TRISHUL =
    '<svg viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round">' +
    '<path d="M12 3v18M7 5c0 4 2 6.5 5 6.5S17 9 17 5"/></g>' +
    '<path d="M12 1.5l-1.6 2.6h3.2zM6.2 3.6L7 6.2 8.4 4.4zM17.8 3.6L17 6.2 15.6 4.4z" fill="currentColor"/>' +
    '<path d="M9.6 14.2h4.8L12 16.4zM9.6 18.6h4.8L12 16.4z" fill="currentColor"/></svg>';
  // text/shimmer/glow: lyric palette while the theme is active. glowScale tones glow per theme.
  // fx: canvas effects. Counts scale with the "Floating lights & ambience" slider (0 turns them off).
  const THEMES = [
    { id: "default", label: "Default" },
    { id: "sadhu", label: "420 / Sadhū", text: "#f2e6cc", shimmer: "#f0b257", glow: "#d9963c", glowScale: 0.75, icon: TRISHUL,
      fx: { motes: { n: 16, rgb: "255,212,140", region: "rays", speed: 0.25 }, leaves: { n: 5, region: "canopy" }, smoke: { emit: "incense", rate: 3.2 } } },
    { id: "lofi", label: "Lo-Fi", text: "#f4e7d6", shimmer: "#ffc98c", glow: "#c3a8e8", glowScale: 0.6,
      fx: { rain: { n: 44, region: "win" }, drops: { n: 9, region: "win" }, smoke: { emit: "steam", rate: 2.4 } } },
    { id: "cyberpunk", label: "Cyberpunk", text: "#e6f8ff", shimmer: "#7df3ff", glow: "#18d6ff", glowScale: 0.75, fx: {} },
    { id: "gothic", label: "Gothic", text: "#f0e4cd", shimmer: "#e3c071", glow: "#b0414c", glowScale: 0.7,
      fx: { motes: { n: 26, rgb: "255,226,176", region: "beams", speed: 0.12 } } },
    { id: "synthwave", label: "Synthwave", text: "#fff2fb", shimmer: "#ffb6e6", glow: "#c76bff", glowScale: 0.7, fx: {} },
    { id: "cosmic", label: "Cosmic", text: "#eceef9", shimmer: "#d2c6ff", glow: "#8f7dff", glowScale: 0.7, shootingStars: true, fx: {} },
    { id: "zen", label: "Zen", text: "#3b3029", shimmer: "#e7a2b6", glow: "#f6d3dc", glowScale: 0.35,
      fx: { petals: { n: 11, region: "blossom" } } },
    { id: "noir", label: "Midnight Noir", text: "#efe9dc", shimmer: "#ecd8a2", glow: "#c9b077", glowScale: 0.5,
      fx: { motes: { n: 9, rgb: "230,210,160", speed: 0.12 } } },
  ];
  const THEME = Object.fromEntries(THEMES.map((t) => [t.id, t]));
  // Painted artwork, packed by build-arrow-art.sh into the arrow-art.js extension (window.ArrowArt)
  const artFor = (id) => (window.ArrowArt && window.ArrowArt[id] && window.ArrowArt[id].background ? window.ArrowArt[id] : null);

  // ---------- Settings ----------
  const KEY = "my-lyrics:settings";
  const MODES = [
    ["focus", "Focus"],
    ["fill", "Fill"],
    ["simple", "Simple"],
    ["three", "3 Lines"],
  ];
  const BG_STYLES = [
    ["moving", "Moving art"],
    ["still", "Still art"],
    ["aurora", "Aurora"],
    ["solid", "Solid color"],
    ["black", "Black"],
  ];
  const DEFAULTS = {
    mode: "focus",
    fontSize: 44,
    showInfo: true,
    textColor: "#ffffff",
    shimmer: true,
    shimmerColor: "#ffd9f6",
    shimmerSpeed: 3.4,     // seconds per sweep (when not following the lyrics)
    shimmerSync: true,     // sweep across each line as it's sung
    glowStrength: 1,       // 0 = off, 2 = strong
    glowFromAlbum: true,
    glowColor: "#cdb8ff",
    bgStyle: "moving",
    bgBlur: 90,            // px
    bgDim: 0.45,           // 0 = bright, 0.9 = very dark
    bgSpeed: 1,            // motion speed multiplier
    bgColor: "#1a1530",
    particles: 80,         // floating lights (Default) / ambient effects amount (themes); 0 = off
    orbs: true,            // soft floating light orbs
    theme: "default",      // Visual Theme id (see THEMES)
    artBlur: 5,            // px blur on painted theme backgrounds
    artDim: 0.42,          // darkening on painted theme backgrounds (stronger behind the lyrics)
    artMotion: true,       // slow camera drift + mouse parallax on painted backgrounds
  };
  const settings = { ...DEFAULTS };
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || "{}");
    Object.assign(settings, saved);
    if (saved.mode420 && !saved.theme) settings.theme = "sadhu"; // the old standalone 4:20 mode lives on as the Sadhū theme
  } catch {}
  delete settings.mode420;
  if (!THEME[settings.theme]) settings.theme = "default";
  const save = () => localStorage.setItem(KEY, JSON.stringify(settings));

  // ---------- Styles ----------
  document.getElementById("my-lyrics-style")?.remove();
  const style = document.createElement("style");
  style.id = "my-lyrics-style";
  style.textContent = `
#ml-pl-button{all:unset;cursor:pointer;display:inline-flex;align-items:center;height:26px;padding:0 11px;border-radius:999px;flex:none;margin:0 4px;
  font-size:11px;font-weight:700;letter-spacing:.02em;white-space:nowrap;color:var(--text-subdued,#b3b3b3);
  box-shadow:0 0 0 1px rgba(255,255,255,.25) inset;transition:color .15s,box-shadow .15s,transform .15s}
#ml-pl-button:hover{color:#fff;transform:scale(1.04);box-shadow:0 0 0 1px rgba(255,255,255,.6) inset}
#ml-pl-button.ml-on{color:#000;background:var(--text-bright-accent,#1ed760);box-shadow:0 0 12px rgba(30,215,96,.5)}

#ml-root{position:fixed;inset:0;z-index:9999;overflow:hidden;color:var(--ml-text);display:none;background:#0c0b12;user-select:none;
  --ml-glow:#cdb8ff;--c1:#6c5ce7;--c2:#e17aa8;--c3:#3fb6c9;--ml-art:none;transition:background-color .9s ease}
#ml-root.ml-show{display:block;animation:ml-in .6s ease}
@keyframes ml-in{from{opacity:0;transform:scale(1.02)}to{opacity:1;transform:none}}

/* ----- Background (Default theme) ----- */
.ml-bg,.ml-aura,.ml-shade{transition:opacity .9s ease,visibility 0s}
#ml-root:not([data-theme="default"]) :is(.ml-bg,.ml-aura,.ml-shade){opacity:0;visibility:hidden;transition:opacity .9s ease,visibility 0s .9s}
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
#ml-root[data-theme="default"][data-bg="solid"]{background:var(--bg-color)}
#ml-root[data-theme="default"][data-bg="black"]{background:#040406}
#ml-root[data-bg="solid"] .ml-bg,#ml-root[data-bg="black"] .ml-bg{display:none}
.ml-aura{position:absolute;width:75vmax;height:75vmax;border-radius:50%;pointer-events:none;mix-blend-mode:screen;filter:blur(30px)}
.ml-aura.x{left:-25vmax;top:-30vmax;background:radial-gradient(circle,var(--ml-glow) 0%,transparent 62%);opacity:.28;
  animation:ml-float1 calc(30s / var(--bg-speed,1)) ease-in-out infinite alternate}
.ml-aura.y{right:-30vmax;bottom:-35vmax;background:radial-gradient(circle,#ffffff 0%,transparent 58%);opacity:.09;
  animation:ml-float2 calc(38s / var(--bg-speed,1)) ease-in-out infinite alternate}
@keyframes ml-float1{to{transform:translate(28vmax,22vmax) scale(1.2)}}
@keyframes ml-float2{to{transform:translate(-22vmax,-18vmax) scale(.85)}}
#ml-root[data-orbs="0"] .ml-aura{display:none}
#ml-root[data-bg="still"] .ml-aura{animation:none}
.ml-shade{position:absolute;inset:0;pointer-events:none;
  background:radial-gradient(ellipse at 60% 50%,rgba(0,0,0,calc(var(--bg-dim,.45) * .3)),rgba(0,0,0,calc(var(--bg-dim,.45) + .15)))}
#ml-root.ml-paused .ml-blob,#ml-root.ml-paused .ml-aura{animation-play-state:paused}
canvas.ml-fx{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;transition:opacity .9s ease}

/* ----- Toolbar and bottom controls (fade out when the mouse is still) ----- */
.ml-toolbar,.ml-controls{transition:opacity .4s,background .9s,box-shadow .9s;font-family:var(--ui-font,inherit);
  background:var(--ui-bg,rgba(0,0,0,.22));backdrop-filter:blur(14px);box-shadow:0 0 0 1px var(--ui-line,rgba(255,255,255,.08)) inset}
.ml-toolbar{position:absolute;top:18px;right:18px;z-index:4;display:flex;flex-wrap:wrap;justify-content:flex-end;gap:4px;align-items:center;padding:5px;
  border-radius:var(--ui-radius,999px);max-width:calc(100% - 36px);box-sizing:border-box}
.ml-toolbar button,.ml-controls button,.ml-panel button{all:unset;cursor:pointer}
.ml-toolbar button{font-size:12px;font-weight:600;padding:6px 12px;border-radius:var(--ui-radius,999px);color:var(--ui-text,rgba(255,255,255,.85));white-space:nowrap;
  transition:background .2s,color .2s}
.ml-toolbar button:hover{background:color-mix(in srgb,var(--ui-accent,#fff) 16%,transparent);color:#fff}
.ml-toolbar button.on{background:var(--ui-accent,rgba(255,255,255,.92));color:var(--ui-ink,#000);
  box-shadow:0 0 14px color-mix(in srgb,var(--ui-accent,#fff) 40%,transparent)}
.ml-sep{width:1px;height:18px;background:var(--ui-line,rgba(255,255,255,.22));margin:0 4px}
.ml-select{all:unset;cursor:pointer;font-size:12px;font-weight:600;color:var(--ui-text,rgba(255,255,255,.9));padding:6px 28px 6px 12px;border-radius:var(--ui-radius,999px);
  background:color-mix(in srgb,var(--ui-accent,#fff) 10%,transparent) ${svgUrl("<svg xmlns='http://www.w3.org/2000/svg' width='10' height='6'><path d='M1 1l4 4 4-4' fill='none' stroke='white' stroke-width='1.5'/></svg>")} no-repeat right 11px center;
  box-shadow:0 0 0 1px color-mix(in srgb,var(--ui-accent,#fff) 30%,transparent) inset;white-space:nowrap;transition:background-color .2s}
.ml-select:hover{background-color:color-mix(in srgb,var(--ui-accent,#fff) 20%,transparent)}
.ml-select option{background:#1b1824;color:#fff}
.ml-controls{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);z-index:3;display:flex;align-items:center;gap:12px;
  padding:8px 18px;border-radius:var(--ui-radius,999px);width:min(620px,84%);box-sizing:border-box;color:var(--ui-text,#fff)}
.ml-controls button{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;color:var(--ui-text,#fff);opacity:.85;flex:none;transition:background .2s,opacity .2s}
.ml-controls button:hover{opacity:1;background:color-mix(in srgb,var(--ui-accent,#fff) 16%,transparent)}
.ml-controls button.ml-play{width:40px;height:40px;background:var(--ui-accent,rgba(255,255,255,.92));color:var(--ui-ink,#000);opacity:1;
  box-shadow:0 0 16px color-mix(in srgb,var(--ui-accent,#fff) 38%,transparent)}
.ml-controls svg{width:16px;height:16px;fill:currentColor}
.ml-time{font-size:11px;opacity:.7;font-variant-numeric:tabular-nums;min-width:36px;text-align:center;flex:none}
#ml-root.ml-idle{cursor:none}
#ml-root.ml-idle .ml-toolbar,#ml-root.ml-idle .ml-controls{opacity:0;pointer-events:none}

/* ----- Progress bar (shared structure; each theme restyles it) ----- */
.ml-prog{flex:1;height:24px;position:relative;cursor:pointer;--frac:0}
.ml-prog > div{position:absolute;pointer-events:none}
.ml-prog-track{left:0;right:0;top:50%;height:4px;transform:translateY(-50%);border-radius:2px;background:rgba(255,255,255,.2)}
.ml-prog-fill{left:0;top:50%;height:4px;width:calc(var(--frac) * 100%);transform:translateY(-50%);border-radius:2px;background:#fff;box-shadow:0 0 10px rgba(255,255,255,.8)}
.ml-prog-extra{inset:0}
.ml-prog-thumb{top:50%;left:calc(var(--frac) * 100%);width:10px;height:10px;transform:translate(-50%,-50%);border-radius:50%;background:#fff;opacity:0;transition:opacity .2s}
.ml-prog:hover .ml-prog-thumb{opacity:1}

/* ----- Customize panel ----- */
.ml-panel{position:absolute;top:66px;right:18px;z-index:5;width:300px;max-height:calc(100% - 170px);overflow-y:auto;box-sizing:border-box;
  padding:0 16px 16px;border-radius:16px;color:#fff;font-size:13px;display:none;
  background:var(--panel-bg,rgba(12,10,20,.6));backdrop-filter:blur(22px) saturate(1.3);box-shadow:0 0 0 1px var(--ui-line,rgba(255,255,255,.1)) inset,0 20px 60px rgba(0,0,0,.4)}
#ml-root.ml-panel-open .ml-panel{display:block}
.ml-panel-head{display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;margin:0 -16px;padding:12px 16px 8px;z-index:1;font-weight:700;font-size:14px;
  background:var(--panel-head,rgba(22,19,32,.97))}
.ml-panel-head button{padding:2px 8px;border-radius:999px;opacity:.75}
.ml-panel-head button:hover{opacity:1;background:rgba(255,255,255,.12)}
.ml-sec{margin:14px 0 6px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.55}
.ml-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:5px 0}
.ml-row.ml-col{flex-direction:column;align-items:stretch;gap:4px}
.ml-row .ml-select{flex:none}
.ml-hint{font-size:12px;line-height:1.4;opacity:.6}
.ml-top{display:flex;justify-content:space-between;gap:10px}
.ml-val{opacity:.6;font-variant-numeric:tabular-nums}
.ml-panel input[type=range]{width:100%;accent-color:var(--ui-accent,#fff);margin:0;cursor:pointer}
.ml-panel input[type=color]{width:34px;height:22px;padding:0;border:none;border-radius:6px;background:none;cursor:pointer}
.ml-panel input[type=color]::-webkit-color-swatch-wrapper{padding:0}
.ml-panel input[type=color]::-webkit-color-swatch{border:1px solid rgba(255,255,255,.35);border-radius:6px}
.ml-panel .ml-switch{width:34px;height:20px;border-radius:999px;background:rgba(255,255,255,.22);position:relative;transition:background .2s;flex:none}
.ml-panel .ml-switch::after{content:"";position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:#fff;transition:transform .2s}
.ml-panel .ml-switch.on{background:var(--ui-accent,rgba(255,255,255,.85))}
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
.ml-cover{width:100%;aspect-ratio:1;border-radius:var(--cover-radius,14px);object-fit:cover;margin-bottom:18px;background:rgba(255,255,255,.08);
  box-shadow:var(--cover-frame,0 0 0 0 transparent),0 24px 70px rgba(0,0,0,.45),0 0 calc(50px * var(--glow-k,1)) color-mix(in srgb,var(--ml-glow) calc(45% * min(var(--glow-k,1),2)),transparent)}
.ml-title{font-size:24px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:var(--ml-font,inherit);
  text-shadow:0 0 calc(18px * var(--glow-k,1)) color-mix(in srgb,var(--ml-glow) 60%,transparent)}
.ml-artist{font-size:17px;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-family:var(--ml-font,inherit)}

/* ----- Lyrics -----
   Each line has two layers: .ml-g (glow, on its own compositor layer, only fades in/out) and .ml-t (the text,
   which carries the shimmer). Keeping the glow off the shimmering text means nothing is re-blurred each frame. */
.ml-lyrics{position:relative;height:100%;overflow:hidden;min-width:0;padding:0 48px;margin:0 -48px;
  -webkit-mask-image:linear-gradient(transparent,#000 18%,#000 82%,transparent);mask-image:linear-gradient(transparent,#000 18%,#000 82%,transparent)}
.ml-list{position:absolute;left:48px;right:48px;top:0;transition:transform .8s cubic-bezier(.22,.9,.3,1);will-change:transform}
.ml-line{position:relative;font-size:var(--ml-size,44px);font-weight:var(--ml-weight,800);font-family:var(--ml-font,inherit);font-style:var(--ml-style,normal);
  line-height:var(--ml-lh,1.22);letter-spacing:var(--ml-tracking,-.01em);padding:calc(var(--ml-size,44px) * var(--ml-gap,.28)) 0;
  cursor:pointer;transform-origin:left center;opacity:var(--ml-dim,.35);transition:opacity .6s ease,filter .6s ease,transform .6s ease;overflow-wrap:break-word}
.ml-g{position:absolute;inset:0;padding:inherit;color:transparent;pointer-events:none;opacity:0;transition:opacity .7s ease;will-change:opacity;
  text-shadow:0 0 calc(8px * var(--glow-k,1)) var(--hl-inner,rgba(255,255,255,.55)),0 0 calc(26px * var(--glow-k,1)) var(--ml-glow)}
.ml-line.active .ml-g{opacity:clamp(0,calc(var(--glow-k,1) * 4),1)}
.ml-t{position:relative}
.ml-line.active{opacity:1}
.ml-line:not(.active):hover{opacity:.75 !important;filter:none !important}
.ml-msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:600;opacity:.75;text-align:center;pointer-events:none;font-family:var(--ml-font,inherit)}
.ml-msg:empty{display:none}
#ml-root .ml-line.active .ml-t{color:transparent;-webkit-background-clip:text;background-clip:text;
  background-image:linear-gradient(100deg,var(--ml-text) 0%,var(--ml-text) 38%,
    color-mix(in srgb,var(--shimmer-color) 55%,var(--ml-text)) 45%,var(--shimmer-color) 50%,color-mix(in srgb,var(--shimmer-color) 55%,var(--ml-text)) 55%,
    var(--ml-text) 62%,var(--ml-text) 100%);
  background-size:300% 100%;animation:ml-shimmer var(--shimmer-speed,3.4s) linear infinite}
@keyframes ml-shimmer{from{background-position:100% 0}to{background-position:0% 0}}
#ml-root[data-shimmer-sync="1"] .ml-line.active .ml-t{animation:none;background-position:calc(83% - var(--p,0%) * .66) 0;transition:background-position .25s linear}
#ml-root[data-shimmer="0"] .ml-line.active .ml-t{background-image:none;animation:none;color:var(--ml-text);-webkit-background-clip:border-box;background-clip:border-box}
#ml-root[data-mode="focus"] .ml-line{transform:scale(.94)}
#ml-root[data-mode="focus"] .ml-line.active{transform:scale(1)}
#ml-root[data-mode="focus"] .ml-line[data-d="1"]:not(.active){opacity:calc(var(--ml-dim,.35) + .07);filter:blur(.7px)}
#ml-root[data-mode="focus"] .ml-line[data-d="2"]{opacity:calc(var(--ml-dim,.35) - .05);filter:blur(1.6px)}
#ml-root[data-mode="focus"] .ml-line[data-d="3"]{opacity:calc(var(--ml-dim,.35) - .13);filter:blur(2.6px)}
#ml-root[data-mode="focus"] .ml-line[data-d="4"]{opacity:calc(var(--ml-dim,.35) - .2);filter:blur(3.6px)}
#ml-root[data-mode="fill"] .ml-line.active .ml-t{
  background-image:linear-gradient(90deg,var(--ml-text) var(--p,0%),color-mix(in srgb,var(--ml-text) 30%,transparent) calc(var(--p,0%) + 4%));
  background-size:100% 100%;animation:none;transition:none}
#ml-root[data-mode="simple"] .ml-line{opacity:calc(var(--ml-dim,.35) + .05)}
#ml-root[data-mode="simple"] .ml-line.active{opacity:1}
#ml-root[data-mode="three"] .ml-line{text-align:center;transform-origin:center;opacity:0;visibility:hidden;transform:scale(.9)}
#ml-root[data-mode="three"] .ml-line[data-d="0"],
#ml-root[data-mode="three"] .ml-line[data-d="1"]{visibility:visible;opacity:var(--ml-dim,.35);filter:blur(.6px)}
#ml-root[data-mode="three"] .ml-line.active{opacity:1;transform:scale(1);filter:none}
.ml-lyrics.ml-unsynced{overflow-y:auto;-webkit-mask-image:none;mask-image:none}
.ml-unsynced .ml-list{position:static;transform:none !important;padding:8vh 0}
#ml-root .ml-unsynced .ml-line{opacity:.9;visibility:visible;transform:none;filter:none;cursor:default;text-align:left}
.ml-note{font-size:14px;font-weight:600;opacity:.6;margin-bottom:24px}

/* ----- Wordmark ----- */
.ml-brand{position:absolute;top:22px;left:26px;z-index:3;display:flex;align-items:center;gap:8px;font-weight:var(--brand-weight,800);font-size:15px;
  letter-spacing:var(--brand-tracking,.02em);text-transform:var(--brand-case,none);font-family:var(--brand-font,var(--ui-font,inherit));
  color:var(--brand-color,#fff);opacity:.85;text-shadow:0 0 14px color-mix(in srgb,var(--brand-color,#fff) 40%,transparent);pointer-events:none;transition:opacity .4s,color .9s}
.ml-brand svg{width:18px;height:18px;flex:none}
#ml-root.ml-idle .ml-brand{opacity:.35}
@media (max-width:1100px){.ml-brand{display:none !important}}

/* =================== VISUAL THEMES =================== */
.ml-scenes{position:absolute;inset:0;pointer-events:none;overflow:hidden}
.ml-scene{position:absolute;inset:0;overflow:hidden;transition:opacity .9s ease}
.ml-scene.ml-entering,.ml-scene.ml-leaving{opacity:0}
.ml-scene > *{position:absolute}
.ml-scene svg{overflow:visible}
.gt-corner svg,.nr-deco svg{display:block;width:100%;height:100%}

/* Shared motion vocabulary. Every movement uses ease-in-out alternation so loops never jump. */
@keyframes mk-sway{from{transform:rotate(calc(-1 * var(--a,2deg)))}to{transform:rotate(var(--a,2deg))}}
@keyframes mk-unfold{0%{transform:scale(.05) rotate(-38deg);opacity:0}18%{opacity:1}62%{transform:scale(1.05) rotate(4deg)}
  84%{transform:scale(.985) rotate(-1.2deg)}100%{transform:scale(1) rotate(0);opacity:1}}
@keyframes mk-bloom{0%{transform:scale(.1);opacity:0}30%{opacity:1}70%{transform:scale(1.08)}100%{transform:scale(1);opacity:1}}
@keyframes mk-breathe{from{opacity:var(--o1,.5)}to{opacity:var(--o2,1)}}
@keyframes mk-flick{0%{transform:scale(1,1) skewX(0)}30%{transform:scale(.96,1.05) skewX(1.5deg)}60%{transform:scale(1.03,.97) skewX(-1deg)}100%{transform:scale(.98,1.03) skewX(.6deg)}}
@keyframes mk-drift{from{transform:translateX(calc(-1 * var(--x,3%)))}to{transform:translateX(var(--x,3%))}}
@keyframes mk-spin-c{from{transform:translate(-50%,-50%) rotate(0)}to{transform:translate(-50%,-50%) rotate(360deg)}}
.mk-sway{transform-box:view-box;animation:mk-sway var(--t,8s) ease-in-out var(--d,0s) infinite alternate}
.mk-flutter{transform-box:fill-box;transform-origin:50% 100%;animation:mk-sway var(--t,5s) ease-in-out var(--d,0s) infinite alternate}
.mk-unfold{transform-box:fill-box;transform-origin:50% 100%;animation:mk-unfold 2.8s cubic-bezier(.25,.8,.3,1) var(--u,0s) both}
.mk-bloom{transform-box:fill-box;transform-origin:50% 50%;animation:mk-bloom 2.2s cubic-bezier(.25,.8,.3,1) var(--u,0s) both}
.mk-breathe{animation:mk-breathe var(--t,6s) ease-in-out var(--d,0s) infinite alternate}
.mk-flame{transform-box:fill-box;transform-origin:50% 100%;animation:mk-flick var(--t,2.3s) ease-in-out var(--d,0s) infinite alternate}

/* ---------- 1. 420 / Sadhū: Himalayan dusk, temple, banyan, tanpura, incense ---------- */
#ml-root[data-theme="sadhu"]{background:#0a140f;--ml-font:Optima,"Avenir Next",sans-serif;--ml-weight:600;--ml-tracking:.005em;--ml-lh:1.2;--ml-dim:.38;
  --hl-inner:rgba(255,226,170,.55);--ui-font:Optima,"Avenir Next",sans-serif;--ui-bg:rgba(10,18,12,.58);--ui-line:rgba(201,161,90,.38);
  --ui-accent:#d9a55a;--ui-ink:#1a1208;--ui-text:#f2e6cc;--panel-bg:rgba(12,20,14,.78);--panel-head:rgba(16,26,18,.98);
  --brand-color:#e6b870;--brand-tracking:.14em;--brand-case:uppercase;--brand-weight:600;--cover-radius:8px;--cover-frame:0 0 0 1px rgba(201,161,90,.6)}
.sd-sky{inset:0;background:radial-gradient(ellipse 55% 38% at 70% 63%,rgba(236,158,66,.38),transparent 70%),
  radial-gradient(ellipse 70% 55% at 10% -5%,rgba(255,214,140,.14),transparent 60%),
  linear-gradient(180deg,#09150f 0%,#122619 34%,#2b3a22 58%,#18221a 72%,#0a100c 100%)}
.sd-stars{inset:0 0 55% 0;opacity:.5}
.sd-moon{top:9%;left:44%;width:5.4vmin;height:5.4vmin;border-radius:50%;box-shadow:inset -1.1vmin .4vmin 0 0 #e8c07a;transform:rotate(-25deg);
  filter:drop-shadow(0 0 1.4vmin rgba(232,192,122,.45));opacity:.85}
.sd-sun{left:70%;top:62%;width:18vmin;height:18vmin;transform:translate(-50%,-50%);border-radius:50%;
  background:radial-gradient(circle,rgba(255,196,110,.75),rgba(240,150,60,.25) 45%,transparent 70%)}
.sd-yantra{left:62%;top:44%;width:min(74vmin,720px);height:min(74vmin,720px);will-change:transform,opacity;
  animation:mk-spin-c 720s linear infinite,mk-breathe 18s ease-in-out infinite alternate;--o1:.04;--o2:.1}
.sd-far{left:0;right:0;bottom:22%;width:100%;height:42%}
.sd-haze{left:-10%;right:-10%;bottom:22%;height:20%;background:linear-gradient(180deg,transparent,rgba(214,196,150,.10) 55%,transparent);
  filter:blur(8px);will-change:transform;animation:mk-drift 60s ease-in-out infinite alternate;--x:3%}
.sd-hills{left:0;right:0;bottom:0;width:100%;height:36%}
.sd-temple{right:13%;bottom:21%;height:30vmin}
.sd-sadhu{left:38%;bottom:17%;height:15vmin}
.sd-rays{left:-5%;top:-10%;width:70%;height:90%;mix-blend-mode:screen;
  background:repeating-linear-gradient(112deg,rgba(255,214,140,.13) 0 3%,transparent 3% 8%,rgba(255,214,140,.07) 8% 9.5%,transparent 9.5% 15%);
  -webkit-mask-image:radial-gradient(ellipse 90% 80% at 15% 10%,#000,transparent 70%);mask-image:radial-gradient(ellipse 90% 80% at 15% 10%,#000,transparent 70%);
  will-change:opacity;animation:mk-breathe 17s ease-in-out infinite alternate;--o1:.35;--o2:.85}
.sd-tree{left:-1%;top:0;height:78%}
.sd-canopymass{left:-8%;top:-12%;width:52%;height:42%;filter:blur(2.2vmin);opacity:.9;will-change:transform;animation:mk-drift 26s ease-in-out infinite alternate;--x:1.2%;
  background:radial-gradient(ellipse 40% 45% at 30% 40%,#13241a,transparent 70%),radial-gradient(ellipse 35% 35% at 62% 30%,#18301f,transparent 70%),radial-gradient(ellipse 30% 40% at 12% 70%,#102016,transparent 70%)}
.sd-ground{left:0;right:0;bottom:0;width:100%;height:20%}
.sd-ledge{left:0;bottom:0;width:30vmin;height:12vmin}
.sd-tanpura{left:1.2%;bottom:3%;height:52vmin;transform:rotate(-6deg);transform-origin:50% 100%}
.sd-incense{left:calc(1.2% + 13vmin);bottom:6.5vmin;height:10vmin}
.sd-fg{right:-3%;bottom:-6%;height:56vmin;filter:blur(1.2px)}
.sd-glow{inset:0;background:radial-gradient(ellipse 60% 50% at 70% 62%,rgba(255,170,80,.12),transparent 70%);will-change:opacity;
  animation:mk-breathe 23s ease-in-out infinite alternate;--o1:.5;--o2:1}
.sd-vig{inset:0;background:radial-gradient(ellipse at 55% 45%,transparent 45%,rgba(0,0,0,.62))}
.sd-flag{transform-box:fill-box;transform-origin:0 50%;animation:sd-flag 3.6s ease-in-out infinite alternate}
@keyframes sd-flag{from{transform:skewY(-6deg) scaleX(.92)}to{transform:skewY(5deg) scaleX(1.04)}}
.sd-glint{animation:sd-glint 9s ease-in-out infinite alternate}
@keyframes sd-glint{from{transform:translateY(0)}to{transform:translateY(300px)}}
#ml-root[data-theme="sadhu"] .ml-prog{margin-right:16px}
#ml-root[data-theme="sadhu"] .ml-prog-track{height:1px;background:linear-gradient(90deg,rgba(217,137,44,.2),rgba(217,137,44,.65),rgba(217,137,44,.2))}
#ml-root[data-theme="sadhu"] .ml-prog-fill{display:none}
.pg-beads{position:absolute;inset:0;display:flex;align-items:center;justify-content:space-between}
.pg-bead{display:block;width:9px;height:9px;border-radius:50%;position:relative;flex:none;
  background:radial-gradient(circle at 35% 30%,#8e5c38 0,#5e3820 50%,#2e190c 100%);box-shadow:0 1px 2px rgba(0,0,0,.5)}
.pg-bead::before,.pg-bead::after{content:"";position:absolute;inset:0;border-radius:50%}
.pg-bead::before{background:radial-gradient(circle at 35% 30%,#ffd79a 0,#e09a3e 45%,#8b4c17 100%);box-shadow:0 0 6px rgba(233,161,59,.5);
  opacity:clamp(0,calc((var(--frac) - var(--pos)) * 300),1);transition:opacity .8s ease}
.pg-bead::after{background:repeating-conic-gradient(rgba(0,0,0,.32) 0 5deg,transparent 5deg 36deg)}
.pg-guru{position:absolute;right:-15px;top:50%;width:12px;height:12px;transform:translateY(-50%);border-radius:50%;
  background:radial-gradient(circle at 35% 30%,#ecc781,#b8892f 55%,#6b4a12);box-shadow:0 0 6px rgba(226,178,107,.5)}
.pg-guru::after{content:"";position:absolute;left:50%;top:100%;width:7px;height:10px;transform:translateX(-50%);
  background:repeating-linear-gradient(90deg,#d9892c 0 1px,transparent 1px 2px);clip-path:polygon(35% 0,65% 0,100% 100%,0 100%)}
#ml-root[data-theme="sadhu"] .ml-prog-thumb{opacity:1;width:7px;height:7px;background:radial-gradient(circle,#fff2c4 0,#ffb347 40%,#d9531e 85%);
  box-shadow:0 0 8px 3px rgba(255,150,50,.5),0 0 22px 6px rgba(217,137,44,.22)}

/* ---------- 2. Lo-Fi: rainy window, curtains, turntable, desk lamp ---------- */
#ml-root[data-theme="lofi"]{background:#231a22;--ml-font:"American Typewriter","Courier New",serif;--ml-weight:600;--ml-tracking:0;--ml-lh:1.24;--ml-dim:.4;
  --hl-inner:rgba(255,220,180,.45);--ui-font:"American Typewriter",serif;--ui-bg:rgba(34,24,32,.6);--ui-line:rgba(255,200,160,.2);
  --ui-accent:#f1cdb0;--ui-ink:#2a1e24;--ui-text:#f4e7d6;--panel-bg:rgba(34,24,32,.82);--panel-head:rgba(40,29,38,.98);
  --brand-color:#f1cdb0;--brand-tracking:.04em;--brand-weight:600;--cover-radius:4px;--cover-frame:0 0 0 1px rgba(241,205,176,.35)}
.lf-wall{inset:0;background:radial-gradient(ellipse 50% 60% at 88% 78%,rgba(255,172,90,.22),transparent 70%),
  repeating-linear-gradient(90deg,rgba(255,255,255,.012) 0 2px,transparent 2px 46px),linear-gradient(180deg,#2c2029,#211820 70%,#1b1419)}
.lf-win{left:6%;top:6%;width:56%;height:58%;overflow:hidden;border-radius:3px;
  background:linear-gradient(180deg,#1b1a33 0%,#33294a 45%,#5c4561 78%,#7a5868 100%);box-shadow:0 0 0 1.4vmin #2a1f26,0 0 0 1.6vmin #3a2c34,0 2.4vmin 4vmin rgba(0,0,0,.5)}
.lf-win > *{position:absolute}
.lf-skyline{left:0;right:0;bottom:0;width:100%;height:46%;opacity:.55;filter:blur(1.4px)}
.lf-bokeh{inset:0}
.lf-bokeh span{position:absolute;border-radius:50%}
.lf-bokeh .tw{animation:mk-breathe 9s ease-in-out infinite alternate;--o1:.35;--o2:1}
.lf-glass{inset:0;background:linear-gradient(115deg,rgba(255,255,255,.07),transparent 35%,transparent 70%,rgba(255,255,255,.04)),
  radial-gradient(ellipse at 50% 100%,rgba(255,190,150,.12),transparent 60%)}
.lf-mullion{left:calc(50% - .6vmin);top:0;bottom:0;width:1.2vmin;background:#2a1f26;box-shadow:0 0 1vmin rgba(0,0,0,.4)}
.lf-transom{left:0;right:0;top:calc(38% - .6vmin);height:1.2vmin;background:#2a1f26}
.lf-rod{left:3%;width:65%;top:3.4%;height:.6vmin;border-radius:.3vmin;background:linear-gradient(#8a6a4a,#4a3626)}
.lf-curtain{top:3.6%;height:66%;width:9%;transform-origin:50% 0;will-change:transform;animation:lf-curtain 11s ease-in-out infinite alternate}
.lf-curtain.l{left:2.4%}
.lf-curtain.r{left:58.6%;animation-duration:13s;animation-delay:-6s}
@keyframes lf-curtain{0%{transform:skewX(1deg) scaleX(1)}50%{transform:skewX(-.6deg) scaleX(1.02)}100%{transform:skewX(-1.4deg) scaleX(1.01)}}
.lf-sheets{right:5%;top:13%;height:24vmin;transform:rotate(3deg);opacity:.8}
.lf-desk{left:0;right:0;bottom:0;height:19%;
  background:repeating-linear-gradient(91deg,rgba(0,0,0,.07) 0 2px,transparent 2px 23px),linear-gradient(180deg,#6a4532 0,#4a2f22 6%,#2e1d16 100%);
  box-shadow:inset 0 2px 0 rgba(255,210,160,.18),0 -1px 18px rgba(0,0,0,.4)}
.lf-pool{right:6%;bottom:8%;width:40vmin;height:13vmin;border-radius:50%;background:radial-gradient(ellipse,rgba(255,190,110,.34),transparent 70%);
  will-change:opacity;animation:mk-breathe 14s ease-in-out infinite alternate;--o1:.8;--o2:1}
.lf-cone{right:calc(6% + 9vmin);bottom:17%;width:26vmin;height:30vmin;clip-path:polygon(44% 0,64% 0,100% 100%,0 100%);mix-blend-mode:screen;
  background:linear-gradient(180deg,rgba(255,200,120,.32),rgba(255,180,100,.04));will-change:opacity;animation:mk-breathe 14s ease-in-out infinite alternate;--o1:.8;--o2:1}
.lf-lamp{right:6%;bottom:17%;height:34vmin}
.lf-tt{left:4%;bottom:6.5%;width:31vmin;height:21vmin}
.lf-tt > *{position:absolute}
.lf-plinth{inset:0;border-radius:1.2vmin;background:linear-gradient(180deg,#3a2a22,#22170f);box-shadow:0 1.2vmin 2.4vmin rgba(0,0,0,.55),inset 0 1px 0 rgba(255,220,180,.18)}
.lf-platter{left:5%;top:7%;width:18.5vmin;height:18.5vmin;border-radius:50%;background:#121012;box-shadow:0 0 0 .4vmin #2b2224}
.lf-disc{left:5.6%;top:8%;width:17.6vmin;height:17.6vmin;border-radius:50%;will-change:transform;
  background:radial-gradient(circle,#d9a8b4 0 15%,#b8808f 15.5% 17%,#141114 17.5%),
    repeating-radial-gradient(circle,rgba(255,255,255,.05) 0 1px,transparent 1px 3px)}
.lf-disc::after{content:"";position:absolute;left:50%;top:22%;width:8%;height:2%;transform:translateX(-50%);background:rgba(90,50,60,.8);border-radius:2px}
.lf-glare{left:5.6%;top:8%;width:17.6vmin;height:17.6vmin;border-radius:50%;pointer-events:none;
  background:conic-gradient(from 20deg,transparent 0 30deg,rgba(255,255,255,.13) 45deg,transparent 60deg 200deg,rgba(255,255,255,.08) 215deg,transparent 230deg)}
.lf-arm{right:5%;top:8%;height:17vmin}
.lf-phones{right:25%;bottom:16.4%;height:9.5vmin}
.lf-mug{right:37%;bottom:16.8%;height:7.6vmin}
.lf-grain{inset:0;background-image:${GRAIN};opacity:.07;mix-blend-mode:overlay}
.lf-vig{inset:0;background:radial-gradient(ellipse at 40% 40%,transparent 50%,rgba(10,6,10,.55))}
#ml-root[data-theme="lofi"] .ml-prog-track{height:5px;border-radius:1px;background:linear-gradient(180deg,#6a4a3e,#3b2822);box-shadow:inset 0 1px 0 rgba(255,255,255,.12)}
#ml-root[data-theme="lofi"] .ml-prog-fill{height:5px;border-radius:1px;background:linear-gradient(180deg,#ecc39b,#b98763);box-shadow:none}
#ml-root[data-theme="lofi"] .ml-prog-thumb{opacity:1;width:30px;height:20px;border-radius:0;background:none;filter:drop-shadow(0 2px 3px rgba(0,0,0,.4))}
.pg-cassette{display:block}
.pg-cassette .reel{transform-box:fill-box;transform-origin:center}

/* ---------- 3. Cyberpunk: megacity, hologram, wet street ---------- */
#ml-root[data-theme="cyberpunk"]{background:#050817;--ml-font:"Avenir Next Condensed","Avenir Next",sans-serif;--ml-weight:600;--ml-tracking:.015em;--ml-lh:1.16;--ml-dim:.34;
  --hl-inner:rgba(170,245,255,.5);--ui-font:"SF Mono",Menlo,monospace;--ui-bg:rgba(4,10,28,.66);--ui-line:rgba(0,229,255,.4);--ui-accent:#4fe6ff;--ui-ink:#001018;
  --ui-text:#d6f6ff;--ui-radius:6px;--panel-bg:rgba(4,10,28,.85);--panel-head:rgba(6,14,36,.98);
  --brand-color:#8cf0ff;--brand-tracking:.24em;--brand-case:uppercase;--brand-weight:600;--cover-radius:4px;--cover-frame:0 0 0 1px rgba(0,229,255,.5)}
.cy-sky{inset:0;background:radial-gradient(ellipse 80% 40% at 50% 66%,rgba(40,120,200,.28),transparent 70%),
  radial-gradient(ellipse 40% 30% at 80% 22%,rgba(200,60,200,.14),transparent 70%),linear-gradient(180deg,#03050f 0%,#081032 50%,#101a44 70%,#050817 100%)}
.cy-far{left:0;right:0;width:100%;bottom:28%;height:62%;opacity:.7}
.cy-holo{left:70%;top:34%;width:30vmin;height:36vmin;transform:translate(-50%,-50%);opacity:.5}
.cy-mid{left:0;right:0;width:100%;bottom:26%;height:44%}
.cy-fog{left:-10%;right:-10%;bottom:24%;height:22%;background:linear-gradient(180deg,transparent,rgba(80,140,220,.16) 60%,transparent);filter:blur(10px);
  will-change:transform;animation:mk-drift 50s ease-in-out infinite alternate;--x:4%}
.cy-street{left:0;right:0;bottom:0;height:26%;background:linear-gradient(180deg,#0a1230,#04060f);overflow:hidden}
.cy-street > *{position:absolute}
.cy-reflect{left:0;right:0;top:0;width:100%;height:100%;transform:scaleY(-1);transform-origin:50% 50%;opacity:.4;filter:blur(2.5px);
  -webkit-mask-image:linear-gradient(0deg,#000,transparent 75%);mask-image:linear-gradient(0deg,#000,transparent 75%)}
.cy-ripple{inset:0;background:repeating-linear-gradient(180deg,rgba(120,200,255,.06) 0 1px,transparent 1px 7px);will-change:background-position;
  animation:cy-ripple 9s linear infinite}
@keyframes cy-ripple{to{background-position:0 56px}}
.cy-puddle{border-radius:50%;filter:blur(10px)}
.cy-car{width:3.2vmin;height:2px;border-radius:2px;will-change:transform}
.cy-car.a{top:30%;left:-5%;background:linear-gradient(90deg,transparent,#ffd6a0);box-shadow:0 0 8px #ffb070;animation:cy-fly 44s linear infinite}
.cy-car.b{top:22%;left:-5%;background:linear-gradient(90deg,transparent,#9ff3ff);box-shadow:0 0 8px #4fe6ff;animation:cy-fly 63s linear -30s infinite}
@keyframes cy-fly{from{transform:translateX(0)}to{transform:translateX(112vw)}}
.cy-hud{inset:0}
.cy-hud i{position:absolute;width:26px;height:26px;border:0 solid rgba(0,229,255,.4)}
.cy-hud .tl{top:18px;left:18px;border-top-width:1px;border-left-width:1px}
.cy-hud .tr{top:18px;right:18px;border-top-width:1px;border-right-width:1px}
.cy-hud .bl{bottom:18px;left:18px;border-bottom-width:1px;border-left-width:1px}
.cy-hud .br{bottom:18px;right:18px;border-bottom-width:1px;border-right-width:1px}
.cy-tag{position:absolute;bottom:34px;left:30px;font:500 10px/1 "SF Mono",Menlo,monospace;letter-spacing:.2em;color:rgba(0,229,255,.5)}
.cy-tag.r{left:auto;right:30px;color:rgba(255,92,220,.55)}
@media (max-width:1100px){.cy-tag{display:none}}
.cy-blink{animation:mk-breathe 3.6s ease-in-out infinite alternate;--o1:.15;--o2:1}
#ml-root[data-theme="cyberpunk"] .ml-brand{left:56px}
#ml-root[data-theme="cyberpunk"] .ml-prog-track,#ml-root[data-theme="cyberpunk"] .ml-prog-fill{display:none}
.pg-wave{position:absolute;inset:0;display:flex;align-items:center;justify-content:space-between}
.pg-wave i{display:block;width:2px;flex:none;border-radius:1px;background:rgba(124,110,255,.32);position:relative;height:var(--h)}
.pg-wave i::after{content:"";position:absolute;inset:0;border-radius:1px;background:#4fe6ff;box-shadow:0 0 5px rgba(0,229,255,.7);
  opacity:clamp(0,calc((var(--frac) - var(--pos)) * 400),1)}
#ml-root[data-theme="cyberpunk"] .ml-prog-thumb{opacity:1;width:2px;height:24px;border-radius:0;background:#ff5cdc;box-shadow:0 0 8px #ff5cdc}
#ml-root[data-theme="cyberpunk"] .ml-prog-thumb::after{content:"";position:absolute;left:50%;top:-4px;width:6px;height:6px;background:#ff5cdc;transform:translateX(-50%) rotate(45deg)}
#ml-root[data-theme="cyberpunk"] .ml-time{color:#8cf0ff;opacity:.85}

/* ---------- 4. Gothic: cathedral nave, rose window, coloured light, candelabra ---------- */
#ml-root[data-theme="gothic"]{background:#0a0708;--ml-font:Baskerville,"Iowan Old Style",Georgia,serif;--ml-weight:600;--ml-tracking:.005em;--ml-lh:1.18;--ml-dim:.36;
  --hl-inner:rgba(255,226,170,.45);--ui-font:Baskerville,Georgia,serif;--ui-bg:rgba(14,8,10,.64);--ui-line:rgba(201,162,78,.4);--ui-accent:#cfa955;--ui-ink:#1a0b0e;
  --ui-text:#f0e4cd;--ui-radius:4px;--panel-bg:rgba(16,9,11,.85);--panel-head:rgba(22,12,15,.98);
  --brand-color:#dcb862;--brand-tracking:.18em;--brand-case:uppercase;--brand-weight:600;--cover-radius:2px;--cover-frame:0 0 0 1px rgba(201,162,78,.6)}
.gt-stone{inset:0;background:radial-gradient(ellipse 50% 50% at 50% 34%,rgba(120,30,44,.30),transparent 70%),
  repeating-linear-gradient(0deg,rgba(0,0,0,.25) 0 1px,transparent 1px 64px),
  repeating-linear-gradient(90deg,rgba(0,0,0,.18) 0 1px,transparent 1px 128px),linear-gradient(180deg,#130d0e,#0d090a 60%,#070405)}
.gt-tex{inset:0;background-image:${STONE};opacity:.13;mix-blend-mode:overlay}
.gt-nave{left:0;right:0;top:0;width:100%;height:100%}
.gt-window{left:50%;top:4%;height:64%;transform:translateX(-50%);opacity:.5;filter:drop-shadow(0 0 3vmin rgba(160,40,60,.45))}
.gt-beam{top:16%;height:90%;width:14vmin;filter:blur(1.6vmin);mix-blend-mode:screen;transform-origin:50% 0;will-change:opacity}
.gt-beam.a{left:43%;transform:rotate(16deg);background:linear-gradient(180deg,rgba(190,40,70,.32),rgba(190,40,70,0) 85%);animation:mk-breathe 19s ease-in-out infinite alternate;--o1:.45;--o2:1}
.gt-beam.b{left:50%;transform:rotate(9deg);background:linear-gradient(180deg,rgba(60,90,200,.30),rgba(60,90,200,0) 85%);animation:mk-breathe 23s ease-in-out -7s infinite alternate;--o1:.4;--o2:1}
.gt-beam.c{left:55%;transform:rotate(3deg);background:linear-gradient(180deg,rgba(230,180,90,.26),rgba(230,180,90,0) 85%);animation:mk-breathe 17s ease-in-out -11s infinite alternate;--o1:.5;--o2:1}
.gt-candles{bottom:0;height:46vmin}
.gt-candles.l{left:2%}
.gt-candles.r{right:2%;transform:scaleX(-1)}
.gt-halo{width:34vmin;height:34vmin;border-radius:50%;background:radial-gradient(circle,rgba(255,170,80,.22),transparent 65%);will-change:opacity;
  animation:mk-breathe 4.7s ease-in-out infinite alternate;--o1:.75;--o2:1}
.gt-frame{inset:14px;border:1px solid rgba(201,162,78,.28);box-shadow:inset 0 0 0 5px transparent,inset 0 0 0 6px rgba(201,162,78,.1)}
.gt-corner{width:9vmin;height:9vmin}
.gt-vig{inset:0;background:radial-gradient(ellipse at 50% 40%,transparent 38%,rgba(0,0,0,.72))}
#ml-root[data-theme="gothic"] .ml-prog{margin:0 10px}
#ml-root[data-theme="gothic"] .ml-prog-track{height:7px;border-radius:0;background:none;border-top:1px solid rgba(201,162,78,.6);border-bottom:1px solid rgba(201,162,78,.6)}
#ml-root[data-theme="gothic"] .ml-prog-track::before,#ml-root[data-theme="gothic"] .ml-prog-track::after{content:"";position:absolute;top:50%;width:7px;height:7px;
  background:#cfa955;transform:translate(-50%,-50%) rotate(45deg)}
#ml-root[data-theme="gothic"] .ml-prog-track::before{left:0}
#ml-root[data-theme="gothic"] .ml-prog-track::after{left:100%}
#ml-root[data-theme="gothic"] .ml-prog-fill{height:3px;border-radius:0;background:linear-gradient(90deg,#4a0c16,#9b2335);box-shadow:0 0 8px rgba(155,35,53,.6)}
#ml-root[data-theme="gothic"] .ml-prog-thumb{opacity:1;width:8px;height:14px;transform:translate(-50%,-80%);border-radius:50% 50% 50% 50%/62% 62% 38% 38%;
  background:radial-gradient(ellipse at 50% 70%,#fffbe6 0,#ffd27a 35%,#e8892e 70%,rgba(180,60,20,.6) 100%);
  box-shadow:0 0 10px 3px rgba(255,170,80,.4),0 0 24px 8px rgba(255,140,60,.15)}

/* ---------- 5. Synthwave: neon sunset, geometric skyline, grid ---------- */
#ml-root[data-theme="synthwave"]{background:#0d0221;--ml-font:Futura,"Avenir Next",sans-serif;--ml-weight:700;--ml-tracking:.01em;--ml-lh:1.18;--ml-dim:.36;
  --hl-inner:rgba(255,190,240,.45);--ui-bg:rgba(24,6,46,.58);--ui-line:rgba(255,95,210,.4);--ui-accent:#ff8fd4;--ui-ink:#1a0420;--ui-text:#fff0fa;
  --panel-bg:rgba(24,6,46,.85);--panel-head:rgba(30,8,56,.98);--brand-color:#ffaee4;--brand-tracking:.12em;--brand-case:uppercase;--brand-weight:700;
  --cover-radius:6px;--cover-frame:0 0 0 1px rgba(255,95,210,.55)}
.sw-sky{inset:0;background:linear-gradient(180deg,#0b0220 0%,#1e0c42 24%,#4a1767 44%,#a23379 55%,#e9795d 61.5%,#0a0620 61.6%)}
.sw-stars{inset:0 0 50% 0;opacity:.6}
.sw-clouds{left:0;right:0;width:100%;top:30%;height:30%;will-change:transform;animation:mk-drift 70s ease-in-out infinite alternate;--x:2%}
.sw-osc{left:0;top:16%;width:200%;height:8%;opacity:.35;will-change:transform;animation:sw-osc 26s linear infinite}
@keyframes sw-osc{from{transform:translateX(0)}to{transform:translateX(-50%)}}
.sw-glow{left:50%;top:61.5%;width:90vmin;height:60vmin;transform:translate(-50%,-55%);background:radial-gradient(ellipse,rgba(255,100,170,.38),transparent 62%)}
.sw-sun{left:50%;top:61.5%;width:40vmin;height:40vmin;border-radius:50%;transform:translate(-50%,-62%);
  background:linear-gradient(180deg,#ffe9a0 0%,#ffb070 40%,#ff5a96 100%);
  -webkit-mask-image:linear-gradient(180deg,#000 0 36%,transparent 36% 39%,#000 39% 45%,transparent 45% 49%,#000 49% 54%,transparent 54% 59%,#000 59%);
  mask-image:linear-gradient(180deg,#000 0 36%,transparent 36% 39%,#000 39% 45%,transparent 45% 49%,#000 49% 54%,transparent 54% 59%,#000 59%)}
.sw-mtn{left:0;right:0;width:100%;top:41.5%;height:20%}
.sw-city{right:3%;top:calc(61.5% - 17vmin);height:17vmin}
.sw-pyramid{left:6%;top:calc(61.5% - 15vmin);height:15vmin}
.sw-palms{right:20%;top:calc(61.5% - 22vmin);height:22vmin}
.sw-ground{left:0;right:0;top:61.5%;bottom:0;overflow:hidden;perspective:300px;perspective-origin:50% 0;background:linear-gradient(180deg,#1a0838,#0a0620);
  border-top:2px solid #ff8ad8;box-shadow:0 -4px 24px rgba(255,79,208,.55)}
.sw-grid{position:absolute;left:-80%;right:-80%;bottom:0;height:320%;transform-origin:50% 100%;transform:rotateX(76deg);
  background-image:linear-gradient(rgba(255,79,208,.6) 1.5px,transparent 1.5px),linear-gradient(90deg,rgba(255,79,208,.55) 1.5px,transparent 1.5px);
  background-size:56px 56px;will-change:background-position;animation:sw-grid 9s linear infinite}
@keyframes sw-grid{to{background-position:0 56px}}
.sw-ground::before{content:"";position:absolute;left:50%;top:0;width:28vmin;height:100%;transform:translateX(-50%);z-index:1;
  background:linear-gradient(180deg,rgba(255,160,120,.45),transparent 70%);filter:blur(10px)}
.sw-ground::after{content:"";position:absolute;inset:0;z-index:2;background:linear-gradient(180deg,rgba(26,8,56,.8),transparent 40%)}
#ml-root[data-theme="synthwave"] .ml-prog-track{height:8px;border-radius:2px;
  background:repeating-linear-gradient(90deg,rgba(255,79,208,.35) 0 1px,transparent 1px 10px),#140733;box-shadow:inset 0 0 0 1px rgba(255,79,208,.45)}
#ml-root[data-theme="synthwave"] .ml-prog-fill{height:8px;border-radius:2px;
  background:repeating-linear-gradient(0deg,rgba(20,7,51,.35) 0 1px,transparent 1px 3px),linear-gradient(90deg,#c76bff,#ff6fc3 60%,#ffb36e);box-shadow:0 0 12px rgba(255,79,208,.5)}
#ml-root[data-theme="synthwave"] .ml-prog-thumb{opacity:1;width:16px;height:16px;background:linear-gradient(#ffe9a0,#ff5a96);
  -webkit-mask-image:linear-gradient(#000 0 52%,transparent 52% 60%,#000 60% 70%,transparent 70% 78%,#000 78% 86%,transparent 86% 92%,#000 92%);
  mask-image:linear-gradient(#000 0 52%,transparent 52% 60%,#000 60% 70%,transparent 70% 78%,#000 78% 86%,transparent 86% 92%,#000 92%)}

/* ---------- 6. Cosmic: nebulae, twinkling stars, ringed planet ---------- */
#ml-root[data-theme="cosmic"]{background:#03040d;--ml-font:"Avenir Next",sans-serif;--ml-weight:500;--ml-tracking:.02em;--ml-lh:1.3;--ml-gap:.34;--ml-dim:.32;
  --hl-inner:rgba(220,214,255,.5);--ui-bg:rgba(8,10,32,.52);--ui-line:rgba(200,205,230,.22);--ui-accent:#ddd8ff;--ui-ink:#120f33;--ui-text:#eceef9;
  --panel-bg:rgba(8,10,32,.85);--panel-head:rgba(12,14,40,.98);--brand-color:#d9dcf5;--brand-tracking:.28em;--brand-case:uppercase;--brand-weight:500;
  --cover-frame:0 0 0 1px rgba(200,205,230,.25)}
.cs-sky{inset:0;background:radial-gradient(ellipse at 72% 18%,#1a1450,transparent 60%),linear-gradient(180deg,#02030b,#080a24 55%,#0f0a2c)}
.cs-neb{position:absolute;border-radius:50%;filter:blur(6vmin);will-change:transform}
.cs-neb.n1{left:-12%;top:2%;width:72vmax;height:44vmax;background:radial-gradient(ellipse,rgba(122,64,176,.55),transparent 65%);animation:cs-neb 110s ease-in-out infinite alternate}
.cs-neb.n2{right:-16%;bottom:-6%;width:78vmax;height:48vmax;background:radial-gradient(ellipse,rgba(38,62,160,.58),transparent 65%);animation:cs-neb 140s ease-in-out -40s infinite alternate-reverse}
.cs-neb.n3{left:38%;top:14%;width:40vmax;height:26vmax;background:radial-gradient(ellipse,rgba(70,160,190,.20),transparent 70%);animation:cs-neb 90s ease-in-out -20s infinite alternate}
.cs-neb.n4{left:20%;top:40%;width:50vmax;height:16vmax;background:radial-gradient(ellipse,rgba(0,0,0,.45),transparent 70%);transform:rotate(-12deg)}
@keyframes cs-neb{from{transform:translate(-2vmax,-1vmax) scale(1)}to{transform:translate(3vmax,1.5vmax) scale(1.07)}}
.cs-stars{inset:-5%;background-repeat:repeat;background-size:900px 900px;will-change:transform;animation:cs-stars 240s ease-in-out infinite alternate}
@keyframes cs-stars{from{transform:translate(0,0)}to{transform:translate(-2%,-1%)}}
.cs-tw{width:3px;height:3px;border-radius:50%;background:#f4f3ff;box-shadow:0 0 6px 2px rgba(220,220,255,.6);opacity:.25;
  animation:cs-twinkle var(--t,9s) ease-in-out var(--d,0s) infinite}
@keyframes cs-twinkle{0%,72%,100%{opacity:.22;transform:scale(.8)}84%{opacity:1;transform:scale(1.35)}}
.cs-planet{right:-16vmin;bottom:-34vmin;width:74vmin;height:74vmin;border-radius:50%;overflow:hidden;
  background:radial-gradient(circle at 30% 28%,#4b3a8f 0,#2a2060 38%,#120c30 70%,#06040f 100%);
  box-shadow:0 0 6vmin 1vmin rgba(130,110,255,.25),inset 1.2vmin .8vmin 3vmin rgba(190,180,255,.35)}
.cs-planet::before{content:"";position:absolute;inset:-10%;opacity:.35;mix-blend-mode:soft-light;will-change:background-position;
  background:repeating-linear-gradient(168deg,rgba(255,255,255,.18) 0 3%,transparent 3% 7%,rgba(0,0,0,.25) 7% 9%,transparent 9% 14%);animation:cs-bands 160s linear infinite}
@keyframes cs-bands{to{background-position:0 400px}}
.cs-planet::after{content:"";position:absolute;inset:0;border-radius:50%;background:linear-gradient(120deg,transparent 35%,rgba(2,2,10,.75) 70%)}
.cs-ring{right:-30vmin;bottom:-4vmin;width:104vmin;height:20vmin;border-radius:50%;border:1px solid rgba(210,205,255,.22);transform:rotate(-14deg);
  box-shadow:0 0 0 .6vmin rgba(160,150,255,.05),0 0 0 1.4vmin rgba(160,150,255,.035)}
.cs-orbits{left:calc(22% - 34vmin);top:50%;width:68vmin;height:68vmin;transform:translateY(-50%);opacity:.55}
.cs-shoot{width:150px;height:1.5px;border-radius:1px;opacity:0;background:linear-gradient(90deg,#f1efff,rgba(241,239,255,0))}
.cs-shoot.go{animation:cs-shoot 1.5s ease-out}
@keyframes cs-shoot{0%{opacity:0;transform:rotate(-25deg) translateX(0)}15%{opacity:.85}100%{opacity:0;transform:rotate(-25deg) translateX(-460px)}}
#ml-root[data-theme="cosmic"] .ml-prog-track{height:1px;background:rgba(200,205,230,.35)}
#ml-root[data-theme="cosmic"] .ml-prog-track::after{content:"";position:absolute;left:0;right:0;top:-3px;height:7px;
  background:radial-gradient(circle,rgba(220,225,255,.7) 0 .8px,transparent 1.3px) 0 50%/22px 7px repeat-x}
#ml-root[data-theme="cosmic"] .ml-prog-fill{height:2px;background:linear-gradient(90deg,transparent,rgba(140,123,255,.5) 60%,#e6e0ff);box-shadow:0 0 8px rgba(140,123,255,.55)}
#ml-root[data-theme="cosmic"] .ml-prog-thumb{opacity:1;width:11px;height:11px;background:radial-gradient(circle at 35% 35%,#e4dfff,#7a69e6 55%,#241c66);
  box-shadow:0 0 10px rgba(160,145,255,.55)}
#ml-root[data-theme="cosmic"] .ml-prog-thumb::after{content:"";position:absolute;left:50%;top:50%;width:22px;height:6px;
  border:1px solid rgba(225,225,255,.75);border-radius:50%;transform:translate(-50%,-50%) rotate(-18deg)}

/* ---------- 7. Zen: sakura, bamboo, pond, stone lantern ---------- */
#ml-root[data-theme="zen"]{background:#efe6d6;--ml-font:"Hiragino Mincho ProN","Yu Mincho","Songti SC",serif;--ml-weight:600;--ml-tracking:.02em;--ml-lh:1.32;--ml-gap:.32;--ml-dim:.34;
  --hl-inner:rgba(255,255,255,.75);--ui-font:"Hiragino Mincho ProN",serif;--ui-bg:rgba(74,58,44,.6);--ui-line:rgba(255,255,255,.14);--ui-accent:#f6efe4;
  --ui-ink:#3a2e25;--ui-text:#f6efe4;--panel-bg:rgba(60,46,36,.86);--panel-head:rgba(66,51,40,.98);--brand-color:#3b3029;--brand-tracking:.14em;--brand-weight:600;
  --cover-radius:3px;--cover-frame:0 0 0 1px rgba(58,46,37,.15)}
#ml-root[data-theme="zen"] .ml-brand,#ml-root[data-theme="zen"] .ml-title{text-shadow:none}
.zn-paper{inset:0;background:radial-gradient(ellipse at 62% 28%,#fcf8f0,#f1e8d8 58%,#e6d9c3)}
.zn-washi{inset:0;background-image:${WASHI};opacity:.16;mix-blend-mode:multiply}
.zn-sun{top:11%;left:47%;width:13vmin;height:13vmin;border-radius:50%;background:radial-gradient(circle,rgba(210,100,100,.3),rgba(210,100,100,.16) 60%,transparent 72%)}
.zn-mtn{left:0;right:0;bottom:16%;width:100%;height:36%}
.zn-mist{left:-10%;right:-10%;bottom:20%;height:14%;background:linear-gradient(180deg,transparent,rgba(255,255,255,.55) 55%,transparent);filter:blur(10px);
  will-change:transform;animation:mk-drift 55s ease-in-out infinite alternate;--x:3%}
.zn-pond{left:0;right:0;bottom:0;height:18%;overflow:hidden;
  background:linear-gradient(180deg,rgba(160,176,170,.55),rgba(120,140,136,.6) 40%,rgba(96,112,110,.7));box-shadow:inset 0 2px 0 rgba(255,255,255,.5)}
.zn-pond > *{position:absolute}
.zn-shine{inset:0;background:repeating-linear-gradient(180deg,rgba(255,255,255,.18) 0 1px,transparent 1px 9px);opacity:.5;will-change:background-position;
  animation:zn-shine 14s linear infinite}
@keyframes zn-shine{to{background-position:0 90px}}
.zn-ripple{width:16vmin;height:3.4vmin;border-radius:50%;border:1px solid rgba(255,255,255,.75);opacity:0;will-change:transform,opacity;
  animation:zn-ripple 8s cubic-bezier(.2,.6,.4,1) var(--d,0s) infinite}
@keyframes zn-ripple{0%{transform:translate(-50%,-50%) scale(.15);opacity:0}10%{opacity:.75}100%{transform:translate(-50%,-50%) scale(1.6);opacity:0}}
.zn-stones{left:44%;bottom:3%;height:7vmin}
.zn-tree{left:-2%;top:0;height:76%}
.zn-bamboo{right:-1%;bottom:12%;height:88%}
.zn-lantern{right:22%;bottom:14%;height:20vmin}
.zn-seal{right:30px;top:96px;width:30px;height:30px;display:grid;place-items:center;background:#b8382e;color:#f6efe4;
  font:600 17px "Hiragino Mincho ProN",serif;border-radius:3px;transform:rotate(-4deg);opacity:.8;box-shadow:inset 0 0 0 2px rgba(255,255,255,.12)}
#ml-root[data-theme="zen"] .ml-prog-track{height:1px;background:rgba(246,239,228,.45)}
#ml-root[data-theme="zen"] .ml-prog-fill{height:3px;border-radius:3px 1px 1px 3px;background:linear-gradient(90deg,rgba(246,239,228,.15),rgba(246,239,228,.95));box-shadow:none}
#ml-root[data-theme="zen"] .ml-prog-thumb{opacity:1;width:16px;height:16px;background:none;border-radius:0;transition:transform .4s ease}
#ml-root[data-theme="zen"] .ml-prog:hover .ml-prog-thumb{transform:translate(-50%,-50%) rotate(36deg) scale(1.15)}

/* ---------- 8. Midnight Noir: black marble, champagne gold, soft light ---------- */
#ml-root[data-theme="noir"]{background:#0a0a0b;--ml-font:Didot,"Bodoni 72",serif;--ml-weight:700;--ml-tracking:.005em;--ml-lh:1.18;--ml-dim:.3;
  --hl-inner:rgba(255,240,210,.35);--ui-font:"Avenir Next",sans-serif;--ui-bg:rgba(10,10,10,.66);--ui-line:rgba(214,190,130,.32);--ui-accent:#e2cf9c;--ui-ink:#111;
  --ui-text:#efe9dc;--panel-bg:rgba(12,12,12,.88);--panel-head:rgba(18,18,18,.98);--brand-color:#e2cf9c;--brand-tracking:.32em;--brand-case:uppercase;--brand-weight:500;
  --cover-radius:2px;--cover-frame:0 0 0 1px rgba(214,190,130,.45)}
#ml-root[data-theme="noir"] .ml-brand{font-size:12px}
.nr-marble{inset:0;background-size:cover;background-position:center}
.nr-light{left:-30%;top:-40%;width:90vmax;height:90vmax;border-radius:50%;background:radial-gradient(circle,rgba(236,217,166,.10),transparent 60%);
  will-change:transform;animation:nr-light 48s ease-in-out infinite alternate}
@keyframes nr-light{from{transform:translate(0,0)}to{transform:translate(55vw,8vh)}}
.nr-floor{left:0;right:0;bottom:0;height:22%;background:linear-gradient(180deg,rgba(255,255,255,.035),transparent 30%),linear-gradient(180deg,transparent,rgba(0,0,0,.55));
  border-top:1px solid rgba(214,190,130,.14)}
.nr-frame{inset:22px;border:1px solid rgba(214,190,130,.3)}
.nr-frame::before{content:"";position:absolute;inset:5px;border:1px solid rgba(214,190,130,.11)}
.nr-deco{width:11vmin;height:11vmin}
.nr-crest{left:50%;top:18px;height:7vmin;transform:translateX(-50%)}
.nr-glint{left:22px;right:22px;top:22px;height:1px;background:linear-gradient(90deg,transparent,rgba(255,240,200,.85),transparent) -40% 0/30% 100% no-repeat;
  animation:nr-glint 18s ease-in-out infinite}
@keyframes nr-glint{0%,84%{background-position:-40% 0}100%{background-position:140% 0}}
.nr-vig{inset:0;background:radial-gradient(ellipse at 50% 45%,transparent 50%,rgba(0,0,0,.6))}
#ml-root[data-theme="noir"] .ml-prog-track{height:2px;background:#2c2b29;box-shadow:inset 0 1px 0 rgba(255,255,255,.06)}
#ml-root[data-theme="noir"] .ml-prog-fill{height:2px;background:linear-gradient(90deg,#8c7444,#f1e2b4 55%,#b39255);box-shadow:0 0 6px rgba(226,207,156,.3)}
#ml-root[data-theme="noir"] .ml-prog-thumb{opacity:1;width:9px;height:9px;background:#141414;box-shadow:0 0 0 1.5px #e2cf9c,0 0 8px rgba(226,207,156,.35)}

/* ---------- Painted artwork scenes (layered, with depth) ----------
   .art-stage keeps the painting's aspect ratio and covers the window (slightly oversized for parallax).
   Layers move by their depth times --mx/--my (mouse parallax, set by the main loop). */
.art-stage{left:50%;top:50%;width:max(106vw,calc(106vh * var(--ar,1.7778)));height:max(106vh,calc(106vw / var(--ar,1.7778)));transform:translate(-50%,-50%)}
.art-layer{position:absolute;inset:0;will-change:transform;
  transform:translate(calc(var(--mx,0) * var(--depth,10) * -1px),calc(var(--my,0) * var(--depth,10) * -.7px))}
.art-kb{position:absolute;inset:0;will-change:transform;animation:art-kb 70s ease-in-out infinite alternate}
@keyframes art-kb{from{transform:scale(1.015) translate(0,0)}to{transform:scale(1.045) translate(-.6%,-.4%)}}
#ml-root[data-art-motion="0"] .art-kb{animation:none}
.art-bg{position:absolute;inset:0;background-size:100% 100%;filter:blur(var(--art-blur,5px)) saturate(1.05);transform:scale(1.02);transition:filter .5s ease}
.art-kb > i,.art-kb > div:not(.art-bg){position:absolute}
.art-glow{width:12%;aspect-ratio:1;border-radius:50%;transform:translate(-50%,-50%);mix-blend-mode:screen;pointer-events:none}
.art-glow.fire{width:9%;background:radial-gradient(circle,rgba(255,170,70,.55),rgba(255,120,40,.15) 45%,transparent 70%);animation:art-fire 1.9s ease-in-out infinite alternate}
.art-glow.lamp{background:radial-gradient(circle,rgba(255,190,100,.35),transparent 68%);animation:mk-breathe 6.5s ease-in-out infinite alternate;--o1:.6;--o2:1}
.art-glow.sun{width:30%;background:radial-gradient(circle,rgba(255,214,140,.32),transparent 68%);animation:mk-breathe 19s ease-in-out infinite alternate;--o1:.4;--o2:1}
@keyframes art-fire{0%{opacity:.75;transform:translate(-50%,-50%) scale(1)}35%{opacity:1;transform:translate(-50%,-52%) scale(1.06)}70%{opacity:.82;transform:translate(-50%,-50%) scale(.97)}100%{opacity:.95;transform:translate(-50%,-51%) scale(1.03)}}
.art-dim{inset:0;pointer-events:none;transition:background .5s ease;
  background:radial-gradient(ellipse 46% 58% at var(--lyr-x,60%) 50%,rgba(3,7,5,calc(var(--art-dim,.42) * 1.25)),rgba(3,7,5,calc(var(--art-dim,.42) * .6)) 72%,rgba(0,0,0,calc(var(--art-dim,.42) * .85)))}
#ml-root[data-info="0"] .art-dim{--lyr-x:50%}
.art-el{position:absolute;pointer-events:none}
.art-el img{display:block;width:100%;height:auto}
.art-sway{animation:mk-sway var(--t,9s) ease-in-out var(--d,0s) infinite alternate;transform-origin:var(--o,50% 0)}
#ml-root[data-art-motion="0"] .art-sway,#ml-root[data-art-motion="0"] .art-glow{animation:none}

/* Respect the system "reduce motion" setting: scenes stay, movement stops */
@media (prefers-reduced-motion:reduce){
  #ml-root .ml-scene *,#ml-root .ml-scene *::before,#ml-root .ml-scene *::after,#ml-root .ml-prog *,#ml-root .ml-bg *,#ml-root .ml-aura{animation:none !important}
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
  const sceneHost = el("div", "ml-scenes", root); // the active Visual Theme's environment
  const canvas = el("canvas", "ml-fx", root);      // small particles (leaves, petals, rain, dust, smoke)
  el("div", "ml-shade", root);
  const brand = el("div", "ml-brand", root);

  // Toolbar
  const toolbar = el("div", "ml-toolbar", root);
  const modeButtons = MODES.map(([id, label]) => {
    const b = el("button", "", toolbar);
    b.textContent = label;
    b.title = label + " style";
    b.onclick = () => { settings.mode = id; save(); applySettings(); };
    return [id, b];
  });
  el("div", "ml-sep", toolbar);
  const smaller = el("button", "", toolbar);
  smaller.textContent = "A−";
  smaller.title = "Smaller text";
  smaller.onclick = () => { settings.fontSize = Math.max(20, settings.fontSize - 4); save(); applySettings(); };
  const bigger = el("button", "", toolbar);
  bigger.textContent = "A+";
  bigger.title = "Bigger text";
  bigger.onclick = () => { settings.fontSize = Math.min(96, settings.fontSize + 4); save(); applySettings(); };
  el("div", "ml-sep", toolbar);
  const infoBtn = el("button", "", toolbar);
  infoBtn.onclick = () => { settings.showInfo = !settings.showInfo; save(); applySettings(); };
  const makeThemeSelect = (parent) => {
    const s = el("select", "ml-select", parent);
    s.title = "Visual Themes";
    for (const t of THEMES) {
      const o = el("option", "", s);
      o.value = t.id;
      o.textContent = t.label;
    }
    s.onchange = () => set("theme", s.value);
    return s;
  };
  const toolbarThemeSelect = makeThemeSelect(toolbar);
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
  const usesArt = () => ["moving", "still", "aurora"].includes(settings.bgStyle);

  section("Visual Theme");
  const panelThemeSelect = makeThemeSelect(row("Theme").r);
  hint("This theme sets its own colours, typography, environment and progress bar. Choose Default to customise those yourself.", () => !isDefault());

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
  hint("Set by the current Visual Theme.", () => !isDefault());
  const hasArtNow = () => !isDefault() && !!artFor(settings.theme);
  slider("Background blur", "artBlur", 0, 20, 1, (v) => (v ? v + "px" : "Off"), hasArtNow);
  slider("Background darkness", "artDim", 0, 0.85, 0.01, pct, hasArtNow);
  toggle("Depth & motion", "artMotion", hasArtNow);
  chips("Style", "bgStyle", BG_STYLES, isDefault);
  color("Background color", "bgColor", () => isDefault() && settings.bgStyle === "solid");
  slider("Blur", "bgBlur", 20, 160, 5, (v) => v + "px", () => isDefault() && usesArt());
  slider("Motion speed", "bgSpeed", 0.25, 3, 0.05, (v) => v.toFixed(2) + "×", () => isDefault() && settings.bgStyle !== "still" && settings.bgStyle !== "black");
  slider("Darkness", "bgDim", 0, 0.9, 0.05, pct, isDefault);

  section("Effects");
  slider("Floating lights & ambience", "particles", 0, 200, 5, (v) => (v ? String(v) : "Off"));
  toggle("Light orbs", "orbs", isDefault);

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
  prog.onclick = (e) => {
    const r = prog.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
    Spicetify.Player.seek(Math.max(2, Math.round(f * getDuration())));
  };
  const fmt = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };

  // =====================================================================
  // ---------- Scene artwork (hand-built SVG, generated locally) ----------
  // =====================================================================
  const starDots = (n, seed, rgb) => {
    const r = seeded(seed);
    const dots = [];
    for (let i = 0; i < n; i++) {
      const s = (0.6 + r() * 1.2).toFixed(1);
      dots.push(`radial-gradient(${s}px ${s}px at ${(r() * 100).toFixed(1)}% ${(r() * 100).toFixed(1)}%,rgba(${rgb},${(0.4 + r() * 0.6).toFixed(2)}),transparent)`);
    }
    return dots.join(",");
  };

  // A leaf drawn base-at-origin pointing up. Three nested groups: placement (SVG attribute),
  // unfold (plays once, staggered), flutter (continuous gentle sway). Each has its own timing.
  const LEAF_D = "M0 0C-7 -8 -9 -22 0 -36C9 -22 7 -8 0 0Z";
  const leafSvg = (x, y, rot, s, fill, u, t, d, a, vein) =>
    `<g transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(rot)}) scale(${s.toFixed(2)})"><g class="mk-unfold" style="--u:${u.toFixed(2)}s">` +
    `<g class="mk-flutter" style="--t:${t.toFixed(1)}s;--d:-${d.toFixed(1)}s;--a:${a.toFixed(1)}deg"><path d="${LEAF_D}" fill="${fill}"/>` +
    (vein ? `<path d="M0 -2V-33" stroke="${vein}" stroke-width=".8" fill="none"/>` : "") + "</g></g></g>";
  const leavesAlong = (curve, n, r, palette, vein, delay0, sizeK = 1) => {
    let s = "";
    for (let i = 0; i < n; i++) {
      const t = 0.12 + (0.88 * i) / Math.max(1, n - 1);
      const [x, y] = bez(curve, t);
      const ang = bezAngle(curve, t) + 90 + (i % 2 ? 1 : -1) * (55 + r() * 30);
      s += leafSvg(x, y, ang, (0.7 + r() * 0.5) * sizeK, palette[Math.floor(r() * palette.length)], delay0 + i * 0.14 + r() * 0.25,
        3.8 + r() * 3, r() * 6, 3 + r() * 4, vein);
    }
    // a small cluster at the branch tip
    const tip = bez(curve, 1), ta = bezAngle(curve, 1) + 90;
    for (let k = -1; k <= 1; k++) s += leafSvg(tip[0], tip[1], ta + k * 35, (0.8 + r() * 0.3) * sizeK, palette[Math.floor(r() * palette.length)], delay0 + n * 0.14 + 0.2 + k * 0.1, 4 + r() * 2, r() * 5, 4, vein);
    return s;
  };

  // ---------- 1. Sadhū ----------
  function yantraSvg() {
    let p = '<svg class="sd-yantra" viewBox="-100 -100 200 200" fill="none" stroke="#d6b06a" stroke-width=".55">';
    p += '<rect x="-98" y="-98" width="196" height="196" stroke-opacity=".6"/><circle r="96"/><circle r="92"/><circle r="70"/><circle r="66"/><circle r="50"/>';
    for (let i = 0; i < 16; i++) p += `<path transform="rotate(${i * 22.5})" d="M0 -70C9 -76 10 -86 0 -92C-10 -86 -9 -76 0 -70Z"/>`;
    for (let i = 0; i < 8; i++) p += `<path transform="rotate(${i * 45 + 22.5})" d="M0 -50C12 -55 12 -62 0 -66C-12 -62 -12 -55 0 -50Z"/>`;
    const tri = (rad, up) => `<polygon points="${[0, 1, 2].map((k) => {
      const a = (((up ? -90 : 90) + k * 120) * Math.PI) / 180;
      return f1(rad * Math.cos(a)) + "," + f1(rad * Math.sin(a));
    }).join(" ")}"/>`;
    p += tri(48, true) + tri(48, false) + tri(36, true) + tri(36, false) + tri(24, true) + tri(24, false) + tri(13, false);
    return p + '<circle r="2.2" fill="#e8c07a" stroke="none"/></svg>';
  }
  const SADHU_FAR =
    '<svg class="sd-far" viewBox="0 0 1440 400" preserveAspectRatio="xMidYMax slice"><defs><linearGradient id="mls-far" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#4a5a48"/><stop offset="1" stop-color="#22342a"/></linearGradient></defs>' +
    '<path d="M0 400L0 250L90 200L170 235L260 150L330 190L420 120L500 175L590 140L680 90L760 150L850 110L930 160L1020 100L1110 150L1200 120L1290 170L1370 140L1440 180L1440 400Z" fill="url(#mls-far)" opacity=".75"/>' +
    '<path d="M658 106L680 90L704 108L692 102L680 112L668 103ZM400 134L420 120L441 136L430 131L420 138L410 132ZM1000 115L1020 100L1042 117L1031 112L1020 119L1010 113ZM240 164L260 150L281 166L270 161L260 168L250 162Z" fill="rgba(240,230,205,.32)"/>' +
    '<path d="M0 400L0 300L130 268L250 292L380 246L500 280L600 255L700 270L820 240L960 280L1080 255L1220 288L1340 262L1440 282L1440 400Z" fill="#1c2c20" opacity=".9"/></svg>';
  const SADHU_TEMPLE = (() => {
    let tiers = "";
    for (let y = 196; y > 40; y -= 11) tiers += `<line x1="60" y1="${y}" x2="160" y2="${y}"/>`;
    return '<svg class="sd-temple" viewBox="0 0 220 232"><defs>' +
      '<linearGradient id="mls-st" x1="0" x2="1"><stop offset="0" stop-color="#5a5230"/><stop offset=".3" stop-color="#262e1c"/><stop offset="1" stop-color="#121a12"/></linearGradient>' +
      '<radialGradient id="mls-door"><stop offset="0" stop-color="#ffd58a"/><stop offset=".5" stop-color="#d27a24"/><stop offset="1" stop-color="#3a1d08"/></radialGradient>' +
      '<radialGradient id="mls-halo"><stop offset="0" stop-color="rgba(255,190,100,.55)"/><stop offset="1" stop-color="rgba(255,190,100,0)"/></radialGradient>' +
      '<clipPath id="mls-shk"><path d="M70 206L70 122C70 88 84 58 110 30C136 58 150 88 150 122L150 206Z"/></clipPath></defs>' +
      '<circle cx="110" cy="186" r="44" fill="url(#mls-halo)" class="mk-breathe" style="--t:7s;--o1:.55;--o2:1"/>' +
      '<path d="M70 206L70 122C70 88 84 58 110 30C136 58 150 88 150 122L150 206Z" fill="url(#mls-st)"/>' +
      `<g clip-path="url(#mls-shk)" stroke="rgba(222,180,104,.2)" stroke-width="1">${tiers}<line x1="90" y1="30" x2="90" y2="206" stroke-opacity=".5"/><line x1="130" y1="30" x2="130" y2="206" stroke-opacity=".5"/></g>` +
      '<ellipse cx="110" cy="28" rx="13" ry="5" fill="#2c3420" stroke="rgba(222,180,104,.3)"/><path d="M106 23Q110 12 114 23Z" fill="#c9973a"/>' +
      '<rect x="109.3" y="2" width="1.4" height="21" fill="#2a2a1a"/><path class="sd-flag" d="M110.7 3L130 8L110.7 13Z" fill="#d6802c"/>' +
      '<path d="M46 152L110 128L174 152Z" fill="#1d2518" stroke="rgba(222,180,104,.18)"/><rect x="50" y="151" width="120" height="7" fill="#232c1c"/>' +
      '<g fill="#18201a"><rect x="58" y="158" width="6" height="48"/><rect x="78" y="158" width="6" height="48"/><rect x="136" y="158" width="6" height="48"/><rect x="156" y="158" width="6" height="48"/></g>' +
      '<path d="M99 206L99 176Q110 162 121 176L121 206Z" fill="url(#mls-door)" class="mk-breathe" style="--t:5s;--o1:.8;--o2:1"/>' +
      '<rect x="30" y="206" width="160" height="11" fill="#18201a"/><rect x="16" y="216" width="188" height="12" fill="#121912"/>' +
      '<g><ellipse cx="38" cy="205" rx="5" ry="1.8" fill="#8a5a22"/><path class="mk-flame" style="--t:2.1s" d="M38 204C35.5 201 36.5 197.5 38 195C39.5 197.5 40.5 201 38 204Z" fill="#ffc35a"/></g>' +
      '<g><ellipse cx="182" cy="205" rx="5" ry="1.8" fill="#8a5a22"/><path class="mk-flame" style="--t:2.6s;--d:-1s" d="M182 204C179.5 201 180.5 197.5 182 195C183.5 197.5 184.5 201 182 204Z" fill="#ffc35a"/></g></svg>';
  })();
  const SADHU_FIGURE =
    '<svg class="sd-sadhu" viewBox="0 0 140 120"><path d="M0 120C6 96 30 88 70 90C108 92 132 100 140 120Z" fill="#0c140e"/>' +
    '<g transform="translate(62 92)" fill="#060b08"><ellipse cx="0" cy="-4" rx="20" ry="5.5"/><path d="M-12 -7Q0 -48 12 -7Z"/><circle cx="0" cy="-46" r="6.5"/>' +
    '<circle cx="0" cy="-55" r="4.6"/><path d="M-11 -24Q-17 -14 -14 -8M11 -24Q17 -14 14 -8" stroke="#060b08" stroke-width="3" fill="none" stroke-linecap="round"/></g>' +
    '<rect x="89.2" y="20" width="1.6" height="72" fill="#060b08"/><path d="M82 34Q82 24 86 20M90 30L90 14M98 34Q98 24 94 20" fill="none" stroke="#060b08" stroke-width="1.6"/>' +
    '<g class="mk-sway" style="--a:7deg;--t:4.8s;--d:-2s;transform-origin:90px 42px"><line x1="90" y1="42" x2="90" y2="50" stroke="#2a2016" stroke-width=".8"/>' +
    '<path d="M85 50L95 50L90 55ZM85 60L95 60L90 55Z" fill="#3a2a1a"/></g>' +
    '<circle cx="70" cy="45" r="1.4" fill="#ffb347" class="mk-breathe" style="--t:3.4s;--o1:.35;--o2:1"/></svg>';
  function sadhuTree() {
    const r = seeded(31);
    const pal = ["#2c4526", "#365530", "#23391f", "#3f5f33", "#4f6b34"];
    const A = [[24, 150], [100, 118], [190, 110], [340, 62]];
    const B = [[30, 262], [100, 248], [150, 272], [244, 246]];
    const C = [[18, 62], [70, 42], [130, 40], [214, 12]];
    const bell = (t, len, i) => {
      const [hx, hy] = bez(A, t);
      return `<g class="mk-sway" style="--a:${(4 + i).toFixed(1)}deg;--t:${(4.4 + i * 0.7).toFixed(1)}s;--d:-${(i * 1.3).toFixed(1)}s;transform-origin:${f1(hx)}px ${f1(hy)}px">` +
        `<line x1="${f1(hx)}" y1="${f1(hy)}" x2="${f1(hx)}" y2="${f1(hy + len)}" stroke="#8a6a3a" stroke-width=".9"/>` +
        `<g transform="translate(${f1(hx)} ${f1(hy + len + 14)})"><path d="M-7 0C-7 -10 -4 -14 0 -14C4 -14 7 -10 7 0L9.5 3L-9.5 3Z" fill="url(#mls-brass)"/>` +
        `<circle cy="4.5" r="2" fill="#7a5a20"/><path d="M-4 -9C-3 -12 -1 -13 0 -13" stroke="rgba(255,240,190,.5)" stroke-width=".9" fill="none"/></g></g>`;
    };
    return '<svg class="sd-tree" viewBox="0 0 420 520" preserveAspectRatio="xMinYMin meet"><defs>' +
      '<linearGradient id="mls-brass" x1="0" x2="1"><stop offset="0" stop-color="#7a5a20"/><stop offset=".45" stop-color="#e8c47a"/><stop offset="1" stop-color="#6b4a12"/></linearGradient>' +
      '<linearGradient id="mls-bark" x1="0" x2="1"><stop offset="0" stop-color="#0b120c"/><stop offset=".7" stop-color="#16201a"/><stop offset="1" stop-color="#3a3a22"/></linearGradient></defs>' +
      '<path d="M-40 520L-40 0L-6 0C14 80 26 160 34 240C40 330 22 420 -10 520Z" fill="url(#mls-bark)"/>' +
      '<path d="M-10 460C10 440 18 430 30 420M-4 300C6 292 12 288 20 286" stroke="rgba(120,110,70,.25)" stroke-width="1.2" fill="none"/>' +
      `<g class="mk-sway" style="--a:.7deg;--t:11s;--d:-4s;transform-origin:24px 150px"><path d="${curvePath(A)}" stroke="#121c13" stroke-width="9" fill="none" stroke-linecap="round"/>` +
      `<path d="M190 110C210 90 236 84 262 86" stroke="#121c13" stroke-width="4" fill="none" stroke-linecap="round"/>` +
      leavesAlong(A, 17, r, pal, "rgba(200,220,150,.2)", 0.2) + leavesAlong([[190, 110], [210, 92], [236, 84], [262, 86]], 4, r, pal, null, 1.1) +
      bell(0.42, 34, 0) + bell(0.58, 52, 1) + bell(0.72, 30, 2) + "</g>" +
      `<g class="mk-sway" style="--a:1.1deg;--t:8.5s;--d:-2s;transform-origin:30px 262px"><path d="${curvePath(B)}" stroke="#111a12" stroke-width="7" fill="none" stroke-linecap="round"/>` +
      leavesAlong(B, 12, r, pal, "rgba(200,220,150,.18)", 0.8) + "</g>" +
      `<g class="mk-sway" style="--a:.9deg;--t:13s;--d:-7s;transform-origin:18px 62px"><path d="${curvePath(C)}" stroke="#0f1810" stroke-width="7" fill="none" stroke-linecap="round"/>` +
      leavesAlong(C, 13, r, pal, null, 0.5) + "</g></svg>";
  }
  const SADHU_GROUND =
    '<svg class="sd-ground" viewBox="0 0 1440 300" preserveAspectRatio="none"><path d="M0 300L0 120C200 90 380 130 560 104C760 76 920 124 1100 98C1260 76 1360 96 1440 90L1440 300Z" fill="#0a120c"/></svg>';
  const SADHU_LEDGE =
    '<svg class="sd-ledge" viewBox="0 0 300 120" preserveAspectRatio="none"><path d="M0 120L0 30Q20 14 80 16L250 22Q290 26 300 56L300 120Z" fill="#1a1e17"/>' +
    '<path d="M0 30Q20 14 80 16L250 22Q290 26 300 56" stroke="rgba(214,176,106,.25)" stroke-width="1.5" fill="none"/></svg>';
  const SADHU_TANPURA =
    '<svg class="sd-tanpura" viewBox="0 0 120 460"><defs>' +
    '<radialGradient id="mls-gourd" cx=".36" cy=".32" r=".75"><stop offset="0" stop-color="#9a6630"/><stop offset=".55" stop-color="#4a2e15"/><stop offset="1" stop-color="#1b1008"/></radialGradient>' +
    '<linearGradient id="mls-neck" x1="0" x2="1"><stop offset="0" stop-color="#22150a"/><stop offset=".5" stop-color="#5e3e1e"/><stop offset="1" stop-color="#1e1208"/></linearGradient>' +
    '<linearGradient id="mls-glint" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(255,236,190,0)"/><stop offset=".5" stop-color="rgba(255,236,190,.55)"/><stop offset="1" stop-color="rgba(255,236,190,0)"/></linearGradient></defs>' +
    '<rect x="50" y="22" width="20" height="330" rx="5" fill="url(#mls-neck)"/><path d="M46 26H74V12Q60 -2 46 12Z" fill="#3a2410"/>' +
    '<g fill="#d0a85e"><rect x="38" y="40" width="12" height="4" rx="2"/><rect x="70" y="58" width="12" height="4" rx="2"/><rect x="38" y="76" width="12" height="4" rx="2"/><rect x="70" y="94" width="12" height="4" rx="2"/></g>' +
    '<g fill="#eadcb8" opacity=".55"><circle cx="60" cy="140" r="1.6"/><circle cx="60" cy="190" r="1.6"/><circle cx="60" cy="240" r="1.6"/><circle cx="60" cy="290" r="1.6"/></g>' +
    '<circle cx="60" cy="392" r="58" fill="url(#mls-gourd)"/><circle cx="60" cy="392" r="50" fill="none" stroke="#e0c890" stroke-opacity=".35" stroke-width="1.2" stroke-dasharray="3 4"/>' +
    '<path d="M24 372Q60 352 96 372" fill="none" stroke="#e0c890" stroke-opacity=".3"/><ellipse cx="60" cy="338" rx="22" ry="6" fill="#2a190b"/>' +
    '<rect x="46" y="406" width="28" height="5" rx="1" fill="#eadcb8" opacity=".85"/>' +
    '<g stroke="#f2e4c2" stroke-width=".55" opacity=".6"><line x1="55" y1="30" x2="55" y2="408"/><line x1="58.5" y1="30" x2="58.5" y2="408"/><line x1="61.5" y1="30" x2="61.5" y2="408"/><line x1="65" y1="30" x2="65" y2="408"/></g>' +
    '<rect class="sd-glint" x="53" y="30" width="14" height="60" fill="url(#mls-glint)"/></svg>';
  const SADHU_INCENSE =
    '<svg class="sd-incense" viewBox="0 0 60 100"><defs><linearGradient id="mls-brass2" x1="0" x2="1"><stop offset="0" stop-color="#6b4a12"/><stop offset=".45" stop-color="#e3be70"/><stop offset="1" stop-color="#5a3c0e"/></linearGradient></defs>' +
    '<path d="M6 86Q30 102 54 86L50 76H10Z" fill="url(#mls-brass2)"/><ellipse cx="30" cy="76" rx="20" ry="4.5" fill="#4a360e"/>' +
    '<line x1="27" y1="76" x2="21" y2="14" stroke="#5a3a22" stroke-width="1.4"/><line x1="33" y1="76" x2="38" y2="22" stroke="#5a3a22" stroke-width="1.4"/>' +
    '<circle cx="21" cy="14" r="1.7" fill="#ffb347" data-fx-emit="incense"/><circle cx="38" cy="22" r="1.5" fill="#ffb347" data-fx-emit="incense"/>' +
    '<circle cx="21" cy="14" r="5" fill="#ffb347" opacity=".25" class="mk-breathe" style="--t:2.8s;--o1:.12;--o2:.35"/></svg>';
  function sadhuForeground() {
    const big = "M0 0C-38 -60 -50 -180 0 -300C50 -180 38 -60 0 0Z";
    const leaf = (rot, s, u, t, d, fill) => {
      let veins = "";
      for (let y = -40; y > -280; y -= 26) veins += `<path d="M0 ${y}L-26 ${y - 30}M0 ${y}L26 ${y - 30}"/>`;
      return `<g transform="translate(250 380) rotate(${rot}) scale(${s})"><g class="mk-unfold" style="--u:${u}s"><g class="mk-flutter" style="--t:${t}s;--d:-${d}s;--a:1.6deg">` +
        `<path d="${big}" fill="${fill}"/><path d="M0 -4V-292" stroke="rgba(150,180,110,.22)" stroke-width="2" fill="none"/>` +
        `<g stroke="rgba(150,180,110,.12)" stroke-width="1.2" fill="none">${veins}</g></g></g></g>`;
    };
    return '<svg class="sd-fg" viewBox="0 0 300 380" preserveAspectRatio="xMaxYMax meet">' +
      leaf(-48, 0.9, 0.4, 10, 3, "#0d170e") + leaf(-22, 1.05, 0.9, 12, 6, "#101c11") + leaf(-70, 0.7, 1.4, 9, 1, "#0b140c") + "</svg>";
  }

  // ---------- 2. Lo-Fi ----------
  const lofiBokeh = () => {
    const r = seeded(42);
    const cols = ["255,184,112", "255,158,194", "143,179,255", "255,214,150"];
    let h = "";
    for (let i = 0; i < 26; i++) {
      const s = (10 + r() * 36).toFixed(0);
      const c = cols[Math.floor(r() * cols.length)];
      h += `<span${i % 6 === 0 ? ' class="tw" style="animation-delay:-' + (i * 1.3).toFixed(1) + "s;" : ' style="'}left:${(r() * 100).toFixed(1)}%;top:${(30 + r() * 65).toFixed(1)}%;width:${s}px;height:${s}px;` +
        `background:radial-gradient(circle,rgba(${c},${(0.45 + r() * 0.4).toFixed(2)}),rgba(${c},0) 70%);filter:blur(${(2 + r() * 4).toFixed(1)}px)"></span>`;
    }
    return h;
  };
  const LOFI_SKYLINE = (() => {
    const r = seeded(5);
    let x = 0, s = '<svg class="lf-skyline" viewBox="0 0 800 200" preserveAspectRatio="none"><g fill="#191428">';
    while (x < 800) { const w = 24 + r() * 50, h = 40 + r() * 140; s += `<rect x="${f1(x)}" y="${f1(200 - h)}" width="${f1(w)}" height="${f1(h)}"/>`; x += w + 3; }
    return s + "</g></svg>";
  })();
  const LOFI_CURTAIN = (side) =>
    `<svg class="lf-curtain ${side}" viewBox="0 0 100 400" preserveAspectRatio="none"><defs><linearGradient id="mll-cur${side}" x1="0" x2="1">` +
    '<stop offset="0" stop-color="#4a3040"/><stop offset=".16" stop-color="#7a5468"/><stop offset=".3" stop-color="#4f3445"/><stop offset=".48" stop-color="#83596e"/>' +
    '<stop offset=".64" stop-color="#4d3343"/><stop offset=".82" stop-color="#7c566a"/><stop offset="1" stop-color="#3e2836"/></linearGradient></defs>' +
    `<path d="M0 0H100V384Q88 398 75 388Q62 400 50 390Q38 400 25 388Q12 398 0 386Z" fill="url(#mll-cur${side})"/>` +
    '<path d="M0 0H100V10H0Z" fill="rgba(0,0,0,.25)"/></svg>';
  const LOFI_SHEETS = (() => {
    const staff = (y) => [0, 1, 2, 3, 4].map((k) => `<line x1="10" x2="110" y1="${y + k * 3.2}" y2="${y + k * 3.2}"/>`).join("");
    const notes = (y, seed) => {
      const r = seeded(seed);
      let s = "";
      for (let x = 22; x < 104; x += 11 + r() * 6) { const ny = y + r() * 12; s += `<ellipse cx="${f1(x)}" cy="${f1(ny)}" rx="2.2" ry="1.6" transform="rotate(-20 ${f1(x)} ${f1(ny)})"/><line x1="${f1(x + 2)}" y1="${f1(ny)}" x2="${f1(x + 2)}" y2="${f1(ny - 10)}" stroke="#3a2e2a" stroke-width=".7"/>`; }
      return s;
    };
    const page = (tx, rot, seed) => `<g transform="translate(${tx} 0) rotate(${rot} 60 80)"><rect x="0" y="0" width="120" height="160" fill="#efe4d0"/>` +
      `<g stroke="#6a5a50" stroke-width=".5" opacity=".7">${staff(24)}${staff(54)}${staff(84)}${staff(114)}</g><g fill="#3a2e2a" opacity=".8">${notes(22, seed)}${notes(52, seed + 1)}${notes(82, seed + 2)}</g>` +
      '<circle cx="60" cy="6" r="2.6" fill="#c0463a"/></g>';
    return `<svg class="lf-sheets" viewBox="-10 -10 260 190">${page(0, -4, 3)}${page(110, 5, 9)}</svg>`;
  })();
  const LOFI_LAMP =
    '<svg class="lf-lamp" viewBox="0 0 120 200"><defs><linearGradient id="mll-shade" x1="0" x2="1"><stop offset="0" stop-color="#2f4a3e"/><stop offset=".6" stop-color="#4d6e5c"/><stop offset="1" stop-color="#243a30"/></linearGradient>' +
    '<linearGradient id="mll-cone" x1=".7" y1="0" x2=".2" y2="1"><stop offset="0" stop-color="rgba(255,206,130,.42)"/><stop offset="1" stop-color="rgba(255,186,110,.03)"/></linearGradient>' +
    '<radialGradient id="mll-pool"><stop offset="0" stop-color="rgba(255,190,110,.4)"/><stop offset="1" stop-color="rgba(255,190,110,0)"/></radialGradient></defs>' +
    '<g class="mk-breathe" style="--t:14s;--o1:.8;--o2:1;mix-blend-mode:screen"><path d="M20.6 59.7L59.4 80.3L44 196L-110 196Z" fill="url(#mll-cone)"/><ellipse cx="-34" cy="197" rx="96" ry="11" fill="url(#mll-pool)"/></g>' +
    '<ellipse cx="80" cy="194" rx="30" ry="6" fill="#1d1a17"/><path d="M80 192L80 120L40 70" stroke="#2c2a26" stroke-width="5" fill="none" stroke-linecap="round"/>' +
    '<circle cx="80" cy="120" r="5" fill="#3a3732"/><g transform="rotate(28 40 70)"><path d="M18 70Q40 34 62 70Z" fill="url(#mll-shade)"/>' +
    '<ellipse cx="40" cy="70" rx="22" ry="4" fill="#ffd9a0"/><ellipse cx="40" cy="70" rx="12" ry="2.4" fill="#fff4dc"/></g></svg>';
  const LOFI_ARM =
    '<svg class="lf-arm" viewBox="0 0 60 170"><circle cx="40" cy="14" r="9" fill="#2a2a2e" stroke="#4a4a50"/><path d="M40 14L44 120L22 150" stroke="#b9b3a8" stroke-width="3" fill="none" stroke-linecap="round"/>' +
    '<rect x="12" y="146" width="16" height="10" rx="2" transform="rotate(-35 20 151)" fill="#2c2c30"/></svg>';
  const LOFI_PHONES =
    '<svg class="lf-phones" viewBox="0 0 140 90"><path d="M22 70C14 20 126 20 118 70" stroke="#2c2228" stroke-width="7" fill="none" stroke-linecap="round"/>' +
    '<rect x="8" y="56" width="26" height="30" rx="10" fill="#3d2e36"/><rect x="106" y="56" width="26" height="30" rx="10" fill="#3d2e36"/>' +
    '<rect x="12" y="60" width="10" height="22" rx="4" fill="#c79a8a" opacity=".35"/><rect x="118" y="60" width="10" height="22" rx="4" fill="#c79a8a" opacity=".35"/></svg>';
  const LOFI_MUG =
    '<svg class="lf-mug" viewBox="0 0 80 80"><path d="M12 22H56V66Q56 76 46 76H22Q12 76 12 66Z" fill="#c9907a"/><path d="M56 32Q72 32 72 46Q72 58 56 58" stroke="#c9907a" stroke-width="6" fill="none"/>' +
    '<ellipse cx="34" cy="22" rx="22" ry="5" fill="#3a2418"/><path d="M16 30H52" stroke="rgba(255,255,255,.18)" stroke-width="2"/>' +
    '<circle cx="34" cy="18" r="1" fill="transparent" data-fx-emit="steam"/></svg>';

  // ---------- 3. Cyberpunk ----------
  // Buildings as rectangles, lit windows merged into one path per colour (keeps the DOM small).
  const cyberSkyline = (cls, seed, fill, minH, maxH, winP, signs) => {
    const r = seeded(seed);
    let x = 0, rects = "", cyan = "", pink = "", warm = "", extra = "";
    while (x < 1440) {
      const w = 30 + r() * 80, h = minH + r() * (maxH - minH);
      rects += `<rect x="${f1(x)}" y="${f1(400 - h)}" width="${f1(w)}" height="${f1(h)}"/>`;
      if (r() < 0.3) extra += `<rect x="${f1(x + w / 2)}" y="${f1(400 - h - 26)}" width="1.6" height="26" fill="${fill}"/><circle class="cy-blink" style="animation-delay:-${(r() * 4).toFixed(1)}s" cx="${f1(x + w / 2 + 0.8)}" cy="${f1(400 - h - 27)}" r="2" fill="#ff4a5a"/>`;
      for (let wy = 400 - h + 10; wy < 394; wy += 10) {
        for (let wx = x + 6; wx < x + w - 6; wx += 8) {
          const q = r();
          if (q < winP) {
            const p = `M${f1(wx)} ${f1(wy)}h3v4h-3z`;
            if (q < winP * 0.55) cyan += p; else if (q < winP * 0.8) warm += p; else pink += p;
          }
        }
      }
      if (signs && r() < 0.18 && h > 120) {
        const sx = x + w * 0.2, sy = 400 - h + 20 + r() * 40, c = r() < 0.5 ? "#4fe6ff" : "#ff5cdc";
        extra += `<rect x="${f1(sx)}" y="${f1(sy)}" width="9" height="${f1(40 + r() * 40)}" rx="1.5" fill="none" stroke="${c}" stroke-width="1.6" class="mk-breathe" style="--t:${(5 + r() * 4).toFixed(1)}s;--o1:.6;--o2:1;filter:drop-shadow(0 0 4px ${c})"/>`;
      }
      x += w + 2 + r() * 8;
    }
    return `<svg class="${cls}" viewBox="0 0 1440 400" preserveAspectRatio="xMidYMax slice"><g fill="${fill}">${rects}</g>` +
      `<path d="${cyan}" fill="#4fe6ff" opacity=".55"/><path d="${warm}" fill="#ffc98a" opacity=".4"/><path d="${pink}" fill="#ff5cdc" opacity=".45"/>${extra}</svg>`;
  };
  const CYBER_HOLO =
    '<svg class="cy-holo" viewBox="-100 -120 200 240"><defs><linearGradient id="mlc-beam" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgba(79,230,255,.35)"/><stop offset="1" stop-color="rgba(79,230,255,0)"/></linearGradient></defs>' +
    '<path d="M-6 110L-60 -10L60 -10L6 110Z" fill="url(#mlc-beam)" opacity=".35" transform="rotate(180 0 50)"/>' +
    '<g fill="none" stroke="#4fe6ff" stroke-width=".9"><circle r="60"/><ellipse rx="60" ry="18"/><ellipse rx="60" ry="40" stroke-opacity=".6"/>' +
    '<ellipse rx="18" ry="60"><animate attributeName="rx" values="60;0;60" dur="16s" repeatCount="indefinite"/></ellipse>' +
    '<ellipse rx="40" ry="60" stroke-opacity=".7"><animate attributeName="rx" values="0;60;0" dur="16s" repeatCount="indefinite"/></ellipse>' +
    '<ellipse rx="40" ry="60" stroke-opacity=".5"><animate attributeName="rx" values="40;0;40;60;40" dur="16s" repeatCount="indefinite"/></ellipse></g>' +
    '<ellipse cy="110" rx="40" ry="6" fill="none" stroke="#4fe6ff" stroke-opacity=".6"/></svg>';

  // ---------- 4. Gothic ----------
  const GOTHIC_NAVE =
    '<svg class="gt-nave" viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice"><defs>' +
    '<linearGradient id="mlg-pier" x1="0" x2="1"><stop offset="0" stop-color="#0b0708"/><stop offset=".4" stop-color="#2a1d1c"/><stop offset=".7" stop-color="#1a1112"/><stop offset="1" stop-color="#070405"/></linearGradient></defs>' +
    '<g fill="url(#mlg-pier)"><rect x="70" y="0" width="120" height="900"/><rect x="1250" y="0" width="120" height="900"/></g>' +
    '<g fill="none" stroke="rgba(201,162,78,.16)" stroke-width="2"><path d="M100 0V900M130 0V900M160 0V900M1280 0V900M1310 0V900M1340 0V900"/></g>' +
    '<g fill="#1d1414"><rect x="58" y="300" width="144" height="18"/><rect x="1238" y="300" width="144" height="18"/></g>' +
    '<g fill="none" stroke="#0d0809" stroke-width="40"><path d="M190 318Q190 40 720 -40Q1250 40 1250 318"/></g>' +
    '<g fill="none" stroke="rgba(201,162,78,.18)" stroke-width="2"><path d="M190 318Q190 40 720 -40Q1250 40 1250 318"/><path d="M230 318Q240 80 720 10Q1200 80 1210 318"/>' +
    '<path d="M190 318L720 -40L1250 318" stroke-opacity=".5"/></g></svg>';
  const GOTHIC_WINDOW = (() => {
    const lancets = "M24 306L24 146Q24 92 60 84Q94 92 94 146L94 306ZM106 306L106 146Q106 92 140 84Q176 92 176 146L176 306Z";
    let spokes = "", foils = "";
    for (let k = 0; k < 12; k++) {
      const a = (k * 30 * Math.PI) / 180;
      spokes += `<line x1="${f1(100 + 10 * Math.cos(a))}" y1="${f1(52 + 10 * Math.sin(a))}" x2="${f1(100 + 31 * Math.cos(a))}" y2="${f1(52 + 31 * Math.sin(a))}"/>`;
      foils += `<circle cx="${f1(100 + 21 * Math.cos(a + 0.26))}" cy="${f1(52 + 21 * Math.sin(a + 0.26))}" r="6"/>`;
    }
    return '<svg class="gt-window" viewBox="0 0 200 320" style="aspect-ratio:200/320"><defs>' +
      '<linearGradient id="mlg-gl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9b2335"/><stop offset=".3" stop-color="#1f2a66"/><stop offset=".55" stop-color="#8a6420"/><stop offset=".8" stop-color="#2a4a3a"/><stop offset="1" stop-color="#5a0f1c"/></linearGradient>' +
      '<radialGradient id="mlg-gr"><stop offset="0" stop-color="#f0c35a"/><stop offset=".4" stop-color="#a8263a"/><stop offset="1" stop-color="#1f2a66"/></radialGradient>' +
      '<pattern id="mlg-q" width="12" height="12" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="12" height="12" fill="none" stroke="#050304" stroke-width="1.3"/></pattern></defs>' +
      '<path d="M6 320L6 122Q6 10 100 2Q194 10 194 122L194 320Z" fill="#050304"/>' +
      `<path d="${lancets}" fill="url(#mlg-gl)"/><path d="${lancets}" fill="url(#mlg-q)"/>` +
      '<circle cx="100" cy="52" r="32" fill="url(#mlg-gr)"/>' +
      `<g fill="none" stroke="#050304" stroke-width="1.8">${foils}<circle cx="100" cy="52" r="32"/><circle cx="100" cy="52" r="10"/>${spokes}</g>` +
      `<g fill="none" stroke="#cfa955" stroke-width="1.6" opacity=".75"><path d="M6 320L6 122Q6 10 100 2Q194 10 194 122L194 320"/><circle cx="100" cy="52" r="33"/><path d="${lancets}"/></g></svg>`;
  })();
  const gothicCandelabra = (side) => {
    // Brass candelabra with three candles. Flames are SVG paths with layered flicker; halos breathe independently.
    const flame = (x, y, t, d) =>
      `<g><ellipse cx="${x}" cy="${y - 8}" rx="16" ry="22" fill="url(#mlg-halo${side})" class="mk-breathe" style="--t:${(t * 1.9).toFixed(1)}s;--d:-${d}s;--o1:.55;--o2:1"/>` +
      `<path class="mk-flame" style="--t:${t}s;--d:-${d}s" d="M${x} ${y}C${x - 4} ${y - 5} ${x - 3} ${y - 12} ${x} ${y - 18}C${x + 3} ${y - 12} ${x + 4} ${y - 5} ${x} ${y}Z" fill="url(#mlg-fl${side})"/>` +
      `<path class="mk-flame" style="--t:${(t * 0.7).toFixed(2)}s;--d:-${d / 2}s" d="M${x} ${y - 1}C${x - 1.6} ${y - 4} ${x - 1.2} ${y - 8} ${x} ${y - 10}C${x + 1.2} ${y - 8} ${x + 1.6} ${y - 4} ${x} ${y - 1}Z" fill="#fffbe8"/></g>`;
    return `<svg class="gt-candles ${side}" viewBox="0 0 140 300"><defs>` +
      `<linearGradient id="mlg-br${side}" x1="0" x2="1"><stop offset="0" stop-color="#5a3e14"/><stop offset=".5" stop-color="#cfa955"/><stop offset="1" stop-color="#4a3210"/></linearGradient>` +
      `<linearGradient id="mlg-wax${side}" x1="0" x2="1"><stop offset="0" stop-color="#bfb197"/><stop offset=".45" stop-color="#f3ead8"/><stop offset="1" stop-color="#c9bb9f"/></linearGradient>` +
      `<radialGradient id="mlg-fl${side}" cx=".5" cy=".75" r=".7"><stop offset="0" stop-color="#fff2c0"/><stop offset=".45" stop-color="#ffc15a"/><stop offset="1" stop-color="#e2682a"/></radialGradient>` +
      `<radialGradient id="mlg-halo${side}"><stop offset="0" stop-color="rgba(255,180,90,.5)"/><stop offset="1" stop-color="rgba(255,180,90,0)"/></radialGradient></defs>` +
      `<g fill="url(#mlg-br${side})"><rect x="66" y="120" width="8" height="160"/><path d="M40 300Q70 270 100 300Z"/><circle cx="70" cy="200" r="7"/>` +
      `<path d="M30 128Q30 160 70 162Q110 160 110 128" stroke="url(#mlg-br${side})" stroke-width="5" fill="none"/>` +
      `<ellipse cx="30" cy="126" rx="11" ry="3"/><ellipse cx="110" cy="126" rx="11" ry="3"/><ellipse cx="70" cy="104" rx="11" ry="3"/></g>` +
      `<g fill="url(#mlg-wax${side})"><rect x="24" y="84" width="12" height="42" rx="1.5"/><rect x="104" y="92" width="12" height="34" rx="1.5"/><rect x="64" y="52" width="12" height="52" rx="1.5"/></g>` +
      `<path d="M26 88q2 6 0 10M66 58q3 7 0 12" stroke="#fffaf0" stroke-width="1.6" fill="none" opacity=".6"/>` +
      flame(30, 84, 2.3, 0.4) + flame(110, 92, 2.9, 1.2) + flame(70, 52, 2.6, 2.1) + "</svg>";
  };
  const GOTHIC_CORNER =
    '<svg viewBox="0 0 100 100" fill="none" stroke="#cfa955" stroke-width="1.2" opacity=".65">' +
    '<path d="M4 96V30Q4 4 30 4H96"/><path d="M12 96V36Q12 12 36 12H96" stroke-opacity=".4"/>' +
    '<path d="M24 24C40 24 44 36 36 44C30 50 22 44 26 38C30 33 36 36 34 40"/><path d="M24 24C24 40 36 44 44 36C50 30 44 22 38 26"/>' +
    '<circle cx="24" cy="24" r="3" fill="#cfa955"/><path d="M50 4Q56 10 62 4M4 50Q10 56 4 62"/></svg>';

  // ---------- 5. Synthwave ----------
  const SYNTH_MTN =
    '<svg class="sw-mtn" viewBox="0 0 1440 200" preserveAspectRatio="none"><defs><linearGradient id="mlw-m" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a1458"/><stop offset="1" stop-color="#160634"/></linearGradient></defs>' +
    '<path d="M0 200L0 120L120 60L240 110L360 40L470 120L560 80L700 200Z" fill="url(#mlw-m)" opacity=".7"/><path d="M1440 200L1440 110L1330 50L1210 120L1100 60L980 130L860 200Z" fill="url(#mlw-m)" opacity=".7"/>' +
    '<g fill="#1a0838" stroke="#ff5fd2" stroke-width="1.4" stroke-linejoin="round"><path d="M0 200L0 150L70 100L140 150L210 90L300 160L370 120L470 200Z"/><path d="M1440 200L1440 140L1370 95L1300 150L1220 100L1130 165L1060 130L960 200Z"/></g>' +
    '<g stroke="#ff5fd2" stroke-opacity=".3" stroke-width="1"><path d="M70 100L120 200M210 90L190 200M210 90L260 200M370 120L340 200M1370 95L1320 200M1220 100L1240 200M1220 100L1170 200M1060 130L1090 200"/></g></svg>';
  const SYNTH_CITY = (() => {
    const r = seeded(17);
    let x = 0, s = '<svg class="sw-city" viewBox="0 0 300 170"><g fill="#160634" stroke="#5ff0ff" stroke-width="1.1">';
    while (x < 300) {
      const w = 18 + r() * 30, h = 40 + r() * 120;
      s += `<path d="M${f1(x)} 170V${f1(170 - h)}h${f1(w * 0.3)}v-8h${f1(w * 0.4)}v8h${f1(w * 0.3)}V170"/>`;
      x += w + 4;
    }
    return s + '</g><g stroke="#ff5fd2" stroke-opacity=".5" stroke-width=".8"><path d="M0 150H300M0 130H300" stroke-dasharray="2 9"/></g></svg>';
  })();
  const SYNTH_PYRAMID =
    '<svg class="sw-pyramid" viewBox="0 0 220 150"><path d="M10 150L110 10L210 150Z" fill="#160634" stroke="#ff5fd2" stroke-width="1.6"/>' +
    '<g stroke="#ff5fd2" stroke-opacity=".45" stroke-width="1" fill="none"><path d="M110 10L110 150M60 80L160 80M38 112L182 112M110 10L60 150M110 10L160 150"/></g>' +
    '<circle cx="110" cy="10" r="3" fill="#ffd0f0" class="mk-breathe" style="--t:4s;--o1:.4;--o2:1"/></svg>';
  const SYNTH_PALMS = (() => {
    const palm = (x, h, lean) => {
      let fr = "";
      for (let k = 0; k < 7; k++) { const a = -150 + k * 40; fr += `<path d="M0 0Q${f1(26 * Math.cos((a * Math.PI) / 180))} ${f1(26 * Math.sin((a * Math.PI) / 180) - 10)} ${f1(46 * Math.cos((a * Math.PI) / 180))} ${f1(46 * Math.sin((a * Math.PI) / 180) + 8)}" stroke="#0e0322" stroke-width="5" fill="none" stroke-linecap="round"/>`; }
      return `<g transform="translate(${x} 220)"><path d="M0 0Q${lean} ${-h / 2} ${lean * 1.6} ${-h}" stroke="#0e0322" stroke-width="5" fill="none"/>` +
        `<g transform="translate(${f1(lean * 1.6)} ${-h})"><g class="mk-sway" style="--a:2.5deg;--t:${(6 + x / 60).toFixed(1)}s;transform-origin:0 0">${fr}</g></g></g>`;
    };
    return `<svg class="sw-palms" viewBox="0 0 200 220">${palm(60, 170, 14)}${palm(130, 130, -10)}</svg>`;
  })();
  const SYNTH_CLOUDS =
    '<svg class="sw-clouds" viewBox="0 0 1440 300" preserveAspectRatio="none"><g fill="#ff7ab8" opacity=".22">' +
    '<ellipse cx="300" cy="190" rx="260" ry="7"/><ellipse cx="420" cy="214" rx="180" ry="5"/><ellipse cx="1100" cy="170" rx="300" ry="8"/><ellipse cx="980" cy="200" rx="200" ry="5"/>' +
    '<ellipse cx="720" cy="240" rx="420" ry="6" fill="#ffb07a"/><ellipse cx="200" cy="120" rx="180" ry="4" fill="#c06bff"/><ellipse cx="1240" cy="110" rx="200" ry="4" fill="#c06bff"/></g></svg>';
  const SYNTH_OSC = (() => {
    let d = "M0 50";
    for (let x = 0; x <= 2880; x += 20) d += `L${x} ${f1(50 + 18 * Math.sin((x / 1440) * Math.PI * 8) * Math.sin((x / 1440) * Math.PI * 2 + 1))}`;
    return `<svg class="sw-osc" viewBox="0 0 2880 100" preserveAspectRatio="none"><path d="${d}" stroke="#7af6ff" stroke-width="1.6" fill="none" style="filter:drop-shadow(0 0 4px #4fe6ff)"/></svg>`;
  })();

  // ---------- 6. Cosmic ----------
  let starfieldUrl = null;
  const starfield = () => {
    if (starfieldUrl) return starfieldUrl;
    const c = document.createElement("canvas");
    c.width = c.height = 900;
    const g = c.getContext("2d");
    const r = seeded(77);
    for (let i = 0; i < 320; i++) {
      const x = r() * 900, y = r() * 900, rad = 0.3 + r() * 1.1, a = 0.3 + r() * 0.6;
      g.fillStyle = r() < 0.2 ? `rgba(190,205,255,${a})` : r() < 0.1 ? `rgba(255,220,200,${a})` : `rgba(235,235,250,${a})`;
      g.beginPath();
      g.arc(x, y, rad, 0, Math.PI * 2);
      g.fill();
    }
    starfieldUrl = c.toDataURL("image/png");
    return starfieldUrl;
  };
  const cosmicTwinkles = () => {
    const r = seeded(12);
    let s = "";
    for (let i = 0; i < 14; i++) s += `<i class="cs-tw" style="left:${(r() * 100).toFixed(1)}%;top:${(r() * 70).toFixed(1)}%;--t:${(7 + r() * 9).toFixed(1)}s;--d:-${(r() * 14).toFixed(1)}s"></i>`;
    return s;
  };
  const COSMIC_ORBITS =
    '<svg class="cs-orbits" viewBox="-200 -200 400 400"><g transform="rotate(-14)" fill="none" stroke="rgba(205,210,235,.2)" stroke-width="1">' +
    '<ellipse rx="190" ry="62"/><ellipse rx="140" ry="46"/><ellipse rx="95" ry="31" stroke-dasharray="2 6"/>' +
    '<circle r="3.4" fill="#d6d3ff" stroke="none"><animateMotion dur="140s" repeatCount="indefinite" path="M190,0 A190,62 0 1,1 -190,0 A190,62 0 1,1 190,0"/></circle>' +
    '<circle r="2.2" fill="#9fd8ff" stroke="none"><animateMotion dur="90s" repeatCount="indefinite" path="M-140,0 A140,46 0 1,1 140,0 A140,46 0 1,1 -140,0"/></circle></g></svg>';

  // ---------- 7. Zen ----------
  function zenTree() {
    const r = seeded(9);
    const T = [[10, 520], [40, 380], [30, 260], [90, 170]];
    const A = [[86, 176], [160, 120], [260, 110], [380, 70]];
    const B = [[60, 300], [120, 280], [200, 300], [280, 270]];
    const C = [[90, 170], [100, 110], [140, 60], [200, 30]];
    const blossoms = (curve, n, delay0) => {
      let s = "";
      for (let i = 0; i < n; i++) {
        const t = 0.15 + (0.85 * i) / Math.max(1, n - 1);
        const [x, y] = bez(curve, t);
        const ox = (r() - 0.5) * 22, oy = (r() - 0.5) * 18, k = 0.6 + r() * 0.6, rot = r() * 72;
        let fl = "";
        for (let p = 0; p < 5; p++) fl += `<ellipse cx="0" cy="-4.8" rx="3.4" ry="5" fill="${r() < 0.5 ? "#f6c9d4" : "#f9d9e1"}" transform="rotate(${p * 72})"/>`;
        s += `<g transform="translate(${f1(x + ox)} ${f1(y + oy)}) rotate(${f1(rot)}) scale(${k.toFixed(2)})"><g class="mk-bloom" style="--u:${(delay0 + i * 0.16 + r() * 0.3).toFixed(2)}s">${fl}<circle r="1.9" fill="#d9788f"/></g></g>`;
      }
      return s;
    };
    return '<svg class="zn-tree" viewBox="0 0 420 520" preserveAspectRatio="xMinYMin meet"><g fill="none" stroke="#3e2f26" stroke-linecap="round">' +
      `<path d="${curvePath(T)}" stroke-width="16"/></g>` +
      `<g class="mk-sway" style="--a:.6deg;--t:12s;--d:-3s;transform-origin:86px 176px"><path d="${curvePath(A)}" stroke="#3e2f26" stroke-width="7" fill="none" stroke-linecap="round"/>` +
      `<path d="M260 110C280 130 300 136 330 134" stroke="#3e2f26" stroke-width="3" fill="none"/>${blossoms(A, 12, 0.3)}${blossoms([[260, 110], [280, 130], [300, 136], [330, 134]], 4, 1.4)}</g>` +
      `<g class="mk-sway" style="--a:.9deg;--t:9s;--d:-5s;transform-origin:60px 300px"><path d="${curvePath(B)}" stroke="#3e2f26" stroke-width="5" fill="none" stroke-linecap="round"/>${blossoms(B, 8, 0.8)}</g>` +
      `<g class="mk-sway" style="--a:.7deg;--t:14s;--d:-8s;transform-origin:90px 170px"><path d="${curvePath(C)}" stroke="#3e2f26" stroke-width="5" fill="none" stroke-linecap="round"/>${blossoms(C, 8, 0.5)}</g></svg>`;
  }
  function zenBamboo() {
    const r = seeded(21);
    let s = '<svg class="zn-bamboo" viewBox="0 0 260 600" preserveAspectRatio="xMaxYMax meet"><defs><linearGradient id="mlz-bb" x1="0" x2="1">' +
      '<stop offset="0" stop-color="#6f7f4e"/><stop offset=".5" stop-color="#9aa86a"/><stop offset="1" stop-color="#5f6e40"/></linearGradient></defs>';
    const stalks = [[70, 560, 14, 0.4], [120, 600, 16, 0], [170, 520, 12, -0.3], [215, 590, 15, 0.2], [245, 480, 11, -0.5]];
    stalks.forEach(([x, h, w, lean], i) => {
      let seg = "", leaves = "";
      for (let y = 600; y > 600 - h; y -= 62) seg += `<rect x="${f1(x - w / 2)}" y="${f1(y - 60)}" width="${w}" height="60" rx="2"/><rect x="${f1(x - w / 2 - 1)}" y="${f1(y - 62)}" width="${w + 2}" height="3" rx="1.5" fill="#55623a"/>`;
      const top = 600 - h;
      for (let k = 0; k < 5; k++) {
        const ly = top + 40 + k * 46, dir = k % 2 ? 1 : -1;
        leaves += `<g transform="translate(${x} ${ly}) rotate(${dir * (60 + r() * 25)})"><g class="mk-flutter" style="--t:${(3.6 + r() * 2.4).toFixed(1)}s;--d:-${(r() * 5).toFixed(1)}s;--a:${(4 + r() * 4).toFixed(1)}deg">` +
          `<path d="M0 0C-4 -10 -4 -34 0 -50C4 -34 4 -10 0 0Z" fill="${r() < 0.5 ? "#6d8048" : "#56683a"}"/></g></g>`;
      }
      s += `<g class="mk-sway" style="--a:${(0.5 + r() * 0.6).toFixed(2)}deg;--t:${(9 + i * 1.7).toFixed(1)}s;--d:-${(i * 2.3).toFixed(1)}s;transform-origin:${x}px 600px">` +
        `<g transform="rotate(${lean} ${x} 600)"><g fill="url(#mlz-bb)">${seg}</g>${leaves}</g></g>`;
    });
    return s + "</svg>";
  }
  const ZEN_MTN =
    '<svg class="zn-mtn" viewBox="0 0 1440 300" preserveAspectRatio="none"><defs><linearGradient id="mlz-m" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0" stop-color="#5b4a3d" stop-opacity=".26"/><stop offset="1" stop-color="#5b4a3d" stop-opacity="0"/></linearGradient></defs>' +
    '<path d="M0 300L0 210C160 170 260 90 420 120C560 146 640 60 800 80C960 100 1040 170 1200 150C1320 136 1380 160 1440 170L1440 300Z" fill="url(#mlz-m)" opacity=".7"/>' +
    '<path d="M0 300L0 250C200 220 340 180 520 200C700 220 820 170 1000 190C1180 210 1300 240 1440 230L1440 300Z" fill="url(#mlz-m)"/></svg>';
  const ZEN_LANTERN =
    '<svg class="zn-lantern" viewBox="0 0 80 160"><g fill="#8a8378"><rect x="30" y="120" width="20" height="36"/><rect x="18" y="150" width="44" height="10" rx="2"/>' +
    '<rect x="16" y="112" width="48" height="10" rx="2"/><path d="M6 60H74L60 44H20Z"/><rect x="40" y="30" width="0" height="0"/><path d="M34 44Q40 26 46 44Z"/><circle cx="40" cy="28" r="4"/></g>' +
    '<rect x="22" y="62" width="36" height="50" fill="#7a746a"/><rect x="30" y="72" width="20" height="26" fill="#f6d9a0" class="mk-breathe" style="--t:6s;--o1:.55;--o2:.9"/>' +
    '<path d="M22 62H58" stroke="#6a645a" stroke-width="2"/></svg>';
  const ZEN_STONES =
    '<svg class="zn-stones" viewBox="0 0 300 60"><g fill="#8f8a80"><ellipse cx="40" cy="40" rx="34" ry="12"/><ellipse cx="130" cy="30" rx="30" ry="10"/><ellipse cx="220" cy="42" rx="36" ry="12"/></g>' +
    '<g fill="rgba(255,255,255,.25)"><ellipse cx="34" cy="35" rx="18" ry="4"/><ellipse cx="124" cy="26" rx="14" ry="3"/><ellipse cx="214" cy="37" rx="18" ry="4"/></g></svg>';

  // ---------- 8. Noir ----------
  let marbleUrl = null;
  const marble = () => {
    if (marbleUrl) return marbleUrl;
    const c = document.createElement("canvas");
    c.width = 1400;
    c.height = 900;
    const g = c.getContext("2d");
    const grd = g.createLinearGradient(0, 0, 1400, 900);
    grd.addColorStop(0, "#0d0d0e");
    grd.addColorStop(0.5, "#121213");
    grd.addColorStop(1, "#0a0a0b");
    g.fillStyle = grd;
    g.fillRect(0, 0, 1400, 900);
    const r = seeded(88);
    // Veins: wandering curves with soft and fine passes, a few touched with gold
    for (let v = 0; v < 26; v++) {
      let x = r() * 1400, y = r() * 900, a = r() * Math.PI * 2;
      const gold = r() < 0.18;
      const pts = [[x, y]];
      for (let s = 0; s < 40; s++) { a += (r() - 0.5) * 0.5; x += Math.cos(a) * 26; y += Math.sin(a) * 26; pts.push([x, y]); }
      for (const [w, alpha, blur] of [[5, 0.05, 6], [1.2, gold ? 0.22 : 0.13, 0], [0.5, gold ? 0.35 : 0.18, 0]]) {
        g.save();
        g.strokeStyle = gold ? `rgba(214,188,130,${alpha})` : `rgba(210,210,215,${alpha})`;
        g.lineWidth = w * (0.6 + r());
        g.shadowBlur = blur;
        g.shadowColor = g.strokeStyle;
        g.beginPath();
        g.moveTo(pts[0][0], pts[0][1]);
        for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
        g.stroke();
        g.restore();
      }
    }
    marbleUrl = c.toDataURL("image/jpeg", 0.86);
    return marbleUrl;
  };
  const NOIR_DECO =
    '<svg viewBox="0 0 100 100" fill="none" stroke="#d6be82" stroke-width=".9" opacity=".7"><path d="M4 96V4H96" stroke-width="1.1"/>' +
    '<path d="M4 4L46 46M4 4L58 30M4 4L30 58M4 4L66 18M4 4L18 66" stroke-opacity=".5"/><path d="M4 40A36 36 0 0 0 40 4" stroke-opacity=".7"/><path d="M4 26A22 22 0 0 0 26 4"/>' +
    '<rect x="1" y="1" width="6" height="6" fill="#d6be82" transform="rotate(45 4 4)"/></svg>';
  const NOIR_CREST =
    '<svg class="nr-crest" viewBox="0 0 120 50" fill="none" stroke="#d6be82" stroke-width=".9" opacity=".7"><path d="M10 40H110"/>' +
    '<path d="M60 40L60 8M60 40L40 12M60 40L80 12M60 40L24 22M60 40L96 22" stroke-opacity=".55"/><path d="M30 40A30 30 0 0 1 90 40"/><circle cx="60" cy="8" r="2" fill="#d6be82"/></svg>';

  // Scene builders. data-fx-region / data-fx-emit mark where canvas effects live.
  const SCENES = {
    sadhu: () =>
      `<div class="sd-sky"></div><div class="sd-stars" style="background-image:${starDots(34, 5, "240,225,190")}"></div><div class="sd-moon"></div>` +
      `<div class="sd-sun"></div>${yantraSvg()}${SADHU_FAR}<div class="sd-haze"></div>` +
      '<svg class="sd-hills" viewBox="0 0 1440 300" preserveAspectRatio="none"><path d="M0 300L0 150C180 120 320 160 520 130C720 100 860 150 1040 124C1220 100 1340 130 1440 120L1440 300Z" fill="#142017"/></svg>' +
      `${SADHU_TEMPLE}${SADHU_FIGURE}<div class="sd-rays" data-fx-region="rays"></div><div class="sd-canopymass"></div>${sadhuTree()}<div class="sd-glow"></div>${SADHU_GROUND}` +
      `<div class="sd-canopy" data-fx-region="canopy" style="left:0;top:0;width:45%;height:30%"></div>` +
      `${SADHU_LEDGE}${SADHU_TANPURA}${SADHU_INCENSE}${sadhuForeground()}<div class="sd-vig"></div>`,
    lofi: () =>
      `<div class="lf-wall"></div><div class="lf-win" data-fx-region="win">${LOFI_SKYLINE}<div class="lf-bokeh">${lofiBokeh()}</div>` +
      `<div class="lf-glass"></div><div class="lf-mullion"></div><div class="lf-transom"></div></div>` +
      `<div class="lf-rod"></div>${LOFI_CURTAIN("l")}${LOFI_CURTAIN("r")}${LOFI_SHEETS}<div class="lf-desk"></div>` +
      `${LOFI_LAMP}<div class="lf-tt"><div class="lf-plinth"></div><div class="lf-platter"></div><div class="lf-disc"></div><div class="lf-glare"></div>${LOFI_ARM}</div>` +
      `${LOFI_PHONES}${LOFI_MUG}<div class="lf-grain"></div><div class="lf-vig"></div>`,
    cyberpunk: () =>
      `<div class="cy-sky"></div>${cyberSkyline("cy-far", 11, "#0c1538", 120, 380, 0.04, false)}${CYBER_HOLO}` +
      `${cyberSkyline("cy-mid", 23, "#060a1c", 60, 300, 0.07, true)}<div class="cy-fog"></div><i class="cy-car a"></i><i class="cy-car b"></i>` +
      `<div class="cy-street">${cyberSkyline("cy-reflect", 23, "#060a1c", 60, 300, 0.07, true)}<div class="cy-ripple"></div>` +
      `<i class="cy-puddle" style="left:18%;top:30%;width:22vmin;height:2.4vmin;background:rgba(79,230,255,.35)"></i>` +
      `<i class="cy-puddle" style="left:62%;top:52%;width:28vmin;height:2.8vmin;background:rgba(255,92,220,.3)"></i></div>` +
      `<div class="cy-hud"><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i>` +
      `<span class="cy-tag">ARROW // LYRIC FEED</span><span class="cy-tag r">SYNC ● LIVE</span></div>`,
    gothic: () =>
      `<div class="gt-stone"></div><div class="gt-tex"></div>${GOTHIC_NAVE}${GOTHIC_WINDOW}` +
      `<div class="gt-beams" data-fx-region="beams" style="left:34%;top:20%;width:36%;height:70%"></div>` +
      `<i class="gt-beam a"></i><i class="gt-beam b"></i><i class="gt-beam c"></i>` +
      `${gothicCandelabra("l")}${gothicCandelabra("r")}<div class="gt-vig"></div><div class="gt-frame">` +
      [["left:-6px;top:-6px", ""], ["right:-6px;top:-6px", "scaleX(-1)"], ["left:-6px;bottom:-6px", "scaleY(-1)"], ["right:-6px;bottom:-6px", "scale(-1,-1)"]]
        .map(([p, t]) => `<div class="gt-corner" style="position:absolute;${p};transform:${t || "none"}">${GOTHIC_CORNER}</div>`).join("") + "</div>",
    synthwave: () =>
      `<div class="sw-sky"></div><div class="sw-stars" style="background-image:${starDots(30, 8, "255,220,255")}"></div>${SYNTH_OSC}${SYNTH_CLOUDS}` +
      `<div class="sw-glow"></div><div class="sw-sun"></div>${SYNTH_MTN}${SYNTH_PYRAMID}${SYNTH_CITY}${SYNTH_PALMS}<div class="sw-ground"><div class="sw-grid"></div></div>`,
    cosmic: () =>
      `<div class="cs-sky"></div><i class="cs-neb n1"></i><i class="cs-neb n2"></i><i class="cs-neb n3"></i><i class="cs-neb n4"></i>` +
      `<div class="cs-stars" style="background-image:url(${starfield()})"></div>${cosmicTwinkles()}${COSMIC_ORBITS}` +
      `<div class="cs-ring"></div><div class="cs-planet"></div><div class="cs-shoot"></div>`,
    zen: () =>
      `<div class="zn-paper"></div><div class="zn-washi"></div><div class="zn-sun"></div>${ZEN_MTN}<div class="zn-mist"></div>` +
      `<div class="zn-pond"><div class="zn-shine"></div><i class="zn-ripple" style="left:30%;top:50%;--d:0s"></i><i class="zn-ripple" style="left:66%;top:62%;--d:-3s"></i>` +
      `<i class="zn-ripple" style="left:48%;top:35%;--d:-5.5s"></i></div>${ZEN_STONES}${ZEN_LANTERN}${zenBamboo()}${zenTree()}` +
      `<div data-fx-region="blossom" style="left:0;top:0;width:42%;height:34%"></div><div class="zn-seal">静</div>`,
    noir: () =>
      `<div class="nr-marble" style="background-image:url(${marble()})"></div><div class="nr-light"></div><div class="nr-floor"></div>${NOIR_CREST}` +
      `<div class="nr-frame">` +
      [["left:-1px;top:-1px", ""], ["right:-1px;top:-1px", "scaleX(-1)"], ["left:-1px;bottom:-1px", "scaleY(-1)"], ["right:-1px;bottom:-1px", "scale(-1,-1)"]]
        .map(([p, t]) => `<div class="nr-deco" style="position:absolute;${p};transform:${t || "none"}">${NOIR_DECO}</div>`).join("") +
      `</div><div class="nr-glint"></div><div class="nr-vig"></div>`,
  };

  // ---------- Painted artwork scenes ----------
  // Positions are percentages of the painting itself, so details line up at any window size.
  // glows: living light on the painting. emit/regions: where smoke, dust and leaves come from. els: cut-out layers.
  const ART_LAYOUT = {
    sadhu: {
      glows: [["fire", 36, 66.6], ["lamp", 75.5, 60], ["lamp", 27.8, 82.5], ["sun", 17, 6]],
      emit: [["incense", 36, 64.5]],
      regions: [["rays", 2, 0, 40, 48], ["canopy", 0, 0, 45, 35]],
      els: [
        // [file, left%, top%, width%, depth, sway seconds, sway angle, sway origin, extra transform, filter]
        ["leaves", -8, -14, 46, 34, 10, "1.2deg", "50% 0", "", "brightness(.55) saturate(.9) blur(1.6px)"],
        ["bells", 12, 3, 15, 26, 7.5, "1.4deg", "50% 0", "", "brightness(.8) contrast(1.05) drop-shadow(0 6px 10px rgba(0,0,0,.45))"],
        ["leaves", 63, 65, 42, 40, 12, "1deg", "50% 0", "rotate(180deg)", "brightness(.45) saturate(.9) blur(2.2px)"],
      ],
    },
  };
  function artScene(id) {
    const art = artFor(id);
    const L = ART_LAYOUT[id] || { glows: [], emit: [], regions: [], els: [] };
    const pos = (x, y) => `left:${x}%;top:${y}%`;
    let kb = `<div class="art-bg" style="background-image:url(${art.background})"></div>`;
    for (const [kind, x, y] of L.glows) kb += `<i class="art-glow ${kind}" style="${pos(x, y)};animation-delay:-${(x % 7).toFixed(1)}s"></i>`;
    for (const [type, x, y] of L.emit) kb += `<i data-fx-emit="${type}" style="${pos(x, y)};width:2px;height:2px"></i>`;
    for (const [name, x, y, w, h] of L.regions) kb += `<div data-fx-region="${name}" style="${pos(x, y)};width:${w}%;height:${h}%"></div>`;
    let fg = "";
    L.els.forEach(([file, x, y, w, depth, t, a, origin, extra, filter], i) => {
      if (!art[file]) return;
      fg += `<div class="art-layer" style="--depth:${depth}"><div class="art-el" style="${pos(x, y)};width:${w}%;transform:${extra || "none"};filter:${filter}">` +
        `<div class="art-sway" style="--t:${t}s;--a:${a};--o:${origin};--d:-${(i * 3.1).toFixed(1)}s"><img src="${art[file]}" alt=""></div></div></div>`;
    });
    return `<div class="art-stage" style="--ar:${L.ar || 1.7917}"><div class="art-layer" style="--depth:10"><div class="art-kb">${kb}</div></div>${fg}</div><div class="art-dim"></div>`;
  }
  const svgSadhu = SCENES.sadhu;
  SCENES.sadhu = () => (artFor("sadhu") ? artScene("sadhu") : svgSadhu());

  // ---------- Theme progress-bar decorations ----------
  const CASSETTE =
    '<svg class="pg-cassette" viewBox="0 0 30 20" width="30" height="20"><rect x=".5" y=".5" width="29" height="19" rx="2.5" fill="#d8a8b2" stroke="#8a5e68"/>' +
    '<rect x="3" y="3" width="24" height="7.5" rx="1" fill="#f6e9dc"/><rect x="5" y="5" width="20" height=".8" fill="#c99"/><rect x="5" y="7" width="13" height=".8" fill="#c99"/>' +
    '<rect x="7" y="11" width="16" height="6.2" rx="3" fill="#3b2b30"/>' +
    '<g class="reel"><circle cx="11" cy="14.1" r="2.2" fill="#f6e9dc"/><path d="M11 12.3v3.6M9.2 14.1h3.6" stroke="#3b2b30" stroke-width=".7"/></g>' +
    '<g class="reel"><circle cx="19" cy="14.1" r="2.2" fill="#f6e9dc"/><path d="M19 12.3v3.6M17.2 14.1h3.6" stroke="#3b2b30" stroke-width=".7"/></g></svg>';
  const BLOSSOM = (() => {
    let s = '<svg viewBox="-10 -10 20 20" width="16" height="16">';
    for (let i = 0; i < 5; i++) s += `<ellipse cx="0" cy="-4.6" rx="3" ry="4.6" fill="#f6c6d3" transform="rotate(${i * 72})"/>`;
    return s + '<circle r="1.9" fill="#d4738f"/></svg>';
  })();

  let progW = 0, progBuiltKey = "", reels = [];
  function buildProgress() {
    const t = settings.theme;
    const w = progW;
    const key = t + "|" + w + "|" + (t === "cyberpunk" ? curUri : "");
    if (key === progBuiltKey) return;
    progBuiltKey = key;
    progExtra.textContent = "";
    progThumb.innerHTML = "";
    reels = [];
    if (t === "sadhu" && w) {
      // Rudraksha mala: beads light up (saffron) as the song is counted through; guru bead and tassel close the string
      const n = Math.max(8, Math.floor(w / 14));
      const wrap = el("div", "pg-beads", progExtra);
      for (let i = 0; i < n; i++) el("i", "pg-bead", wrap).style.setProperty("--pos", (i / (n - 1)).toFixed(4));
      el("div", "pg-guru", progExtra);
    } else if (t === "cyberpunk" && w) {
      // Waveform generated from the track ID: each song has its own stable signal
      const n = Math.max(10, Math.floor(w / 4));
      const r = seeded(hashStr(curUri || "arrow"));
      const ph = r() * 6;
      const wrap = el("div", "pg-wave", progExtra);
      for (let i = 0; i < n; i++) {
        const h = 3 + 17 * (0.5 + 0.5 * Math.sin(i * 0.21 + ph)) * (0.45 + 0.55 * r());
        const b = el("i", "", wrap);
        b.style.setProperty("--h", h.toFixed(1) + "px");
        b.style.setProperty("--pos", (i / (n - 1)).toFixed(4));
      }
    } else if (t === "lofi") {
      progThumb.innerHTML = CASSETTE;
      reels = [...progThumb.querySelectorAll(".reel")];
    } else if (t === "zen") {
      progThumb.innerHTML = BLOSSOM;
    }
  }
  new ResizeObserver((entries) => {
    progW = Math.round(entries[0].contentRect.width);
    buildProgress();
  }).observe(prog);

  // ---------- Apply theme (crossfade between environments) ----------
  let builtTheme = null, sceneEl = null, vinyl = null, shootEl = null, artStage = null;
  let shootIn = 12;
  function buildTheme(th) {
    builtTheme = th.id;
    sceneHost.querySelectorAll(".ml-scene.ml-leaving").forEach((n) => n.remove()); // never more than one scene fading out
    if (sceneEl) {
      const old = sceneEl;
      old.classList.add("ml-leaving");
      setTimeout(() => old.remove(), 950);
    }
    sceneEl = null;
    vinyl = null;
    shootEl = null;
    artStage = null;
    if (th.id !== "default") {
      sceneEl = el("div", "ml-scene ml-entering", sceneHost);
      sceneEl.dataset.scene = th.id;
      sceneEl.innerHTML = SCENES[th.id]();
      vinyl = sceneEl.querySelector(".lf-disc");
      shootEl = sceneEl.querySelector(".cs-shoot");
      artStage = sceneEl.querySelector(".art-stage");
      const fresh = sceneEl;
      setTimeout(() => fresh.classList.remove("ml-entering"), 30);
    }
    brand.innerHTML = (th.icon || "") + "<span>Arrow Mode</span>";
    shootIn = 10 + Math.random() * 10;
    progBuiltKey = "";
    buildProgress();
    syncScenePlayback();
    // Particles fade out with the old scene and return once the new one has laid out
    canvas.style.opacity = "0";
    clearTimeout(themeFxTimer);
    themeFxTimer = setTimeout(() => { measureScene(); fxReset(); canvas.style.opacity = "1"; }, 450);
  }
  let themeFxTimer = 0;

  let albumGlow = null;
  function applySettings() {
    const s = settings;
    const th = THEME[s.theme] || THEME.default;
    const isDef = th.id === "default";
    root.dataset.mode = s.mode;
    root.dataset.info = s.showInfo ? "1" : "0";
    root.dataset.shimmer = s.shimmer ? "1" : "0";
    root.dataset.bg = s.bgStyle;
    root.dataset.orbs = s.orbs ? "1" : "0";
    root.dataset.shimmerSync = s.shimmerSync ? "1" : "0";
    root.dataset.theme = th.id;
    if (builtTheme !== th.id) buildTheme(th);
    const v = (k, val) => root.style.setProperty(k, val);
    v("--ml-size", s.fontSize + "px");
    v("--ml-text", isDef ? s.textColor : th.text);
    v("--shimmer-color", isDef ? s.shimmerColor : th.shimmer);
    v("--shimmer-speed", s.shimmerSpeed + "s");
    v("--glow-k", s.glowStrength * (th.glowScale ?? 1));
    v("--ml-glow", isDef ? (s.glowFromAlbum && albumGlow ? albumGlow : s.glowColor) : th.glow);
    v("--bg-blur", s.bgBlur + "px");
    v("--bg-dim", s.bgDim);
    v("--bg-speed", s.bgSpeed);
    v("--bg-color", s.bgColor);
    v("--art-blur", s.artBlur + "px");
    v("--art-dim", s.artDim);
    root.dataset.artMotion = s.artMotion && !reducedMotion.matches ? "1" : "0";
    modeButtons.forEach(([id, b]) => b.classList.toggle("on", id === s.mode));
    infoBtn.textContent = s.showInfo ? "Lyrics only" : "Show info";
    infoBtn.title = s.showInfo ? "Hide album art and song info" : "Show album art and song info";
    toolbarThemeSelect.value = th.id;
    panelThemeSelect.value = th.id;
    syncers.forEach((f) => f());
    rows.forEach(([r, when]) => (r.style.display = when() ? "" : "none"));
    fxReset();
    requestAnimationFrame(() => update(true));
  }

  // ---------- Lyrics ----------
  let lines = [];       // { t, text, el, txt, lastP }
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
      return { none: true }; // not cached, so it retries next time
    }
  }

  function clearLines() {
    lines = [];
    active = -2;
    listEl.textContent = "";
    listEl.style.transform = "";
    lyricsEl.classList.remove("ml-unsynced");
  }

  async function loadTrack() {
    const item = Spicetify.Player.data && Spicetify.Player.data.item;
    if (!item) { curUri = null; clearLines(); msgEl.textContent = "Nothing is playing"; return; }
    if (item.uri === curUri) return;
    const uri = (curUri = item.uri);
    if (settings.theme === "cyberpunk") buildProgress(); // new song, new waveform

    const meta = item.metadata || {};
    const img = imageUrl(meta) || (item.images && item.images[0] && item.images[0].url) || "";
    root.style.setProperty("--ml-art", img ? `url("${img}")` : "none");
    cover.src = img;
    cover.style.visibility = img ? "visible" : "hidden";
    titleEl.textContent = meta.title || item.name || "";
    artistEl.textContent = meta.artist_name || (item.artists || []).map((a) => a.name).join(", ");
    loadAlbumColors(uri, img);

    clearLines();
    if (!uri.startsWith("spotify:track:")) { msgEl.textContent = "No lyrics for this"; return; }
    msgEl.textContent = "Loading lyrics…";

    const res = await fetchLyrics(uri);
    if (uri !== curUri) return; // song changed while loading
    if (res.none) { msgEl.textContent = "No lyrics for this song"; return; }

    msgEl.textContent = "";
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
  }

  function update(force, pos = getProgress()) {
    if (!synced || !lines.length) return;
    pos += 150; // small lead so lines don't feel late
    const idx = findActive(pos);
    if (idx !== active || force) { active = idx; applyActive(); }
    if ((settings.mode === "fill" || (settings.shimmer && settings.shimmerSync)) && idx >= 0) {
      const l = lines[idx];
      const next = lines[idx + 1];
      const dur = Math.max(300, Math.min(next ? next.t - l.t : 4000, l.text.length * 110 + 900));
      const p = Math.round(Math.max(0, Math.min(1, (pos - l.t) / dur)) * 250) / 2.5; // 0.4% steps: smooth, without needless writes
      if (p !== l.lastP) { l.lastP = p; l.txt.style.setProperty("--p", p + "%"); }
    }
  }

  // ---------- Album colors (Default theme glow + aurora) ----------
  function loadAlbumColors(uri, img) {
    if (!img) return;
    const im = new Image();
    im.crossOrigin = "anonymous";
    im.onload = () => {
      if (uri !== curUri) return;
      try {
        const c = document.createElement("canvas");
        c.width = c.height = 24;
        const g = c.getContext("2d", { willReadFrequently: true });
        g.drawImage(im, 0, 0, 24, 24);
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
        const light = (rgb, k) => "rgb(" + rgb.map((v) => Math.round(v + (255 - v) * k)).join(",") + ")";
        root.style.setProperty("--c1", light(picks[0].rgb, 0.1));
        root.style.setProperty("--c2", light(picks[1].rgb, 0.1));
        root.style.setProperty("--c3", light(picks[2].rgb, 0.1));
        albumGlow = light(picks[0].rgb, 0.35);
        if (settings.glowFromAlbum && settings.theme === "default") root.style.setProperty("--ml-glow", albumGlow);
      } catch {}
    };
    im.src = img;
  }

  // =====================================================================
  // ---------- FX engine: one canvas, driven by the main loop ----------
  // =====================================================================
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
  const smokeSprites = { incense: makeSprite("rgba(226,218,200,.55)", "rgba(206,196,176,.25)"), steam: makeSprite("rgba(255,244,232,.5)", "rgba(240,228,214,.2)") };
  let W = 0, H = 0;
  const fx = { motes: [], leaves: [], petals: [], rain: [], drops: [], smoke: [] };
  const regions = {};   // name -> {x,y,w,h} relative to root, measured on build/resize only
  let emitters = [];    // [{type,x,y}]
  let smokeAcc = 0;

  const fxAmount = () => (reducedMotion.matches || !settings.particles ? 0 : Math.max(0.25, Math.min(2, settings.particles / 80)));
  const regionOr = (name) => regions[name] || { x: 0, y: 0, w: W, h: H };

  function resizeCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = root.clientWidth;
    H = root.clientHeight;
    canvas.width = Math.max(1, W * dpr);
    canvas.height = Math.max(1, H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  function measureScene() {
    for (const k of Object.keys(regions)) delete regions[k];
    emitters = [];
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
      p.r = cfg.def ? 1 + Math.random() * 3.5 : 0.7 + Math.random() * 1.7;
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
      p.wait = anywhere ? Math.random() * 4 : 2 + Math.random() * 9; // stagger so leaves never fall together
      p.vy = 16 + Math.random() * 14;
      p.vx = 10 + Math.random() * 14;
      p.rot = Math.random() * 6.28;
      p.vr = (Math.random() - 0.5) * 0.9;
      p.ph = Math.random() * 6.28;
      p.s = 6 + Math.random() * 4;
      p.c = Math.random() < 0.5 ? "62,92,48" : Math.random() < 0.5 ? "120,104,52" : "88,112,58";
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
      p.s = 3.5 + Math.random() * 3;
      p.c = Math.random() < 0.6 ? "244,190,206" : "250,214,224";
    },
    rain(p, cfg, anywhere) {
      const R = regionOr(cfg.region);
      p.R = R;
      p.x = R.x + Math.random() * (R.w + 40) - 20;
      p.y = anywhere ? R.y + Math.random() * R.h : R.y - 20 - Math.random() * 60;
      p.vy = 380 + Math.random() * 260;
      p.vx = p.vy * 0.08;
      p.len = 10 + Math.random() * 16;
      p.a = 0.06 + Math.random() * 0.14;
    },
    drop(p, cfg, anywhere) {
      const R = regionOr(cfg.region);
      p.R = R;
      p.x = R.x + 6 + Math.random() * (R.w - 12);
      p.y = R.y + Math.random() * R.h * (anywhere ? 0.9 : 0.4);
      p.r = 1.2 + Math.random() * 2;
      p.hold = 1.5 + Math.random() * 6;   // clings to the glass, then slides
      p.v = 0;
      p.trail = 0;
    },
  };

  // Rebuild particles only when something they depend on changed (theme, amount, size, scene regions),
  // so adjusting unrelated settings never makes rain, leaves or dust jump.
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

  function drawFx(dt, t, playing) {
    ctx.clearRect(0, 0, W, H);
    const th = THEME[settings.theme] || THEME.default;
    const f = th.fx || {};
    const amt = fxAmount();

    // Smoke: continuous, slow, dissipating; curls more as it rises
    if (f.smoke && amt && emitters.length) {
      smokeAcc += dt * f.smoke.rate * Math.min(1.5, amt);
      while (smokeAcc > 1 && fx.smoke.length < 90) {
        smokeAcc--;
        const em = emitters.filter((e) => e.type === f.smoke.emit);
        if (!em.length) break;
        const e = em[Math.floor(Math.random() * em.length)];
        const steam = f.smoke.emit === "steam";
        fx.smoke.push({ x: e.x, y: e.y, x0: e.x, vy: -(steam ? 16 : 14) - Math.random() * 8, s: steam ? 4 : 3, a: (steam ? 0.22 : 0.26) + Math.random() * 0.1,
          life: 0, max: steam ? 3 + Math.random() * 1.5 : 5.5 + Math.random() * 2.5, ph: Math.random() * 6.28, spr: smokeSprites[f.smoke.emit] });
      }
    }
    for (let i = fx.smoke.length - 1; i >= 0; i--) {
      const s = fx.smoke[i];
      s.life += dt;
      if (s.life > s.max) { fx.smoke.splice(i, 1); continue; }
      const k = s.life / s.max;
      s.y += s.vy * dt;
      s.x = s.x0 + Math.sin(s.life * 1.3 + s.ph) * (2 + 22 * k) + k * k * 18;
      s.s += (6 + 10 * k) * dt;
      ctx.globalAlpha = s.a * Math.min(1, s.life * 2.5) * (1 - k) * (1 - k);
      ctx.drawImage(s.spr, s.x - s.s / 2, s.y - s.s / 2, s.s, s.s);
    }

    // Rain behind the glass, plus droplets that cling and slide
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
        if (p.y > p.R.y + p.R.h + 20) spawn.rain(p, p.cfg, false);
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
        ctx.globalAlpha = 0.35;
        ctx.fillStyle = "rgb(225,232,255)";
        if (p.trail > 1) { ctx.globalAlpha = 0.12; ctx.fillRect(p.x - 0.6, p.y - p.trail, 1.2, p.trail); ctx.globalAlpha = 0.35; }
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, 6.283);
        ctx.fill();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.3, 0, 6.283);
        ctx.fill();
      }
      ctx.restore();
    }

    // Leaves and petals: fall slowly, sway side to side, and flip (scaleY by a phase) so they read as 3D
    const flutterers = (list, kind) => {
      for (const p of list) {
        if (p.wait > 0) { p.wait -= dt; continue; }
        p.ph += dt * (kind === "leaf" ? 1.5 : 2);
        p.y += p.vy * dt;
        p.x += p.vx * dt + Math.sin(p.ph) * (kind === "leaf" ? 22 : 14) * dt;
        p.rot += p.vr * dt;
        if (p.y > H + 20 || p.x > W + 20) spawn[kind](p, p.cfg, false);
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, 0.35 + 0.65 * Math.abs(Math.cos(p.ph * 0.8)));
        ctx.globalAlpha = kind === "leaf" ? 0.85 : 0.8;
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

    // Motes: soft additive points of light (dust in sunbeams / candlelight, or Default's floating lights)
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

  // Turntable and cassette reels: spin up and coast down smoothly with playback (no abrupt start/stop)
  let spin = 0, spinV = 0;
  function driveSpin(dt, playing) {
    if (!vinyl && !reels.length) return;
    const target = playing && !reducedMotion.matches ? 198 : 0; // 33⅓ rpm
    spinV += (target - spinV) * Math.min(1, dt * (playing ? 1.6 : 0.9));
    if (Math.abs(spinV) < 0.05 && !playing) return;
    spin = (spin + spinV * dt) % 360;
    if (vinyl) vinyl.style.transform = `rotate(${spin.toFixed(2)}deg)`;
    for (const r of reels) r.style.transform = `rotate(${(spin * 2).toFixed(2)}deg)`;
  }

  // Cosmic: an occasional shooting star
  function maybeShootingStar(dt, playing) {
    if (!THEME[settings.theme].shootingStars || !shootEl || reducedMotion.matches) return;
    shootIn -= dt;
    if (shootIn > 0) return;
    shootIn = 18 + Math.random() * 18;
    shootEl.classList.remove("go");
    shootEl.style.left = 45 + Math.random() * 45 + "%";
    shootEl.style.top = 5 + Math.random() * 30 + "%";
    void shootEl.offsetWidth;
    shootEl.classList.add("go");
  }

  // Pause/resume the scene's SVG (SMIL) animations together with the overlay's visibility
  function syncScenePlayback() {
    sceneHost.querySelectorAll("svg").forEach((s) => { try { visible ? s.unpauseAnimations() : s.pauseAnimations(); } catch {} });
  }

  // Painted scenes: layers ease toward the mouse position (plus a very slow idle drift) for depth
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

  // ---------- Main loop (writes only; layout is never read here) ----------
  let lastFrame = 0, lastSec = -1, lastPlaying = null, lastFrac = -1;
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
    maybeShootingStar(dt, playing);
    const dur = getDuration() || 0;
    const frac = dur ? Math.round(Math.min(1, pos / dur) * 2000) / 2000 : 0;
    if (frac !== lastFrac) { lastFrac = frac; prog.style.setProperty("--frac", frac); }
    const sec = Math.floor(pos / 1000);
    if (sec !== lastSec) { lastSec = sec; timeNow.textContent = fmt(pos); timeEnd.textContent = fmt(dur); }
    raf = requestAnimationFrame(loop);
  }

  // ---------- Open / close ----------
  function open() {
    if (visible) return;
    // Close Spotify's own lyrics if they're open, so only Arrow Mode shows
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
    lastFrac = -1;
    setTimeout(() => { measureScene(); fxReset(); }, 80);
    syncScenePlayback();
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
    syncScenePlayback();
    if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
  }

  // "Arrow Mode" button in the player bar, placed just left of Spotify's lyrics button.
  // (Spicetify's own Playbar.Button can't find the player bar in this Spotify version.)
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

  // Hide controls when the mouse is still (not while Customize is open)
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
    if (!visible || e.key !== "Escape" || document.fullscreenElement) return;
    if (panelOpen) setPanel(false);
    else close();
  });

  function syncPlaying() {
    const playing = isPlaying();
    root.classList.toggle("ml-paused", !playing);
    playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
    playBtn.title = playing ? "Pause" : "Play";
  }
  Spicetify.Player.addEventListener("songchange", () => { if (visible) loadTrack(); });

  // Scene positions are measured only here (and when a scene is built), never inside the frame loop
  let measureTimer = 0;
  window.addEventListener("resize", () => {
    if (!visible) return;
    resizeCanvas();
    center();
    clearTimeout(measureTimer);
    measureTimer = setTimeout(() => { measureScene(); fxReset(); }, 150);
  });
  new ResizeObserver(() => center()).observe(lyricsEl);

  // For troubleshooting from Spotify's developer tools
  window.PLLyrics = {
    state: () => ({ visible, curUri, lines: lines.length, synced, theme: settings.theme, settings: { ...settings } }),
    themes: () => THEMES.map((t) => t.id),
    setTheme: (id) => THEME[id] && set("theme", id),
    fx: () => ({ ...Object.fromEntries(Object.entries(fx).map(([k, v]) => [k, v.length])), regions: Object.keys(regions), emitters: emitters.length, spinV: Math.round(spinV) }),
  };

  // The art file may load after this extension: rebuild the current scene when it arrives
  window.addEventListener("arrow-art", () => { if (artFor(settings.theme)) { builtTheme = null; applySettings(); } });
  // The camera drift moves the painting slowly, so keep smoke sources aligned (cheap, every few seconds)
  setInterval(() => { if (visible && artStage) measureScene(); }, 4000);

  applySettings();
  syncPlaying();
})();
