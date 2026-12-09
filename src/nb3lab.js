import { NormalRelighter } from "./relight.js";

const LAB_ANIMS = [
  { key: "hero_run", label: "Hero Run (24 FPS Loop)" },
  { key: "hero_idle", label: "Hero Breathing Idle (20 FPS Loop)" },
  { key: "hero_jump", label: "Hero Jump Arc (24 FPS)" },
  { key: "hero_throw", label: "Hero Ball Throw (24 FPS)" },
  { key: "kyoto_run", label: "Kyoto Gallop (24 FPS Loop)" },
  { key: "kyoto_idle", label: "Kyoto Tail-Wag Idle (20 FPS Loop)" },
  { key: "kyoto_jump", label: "Kyoto Leap Arc (24 FPS)" },
  { key: "kyoto_super_run", label: "Kyoto Super Zoomies Cape Gallop (24 FPS Loop)" },
];

export class NB3LabModal {
  constructor(assets, onSvgTextChange) {
    this.assets = assets;
    this.onSvgTextChange = onSvgTextChange;
    this.overlay = document.getElementById("lab-overlay");
    this.body = document.getElementById("lab-body");
    this.tabs = Array.from(document.querySelectorAll(".lab-tab"));
    this.activeTab = "rgba";
    this.animRaf = null;

    this.tabs.forEach((btn) => {
      btn.addEventListener("click", () => {
        this.activeTab = btn.dataset.tab;
        this.tabs.forEach((t) => t.classList.toggle("active", t === btn));
        this.renderTab();
      });
    });
  }

  open(onClose) {
    this.onClose = onClose;
    this.overlay.classList.remove("hidden");
    this.renderTab();
  }

  close() {
    this._stopAnim();
    this.overlay.classList.add("hidden");
    this.onClose?.();
  }

  isOpen() {
    return !this.overlay.classList.contains("hidden");
  }

  _stopAnim() {
    if (this.animRaf) {
      cancelAnimationFrame(this.animRaf);
      this.animRaf = null;
    }
  }

  renderTab() {
    this._stopAnim();
    const t = this.activeTab;
    if (t === "rgba") return this._renderRgba();
    if (t === "edit") return this._renderEdit();
    if (t === "layers") return this._renderLayers();
    if (t === "seg") return this._renderSeg();
    if (t === "svg") return this._renderSvg();
    if (t === "mask") return this._renderMask();
    if (t === "normals") return this._renderNormals();
    if (t === "upscale") return this._renderUpscale();
  }

