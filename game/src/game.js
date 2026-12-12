// game.js — Lantern Labyrinth game state, input and screens.
// Walk five seeded mazes with WASD/arrows or click-to-pathfind, collect gems,
// fetch the golden key that unlocks the exit, and keep your three lanterns
// away from the patrolling sentries. Every run is timed and step-counted.

import { LEVELS, generateLevel, findPath, openNeighbours } from "./maze.js";
import { drawBoard, drawMinimap, boardLayout } from "./render.js";
import * as sfx from "./audio.js";

const board = document.getElementById("board");
const boardCtx = board.getContext("2d");
const minimapCtx = document.getElementById("minimap").getContext("2d");
const overlay = document.getElementById("overlay");
const overlayPanel = document.getElementById("overlay-panel");
const toastEl = document.getElementById("toast");
const hud = {
  level: document.getElementById("hud-level"),
  time: document.getElementById("hud-time"),
  steps: document.getElementById("hud-steps"),
  score: document.getElementById("hud-score"),
  gems: document.getElementById("hud-gems"),
  key: document.getElementById("hud-key"),
  lives: document.getElementById("hud-lives"),
  chipLives: document.getElementById("chip-lives"),
};

const params = new URLSearchParams(location.search);
const shotMode = params.get("shot"); // start | play | end — staged screenshot scenes
const baseSeed = Number(params.get("seed") || 20261212);

const PLAYER_SPEED = 5.4; // cells per second
const state = {
  screen: "title", // title | playing | paused | levelClear | gameOver | victory
  levelIndex: 0,
  level: null,
  player: { x: 0, y: 0, fx: 0, fy: 0, queue: [], moving: false },
  sentries: [],
  explored: new Set(),
  lanternRadius: 3.4,
  hasKey: false,
  lives: 3,
  score: 0,
  gemsCollected: 0,
  gemCombo: 0,
  steps: 0,
  totalSteps: 0,
  elapsed: 0,
  totalElapsed: 0,
  invulnerable: 0,
  particles: [],
  pathHint: [],
  heldDirs: [],
  toastUntil: 0,
  sentryWarnAt: 0,
};

function formatTime(seconds) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
}

function showToast(text, ms = 2200) {
  toastEl.textContent = text;
  toastEl.style.opacity = "1";
  state.toastUntil = performance.now() + ms;
}

function burst(x, y, color, count = 16) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 0.8 + Math.random() * 2.2;
    state.particles.push({
      x, y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - 0.7,
      life: 0.55 + Math.random() * 0.4,
      maxLife: 0.95,
      color,
    });
  }
}

function revealAround(x, y) {
  const { maze } = state.level;
  const r = Math.ceil(state.lanternRadius);
  for (let cy = y - r; cy <= y + r; cy++) {
    for (let cx = x - r; cx <= x + r; cx++) {
      if (cx < 0 || cy < 0 || cx >= maze.cols || cy >= maze.rows) continue;
      if (Math.hypot(cx - x, cy - y) <= state.lanternRadius + 0.4) {
        state.explored.add(cy * maze.cols + cx);
      }
    }
  }
}

function exitLocked() {
  return state.level.spec.locked && !state.hasKey;
}

function startLevel(levelIndex, { keepScore = true } = {}) {
  state.levelIndex = levelIndex;
  state.level = generateLevel(levelIndex, baseSeed);
  const { start, sentrySpawns, spec } = state.level;
  state.player = { x: start.x, y: start.y, fx: start.x, fy: start.y, queue: [], moving: false };
  state.sentries = sentrySpawns.map((spawn, i) => ({
    x: spawn.x, y: spawn.y, fx: spawn.x, fy: spawn.y,
    queue: [], phase: i * 1.7, lookAngle: 0, repathIn: Math.random() * 1.5,
    speed: 1.55 + levelIndex * 0.22,
  }));
  state.explored = new Set();
  state.hasKey = false;
  state.gemsCollected = 0;
  state.gemCombo = 0;
  state.steps = 0;
  state.elapsed = 0;
  state.invulnerable = 0;
  state.particles = [];
  state.pathHint = [];
  if (!keepScore) {
    state.score = 0;
    state.lives = 3;
    state.totalSteps = 0;
    state.totalElapsed = 0;
  }
  revealAround(start.x, start.y);
  updateHud();
  if (spec.locked) showToast(`Level ${levelIndex + 1}: ${spec.name} — find the golden key!`);
  else showToast(`Level ${levelIndex + 1}: ${spec.name} — reach the glowing exit!`);
}

