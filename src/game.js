// True 24 FPS Smooth 2D Side-Scroller Engine with Pascal <-> Kyoto Switching

export const LOGICAL_W = 1280;
export const LOGICAL_H = 720;
const BASE_GROUND_Y = 592;
const GOAL_METERS = 3000;
const PX_PER_METER = 18;
const BLEND_DURATION = 0.09;

const ZONES = [
  { name: "Crissy Field", startM: 0, tint: "rgba(255, 210, 140, 0.0)" },
  { name: "Alamo Square", startM: 1000, tint: "rgba(255, 160, 95, 0.08)" },
  { name: "Embarcadero Sunset", startM: 2000, tint: "rgba(192, 54, 44, 0.12)" },
];

export class KyotoSFGame {
  constructor(canvas, assets, sound, callbacks) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.assets = assets;
    this.sound = sound;
    this.callbacks = callbacks;

    this.keys = new Set();
    this.paused = true;
    this.ended = false;
    this.endlessMode = false;
    this.runningLoop = false;
    this.lastTime = 0;
    this.acc = 0;
    this.fixedDt = 1 / 60;
    this.dpr = 1;

    this.parallaxSpeeds = [0.06, 0.18, 0.4, 0.72];
    this._setupHiDPI();
    this._bindInput();
    this.reset(false);
  }

  _setupHiDPI() {
    const resize = () => {
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.canvas.width = Math.round(LOGICAL_W * this.dpr);
      this.canvas.height = Math.round(LOGICAL_H * this.dpr);
    };
    resize();
    window.addEventListener("resize", resize);
  }

  _bindInput() {
    this._onKeyDown = (e) => {
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Tab"].includes(e.code)) {
        if (!this.paused) e.preventDefault();
      }
      if (e.code === "KeyM") {
        const muted = this.sound.toggleMute();
        this.callbacks.onMuteChange?.(muted);
        return;
      }
      if (e.code === "KeyL") {
        this.callbacks.onToggleLab?.();
        return;
      }
      if (this.paused || this.ended) return;

      this.sound.unlock();
      if (!this.keys.has(e.code)) {
        if (e.code === "Space" || e.code === "KeyW" || e.code === "ArrowUp") {
          this.jumpBuffer = 0.14;
        }
        if (e.code === "KeyE" || e.code === "ShiftLeft" || e.code === "ShiftRight") {
          this.triggerPrimaryAction();
        }
        if (e.code === "KeyQ" || e.code === "Tab") {
          this.switchPlayer();
        }
        if (e.code === "KeyZ") {
          this.tryActivateZoomies();
        }
      }
      this.keys.add(e.code);
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
  }

  groundY(worldX) {
    const wave1 = Math.sin(worldX * 0.0021) * 18;
    const wave2 = Math.sin(worldX * 0.0053 + 1.1) * 7;
    return BASE_GROUND_Y + wave1 + wave2;
  }

  reset(startPlaying = true) {
    this.cameraX = 0;
    this.worldTime = 0;
    this.score = 0;
    this.combo = 1;
    this.comboTimer = 0;
    this.hearts = 3;
    this.maxHearts = 3;
    this.zoomiesCharge = 0;
    this.zoomiesTimer = 0;
    this.fetchedCount = 0;
    this.maxDistanceM = 0;
    this.ended = false;
    this.endlessMode = false;
    this.victoryTriggered = false;
    this.shakeTimer = 0;
    this.shakeMag = 0;

    this.activePlayer = "pascal"; // "pascal" | "kyoto"
    this.switchIndicatorTimer = 1.4;
    this.jumpBuffer = 0;
    this.coyoteTimer = 0;

    const throwMeta = this.assets.animManifest?.hero_throw;
    this.throwDuration = throwMeta ? Math.max(0.45, throwMeta.frames / throwMeta.fps) : 0.6;
    this.throwReleaseFrac = throwMeta?.releaseFraction ?? 0.45;

    this.hero = {
      x: 240,
      y: this.groundY(240),
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: true,
      jumpsLeft: 2,
      runPhase: 0,
      idleTime: 0,
      landingTimer: 0,
      throwTimer: 0,
      ballPending: false,
      throwDir: 1,
      skidding: false,
      invulnTimer: 0,
      hurtTimer: 0,
      squashX: 1,
      squashY: 1,
      trail: [],
      animKey: "hero_idle",
      pose: null,
      prevPose: null,
      blendTimer: 0,
    };

    this.kyoto = {
      x: 150,
      y: this.groundY(150),
      vx: 0,
      vy: 0,
      facing: 1,
      onGround: true,
      jumpsLeft: 2,
      runPhase: 0,
      idleTime: 0,
      landingTimer: 0,
      skidding: false,
      invulnTimer: 0,
      hurtTimer: 0,
      dashTimer: 0,
      barkCooldown: 0,
      state: "follow", // follow | fetch | return
      pawTimer: 0,
      squashX: 1,
      squashY: 1,
      trail: [],
      animKey: "kyoto_idle",
      pose: null,
      prevPose: null,
      blendTimer: 0,
    };

    this.thrownBall = null;
    this.fetchCooldown = 0;

    this.platforms = [];
    this.collectibles = [];
    this.hazards = [];
    this.gulls = [];
    this.particles = [];
    this.popups = [];
    this.nextSpawnX = 560;

    this._populateWorld(2400);
    this.paused = !startPlaying;
    this._syncHud();

    if (!this.runningLoop) {
      this.runningLoop = true;
      this.lastTime = performance.now();
      requestAnimationFrame((t) => this._loop(t));
    }
  }

  setPaused(flag) {
    this.paused = Boolean(flag);
  }

  continueEndless() {
    this.endlessMode = true;
    this.ended = false;
    this.paused = false;
    this.victoryTriggered = false;
    this._activeEntity().invulnTimer = 1.5;
    this._addPopup(this._activeEntity().x, this._activeEntity().y - 140, "ENDLESS SUNSET MODE!", "#F4B942");
    this._syncHud();
  }

  _activeEntity() {
    return this.activePlayer === "kyoto" ? this.kyoto : this.hero;
  }

  switchPlayer() {
    if (this.paused || this.ended) return;
    this.activePlayer = this.activePlayer === "pascal" ? "kyoto" : "pascal";
    this.switchIndicatorTimer = 1.4;
    this.jumpBuffer = 0;
    this.coyoteTimer = 0;

    const active = this._activeEntity();
    active.jumpsLeft = active.onGround ? 2 : Math.max(1, active.jumpsLeft);

    if (this.activePlayer === "kyoto") {
      this.kyoto.state = "follow";
      this._spawnSparkles(this.kyoto.x, this.kyoto.y - 42, 12, "#F4B942");
      this._addPopup(this.kyoto.x, this.kyoto.y - 102, "PLAYING AS KYOTO!", "#F4B942");
    } else {
      this._spawnSparkles(this.hero.x, this.hero.y - 80, 12, "#C7D5C9");
      this._addPopup(this.hero.x, this.hero.y - 140, "PLAYING AS PASCAL!", "#C7D5C9");
    }

    this.sound.switchChar(this.activePlayer === "kyoto");
    this._syncHud();
  }

  triggerPrimaryAction() {
    if (this.activePlayer === "pascal") {
      this.tryThrowBall();
    } else {
      this.tryBarkDash();
    }
  }

  tryBarkDash() {
    const k = this.kyoto;
    if (k.dashTimer > 0 || k.barkCooldown > 0) return;
    k.dashTimer = 0.24;
    k.barkCooldown = 0.65;
    k.vx = k.facing * 640;
    k.squashX = 1.15;
    k.squashY = 0.88;
    this.sound.bark();
    this._spawnSparkles(k.x + k.facing * 24, k.y - 44, 14, "#F6C945");
    this._addPopup(k.x, k.y - 96, "WOOF DASH!", "#F6C945");

    // Happy Bark Dash scares away nearby seagulls!
    for (const g of this.gulls) {
      if (!g.active) continue;
      if (Math.hypot(g.x - k.x, g.y - (k.y - 40)) < 175) {
        g.active = false;
        this._awardPoints(200, g.x, g.y, "BARKED GULL! +200", "#F6C945");
        this._spawnSparkles(g.x, g.y, 10, "#FFFFFF");
      }
    }
  }

  _populateWorld(upToX) {
    while (this.nextSpawnX < upToX) {
      const x = this.nextSpawnX;
      const meters = x / PX_PER_METER;
      const gY = this.groundY(x);
      const roll = Math.random();

      if (roll < 0.42) {
        const pw = 180 + Math.random() * 140;
        const py = gY - (115 + Math.random() * 55);
        this.platforms.push({ x, y: py, w: pw, h: 20 });

        const count = 2 + Math.floor(Math.random() * 2);
        for (let i = 0; i < count; i++) {
          const cx = x + 36 + i * ((pw - 72) / Math.max(1, count - 1));
          const type = i === count - 1 && Math.random() < 0.45 ? "cable_car_bell" : "tennis_ball";
          this.collectibles.push({
            x: cx,
            y: py - 34,
            baseY: py - 34,
            type,
            collected: false,
            bobOffset: Math.random() * Math.PI * 2,
          });
        }
      } else {
        const arcCount = 3;
        for (let i = 0; i < arcCount; i++) {
          const cx = x + i * 56;
          const cy = this.groundY(cx) - (i === 1 ? 82 : 42);
          let type = "tennis_ball";
          if (i === 1 && Math.random() < 0.35) type = "sourdough";
          if (i === 2 && Math.random() < 0.28) type = "cable_car_bell";
          this.collectibles.push({
            x: cx,
            y: cy,
            baseY: cy,
            type,
            collected: false,
            bobOffset: Math.random() * Math.PI * 2,
          });
        }
      }

      if (x > 650 && Math.abs(meters - GOAL_METERS) > 80 && Math.random() < 0.62) {
        const hx = x + 155;
        this.hazards.push({
          x: hx,
          y: this.groundY(hx),
          w: 44,
          h: 64,
          booped: false,
        });
      }

      if (meters > 950 && Math.random() < (meters > 1950 ? 0.52 : 0.34)) {
        const gx = x + 240;
        const baseY = this.groundY(gx) - (135 + Math.random() * 90);
        this.gulls.push({
          x: gx,
          y: baseY,
          baseY,
          vx: -(125 + Math.random() * 55),
          phase: Math.random() * Math.PI * 2,
          active: true,
        });
      }

      this.nextSpawnX += 320 + Math.random() * 140;
    }
  }

  tryThrowBall() {
    if (this.thrownBall || this.fetchCooldown > 0 || this.hero.throwTimer > 0) return;
    this.hero.throwTimer = this.throwDuration;
    this.hero.ballPending = true;
    this.hero.throwDir = this.hero.facing;
    this.fetchCooldown = 0.7;
    this.sound.throwBall();
  }

  _spawnThrownBall() {
    const dir = this.hero.throwDir;
    this.thrownBall = {
      x: this.hero.x + dir * 34,
      y: this.hero.y - 88,
      vx: dir * 650 + this.hero.vx * 0.35,
      vy: -315,
      bounces: 0,
      age: 0,
      rot: 0,
    };
    this.kyoto.state = "fetch";
    setTimeout(() => {
      if (!this.paused) this.sound.bark();
    }, 60);
    this._addPopup(this.kyoto.x, this.kyoto.y - 78, "ARF! FETCH!", "#F4B942");
  }

  tryActivateZoomies() {
    if (this.zoomiesTimer > 0 || this.zoomiesCharge < 100) return;
    this.zoomiesCharge = 0;
    this.zoomiesTimer = 10.0;
    this.shakeTimer = 0.28;
    this.shakeMag = 6;
    this.sound.zoomies();
    this._spawnSparkles(this.kyoto.x, this.kyoto.y - 36, 28, "#F6C945");
    this._addPopup(this._activeEntity().x + 30, this._activeEntity().y - 140, "GOLDEN ZOOMIES!", "#F6C945");
    this._syncHud();
  }

  _addPopup(x, y, text, color = "#FFFFFF") {
    this.popups.push({ x, y, text, color, life: 1.05, vy: -48 });
  }

  _spawnDust(x, y, count = 6) {
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: x + (Math.random() - 0.5) * 24,
        y: y - Math.random() * 10,
        vx: (Math.random() - 0.5) * 90,
        vy: -20 - Math.random() * 55,
        r: 3 + Math.random() * 4,
        color: "rgba(245, 239, 230, 0.78)",
        life: 0.38 + Math.random() * 0.2,
        maxLife: 0.58,
      });
    }
  }

  _spawnSparkles(x, y, count = 12, color = "#F4B942") {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 160;
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 40,
        r: 2.5 + Math.random() * 3.5,
        color,
        life: 0.5 + Math.random() * 0.35,
        maxLife: 0.85,
      });
    }
  }

  _loop(now) {
    const dt = Math.min(0.05, (now - this.lastTime) / 1000);
    this.lastTime = now;

    if (!this.paused && !this.ended) {
      this.acc += dt;
      while (this.acc >= this.fixedDt) {
        this._step(this.fixedDt);
        this.acc -= this.fixedDt;
      }
    }
    this._render();
    requestAnimationFrame((t) => this._loop(t));
  }

  _applyGravityAndLanding(entity, dt, allowPlatforms = true) {
    const prevY = entity.y;
    entity.vy += 1720 * dt;
    entity.x = Math.max(44, entity.x + entity.vx * dt);
    entity.y += entity.vy * dt;

    let landed = false;
    if (allowPlatforms && entity.vy >= 0) {
      for (const plat of this.platforms) {
        if (
          entity.x + 18 >= plat.x &&
          entity.x - 18 <= plat.x + plat.w &&
          prevY <= plat.y + 8 &&
          entity.y >= plat.y
        ) {
          if (!entity.onGround && entity.vy > 210) {
            entity.squashX = 1.1;
            entity.squashY = 0.9;
            entity.landingTimer = 0.14;
            this._spawnDust(entity.x, plat.y, 4);
          }
          entity.y = plat.y;
          entity.vy = 0;
          landed = true;
          break;
        }
      }
    }

    const gY = this.groundY(entity.x);
    if (entity.y >= gY) {
      if (!entity.onGround && entity.vy > 210) {
        entity.squashX = 1.12;
        entity.squashY = 0.88;
        entity.landingTimer = 0.14;
        this._spawnDust(entity.x, gY, 5);
      }
      entity.y = gY;
      entity.vy = 0;
      landed = true;
    }
    entity.onGround = landed;
  }

  _stepControlled(entity, isKyoto, dt) {
    const left = this.keys.has("ArrowLeft") || this.keys.has("KeyA");
    const right = this.keys.has("ArrowRight") || this.keys.has("KeyD");
    const moveDir = (right ? 1 : 0) - (left ? 1 : 0);

    const baseTop = isKyoto ? 385 : 325;
    const zoomTop = isKyoto ? 490 : 450;
    const topSpeed = isKyoto && entity.dashTimer > 0 ? 640 : this.zoomiesTimer > 0 ? zoomTop : baseTop;
    const accel = entity.onGround ? 2450 : 1700;

    entity.skidding =
      entity.onGround &&
      moveDir !== 0 &&
      Math.abs(entity.vx) > 155 &&
      Math.sign(entity.vx) !== moveDir;

    if (entity.skidding && Math.random() < 0.45) {
      this._spawnDust(entity.x, entity.y, 1);
    }

    if (!(isKyoto && entity.dashTimer > 0)) {
      if (moveDir !== 0) {
        entity.facing = moveDir;
        entity.vx += moveDir * accel * dt;
        if (Math.abs(entity.vx) > topSpeed) {
          entity.vx = moveDir * topSpeed;
        }
      } else {
        const friction = entity.onGround ? 1900 : 500;
        if (Math.abs(entity.vx) <= friction * dt) {
          entity.vx = 0;
        } else {
          entity.vx -= Math.sign(entity.vx) * friction * dt;
        }
      }
    }

    if (entity.onGround) {
      this.coyoteTimer = 0.12;
      entity.jumpsLeft = 2;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    const jump1 = isKyoto ? -635 : -660;
    const jump2 = isKyoto ? -585 : -615;
    if (this.jumpBuffer > 0) {
      this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
      if (this.coyoteTimer > 0) {
        entity.vy = jump1;
        entity.onGround = false;
        this.coyoteTimer = 0;
        this.jumpBuffer = 0;
        entity.jumpsLeft = 1;
        entity.squashX = 0.88;
        entity.squashY = 1.12;
        this._spawnDust(entity.x, entity.y, 7);
        this.sound.jump();
      } else if (entity.jumpsLeft > 0) {
        entity.vy = jump2;
        entity.jumpsLeft -= 1;
        this.jumpBuffer = 0;
        entity.squashX = 0.9;
        entity.squashY = 1.1;
        this._spawnDust(entity.x, entity.y - 10, 8);
        this.sound.doubleJump();
      }
    }

    this._applyGravityAndLanding(entity, dt, true);
  }

  _stepCompanionAI(ai, leader, followOffset, isKyoto, dt) {
    let targetX = leader.x - leader.facing * followOffset;
    let maxSpeed = Math.max(isKyoto ? 365 : 320, Math.abs(leader.vx) + 95);

    if (isKyoto && ai.state === "fetch" && this.thrownBall) {
      targetX = this.thrownBall.x;
      maxSpeed = 640;
    } else if (isKyoto && ai.state === "return") {
      targetX = leader.x + leader.facing * 44;
      maxSpeed = 550;
      if (Math.abs(ai.x - leader.x) < 58) {
        ai.state = "follow";
      }
    } else if (isKyoto && this.zoomiesTimer > 0) {
      targetX = leader.x + leader.facing * 82;
      maxSpeed = 590;
    } else if (!isKyoto && this.zoomiesTimer > 0) {
      targetX = leader.x - leader.facing * 88;
      maxSpeed = 520;
    }

    const dx = targetX - ai.x;
    if (Math.abs(dx) > 10) {
      ai.facing = Math.sign(dx);
      const desiredVx = Math.sign(dx) * Math.min(maxSpeed, Math.abs(dx) * 7.5);
      ai.vx += (desiredVx - ai.vx) * 11 * dt;
    } else {
      ai.vx *= Math.pow(0.05, dt);
      if (Math.abs(ai.vx) < 8) ai.vx = 0;
      ai.facing = leader.facing;
    }

    if (ai.onGround) {
      const aheadHydrant = this.hazards.find(
        (h) => !h.booped && Math.abs(h.x - (ai.x + ai.facing * 68)) < 48
      );
      if (aheadHydrant || (leader.y < ai.y - 75 && Math.random() < 0.08)) {
        ai.vy = isKyoto ? -590 : -620;
        ai.onGround = false;
        this._spawnDust(ai.x, ai.y, 4);
      }
    }

    this._applyGravityAndLanding(ai, dt, true);
  }

  _updateCharacterAnimTimers(entity, isKyoto, dt) {
    entity.squashX += (1 - entity.squashX) * 14 * dt;
    entity.squashY += (1 - entity.squashY) * 14 * dt;

    if (Math.abs(entity.vx) > 22 && entity.onGround) {
      const fps = isKyoto ? 18 + Math.abs(entity.vx) / 35 : 16 + Math.abs(entity.vx) / 38;
      entity.runPhase += dt * fps;
      entity.idleTime = 0;
    } else {
      entity.idleTime += dt;
    }

    const next = isKyoto ? this._resolveKyotoPose() : this._resolveHeroPose();
    if (entity.pose && entity.animKey !== next.animKey) {
      entity.prevPose = entity.pose;
      entity.blendTimer = BLEND_DURATION;
    }
    entity.animKey = next.animKey;
    entity.pose = next.pose;
    if (entity.blendTimer > 0) {
      entity.blendTimer = Math.max(0, entity.blendTimer - dt);
    }

    this._recordTrail(entity, next.pose);
  }

  _step(dt) {
    this.worldTime += dt;
    if (this.fetchCooldown > 0) this.fetchCooldown = Math.max(0, this.fetchCooldown - dt);
    if (this.switchIndicatorTimer > 0) {
      this.switchIndicatorTimer = Math.max(0, this.switchIndicatorTimer - dt);
    }
    if (this.shakeTimer > 0) this.shakeTimer = Math.max(0, this.shakeTimer - dt);

    for (const ent of [this.hero, this.kyoto]) {
      if (ent.landingTimer > 0) ent.landingTimer = Math.max(0, ent.landingTimer - dt);
      if (ent.invulnTimer > 0) ent.invulnTimer = Math.max(0, ent.invulnTimer - dt);
      if (ent.hurtTimer > 0) ent.hurtTimer = Math.max(0, ent.hurtTimer - dt);
    }
    if (this.kyoto.dashTimer > 0) this.kyoto.dashTimer = Math.max(0, this.kyoto.dashTimer - dt);
    if (this.kyoto.barkCooldown > 0) {
      this.kyoto.barkCooldown = Math.max(0, this.kyoto.barkCooldown - dt);
    }

    if (this.hero.throwTimer > 0) {
      this.hero.throwTimer = Math.max(0, this.hero.throwTimer - dt);
      const elapsedFrac = 1 - this.hero.throwTimer / this.throwDuration;
      if (this.hero.ballPending && elapsedFrac >= this.throwReleaseFrac) {
        this.hero.ballPending = false;
        this._spawnThrownBall();
      }
    }

    if (this.comboTimer > 0) {
      this.comboTimer -= dt;
      if (this.comboTimer <= 0) this.combo = 1;
    }
    if (this.zoomiesTimer > 0) {
      this.zoomiesTimer = Math.max(0, this.zoomiesTimer - dt);
    }

    // Update thrown tennis ball physics
    if (this.thrownBall) {
      const b = this.thrownBall;
      b.age += dt;
      b.vy += 1250 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.rot += b.vx * 0.015 * dt;
      const bgY = this.groundY(b.x) - 14;
      if (b.y >= bgY) {
        b.y = bgY;
        b.vy = -Math.abs(b.vy) * 0.56;
        b.vx *= 0.78;
        b.bounces += 1;
        if (Math.abs(b.vy) < 70) b.vy = 0;
      }
      if (b.age > 4.5 || b.x > this.cameraX + LOGICAL_W + 240) {
        this.thrownBall = null;
        this.kyoto.state = "follow";
      }
    }

    // Step player & companion AI based on activePlayer
    if (this.activePlayer === "pascal") {
      this._stepControlled(this.hero, false, dt);
      this._stepCompanionAI(this.kyoto, this.hero, 78, true, dt);
    } else {
      this._stepControlled(this.kyoto, true, dt);
      this._stepCompanionAI(this.hero, this.kyoto, 84, false, dt);
    }

    // Check Kyoto catching thrown ball (works in both AI fetch and player-controlled Kyoto!)
    if (this.thrownBall) {
      if (Math.hypot(this.kyoto.x - this.thrownBall.x, this.kyoto.y - 28 - this.thrownBall.y) < 48) {
        this.thrownBall = null;
        this.kyoto.state = this.activePlayer === "pascal" ? "return" : "follow";
        this.fetchedCount += 1;
        this._awardPoints(150, this.kyoto.x, this.kyoto.y - 72, "GOOD BOY, KYOTO! +150", "#F6C945");
        this._spawnSparkles(this.kyoto.x, this.kyoto.y - 28, 12, "#D9ED3E");
        this.sound.tennisBall();
      }
    }

    if (this.zoomiesTimer > 0 && this.kyoto.onGround && Math.abs(this.kyoto.vx) > 100) {
      this.kyoto.pawTimer -= dt;
      if (this.kyoto.pawTimer <= 0) {
        this.kyoto.pawTimer = 0.08;
        this._spawnSparkles(this.kyoto.x - this.kyoto.facing * 20, this.kyoto.y - 8, 2, "#F6C945");
      }
    }

    this._updateCharacterAnimTimers(this.hero, false, dt);
    this._updateCharacterAnimTimers(this.kyoto, true, dt);

    // Smooth camera tracking active controlled character
    const active = this._activeEntity();
    const lookAhead = active.facing * 45;
    const targetCam = Math.max(0, active.x - LOGICAL_W * 0.34 + lookAhead * 0.25);
    this.cameraX += (targetCam - this.cameraX) * 6.5 * dt;

    this._populateWorld(this.cameraX + LOGICAL_W + 900);
    this._stepCollectibles();
    this._stepHazards(dt);

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 260 * dt;
      p.life -= dt;
      if (p.life <= 0) this.particles.splice(i, 1);
    }
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const pop = this.popups[i];
      pop.y += pop.vy * dt;
      pop.life -= dt;
      if (pop.life <= 0) this.popups.splice(i, 1);
    }

    const meters = Math.floor(active.x / PX_PER_METER);
    if (meters > this.maxDistanceM) this.maxDistanceM = meters;

    if (!this.endlessMode && !this.victoryTriggered && this.maxDistanceM >= GOAL_METERS) {
      this.victoryTriggered = true;
      this.ended = true;
      this.paused = true;
      this.sound.victory();
      this.callbacks.onGameEnd?.({
        won: true,
        score: this.score,
        distanceM: this.maxDistanceM,
        fetched: this.fetchedCount,
      });
    }

    this._syncHud();
  }

  _recordTrail(entity, pose) {
    if (this.zoomiesTimer > 0 && Math.abs(entity.vx) > 80) {
      if (Math.floor(this.worldTime * 60) % 2 === 0) {
        entity.trail.push({
          x: entity.x,
          y: entity.y,
          facing: entity.facing,
          pose,
          life: 0.22,
        });
      }
    }
    for (let i = entity.trail.length - 1; i >= 0; i--) {
      entity.trail[i].life -= this.fixedDt;
      if (entity.trail[i].life <= 0) entity.trail.splice(i, 1);
    }
  }

  _awardPoints(base, x, y, label, color) {
    const pts = Math.round(base * this.combo);
    this.score += pts;
    this.combo = Math.min(4, this.combo + 0.25);
    this.comboTimer = 2.6;
    this._addPopup(x, y, label || `+${pts}`, color);
  }

  _stepCollectibles() {
    for (const c of this.collectibles) {
      if (c.collected) continue;
      c.y = c.baseY + Math.sin(this.worldTime * 3.5 + c.bobOffset) * 7;

      const heroHit =
        Math.abs(this.hero.x - c.x) < 48 && Math.abs(this.hero.y - 52 - c.y) < 58;
      const kyotoHit =
        (this.activePlayer === "kyoto" || this.kyoto.state !== "follow" || this.zoomiesTimer > 0) &&
        Math.abs(this.kyoto.x - c.x) < 46 &&
        Math.abs(this.kyoto.y - 30 - c.y) < 46;

      if (heroHit || kyotoHit) {
        c.collected = true;
        if (kyotoHit && !heroHit && this.activePlayer === "pascal") this.fetchedCount += 1;

        if (c.type === "tennis_ball") {
          this.fetchCooldown = 0;
          this._awardPoints(100, c.x, c.y - 16, "+100", "#D9ED3E");
          this._spawnSparkles(c.x, c.y, 10, "#D9ED3E");
          this.sound.tennisBall();
        } else if (c.type === "sourdough") {
          if (this.hearts < this.maxHearts) this.hearts += 1;
          this._awardPoints(250, c.x, c.y - 18, "SOURDOUGH! +250", "#F4B942");
          this._spawnSparkles(c.x, c.y, 14, "#F4B942");
          this.sound.sourdough();
        } else if (c.type === "cable_car_bell") {
          this.zoomiesCharge = Math.min(100, this.zoomiesCharge + 34);
          this._awardPoints(500, c.x, c.y - 20, "DING-DING! +500", "#FF9F43");
          this._spawnSparkles(c.x, c.y, 16, "#FF9F43");
          this.sound.cableCarBell();
          if (this.zoomiesCharge >= 100 && this.zoomiesTimer <= 0) {
            const active = this._activeEntity();
            this._addPopup(active.x, active.y - 140, "PRESS Z: GOLDEN ZOOMIES!", "#F6C945");
          }
        }
      }
    }
  }

  _stepHazards(dt) {
    const active = this._activeEntity();
    const isKyotoActive = this.activePlayer === "kyoto";
    const activeHalfH = isKyotoActive ? 32 : 58;

    for (const h of this.hazards) {
      if (h.booped) continue;
      if (this.zoomiesTimer > 0 && Math.abs(this.kyoto.x - h.x) < 55) {
        h.booped = true;
        this._awardPoints(150, h.x, h.y - 60, "ZOOMIE BOOP! +150", "#F6C945");
        this._spawnSparkles(h.x, h.y - 30, 12, "#F6C945");
        this.sound.bark();
        continue;
      }

      if (
        active.invulnTimer <= 0 &&
        this.zoomiesTimer <= 0 &&
        !(isKyotoActive && this.kyoto.dashTimer > 0) &&
        Math.abs(active.x - h.x) < 26 &&
        active.y > h.y - 38
      ) {
        this._damageActive(h.x, h.y - 36);
      }
    }

    for (const g of this.gulls) {
      if (!g.active) continue;
      if (g.x < this.cameraX + LOGICAL_W + 180) {
        g.x += g.vx * dt;
        g.y = g.baseY + Math.sin(this.worldTime * 4.2 + g.phase) * 28;
      }
      if (g.x < this.cameraX - 160) {
        g.active = false;
        continue;
      }

      if (this.zoomiesTimer > 0 && Math.hypot(this.kyoto.x - g.x, this.kyoto.y - 30 - g.y) < 58) {
        g.active = false;
        this._awardPoints(200, g.x, g.y, "GULL DODGED! +200", "#F6C945");
        this._spawnSparkles(g.x, g.y, 10, "#FFFFFF");
        continue;
      }

      if (
        active.invulnTimer <= 0 &&
        this.zoomiesTimer <= 0 &&
        !(isKyotoActive && this.kyoto.dashTimer > 0) &&
        Math.abs(active.x - g.x) < 34 &&
        Math.abs(active.y - activeHalfH - g.y) < 38
      ) {
        this._damageActive(g.x, g.y);
      }
    }
  }

  _damageActive(hx, hy) {
    const active = this._activeEntity();
    this.hearts -= 1;
    this.combo = 1;
    active.invulnTimer = 1.6;
    active.hurtTimer = 0.28;
    active.vy = -420;
    active.vx = -200;
    this.shakeTimer = 0.24;
    this.shakeMag = 7;
    this.sound.hurt();
    this._spawnSparkles(hx, hy, 12, "#C0362C");
    this._addPopup(active.x, active.y - 115, "OUCH!", "#FF6B6B");

    if (this.hearts <= 0) {
      this.ended = true;
      this.paused = true;
      this.callbacks.onGameEnd?.({
        won: false,
        score: this.score,
        distanceM: this.maxDistanceM,
        fetched: this.fetchedCount,
      });
    }
  }

  _poseFromAnim(name, frameIdx, drawSize, isKyoto = false) {
    const meta = this.assets.animManifest[name];
    const sheet = this.assets.anims[name];
    const frames = meta?.frames || 1;
    return {
      animKey: name,
      pose: {
        sheet,
        cols: meta?.cols || 6,
        cellSize: meta?.cellSize || 320,
        baselineNormY: meta?.baselineNormY || 300 / 320,
        frame: ((frameIdx % frames) + frames) % frames,
        drawSize,
        isKyoto,
      },
    };
  }

  _resolveHeroPose() {
    const h = this.hero;
    const m = this.assets.animManifest;

    if (this.victoryTriggered && !this.endlessMode) {
      return {
        animKey: "hero_victory",
        pose: {
          sheet: this.assets.sprites.hero_action,
          cols: 4,
          cellSize: 320,
          baselineNormY: 304 / 320,
          frame: 7,
          drawSize: 212,
          isKyoto: false,
        },
      };
    }
    if (h.hurtTimer > 0) {
      return {
        animKey: "hero_hurt",
        pose: {
          sheet: this.assets.sprites.hero_action,
          cols: 4,
          cellSize: 320,
          baselineNormY: 304 / 320,
          frame: 6,
          drawSize: 212,
          isKyoto: false,
        },
      };
    }
    if (h.throwTimer > 0) {
      const meta = m.hero_throw;
      const frac = 1 - h.throwTimer / this.throwDuration;
      const f = Math.min(meta.frames - 1, Math.floor(frac * meta.frames));
      return this._poseFromAnim("hero_throw", f, 268, false);
    }
    if (!h.onGround) {
      const meta = m.hero_jump;
      const arcFrames = Math.max(1, meta.frames - 3);
      const t = Math.max(0, Math.min(1, (h.vy + 660) / 1320));
      const f = Math.min(meta.frames - 3, 2 + Math.floor(t * (arcFrames - 1)));
      return this._poseFromAnim("hero_jump", f, 268, false);
    }
    if (h.landingTimer > 0) {
      const meta = m.hero_jump;
      const f = h.landingTimer > 0.07 ? meta.frames - 2 : meta.frames - 1;
      return this._poseFromAnim("hero_jump", Math.max(0, f), 268, false);
    }
    if (h.skidding) {
      const f = Math.floor(this.worldTime * 12) % 2 === 0 ? 4 : 5;
      return {
        animKey: "hero_skid",
        pose: {
          sheet: this.assets.sprites.hero_action,
          cols: 4,
          cellSize: 320,
          baselineNormY: 304 / 320,
          frame: f,
          drawSize: 212,
          isKyoto: false,
        },
      };
    }
    if (Math.abs(h.vx) > 20) {
      return this._poseFromAnim("hero_run", Math.floor(h.runPhase), 268, false);
    }
    const idleFps = m.hero_idle?.fps || 20;
    return this._poseFromAnim("hero_idle", Math.floor(h.idleTime * idleFps), 268, false);
  }

  _resolveKyotoPose() {
    const k = this.kyoto;
    const m = this.assets.animManifest;
    const isSuper = this.zoomiesTimer > 0;

    if (!k.onGround) {
      if (isSuper && this.assets.sprites.kyoto_super_jump) {
        const f = k.vy < -320 ? 1 : k.vy <= 180 ? 2 : 3;
        return {
          animKey: "kyoto_super_jump",
          pose: {
            sheet: this.assets.sprites.kyoto_super_jump,
            cols: 4,
            cellSize: 320,
            baselineNormY: 304 / 320,
            frame: f,
            drawSize: 112,
            isKyoto: true,
          },
        };
      }
      const meta = m.kyoto_jump;
      const arcFrames = Math.max(1, meta.frames - 3);
      const t = Math.max(0, Math.min(1, (k.vy + 590) / 1180));
      const f = Math.min(meta.frames - 3, 2 + Math.floor(t * (arcFrames - 1)));
      return this._poseFromAnim("kyoto_jump", f, 142, true);
    }
    if (k.landingTimer > 0) {
      const meta = m.kyoto_jump;
      const f = k.landingTimer > 0.07 ? meta.frames - 2 : meta.frames - 1;
      return this._poseFromAnim("kyoto_jump", Math.max(0, f), 142, true);
    }
    if (Math.abs(k.vx) > 25) {
      const animName = isSuper ? "kyoto_super_run" : "kyoto_run";
      return this._poseFromAnim(animName, Math.floor(k.runPhase), 154, true);
    }
    const idleFps = m.kyoto_idle?.fps || 20;
    return this._poseFromAnim("kyoto_idle", Math.floor(k.idleTime * idleFps), 136, true);
  }

  _currentZone() {
    const m = Math.floor(this._activeEntity().x / PX_PER_METER);
    let zone = ZONES[0];
    for (const z of ZONES) {
      if (m >= z.startM) zone = z;
    }
    return zone;
  }

  _syncHud() {
    const m = Math.floor(this._activeEntity().x / PX_PER_METER);
    const zone = this._currentZone();
    this.callbacks.onHudUpdate?.({
      hearts: this.hearts,
      maxHearts: this.maxHearts,
      score: this.score,
      combo: this.combo,
      distanceM: m,
      goalM: GOAL_METERS,
      endlessMode: this.endlessMode,
      zoneName: zone.name,
      zoomiesCharge: Math.round(this.zoomiesCharge),
      zoomiesActive: this.zoomiesTimer > 0,
      zoomiesTimeLeft: this.zoomiesTimer,
      activePlayer: this.activePlayer,
    });
  }

  _drawParallaxLayer(img, speed) {
    if (!img) return;
    const scale = LOGICAL_H / img.height;
    const tileW = img.width * scale;
    const rawShift = this.cameraX * speed;
    const firstTile = Math.floor(rawShift / tileW);
    const offset = -(rawShift - firstTile * tileW);

    for (let t = 0; t <= Math.ceil(LOGICAL_W / tileW) + 1; t++) {
      const idx = firstTile + t;
      const drawX = offset + t * tileW;
      this.ctx.save();
      if (idx % 2 !== 0) {
        this.ctx.translate(drawX + tileW, 0);
        this.ctx.scale(-1, 1);
        this.ctx.drawImage(img, 0, 0, tileW + 1, LOGICAL_H);
      } else {
        this.ctx.drawImage(img, drawX, 0, tileW + 1, LOGICAL_H);
      }
      this.ctx.restore();
    }
  }

  _drawAtmosphericFog() {
    const ctx = this.ctx;
    const bands = [
      { y: 315, speed: 18, alpha: 0.12, amp: 14 },
      { y: 365, speed: 29, alpha: 0.09, amp: 10 },
    ];
    for (const b of bands) {
      ctx.save();
      ctx.fillStyle = `rgba(245, 239, 230, ${b.alpha})`;
      for (let i = -1; i < 5; i++) {
        const cx = ((i * 380 - this.cameraX * 0.25 - this.worldTime * b.speed) % 1900 + 1900) % 1900 - 250;
        const cy = b.y + Math.sin(this.worldTime * 0.6 + i) * b.amp;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 220, 26, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawGround() {
    const ctx = this.ctx;
    const step = 24;
    ctx.beginPath();
    ctx.moveTo(0, LOGICAL_H);
    for (let sx = 0; sx <= LOGICAL_W + step; sx += step) {
      ctx.lineTo(sx, this.groundY(this.cameraX + sx));
    }
    ctx.lineTo(LOGICAL_W + step, LOGICAL_H);
    ctx.closePath();

    const grad = ctx.createLinearGradient(0, BASE_GROUND_Y - 30, 0, LOGICAL_H);
    grad.addColorStop(0, "#D9A973");
    grad.addColorStop(0.18, "#8C6345");
    grad.addColorStop(1, "#3A2D28");
    ctx.fillStyle = grad;
    ctx.fill();

    const plankStep = 96;
    const firstPlank = Math.floor(this.cameraX / plankStep) * plankStep;
    ctx.strokeStyle = "rgba(58, 45, 40, 0.32)";
    ctx.lineWidth = 2;
    for (let wx = firstPlank; wx < this.cameraX + LOGICAL_W + plankStep; wx += plankStep) {
      const sx = wx - this.cameraX;
      const gy = this.groundY(wx);
      ctx.beginPath();
      ctx.moveTo(sx, gy + 4);
      ctx.lineTo(sx - 18, LOGICAL_H);
      ctx.stroke();

      ctx.fillStyle = "#5B7B4A";
      ctx.beginPath();
      ctx.moveTo(sx + 24, gy + 2);
      ctx.lineTo(sx + 21, gy - 7);
      ctx.lineTo(sx + 27, gy + 2);
      ctx.lineTo(sx + 30, gy - 9);
      ctx.lineTo(sx + 33, gy + 2);
      ctx.fill();
    }

    ctx.beginPath();
    for (let sx = 0; sx <= LOGICAL_W + step; sx += step) {
      const gy = this.groundY(this.cameraX + sx);
      if (sx === 0) ctx.moveTo(sx, gy);
      else ctx.lineTo(sx, gy);
    }
    ctx.strokeStyle = "#F5EFE6";
    ctx.lineWidth = 4;
    ctx.stroke();
  }

  _drawShadow(pose, worldX, worldY) {
    const ctx = this.ctx;
    const screenX = worldX - this.cameraX;
    const gY = this.groundY(worldX);
    const heightAbove = Math.max(0, gY - worldY);
    const shadowScale = Math.max(0.35, 1 - heightAbove / 260);
    const shadowRx = pose.drawSize * (pose.isKyoto ? 0.28 : 0.16);
    ctx.fillStyle = `rgba(18, 22, 34, ${0.28 * shadowScale})`;
    ctx.beginPath();
    ctx.ellipse(screenX, gY + 4, shadowRx * shadowScale, 6.5 * shadowScale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  _drawPose(pose, worldX, worldY, facing, squashX = 1, squashY = 1, alpha = 1) {
    if (!pose || !pose.sheet || alpha <= 0.01) return;
    const ctx = this.ctx;
    const { sheet, cols, cellSize, baselineNormY, frame, drawSize } = pose;
    const col = frame % cols;
    const row = Math.floor(frame / cols);
    const sx = col * cellSize;
    const sy = row * cellSize;
    const screenX = worldX - this.cameraX;
    const baselineOffset = drawSize * baselineNormY;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(screenX, worldY);
    ctx.scale(facing * squashX, squashY);
    ctx.drawImage(
      sheet,
      sx,
      sy,
      cellSize,
      cellSize,
      -drawSize / 2,
      -baselineOffset,
      drawSize,
      drawSize
    );
    ctx.restore();
  }

  _drawCharacter(entity, isKyoto, baseAlpha = 1) {
    const poseObj = entity.pose || (isKyoto ? this._resolveKyotoPose().pose : this._resolveHeroPose().pose);
    this._drawShadow(poseObj, entity.x, entity.y);

    if (entity.blendTimer > 0 && entity.prevPose) {
      const outWeight = entity.blendTimer / BLEND_DURATION;
      const inWeight = 1 - outWeight;
      this._drawPose(entity.prevPose, entity.x, entity.y, entity.facing, entity.squashX, entity.squashY, baseAlpha * outWeight);
      this._drawPose(poseObj, entity.x, entity.y, entity.facing, entity.squashX, entity.squashY, baseAlpha * inWeight);
    } else {
      this._drawPose(poseObj, entity.x, entity.y, entity.facing, entity.squashX, entity.squashY, baseAlpha);
    }
  }

  _render() {
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, LOGICAL_W, LOGICAL_H);

    ctx.save();
    if (this.shakeTimer > 0) {
      const ox = (Math.random() - 0.5) * this.shakeMag * 2;
      const oy = (Math.random() - 0.5) * this.shakeMag * 2;
      ctx.translate(ox, oy);
    }

    // 1. Decomposed NB3 Parallax Layers + Sunbeam Glow + Drifting Bay Fog
    const layers = this.assets.layers || [];
    if (layers[0]) this._drawParallaxLayer(layers[0], this.parallaxSpeeds[0]);

    const sunGrad = ctx.createRadialGradient(LOGICAL_W * 0.58, 210, 20, LOGICAL_W * 0.58, 210, 420);
    sunGrad.addColorStop(0, "rgba(255, 226, 155, 0.28)");
    sunGrad.addColorStop(1, "rgba(255, 226, 155, 0.0)");
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    if (layers[1]) this._drawParallaxLayer(layers[1], this.parallaxSpeeds[1]);
    this._drawAtmosphericFog();
    for (let i = 2; i < layers.length; i++) {
      this._drawParallaxLayer(layers[i], this.parallaxSpeeds[i] ?? 0.72);
    }

    const zone = this._currentZone();
    if (zone.tint) {
      ctx.fillStyle = zone.tint;
      ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);
    }

    // 2. Ground promenade
    this._drawGround();

    // 3. Elevated wooden boardwalk platforms
    for (const plat of this.platforms) {
      const px = plat.x - this.cameraX;
      if (px + plat.w < -40 || px > LOGICAL_W + 40) continue;
      ctx.fillStyle = "#5C3D2E";
      ctx.beginPath();
      ctx.roundRect(px, plat.y, plat.w, plat.h, 8);
      ctx.fill();
      ctx.fillStyle = "#C0362C";
      ctx.fillRect(px + 6, plat.y, plat.w - 12, 5);
    }

    // 4. Golden Gate Finish Banner at 3,000m
    if (!this.endlessMode) {
      const goalX = GOAL_METERS * PX_PER_METER - this.cameraX;
      if (goalX > -120 && goalX < LOGICAL_W + 160) {
        const gy = this.groundY(GOAL_METERS * PX_PER_METER);
        ctx.fillStyle = "#C0362C";
        ctx.fillRect(goalX - 6, gy - 210, 12, 210);
        ctx.fillStyle = "#F4B942";
        ctx.beginPath();
        ctx.roundRect(goalX + 6, gy - 205, 195, 58, 10);
        ctx.fill();
        ctx.fillStyle = "#1A2238";
        ctx.font = "bold 16px Inter, sans-serif";
        ctx.fillText("GOLDEN GATE", goalX + 22, gy - 178);
        ctx.font = "bold 13px Inter, sans-serif";
        ctx.fillText("OVERLOOK FINISH!", goalX + 22, gy - 158);
      }
    }

    // 5. Segmented NB3 Collectibles & Hydrant Hazards
    const props = this.assets.props;
    for (const c of this.collectibles) {
      if (c.collected) continue;
      const cx = c.x - this.cameraX;
      if (cx < -60 || cx > LOGICAL_W + 60) continue;
      const img = props[c.type];
      if (!img) continue;
      const size = c.type === "tennis_ball" ? 22 : 36;
      const haloR = size * 0.85;
      const haloColor =
        c.type === "tennis_ball"
          ? "rgba(217, 237, 62, 0.28)"
          : c.type === "cable_car_bell"
            ? "rgba(255, 159, 67, 0.28)"
            : "rgba(244, 185, 66, 0.25)";
      ctx.fillStyle = haloColor;
      ctx.beginPath();
      ctx.arc(cx, c.y, haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.drawImage(img, cx - size / 2, c.y - size / 2, size, size);
    }

    for (const h of this.hazards) {
      const hx = h.x - this.cameraX;
      if (hx < -80 || hx > LOGICAL_W + 80) continue;
      const img = props.fire_hydrant;
      if (!img) continue;
      ctx.save();
      if (h.booped) ctx.globalAlpha = 0.35;
      ctx.drawImage(img, hx - 22, h.y - 46, 44, 48);
      ctx.restore();
    }

    // 6. SF Seagulls
    for (const g of this.gulls) {
      if (!g.active) continue;
      const gx = g.x - this.cameraX;
      if (gx < -60 || gx > LOGICAL_W + 60) continue;
      const flap = Math.sin(this.worldTime * 15 + g.phase) * 9;
      ctx.save();
      ctx.translate(gx, g.y);
      ctx.fillStyle = "#FFFFFF";
      ctx.strokeStyle = "#1D3557";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(0, 0, 18, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(-4, -2);
      ctx.quadraticCurveTo(6, -18 + flap, 18, -8 + flap);
      ctx.stroke();
      ctx.fillStyle = "#F4B942";
      ctx.beginPath();
      ctx.moveTo(-18, -2);
      ctx.lineTo(-27, 2);
      ctx.lineTo(-17, 5);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    // 7. Thrown Tennis Ball
    if (this.thrownBall && props.tennis_ball) {
      const b = this.thrownBall;
      const bx = b.x - this.cameraX;
      ctx.save();
      ctx.translate(bx, b.y);
      ctx.rotate(b.rot);
      ctx.drawImage(props.tennis_ball, -7.5, -7.5, 15, 15);
      ctx.restore();
    }

    // 8. Golden Zoomies Trails + Kyoto + carried ball
    for (const t of this.kyoto.trail) {
      this._drawPose(t.pose, t.x, t.y, t.facing, 1, 1, t.life * 1.4);
    }
    const kyotoAlpha =
      this.kyoto.invulnTimer > 0 && Math.floor(this.worldTime * 14) % 2 === 0 ? 0.55 : 1;
    this._drawCharacter(this.kyoto, true, kyotoAlpha);
    if (this.kyoto.state === "return" && props.tennis_ball) {
      const mouthX = this.kyoto.x - this.cameraX + this.kyoto.facing * 40;
      const mouthY = this.kyoto.y - 48 + Math.sin(this.kyoto.runPhase * 0.45) * 2.5;
      ctx.drawImage(props.tennis_ball, mouthX - 6, mouthY - 6, 12, 12);
    }

    // 9. Golden Zoomies Trails + Pascal
    for (const t of this.hero.trail) {
      this._drawPose(t.pose, t.x, t.y, t.facing, 1, 1, t.life * 1.2);
    }
    const heroAlpha =
      this.hero.invulnTimer > 0 && Math.floor(this.worldTime * 14) % 2 === 0 ? 0.55 : 1;
    this._drawCharacter(this.hero, false, heroAlpha);

    // Active player indicator chevron after switching
    if (this.switchIndicatorTimer > 0 && !this.paused) {
      const active = this._activeEntity();
      const ix = active.x - this.cameraX;
      const iy = active.y - (this.activePlayer === "kyoto" ? 96 : 182) + Math.sin(this.worldTime * 8) * 4;
      ctx.save();
      ctx.globalAlpha = Math.min(1, this.switchIndicatorTimer * 1.5);
      ctx.fillStyle = this.activePlayer === "kyoto" ? "#F4B942" : "#C7D5C9";
      ctx.font = "800 12px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.strokeStyle = "#1A2238";
      ctx.lineWidth = 3;
      const label = this.activePlayer === "kyoto" ? "▼ KYOTO" : "▼ PASCAL";
      ctx.strokeText(label, ix, iy);
      ctx.fillText(label, ix, iy);
      ctx.restore();
    }

    // 10. Particles & Floating Popups
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x - this.cameraX, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    for (const pop of this.popups) {
      ctx.save();
      ctx.globalAlpha = Math.min(1, pop.life * 1.4);
      ctx.font = "800 18px Inter, sans-serif";
      ctx.textAlign = "center";
      ctx.lineWidth = 4;
      ctx.strokeStyle = "#1A2238";
      ctx.strokeText(pop.text, pop.x - this.cameraX, pop.y);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x - this.cameraX, pop.y);
      ctx.restore();
    }

    ctx.restore();
  }
}
