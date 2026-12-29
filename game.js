(() => {
  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  // UI elements
  const hud = document.getElementById("hud");
  const scoreVal = document.getElementById("score-val");
  const wasteVal = document.getElementById("waste-val");
  const timeVal = document.getElementById("time-val");
  const waveVal = document.getElementById("wave-val");
  const livesDisplay = document.getElementById("lives-display");
  const boostFill = document.getElementById("boost-fill");
  const comboBadge = document.getElementById("combo-badge");
  const tutorialBanner = document.getElementById("tutorial-banner");
  const tutorialStepEl = document.getElementById("tutorial-step");
  const tutorialTextEl = document.getElementById("tutorial-text");
  const muteBtn = document.getElementById("mute-btn");
  const hudRestartBtn = document.getElementById("hud-restart-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const selectL1Btn = document.getElementById("select-l1-btn");
  const selectL2Btn = document.getElementById("select-l2-btn");

  const startScreen = document.getElementById("start-screen");
  const pauseScreen = document.getElementById("pause-screen");
  const gameoverScreen = document.getElementById("gameover-screen");

  const startBtn = document.getElementById("start-btn");
  const resumeBtn = document.getElementById("resume-btn");
  const restartFromPauseBtn = document.getElementById("restart-from-pause-btn");
  const restartBtn = document.getElementById("restart-btn");

  const startHighscoreEl = document.getElementById("start-highscore");
  const finalScoreEl = document.getElementById("final-score");
  const finalHighscoreEl = document.getElementById("final-highscore");
  const finalWasteEl = document.getElementById("final-waste");
  const finalWaveEl = document.getElementById("final-wave");
  const endBadgeEl = document.getElementById("end-badge");
  const endTitleEl = document.getElementById("end-title");
  const endMessageEl = document.getElementById("end-message");

  // Audio (procedural Web Audio API)
  let audioCtx = null;
  let muted = false;

  function ensureAudio() {
    if (!audioCtx) {
      const AudioContextClass = window.AudioContext || window.webkitAudioContext;
      if (AudioContextClass) audioCtx = new AudioContextClass();
    }
    if (audioCtx && audioCtx.state === "suspended") {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, duration, type = "sine", gainVal = 0.08, endFreq = null) {
    if (muted || !audioCtx) return;
    const now = audioCtx.currentTime;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, now + duration);
    gain.gain.setValueAtTime(gainVal, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start(now);
    osc.stop(now + duration);
  }

  function playPickupSound(combo) {
    const base = 420 + Math.min(combo, 6) * 55;
    playTone(base, 0.14, "triangle", 0.09, base * 1.45);
  }

  function playHitSound() {
    playTone(170, 0.28, "sawtooth", 0.11, 70);
  }

  function playGameOverSound() {
    playTone(300, 0.22, "triangle", 0.09, 220);
    setTimeout(() => playTone(210, 0.38, "triangle", 0.09, 120), 180);
  }

  function playWinSound() {
    playTone(523, 0.14, "triangle", 0.09, 659);
    setTimeout(() => playTone(659, 0.16, "triangle", 0.09, 784), 140);
    setTimeout(() => playTone(784, 0.32, "triangle", 0.1, 1046), 300);
  }

  // Canvas sizing
  let width = window.innerWidth;
  let height = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);

  function resize() {
    width = window.innerWidth;
    height = window.innerHeight;
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = Math.floor(width * dpr);
    canvas.height = Math.floor(height * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }
  window.addEventListener("resize", resize);
  resize();

  // Persistent high score & progression
  const HIGHSCORE_KEY = "tidekeeper_highscore_v1";
  const L2_UNLOCKED_KEY = "tidekeeper_l2_unlocked_v1";
  let highScore = Number(localStorage.getItem(HIGHSCORE_KEY) || 0);
  let level2Unlocked = localStorage.getItem(L2_UNLOCKED_KEY) === "1";
  startHighscoreEl.textContent = String(highScore);

  // Game state
  let state = "menu"; // menu | playing | paused | gameover
  let score = 0;
  let collectedCount = 0;
  let wave = 1;
  let lives = 3;
  const ROUND_DURATION = 90;
  let timeRemaining = ROUND_DURATION;
  let tutorialStep = 1; // 1: L1 Step 1, 2: L1 Step 2, 3: L2 dual targets, 0: done
  let selectedLevel = 1;
  let tutorialCollected = 0;
  let l2Bottles = 0;
  let l2Barrels = 0;
  const L2_BOTTLE_GOAL = 4;
  const L2_BARREL_GOAL = 3;
  let combo = 0;
  let comboTimer = 0;
  let elapsed = 0;
  let shakeTime = 0;
  let shakeMag = 0;
  let spawnWasteTimer = 0;
  let spawnWildTimer = 0;

  // Input
  const keys = new Set();
  const pointer = { active: false, x: width / 2, y: height / 2 };

  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"].includes(code)) {
      e.preventDefault();
    }
    keys.add(code);
    if (code === "KeyP" && (state === "playing" || state === "paused")) {
      togglePause();
    }
    if (code === "Enter" && (state === "menu" || state === "gameover")) {
      startGame();
    }
  });

  window.addEventListener("keyup", (e) => {
    keys.delete(e.code);
  });

  // Prevent stuck keys if user switches tabs or loses window focus
  window.addEventListener("blur", () => {
    keys.clear();
    pointer.active = false;
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) {
      keys.clear();
      pointer.active = false;
    }
  });

  canvas.addEventListener("pointerdown", (e) => {
    if (state !== "playing") return;
    pointer.active = true;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  });

  canvas.addEventListener("pointermove", (e) => {
    if (!pointer.active) return;
    pointer.x = e.clientX;
    pointer.y = e.clientY;
  });

  window.addEventListener("pointerup", () => {
    pointer.active = false;
  });

  // Entities
  const player = {
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    angle: -Math.PI / 2,
    radius: 22,
    boost: 100,
    boosting: false,
    invuln: 0,
    obstaclePenaltyCd: 0,
    wakeTimer: 0,
  };

  let wastes = [];
  let wildlife = [];
  let obstacles = [];
  let particles = [];
  let wakeRings = [];
  let popups = [];
  let bubbles = [];

  function spawnObstacles(count = 3, speedMult = 1) {
    obstacles = [];
    const kinds = ["rock", "coral", "barrier"];
    const targetCount = count;
    let attempts = 0;

    while (obstacles.length < targetCount && attempts < 140) {
      attempts += 1;
      const kind = kinds[obstacles.length % kinds.length];
      const radius = kind === "barrier" ? 28 : kind === "coral" ? 26 : 24;
      const x = 90 + Math.random() * Math.max(120, width - 180);
      const y = 130 + Math.random() * Math.max(120, height - 220);

      // Keep clear of player spawn
      if (Math.hypot(x - player.x, y - player.y) < 130) continue;

      // Keep clear of other obstacles
      const overlaps = obstacles.some((o) => Math.hypot(x - o.x, y - o.y) < radius + o.radius + 70);
      if (overlaps) continue;

      obstacles.push({
        kind,
        x,
        y,
        radius,
        angle: kind === "barrier" ? (Math.random() - 0.5) * 0.6 : 0,
        seed: Math.random() * Math.PI * 2,
        vx: kind === "barrier" ? (Math.random() - 0.5) * 70 * speedMult : 0,
        vy: kind === "barrier" ? (Math.random() - 0.5) * 50 * speedMult : 0,
        isDynamic: kind === "barrier",
      });
    }
  }

  const WASTE_TYPES = [
    { kind: "bottle", points: 10, radius: 16, weight: 38 },
    { kind: "bag", points: 15, radius: 17, weight: 26 },
    { kind: "net", points: 25, radius: 20, weight: 19 },
    { kind: "barrel", points: 40, radius: 19, weight: 12 },
    { kind: "crate", points: 60, radius: 19, weight: 5 },
  ];

  const WILD_TYPES = [
    { kind: "turtle", radius: 20, speed: 62 },
    { kind: "dolphin", radius: 22, speed: 105 },
    { kind: "jelly", radius: 18, speed: 44 },
    { kind: "ray", radius: 24, speed: 78 },
  ];

  function initBubbles() {
    bubbles = [];
    for (let i = 0; i < 36; i++) {
      bubbles.push({
        x: Math.random() * width,
        y: Math.random() * height,
        r: 1.5 + Math.random() * 3.5,
        speed: 12 + Math.random() * 20,
        alpha: 0.08 + Math.random() * 0.18,
      });
    }
  }
  initBubbles();

  function pickWasteType() {
    const total = WASTE_TYPES.reduce((s, t) => s + t.weight, 0);
    let r = Math.random() * total;
    for (const t of WASTE_TYPES) {
      if (r < t.weight) return t;
      r -= t.weight;
    }
    return WASTE_TYPES[0];
  }

  function spawnWaste() {
    const type = pickWasteType();
    const margin = 48;
    let x = margin + Math.random() * Math.max(100, width - margin * 2);
    let y = margin + Math.random() * Math.max(100, height - margin * 2);

    // Keep away from immediate boat spawn position and obstacles
    for (let attempt = 0; attempt < 10; attempt++) {
      const tooCloseToBoat = Math.hypot(x - player.x, y - player.y) < 110;
      const insideObstacle = obstacles.some((o) => Math.hypot(x - o.x, y - o.y) < o.radius + type.radius + 14);
      if (!tooCloseToBoat && !insideObstacle) break;
      x = margin + Math.random() * Math.max(100, width - margin * 2);
      y = margin + Math.random() * Math.max(100, height - margin * 2);
    }

    wastes.push({
      ...type,
      x,
      y,
      vx: (Math.random() - 0.5) * (18 + wave * 2),
      vy: 6 + Math.random() * (14 + wave * 2),
      rot: Math.random() * Math.PI * 2,
      rotSpeed: (Math.random() - 0.5) * 1.1,
      bobPhase: Math.random() * Math.PI * 2,
    });
  }

  function spawnWildlife() {
    const type = WILD_TYPES[Math.floor(Math.random() * WILD_TYPES.length)];
    const edge = Math.floor(Math.random() * 4);
    const pad = 42;
    let x, y, tx, ty;

    if (edge === 0) {
      x = -pad;
      y = 70 + Math.random() * Math.max(120, height - 140);
      tx = width + pad;
      ty = 70 + Math.random() * Math.max(120, height - 140);
    } else if (edge === 1) {
      x = width + pad;
      y = 70 + Math.random() * Math.max(120, height - 140);
      tx = -pad;
      ty = 70 + Math.random() * Math.max(120, height - 140);
    } else if (edge === 2) {
      x = 70 + Math.random() * Math.max(120, width - 140);
      y = -pad;
      tx = 70 + Math.random() * Math.max(120, width - 140);
      ty = height + pad;
    } else {
      x = 70 + Math.random() * Math.max(120, width - 140);
      y = height + pad;
      tx = 70 + Math.random() * Math.max(120, width - 140);
      ty = -pad;
    }

    const angle = Math.atan2(ty - y, tx - x);
    const level1Slow = tutorialStep === 2 ? 0.65 : 1;
    const speedScale = level1Slow * (1 + Math.min(wave - 1, 8) * 0.08);
    wildlife.push({
      ...type,
      x,
      y,
      angle,
      speed: type.speed * speedScale,
      phase: Math.random() * Math.PI * 2,
      swayAmp: type.kind === "jelly" ? 38 : type.kind === "dolphin" ? 26 : 16,
      swayFreq: type.kind === "jelly" ? 1.8 : 2.6,
      turnTimer: 1.5 + Math.random() * 2.5,
      targetAngle: angle,
    });
  }

  function addParticles(x, y, color, count = 10, speed = 110) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const sp = 25 + Math.random() * speed;
      particles.push({
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        r: 2.5 + Math.random() * 4,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
        color,
      });
    }
  }

  function addPopup(x, y, text, color = "#6ee7b7") {
    popups.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  function formatTime(sec) {
    const s = Math.max(0, Math.ceil(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${m}:${String(rem).padStart(2, "0")}`;
  }

  function updateHUD() {
    scoreVal.textContent = String(score);
    wasteVal.textContent = String(collectedCount);
    timeVal.textContent = formatTime(timeRemaining);
    waveVal.textContent = String(wave);
    livesDisplay.textContent = "❤️".repeat(Math.max(0, lives)) + "🖤".repeat(Math.max(0, 3 - lives));
    boostFill.style.width = `${Math.max(0, Math.min(100, player.boost))}%`;

    if (combo >= 2 && comboTimer > 0) {
      comboBadge.textContent = `x${Math.min(combo, 5)}`;
      comboBadge.classList.remove("hidden");
    } else {
      comboBadge.classList.add("hidden");
    }

    if (state === "playing" && tutorialStep === 1) {
      tutorialBanner.classList.remove("hidden");
      tutorialStepEl.textContent = "LEVEL 1 • STEP 1 / 2";
      tutorialTextEl.textContent = `Collect 3 floating waste items (${tutorialCollected}/3) — steer around obstacles!`;
    } else if (state === "playing" && tutorialStep === 2) {
      tutorialBanner.classList.remove("hidden");
      tutorialStepEl.textContent = "LEVEL 1 • STEP 2 / 2";
      tutorialTextEl.textContent = `Avoid marine wildlife & collect 4 more waste items (${tutorialCollected}/4)`;
    } else if (state === "playing" && tutorialStep === 3) {
      tutorialBanner.classList.remove("hidden");
      tutorialStepEl.textContent = "LEVEL 2 • DUAL TARGETS";
      tutorialTextEl.textContent = `Bottles: ${l2Bottles}/${L2_BOTTLE_GOAL}  •  Oil Drums: ${l2Barrels}/${L2_BARREL_GOAL} — Avoid hazards!`;
    } else {
      tutorialBanner.classList.add("hidden");
    }
  }

  function resetGame() {
    score = 0;
    collectedCount = 0;
    wave = 1;
    lives = 3;
    timeRemaining = ROUND_DURATION;
    tutorialStep = selectedLevel === 2 && level2Unlocked ? 3 : 1;
    tutorialCollected = 0;
    l2Bottles = 0;
    l2Barrels = 0;
    combo = 0;
    comboTimer = 0;
    elapsed = 0;
    shakeTime = 0;
    shakeMag = 0;
    spawnWasteTimer = 0.6;
    spawnWildTimer = 1.6;

    player.x = width / 2;
    player.y = height / 2;
    player.vx = 0;
    player.vy = 0;
    player.angle = -Math.PI / 2;
    player.boost = 100;
    player.boosting = false;
    player.invuln = 0;
    player.obstaclePenaltyCd = 0;
    player.wakeTimer = 0;

    wastes = [];
    wildlife = [];
    obstacles = [];
    particles = [];
    wakeRings = [];
    popups = [];

    if (tutorialStep === 3) {
      spawnObstacles(5, 1.35);
      for (let i = 0; i < 10; i++) spawnWaste();
      spawnWildlife();
      spawnWildlife();
    } else {
      spawnObstacles(3, 1);
      for (let i = 0; i < 6; i++) spawnWaste();
      // Level 1 Step 1 starts with calm water (no wildlife until Step 2)
    }
    updateHUD();
  }

  function startGame() {
    ensureAudio();
    resetGame();
    state = "playing";
    hud.classList.remove("hidden");
    startScreen.classList.add("hidden");
    pauseScreen.classList.add("hidden");
    gameoverScreen.classList.add("hidden");
  }

  function togglePause() {
    if (state === "playing") {
      state = "paused";
      pauseScreen.classList.remove("hidden");
    } else if (state === "paused") {
      state = "playing";
      pauseScreen.classList.add("hidden");
    }
  }

  function endGame(didWin = false, reason = "time") {
    state = "gameover";
    if (didWin) {
      playWinSound();
      endBadgeEl.textContent = "VICTORY";
      endBadgeEl.classList.remove("danger");
      endTitleEl.textContent = "Ocean Restored!";
      endMessageEl.textContent = "You completed both Level 1 and Level 2 cleanup objectives while protecting marine life.";
    } else {
      playGameOverSound();
      endBadgeEl.textContent = "GAME OVER";
      endBadgeEl.classList.add("danger");
      endTitleEl.textContent = "Mission Failed";
      endMessageEl.textContent =
        reason === "health"
          ? "Your health reached zero. Avoid marine wildlife and try again!"
          : "Time ran out before the cleanup objective was complete.";
    }
    if (score > highScore) {
      highScore = score;
      localStorage.setItem(HIGHSCORE_KEY, String(highScore));
    }
    startHighscoreEl.textContent = String(highScore);
    finalScoreEl.textContent = String(score);
    finalHighscoreEl.textContent = String(highScore);
    finalWasteEl.textContent = String(collectedCount);
    finalWaveEl.textContent = String(wave);
    gameoverScreen.classList.remove("hidden");
  }

  function updateLevelButtons() {
    selectL1Btn.classList.toggle("active", selectedLevel === 1);
    selectL2Btn.classList.toggle("active", selectedLevel === 2);
    selectL2Btn.disabled = !level2Unlocked;
    selectL2Btn.textContent = level2Unlocked ? "Level 2 • Dual Targets" : "Level 2 • Dual Targets 🔒";
  }

  selectL1Btn.addEventListener("click", () => {
    selectedLevel = 1;
    updateLevelButtons();
  });

  selectL2Btn.addEventListener("click", () => {
    if (!level2Unlocked) return;
    selectedLevel = 2;
    updateLevelButtons();
  });

  updateLevelButtons();

  // UI Listeners
  startBtn.addEventListener("click", startGame);
  restartBtn.addEventListener("click", startGame);
  hudRestartBtn.addEventListener("click", startGame);
  restartFromPauseBtn.addEventListener("click", startGame);
  resumeBtn.addEventListener("click", togglePause);
  pauseBtn.addEventListener("click", togglePause);
  muteBtn.addEventListener("click", () => {
    muted = !muted;
    muteBtn.textContent = muted ? "🔇" : "🔊";
  });

  // Update simulation
  function update(dt) {
    elapsed += dt;

    // Background bubbles always drift
    for (const b of bubbles) {
      b.y -= b.speed * dt;
      b.x += Math.sin(elapsed * 0.8 + b.r) * 8 * dt;
      if (b.y < -10) {
        b.y = height + 10;
        b.x = Math.random() * width;
      }
    }

    if (state !== "playing") return;

    // Countdown timer
    timeRemaining -= dt;
    if (timeRemaining <= 0) {
      timeRemaining = 0;
      updateHUD();
      endGame(false, "time");
      return;
    }

    // Wave progression
    wave = 1 + Math.floor(score / 220);

    // Combo decay
    if (comboTimer > 0) {
      comboTimer -= dt;
      if (comboTimer <= 0) combo = 0;
    }

    // Screen shake decay
    if (shakeTime > 0) shakeTime -= dt;

    // Player movement input
    let ix = 0;
    let iy = 0;
    if (keys.has("KeyW") || keys.has("ArrowUp")) iy -= 1;
    if (keys.has("KeyS") || keys.has("ArrowDown")) iy += 1;
    if (keys.has("KeyA") || keys.has("ArrowLeft")) ix -= 1;
    if (keys.has("KeyD") || keys.has("ArrowRight")) ix += 1;

    if (ix === 0 && iy === 0 && pointer.active) {
      const dx = pointer.x - player.x;
      const dy = pointer.y - player.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 14) {
        ix = dx / dist;
        iy = dy / dist;
      }
    } else if (ix !== 0 || iy !== 0) {
      const len = Math.hypot(ix, iy);
      ix /= len;
      iy /= len;
    }

    const wantsBoost = (keys.has("Space") || keys.has("ShiftLeft") || keys.has("ShiftRight")) && player.boost > 2;
    player.boosting = wantsBoost && (ix !== 0 || iy !== 0);

    if (player.boosting) {
      player.boost = Math.max(0, player.boost - 42 * dt);
    } else {
      player.boost = Math.min(100, player.boost + 18 * dt);
    }

    const accel = player.boosting ? 1150 : 760;
    const maxSpeed = player.boosting ? 420 : 275;

    player.vx += ix * accel * dt;
    player.vy += iy * accel * dt;

    // Water drag
    const drag = Math.exp(-3.4 * dt);
    player.vx *= drag;
    player.vy *= drag;

    const speed = Math.hypot(player.vx, player.vy);
    if (speed > maxSpeed) {
      player.vx = (player.vx / speed) * maxSpeed;
      player.vy = (player.vy / speed) * maxSpeed;
    }

    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Keep inside ocean bounds
    const pad = 28;
    if (player.x < pad) { player.x = pad; player.vx *= -0.25; }
    if (player.x > width - pad) { player.x = width - pad; player.vx *= -0.25; }
    if (player.y < pad + 44) { player.y = pad + 44; player.vy *= -0.25; }
    if (player.y > height - pad) { player.y = height - pad; player.vy *= -0.25; }

    // Move dynamic floating barriers gently and bounce off edges
    for (const o of obstacles) {
      if (!o.isDynamic) continue;
      o.x += o.vx * dt;
      o.y += o.vy * dt;
      o.angle += 0.25 * dt;
      if (o.x < 60 || o.x > width - 60) o.vx *= -1;
      if (o.y < 100 || o.y > height - 60) o.vy *= -1;
    }

    // Solid collision against static & moving obstacles
    for (const o of obstacles) {
      const dx = player.x - o.x;
      const dy = player.y - o.y;
      const dist = Math.hypot(dx, dy);
      const minDist = player.radius + o.radius;
      if (dist > 0 && dist < minDist) {
        const nx = dx / dist;
        const ny = dy / dist;
        player.x = o.x + nx * minDist;
        player.y = o.y + ny * minDist;
        const dot = player.vx * nx + player.vy * ny;
        if (dot < 0) {
          player.vx -= 1.35 * dot * nx;
          player.vy -= 1.35 * dot * ny;
        }
        if (player.obstaclePenaltyCd <= 0) {
          player.obstaclePenaltyCd = 0.8;
          score = Math.max(0, score - 5);
          addPopup(player.x, player.y - 20, "-5", "#fdba74");
          playTone(130, 0.12, "square", 0.04, 90);
        }
      }
    }

    // Smooth boat rotation
    if (speed > 18) {
      const targetAngle = Math.atan2(player.vy, player.vx);
      let diff = targetAngle - player.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      player.angle += diff * Math.min(1, 10 * dt);
    }

    if (player.invuln > 0) player.invuln -= dt;
    if (player.obstaclePenaltyCd > 0) player.obstaclePenaltyCd -= dt;

    // Wake trail
    player.wakeTimer -= dt;
    if (speed > 25 && player.wakeTimer <= 0) {
      player.wakeTimer = player.boosting ? 0.045 : 0.085;
      wakeRings.push({
        x: player.x - Math.cos(player.angle) * 20,
        y: player.y - Math.sin(player.angle) * 20,
        r: player.boosting ? 10 : 7,
        life: 0.55,
        maxLife: 0.55,
      });
    }

    // Spawning
    spawnWasteTimer -= dt;
    const maxWaste = tutorialStep === 3 ? 20 : 14 + Math.min(wave, 6);
    if (spawnWasteTimer <= 0 && wastes.length < maxWaste) {
      spawnWaste();
      spawnWasteTimer = tutorialStep === 3 ? 0.55 : Math.max(0.65, 1.45 - wave * 0.08);
    }

    spawnWildTimer -= dt;
    const maxWild = tutorialStep === 1 ? 0 : tutorialStep === 2 ? 2 : tutorialStep === 3 ? 6 : Math.min(10, 3 + Math.floor(wave * 0.9));
    if (tutorialStep !== 1 && spawnWildTimer <= 0 && wildlife.length < maxWild) {
      spawnWildlife();
      spawnWildTimer = tutorialStep === 3 ? 1.5 : Math.max(1.1, 2.7 - wave * 0.16);
    }

    // Update waste & check collection
    for (let i = wastes.length - 1; i >= 0; i--) {
      const w = wastes[i];
      w.x += w.vx * dt;
      w.y += w.vy * dt;
      w.rot += w.rotSpeed * dt;
      w.bobPhase += dt * 2.4;

      // Wrap around horizontally, respawn if drifting off bottom
      if (w.x < -30) w.x = width + 25;
      if (w.x > width + 30) w.x = -25;
      if (w.y > height + 35) {
        w.y = -25;
        w.x = 40 + Math.random() * Math.max(100, width - 80);
      }

      // Prevent floating waste from overlapping obstacles
      for (const o of obstacles) {
        const dx = w.x - o.x;
        const dy = w.y - o.y;
        const dist = Math.hypot(dx, dy);
        const minDist = w.radius + o.radius + 4;
        if (dist > 0 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          w.x = o.x + nx * minDist;
          w.y = o.y + ny * minDist;
        }
      }

      const dist = Math.hypot(w.x - player.x, w.y - player.y);
      if (dist < w.radius + player.radius + 6) {
        combo += 1;
        comboTimer = 3.2;
        const mult = Math.min(combo, 5);
        const gained = w.points * mult;
        score += gained;
        collectedCount += 1;
        player.boost = Math.min(100, player.boost + (w.kind === "crate" ? 35 : 6));
        if (w.kind === "crate") {
          timeRemaining += 5;
          addParticles(w.x, w.y, "#fbbf24", 16, 150);
          addPopup(w.x, w.y - 10, `+${gained} • +5s BONUS!`, "#fbbf24");
        } else {
          addParticles(w.x, w.y, "#6ee7b7", 10, 120);
          addPopup(w.x, w.y - 10, `+${gained}${mult > 1 ? ` x${mult}` : ""}`, mult >= 3 ? "#fbbf24" : "#6ee7b7");
        }
        playPickupSound(combo);
        wastes.splice(i, 1);

        // Advance Level 1 -> Level 2 dual-target progression
        if (tutorialStep === 1) {
          tutorialCollected += 1;
          if (tutorialCollected >= 3) {
            tutorialStep = 2;
            tutorialCollected = 0;
            spawnWildlife();
            addPopup(player.x, player.y - 30, "STEP 2: AVOID WILDLIFE!", "#fbbf24");
          }
        } else if (tutorialStep === 2) {
          tutorialCollected += 1;
          if (tutorialCollected >= 4) {
            tutorialStep = 3;
            l2Bottles = 0;
            l2Barrels = 0;
            if (!level2Unlocked) {
              level2Unlocked = true;
              localStorage.setItem(L2_UNLOCKED_KEY, "1");
              updateLevelButtons();
            }
            score += 50;
            timeRemaining += 15;
            spawnObstacles(5, 1.35);
            for (let k = 0; k < 5; k++) spawnWaste();
            spawnWildlife();
            addPopup(player.x, player.y - 30, "LEVEL 2 UNLOCKED! +50 • +15s", "#38bdf8");
          }
        } else if (tutorialStep === 3) {
          if (w.kind === "bottle" && l2Bottles < L2_BOTTLE_GOAL) l2Bottles += 1;
          if (w.kind === "barrel" && l2Barrels < L2_BARREL_GOAL) l2Barrels += 1;
          if (l2Bottles >= L2_BOTTLE_GOAL && l2Barrels >= L2_BARREL_GOAL) {
            tutorialStep = 0;
            score += 100;
            updateHUD();
            endGame(true);
            return;
          }
        }
      }
    }

    // Update wildlife & check collision
    for (let i = wildlife.length - 1; i >= 0; i--) {
      const a = wildlife[i];
      a.phase += dt * a.swayFreq;

      // Occasional gentle heading shift for unpredictable but fair movement
      a.turnTimer -= dt;
      if (a.turnTimer <= 0) {
        a.turnTimer = 1.6 + Math.random() * 2.4;
        a.targetAngle = a.angle + (Math.random() - 0.5) * 0.9;
      }
      let diff = a.targetAngle - a.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      a.angle += diff * Math.min(1, 1.4 * dt);

      const perp = a.angle + Math.PI / 2;
      const sway = Math.cos(a.phase) * a.swayAmp;
      a.x += (Math.cos(a.angle) * a.speed + Math.cos(perp) * sway) * dt;
      a.y += (Math.sin(a.angle) * a.speed + Math.sin(perp) * sway) * dt;

      if (a.x < -80 || a.x > width + 80 || a.y < -80 || a.y > height + 80) {
        wildlife.splice(i, 1);
        continue;
      }

      // Prevent wildlife from clipping through obstacles
      for (const o of obstacles) {
        const dx = a.x - o.x;
        const dy = a.y - o.y;
        const dist = Math.hypot(dx, dy);
        const minDist = a.radius + o.radius + 6;
        if (dist > 0 && dist < minDist) {
          const nx = dx / dist;
          const ny = dy / dist;
          a.x = o.x + nx * minDist;
          a.y = o.y + ny * minDist;
          a.targetAngle = Math.atan2(ny, nx);
        }
      }

      if (player.invuln <= 0) {
        const dist = Math.hypot(a.x - player.x, a.y - player.y);
        if (dist < a.radius + player.radius - 4) {
          lives -= 1;
          score = Math.max(0, score - 20);
          combo = 0;
          comboTimer = 0;
          player.invuln = 1.6;
          shakeTime = 0.28;
          shakeMag = 8;
          addParticles(player.x, player.y, "#f87171", 18, 170);
          addPopup(player.x, player.y - 18, "-20 CAREFUL!", "#fca5a5");
          playHitSound();

          // Knockback
          const pushAngle = Math.atan2(player.y - a.y, player.x - a.x);
          player.vx += Math.cos(pushAngle) * 260;
          player.vy += Math.sin(pushAngle) * 260;

          if (lives <= 0) {
            updateHUD();
            endGame(false, "health");
            return;
          }
        }
      }
    }

    // Update wake rings
    for (let i = wakeRings.length - 1; i >= 0; i--) {
      const r = wakeRings[i];
      r.r += 34 * dt;
      r.life -= dt;
      if (r.life <= 0) wakeRings.splice(i, 1);
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.94;
      p.vy *= 0.94;
      p.life -= dt;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Update popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pop = popups[i];
      pop.y -= 42 * dt;
      pop.life -= dt;
      if (pop.life <= 0) popups.splice(i, 1);
    }

    updateHUD();
  }

  // Rendering helpers
  function drawOceanBackground() {
    const grad = ctx.createLinearGradient(0, 0, 0, height);
    grad.addColorStop(0, "#0a6d94");
    grad.addColorStop(0.5, "#074f74");
    grad.addColorStop(1, "#042f4b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Subtle moving wave lines
    ctx.save();
    ctx.strokeStyle = "rgba(186, 230, 253, 0.08)";
    ctx.lineWidth = 2;
    const spacing = 64;
    for (let y = -spacing; y < height + spacing; y += spacing) {
      ctx.beginPath();
      for (let x = 0; x <= width; x += 36) {
        const wy = y + Math.sin(x * 0.012 + elapsed * 1.1 + y * 0.03) * 8;
        if (x === 0) ctx.moveTo(x, wy);
        else ctx.lineTo(x, wy);
      }
      ctx.stroke();
    }
    ctx.restore();

    // Ambient bubbles
    for (const b of bubbles) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(224, 242, 254, ${b.alpha})`;
      ctx.fill();
    }
  }

  function drawWaste(w) {
    ctx.save();
    const bob = Math.sin(w.bobPhase) * 2.5;
    ctx.translate(w.x, w.y + bob);
    ctx.rotate(w.rot);

    // High-visibility glow ring so waste stands out clearly
    ctx.beginPath();
    ctx.arc(0, 0, w.radius + 7, 0, Math.PI * 2);
    ctx.fillStyle = "rgba(110, 231, 183, 0.24)";
    ctx.fill();
    ctx.strokeStyle = "rgba(255, 255, 255, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (w.kind === "bottle") {
      ctx.fillStyle = "#38bdf8";
      ctx.strokeStyle = "#e0f2fe";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-7, -11, 14, 22, 5);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#ef4444";
      ctx.fillRect(-4, -15, 8, 5);
    } else if (w.kind === "bag") {
      ctx.fillStyle = "rgba(241, 245, 249, 0.88)";
      ctx.strokeStyle = "#cbd5e1";
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-11, -6);
      ctx.quadraticCurveTo(0, -14, 11, -6);
      ctx.lineTo(13, 10);
      ctx.quadraticCurveTo(0, 14, -13, 10);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else if (w.kind === "net") {
      ctx.strokeStyle = "#a3e635";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 14, 0, Math.PI * 2);
      ctx.stroke();
      for (let i = -8; i <= 8; i += 8) {
        ctx.beginPath();
        ctx.moveTo(i, -12);
        ctx.lineTo(i, 12);
        ctx.moveTo(-12, i);
        ctx.lineTo(12, i);
        ctx.stroke();
      }
    } else if (w.kind === "crate") {
      // Rare Golden Supply Crate (+60 pts, +5s time, boost refill)
      ctx.fillStyle = "#f59e0b";
      ctx.strokeStyle = "#fef3c7";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-12, -12, 24, 24, 4);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = "#78350f";
      ctx.beginPath();
      ctx.moveTo(-12, 0);
      ctx.lineTo(12, 0);
      ctx.moveTo(0, -12);
      ctx.lineTo(0, 12);
      ctx.stroke();
    } else {
      // Oil barrel
      ctx.fillStyle = "#fb923c";
      ctx.strokeStyle = "#7c2d12";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-11, -14, 22, 28, 4);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = "#fed7aa";
      ctx.fillRect(-10, -3, 20, 6);
    }

    ctx.restore();
  }

  function drawWildlife(a) {
    ctx.save();
    ctx.translate(a.x, a.y);
    ctx.rotate(a.angle);

    // Soft danger halo
    ctx.beginPath();
    ctx.arc(0, 0, a.radius + 4, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(252, 165, 165, 0.28)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    const wiggle = Math.sin(a.phase * 1.8) * 0.25;

    if (a.kind === "turtle") {
      // Flippers
      ctx.fillStyle = "#059669";
      ctx.beginPath();
      ctx.ellipse(4, -14, 8, 4, -0.5 + wiggle, 0, Math.PI * 2);
      ctx.ellipse(4, 14, 8, 4, 0.5 - wiggle, 0, Math.PI * 2);
      ctx.ellipse(-10, -10, 6, 3.5, 0.4, 0, Math.PI * 2);
      ctx.ellipse(-10, 10, 6, 3.5, -0.4, 0, Math.PI * 2);
      ctx.fill();
      // Head
      ctx.beginPath();
      ctx.arc(17, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      // Shell
      ctx.fillStyle = "#10b981";
      ctx.strokeStyle = "#064e3b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.ellipse(0, 0, 15, 12, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (a.kind === "dolphin") {
      ctx.fillStyle = "#60a5fa";
      ctx.beginPath();
      ctx.ellipse(0, 0, 22, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      // Tail
      ctx.beginPath();
      ctx.moveTo(-18, 0);
      ctx.lineTo(-28, -9 + wiggle * 12);
      ctx.lineTo(-25, 0);
      ctx.lineTo(-28, 9 + wiggle * 12);
      ctx.closePath();
      ctx.fill();
      // Snout
      ctx.beginPath();
      ctx.ellipse(22, 0, 7, 3.5, 0, 0, Math.PI * 2);
      ctx.fill();
      // Dorsal fin
      ctx.fillStyle = "#3b82f6";
      ctx.beginPath();
      ctx.moveTo(-2, 0);
      ctx.lineTo(-9, -8);
      ctx.lineTo(-10, 0);
      ctx.closePath();
      ctx.fill();
    } else if (a.kind === "jelly") {
      // Tentacles
      ctx.strokeStyle = "rgba(244, 114, 182, 0.85)";
      ctx.lineWidth = 2;
      for (let t = -8; t <= 8; t += 4) {
        ctx.beginPath();
        ctx.moveTo(-4, t);
        ctx.quadraticCurveTo(-14, t + Math.sin(a.phase * 2 + t) * 5, -22, t);
        ctx.stroke();
      }
      // Bell
      ctx.fillStyle = "#f472b6";
      ctx.beginPath();
      ctx.arc(4, 0, 13, -Math.PI / 2, Math.PI / 2);
      ctx.closePath();
      ctx.fill();
    } else {
      // Manta ray
      ctx.fillStyle = "#475569";
      ctx.beginPath();
      ctx.moveTo(18, 0);
      ctx.quadraticCurveTo(0, -24 - wiggle * 10, -14, -8);
      ctx.lineTo(-28, 0);
      ctx.lineTo(-14, 8);
      ctx.quadraticCurveTo(0, 24 + wiggle * 10, 18, 0);
      ctx.fill();
      ctx.fillStyle = "#94a3b8";
      ctx.beginPath();
      ctx.ellipse(2, 0, 10, 5, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function drawBoat() {
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle);

    if (player.invuln > 0 && Math.floor(elapsed * 14) % 2 === 0) {
      ctx.globalAlpha = 0.45;
    }

    // Front collection net boom
    ctx.strokeStyle = "#6ee7b7";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(14, -18);
    ctx.quadraticCurveTo(28, 0, 14, 18);
    ctx.stroke();

    // Boost flame / foam jet
    if (player.boosting) {
      ctx.fillStyle = "rgba(56, 189, 248, 0.75)";
      ctx.beginPath();
      ctx.moveTo(-22, -7);
      ctx.lineTo(-38 - Math.random() * 10, 0);
      ctx.lineTo(-22, 7);
      ctx.closePath();
      ctx.fill();
    }

    // Hull
    ctx.fillStyle = "#f8fafc";
    ctx.strokeStyle = "#0f172a";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.quadraticCurveTo(10, -15, -18, -13);
    ctx.lineTo(-22, 0);
    ctx.lineTo(-18, 13);
    ctx.quadraticCurveTo(10, 15, 22, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Accent stripe
    ctx.fillStyle = "#10b981";
    ctx.beginPath();
    ctx.roundRect(-14, -9, 24, 18, 5);
    ctx.fill();

    // Cabin
    ctx.fillStyle = "#0284c7";
    ctx.beginPath();
    ctx.roundRect(-10, -7, 14, 14, 4);
    ctx.fill();

    // Windshield highlight
    ctx.fillStyle = "#bae6fd";
    ctx.fillRect(1, -5, 4, 10);

    ctx.restore();
  }

  function drawObstacle(o) {
    ctx.save();
    ctx.translate(o.x, o.y);

    // Subtle water ripple ring around static obstacle
    ctx.beginPath();
    ctx.arc(0, 0, o.radius + 5 + Math.sin(elapsed * 2 + o.seed) * 2, 0, Math.PI * 2);
    ctx.strokeStyle = "rgba(224, 242, 254, 0.22)";
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (o.kind === "rock") {
      ctx.fillStyle = "#475569";
      ctx.strokeStyle = "#1e293b";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(-22, 6);
      ctx.lineTo(-16, -16);
      ctx.lineTo(4, -22);
      ctx.lineTo(22, -8);
      ctx.lineTo(19, 14);
      ctx.lineTo(-6, 20);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      // Moss highlight
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.ellipse(-4, -8, 10, 6, -0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (o.kind === "coral") {
      const colors = ["#fb7185", "#f472b6", "#fb923c"];
      for (let i = 0; i < 3; i++) {
        const a = (i * Math.PI * 2) / 3 + o.seed * 0.2;
        ctx.fillStyle = colors[i];
        ctx.beginPath();
        ctx.arc(Math.cos(a) * 10, Math.sin(a) * 10, 12, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = "#fda4af";
      ctx.beginPath();
      ctx.arc(0, 0, 9, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Floating barrier boom
      ctx.rotate(o.angle);
      ctx.fillStyle = "#f97316";
      ctx.strokeStyle = "#7c2d12";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-28, -10, 56, 20, 10);
      ctx.fill();
      ctx.stroke();
      // White warning stripes
      ctx.fillStyle = "#f8fafc";
      ctx.fillRect(-16, -9, 9, 18);
      ctx.fillRect(7, -9, 9, 18);
    }

    ctx.restore();
  }

  function render() {
    ctx.save();
    if (shakeTime > 0) {
      const sx = (Math.random() - 0.5) * shakeMag;
      const sy = (Math.random() - 0.5) * shakeMag;
      ctx.translate(sx, sy);
    }

    drawOceanBackground();

    // Wake rings
    for (const r of wakeRings) {
      const alpha = (r.life / r.maxLife) * 0.35;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(224, 242, 254, ${alpha})`;
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    for (const o of obstacles) drawObstacle(o);
    for (const w of wastes) drawWaste(w);
    for (const a of wildlife) drawWildlife(a);
    if (state !== "menu") drawBoat();

    // Particles
    for (const p of particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Popups
    ctx.font = "800 16px system-ui, sans-serif";
    ctx.textAlign = "center";
    for (const pop of popups) {
      ctx.globalAlpha = Math.max(0, pop.life / pop.maxLife);
      ctx.fillStyle = "#021828";
      ctx.fillText(pop.text, pop.x + 1, pop.y + 1);
      ctx.fillStyle = pop.color;
      ctx.fillText(pop.text, pop.x, pop.y);
    }
    ctx.globalAlpha = 1;

    ctx.restore();
  }

  // Main loop
  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
