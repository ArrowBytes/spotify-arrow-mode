# Arrow Mode: AI art prompts

Written for Midjourney. They also work in DALL·E, Ideogram, Leonardo or Stable Diffusion: drop the `--` parameters and say "wide 16:9" instead.

## How to use these

For each theme you make **one background** and **2–3 cut-out elements**:

1. **Background plate:** the full painted scene. It stays mostly still; I add slow parallax drift and lighting effects on top.
2. **Cut-out elements:** individual objects (leaves, curtains, lanterns…) that I animate separately. Generate them on a **plain flat background**, then remove that background with remove.bg, Photoshop or Canva so you get a **transparent PNG**.

**Settings for every image**
- Aspect ratio **16:9** for backgrounds (`--ar 16:9`). Upscale to the largest size available, ideally 3840×2160.
- Elements: whatever ratio suits the object (given per prompt). Upscale them too.
- Generate 4 options, pick the best, and make all of a theme's pieces in the same session so the style matches. In Midjourney, add `--sref <URL of your chosen background>` to the element prompts to lock the style.

**Composition rule (important):** lyrics sit in the centre. Every background prompt already asks for a **calm, darker, low-detail centre** with the detail around the edges and lower third. Reject images with a busy centre.

**Shared style line:** already included in each prompt so every theme feels like one collection:
> hand-painted anime background art, cozy lo-fi aesthetic, soft painterly brushwork, rich atmospheric lighting, deep layered depth, cinematic, highly detailed, no text

Add `--no text, watermark, logo, signature, letters` to every prompt.

**Deliverables:** a folder per theme, named like this:
```
sadhu/background.png
sadhu/fg-leaves.png
sadhu/bells.png
...
```

---

## 1. 420 / Sadhū

**Background**
```
Hand-painted anime background art of a mystical Himalayan forest temple at dusk, an ancient carved stone shikhara temple glowing with warm oil lamps on the right, snow-capped Himalayan peaks fading into misty distance, a lone sadhu with long matted hair meditating as a small silhouette on a rock near a smouldering dhuni fire, thin incense smoke drifting, warm saffron sunlight filtering through a lush banyan canopy on the upper left, hanging brass temple bells, marigold garlands, a tanpura leaning against a stone ledge in the lower left foreground, deep forest green, earthy brown, muted saffron and antique brass palette, faint glowing sacred geometry in the sky, subtle psychedelic undertone, calm darker empty centre of the frame, soft painterly brushwork, rich atmospheric lighting, deep layered depth, cinematic, highly detailed --ar 16:9 --no text, watermark, logo, signature, neon, cannabis leaves
```

**Element: foreground leaves** (`fg-leaves.png`, `--ar 2:3`)
```
Hand-painted anime style cluster of large lush tropical leaves and banana leaves hanging down from the top, dark forest green with warm rim light, isolated on a plain flat white background, painterly, highly detailed --ar 2:3 --no text, background scenery
```

**Element: brass bells** (`bells.png`, `--ar 1:2`)
```
Three antique brass Indian temple bells hanging on red threads from a branch, warm reflections, isolated on a plain flat white background, hand-painted anime style, highly detailed --ar 1:2 --no text, background scenery
```

**Element: tanpura** (`tanpura.png`, `--ar 1:3`)
```
A traditional Indian tanpura instrument standing upright, carved wooden neck, round gourd body with ivory inlay, delicate strings, warm lamplight reflections, isolated on a plain flat white background, hand-painted anime style, highly detailed --ar 1:3 --no text, background scenery
```

*What I'll animate:* leaves swaying at different speeds, bells swinging, incense smoke, drifting leaves, flickering lamps, shifting sunbeams, a slow-turning yantra glow, and the rudraksha-mala progress bar.

---

## 2. Lo-Fi

**Background**
```
Hand-painted anime background art of a cozy bedroom desk at night by a large rain-streaked window, blurred city lights and glowing windows outside, rain on the glass, warm desk lamp casting an amber pool of light, a record player with a vinyl record, headphones, a steaming mug, stacked books, a small potted plant, sheet music pinned to the wall, soft curtains, string fairy lights, muted lavender, warm amber, dusty pink and desaturated blue palette, calm darker empty centre of the frame on the window and wall area, nostalgic and intimate, soft painterly brushwork, subtle film grain, rich atmospheric lighting, deep layered depth, cinematic, highly detailed --ar 16:9 --no text, watermark, logo, signature, people
```

