(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const screenLayer = document.getElementById("screenLayer");
  const modalCard = document.getElementById("modalCard");
  const $ = (id) => document.getElementById(id);
  const TAU = Math.PI * 2;
  const W = canvas.width;
  const H = canvas.height;

  const game = {
    state: "start",
    level: 1,
    elapsed: 0,
    score: 0,
    stability: 100,
    tilt: 0,
    tiltVelocity: 0,
    rings: [0.12, -0.08, 0.05],
    ringVelocity: [0, 0, 0],
    selectedRing: 0,
    heldKeys: new Set(),
    balls: [],
    stableTime: 0,
    boost: 0,
    boostCooldown: 0,
    jolt: 0,
    nextJolt: 0,
    particles: [],
    bubbles: [],
    lastTime: 0,
    soundOn: true,
    audio: null,
    drag: null,
    shake: 0,
    bestStability: 100
  };

  for (let i = 0; i < 32; i++) game.bubbles.push({
    x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 3,
    speed: 10 + Math.random() * 24, drift: (Math.random() - .5) * 9, alpha: .12 + Math.random() * .28
  });

  function showScreen(kind) {
    game.state = kind;
    if (kind === "playing") {
      hideScreen();
      return;
    }
    screenLayer.classList.remove("hidden");
    const screens = {
      start: `<div class="eyebrow">A DEEP-SEA SALVAGE MISSION</div><h1>GALLEON<br>GYROSCOPE</h1><div class="subline">G1634 · LOST TO THE TIDE</div><p>Deep below the surface, an ancient balancing engine is the only thing keeping a wrecked galleon from tearing itself apart.</p><div class="modal-actions"><button class="primary-button" data-action="instructions">DESCEND INTO THE WRECK&nbsp; →</button></div>`,
      instructions: `<div class="eyebrow">FIELD NOTES · 01</div><h1>Steady the keel.</h1><p>Turn the golden rings to counter the ship's lean. Keep the gyroscope's needle near the center and hold the deck level.</p><div class="instruction-list"><span><b>← →</b> Turn selected ring</span><span><b>↑ ↓</b> Fine alignment</span><span><b>1 / 2 / 3</b> Select a ring</span><span><b>SPACE</b> Emergency dampener</span><span><b>CLICK + DRAG</b> Turn a ring</span></div><p class="subline">P TO PAUSE · R TO RESTART</p><div class="modal-actions"><button class="primary-button" data-action="start-level">BEGIN TRAINING&nbsp; →</button></div>`,
      paused: `<div class="eyebrow">VOYAGE ON HOLD</div><h1>Paused</h1><p>The old hull waits in the dark. Take a breath, then get the keel back under control.</p><div class="modal-actions"><button class="primary-button" data-action="resume">RETURN TO THE DECK</button><button class="secondary-button" data-action="restart">RESTART</button></div>`,
      levelComplete: `<div class="eyebrow">LEVEL 01 · TRAINING COMPLETE</div><h1>The keel holds.</h1><p>You found the engine's rhythm. But the cargo deck below is still shifting—and those cannonballs won't stay put for long.</p><div class="subline">TRAINING SCORE · ${String(Math.floor(game.score)).padStart(5, "0")}</div><div class="modal-actions"><button class="primary-button" data-action="next-level">FACE THE BALLAST&nbsp; →</button></div>`,
      victory: `<div class="eyebrow">VOYAGE COMPLETE · G1634</div><h1>Wreckage rescued.</h1><p>Both decks are stable. The galleon's last mechanism has beaten the deep.</p><div class="subline">FINAL SCORE · ${String(game.score).padStart(5, "0")}</div><div class="modal-actions"><button class="primary-button" data-action="restart">SAIL AGAIN</button></div>`,
      gameOver: `<div class="eyebrow">HULL FAILURE</div><h1>The ship is lost.</h1><p>The ballast broke loose and the old galleon gave way. The deep keeps its secrets for now.</p><div class="subline">SCORE · ${String(game.score).padStart(5, "0")}</div><div class="modal-actions"><button class="primary-button" data-action="restart">TRY AGAIN</button></div>`
    };
    modalCard.innerHTML = screens[kind];
  }

  function hideScreen() { screenLayer.classList.add("hidden"); }
  function startLevel(level) {
    game.level = level;
    game.elapsed = 0;
    game.stability = 100;
    game.tilt = 0;
    game.tiltVelocity = 0;
    game.rings = [0, 0, 0];
    game.ringVelocity = [0, 0, 0];
    game.selectedRing = 0;
    game.stableTime = 0;
    game.boost = 0;
    game.boostCooldown = 0;
    game.jolt = 0;
    game.nextJolt = level === 1 ? 5 : 3;
    game.balls = level === 2 ? [{ x: 510, y: 440, vx: 0, vy: 0, r: 21 }, { x: 610, y: 440, vx: 0, vy: 0, r: 21 }, { x: 695, y: 440, vx: 0, vy: 0, r: 21 }] : [];
    game.bestStability = 100;
    $("pauseButton").setAttribute("aria-pressed", "false");
    $("pauseButton").setAttribute("aria-label", "Pause game");
    $("pauseButton").title = "Pause (P)";
    showScreen("playing");
    updateHud();
  }

  function restart() {
    game.score = 0;
    startLevel(1);
    game.elapsed = 0;
  }

  function togglePause() {
    if (game.state === "playing") {
      game.heldKeys.clear();
      game.drag = null;
      showScreen("paused");
    } else if (game.state === "paused") {
      game.heldKeys.clear();
      game.state = "playing";
      hideScreen();
    }
    const paused = game.state === "paused";
    $("pauseButton").setAttribute("aria-pressed", String(paused));
    $("pauseButton").setAttribute("aria-label", paused ? "Resume game" : "Pause game");
    $("pauseButton").title = paused ? "Resume (P)" : "Pause (P)";
  }

  function activateSound() {
    if (!game.soundOn) return;
    if (!game.audio) game.audio = new (window.AudioContext || window.webkitAudioContext)();
    if (game.audio.state === "suspended") game.audio.resume();
  }

  function tone(freq, duration, type = "sine", volume = .035) {
    if (!game.soundOn) return;
    try {
      activateSound();
      const osc = game.audio.createOscillator();
      const gain = game.audio.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, game.audio.currentTime);
      gain.gain.setValueAtTime(volume, game.audio.currentTime);
      gain.gain.exponentialRampToValueAtTime(.001, game.audio.currentTime + duration);
      osc.connect(gain); gain.connect(game.audio.destination);
      osc.start(); osc.stop(game.audio.currentTime + duration);
    } catch (error) {
      console.warn("Audio playback is unavailable.", error);
    }
  }

  function addBurst(x, y, color, count = 10) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * TAU;
      const speed = 18 + Math.random() * 70;
      game.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .45 + Math.random() * .55, max: .8, color, size: 1 + Math.random() * 3 });
    }
  }

  function moveRing(index, amount) {
    const prev = game.rings[index];
    game.rings[index] = wrapAngle(prev + amount);
    const actual = wrapAngle(game.rings[index] - prev);
    const otherA = (index + 1) % 3;
    const otherB = (index + 2) % 3;
    game.rings[otherA] = wrapAngle(game.rings[otherA] + actual * .27);
    game.rings[otherB] = wrapAngle(game.rings[otherB] - actual * .12);
    game.ringVelocity[index] += actual * 2.4;
    game.selectedRing = index;
  }

  function wrapAngle(a) { return Math.atan2(Math.sin(a), Math.cos(a)); }
  function effectiveTorque() {
    return Math.sin(game.rings[0]) * .72 + Math.sin(game.rings[1]) * .47 + Math.sin(game.rings[2]) * .31;
  }

  function update(dt) {
    for (const bubble of game.bubbles) {
      bubble.y -= bubble.speed * dt;
      bubble.x += Math.sin(game.elapsed * .7 + bubble.y * .01) * bubble.drift * dt;
      if (bubble.y < -8) { bubble.y = H + 8; bubble.x = Math.random() * W; }
    }
    game.particles = game.particles.filter(p => p.life > 0);
    for (const p of game.particles) {
      p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .985; p.vy *= .985;
    }
    if (game.state !== "playing") return;
    game.elapsed += dt;
    game.boostCooldown = Math.max(0, game.boostCooldown - dt);
    game.boost = Math.max(0, game.boost - dt);
    game.jolt = Math.max(0, game.jolt - dt);
    if (game.elapsed >= game.nextJolt) {
      game.jolt = game.level === 1 ? .45 : .8;
      game.nextJolt = game.elapsed + (game.level === 1 ? 7 + Math.random() * 4 : 4 + Math.random() * 4);
      addBurst(570, 360, "#a9d8d0", 9);
      tone(96, .14, "triangle", .025);
    }

    const left = game.heldKeys.has("ArrowLeft");
    const right = game.heldKeys.has("ArrowRight");
    const up = game.heldKeys.has("ArrowUp");
    const down = game.heldKeys.has("ArrowDown");
    let input = 0;
    if (left) input -= 1;
    if (right) input += 1;
    if (input) moveRing(game.selectedRing, input * dt * 1.35);
    if (up !== down) moveRing(game.selectedRing, (up ? -1 : 1) * dt * .55);

    for (let i = 0; i < 3; i++) {
      game.ringVelocity[i] *= Math.pow(.88, dt * 60);
      game.rings[i] = wrapAngle(game.rings[i] + game.ringVelocity[i] * dt * .12);
    }

    const difficulty = game.level === 1 ? 1 : 1.55;
    const wave = Math.sin(game.elapsed * (game.level === 1 ? .55 : .8)) * (game.level === 1 ? .11 : .18);
    const gust = Math.sin(game.elapsed * (game.level === 1 ? .22 : .39) + 1.1) * (game.level === 1 ? .07 : .12);
    const periodicJolt = game.level === 2 && Math.sin(game.elapsed * .72) > .91 ? .22 : 0;
    const randomJolt = game.jolt > 0 ? Math.sin(game.elapsed * 42) * game.jolt * .3 : 0;
    const disturbance = wave + gust + periodicJolt + randomJolt;
    const damping = game.boost > 0 ? 5.2 : 2.4;
    const torque = effectiveTorque();
    game.tiltVelocity += (disturbance - torque * .62 - game.tilt * damping) * dt * difficulty;
    game.tiltVelocity *= Math.pow(game.boost > 0 ? .94 : .985, dt * 60);
    game.tilt += game.tiltVelocity * dt;
    game.tilt = clamp(game.tilt, -1.02, 1.02);

    const rawStability = 100 - Math.max(0, Math.abs(game.tilt) - .025) * 115 - Math.abs(game.tiltVelocity) * 21;
    game.stability = clamp(rawStability + (game.boost > 0 ? 13 : 0), 0, 100);
    game.bestStability = Math.min(game.bestStability, game.stability);
    if (game.stability > 69) game.score += dt * (game.level === 1 ? 8 : 13);

    if (game.level === 1) {
      if (game.stability > 87 && Math.abs(game.tilt) < .11) game.stableTime += dt;
      else game.stableTime = Math.max(0, game.stableTime - dt * .55);
      if (game.stableTime >= 7) {
        game.score += 500;
        tone(660, .35, "sine", .05);
        showScreen("levelComplete");
      }
    } else {
      updateBalls(dt);
      if (game.balls.length === 0 || game.stability <= 0) {
        game.shake = .6;
        tone(85, .8, "sawtooth", .07);
        showScreen("gameOver");
      } else if (game.elapsed >= 75) {
        game.score += Math.round(game.stability * 7 + game.balls.length * 150);
        tone(660, .35, "sine", .05);
        showScreen("victory");
      }
    }
    game.shake = Math.max(0, game.shake - dt);
    updateHud();
  }

  function updateBalls(dt) {
    const slope = Math.sin(game.tilt);
    for (let i = 0; i < game.balls.length; i++) {
      const ball = game.balls[i];
      ball.vx += slope * 125 * dt;
      ball.vx *= Math.pow(.994, dt * 60);
      ball.x += ball.vx * dt;
      ball.y = 435 + Math.sin(game.tilt) * (ball.x - 500) * .22;
      if (ball.x - ball.r < 283 || ball.x + ball.r > 865) ball.vx += ball.x < 500 ? 2 : -2;
      for (let j = i + 1; j < game.balls.length; j++) {
        const other = game.balls[j];
        const dx = other.x - ball.x;
        const min = ball.r + other.r;
        if (Math.abs(dx) < min && Math.abs(dx) > 0.01) {
          const push = (min - Math.abs(dx)) * Math.sign(dx) * .5;
          ball.x -= push; other.x += push;
          const exchange = (ball.vx - other.vx) * .34;
          ball.vx -= exchange; other.vx += exchange;
        }
      }
    }
    const before = game.balls.length;
    game.balls = game.balls.filter(ball => ball.x > 248 && ball.x < 900);
    if (game.balls.length < before) {
      addBurst(game.balls.length ? game.balls[0].x : 300, 455, "#e5ba67", 22);
      game.stability = Math.max(0, game.stability - 24);
      game.score = Math.max(0, game.score - 120);
      tone(110, .3, "square", .045);
    }
  }

  function updateHud() {
    $("levelLabel").textContent = game.level === 1 ? "01 · TRAINING" : "02 · BALLAST";
    $("scoreLabel").textContent = String(Math.floor(game.score)).padStart(5, "0");
    const remaining = game.level === 2 ? Math.max(0, 75 - game.elapsed) : Math.max(0, 7 - game.stableTime);
    const seconds = Math.ceil(remaining);
    $("timerLabel").textContent = game.level === 1 ? `HOLD ${String(seconds).padStart(2, "0")}s` : `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
    $("stabilityLabel").textContent = `${Math.round(game.stability)}%`;
    $("stabilityMeter").style.width = `${game.stability}%`;
    $("stabilityMeter").style.background = game.stability < 38 ? "#e77e68" : game.stability < 65 ? "#e9b65e" : "#79c7a6";
    const ballLabel = game.level === 1 ? "NO CARGO" : game.balls.length ? `${game.balls.length} / 3 SECURE` : "LOST";
    $("ballastLabel").textContent = ballLabel;
    $("ballastLabel").classList.toggle("danger", game.level === 2 && game.balls.length < 3);
    $("boostLabel").textContent = game.boost > 0 ? "ACTIVE" : game.boostCooldown > 0 ? `${Math.ceil(game.boostCooldown)}s` : "READY";
    $("boostMeter").style.width = `${100 * (1 - game.boostCooldown / 9)}%`;
    $("boostMeter").style.background = game.boostCooldown > 0 ? "#70b9ae" : "#e7b958";
    $("levelProgress").style.width = game.level === 1 ? `${Math.min(100, game.stableTime / 7 * 100)}%` : `${Math.min(100, game.elapsed / 75 * 100)}%`;
    $("footerTip").textContent = game.level === 1 ? `ALIGNMENT ${Math.round((1 - Math.min(1, Math.abs(game.tilt) / .5)) * 100)}% · click a ring to select` : `${game.balls.length} cannonballs aboard · don't let them roll off`;
  }

  function draw() {
    ctx.save();
    if (game.shake > 0) ctx.translate((Math.random() - .5) * game.shake * 12, (Math.random() - .5) * game.shake * 8);
    drawOcean();
    drawShip();
    drawGyroscope();
    drawParticles();
    ctx.restore();
    if (game.state === "playing" && game.level === 1) drawTrainingCue();
  }

  function drawOcean() {
    const gradient = ctx.createLinearGradient(0, 0, 0, H);
    gradient.addColorStop(0, "#0b394a"); gradient.addColorStop(.52, "#0b3341"); gradient.addColorStop(1, "#071f2e");
    ctx.fillStyle = gradient; ctx.fillRect(0, 0, W, H);
    const glow = ctx.createRadialGradient(510, 100, 8, 510, 150, 500);
    glow.addColorStop(0, "rgba(91,162,165,.18)"); glow.addColorStop(1, "rgba(10,42,55,0)");
    ctx.fillStyle = glow; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = "rgba(156,214,208,.055)"; ctx.lineWidth = 1;
    for (let y = 70; y < H; y += 84) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 16) {
        const yy = y + Math.sin(x * .012 + game.elapsed * .45 + y) * 5 + Math.sin(x * .027 + game.elapsed * .3) * 2;
        if (x === 0) ctx.moveTo(x, yy); else ctx.lineTo(x, yy);
      }
      ctx.stroke();
    }
    for (const b of game.bubbles) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, TAU);
      ctx.strokeStyle = `rgba(157,219,218,${b.alpha})`; ctx.lineWidth = 1; ctx.stroke();
      ctx.beginPath(); ctx.arc(b.x - b.r * .3, b.y - b.r * .3, Math.max(.5, b.r * .22), 0, TAU);
      ctx.fillStyle = `rgba(200,241,233,${b.alpha * .7})`; ctx.fill();
    }
    drawRuinSilhouette();
  }

  function drawRuinSilhouette() {
    ctx.save(); ctx.globalAlpha = .3;
    ctx.fillStyle = "#061822";
    ctx.beginPath(); ctx.moveTo(0, 337); ctx.lineTo(130, 337); ctx.lineTo(130, 252); ctx.lineTo(154, 252); ctx.lineTo(154, 337); ctx.lineTo(196, 337); ctx.lineTo(224, 275); ctx.lineTo(244, 337); ctx.lineTo(0, 337); ctx.fill();
    ctx.fillRect(72, 196, 12, 144); ctx.fillRect(43, 252, 68, 11); ctx.fillRect(82, 207, 42, 8);
    ctx.fillStyle = "#09202a"; ctx.fillRect(0, 338, W, 18);
    ctx.restore();
  }

  function drawShip() {
    const centerX = 570, centerY = 418;
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(game.tilt * .62);
    ctx.translate(-centerX, -centerY);
    // The deck, ribs, and hull are drawn as one silhouette so cargo follows the deck angle.
    ctx.beginPath();
    ctx.moveTo(207, 405); ctx.lineTo(287, 378); ctx.lineTo(837, 378); ctx.lineTo(921, 407);
    ctx.lineTo(884, 491); ctx.quadraticCurveTo(566, 551, 245, 491); ctx.closePath();
    const hull = ctx.createLinearGradient(0, 400, 0, 525);
    hull.addColorStop(0, "#795233"); hull.addColorStop(.35, "#4e382b"); hull.addColorStop(1, "#1c2b2d");
    ctx.fillStyle = hull; ctx.fill(); ctx.strokeStyle = "#b17d49"; ctx.lineWidth = 5; ctx.stroke();
    ctx.strokeStyle = "rgba(227,177,106,.28)"; ctx.lineWidth = 2;
    for (let i = 0; i < 9; i++) {
      const y = 421 + i * 11;
      ctx.beginPath(); ctx.moveTo(246 + (i * 3), y); ctx.quadraticCurveTo(560, y + 27, 883 - i * 3, y); ctx.stroke();
    }
    ctx.fillStyle = "#c49352"; ctx.fillRect(286, 374, 549, 15);
    ctx.fillStyle = "#875b34"; ctx.fillRect(292, 362, 535, 19);
    ctx.strokeStyle = "rgba(232,193,125,.55)"; ctx.lineWidth = 2;
    for (let x = 307; x < 820; x += 47) {
      ctx.beginPath(); ctx.moveTo(x, 364); ctx.lineTo(x, 379); ctx.stroke();
      ctx.fillStyle = "#342d25"; ctx.beginPath(); ctx.arc(x, 370, 2, 0, TAU); ctx.fill();
    }
    // Gunwale rails and brass fittings
    ctx.strokeStyle = "#d1a15d"; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(278, 355); ctx.lineTo(844, 355); ctx.stroke();
    ctx.strokeStyle = "#573c2b"; ctx.lineWidth = 8; ctx.beginPath(); ctx.moveTo(283, 361); ctx.lineTo(839, 361); ctx.stroke();
    ctx.fillStyle = "#d9b36b";
    [300, 420, 540, 660, 780, 835].forEach(x => { ctx.beginPath(); ctx.arc(x, 358, 4, 0, TAU); ctx.fill(); });
    // Mast and broken rigging in silhouette
    ctx.strokeStyle = "#332b25"; ctx.lineWidth = 12; ctx.beginPath(); ctx.moveTo(568, 363); ctx.lineTo(568, 208); ctx.stroke();
    ctx.strokeStyle = "#987344"; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(546, 363); ctx.lineTo(568, 229); ctx.lineTo(600, 364); ctx.moveTo(568, 251); ctx.lineTo(627, 302); ctx.stroke();
    ctx.fillStyle = "rgba(31,43,39,.8)"; ctx.beginPath(); ctx.moveTo(570, 226); ctx.lineTo(616, 252); ctx.lineTo(588, 306); ctx.lineTo(571, 294); ctx.closePath(); ctx.fill();
    // Cannon silhouettes
    ctx.fillStyle = "#1a2526";
    [338, 789].forEach(x => {
      ctx.fillRect(x, 336, 46, 26); ctx.beginPath(); ctx.arc(x + 46, 347, 14, -Math.PI / 2, Math.PI / 2); ctx.lineTo(x + 40, 361); ctx.lineTo(x + 40, 333); ctx.fill();
      ctx.strokeStyle = "#806247"; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(x + 9, 359, 7, 0, TAU); ctx.stroke();
    });
    if (game.level === 2) drawBalls();
    ctx.restore();
    drawWaterline();
  }

  function drawBalls() {
    for (const ball of game.balls) {
      const y = 382 + (ball.y - 435) * .62 + Math.sin(game.tilt) * (ball.x - 500) * .15;
      const grad = ctx.createRadialGradient(ball.x - 7, y - 9, 2, ball.x, y, ball.r);
      grad.addColorStop(0, "#59615d"); grad.addColorStop(.28, "#262d2c"); grad.addColorStop(1, "#070d10");
      ctx.beginPath(); ctx.arc(ball.x, y, ball.r, 0, TAU); ctx.fillStyle = grad; ctx.fill();
      ctx.strokeStyle = "rgba(201,176,121,.38)"; ctx.lineWidth = 1.5; ctx.stroke();
      ctx.beginPath(); ctx.arc(ball.x - 6, y - 7, 3, 0, TAU); ctx.fillStyle = "rgba(207,218,194,.35)"; ctx.fill();
      ctx.fillStyle = "rgba(5,14,18,.3)"; ctx.beginPath(); ctx.ellipse(ball.x + 5, y + 17, 15, 5, 0, 0, TAU); ctx.fill();
    }
  }

  function drawWaterline() {
    const wave = Math.sin(game.elapsed * 1.7) * 5;
    ctx.fillStyle = "rgba(16,87,100,.32)";
    ctx.beginPath(); ctx.moveTo(0, 538 + wave);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, 538 + Math.sin(x * .013 + game.elapsed * 1.6) * 5 + wave);
    ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(101,201,190,.18)"; ctx.lineWidth = 2;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 16) {
      const y = 541 + Math.sin(x * .014 + game.elapsed * 1.4) * 5 + wave;
      if (!x) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  function drawGyroscope() {
    const cx = 180, cy = 371;
    ctx.save(); ctx.translate(cx, cy);
    // brass pedestal
    ctx.fillStyle = "rgba(5,15,20,.38)"; ctx.beginPath(); ctx.ellipse(0, 69, 92, 15, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = "#56432d"; ctx.beginPath(); ctx.moveTo(-54, 48); ctx.lineTo(54, 48); ctx.lineTo(39, 67); ctx.lineTo(-39, 67); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#d2a553"; ctx.fillRect(-57, 43, 114, 7); ctx.fillStyle = "#876336"; ctx.fillRect(-43, 30, 86, 15);
    const radii = [64, 48, 32];
    const colors = ["#d9b15b", "#f0ce7b", "#bb8740"];
    const axes = [0, Math.PI / 2, 0];
    for (let i = 0; i < 3; i++) {
      ctx.save();
      ctx.rotate(game.rings[i] + axes[i]);
      ctx.strokeStyle = colors[i]; ctx.lineWidth = i === game.selectedRing ? 7 : 5;
      ctx.shadowColor = i === game.selectedRing ? "rgba(255,208,112,.7)" : "rgba(217,170,82,.24)";
      ctx.shadowBlur = i === game.selectedRing ? 13 : 5;
      ctx.beginPath(); ctx.ellipse(0, 0, radii[i], radii[i] * (i === 1 ? .77 : .94), 0, 0, TAU); ctx.stroke();
      ctx.shadowBlur = 0;
      for (let tooth = 0; tooth < 12; tooth++) {
        const a = tooth / 12 * TAU;
        const x1 = Math.cos(a) * (radii[i] - 3), y1 = Math.sin(a) * (radii[i] - 3) * (i === 1 ? .77 : .94);
        const x2 = Math.cos(a) * (radii[i] + 3), y2 = Math.sin(a) * (radii[i] + 3) * (i === 1 ? .77 : .94);
        ctx.strokeStyle = "rgba(255,223,150,.75)"; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      }
      ctx.fillStyle = colors[i]; ctx.beginPath(); ctx.arc(radii[i], 0, 4.5, 0, TAU); ctx.fill();
      ctx.restore();
    }
    // core and balance needle
    ctx.fillStyle = "#24383a"; ctx.beginPath(); ctx.arc(0, 0, 10, 0, TAU); ctx.fill();
    ctx.strokeStyle = "#edce83"; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.stroke();
    ctx.save(); ctx.rotate(-game.tilt * 1.8);
    ctx.strokeStyle = game.stability < 40 ? "#ee7e68" : "#e6c876"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-41, 0); ctx.lineTo(41, 0); ctx.stroke();
    ctx.fillStyle = "#f4d988"; ctx.beginPath(); ctx.moveTo(41, 0); ctx.lineTo(33, -4); ctx.lineTo(33, 4); ctx.closePath(); ctx.fill();
    ctx.restore();
    ctx.fillStyle = "rgba(219,196,141,.7)"; ctx.font = "9px 'DM Mono', monospace"; ctx.textAlign = "center"; ctx.fillText("GYRO · " + (game.selectedRing + 1), 0, 88);
    // mini gears connecting adjacent rings
    for (const x of [-76, 76]) {
      ctx.fillStyle = "#b78b49"; ctx.beginPath(); ctx.arc(x, 3, 8, 0, TAU); ctx.fill();
      ctx.fillStyle = "#4a3828"; ctx.beginPath(); ctx.arc(x, 3, 3, 0, TAU); ctx.fill();
      ctx.strokeStyle = "rgba(233,192,109,.72)"; ctx.lineWidth = 1;
      for (let j = 0; j < 8; j++) { const a = j / 8 * TAU; ctx.beginPath(); ctx.moveTo(x + Math.cos(a) * 7, 3 + Math.sin(a) * 7); ctx.lineTo(x + Math.cos(a) * 10, 3 + Math.sin(a) * 10); ctx.stroke(); }
    }
    if (game.boost > 0) {
      ctx.strokeStyle = `rgba(113,225,199,${game.boost * .75})`; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 82 + Math.sin(game.elapsed * 18) * 4, 0, TAU); ctx.stroke();
    }
    ctx.restore();
    drawAlignmentDisplay();
  }

  function drawAlignmentDisplay() {
    const x = 84, y = 497, width = 193;
    ctx.fillStyle = "rgba(4,17,24,.55)"; roundRect(ctx, x, y, width, 27, 5); ctx.fill();
    ctx.fillStyle = "rgba(204,221,202,.5)"; ctx.font = "8px 'DM Mono', monospace"; ctx.textAlign = "left"; ctx.fillText("KEEL ANGLE", x + 10, y + 17);
    ctx.strokeStyle = "rgba(205,221,207,.26)"; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x + 94, y + 14); ctx.lineTo(x + 181, y + 14); ctx.stroke();
    ctx.strokeStyle = "#e3bd6c"; ctx.beginPath(); ctx.moveTo(x + 137, y + 7); ctx.lineTo(x + 137, y + 21); ctx.stroke();
    const needleX = clamp(x + 137 + game.tilt * 55, x + 97, x + 178);
    ctx.fillStyle = Math.abs(game.tilt) < .12 ? "#8fdaad" : "#e9a363"; ctx.beginPath(); ctx.arc(needleX, y + 14, 4, 0, TAU); ctx.fill();
  }

  function drawTrainingCue() {
    const progress = clamp(game.stableTime / 7, 0, 1);
    ctx.save(); ctx.textAlign = "center";
    ctx.fillStyle = "rgba(4,18,26,.62)"; roundRect(ctx, 356, 22, 288, 48, 7); ctx.fill();
    ctx.fillStyle = "#e7c879"; ctx.font = "10px 'DM Mono', monospace"; ctx.fillText(Math.abs(game.tilt) < .12 ? "KEEL STABLE · HOLD IT THERE" : "TURN THE RINGS TO LEVEL THE KEEL", 500, 42);
    ctx.fillStyle = "rgba(186,207,194,.15)"; roundRect(ctx, 403, 52, 194, 4, 2); ctx.fill();
    ctx.fillStyle = "#e6bc66"; roundRect(ctx, 403, 52, 194 * progress, 4, 2); ctx.fill();
    ctx.restore();
  }

  function drawParticles() {
    for (const p of game.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max); ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, TAU); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function roundRect(context, x, y, w, h, r) {
    context.beginPath(); context.roundRect(x, y, w, h, r);
  }
  function clamp(n, min, max) { return Math.max(min, Math.min(max, n)); }

  function frame(time) {
    const dt = game.lastTime ? Math.min((time - game.lastTime) / 1000, .04) : 0;
    game.lastTime = time;
    update(dt);
    draw();
    requestAnimationFrame(frame);
  }

  function activateBoost() {
    if (game.state !== "playing" || game.boostCooldown > 0) return;
    game.boost = 1.8;
    game.boostCooldown = 9;
    game.tiltVelocity *= .2;
    addBurst(180, 370, "#67d2bf", 15);
    tone(460, .25, "triangle", .05);
  }

  document.addEventListener("keydown", event => {
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " "].includes(event.key)) event.preventDefault();
    if (event.repeat && ["p", "P", "r", "R", " "].includes(event.key)) return;
    if (event.key === "p" || event.key === "P" || event.key === "Escape") {
      togglePause();
      return;
    }
    if (event.key === "r" || event.key === "R") { restart(); return; }
    if (event.key === " ") { activateBoost(); return; }
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) {
      if (game.state === "playing") game.heldKeys.add(event.key);
    }
    if (["1", "2", "3"].includes(event.key)) game.selectedRing = Number(event.key) - 1;
  });
  document.addEventListener("keyup", event => game.heldKeys.delete(event.key));
  window.addEventListener("blur", () => game.heldKeys.clear());
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && game.state === "playing") togglePause();
  });

  modalCard.addEventListener("click", event => {
    const action = event.target.closest("[data-action]")?.dataset.action;
    if (!action) return;
    activateSound();
    if (action === "instructions") showScreen("instructions");
    if (action === "start-level") startLevel(1);
    if (action === "next-level") startLevel(2);
    if (action === "resume") { game.state = "playing"; hideScreen(); }
    if (action === "restart") restart();
  });

  $("pauseButton").addEventListener("click", togglePause);
  $("restartButton").addEventListener("click", restart);
  $("soundButton").addEventListener("click", () => {
    game.soundOn = !game.soundOn;
    $("soundButton").innerHTML = `${game.soundOn ? "♫" : "♪"} <span>Sound ${game.soundOn ? "on" : "off"}</span>`;
    $("soundButton").setAttribute("aria-label", game.soundOn ? "Mute sound" : "Enable sound");
    $("soundButton").setAttribute("aria-pressed", String(game.soundOn));
    if (game.soundOn) { activateSound(); tone(440, .08); }
  });

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return { x: (event.clientX - rect.left) * W / rect.width, y: (event.clientY - rect.top) * H / rect.height };
  }
  canvas.addEventListener("pointerdown", event => {
    if (game.state !== "playing") return;
    const p = canvasPoint(event);
    if (Math.hypot(p.x - 180, p.y - 371) < 82) {
      const ringCenters = [[64, 0], [0, 47], [32, 0]];
      let nearest = 0, distance = Infinity;
      ringCenters.forEach(([x, y], i) => { const d = Math.abs(Math.hypot(p.x - 180, p.y - 371) - Math.hypot(x, y)); if (d < distance) { nearest = i; distance = d; } });
      game.selectedRing = nearest;
      game.drag = { angle: Math.atan2(p.y - 371, p.x - 180), ring: nearest };
      canvas.setPointerCapture(event.pointerId);
      activateSound();
    }
  });
  canvas.addEventListener("pointermove", event => {
    if (!game.drag) return;
    const p = canvasPoint(event);
    const angle = Math.atan2(p.y - 371, p.x - 180);
    const delta = wrapAngle(angle - game.drag.angle);
    moveRing(game.drag.ring, delta);
    game.drag.angle = angle;
  });
  canvas.addEventListener("pointerup", () => { game.drag = null; });
  canvas.addEventListener("pointercancel", () => { game.drag = null; });

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const rect = canvas.getBoundingClientRect();
    if (!rect.width) return;
    canvas.width = Math.round(rect.width * dpr);
    canvas.height = Math.round(rect.width * (H / W) * dpr);
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
  }
  if ("ResizeObserver" in window) new ResizeObserver(resizeCanvas).observe(canvas);
  else window.addEventListener("resize", resizeCanvas);
  resizeCanvas();
  showScreen("start");
  updateHud();
  requestAnimationFrame(frame);
})();
