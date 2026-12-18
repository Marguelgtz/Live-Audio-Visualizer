# Live Audio Visualizer

An interactive Three.js sketch that turns audio into a landscape of animated contours. The default view uses the original red columns, black upper surfaces and white rotating frame.

## Try it

Open **index.html** in a WebGL 2 browser. The scene starts silently. The bundle includes Three.js, OrbitControls and the shaders, so the page also works offline.

- **Play song** generates a new eight-bar instrumental on this device. Shuffle changes the key and generates a new arrangement. Pause and resume keep your position.
- **Open file** plays audio you select locally. Your browser determines which file formats it supports.
- **Use mic** requests microphone access. The microphone feeds the analyser only. If permission is denied or the device is unavailable, a generated song plays instead. Choose **Stop mic** to release it.
- **Mute** silences playback after analysis so the animation still responds.
- **Freeze** holds the current shape while the audio continues. Drag to orbit, pinch or scroll to zoom, and use **Reset** to restore the original camera and shader settings.

For microphone access, use HTTPS or localhost. Some browsers restrict microphone capture when opening a file directly or inside a frame. Run `npm start` with Python 3 installed and open http://localhost:4173/ for a local server.

## Explore the shader

Start with **Original red**, 51 layers and noise scale 10. Choose **Bass** to isolate the kick, then switch to **Highs** for the percussion. Try **Glacier** at 18 layers and scale 4 for a stepped landscape.

The Web Audio analyser takes a 2,048-sample transform. The selected frequency range drives the distance between samples in the original noise field. The two faces of each slice share a cached field. Ember, Glacier and Moonlight use one height field across the stack instead, with the selected band changing the height of the terrain.

## Build and host

The editable source is in `sketches/noiseColumns.js`. The original GLSL files and learning notes live in `sketches/shader/`. After editing, run:

```sh
npm ci
npm run build
```

Commit the rebuilt `scene.js` with the source. For static hosting, serve `index.html`, `scene.js` and `THREE-LICENSE.txt` together. Their relative URLs work under a repository subdirectory on GitHub Pages. On Vercel, use the Other preset with the project root as the output directory. No API keys or network services are needed.

Before publishing, test the preview, switch audio sources, deny microphone permission, shuffle, then refresh and verify that playback stays silent until you interact.