function updateHud() {
  const spec = state.level.spec;
  hud.level.textContent = `${state.levelIndex + 1} / ${LEVELS.length}`;
  hud.time.textContent = formatTime(state.elapsed);
  hud.steps.textContent = String(state.steps);
  hud.score.textContent = String(state.score);
  hud.gems.textContent = `${state.gemsCollected} / ${spec.gems}`;
  hud.key.textContent = !spec.locked ? "open" : state.hasKey ? "🗝 held" : "missing";
  hud.lives.textContent = "✦".repeat(Math.max(0, state.lives)) || "—";
  hud.chipLives.classList.toggle("warn", state.lives <= 1);
}

function showOverlay(html) {
  overlayPanel.innerHTML = html;
  overlay.classList.add("show");
  const button = overlayPanel.querySelector("button");
  if (button) button.addEventListener("click", () => { sfx.soundClick(); advanceScreen(); });
}

function hideOverlay() {
  overlay.classList.remove("show");
}

function titleScreen() {
  state.screen = "title";
  showOverlay(`
    <h2>✦ Lantern Labyrinth</h2>
    <p>Five mazes grow darker and larger. Your lantern reveals the corridors
    and fills the explorer's map — but sentries patrol the dark, and each
    touch snuffs one of your three lanterns.</p>
    <p>Fetch the <b style="color:#ffcf3f">golden key</b> to unlock the
    <b style="color:#3ddc84">glowing exit</b>, pocket every gem you dare,
    and mind the clock: fast, few-step runs score the most.</p>
    <button>Light the lantern ▶</button>
    <div class="keys"><kbd>W</kbd><kbd>A</kbd><kbd>S</kbd><kbd>D</kbd> / arrows to walk ·
    click a corridor to pathfind · <kbd>P</kbd> pause · <kbd>R</kbd> restart · <kbd>M</kbd> mute</div>`);
}

function levelClearScreen(bonus) {
  state.screen = "levelClear";
  const spec = state.level.spec;
  showOverlay(`
    <h2>Level ${state.levelIndex + 1} clear!</h2>
    <p>${spec.name} is behind you. The next maze is larger, darker,
    and better guarded.</p>
    <div class="stats">Time ${formatTime(state.elapsed)} · Steps ${state.steps} ·
    Gems ${state.gemsCollected}/${spec.gems}<br>
    Clear bonus +${bonus} · Score ${state.score}</div>
    <button>Descend to level ${state.levelIndex + 2} ▶</button>`);
}

function victoryScreen() {
  state.screen = "victory";
  showOverlay(`
    <h2>🏆 Heart of the Labyrinth!</h2>
    <p>You carried your lantern through all five mazes and out the final
    glowing door. The sentries bow to a true explorer.</p>
    <div class="stats">Total time ${formatTime(state.totalElapsed)} ·
    Total steps ${state.totalSteps}<br>Final score ${state.score}</div>
    <button>Play again ▶</button>`);
}

function gameOverScreen() {
  state.screen = "gameOver";
  showOverlay(`
    <h2>The lanterns went out…</h2>
    <p>The sentries snuffed your last flame in ${state.level.spec.name}.
    The map you drew remains — the maze remembers you.</p>
    <div class="stats">Reached level ${state.levelIndex + 1} · Score ${state.score} ·
    Steps ${state.totalSteps}</div>
    <button>Relight and retry ▶</button>`);
}

function pauseScreen() {
  state.screen = "paused";
  showOverlay(`
    <h2>Paused</h2>
    <p>The lantern waits, flame steady. Level ${state.levelIndex + 1} —
    ${state.level.spec.name}, ${formatTime(state.elapsed)} on the clock,
    ${state.steps} steps taken.</p>
    <button>Keep exploring ▶</button>
    <div class="keys"><kbd>P</kbd> or <kbd>Esc</kbd> to resume</div>`);
}

function advanceScreen() {
  if (state.screen === "title" || state.screen === "gameOver" || state.screen === "victory") {
    startLevel(0, { keepScore: false });
    state.screen = "playing";
    hideOverlay();
  } else if (state.screen === "levelClear") {
    startLevel(state.levelIndex + 1);
    state.screen = "playing";
    hideOverlay();
  } else if (state.screen === "paused") {
    state.screen = "playing";
    hideOverlay();
  }
}

