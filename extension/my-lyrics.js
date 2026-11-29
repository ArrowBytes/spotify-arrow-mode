// Arrow Mode: ethereal, Apple Music-style synced lyrics for Spotify (Spicetify extension)
// Opens fullscreen from its own "Arrow Mode" button in the player bar. Spotify's own lyrics
// button keeps working separately. Settings are saved under "my-lyrics:settings".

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
    particles: 80,         // number of floating lights (0 = off)
    orbs: true,            // soft floating light orbs
    mode420: false,        // green psychedelic theme with a burning-joint progress bar
  };
  const settings = { ...DEFAULTS };
  try { Object.assign(settings, JSON.parse(localStorage.getItem(KEY) || "{}")); } catch {}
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
  --ml-glow:#cdb8ff;--c1:#6c5ce7;--c2:#e17aa8;--c3:#3fb6c9;--ml-art:none}
#ml-root.ml-show{display:block;animation:ml-in .6s ease}
@keyframes ml-in{from{opacity:0;transform:scale(1.02)}to{opacity:1;transform:none}}

/* ----- Background ----- */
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
#ml-root[data-bg="solid"]{background:var(--bg-color)}
#ml-root[data-bg="black"]{background:#040406}
#ml-root[data-bg="solid"] .ml-bg,#ml-root[data-bg="black"] .ml-bg{display:none}

/* Soft glowing light orbs tinted by the glow color */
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
canvas.ml-particles{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;mix-blend-mode:screen}

/* ----- Toolbar and bottom controls (fade out when the mouse is still) ----- */
.ml-toolbar,.ml-controls{transition:opacity .4s}
.ml-toolbar{position:absolute;top:18px;right:18px;z-index:4;display:flex;gap:4px;align-items:center;padding:5px;border-radius:999px;
  background:rgba(0,0,0,.22);backdrop-filter:blur(14px);box-shadow:0 0 0 1px rgba(255,255,255,.08) inset}