**Element: curtain** (`curtain.png`, `--ar 1:3`)
```
A single soft hanging fabric curtain with gentle folds, dusty mauve colour, warm light on the edges, isolated on a plain flat white background, hand-painted anime style, highly detailed --ar 1:3 --no text, background scenery
```

**Element: vinyl record, top-down** (`vinyl.png`, `--ar 1:1`)
```
A vinyl record seen exactly from directly above, perfectly circular, fine grooves, dusty pink centre label with no text, soft reflection, isolated on a plain flat white background, hand-painted anime style, highly detailed --ar 1:1 --no text, letters, background scenery
```

**Optional element: sleeping cat** (`cat.png`, `--ar 3:2`)
```
A small cat curled up asleep, cozy, soft fur, warm lamplight, isolated on a plain flat white background, hand-painted anime style --ar 3:2 --no text, background scenery
```

*What I'll animate:* a rain-on-glass effect over the window, the spinning record, curtains moving in a breeze, mug steam, the lamp glow breathing, the cat's breathing, and the cassette progress bar.

---

## 3. Cyberpunk

**Background**
```
Hand-painted anime background art of a futuristic megacity street at night after rain, towering layered skyscrapers fading into blue haze, controlled cyan and magenta neon signs with no readable text, wet asphalt with long glossy neon reflections and puddles, a distant holographic display, flying vehicles with light trails far away, cables and walkways between buildings, deep navy, electric cyan, muted purple and controlled magenta palette, cinematic and expensive mood, calm darker empty centre of the frame, soft painterly brushwork, volumetric fog, rich atmospheric lighting, deep layered depth, highly detailed --ar 16:9 --no text, letters, kanji, watermark, logo, signature, people
```

**Element: hologram** (`hologram.png`, `--ar 1:1`)
```
A translucent cyan holographic wireframe globe with glowing data rings, floating, isolated on a plain flat black background, hand-painted anime style --ar 1:1 --no text, letters, background scenery
```

**Element: foreground cables and sign** (`fg-cables.png`, `--ar 2:3`)
```
Hanging power cables and a vertical neon sign frame with no text, glowing magenta tube light, isolated on a plain flat black background, hand-painted anime style, highly detailed --ar 2:3 --no text, letters, background scenery
```

*What I'll animate:* rain streaks, puddle ripples, signs humming, flying cars crossing, the hologram turning, and the waveform progress bar.

*Note:* for elements on a black background, use "remove background", or tell me and I'll use screen blending, which suits glowing objects.

---

## 4. Gothic

**Background**
```
Hand-painted anime background art of the interior of a vast gothic cathedral at night, a huge glowing rose window and tall lancet stained-glass windows in deep burgundy, sapphire and gold, coloured light beams falling across dark stone, clustered stone pillars and ribbed vaults, rows of candles and an ornate brass candelabra glowing warmly, floating dust in the light, deep shadows, matte black, deep burgundy, antique gold and muted crimson palette, romantic and elegant, not horror, calm darker empty centre of the frame, soft painterly brushwork, rich atmospheric lighting, deep layered depth, cinematic, highly detailed --ar 16:9 --no text, watermark, logo, signature, people, skulls, blood
```

**Element: candelabra** (`candelabra.png`, `--ar 1:2`)
```
An ornate antique brass candelabra holding three lit ivory candles with dripping wax, warm glow, isolated on a plain flat black background, hand-painted anime style, highly detailed --ar 1:2 --no text, background scenery
```

**Element: ornate frame corner** (`corner.png`, `--ar 1:1`)
```
An ornate antique gold gothic filigree corner ornament, fine scrolls and fleur-de-lis, isolated on a plain flat black background, hand-painted, highly detailed --ar 1:1 --no text, background scenery
```

*What I'll animate:* candle flames flickering, light beams slowly shifting, dust drifting through the light, and the candle-flame progress bar.

---

## 5. Synthwave

**Background**
```
Hand-painted anime background art of a 1980s retro-futuristic sunset landscape, a huge glowing striped sun on the horizon, a neon pink perspective grid floor stretching to the horizon with soft reflections, distant purple mountains with glowing wireframe ridges, silhouettes of palm trees, a small geometric neon city and a neon pyramid on the horizon, glowing horizontal clouds, deep purple, neon pink, muted orange and dark blue palette, dreamy and cinematic, calm darker empty centre of the frame in the sky, soft painterly brushwork, rich atmospheric lighting, deep layered depth, highly detailed --ar 16:9 --no text, watermark, logo, signature, people, cars
```