function completeLevel() {
  const spec = state.level.spec;
  const timeBonus = Math.max(0, Math.round((spec.par - state.elapsed) * 10));
  const bonus = 500 + timeBonus + state.lives * 50;
  state.score += bonus;
  state.totalElapsed += state.elapsed;
  state.totalSteps += state.steps;
  burst(state.level.exit.x, state.level.exit.y, "#3ddc84", 42);
  burst(state.level.exit.x, state.level.exit.y, "#ffd166", 26);
  updateHud();
  if (state.levelIndex >= LEVELS.length - 1) {
    sfx.soundVictory();
    victoryScreen();
  } else {
    sfx.soundLevelClear();
    levelClearScreen(bonus);
  }
}

function onEnterCell(x, y) {
  state.steps++;
  revealAround(x, y);
  const { gems, key, exit } = state.level;
  for (const gem of gems) {
    if (!gem.taken && gem.x === x && gem.y === y) {
      gem.taken = true;
      state.gemsCollected++;
      state.gemCombo++;
      state.score += 100;
      burst(x, y, "#53d8fb", 14);
      sfx.soundGem(state.gemCombo);
      showToast(`Gem! +100 (${state.gemsCollected}/${state.level.spec.gems})`, 1200);
    }
  }
  if (key && !state.hasKey && key.x === x && key.y === y) {
    state.hasKey = true;
    state.score += 150;
    burst(x, y, "#ffcf3f", 24);
    sfx.soundKey();
    setTimeout(() => sfx.soundUnlock(), 260);
    showToast("🗝 Golden key! The exit is unlocked — follow the green beacon!");
  }
  if (x === exit.x && y === exit.y && !exitLocked()) completeLevel();
  updateHud();
}

function tryStep(dx, dy) {
  const { maze } = state.level;
  const player = state.player;
  const target = openNeighbours(maze, player.x, player.y)
    .find((n) => n.x === player.x + dx && n.y === player.y + dy);
  if (!target) {
    sfx.soundBump();
    return false;
  }
  if (exitLocked() && target.x === state.level.exit.x && target.y === state.level.exit.y) {
    sfx.soundBump();
    showToast("🔒 Locked! The golden key is somewhere in the dark…");
    return false;
  }
  player.queue = [{ x: target.x, y: target.y }];
  state.pathHint = [];
  return true;
}

function pathfindTo(x, y) {
  const { maze, exit } = state.level;
  const blocked = (cx, cy) => exitLocked() && cx === exit.x && cy === exit.y;
  let path = findPath(maze, state.player, { x, y }, blocked);
  if (!path && blocked(x, y)) {
    showToast("🔒 Locked! Find the golden key first.");
    sfx.soundBump();
    return;
  }
  if (!path) {
    showToast("No corridor leads there from here.");
    return;
  }
  state.player.queue = path;
  state.pathHint = path.slice();
  sfx.soundClick();
}

/** Slide an actor along its cell queue; returns true when it arrives idle. */
function moveAlong(actor, speed, dt, onArrive) {
  if (actor.queue.length === 0) {
    actor.moving = false;
    return true;
  }
  actor.moving = true;
  let budget = speed * dt;
  while (budget > 0 && actor.queue.length > 0) {
    const next = actor.queue[0];
    const dx = next.x - actor.fx;
    const dy = next.y - actor.fy;
    const dist = Math.hypot(dx, dy);
    if (dist <= budget) {
      actor.fx = next.x;
      actor.fy = next.y;
      actor.x = next.x;
      actor.y = next.y;
      actor.queue.shift();
      budget -= dist;
      if (onArrive) onArrive(next.x, next.y);
      if (state.screen !== "playing") return false;
    } else {
      actor.fx += (dx / dist) * budget;
      actor.fy += (dy / dist) * budget;
      budget = 0;
    }
  }
  return actor.queue.length === 0;
}