.ml-toolbar button,.ml-controls button,.ml-panel button{all:unset;cursor:pointer}
.ml-toolbar button{font-size:12px;font-weight:600;padding:6px 12px;border-radius:999px;color:rgba(255,255,255,.85);white-space:nowrap}
.ml-toolbar button:hover{background:rgba(255,255,255,.14);color:#fff}
.ml-toolbar button.on{background:rgba(255,255,255,.92);color:#000;box-shadow:0 0 14px rgba(255,255,255,.45)}
.ml-sep{width:1px;height:18px;background:rgba(255,255,255,.22);margin:0 4px}
.ml-controls{position:absolute;left:50%;bottom:24px;transform:translateX(-50%);z-index:3;display:flex;align-items:center;gap:12px;
  padding:8px 18px;border-radius:999px;width:min(620px,84%);box-sizing:border-box;color:#fff;
  background:rgba(0,0,0,.22);backdrop-filter:blur(14px);box-shadow:0 0 0 1px rgba(255,255,255,.08) inset}
.ml-controls button{display:grid;place-items:center;width:32px;height:32px;border-radius:50%;color:#fff;opacity:.85;flex:none}
.ml-controls button:hover{opacity:1;background:rgba(255,255,255,.12)}
.ml-controls button.ml-play{width:40px;height:40px;background:rgba(255,255,255,.92);color:#000;opacity:1;box-shadow:0 0 16px rgba(255,255,255,.4)}
.ml-controls svg{width:16px;height:16px;fill:currentColor}
.ml-time{font-size:11px;opacity:.7;font-variant-numeric:tabular-nums;min-width:36px;text-align:center;flex:none}
.ml-bar{flex:1;height:4px;border-radius:2px;background:rgba(255,255,255,.2);cursor:pointer;position:relative}
.ml-bar::before{content:"";position:absolute;inset:-8px 0}
.ml-bar-fill{position:absolute;left:0;top:0;bottom:0;width:0;border-radius:2px;background:#fff;box-shadow:0 0 10px rgba(255,255,255,.8)}
#ml-root.ml-idle{cursor:none}
#ml-root.ml-idle .ml-toolbar,#ml-root.ml-idle .ml-controls{opacity:0;pointer-events:none}

/* ----- Customize panel ----- */
.ml-panel{position:absolute;top:66px;right:18px;z-index:5;width:300px;max-height:calc(100% - 170px);overflow-y:auto;box-sizing:border-box;
  padding:0 16px 16px;border-radius:16px;color:#fff;font-size:13px;display:none;
  background:rgba(12,10,20,.55);backdrop-filter:blur(22px) saturate(1.4);box-shadow:0 0 0 1px rgba(255,255,255,.1) inset,0 20px 60px rgba(0,0,0,.4)}
#ml-root.ml-panel-open .ml-panel{display:block}
.ml-panel-head{display:flex;align-items:center;justify-content:space-between;position:sticky;top:0;margin:0 -16px;padding:12px 16px 8px;z-index:1;font-weight:700;font-size:14px;
  background:rgba(22,19,32,.97)}
.ml-panel-head button{padding:2px 8px;border-radius:999px;opacity:.75}
.ml-panel-head button:hover{opacity:1;background:rgba(255,255,255,.12)}
.ml-sec{margin:14px 0 6px;font-size:11px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;opacity:.55}
.ml-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:5px 0}
.ml-row.ml-col{flex-direction:column;align-items:stretch;gap:4px}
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
  box-shadow:0 24px 70px rgba(0,0,0,.45),0 0 calc(50px * var(--glow-k,1)) color-mix(in srgb,var(--ml-glow) calc(45% * var(--glow-k,1)),transparent)}
.ml-title{font-size:24px;font-weight:700;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  text-shadow:0 0 calc(18px * var(--glow-k,1)) rgba(255,255,255,calc(.35 * var(--glow-k,1)))}
.ml-artist{font-size:17px;opacity:.7;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* ----- Lyrics ----- */
.ml-lyrics{position:relative;height:100%;overflow:hidden;min-width:0;padding:0 48px;margin:0 -48px;
  -webkit-mask-image:linear-gradient(transparent,#000 18%,#000 82%,transparent);mask-image:linear-gradient(transparent,#000 18%,#000 82%,transparent)}
.ml-list{position:absolute;left:48px;right:48px;top:0;transition:transform .8s cubic-bezier(.22,.9,.3,1);will-change:transform}
.ml-line{font-size:var(--ml-size,44px);font-weight:800;line-height:1.22;letter-spacing:-.01em;padding:calc(var(--ml-size,44px) * .28) 0;
  cursor:pointer;transform-origin:left center;opacity:.35;transition:opacity .6s,filter .6s,transform .6s;overflow-wrap:break-word}
.ml-line span{text-shadow:0 0 calc(22px * var(--glow-k,1)) rgba(255,255,255,calc(.18 * var(--glow-k,1)))}
.ml-line.active{opacity:1}
.ml-line:not(.active):hover{opacity:.75 !important;filter:none !important}
.ml-msg{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:22px;font-weight:600;opacity:.75;text-align:center;pointer-events:none}
.ml-msg:empty{display:none}

/* Current line: glow plus an optional shimmering light sweep */
#ml-root .ml-line.active span{text-shadow:none;color:transparent;-webkit-background-clip:text;background-clip:text;
  background-image:linear-gradient(100deg,var(--ml-text) 0%,var(--ml-text) 38%,
    color-mix(in srgb,var(--shimmer-color) 55%,#fff) 45%,var(--shimmer-color) 50%,color-mix(in srgb,var(--shimmer-color) 55%,#fff) 55%,
    var(--ml-text) 62%,var(--ml-text) 100%);
  background-size:300% 100%;animation:ml-shimmer var(--shimmer-speed,3.4s) linear infinite;
  filter:drop-shadow(0 0 calc(6px * var(--glow-k,1)) color-mix(in srgb,#fff min(calc(70% * var(--glow-k,1)),100%),transparent))
         drop-shadow(0 0 calc(20px * var(--glow-k,1)) color-mix(in srgb,var(--ml-glow) calc(100% * min(var(--glow-k,1),1)),transparent))}
@keyframes ml-shimmer{from{background-position:100% 0}to{background-position:0% 0}}
/* Shimmer follows the lyrics: the light sweeps across the line while it's sung */
#ml-root[data-shimmer-sync="1"] .ml-line.active span{animation:none;background-position:calc(83% - var(--p,0%) * .66) 0;transition:background-position .12s linear}
#ml-root[data-shimmer="0"] .ml-line.active span{background-image:none;animation:none;color:var(--ml-text);-webkit-background-clip:border-box;background-clip:border-box}

/* Focus: current line bright, others fade and blur with distance */
#ml-root[data-mode="focus"] .ml-line{transform:scale(.94)}
#ml-root[data-mode="focus"] .ml-line.active{transform:scale(1)}
#ml-root[data-mode="focus"] .ml-line[data-d="1"]:not(.active){opacity:.42;filter:blur(.7px)}
#ml-root[data-mode="focus"] .ml-line[data-d="2"]{opacity:.3;filter:blur(1.6px)}
#ml-root[data-mode="focus"] .ml-line[data-d="3"]{opacity:.22;filter:blur(2.6px)}
#ml-root[data-mode="focus"] .ml-line[data-d="4"]{opacity:.15;filter:blur(3.6px)}

/* Fill: current line fills in left to right */
#ml-root[data-mode="fill"] .ml-line.active span{
  background-image:linear-gradient(90deg,var(--ml-text) var(--p,0%),color-mix(in srgb,var(--ml-text) 30%,transparent) calc(var(--p,0%) + 4%));
  background-size:100% 100%;animation:none;color:transparent;-webkit-background-clip:text;background-clip:text}

/* Simple: current line bright, others dim */
#ml-root[data-mode="simple"] .ml-line{opacity:.4}
#ml-root[data-mode="simple"] .ml-line.active{opacity:1}

/* 3 Lines: only previous, current and next line, centered */
#ml-root[data-mode="three"] .ml-line{text-align:center;transform-origin:center;opacity:0;visibility:hidden;transform:scale(.9)}
#ml-root[data-mode="three"] .ml-line[data-d="0"],
#ml-root[data-mode="three"] .ml-line[data-d="1"]{visibility:visible;opacity:.3;filter:blur(.6px)}
#ml-root[data-mode="three"] .ml-line.active{opacity:1;transform:scale(1);filter:none}

/* Lyrics without timing: plain scrollable list */
.ml-lyrics.ml-unsynced{overflow-y:auto;-webkit-mask-image:none;mask-image:none}
.ml-unsynced .ml-list{position:static;transform:none !important;padding:8vh 0}
#ml-root .ml-unsynced .ml-line{opacity:.9;visibility:visible;transform:none;filter:none;cursor:default;text-align:left}
.ml-note{font-size:14px;font-weight:600;opacity:.6;margin-bottom:24px}

/* ----- Wordmark ----- */
.ml-brand{position:absolute;top:22px;left:26px;z-index:3;display:flex;align-items:center;gap:7px;font-weight:800;font-size:15px;letter-spacing:.02em;
  color:#fff;opacity:.85;text-shadow:0 0 14px rgba(255,255,255,.45);pointer-events:none;transition:opacity .4s}
.ml-brand svg{width:16px;height:16px;display:none;fill:#7dff6a;filter:drop-shadow(0 0 6px #39ff14)}
#ml-root.ml-idle .ml-brand{opacity:.35}
@media (max-width:1100px){.ml-brand{display:none !important}}
canvas.ml-smoke{position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:4}

/* ----- Progress joint (4:20 mode) ----- */
.ml-joint{display:none;flex:1;height:20px;position:relative;cursor:pointer;--left:1}
.ml-joint-filter{position:absolute;left:0;top:50%;width:22px;height:9px;transform:translateY(-50%);border-radius:3px 1px 1px 3px;
  background:repeating-linear-gradient(90deg,#d4b07a 0 3px,#b8915a 3px 4px);box-shadow:0 0 0 1px rgba(0,0,0,.15) inset}
.ml-joint-body{position:absolute;left:22px;top:0;bottom:0;width:calc((100% - 22px) * var(--left));overflow:hidden}
.ml-joint-paper{position:absolute;left:0;top:0;bottom:0;width:var(--joint-len,300px);
  background:linear-gradient(180deg,#fffdf6 0%,#f1ecdd 55%,#d9d2bf 100%);
  clip-path:polygon(0 30%,100% 6%,100% 94%,0 70%);filter:drop-shadow(0 0 4px rgba(180,255,150,.35))}
.ml-joint-paper::before{content:"";position:absolute;inset:0;opacity:.35;
  background:repeating-linear-gradient(100deg,transparent 0 22px,rgba(160,150,120,.6) 22px 23px)}
.ml-joint-body::after{content:"";position:absolute;right:0;width:9px;top:calc(30% - 24% * var(--left));bottom:calc(30% - 24% * var(--left));
  background:linear-gradient(90deg,rgba(0,0,0,0),#9a968e 40%,#6a6762 80%,#3b3a38)}
.ml-joint-ember{position:absolute;top:50%;left:calc(22px + (100% - 22px) * var(--left));width:7px;height:calc(20px * (.4 + .48 * var(--left)));
  transform:translate(-50%,-50%);border-radius:45%;
  background:radial-gradient(circle at 45% 50%,#fff6b8 0,#ffb02e 30%,#ff4d00 65%,#7a1c00 100%);
  box-shadow:0 0 8px 3px rgba(255,130,30,.85),0 0 22px 7px rgba(255,80,0,.4);animation:ml-ember 1.1s ease-in-out infinite alternate}
@keyframes ml-ember{from{filter:brightness(.85)}to{filter:brightness(1.3)}}
.ml-joint::after{content:"";position:absolute;top:50%;height:2px;right:0;left:calc(22px + (100% - 22px) * var(--left) + 6px);transform:translateY(-50%);
  background:repeating-linear-gradient(90deg,rgba(170,170,160,.45) 0 3px,transparent 3px 7px);border-radius:1px}
#ml-root.ml-paused .ml-joint-ember{animation:none;filter:brightness(.6)}

/* ----- 4:20 mode: green psychedelic theme ----- */
.ml-toolbar .ml-420-btn{display:flex;align-items:center;gap:5px}
.ml-toolbar .ml-420-btn svg{width:13px;height:13px;fill:currentColor}
.ml-toolbar .ml-420-btn.on{background:#39ff14;color:#062a0c;box-shadow:0 0 16px rgba(57,255,20,.7)}
.ml-trip{display:none}
#ml-root[data-420="1"]{background:#02140a;--ml-glow:#7dff6a !important;--shimmer-color:#c6ff4a !important}
#ml-root[data-420="1"] .ml-bg{display:block !important;animation:ml-hue calc(18s / var(--bg-speed,1)) ease-in-out infinite alternate}
@keyframes ml-hue{from{filter:hue-rotate(-35deg)}to{filter:hue-rotate(40deg)}}
#ml-root[data-420="1"] .ml-blob{background-size:100% 100%;filter:blur(calc(var(--bg-blur,90px) * .7)) saturate(1.6)}
#ml-root[data-420="1"] .ml-blob.a{background-image:conic-gradient(from 0deg,#0b3d1e,#39ff14,#0e5a2b,#a8ff3e,#00c896,#1b4d1b,#7cfc00,#0b3d1e);opacity:.8;
  animation:ml-spin calc(40s / var(--bg-speed,1)) linear infinite}
#ml-root[data-420="1"] .ml-blob.b{background-image:radial-gradient(circle at 30% 40%,#b4ff39,transparent 45%),radial-gradient(circle at 70% 65%,#00ffa3,transparent 45%);
  opacity:.55;animation:ml-spin calc(28s / var(--bg-speed,1)) linear infinite reverse}
#ml-root[data-420="1"] .ml-blob.c{background-image:radial-gradient(circle,#8a2be2 0%,transparent 55%);opacity:.32;
  animation:ml-drift calc(24s / var(--bg-speed,1)) ease-in-out infinite alternate}
#ml-root[data-420="1"] .ml-trip{display:block;position:absolute;inset:-50%;pointer-events:none;mix-blend-mode:overlay;opacity:.2;
  background:repeating-radial-gradient(circle at 50% 50%,rgba(130,255,90,.9) 0 2px,transparent 2px 30px);
  animation:ml-trip calc(60s / var(--bg-speed,1)) linear infinite}
#ml-root[data-420="1"] .ml-trip::after{content:"";position:absolute;inset:0;
  background:repeating-conic-gradient(from 0deg at 50% 50%,rgba(57,255,20,.35) 0 8deg,transparent 8deg 22deg);
  animation:ml-spin calc(90s / var(--bg-speed,1)) linear infinite reverse}
@keyframes ml-trip{0%{transform:rotate(0) scale(1)}50%{transform:rotate(180deg) scale(1.25)}100%{transform:rotate(360deg) scale(1)}}
#ml-root.ml-paused .ml-trip,#ml-root.ml-paused .ml-trip::after,#ml-root.ml-paused[data-420="1"] .ml-bg{animation-play-state:paused}
#ml-root[data-420="1"] .ml-bar{display:none}
#ml-root[data-420="1"] .ml-joint{display:block}
#ml-root[data-420="1"] .ml-brand{color:#b8ff9a;text-shadow:0 0 14px rgba(57,255,20,.8)}
#ml-root[data-420="1"] .ml-brand svg{display:block}
#ml-root[data-420="1"] .ml-controls{box-shadow:0 0 0 1px rgba(57,255,20,.25) inset,0 0 30px rgba(57,255,20,.15)}
#ml-root[data-420="1"] .ml-controls button.ml-play{background:#b8ff9a;box-shadow:0 0 18px rgba(57,255,20,.6)}
/* Keep the joint visible while it burns, even when the mouse is still */
#ml-root.ml-idle[data-420="1"] .ml-controls{opacity:1;pointer-events:auto}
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
  el("div", "ml-trip", root); // psychedelic rings, 4:20 mode only
  const canvas = el("canvas", "ml-particles", root);
  el("div", "ml-shade", root);

  const LEAF =
    '<svg viewBox="0 0 24 24"><g transform="translate(12 15)">' +
    '<ellipse rx="1.6" ry="7" transform="translate(0 -6)"/>' +
    '<ellipse rx="1.4" ry="6" transform="rotate(-35) translate(0 -5.5)"/><ellipse rx="1.4" ry="6" transform="rotate(35) translate(0 -5.5)"/>' +
    '<ellipse rx="1.2" ry="4.6" transform="rotate(-70) translate(0 -4.5)"/><ellipse rx="1.2" ry="4.6" transform="rotate(70) translate(0 -4.5)"/>' +
    '<ellipse rx=".9" ry="3" transform="rotate(-110) translate(0 -3)"/><ellipse rx=".9" ry="3" transform="rotate(110) translate(0 -3)"/>' +
    '<rect x="-.4" y="0" width=".8" height="6"/></g></svg>';
  const brand = el("div", "ml-brand", root);
  brand.innerHTML = LEAF + "<span>Arrow Mode</span>";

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
  const btn420 = el("button", "ml-420-btn", toolbar);
  btn420.innerHTML = LEAF + "<span>4:20</span>";
  btn420.title = "4:20 mode";
  btn420.onclick = () => set("mode420", !settings.mode420);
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
  const syncers = [];   // refresh each control from settings
  const rows = [];      // rows that only show for some background styles
  const set = (key, value) => { settings[key] = value; save(); applySettings(); };
  const section = (title) => { el("div", "ml-sec", panel).textContent = title; };
  const row = (label, when, col) => {
    const r = el("div", "ml-row" + (col ? " ml-col" : ""), panel);
    const top = col ? el("div", "ml-top", r) : r;
    el("span", "", top).textContent = label;
    if (when) rows.push([r, when]);
    return { r, top };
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
  const usesArt = () => ["moving", "still", "aurora"].includes(settings.bgStyle);

  section("Shimmer");
  toggle("Shimmer on current line", "shimmer");
  color("Shimmer color", "shimmerColor", () => settings.shimmer);
  toggle("Follow the lyrics", "shimmerSync", () => settings.shimmer);
  slider("Shimmer speed", "shimmerSpeed", 1, 8, 0.2, (v) => `${v.toFixed(1)}s per sweep`, () => settings.shimmer && !settings.shimmerSync);

  section("Glow");
  slider("Glow strength", "glowStrength", 0, 2, 0.05, pct);
  toggle("Glow color from album", "glowFromAlbum");
  color("Glow color", "glowColor", () => !settings.glowFromAlbum);

  section("Lyrics");
  color("Text color", "textColor");
  slider("Text size", "fontSize", 20, 96, 2, (v) => v + "px");

  section("Background");
  chips("Style", "bgStyle", BG_STYLES);
  color("Background color", "bgColor", () => settings.bgStyle === "solid");
  slider("Blur", "bgBlur", 20, 160, 5, (v) => v + "px", usesArt);
  slider("Motion speed", "bgSpeed", 0.25, 3, 0.05, (v) => v.toFixed(2) + "×", () => settings.bgStyle !== "still" && settings.bgStyle !== "black");
  slider("Darkness", "bgDim", 0, 0.9, 0.05, pct);

  section("Effects");
  slider("Floating lights", "particles", 0, 200, 5, (v) => (v ? String(v) : "Off"));
  toggle("Light orbs", "orbs");
  toggle("4:20 mode", "mode420");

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
  const bar = el("div", "ml-bar", controls);
  const barFill = el("div", "ml-bar-fill", bar);
  const timeEnd = el("div", "ml-time", controls);
  // 4:20 mode: a joint that burns down as the song plays (shown instead of the bar)
  const joint = el("div", "ml-joint");
  controls.insertBefore(joint, timeEnd);
  el("div", "ml-joint-filter", joint);
  const jointBody = el("div", "ml-joint-body", joint);
  el("div", "ml-joint-paper", jointBody);
  const ember = el("div", "ml-joint-ember", joint);
  const sizeJoint = () => joint.style.setProperty("--joint-len", Math.max(0, joint.clientWidth - 22) + "px");
  const seekFrom = (target, skip) => (e) => {
    const r = target.getBoundingClientRect();
    const f = Math.max(0, Math.min(1, (e.clientX - r.left - skip) / (r.width - skip)));
    Spicetify.Player.seek(Math.max(2, Math.round(f * getDuration())));
  };
  bar.onclick = seekFrom(bar, 0);
  joint.onclick = seekFrom(joint, 22);
  // Smoke gets its own layer above the control bar so it isn't hidden behind the frosted glass
  const smokeCanvas = el("canvas", "ml-smoke", root);
  const sctx = smokeCanvas.getContext("2d");
  const fmt = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
  };

  let albumGlow = null;
  function applySettings() {
    const s = settings;
    root.dataset.mode = s.mode;
    root.dataset.info = s.showInfo ? "1" : "0";
    root.dataset.shimmer = s.shimmer ? "1" : "0";
    root.dataset.bg = s.bgStyle;
    root.dataset.orbs = s.orbs ? "1" : "0";
    root.dataset.shimmerSync = s.shimmerSync ? "1" : "0";
    root.dataset["420"] = s.mode420 ? "1" : "0";
    btn420.classList.toggle("on", s.mode420);
    requestAnimationFrame(sizeJoint);
    const v = (k, val) => root.style.setProperty(k, val);
    v("--ml-size", s.fontSize + "px");
    v("--ml-text", s.textColor);
    v("--shimmer-color", s.shimmerColor);
    v("--shimmer-speed", s.shimmerSpeed + "s");
    v("--glow-k", s.glowStrength);
    v("--ml-glow", s.glowFromAlbum && albumGlow ? albumGlow : s.glowColor);
    v("--bg-blur", s.bgBlur + "px");
    v("--bg-dim", s.bgDim);
    v("--bg-speed", s.bgSpeed);
    v("--bg-color", s.bgColor);
    modeButtons.forEach(([id, b]) => b.classList.toggle("on", id === s.mode));
    infoBtn.textContent = s.showInfo ? "Lyrics only" : "Show info";
    infoBtn.title = s.showInfo ? "Hide album art and song info" : "Show album art and song info";
    syncers.forEach((f) => f());
    rows.forEach(([r, when]) => (r.style.display = when() ? "" : "none"));
    setParticleCount(s.particles);
    requestAnimationFrame(() => update(true));
  }

  // ---------- Lyrics ----------
  let lines = [];       // { t, text, el, span }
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
      const span = el("span", "", line);
      span.textContent = l.text || "♪";
      if (synced) line.onclick = () => Spicetify.Player.seek(l.t > 1 ? l.t : 0);
      return { ...l, el: line, span };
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
      const p = Math.max(0, Math.min(1, (pos - l.t) / dur));
      l.span.style.setProperty("--p", (p * 100).toFixed(1) + "%");
    }
  }

  // ---------- Album colors (glow + aurora background) ----------
  // Reads the album art directly and picks three bright, colorful, different tones.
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
        if (settings.glowFromAlbum) root.style.setProperty("--ml-glow", albumGlow);
      } catch {}
    };
    im.src = img;
  }

  // ---------- Floating lights ----------
  const ctx = canvas.getContext("2d");
  const sprite = document.createElement("canvas");
  sprite.width = sprite.height = 64;
  {
    const sg = sprite.getContext("2d");
    const g = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.22, "rgba(255,255,255,.55)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    sg.fillStyle = g;
    sg.fillRect(0, 0, 64, 64);
  }
  const makeSprite = (inner, mid) => {
    const c = document.createElement("canvas");
    c.width = c.height = 64;
    const sg = c.getContext("2d");
    const g = sg.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, inner);
    g.addColorStop(0.3, mid);
    g.addColorStop(1, "rgba(0,0,0,0)");
    sg.fillStyle = g;
    sg.fillRect(0, 0, 64, 64);
    return c;
  };
  const greenSprite = makeSprite("rgba(200,255,170,1)", "rgba(90,255,60,.5)");
  const smokeSprite = makeSprite("rgba(235,240,235,.8)", "rgba(215,225,215,.4)");
  const smoke = [];
  let smokeAcc = 0;
  let W = 0, H = 0;
  const parts = [];
  function resizeCanvas() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    W = root.clientWidth;
    H = root.clientHeight;
    for (const [c, g] of [[canvas, ctx], [smokeCanvas, sctx]]) {
      c.width = Math.max(1, W * dpr);
      c.height = Math.max(1, H * dpr);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  function spawn(p, anywhere) {
    p.x = Math.random() * W;
    p.y = anywhere ? Math.random() * H : H + 20;
    p.r = 1 + Math.random() * 3.5;
    p.vy = -(8 + Math.random() * 22);
    p.vx = (Math.random() - 0.5) * 8;
    p.tw = Math.random() * Math.PI * 2;
    p.a = 0.25 + Math.random() * 0.6;
    return p;
  }
  function setParticleCount(n) {
    while (parts.length > n) parts.pop();
    while (parts.length < n) parts.push(spawn({}, true));
  }
  function drawParticles(dt, t, playing) {
    ctx.clearRect(0, 0, W, H);
    sctx.clearRect(0, 0, W, H);
    const dot = settings.mode420 ? greenSprite : sprite;

    // 4:20 mode: smoke curling up from the joint's ember
    if (settings.mode420 && joint.offsetWidth && getDuration()) {
      const er = ember.getBoundingClientRect();
      const rr = root.getBoundingClientRect();
      smokeAcc += dt * (playing ? 12 : 3);
      while (smokeAcc > 1 && smoke.length < 120) {
        smokeAcc--;
        smoke.push({
          x: er.left - rr.left + er.width / 2, y: er.top - rr.top,
          vx: (Math.random() - 0.5) * 10, vy: -(16 + Math.random() * 18),
          s: 5 + Math.random() * 6, a: 0.3 + Math.random() * 0.2, life: 0, max: 3 + Math.random() * 3, ph: Math.random() * 6.28,
        });
      }
    } else {
      smokeAcc = 0;
    }
    for (let i = smoke.length - 1; i >= 0; i--) {
      const s = smoke[i];
      s.life += dt;
      if (s.life > s.max) { smoke.splice(i, 1); continue; }
      s.x += s.vx * dt + Math.sin(s.life * 2.2 + s.ph) * 14 * dt;
      s.y += s.vy * dt;
      s.s += 16 * dt;
      sctx.globalAlpha = s.a * Math.min(1, s.life * 4) * (1 - s.life / s.max);
      sctx.drawImage(smokeSprite, s.x - s.s / 2, s.y - s.s / 2, s.s, s.s);
    }
    sctx.globalAlpha = 1;

    for (const p of parts) {
      p.y += p.vy * dt;
      p.x += p.vx * dt + Math.sin(t * 0.5 + p.tw) * 0.15;
      if (p.y < -30 || p.x < -30 || p.x > W + 30) spawn(p, false);
      const twinkle = 0.6 + 0.4 * Math.sin(t * 2 + p.tw);
      const s = p.r * 6;
      ctx.globalAlpha = Math.min(1, p.a * twinkle * 0.8);
      ctx.drawImage(dot, p.x - s / 2, p.y - s / 2, s, s);
    }
    ctx.globalAlpha = 1;
  }

  // ---------- Main loop ----------
  let lastFrame = 0, lastSec = -1, lastPlaying = null, jointW = -1;
  function loop(now) {
    const dt = Math.min(0.05, (now - (lastFrame || now)) / 1000);
    lastFrame = now;
    const pos = getProgress();
    const playing = isPlaying();
    if (playing !== lastPlaying) { lastPlaying = playing; syncPlaying(); }
    update(false, pos);
    drawParticles(playing ? dt : dt * 0.25, now / 1000, playing);
    const dur = getDuration() || 0;
    const frac = dur ? Math.min(1, pos / dur) : 0;
    barFill.style.width = frac * 100 + "%";
    joint.style.setProperty("--left", (1 - frac).toFixed(4));
    if (settings.mode420 && joint.clientWidth !== jointW) { jointW = joint.clientWidth; sizeJoint(); }
    const sec = Math.floor(pos / 1000);
    if (sec !== lastSec) { lastSec = sec; timeNow.textContent = fmt(pos); timeEnd.textContent = fmt(dur); }
    raf = requestAnimationFrame(loop);
  }

  // ---------- Open / close ----------
  function open() {
    if (visible) return;
    // Close Spotify's own lyrics if they're open, so only PL Lyrics shows
    const sb = document.querySelector('[data-testid="lyrics-button"]');
    if (sb && (sb.getAttribute("data-active") === "true" || sb.getAttribute("aria-pressed") === "true")) sb.click();
    if (root.parentElement !== document.body) document.body.appendChild(root);
    root.classList.add("ml-show");
    visible = true;
    plBtn.classList.add("ml-on");
    resizeCanvas();
    setParticleCount(settings.particles);
    parts.forEach((p) => spawn(p, true)); // spread lights across the current window size
    sizeJoint();
    loadTrack();
    lastPlaying = null;
    lastFrame = 0;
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
  root.addEventListener("mousemove", wake);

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

  // For troubleshooting from Spotify's developer tools
  window.PLLyrics = { state: () => ({ visible, curUri, lines: lines.length, synced, settings: { ...settings } }) };

  window.addEventListener("resize", () => { if (visible) { resizeCanvas(); sizeJoint(); center(); } });
  new ResizeObserver(() => center()).observe(lyricsEl);
  applySettings();
  syncPlaying();
})();
