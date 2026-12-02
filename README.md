# StemSiege v0.8: desktop app + web version

One 8-bit producer toolbox, two ways to use it:

| | Desktop app (Windows · Mac · Linux) | Web version (any browser) |
|---|---|---|
| Open sample-pack zips without unzipping | ✓ | ✓ |
| Stem splitter, MIDI forge | ✓ | ✓ |
| Where saved files go | `Music/StemSiege/` (Packs, Stems, MIDI) | Your browser's Downloads folder |
| Drag samples/stems/MIDI straight into Ableton etc. | ✓ real file drag | Drag onto a folder or the desktop (into DAWs: varies) |
| "Recent downloads" list of zips | ✓ | — |

**What's in DIG:** drop a sample-pack .zip (or a folder) and every sample gets a waveform, preview, type tag and BPM/key from its filename. SAVE, then drag. Only audio and MIDI are extracted; programs hidden in packs are never pulled out.

---

## Get the desktop app: easiest way (no coding tools needed)

GitHub builds the installers for you, for free:

1. Make a free account at github.com and create a **new repository** (private is fine).
2. Upload everything in this folder to it, including the hidden `.github` folder. Easiest route: "uploading an existing file" on the repo page and drag the folder contents in, or use GitHub Desktop.
3. Open the repo's **Actions** tab. A run called **Build installers** starts automatically and takes about 10 minutes.
4. Open the finished run → **Artifacts** at the bottom → download:
   - `StemSiege-macos-latest` → **.dmg** (Apple Silicon `arm64` and Intel `x64` versions)
   - `StemSiege-windows-latest` → **.exe** installer
   - `StemSiege-ubuntu-latest` → **.AppImage** / **.deb**

### First launch (the apps aren't code-signed yet)
- **Mac:** open the .dmg, drag StemSiege to Applications. The first time, **right-click → Open → Open**. If macOS still refuses, go to System Settings → Privacy & Security → "Open Anyway".
- **Windows:** if SmartScreen appears, click **More info → Run anyway**.
- **Linux:** make the AppImage executable (`chmod +x StemSiege*.AppImage`) and run it.

Removing those warnings for other people means signing: an Apple Developer account (paid, yearly) for Mac, and a code-signing certificate for Windows.

## Or build/run it yourself

Install **Node.js** (LTS, from nodejs.org), then in this folder:

```bash
npm install        # downloads Electron (one-off)
npm start          # runs StemSiege straight away
npm run dist       # builds an installer for the computer you're on → dist/
```

## Get the web version

- **Online:** in your GitHub repo go to **Settings → Pages → Source: GitHub Actions**. The **Publish web version** workflow then puts StemSiege on a link like `https://<you>.github.io/<repo>/`, which works on any computer with a browser. You can share the link, and Chrome/Edge also offer **Install app** in the address bar.
- **On your computer only:** in the `app` folder run `python3 -m http.server 8000` and open http://localhost:8000/app.html. Double-clicking app.html doesn't work, because browsers block some features for files opened directly.

## Using it with Ableton
- Desktop app: SAVE a sample (or bounce a stem/MIDI), then drag its **⠿ DRAG** handle onto a track or clip slot.
- Add **Music/StemSiege** to Live's browser sidebar (**Places**) so everything you've saved is one click away.

## Project layout
- `app/`: the UI (HTML/CSS/JS), shared by desktop and web. `platform.js` switches between desktop features and browser fallbacks.
- `main.js` + `preload.js`: the Electron desktop shell (saving, real drag-and-drop, Finder/Explorer, file pickers, recent downloads).
- `.github/workflows/`: automatic installer builds and web publishing.
- Fonts: Silkscreen, Pixelify Sans, IBM Plex Mono (SIL Open Font License, see `app/fonts`).

## Show Google results inside StemSiege (optional, about 3 minutes)

DIG → SEARCH ONLINE always works: it opens Google with a search tuned for free sample packs. To see the results inside StemSiege instead:

1. Go to https://programmablesearchengine.google.com/ and sign in with your Google account → **Add**.
2. Name: `StemSiege`. Under **What to search**, add up to 50 free-sample sites (Google now limits new engines to a list of sites), for example:
   `bedroomproducersblog.com`, `99sounds.org`, `samplefocus.com`, `looperman.com`, `freesound.org`, `musicradar.com`, `samplescience.info`, `producerspot.com`, `magneticmag.com`, `cymatics.fm`, `ghosthack.de`, `loopmasters.com`, `soundpacks.com`, `wavsupply.net`, `reddit.com/r/Drumkits`
3. Create → copy the **Search engine ID** (the "cx" value).
4. In StemSiege: ⚙ → SEARCH ONLINE → paste the ID → SAVE.

Google's free search box shows a few ads at the top of results. Links open in your normal browser.

## Live preview + auto-publish (for development)

Double-click **Start StemSiege Dev.command** (Mac) or run `python3 tools/dev.py`. It serves a live preview at http://localhost:5173 that reloads on every file change, and commits + pushes each change to GitHub about 6 seconds after you stop editing. The **Publish web version** workflow then updates the live site.

## Licence

© 2026 StemSiege. All rights reserved. The code is public to view, but it is **not open source**: copying, modifying or redistributing it is not permitted. See [LICENSE](LICENSE).
