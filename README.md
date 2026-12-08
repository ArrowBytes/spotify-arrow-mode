# Spotify Arrow Mode

**Fullscreen, Apple Music-style synced lyrics for the Spotify desktop app, with painted themes and a beat-reactive visualizer.**

![JavaScript](https://img.shields.io/badge/JavaScript-F7DF1E?style=flat-square&logo=javascript&logoColor=black)
![Spicetify](https://img.shields.io/badge/Spicetify_extension-1DB954?style=flat-square&logo=spotify&logoColor=white)
![Platforms](https://img.shields.io/badge/macOS_·_Windows_·_Linux-555555?style=flat-square)

---

## Overview

A [Spicetify](https://spicetify.app) extension. Press the **Arrow Mode** button in the player bar and Spotify turns into a glowing, shimmering lyrics screen with painted backgrounds, themed progress bars, an NCS-style beat visualizer and a few hidden easter eggs.

> Unofficial fan project. Not affiliated with or endorsed by Spotify.

![Arrow Mode in the Mary Jane theme](docs/screenshots/maryjane-ladybrown.jpg)

## Screenshots

| | |
|---|---|
| ![Default theme](docs/screenshots/default-ladybrown.jpg) | ![Lo-Fi theme](docs/screenshots/lofi-ladybrown.jpg) |
| **Default**: moving blur of the album art | **Lo-Fi**: with the vinyl progress bar |
| ![Neon City theme](docs/screenshots/neon-ladybrown.jpg) | ![Cosmic theme](docs/screenshots/cosmic-ladybrown.jpg) |
| **Neon City**: with the sports car progress bar | **Cosmic**: with the comet progress bar |
| ![Zen Night theme](docs/screenshots/zen-ladybrown.jpg) | ![Customize panel](docs/screenshots/customize-ladybrown.jpg) |
| **Zen Night**: with the Buddha progress bar | **Customize** panel |
| ![Visualizer](docs/screenshots/visualizer-ladybrown.jpg) | ![Visualizer with Cover only](docs/screenshots/cover-only-ladybrown.jpg) |
| **Visualizer**: the ring reacts to the beat | **Visualizer → Cover only** |

## Features

- **Fullscreen synced lyrics** using Spotify's own lyrics. Click any line to jump to it. `Esc` closes the view.
- **Lyric display options** in the top toolbar, which can be combined:
  - **Focus**: dims every line except the one being sung.
  - **Fill**: the current line fills in as it is sung.
  - **3 Lines**: shows only the previous, current and next line.
- **Six Visual Themes**, each with its own painted background, colours taken from the painting, and a unique progress bar:

  | Theme | Progress bar |
  |---|---|
  | Default | Classic bar on a moving blur of the album art |
  | Mary Jane | A burning joint with drifting smoke |
  | Lo-Fi | A spinning vinyl record |
  | Neon City | A sports car |
  | Cosmic | A comet |
  | Zen Night | A meditating Buddha |

- **Visualizer** (`◉ Visualizer`): an NCS-style arc-reactor ring around the album cover. It reacts to the beat and hits hard on the drop. It is switched on per song, so you only get it on the tracks you choose.
  - **Cover only**: hides the lyrics and puts the album cover in the centre of the screen.
- **Songs without lyrics** show "No lyrics for this song". The message then fades away and the album cover moves to the centre.
- **Customize panel**: shimmer colour and speed (it can follow the lyrics), glow strength and colour (it can be taken from the album), text colour and size, background style, blur, darkness and motion, and floating lights.
- **Easter eggs**: every theme hides a few. Switch them on or off in **Customize → Easter eggs**. Press **Show all the secrets** to see the full list.
- **Runs entirely on your computer.** The paintings are packed into the extension, so nothing is downloaded from outside Spotify.

## Getting started

### Prerequisites

- The Spotify **desktop app** on macOS, Windows or Linux. This does not work in the web player or on phones.
- [Spicetify CLI](https://spicetify.app/docs/getting-started)
- A Spotify account that shows lyrics for the song. Arrow Mode uses the same lyrics Spotify's own lyrics button uses.

### Installation

#### 1. Install Spotify and Spicetify

Install Spotify from [spotify.com/download](https://www.spotify.com/download). The Mac App Store and Microsoft Store versions don't work with Spicetify. Open Spotify once, log in, then close it.

Install Spicetify.

macOS / Linux:

```bash
curl -fsSL https://raw.githubusercontent.com/spicetify/cli/main/install.sh | sh
```

Windows (PowerShell):

```powershell
iwr -useb https://raw.githubusercontent.com/spicetify/cli/main/install.ps1 | iex
```

Close and reopen the terminal, then check it works:

```bash
spicetify --version
```

> **macOS:** if `spicetify apply` fails with "Operation not permitted", go to **System Settings → Privacy & Security → App Management** and allow your terminal app (Terminal, iTerm, etc.).

#### 2. Download Arrow Mode

```bash
git clone https://github.com/ArrowBytes/spotify-arrow-mode.git
cd spotify-arrow-mode
```

#### 3. Put the extension files in Spicetify's Extensions folder

macOS / Linux:

```bash
cp extension/my-lyrics.js extension/arrow-art.js ~/.config/spicetify/Extensions/
```

Windows (PowerShell):

```powershell
copy extension\my-lyrics.js, extension\arrow-art.js "$env:APPDATA\spicetify\Extensions\"
```

If you are not sure where the folder is, `spicetify config-dir` opens it.

> **Tip (macOS / Linux):** to keep the files in this folder and have Spicetify use them from here, link them instead of copying:
>
> ```bash
> ln -s "$PWD/extension/my-lyrics.js" ~/.config/spicetify/Extensions/my-lyrics.js
> ln -s "$PWD/extension/arrow-art.js" ~/.config/spicetify/Extensions/arrow-art.js
> ```
>
> If you do this, don't move or rename this folder afterwards.

#### 4. Turn it on

```bash
spicetify config extensions my-lyrics.js
spicetify config extensions arrow-art.js
spicetify backup apply
```

The first time, use `spicetify backup apply`. Use `spicetify apply` after that.

Spotify restarts. Play a song and press the **Arrow Mode** button next to the lyrics button in the player bar.

## Keeping it running

Spicetify modifies the Spotify app itself. **When Spotify updates, it replaces those changes and Arrow Mode disappears.** Your files and settings are not lost; the mod just needs to be applied again.

### After a Spotify update

```bash
spicetify backup apply
```

If that gives an error, run `spicetify restore backup apply`.

### Stop Spotify from updating itself (optional)

Quit Spotify first, then run:

```bash
spicetify spotify-updates block
```

To allow updates again, run `spicetify spotify-updates unblock`. Unblock now and then, update, and re-apply, so you don't stay on a very old Spotify.

### Keep Spicetify up to date

When Spotify changes a lot, Spicetify usually releases a fix within days:

```bash
spicetify update
spicetify backup apply
```

### Protect your copy from accidental changes (macOS, optional)

```bash
chflags uchg extension/my-lyrics.js extension/arrow-art.js
```

To unlock the files, run the same command with `nouchg`.

### Your settings

Theme, sliders and which songs have the Visualizer are saved inside Spotify. They survive re-applying and Spotify updates. **Customize → Reset to defaults** clears them.

## Using your own backgrounds (macOS)

The paintings are packed into `extension/arrow-art.js` from the `art/` folder:

```
art/
  maryjane/  lofi/  neon/  cosmic/  zen/
```

1. Put an image in a theme's folder. If the folder has a file named `background.png` or `background.jpg`, that file is used. Otherwise the first image in the folder is used.
2. Rebuild and apply:

   ```bash
   ./build-arrow-art.sh
   spicetify apply
   ```

Wide images of about 2560×1440 work best. The lyrics sit on the right half of the screen, so a quieter right side looks better. The prompts used to make the current paintings are in [`art-prompts.md`](art-prompts.md).

The build script uses macOS tools (`sips`, `zsh`). On Windows or Linux, any tool that converts an image to a base64 JPEG and writes the same `window.ArrowArt[...]` lines will work.

## Troubleshooting

| Problem | Fix |
|---|---|
| No Arrow Mode button | Run `spicetify apply` again, then restart Spotify. Check that `spicetify config extensions` lists both files. |
| Button is there, but there's no background art | `arrow-art.js` is missing from the Extensions folder or wasn't added with `spicetify config extensions arrow-art.js`. |
| It disappeared after an update | `spicetify backup apply` |
| "No lyrics for this song" | Spotify has no synced lyrics for that track. Check Spotify's own lyrics button. |
| The Visualizer doesn't move much | It uses Spotify's beat analysis, which is missing for some tracks. Electronic music with a clear drop works best. |
| Something looks broken | **Customize → Reset to defaults** |

## Uninstall

```bash
spicetify config extensions my-lyrics.js-
spicetify config extensions arrow-art.js-
spicetify apply
```

To remove Spicetify completely and return Spotify to normal, run `spicetify restore`.

## Is it safe?

- Arrow Mode only changes what the Spotify app on your own computer shows. It does not touch your account, playlists or passwords.
- It sends nothing anywhere. It only uses data the Spotify app already loads: lyrics, the album cover and beat analysis.
- Spicetify is a widely used open-source project, but modding the client is against Spotify's terms of service. Bans for it are very rare. Use it at your own risk.

## Project structure

```
extension/my-lyrics.js     the extension (all UI, themes, visualizer, easter eggs)
extension/arrow-art.js     generated: the theme paintings packed as base64
art/                       source paintings, one folder per theme
build-arrow-art.sh         packs art/ into extension/arrow-art.js
art-prompts.md             AI prompts used for the paintings
docs/screenshots/          README screenshots
```

---

<sub>Built by <a href="https://github.com/ArrowBytes">Pramath Ram</a> · <a href="https://linkedin.com/in/pramathram">LinkedIn</a> · <a href="mailto:rampramath@gmail.com">Email</a></sub>