  _renderRgba() {
    const optionsHtml = LAB_ANIMS.map((s) => `<option value="${s.key}">${s.label}</option>`).join("");
    const firstMeta = this.assets.animManifest.hero_run || {};
    this.body.innerHTML = `
      <p class="lab-desc">
        <strong>Nano Banana 3 Keyframes + 24 FPS Temporal Stabilization:</strong>
        Each character starts from a Nano Banana 3 <code>background: "transparent"</code> turnaround sheet, animated
        at true 24 FPS via looping video synthesis, chroma-keyed with magenta despill, and stabilized on a fixed camera.
        <span id="lab-seam-readout"></span>
      </p>
      <div class="lab-controls">
        <label>Animation:
          <select id="lab-sheet-select" class="lab-input">${optionsHtml}</select>
        </label>
        <label>FPS (<span id="lab-fps-val">${firstMeta.fps || 24}</span>):
          <input id="lab-fps-slider" type="range" min="6" max="30" value="${firstMeta.fps || 24}" />
        </label>
        <button id="lab-play-pause" class="icon-btn" type="button">⏸ Pause</button>
        <label>Frame (<span id="lab-frame-val">1</span>/<span id="lab-frame-max">${firstMeta.frames || 20}</span>):
          <input id="lab-frame-scrub" type="range" min="0" max="${(firstMeta.frames || 20) - 1}" value="0" />
        </label>
        <label><input type="checkbox" id="lab-checker-toggle" checked /> Checkerboard</label>
      </div>
      <div class="lab-grid-2">
        <div class="lab-panel">
          <h3>Live 24 FPS Stabilized Player</h3>
          <canvas id="lab-sprite-preview" class="checker-bg" width="320" height="320" style="max-width:320px;margin:0 auto"></canvas>
        </div>
        <div class="lab-panel">
          <h3 id="lab-sheet-title">Hero Run (24 FPS Loop)</h3>
          <img id="lab-sheet-img" class="lab-alpha-img checker-bg" src="${firstMeta.path || "assets/sprites_v2/hero_run.png"}?v=5" alt="Sprite Atlas" />
        </div>
      </div>
    `;

    const selectEl = document.getElementById("lab-sheet-select");
    const fpsSlider = document.getElementById("lab-fps-slider");
    const fpsVal = document.getElementById("lab-fps-val");
    const playPauseBtn = document.getElementById("lab-play-pause");
    const scrub = document.getElementById("lab-frame-scrub");
    const frameVal = document.getElementById("lab-frame-val");
    const frameMax = document.getElementById("lab-frame-max");
    const seamReadout = document.getElementById("lab-seam-readout");
    const checkerToggle = document.getElementById("lab-checker-toggle");
    const sheetTitle = document.getElementById("lab-sheet-title");
    const sheetImg = document.getElementById("lab-sheet-img");
    const prevCanvas = document.getElementById("lab-sprite-preview");
    const pctx = prevCanvas.getContext("2d");

    let playing = true;
    let currentFrame = 0;
    let acc = 0;
    let lastT = performance.now();

    const getMeta = () => {
      const key = selectEl.value;
      const spec = LAB_ANIMS.find((s) => s.key === key) || LAB_ANIMS[0];
      const meta = this.assets.animManifest[key] || { cols: 6, frames: 18, cellSize: 320, fps: 24, path: "" };
      return { key, label: spec.label, ...meta };
    };

    const syncSpec = () => {
      const meta = getMeta();
      scrub.max = String(Math.max(0, meta.frames - 1));
      frameMax.textContent = String(meta.frames);
      if (currentFrame >= meta.frames) currentFrame = 0;
      scrub.value = String(currentFrame);
      frameVal.textContent = String(currentFrame + 1);
      fpsSlider.value = String(meta.fps || 24);
      fpsVal.textContent = String(meta.fps || 24);
      sheetTitle.textContent = `${meta.label} (${meta.frames} frames)`;
      sheetImg.src = `${meta.path}?v=5`;
      seamReadout.innerHTML = ` · Center X: <strong>${meta.medianCenterX ?? "--"}px</strong> · Alpha: <strong>${meta.alphaPct ?? "--"}%</strong> · Seam L1: <strong>${meta.seamError ?? "--"}</strong> · Max Head Jump: <strong>${meta.maxHeadJumpPx ?? 0}px</strong>`;
    };

    selectEl.addEventListener("change", () => {
      currentFrame = 0;
      syncSpec();
    });

    fpsSlider.addEventListener("input", () => {
      fpsVal.textContent = fpsSlider.value;
    });

    playPauseBtn.addEventListener("click", () => {
      playing = !playing;
      playPauseBtn.textContent = playing ? "⏸ Pause" : "▶ Play";
    });

    scrub.addEventListener("input", () => {
      playing = false;
      playPauseBtn.textContent = "▶ Play";
      currentFrame = Number(scrub.value);
      frameVal.textContent = String(currentFrame + 1);
    });

    checkerToggle.addEventListener("change", () => {
      document.querySelectorAll(".lab-alpha-img, #lab-sprite-preview").forEach((el) => {
        el.classList.toggle("checker-bg", checkerToggle.checked);
      });
    });

    const tick = (now) => {
      if (!this.isOpen() || this.activeTab !== "rgba") return;
      const dt = Math.min(0.1, (now - lastT) / 1000);
      lastT = now;
      const meta = getMeta();
      if (playing) {
        acc += dt * Number(fpsSlider.value);
        if (acc >= 1) {
          currentFrame = (currentFrame + Math.floor(acc)) % meta.frames;
          acc %= 1;
          scrub.value = String(currentFrame);
          frameVal.textContent = String(currentFrame + 1);
        }
      }
      const img = this.assets.anims[meta.key];
      const cell = meta.cellSize || 320;
      pctx.clearRect(0, 0, 320, 320);
      if (img) {
        const col = currentFrame % meta.cols;
        const row = Math.floor(currentFrame / meta.cols);
        pctx.drawImage(img, col * cell, row * cell, cell, cell, 0, 0, 320, 320);
      }
      this.animRaf = requestAnimationFrame(tick);
    };
    syncSpec();
    this.animRaf = requestAnimationFrame(tick);
  }