**Element: palm trees** (`palms.png`, `--ar 2:3`)
```
Two tall palm tree silhouettes with a thin neon pink rim light, isolated on a plain flat black background, hand-painted anime style --ar 2:3 --no text, background scenery
```

**Optional element: retro synthesizer** (`synth.png`, `--ar 3:1`)
```
A vintage 1980s analogue synthesizer keyboard seen at an angle, glowing knobs and LEDs, chrome and black, isolated on a plain flat black background, hand-painted anime style, highly detailed --ar 3:1 --no text, letters, logo, background scenery
```

*What I'll animate:* the grid scrolling, the sun shimmering, palm fronds swaying, clouds drifting, a glowing oscilloscope line, and the neon-strip progress bar.

---

## 6. Cosmic

**Background**
```
Hand-painted anime background art of deep outer space, layered violet and indigo nebulae with soft teal wisps, countless distant stars, a large ringed planet partially visible in the lower right with a glowing atmospheric rim, a small moon, faint orbital paths, deep navy, indigo, violet and muted silver palette, vast, calm and cinematic, calm darker empty centre of the frame, soft painterly brushwork, rich atmospheric lighting, deep layered depth, highly detailed --ar 16:9 --no text, watermark, logo, signature, spaceships, people
```

**Element: nebula wisp** (`nebula.png`, `--ar 16:9`)
```
A soft glowing violet and teal nebula cloud wisp, isolated on a plain flat black background, painterly, highly detailed --ar 16:9 --no text, stars, background scenery
```

**Element: small moon** (`moon.png`, `--ar 1:1`)
```
A small pale silver moon with soft craters and a thin glowing rim, isolated on a plain flat black background, hand-painted anime style --ar 1:1 --no text, background scenery
```

*What I'll animate:* nebulae drifting at different speeds, stars twinkling occasionally, the moon orbiting slowly, a rare shooting star, and the planet progress bar.

---

## 7. Zen

**Background**
```
Hand-painted anime background art of a tranquil Japanese garden in soft morning light, a blooming cherry blossom tree on the left, tall bamboo grove on the right, a still koi pond with stepping stones and gentle reflections in the foreground, a stone tōrō lantern, distant misty mountains painted like ink wash, falling petals, warm beige, off-white, muted sage, soft pink and natural brown palette, washi paper texture, spacious and peaceful, calm light empty centre of the frame, soft painterly brushwork, gentle natural lighting, deep layered depth, highly detailed --ar 16:9 --no text, watermark, logo, signature, people, buildings
```

**Element: cherry blossom branch** (`blossom-branch.png`, `--ar 3:2`)
```
A single cherry blossom branch reaching in from the left with clusters of soft pink flowers and buds, isolated on a plain flat white background, hand-painted anime style, highly detailed --ar 3:2 --no text, background scenery
```

**Element: bamboo** (`bamboo.png`, `--ar 1:3`)
```
Three tall bamboo stalks with slender leaves, sage green, isolated on a plain flat white background, hand-painted anime style, highly detailed --ar 1:3 --no text, background scenery
```

*What I'll animate:* the branch and bamboo swaying, pond ripples, drifting petals, light shifting through mist, and the sakura progress bar.

---

## 8. Midnight Noir

**Background**
```
Elegant dark luxury interior, a deep black marble wall with fine champagne-gold veins, a polished black marble floor with soft reflections, thin art-deco champagne-gold inlay lines and a geometric fan motif, a single soft warm spotlight, minimal and restrained, matte black, charcoal, champagne gold and muted silver palette, premium and sophisticated, calm dark empty centre of the frame, painterly realism, subtle ambient lighting, deep layered depth, cinematic, highly detailed --ar 16:9 --no text, watermark, logo, signature, people, furniture clutter
```

**Element: art-deco corner** (`deco-corner.png`, `--ar 1:1`)
```
A minimalist art-deco corner ornament in fine champagne gold lines, geometric fan and sunburst, isolated on a plain flat black background, highly detailed --ar 1:1 --no text, background scenery
```

*What I'll animate:* the spotlight drifting slowly, an occasional glint across the gold lines, faint gold dust, and the metallic progress bar.

---

## Default

No artwork needed. Default keeps the blurred-album-art background.

## If a result isn't right

- **Busy centre:** add `empty negative space in the centre, detail only at the edges`.
- **Style drifts between images:** use `--sref` with your chosen background, or the same seed (`--seed 1234`).
- **Too bright for white lyrics:** add `low-key lighting, darker overall`. Zen is the exception; it's meant to be light.
- **Text appears in signs:** add `blank signs` and keep the `--no text, letters` part.
