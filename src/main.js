import { SoundEngine } from "./audio.js";
import { KyotoSFGame } from "./game.js";
import { NB3LabModal } from "./nb3lab.js";
import { NormalRelighter } from "./relight.js";

const ASSET_VER = "v=4";

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load image: ${src}`));
    img.src = src.includes("?") ? src : `${src}?${ASSET_VER}`;
  });
}

async function loadAllAssets(onProgress) {
  const [manifestRes, animRes] = await Promise.all([
    fetch(`assets/manifest.json?${ASSET_VER}`),
    fetch(`assets/sprites_v2/anim_manifest.json?${ASSET_VER}`),
  ]);
  if (!manifestRes.ok) throw new Error("Missing assets/manifest.json");
  if (!animRes.ok) throw new Error("Missing assets/sprites_v2/anim_manifest.json");

  const manifest = await manifestRes.json();
  const animManifest = await animRes.json();

  const layerPaths = (manifest.processed?.layers || []).map((l) => l.path);
  const animKeys = Object.keys(animManifest);

  const queue = [
    ...animKeys.map((k) => [`anims.${k}`, animManifest[k].path]),
    ["sprites.hero_action", "assets/sprites/hero_action_8f.png"],
    ["sprites.kyoto_super_jump", "assets/sprites/kyoto_super_jump_8f.png"],
    ["props.tennis_ball", "assets/props/tennis_ball.png"],
    ["props.sourdough", "assets/props/sourdough.png"],
    ["props.cable_car_bell", "assets/props/cable_car_bell.png"],
    ["props.fire_hydrant", "assets/props/fire_hydrant.png"],
    ["ui.portrait_2k", "assets/ui/portrait_2k.png"],
    ["ui.portrait_cool", "assets/ui/portrait_cool.png"],
    ["ui.portrait_normals", "assets/ui/portrait_normals.png"],
    ...layerPaths.map((p, idx) => [`layers.${idx}`, p]),
  ];

  const assets = {
    manifest,
    animManifest,
    anims: {},
    sprites: {},
    props: {},
    ui: {},
    layers: [],
    titleSvgText: "",
  };

  let done = 0;
  const total = queue.length + 1;

  const svgRes = await fetch(`assets/ui/title_logo.svg?${ASSET_VER}`);
  if (svgRes.ok) {
    assets.titleSvgText = await svgRes.text();
  }
  done += 1;
  onProgress(done / total);

  await Promise.all(
    queue.map(async ([key, path]) => {
      const img = await loadImage(path);
      const [group, name] = key.split(".");
      if (group === "layers") {
        assets.layers[Number(name)] = img;
      } else {
        assets[group][name] = img;
      }
      done += 1;
      onProgress(done / total);
    })
  );

  return assets;
}

async function boot() {
  const loadingOverlay = document.getElementById("loading-overlay");
  const loadingFill = document.getElementById("loading-bar-fill");
  const loadingStatus = document.getElementById("loading-status");
  const titleOverlay = document.getElementById("title-overlay");
  const endOverlay = document.getElementById("end-overlay");
  const hud = document.getElementById("hud");

  try {
    const assets = await loadAllAssets((pct) => {
      loadingFill.style.width = `${Math.round(pct * 100)}%`;
    });

    const logoSlot = document.getElementById("title-logo-slot");
    if (assets.titleSvgText) {
      logoSlot.innerHTML = assets.titleSvgText;
      const svgEl = logoSlot.querySelector("svg");
      if (svgEl) {
        svgEl.style.width = "100%";
        svgEl.style.maxHeight = "196px";
        svgEl.style.height = "auto";
      }
    }

    const titlePortraitCanvas = document.getElementById("title-portrait-canvas");
    const titleRelighter = new NormalRelighter(
      titlePortraitCanvas,
      assets.ui.portrait_2k,
      assets.ui.portrait_normals,
      256
    );

    let pointerInsideTitle = false;
    titlePortraitCanvas.addEventListener("mouseenter", () => {
      pointerInsideTitle = true;
    });
    titlePortraitCanvas.addEventListener("mouseleave", () => {
      pointerInsideTitle = false;
    });
    titlePortraitCanvas.addEventListener("mousemove", (e) => {
      const rect = titlePortraitCanvas.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
      titleRelighter.setLightFromPointer(nx, ny);
      titleRelighter.render();
    });

    const animateTitleLight = (now) => {
      if (!titleOverlay.classList.contains("hidden") && !pointerInsideTitle) {
        const t = now * 0.0012;
        titleRelighter.setLightFromPointer(Math.cos(t) * 0.72, Math.sin(t * 0.8) * 0.45 + 0.25);
        titleRelighter.render();
      }
      requestAnimationFrame(animateTitleLight);
    };
    requestAnimationFrame(animateTitleLight);

    const sound = new SoundEngine();
    const hudPortraitImg = document.getElementById("hud-portrait-img");
    const hudZoomiesBadge = document.getElementById("hud-zoomies-badge");
    const hudHearts = document.getElementById("hud-hearts");
    const hudScore = document.getElementById("hud-score");
    const hudCombo = document.getElementById("hud-combo");
    const hudZone = document.getElementById("hud-zone");
    const hudProgressFill = document.getElementById("hud-progress-fill");
    const hudDistance = document.getElementById("hud-distance");
    const hudZoomiesPct = document.getElementById("hud-zoomies-pct");
    const hudZoomiesFill = document.getElementById("hud-zoomies-fill");
    const zoomiesBox = document.querySelector(".zoomies-meter-box");
    const switchBtn = document.getElementById("btn-hud-switch");
    const muteBtn = document.getElementById("btn-hud-mute");

    let lastZoomiesVisual = false;
    let lastActivePlayer = "pascal";

    const lab = new NB3LabModal(assets, (newTitle, newSub) => {
      const textNodes = Array.from(logoSlot.querySelectorAll("text"));
      if (textNodes[0]) textNodes[0].textContent = newTitle;
      if (textNodes[1]) textNodes[1].textContent = newSub;
    });

    const game = new KyotoSFGame(document.getElementById("game-canvas"), assets, sound, {
      onMuteChange: (muted) => {
        muteBtn.textContent = muted ? "🔇" : "🔊";
      },
      onToggleLab: () => {
        if (lab.isOpen()) {
          lab.close();
        } else {
          const wasPaused = game.paused;
          game.setPaused(true);
          lab.open(() => {
            if (titleOverlay.classList.contains("hidden") && endOverlay.classList.contains("hidden")) {
              game.setPaused(wasPaused);
            }
          });
        }
      },
      onHudUpdate: (s) => {
        hudHearts.textContent =
          "❤️".repeat(Math.max(0, s.hearts)) + "🤍".repeat(Math.max(0, s.maxHearts - s.hearts));
        hudScore.textContent = s.score.toLocaleString("en-US");
        if (s.combo > 1.05) {
          hudCombo.textContent = `x${s.combo.toFixed(1)}`;
          hudCombo.classList.remove("hidden");
        } else {
          hudCombo.classList.add("hidden");
        }
        hudZone.textContent = s.endlessMode ? `${s.zoneName} • Endless` : s.zoneName;
        const pct = s.endlessMode ? 100 : Math.min(100, (s.distanceM / s.goalM) * 100);
        hudProgressFill.style.width = `${pct}%`;
        hudDistance.textContent = s.endlessMode ? `${s.distanceM}m` : `${s.distanceM}m / ${s.goalM}m`;

        const zPct = s.zoomiesActive ? Math.round((s.zoomiesTimeLeft / 10) * 100) : s.zoomiesCharge;
        hudZoomiesPct.textContent = s.zoomiesActive ? `${s.zoomiesTimeLeft.toFixed(1)}s` : `${zPct}%`;
        hudZoomiesFill.style.width = `${zPct}%`;
        zoomiesBox.classList.toggle("zoomies-ready", !s.zoomiesActive && s.zoomiesCharge >= 100);

        if (s.zoomiesActive !== lastZoomiesVisual) {
          lastZoomiesVisual = s.zoomiesActive;
          hudPortraitImg.src = s.zoomiesActive
            ? `assets/ui/portrait_cool.png?${ASSET_VER}`
            : `assets/ui/portrait_2k.png?${ASSET_VER}`;
          hudZoomiesBadge.classList.toggle("hidden", !s.zoomiesActive);
        }

        if (s.activePlayer && s.activePlayer !== lastActivePlayer) {
          lastActivePlayer = s.activePlayer;
          const isKyoto = s.activePlayer === "kyoto";
          if (switchBtn) {
            switchBtn.textContent = isKyoto ? "🐕 Kyoto" : "🧍 Pascal";
            switchBtn.classList.toggle("is-kyoto", isKyoto);
          }
        }
      },
      onGameEnd: ({ won, score, distanceM, fetched }) => {
        document.getElementById("end-badge").textContent = won
          ? "GOLDEN GATE OVERLOOK"
          : "SUNSET WIPEOUT";
        document.getElementById("end-title").textContent = won
          ? "Golden Gate Complete!"
          : "Time for a Water Break!";
        document.getElementById("end-subtitle").textContent = won
          ? "Pascal and Kyoto dashed all the way across San Francisco!"
          : "Kyoto is wagging his tail — ready for another San Francisco run!";
        document.getElementById("end-score").textContent = score.toLocaleString("en-US");
        document.getElementById("end-distance").textContent = `${distanceM}m`;
        document.getElementById("end-fetched").textContent = String(fetched);
        document.getElementById("btn-endless").classList.toggle("hidden", !won);
        endOverlay.classList.remove("hidden");
      },
    });

    const startGame = () => {
      sound.unlock();
      titleOverlay.classList.add("hidden");
      endOverlay.classList.add("hidden");
      hud.classList.remove("hidden");
      game.reset(true);
    };

    document.getElementById("btn-play").addEventListener("click", startGame);
    document.getElementById("btn-restart").addEventListener("click", startGame);
    document.getElementById("btn-endless").addEventListener("click", () => {
      endOverlay.classList.add("hidden");
      game.continueEndless();
    });

    const openLab = () => {
      const wasPaused = game.paused;
      game.setPaused(true);
      lab.open(() => {
        if (titleOverlay.classList.contains("hidden") && endOverlay.classList.contains("hidden")) {
          game.setPaused(wasPaused);
        }
      });
    };

    document.getElementById("btn-open-lab").addEventListener("click", openLab);
    document.getElementById("btn-hud-lab").addEventListener("click", openLab);
    document.getElementById("btn-end-lab").addEventListener("click", openLab);
    document.getElementById("btn-close-lab").addEventListener("click", () => lab.close());

    switchBtn?.addEventListener("click", () => {
      sound.unlock();
      game.switchPlayer();
    });

    muteBtn.addEventListener("click", () => {
      const muted = sound.toggleMute();
      muteBtn.textContent = muted ? "🔇" : "🔊";
    });

    loadingOverlay.classList.add("hidden");
    titleOverlay.classList.remove("hidden");
  } catch (err) {
    console.error(err);
    loadingStatus.textContent = `Error loading game assets: ${err.message}`;
  }
}

boot();