  _renderEdit() {
    const baseMeta = this.assets.animManifest.kyoto_run || { cols: 6, frames: 18, cellSize: 320, fps: 24 };
    const superMeta = this.assets.animManifest.kyoto_super_run || { cols: 6, frames: 18, cellSize: 320, fps: 24 };
    this.body.innerHTML = `
      <p class="lab-desc">
        <strong>Alpha-Preserving Multi-Turn Edit &rarr; 24 FPS Super Zoomies:</strong>
        Nano Banana 3 edited Kyoto's keyframe with retro aviator sunglasses and an International Orange superhero cape
        while keeping the alpha channel intact, then drove a 24 FPS billowing-cape gallop loop!
      </p>
      <div class="lab-grid-2">
        <div class="lab-panel">
          <h3>Base Real Kyoto (${baseMeta.frames}f • 24 FPS)</h3>
          <canvas id="lab-edit-base" class="checker-bg" width="320" height="320" style="max-width:300px;margin:0 auto"></canvas>
        </div>
        <div class="lab-panel">
          <h3>Super Zoomies Kyoto (${superMeta.frames}f • 24 FPS)</h3>
          <canvas id="lab-edit-super" class="checker-bg" width="320" height="320" style="max-width:300px;margin:0 auto"></canvas>
        </div>
      </div>
      <div class="lab-grid-2" style="margin-top:14px">
        <div class="lab-panel">
          <h3>Base Gallop Atlas</h3>
          <img class="checker-bg" src="${baseMeta.path}?v=5" alt="Base Kyoto Atlas" />
        </div>
        <div class="lab-panel">
          <h3>Super Zoomies Cape Atlas</h3>
          <img class="checker-bg" src="${superMeta.path}?v=5" alt="Super Kyoto Atlas" />
        </div>
      </div>
    `;

    const cBase = document.getElementById("lab-edit-base").getContext("2d");
    const cSuper = document.getElementById("lab-edit-super").getContext("2d");
    const cellB = baseMeta.cellSize || 320;
    const cellS = superMeta.cellSize || 320;
    const start = performance.now();
    const tick = (now) => {
      if (!this.isOpen() || this.activeTab !== "edit") return;
      const elapsed = (now - start) / 1000;
      const sBase = this.assets.anims.kyoto_run;
      const sSuper = this.assets.anims.kyoto_super_run;

      if (sBase) {
        const f = Math.floor(elapsed * (baseMeta.fps || 24)) % baseMeta.frames;
        const col = f % baseMeta.cols;
        const row = Math.floor(f / baseMeta.cols);
        cBase.clearRect(0, 0, 320, 320);
        cBase.drawImage(sBase, col * cellB, row * cellB, cellB, cellB, 0, 0, 320, 320);
      }
      if (sSuper) {
        const f = Math.floor(elapsed * (superMeta.fps || 24)) % superMeta.frames;
        const col = f % superMeta.cols;
        const row = Math.floor(f / superMeta.cols);
        cSuper.clearRect(0, 0, 320, 320);
        cSuper.drawImage(sSuper, col * cellS, row * cellS, cellS, cellS, 0, 0, 320, 320);
      }
      this.animRaf = requestAnimationFrame(tick);
    };
    this.animRaf = requestAnimationFrame(tick);
  }

