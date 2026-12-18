import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

import vertexShader from "./shader/vertex.glsl";
import fragmentShader from "./shader/fragmnent.glsl";
import portalFragment from "./shader/portalFragmnent.glsl";

const boot = async () => {
  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setClearColor("#050505", 1);
  const stage = document.querySelector("#stage");
  stage.append(renderer.domElement, document.querySelector("#hud"));

  const scene = new THREE.Scene();

  const camera = new THREE.PerspectiveCamera(
    45,
    window.innerWidth / window.innerHeight,
    0.01,
    100,
  );
  camera.position.set(1.65, 1.65, 1.65);
  camera.lookAt(0, 0, 0);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;

  let analyser = null,
    ctx,
    stream,
    gain,
    url,
    media,
    seq = 0,
    sample,
    src,
    offset = 0,
    startedAt = 0,
    muted = false;
  const $ = (id) => document.getElementById(id),
    player = $("player"),
    mic = $("mic"),
    status = $("status"),
    play = $("play"),
    mute = $("mute");
  let songName = "",
    lastRoot;
  // Eight bars of percussion, a moving bass line, chords and a pentatonic lead.
  // Choose a new key, tempo and motif on shuffle. Wrap the note releases into
  // the start of the buffer so the loop remains seamless.
  function makeSample() {
    const pick = (list) => list[Math.floor(Math.random() * list.length)];
    const root = pick([36, 38, 40, 41, 43, 45].filter((n) => n !== lastRoot));
    lastRoot = root;
    const bpm = pick([92, 96, 100, 108, 112, 116]);
    const rate = 32000,
      step = Math.round((15 * rate) / bpm);
    const buffer = ctx.createBuffer(1, 128 * step, rate);
    const data = buffer.getChannelData(0);
    const tau = 2 * Math.PI,
      hz = (n) => 440 * 2 ** ((n - 69) / 12);
    const degree = [0, 3, 5, 7, 10, 12, 15];
    const motif = Array.from({ length: 8 }, () => pick(degree));
    const chords = pick([
      [0, -4, 3, -2],
      [0, 3, -4, -2],
      [0, -2, -4, -2],
    ]);
    const swing = pick([0, 0.08, 0.13]);
    songName =
      ["C", "", "D", "", "E", "F", "", "G", "", "A"][root - 36] +
      " minor · " +
      bpm +
      " BPM";
    function add(tick, seconds, volume, wave) {
      const offset = Math.round(step * (tick + (tick % 2 ? swing : 0)));
      const count = Math.round(seconds * rate);
      for (let i = 0; i < count; i++) {
        const t = i / rate,
          env = Math.min(1, i / 90, (count - i) / 175);
        data[(offset + i) % data.length] += volume * env * wave(t);
      }
    }
    for (let bar = 0; bar < 8; bar++) {
      const key = root + chords[bar % 4],
        beat = bar * 16;
      const third = key === root ? 3 : 4;
      for (const interval of [12, 12 + third, 19]) {
        const pitch = hz(key + interval);
        add(
          beat,
          (step * 18) / rate,
          0.043,
          (t) =>
            Math.sin(tau * pitch * t) * Math.min(1, t * 5) * Math.exp(-t * 0.8),
        );
      }
      for (const k of [0, 6, 8, 11, 14]) {
        const pitch = hz(key + (k === 11 ? 7 : 0));
        add(
          beat + k,
          0.41,
          0.16,
          (t) =>
            Math.exp(-7 * t) *
            (Math.sin(tau * pitch * t) + 0.24 * Math.sin(tau * pitch * 2 * t)),
        );
      }
      for (let k = 0; k < 16; k++) {
        if (k % 4 === 0 && !(bar === 7 && k === 12))
          add(
            beat + k,
            0.32,
            0.29,
            (t) =>
              Math.exp(-14 * t) *
              Math.sin(tau * (49 * t + 2.2 * (1 - Math.exp(-47 * t)))),
          );
        if (k % 8 === 4)
          add(
            beat + k,
            0.18,
            0.11,
            (t) =>
              Math.exp(-20 * t) *
              (Math.random() * 2 - 1 + 0.5 * Math.sin(tau * 175 * t)),
          );
        if (k % 2 === 0 || Math.random() < 0.15)
          add(
            beat + k,
            0.085,
            k % 4 === 2 ? 0.065 : 0.025,
            (t) => (Math.random() * 2 - 1) * Math.exp(-55 * t),
          );
        if (k % 2 === 0 || bar === 3 || Math.random() < 0.19) continue;
        const pitch = hz(
          root + 24 + motif[(Math.floor(k / 2) + (bar % 2) * 2) % 8],
        );
        const style = bar === 7 ? 2 : 1;
        const bell = (t) =>
          Math.exp(-6 * t) *
          Math.sin(
            tau * pitch * style * t + 0.45 * Math.sin(tau * 2 * pitch * t),
          );
        add(beat + k, 0.88, 0.105, bell);
        add(beat + k + 3, 0.81, 0.035, bell);
      }
    }
    return buffer;
  }
  function start() {
    if (!ctx) {
      ctx = new AudioContext();
      gain = ctx.createGain();
      gain.connect(ctx.destination);
      media = ctx.createMediaElementSource(player);
      gain.gain.value = muted ? 0 : 1;
    }
    ctx.resume();
    seq++;
    player.pause();
    player.hidden = true;
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
    mic.textContent = "Use mic";
    analyser = null;
    media.disconnect();
    src?.stop();
    src = null;
    play.textContent = "Play song";
    mute.disabled = false;
    if (url) {
      URL.revokeObjectURL(url);
      url = null;
      player.removeAttribute("src");
      player.load();
    }
  }
  function connect(node, output = true) {
    const a = ctx.createAnalyser();
    a.fftSize = 2048;
    a.smoothingTimeConstant = 0.53;
    node.connect(a);
    const data = new Uint8Array(a.frequencyBinCount);
    if (output) a.connect(gain);
    analyser = {
      getFrequencyData: () => {
        a.getByteFrequencyData(data);
        return data;
      },
    };
  }
  mute.onclick = () => {
    muted = !muted;
    mute.setAttribute("aria-pressed", String(muted));
    mute.title = muted ? "Unmute playback" : "Mute playback";
    if (gain) gain.gain.setTargetAtTime(muted ? 0 : 1, ctx.currentTime, 0.006);
  };
  play.onclick = () => {
    if (src) {
      offset = (ctx.currentTime - startedAt) % sample.duration;
      start();
      status.textContent = "Song paused";
      play.textContent = "Resume";
      return;
    }
    start();
    sample ??= makeSample();
    src = ctx.createBufferSource();
    src.buffer = sample;
    src.loop = true;
    connect(src);
    startedAt = ctx.currentTime - offset;
    src.start(0, offset);
    play.textContent = "Pause";
    status.textContent = songName;
  };
  function shuffle(message = "") {
    start();
    sample = null;
    offset = 0;
    play.click();
    if (message) status.textContent = message + " · " + songName;
  }
  $("shuffle").onclick = () => shuffle();
  mic.onclick = async () => {
    const off = mic.textContent !== "Use mic";
    start();
    const id = seq;
    status.textContent = "Silent preview";
    if (off) return;
    try {
      status.textContent = "Waiting for microphone…";
      mic.textContent = "Cancel";
      const s = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (id !== seq) {
        s.getTracks().forEach((t) => t.stop());
        return;
      }
      stream = s;
      connect(ctx.createMediaStreamSource(s), false);
      mic.textContent = "Stop mic";
      mute.disabled = true;
      status.textContent = "Mic active · No playback";
      s.getAudioTracks()[0].onended = () => {
        if (id === seq) mic.click();
      };
    } catch {
      if (id === seq) {
        stream?.getTracks().forEach((t) => t.stop());
        shuffle("Mic unavailable");
      }
    }
  };
  $("open").onclick = () => $("file").click();
  $("file").onchange = async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    start();
    const id = seq;
    player.src = url = URL.createObjectURL(file);
    connect(media);
    player.hidden = false;
    status.textContent = "Local file";
    e.target.value = "";
    try {
      await player.play();
    } catch {
      if (id === seq) {
        start();
        status.textContent = "Try another audio format";
      }
    }
  };
  addEventListener("pagehide", () => {
    seq++;
    stream?.getTracks().forEach((t) => t.stop());
    player.pause();
    if (url) URL.revokeObjectURL(url);
    ctx?.close();
  });

  // One field shared between slices makes their contour lines continuous.
  // The old version samples a different height of the same noise per sheet.
  const field = new THREE.WebGLRenderTarget(256, 256, { depthBuffer: false });
  const fieldScene = new THREE.Scene();
  const fieldCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  const shared = {
    clock: { value: 0 },
    scale: { value: 5 },
    drive: { value: 0 },
  };
  const noise = fragmentShader.slice(
    fragmentShader.indexOf("vec4 permute"),
    fragmentShader.indexOf("//step with"),
  );
  fieldScene.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: shared,
        vertexShader:
          "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader: `
      varying vec2 vUv;
      uniform float clock, scale, drive;
      ${noise}
      void main(){
        vec2 uv=vUv-.5;
        vec2 p=uv*scale;
        float t=clock*.32;
        float hill=cnoise(vec4(p,t,0.));
        float ridges=cnoise(vec4(p*1.93+hill*.32,t*.74,0.));
        float edge=1.-smoothstep(.34,.5,max(abs(uv.x),abs(uv.y)));
        float peak=.40+.48*hill+.16*ridges+drive*(.12+.3*hill);
        float height=peak*edge*(1.-.75*length(uv));
        gl_FragColor=vec4(vec3(height),1.);
      }`,
      }),
    ),
  );
  const palette = {
    ember: ["#4c1649", "#ff325b", "#ffe1a2", "#ff8568"],
    tide: ["#172385", "#13bfc6", "#e2fff5", "#71f3db"],
    lunar: ["#30274b", "#a1a3db", "#fffbe7", "#cbc8ff"],
    original: ["#000000", "#fa003e", "#ffffff", "#ff4372"],
  };
  const uniforms = {
    field: { value: field.texture },
    levels: { value: 51 },
    base: { value: new THREE.Color() },
    middle: { value: new THREE.Color() },
    peak: { value: new THREE.Color() },
  };
  const sheets = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1.6, 1.6),
    new THREE.ShaderMaterial({
      uniforms,
      side: THREE.DoubleSide,
      vertexShader: `
        varying vec2 vUv;
        varying float slice;
        uniform float levels;
        void main(){
          slice=float(gl_InstanceID)/max(1.,levels-1.);
          vUv=uv;
          vec3 world=vec3(position.x, slice*.91-.19, position.y);
          gl_Position=projectionMatrix*modelViewMatrix*vec4(world,1.);
        }`,
      fragmentShader: `
        varying vec2 vUv;
        varying float slice;
        uniform sampler2D field;
        uniform vec3 base,middle,peak;
        void main(){
          float h=texture2D(field,vUv).r;
          float d=h-slice;
          float aa=max(.005,fwidth(d));
          if(d<=.002) discard;
          float rim=1.-smoothstep(.002,.01+aa*1.3,d);
          vec3 color=mix(base,middle,smoothstep(.0,.44,slice));
          color=mix(color,peak,smoothstep(.36,.77,slice));
          vec3 fill=color*(.14+.23*slice);
          gl_FragColor=vec4(mix(fill,color*1.6,rim),1.);
          #include <colorspace_fragment>
        }`,
    }),
    51,
  );
  sheets.frustumCulled = false;
  scene.add(sheets);
  const original = new THREE.Group();
  const plane = new THREE.PlaneGeometry(1, 1).rotateX(Math.PI / 2);
  // Cache the old shader's noise in a grid of 51 tiles. Both faces of a
  // slice reuse one sample field instead of evaluating Perlin twice per pixel.
  const tileSize = 128,
    grid = 8;
  const atlas = new THREE.WebGLRenderTarget(tileSize * grid, tileSize * grid, {
    depthBuffer: false,
  });
  const atlasScene = new THREE.Scene();
  const legacyUniforms = {
    levels: uniforms.levels,
    scale: shared.scale,
    playhead: { value: 0 },
    audioData: { value: 1.5 },
  };
  atlasScene.add(
    new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: legacyUniforms,
        vertexShader:
          "varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}",
        fragmentShader: `
      varying vec2 vUv;
      uniform float levels,scale,playhead,audioData;
      ${noise}
      void main(){
        vec2 p=vUv*${grid}.;
        float slice=floor(p.x)+floor(p.y)*${grid}.;
        if(slice>=levels) discard;
        float level=slice/max(1.,levels-1.);
        float n=cnoise(vec4(fract(p)*scale,-playhead*20.+level*audioData,0.));
        gl_FragColor=vec4(vec3(n*.5+.5),1.);
      }`,
      }),
    ),
  );
  const oldCode = fragmentShader
    .replace(
      "uniform float audioData;",
      "uniform float audioData; uniform sampler2D atlas; uniform vec2 tile;",
    )
    .replace(
      /float noise = cnoise\([^;]+;/,
      `float noise = texture2D(atlas,(tile+clamp(vUv,vec2(.5/${tileSize}.),vec2(1.-.5/${tileSize}.)))/${grid}.).r*2.-1.;`,
    );
  const originals = [];
  for (let i = 0; i < 51; i++) {
    for (let side = 0; side < 2; side++) {
      const material = new THREE.ShaderMaterial({
        vertexShader,
        fragmentShader: oldCode,
        side: THREE.DoubleSide,
        uniforms: {
          level: { value: i / 50 },
          playhead: { value: 0 },
          black: { value: 1 - side },
          audioData: { value: 1.5 },
          scale: shared.scale,
          atlas: { value: atlas.texture },
          tile: { value: new THREE.Vector2(i % grid, Math.floor(i / grid)) },
        },
      });
      const mesh = new THREE.Mesh(plane, material);
      originals.push(mesh);
      original.add(mesh);
    }
  }
  const portal = new THREE.Mesh(
    new THREE.PlaneGeometry(1.5, 1.5),
    new THREE.ShaderMaterial({
      vertexShader,
      fragmentShader: portalFragment,
      side: THREE.DoubleSide,
      transparent: true,
    }),
  );
  scene.add(original, portal);
  const style = $("style"),
    scale = $("scale"),
    layers = $("layers"),
    band = $("band"),
    freeze = $("freeze");
  let dirty = true,
    old = false,
    clock = 0,
    paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const bars = Array.from({ length: 28 }, () =>
    $("bars").appendChild(document.createElement("i")),
  );
  const bounds = {
    low: [20, 250],
    mid: [250, 4000],
    high: [4000, 16000],
    all: [20, 16000],
  };
  function spectrum() {
    const data = analyser?.getFrequencyData();
    const [low, high] = bounds[band.value];
    const binHz = (ctx?.sampleRate || 48000) / 2048;
    const from = Math.ceil(low / binHz),
      to = Math.ceil(high / binHz);
    let power = 0;
    if (data)
      for (let i = from; i < to && i < data.length; i++)
        power += data[i] * data[i];
    for (let i = 0; i < bars.length; i++) {
      const index = Math.max(
        1,
        Math.round((20 * 800 ** (i / bars.length)) / binHz),
      );
      const end = Math.max(
        index + 1,
        Math.round((20 * 800 ** ((i + 1) / bars.length)) / binHz),
      );
      let peak = 0;
      if (data)
        for (let k = index; k < end && k < data.length; k++)
          peak = Math.max(peak, data[k]);
      bars[i].style.transform = "scaleY(" + Math.max(0.07, peak / 255) + ")";
      bars[i].style.opacity = index < from || index >= to ? 0.2 : 1;
    }
    return Math.min(1, Math.sqrt(power / (to - from)) / 115);
  }
  function setSlices() {
    dirty = true;
    sheets.count = uniforms.levels.value = +layers.value;
    shared.scale.value = +scale.value;
    $("scaleValue").value = scale.value;
    $("layerValue").value = layers.value;
    originals.forEach((m, i) => {
      const n = Math.floor(i / 2),
        level = n / Math.max(1, sheets.count - 1);
      m.visible = n < sheets.count;
      m.position.y = level - 0.5 - (i % 2) * 0.005;
      m.material.uniforms.level.value = level;
    });
  }
  function setPalette() {
    const wasOld = old;
    old = style.value === "original";
    const colors = palette[style.value];
    ["base", "middle", "peak"].forEach((name, i) =>
      uniforms[name].value.set(colors[i]),
    );
    document.documentElement.style.setProperty("--accent", colors[3]);
    sheets.visible = !old;
    original.visible = portal.visible = old;
    if (wasOld !== old) {
      scale.value = old ? 10 : 5;
      resetCamera();
    }
    setSlices();
  }
  function resetCamera() {
    controls.target.set(0, 0, 0);
    camera.position.set(1.55, old ? -1.05 : 1.38, 2.22);
    controls.update();
  }
  function resize() {
    dirty = true;
    const w = stage.clientWidth,
      h = stage.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.fov = Math.max(37, Math.min(60, 50 / camera.aspect));
    camera.updateProjectionMatrix();
  }
  controls.enablePan = false;
  controls.minDistance = 1.1;
  controls.maxDistance = 6;
  function labelPause() {
    freeze.textContent = paused ? "Animate" : "Freeze";
  }
  freeze.onclick = () => {
    paused = !paused;
    labelPause();
  };
  $("reset").onclick = () => {
    style.value = "original";
    scale.value = 10;
    layers.value = 51;
    band.value = "all";
    clock = 0;
    shared.drive.value = 0;
    resetCamera();
    setPalette();
  };
  style.onchange = setPalette;
  scale.oninput = layers.oninput = setSlices;
  labelPause();
  resetCamera();
  resize();
  setPalette();
  new ResizeObserver(resize).observe(stage);
  let previous = performance.now();

  controls.addEventListener("change", () => (dirty = true));
  function draw(now) {
    const dt = Math.min(0.09, (now - previous) / 1000);
    previous = now;
    const strength = spectrum();
    controls.update();
    if (paused && !dirty) {
      requestAnimationFrame(draw);
      return;
    }
    dirty = false;
    if (!paused) {
      clock += dt;
      shared.drive.value +=
        (strength - shared.drive.value) * (1 - Math.exp(-dt * 14));
    }
    if (old) {
      legacyUniforms.playhead.value = (clock % 12) / 12;
      legacyUniforms.audioData.value = 1.5 + shared.drive.value * 4;
      renderer.setRenderTarget(atlas);
      renderer.render(atlasScene, fieldCamera);
      renderer.setRenderTarget(null);
      original.rotation.y = -clock * 1.2;
      portal.rotation.set(Math.PI / 2 - clock * 1.2, 0, clock * 1.2);
      portal.position.y = -0.5 * Math.cos(clock * 0.94);
    } else {
      shared.clock.value = clock;
      sheets.rotation.y = -clock * 0.12;
      renderer.setRenderTarget(field);
      renderer.render(fieldScene, fieldCamera);
      renderer.setRenderTarget(null);
    }
    renderer.render(scene, camera);
    requestAnimationFrame(draw);
  }
  draw(previous);
};
boot().catch((error) => {
  document.querySelector("main").textContent = "This demo requires WebGL 2.";
  console.error("Visualizer failed to start.", error);
});