function updateSentries(dt) {
  const { maze } = state.level;
  for (const sentry of state.sentries) {
    sentry.lookAngle = Math.atan2(state.player.fy - sentry.fy, state.player.fx - sentry.fx);
    sentry.repathIn -= dt;
    if (sentry.queue.length === 0 || sentry.repathIn <= 0) {
      sentry.repathIn = 2.2 + Math.random() * 2;
      // Chase when the lantern is near; otherwise patrol to a random cell.
      const playerDist = Math.hypot(state.player.x - sentry.x, state.player.y - sentry.y);
      let goal;
      if (playerDist <= 4.5 && Math.random() < 0.75) {
        goal = { x: state.player.x, y: state.player.y };
      } else {
        goal = {
          x: Math.max(0, Math.min(maze.cols - 1, sentry.x + Math.floor(Math.random() * 13) - 6)),
          y: Math.max(0, Math.min(maze.rows - 1, sentry.y + Math.floor(Math.random() * 11) - 5)),
        };
      }
      const path = findPath(maze, sentry, goal);
      if (path && path.length > 0) sentry.queue = path;
    }
    moveAlong(sentry, sentry.speed, dt, null);
    const touch = Math.hypot(state.player.fx - sentry.fx, state.player.fy - sentry.fy);
    // A cold prickle of warning when a sentry closes in, at most every 6s.
    if (touch < 2.6 && touch >= 0.45 && performance.now() - state.sentryWarnAt > 6000) {
      state.sentryWarnAt = performance.now();
      showToast("👁 A sentry is close — keep moving!", 1400);
    }
    if (touch < 0.45 && state.invulnerable <= 0 && state.screen === "playing") {
      state.lives--;
      state.elapsed += 10; // a snuffed lantern costs time as well
      state.invulnerable = 2.2;
      state.gemCombo = 0;
      burst(state.player.x, state.player.y, "#ff5470", 26);
      sfx.soundHurt();
      updateHud();
      if (state.lives <= 0) {
        sfx.soundGameOver();
        gameOverScreen();
      } else {
        showToast(`💨 A sentry snuffed a lantern! +10s · ${state.lives} left`);
        // The explorer scrambles back to the entrance, map intact.
        const { start } = state.level;
        state.player.x = start.x;
        state.player.y = start.y;
        state.player.fx = start.x;
        state.player.fy = start.y;
        state.player.queue = [];
        state.pathHint = [];
        revealAround(start.x, start.y);
      }
    }
  }
}

function update(dt) {
  if (state.toastUntil && performance.now() > state.toastUntil) {
    toastEl.style.opacity = "0";
    state.toastUntil = 0;
  }
  for (const p of state.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 2.4 * dt;
  }
  state.particles = state.particles.filter((p) => p.life > 0);
  if (state.screen !== "playing") return;

  state.elapsed += dt;
  if (state.invulnerable > 0) state.invulnerable -= dt;

  // Held keys steer at each cell boundary; a click path runs to its end
  // unless a direction key interrupts it.
  if (state.heldDirs.length > 0 && state.player.queue.length === 0) {
    const dir = state.heldDirs[state.heldDirs.length - 1];
    tryStep(dir.dx, dir.dy);
  }
  const wasMoving = state.player.moving;
  moveAlong(state.player, PLAYER_SPEED, dt, (x, y) => {
    sfx.soundStep();
    onEnterCell(x, y);
    if (state.pathHint.length > 0) state.pathHint.shift();
  });
  if (wasMoving && !state.player.moving) state.pathHint = [];
  revealAround(Math.round(state.player.fx), Math.round(state.player.fy));
  updateSentries(dt);
  hud.time.textContent = formatTime(state.elapsed);
}

const KEY_DIRS = {
  ArrowUp: { dx: 0, dy: -1 }, KeyW: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 }, KeyS: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 }, KeyA: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 }, KeyD: { dx: 1, dy: 0 },
};

window.addEventListener("keydown", (event) => {
  if (KEY_DIRS[event.code]) {
    event.preventDefault();
    if (state.screen === "playing" && !state.heldDirs.includes(KEY_DIRS[event.code])) {
      state.heldDirs.push(KEY_DIRS[event.code]);
      state.player.queue = state.player.queue.slice(0, 1);
      state.pathHint = [];
    }
    return;
  }
  if (event.code === "Enter" || event.code === "Space") {
    if (state.screen !== "playing") { event.preventDefault(); advanceScreen(); }
  } else if (event.code === "KeyP" || event.code === "Escape") {
    if (state.screen === "playing") pauseScreen();
    else if (state.screen === "paused") advanceScreen();
  } else if (event.code === "KeyR" && (state.screen === "playing" || state.screen === "paused")) {
    hideOverlay();
    state.screen = "playing";
    startLevel(state.levelIndex);
  } else if (event.code === "KeyM") {
    showToast(sfx.toggleMute() ? "🔇 Sound off" : "🔊 Sound on", 1100);
  }
});

window.addEventListener("keyup", (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir) state.heldDirs = state.heldDirs.filter((d) => d !== dir);
});