  _renderLayers() {
    const layers = this.assets.layers || [];
    const checks = layers
      .map(
        (_, i) =>
          `<label><input type="checkbox" class="lab-layer-cb" data-idx="${i}" checked /> Layer ${i}</label>`
      )
      .join("");

    const stageImgs = layers
      .map(
        (img, i) =>
          `<img class="lab-parallax-img" data-idx="${i}" src="${img.src}" alt="SF Layer ${i}" />`
      )
      .join("");

    const cards = layers
      .map(
        (img, i) => `
          <div class="lab-panel">
            <h3>Layer ${i}</h3>
            <img class="checker-bg" src="${img.src}" alt="SF Layer ${i}" />
          </div>`
      )
      .join("");

    this.body.innerHTML = `
      <p class="lab-desc">
        <strong>Layer Decomposition + Google Search Grounding:</strong>
        Nano Banana 3 generated a grounded San Francisco panorama and decomposed it into ${layers.length} full-canvas
        registered layers (inpainted sky/bay + isolated Golden Gate Bridge, Victorian hills, and Embarcadero foreground).
      </p>
      <div class="lab-controls">${checks} <span class="caption-chip">(Move cursor over preview for live parallax!)</span></div>
      <div class="parallax-stage" id="lab-parallax-stage">${stageImgs}</div>
      <div class="lab-grid-4" style="margin-top:14px">${cards}</div>
    `;

    const stage = document.getElementById("lab-parallax-stage");
    const imgs = Array.from(stage.querySelectorAll(".lab-parallax-img"));
    document.querySelectorAll(".lab-layer-cb").forEach((cb) => {
      cb.addEventListener("change", () => {
        const idx = Number(cb.dataset.idx);
        imgs[idx].style.display = cb.checked ? "block" : "none";
      });
    });

    stage.addEventListener("mousemove", (e) => {
      const rect = stage.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width - 0.5) * 2;
      imgs.forEach((img, idx) => {
        const shift = -nx * (8 + idx * 14);
        img.style.transform = `translateX(${shift}px) scale(1.06)`;
      });
    });
  }

  _renderSeg() {
    this.body.innerHTML = `
      <p class="lab-desc">
        <strong>Multi-Object Segmentation in One Call:</strong>
        From a single San Francisco showcase scene, Nano Banana 3 extracted all 4 collectibles and hazards as crisp
        transparent RGBA PNG cutouts in one API call.
      </p>
      <div class="lab-grid-2" style="margin-bottom:14px">
        <div class="lab-panel">
          <h3>Source Showcase Scene</h3>
          <img src="assets/raw/sf_props_scene.png" alt="Source Props Scene" />
        </div>
        <div class="lab-panel">
          <h3>4 Extracted Transparent Game Props</h3>
          <div class="lab-grid-2">
            <img class="checker-bg" src="assets/props/tennis_ball.png" alt="Tennis Ball" />
            <img class="checker-bg" src="assets/props/sourdough.png" alt="Sourdough" />
            <img class="checker-bg" src="assets/props/cable_car_bell.png" alt="Cable Car Bell" />
            <img class="checker-bg" src="assets/props/fire_hydrant.png" alt="Fire Hydrant" />
          </div>
        </div>
      </div>
    `;
  }

  _renderSvg() {
    this.body.innerHTML = `
      <p class="lab-desc">
        <strong>Layered SVG Generation (<code>task: "svg_layering"</code>):</strong>
        Nano Banana 3 generated a vector badge with live editable <code>&lt;text&gt;</code> nodes. Type below to edit
        the SVG DOM live — it updates both here and on the Title Screen!
      </p>
      <div class="lab-controls">
        <label>Title Text: <input id="lab-svg-title" class="lab-input" type="text" value="KYOTO IN SF" /></label>
        <label>Subtitle Text: <input id="lab-svg-sub" class="lab-input" type="text" value="SAN FRANCISCO GOLDEN RUN" /></label>
      </div>
      <div class="lab-grid-2">
        <div class="lab-panel">
          <h3>Live Editable SVG DOM</h3>
          <div id="lab-svg-host" style="background:rgba(255,255,255,0.04);border-radius:10px;padding:8px"></div>
        </div>
        <div class="lab-panel">
          <h3>Flattened PNG Preview</h3>
          <img src="assets/ui/title_logo_preview.png" alt="Title Logo Preview" />
        </div>
      </div>
    `;

    const host = document.getElementById("lab-svg-host");
    host.innerHTML = this.assets.titleSvgText || "";
    const svg = host.querySelector("svg");
    if (svg) {
      svg.style.width = "100%";
      svg.style.height = "auto";
    }

    const titleIn = document.getElementById("lab-svg-title");
    const subIn = document.getElementById("lab-svg-sub");

    const applyText = () => {
      const textNodes = Array.from(host.querySelectorAll("text"));
      if (textNodes[0]) textNodes[0].textContent = titleIn.value;
      if (textNodes[1]) textNodes[1].textContent = subIn.value;
      this.onSvgTextChange?.(titleIn.value, subIn.value);
    };
    titleIn.addEventListener("input", applyText);
    subIn.addEventListener("input", applyText);
  }

  _renderMask() {
    this.body.innerHTML = `
      <p class="lab-desc">
        <strong>Hard Mask-Based Editing (<code>reference_type: "base_image"</code> + <code>"mask"</code>):</strong>
        Only the white eye-band pixels in the binary PNG mask were modified to add retro California sunglasses onto the
        man and the real creamy-blonde Kyoto, keeping every unmasked pixel unchanged.
      </p>
      <div class="lab-grid-3">
        <div class="lab-panel">
          <h3>1. Base Portrait (1K)</h3>
          <img src="assets/raw/portrait_1k.png?v=3" alt="Base Portrait" />
        </div>
        <div class="lab-panel">
          <h3>2. Binary PNG Mask</h3>
          <img src="assets/ui/portrait_mask.png?v=3" alt="Binary Mask" />
        </div>
        <div class="lab-panel">
          <h3>3. Masked Sunglasses Result</h3>
          <img src="assets/ui/portrait_cool.png?v=3" alt="Sunglasses Portrait" />
        </div>
      </div>
    `;
  }

  _renderNormals() {
    this.body.innerHTML = `
      <p class="lab-desc">
        <strong>Camera-Space 3D Surface Normals:</strong>
        Nano Banana 3 predicted pixel-aligned 3D surface normals (RGB). Move your cursor across the portrait below to
        drive real-time golden-hour diffuse + specular + rim relighting in pure HTML5 Canvas!
      </p>
      <div class="lab-controls">
        <label><input type="checkbox" id="lab-show-normals" /> Show Raw RGB Normal Map</label>
      </div>
      <div class="lab-grid-2">
        <div class="lab-panel">
          <h3>Interactive Relit Portrait</h3>
          <canvas id="lab-normals-canvas" width="256" height="256" style="max-width:340px;cursor:crosshair"></canvas>
        </div>
        <div class="lab-panel">
          <h3>Generated 3D Surface Normal Map</h3>
          <img src="assets/ui/portrait_normals.png?v=3" alt="Surface Normals" style="max-width:340px" />
        </div>
      </div>
    `;

    const canvas = document.getElementById("lab-normals-canvas");
    const relighter = new NormalRelighter(
      canvas,
      this.assets.ui.portrait_2k,
      this.assets.ui.portrait_normals,
      256
    );
    const cb = document.getElementById("lab-show-normals");
    cb.addEventListener("change", () => {
      relighter.setShowNormals(cb.checked);
      relighter.render();
    });
    canvas.addEventListener("mousemove", (e) => {
      const rect = canvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      relighter.setLightFromPointer(nx, ny);
      relighter.render();
    });
  }

  _renderUpscale() {
    const m1 = this.assets.manifest?.processed?.ui?.portrait_2k;
    this.body.innerHTML = `
      <p class="lab-desc">
        <strong>Direct Upsampling (<code>task: "upscale"</code> 1K &rarr; 2K):</strong>
        Upsampled the 1K avatar portrait directly to 2K (${m1 ? `${m1.width}x${m1.height}` : "2K"}) while preserving
        exact composition and sharpening hair, Kyoto's wavy fur, and Golden Gate Bridge details.
      </p>
      <div class="lab-grid-2">
        <div class="lab-panel">
          <h3>1K Original</h3>
          <img src="assets/raw/portrait_1k.png?v=3" alt="1K Portrait" />
        </div>
        <div class="lab-panel">
          <h3>2K Direct Upsample</h3>
          <img src="assets/ui/portrait_2k.png?v=3" alt="2K Portrait" />
        </div>
      </div>
    `;
  }
}