board.addEventListener("click", (event) => {
  if (state.screen !== "playing") return;
  const rect = board.getBoundingClientRect();
  const layout = boardLayout(board, state.level.maze);
  const px = (event.clientX - rect.left) * (board.width / rect.width);
  const py = (event.clientY - rect.top) * (board.height / rect.height);
  const x = Math.floor((px - layout.originX) / layout.cell);
  const y = Math.floor((py - layout.originY) / layout.cell);
  const { maze } = state.level;
  if (x >= 0 && y >= 0 && x < maze.cols && y < maze.rows) pathfindTo(x, y);
});

/**
 * Staged screenshot scenes (?shot=start|play|end&seed=N): real game state,
 * driven along real paths, frozen mid-run so renders are deterministic.
 */
function stageShot(kind) {
  if (kind === "start") {
    startLevel(1, { keepScore: false });
    walkToNearestGem();
    walkAlong(findPath(state.level.maze, state.player, state.level.key) || [], 0.55);
    state.elapsed = 23.4;
    state.score += 200;
    titleScreen();
    toastEl.style.opacity = "0";
  } else if (kind === "play") {
    startLevel(2, { keepScore: false });
    state.score = 850;
    state.lives = 2;
    walkToNearestGem();
    walkToNearestGem();
    const toKey = findPath(state.level.maze, state.player, state.level.key) || [];
    walkAlong(toKey, 1);
    const toExit = findPath(state.level.maze, state.player, state.level.exit) || [];
    walkAlong(toExit, 0.45);
    state.elapsed = 58.7;
    state.screen = "playing";
    hideOverlay();
    showToast("🗝 Key held — the exit is unlocked! Sentries nearby…", 60000);
    placeSentryNearPlayer();
  } else if (kind === "end") {
    startLevel(LEVELS.length - 1, { keepScore: false });
    state.score = 4860;
    state.lives = 2;
    const toKey = findPath(state.level.maze, state.player, state.level.key) || [];
    walkAlong(toKey, 1);
    const toExit = findPath(state.level.maze, state.player, state.level.exit) || [];
    walkAlong(toExit, 1);
    // Whole map revealed for the victory backdrop.
    const { maze } = state.level;
    for (let y = 0; y < maze.rows; y++) {
      for (let x = 0; x < maze.cols; x++) state.explored.add(y * maze.cols + x);
    }
    state.elapsed = 141.2;
    state.totalElapsed = 412.6;
    state.totalSteps = state.steps + 388;
    victoryScreen();
    toastEl.style.opacity = "0";
  }
  updateHud();
}

/** Teleport-walk a fraction of a path, collecting and revealing as we go. */
function walkAlong(path, fraction) {
  const count = Math.floor(path.length * fraction);
  for (let i = 0; i < count; i++) {
    const cell = path[i];
    state.player.x = cell.x;
    state.player.y = cell.y;
    state.player.fx = cell.x;
    state.player.fy = cell.y;
    state.steps++;
    revealAround(cell.x, cell.y);
    for (const gem of state.level.gems) {
      if (!gem.taken && gem.x === cell.x && gem.y === cell.y) {
        gem.taken = true;
        state.gemsCollected++;
        state.score += 100;
      }
    }
    const key = state.level.key;
    if (key && key.x === cell.x && key.y === cell.y) state.hasKey = true;
  }
}

/** Staging helper: detour to the closest uncollected gem, collecting en route. */
function walkToNearestGem() {
  let best = null;
  for (const gem of state.level.gems) {
    if (gem.taken) continue;
    const path = findPath(state.level.maze, state.player, gem);
    if (path && (!best || path.length < best.length)) best = path;
  }
  if (best) walkAlong(best, 1);
}

function placeSentryNearPlayer() {
  const { maze } = state.level;
  const near = findPath(maze, state.player, state.level.exit) || [];
  state.sentries.forEach((sentry, i) => {
    const cell = near[Math.min(near.length - 1, 4 + i * 5)] || state.level.exit;
    sentry.x = cell.x;
    sentry.y = cell.y;
    sentry.fx = cell.x;
    sentry.fy = cell.y;
    sentry.queue = [];
  });
}

// Boot: a live maze behind the title, or a staged scene for screenshots.
startLevel(0, { keepScore: false });
if (shotMode) stageShot(shotMode);
else titleScreen();

let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  if (!shotMode) update(dt);
  else if (state.toastUntil && now > state.toastUntil) toastEl.style.opacity = "0";
  drawBoard(boardCtx, state, now);
  drawMinimap(minimapCtx, state);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
