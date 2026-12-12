// Tideglass Maze — game state, movement, wardens, scoring and input.
// Swim the glass labyrinth, gather three prisms, open the Sun Gate, escape.

import { DIRS, cellIndex, distanceField, findPath, generateMaze, openNeighbours, placeLandmarks } from "./maze.js";
import { VIEW, boardGeometry, cellCentre, drawGame } from "./render.js";
import { TideglassAudio } from "./audio.js";

const LEVELS = [
  { cols: 23, rows: 15, wardens: 1, braid: 0.16, sight: 5 },
  { cols: 27, rows: 17, wardens: 2, braid: 0.13, sight: 4.6 },
  { cols: 31, rows: 19, wardens: 3, braid: 0.1, sight: 4.2 },
];
const BASE_SEED = 20261212;

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
const audio = new TideglassAudio();
const params = new URLSearchParams(window.location.search);
const shotMode = params.get("shot");

const state = {
  phase: "title",
  level: 1,
  maze: null,
  exit: { x: 0, y: 0 },
  prisms: [],
  prismsHeld: 0,
  player: { cellX: 0, cellY: 0, renderX: 0, renderY: 0, fromX: 0, fromY: 0, toX: 0, toY: 0, moveT: 1 },
  wardens: [],
  explored: new Set(),
  trail: new Set(),
  particles: [],
  elapsedMs: 0,
  totalElapsedMs: 0,
  steps: 0,
  totalSteps: 0,
  score: 0,
  stamina: 1,
  sightRadius: 5,
  message: "Find the three prisms.",
  wardenWarning: false,
  caughtCount: 0,
  caughtFlashMs: 0,
  invulnerableMs: 0,
  clickPath: [],
};

const heldKeys = new Set();
let queuedDirection = null;
let lastFrameMs = performance.now();
let wardenSoundCooldownMs = 0;

function startLevel(level, keepTotals) {
  const config = LEVELS[level - 1];
  const seed = BASE_SEED + level * 101;
  state.level = level;
  state.maze = generateMaze(config.cols, config.rows, seed, config.braid);
  const landmarks = placeLandmarks(state.maze, 3, seed);
  state.exit = landmarks.exit;
  state.prisms = landmarks.prisms;
  state.prismsHeld = 0;
  state.sightRadius = config.sight;
  state.player = { cellX: 0, cellY: 0, renderX: 0, renderY: 0, fromX: 0, fromY: 0, toX: 0, toY: 0, moveT: 1 };
  state.explored = new Set();
  state.trail = new Set([0]);
  state.particles = [];
  state.elapsedMs = 0;
  state.steps = 0;
  state.stamina = 1;
  state.clickPath = [];
  state.wardenWarning = false;
  state.invulnerableMs = 1500;
  state.message = level === 1
    ? "Three prisms are hidden in the glass. The gold Sun Gate is charted on your map."
    : `Deeper water: ${config.wardens} wardens patrol this maze.`;
  if (!keepTotals) {
    state.totalElapsedMs = 0;
    state.totalSteps = 0;
    state.score = 0;
    state.caughtCount = 0;
  }
  state.wardens = spawnWardens(config.wardens, seed);
  revealAroundPlayer();
}

function spawnWardens(count, seed) {
  const dist = distanceField(state.maze, 0, 0);
  const farCells = state.maze.cells
    .filter((cell) => dist[cellIndex(state.maze, cell.x, cell.y)] > 18)
    .filter((cell) => !(cell.x === state.exit.x && cell.y === state.exit.y));
  const wardens = [];
  for (let i = 0; i < count && farCells.length > 0; i += 1) {
    const pick = farCells[Math.floor(((seed * (i + 3)) % 97) / 97 * farCells.length)];
    wardens.push({
      cellX: pick.x, cellY: pick.y,
      renderX: pick.x, renderY: pick.y,
      fromX: pick.x, fromY: pick.y, toX: pick.x, toY: pick.y,
      moveT: 1, waitMs: i * 900, phase: i * 2.3, hunting: false,
    });
  }
  return wardens;
}

function revealAroundPlayer() {
  const radius = Math.ceil(state.sightRadius - 1.4);
  for (let y = state.player.cellY - radius; y <= state.player.cellY + radius; y += 1) {
    for (let x = state.player.cellX - radius; x <= state.player.cellX + radius; x += 1) {
      if (x < 0 || y < 0 || x >= state.maze.cols || y >= state.maze.rows) continue;
      const dx = x - state.player.cellX;
      const dy = y - state.player.cellY;
      if (Math.sqrt(dx * dx + dy * dy) <= state.sightRadius - 1.1) {
        state.explored.add(cellIndex(state.maze, x, y));
      }
    }
  }
}

function burstParticles(cellX, cellY, colour, count) {
  const geometry = boardGeometry(state.maze);
  const centre = cellCentre(geometry, cellX, cellY);
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2;
    state.particles.push({
      x: centre.x, y: centre.y,
      vx: Math.cos(angle) * (0.6 + (i % 5) * 0.22),
      vy: Math.sin(angle) * (0.6 + (i % 5) * 0.22) - 0.4,
      size: 2 + (i % 3), life: 1, colour,
    });
  }
}

function tryStep(direction) {
  const player = state.player;
  if (player.moveT < 1) {
    queuedDirection = direction;
    return;
  }
  const cell = state.maze.cells[cellIndex(state.maze, player.cellX, player.cellY)];
  if (cell.walls[direction.wall]) {
    audio.bump();
    state.message = "Glass wall. The chart on the right remembers every corridor you have seen.";
    return;
  }
  player.fromX = player.cellX;
  player.fromY = player.cellY;
  player.toX = player.cellX + direction.dx;
  player.toY = player.cellY + direction.dy;
  player.moveT = 0;
}

function arriveAtCell() {
  const player = state.player;
  player.cellX = player.toX;
  player.cellY = player.toY;
  player.renderX = player.cellX;
  player.renderY = player.cellY;
  state.steps += 1;
  state.totalSteps += 1;
  state.trail.add(cellIndex(state.maze, player.cellX, player.cellY));
  revealAroundPlayer();
  audio.step(isSprinting());
  state.prisms.forEach((prism, index) => {
    if (!prism.taken && prism.x === player.cellX && prism.y === player.cellY) {
      prism.taken = true;
      state.prismsHeld += 1;
      state.score += 300;
      burstParticles(prism.x, prism.y, ["#ff5da2", "#ffb84d", "#4dd8ff"][index], 26);
      audio.prism(state.prismsHeld);
      if (state.prismsHeld >= 3) {
        state.message = "All three prisms! The Sun Gate is open — swim for the gold arch.";
        audio.gateOpen();
        burstParticles(state.exit.x, state.exit.y, "#ffd75e", 34);
      } else {
        state.message = `Prism ${state.prismsHeld} of 3 secured. ${3 - state.prismsHeld} still hidden in the glass.`;
      }
    }
  });
  if (player.cellX === state.exit.x && player.cellY === state.exit.y) {
    if (state.prismsHeld >= 3) {
      completeLevel();
    } else {
      state.message = `The Sun Gate is sealed. It needs ${3 - state.prismsHeld} more prism${3 - state.prismsHeld === 1 ? "" : "s"}.`;
      audio.bump();
    }
  }
}

function completeLevel() {
  const timeBonus = Math.max(0, 900 - Math.floor(state.elapsedMs / 1000) * 3);
  const stepBonus = Math.max(0, 600 - state.steps * 2);
  state.score += 1000 + timeBonus + stepBonus;
  burstParticles(state.exit.x, state.exit.y, "#ffd75e", 44);
  audio.levelClear();
  state.phase = state.level >= 3 ? "victory" : "levelclear";
}

function isSprinting() {
  return heldKeys.has("shift") && state.stamina > 0.02;
}

function directionFromKeys() {
  if (heldKeys.has("arrowup") || heldKeys.has("w")) return DIRS[0];
  if (heldKeys.has("arrowright") || heldKeys.has("d")) return DIRS[1];
  if (heldKeys.has("arrowdown") || heldKeys.has("s")) return DIRS[2];
  if (heldKeys.has("arrowleft") || heldKeys.has("a")) return DIRS[3];
  return null;
}

function updatePlayer(deltaMs) {
  const player = state.player;
  const sprinting = isSprinting() && player.moveT < 1;
  state.stamina = Math.max(0, Math.min(1, state.stamina + (sprinting ? -deltaMs / 2600 : deltaMs / 4200)));
  if (player.moveT < 1) {
    const speed = sprinting ? 7.2 : 4.6;
    player.moveT = Math.min(1, player.moveT + (deltaMs / 1000) * speed);
    const ease = player.moveT;
    player.renderX = player.fromX + (player.toX - player.fromX) * ease;
    player.renderY = player.fromY + (player.toY - player.fromY) * ease;
    if (player.moveT >= 1) arriveAtCell();
    return;
  }
  if (state.phase !== "playing") return;
  const keyDirection = directionFromKeys() || queuedDirection;
  queuedDirection = null;
  if (keyDirection) {
    state.clickPath = [];
    tryStep(keyDirection);
    return;
  }
  if (state.clickPath.length > 0) {
    const next = state.clickPath.shift();
    const dx = next.x - player.cellX;
    const dy = next.y - player.cellY;
    const direction = DIRS.find((dir) => dir.dx === dx && dir.dy === dy);
    if (direction) tryStep(direction);
  }
}

function updateWardens(deltaMs) {
  const playerDist = distanceField(state.maze, state.player.cellX, state.player.cellY);
  let anyHunting = false;
  for (const warden of state.wardens) {
    const myDist = playerDist[cellIndex(state.maze, warden.cellX, warden.cellY)];
    warden.hunting = myDist >= 0 && myDist <= 7;
    if (warden.hunting) anyHunting = true;
    if (warden.moveT < 1) {
      const speed = warden.hunting ? 3.1 : 2.0;
      warden.moveT = Math.min(1, warden.moveT + (deltaMs / 1000) * speed);
      warden.renderX = warden.fromX + (warden.toX - warden.fromX) * warden.moveT;
      warden.renderY = warden.fromY + (warden.toY - warden.fromY) * warden.moveT;
      if (warden.moveT >= 1) {
        warden.cellX = warden.toX;
        warden.cellY = warden.toY;
        warden.waitMs = warden.hunting ? 60 : 260;
      }
      continue;
    }
    warden.waitMs -= deltaMs;
    if (warden.waitMs > 0) continue;
    let nextCell = null;
    if (warden.hunting) {
      const path = findPath(state.maze, warden.cellX, warden.cellY, state.player.cellX, state.player.cellY);
      nextCell = path[0] || null;
    } else {
      const options = openNeighbours(state.maze, warden.cellX, warden.cellY)
        .filter((option) => !(option.x === warden.fromX && option.y === warden.fromY));
      const pool = options.length > 0 ? options : openNeighbours(state.maze, warden.cellX, warden.cellY);
      nextCell = pool[Math.floor(Math.random() * pool.length)] || null;
    }
    if (!nextCell) continue;
    warden.fromX = warden.cellX;
    warden.fromY = warden.cellY;
    warden.toX = nextCell.x;
    warden.toY = nextCell.y;
    warden.moveT = 0;
  }
  state.wardenWarning = anyHunting;
  if (anyHunting && wardenSoundCooldownMs <= 0) {
    audio.wardenNear();
    wardenSoundCooldownMs = 1400;
  }
  wardenSoundCooldownMs = Math.max(0, wardenSoundCooldownMs - deltaMs);
  checkCaught();
}

function checkCaught() {
  if (state.phase !== "playing" || state.invulnerableMs > 0) return;
  for (const warden of state.wardens) {
    const dx = warden.renderX - state.player.renderX;
    const dy = warden.renderY - state.player.renderY;
    if (dx * dx + dy * dy < 0.32) {
      state.caughtCount += 1;
      state.score = Math.max(0, state.score - 250);
      state.elapsedMs += 10000;
      state.totalElapsedMs += 10000;
      state.caughtFlashMs = 700;
      state.invulnerableMs = 2500;
      burstParticles(state.player.cellX, state.player.cellY, "#ff4d6d", 30);
      audio.caught();
      state.player.cellX = 0;
      state.player.cellY = 0;
      state.player.renderX = 0;
      state.player.renderY = 0;
      state.player.fromX = 0;
      state.player.fromY = 0;
      state.player.toX = 0;
      state.player.toY = 0;
      state.player.moveT = 1;
      state.clickPath = [];
      state.message = "A warden dragged you back to the entry pool. +10 seconds, −250 points. Your prisms stay safe.";
      revealAroundPlayer();
      return;
    }
  }
}

function updateParticles(deltaMs) {
  const scale = deltaMs / 16.7;
  state.particles = state.particles.filter((particle) => particle.life > 0);
  for (const particle of state.particles) {
    particle.x += particle.vx * scale;
    particle.y += particle.vy * scale;
    particle.vy -= 0.012 * scale;
    particle.life -= 0.016 * scale;
  }
}

function advanceRun() {
  audio.ensureStarted();
  if (state.phase === "title") {
    state.phase = "playing";
  } else if (state.phase === "paused") {
    state.phase = "playing";
  } else if (state.phase === "levelclear") {
    startLevel(state.level + 1, true);
    state.phase = "playing";
  } else if (state.phase === "victory") {
    startLevel(1, false);
    state.phase = "playing";
  }
}

window.addEventListener("keydown", (event) => {
  const key = event.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
  heldKeys.add(key);
  if (key === "enter" || key === " ") advanceRun();
  if (key === "p" && state.phase === "playing") state.phase = "paused";
  else if (key === "p" && state.phase === "paused") state.phase = "playing";
  if (key === "r" && (state.phase === "playing" || state.phase === "paused")) {
    startLevel(state.level, true);
    state.phase = "playing";
  }
  if (key === "m") {
    audio.muted = !audio.muted;
    state.message = audio.muted ? "Sound muted." : "Sound on.";
  }
  const direction = { arrowup: DIRS[0], w: DIRS[0], arrowright: DIRS[1], d: DIRS[1], arrowdown: DIRS[2], s: DIRS[2], arrowleft: DIRS[3], a: DIRS[3] }[key];
  if (direction && state.phase === "playing") {
    state.clickPath = [];
    tryStep(direction);
  }
});

window.addEventListener("keyup", (event) => {
  heldKeys.delete(event.key.toLowerCase());
});

canvas.addEventListener("click", (event) => {
  audio.ensureStarted();
  if (state.phase !== "playing") {
    advanceRun();
    return;
  }
  const rect = canvas.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * VIEW.width;
  const py = ((event.clientY - rect.top) / rect.height) * VIEW.height;
  const geometry = boardGeometry(state.maze);
  const cellX = Math.floor((px - geometry.x) / geometry.tile);
  const cellY = Math.floor((py - geometry.y) / geometry.tile);
  if (cellX < 0 || cellY < 0 || cellX >= state.maze.cols || cellY >= state.maze.rows) return;
  if (!state.explored.has(cellIndex(state.maze, cellX, cellY))) {
    state.message = "That water is uncharted. Swim closer and your chart will fill in.";
    return;
  }
  state.clickPath = findPath(state.maze, state.player.cellX, state.player.cellY, cellX, cellY);
  if (state.clickPath.length > 0) state.message = "Course charted. Any arrow key takes back control.";
});

// Deterministic staged scenes for the entry screenshots: real game state,
// reached the same way a player reaches it, frozen for the camera.
function stageShotScene(which) {
  if (which === "1") {
    startLevel(1, false);
    walkSolutionToward(state.prisms[0], 0.62);
    collectPrismForShot(0);
    state.elapsedMs = 74000;
    state.totalElapsedMs = 74000;
    state.score = 300;
    state.message = "One prism secured. The Sun Gate waits, charted in gold.";
  } else if (which === "2") {
    startLevel(2, false);
    state.score = 1750;
    collectPrismForShot(0);
    collectPrismForShot(1);
    walkSolutionToward(state.prisms[2], 0.45);
    state.elapsedMs = 128000;
    state.totalElapsedMs = 214000;
    state.message = "Sprint — a warden is on your trail!";
    placeWardenNearPlayer();
  } else if (which === "3") {
    startLevel(3, false);
    state.score = 3400;
    collectPrismForShot(0);
    collectPrismForShot(1);
    collectPrismForShot(2);
    walkSolutionToward(state.exit, 0.86);
    state.elapsedMs = 176000;
    state.totalElapsedMs = 402000;
    state.message = "All three prisms! The Sun Gate is open — swim for the gold arch.";
  } else if (which === "4") {
    startLevel(3, false);
    state.score = 5210;
    state.totalElapsedMs = 438000;
    state.totalSteps = 612;
    state.caughtCount = 1;
    collectPrismForShot(0);
    collectPrismForShot(1);
    collectPrismForShot(2);
    walkSolutionToward(state.exit, 0.97);
    state.phase = "victory";
    return;
  }
  state.phase = "playing";
}

function collectPrismForShot(index) {
  if (state.prisms[index] && !state.prisms[index].taken) {
    state.prisms[index].taken = true;
    state.prismsHeld += 1;
  }
}

function walkSolutionToward(target, fraction) {
  const path = findPath(state.maze, 0, 0, target.x, target.y);
  const stop = Math.max(1, Math.floor(path.length * fraction));
  for (let i = 0; i < stop; i += 1) {
    state.player.cellX = path[i].x;
    state.player.cellY = path[i].y;
    state.steps += 1;
    state.totalSteps += 1;
    state.trail.add(cellIndex(state.maze, path[i].x, path[i].y));
    revealAroundPlayer();
  }
  state.player.renderX = state.player.cellX;
  state.player.renderY = state.player.cellY;
  state.player.fromX = state.player.cellX;
  state.player.fromY = state.player.cellY;
  state.player.toX = state.player.cellX;
  state.player.toY = state.player.cellY;
  state.player.moveT = 1;
}

function placeWardenNearPlayer() {
  const dist = distanceField(state.maze, state.player.cellX, state.player.cellY);
  const candidates = state.maze.cells
    .filter((cell) => dist[cellIndex(state.maze, cell.x, cell.y)] === 3);
  if (candidates.length === 0 || state.wardens.length === 0) return;
  const spot = candidates[Math.floor(candidates.length / 2)];
  const warden = state.wardens[0];
  warden.cellX = spot.x;
  warden.cellY = spot.y;
  warden.renderX = spot.x;
  warden.renderY = spot.y;
  warden.fromX = spot.x;
  warden.fromY = spot.y;
  warden.toX = spot.x;
  warden.toY = spot.y;
  warden.hunting = true;
  state.explored.add(cellIndex(state.maze, spot.x, spot.y));
  state.wardenWarning = true;
}

function frame(nowMs) {
  const deltaMs = Math.min(50, nowMs - lastFrameMs);
  lastFrameMs = nowMs;
  if (state.phase === "playing" && !shotMode) {
    state.elapsedMs += deltaMs;
    state.totalElapsedMs += deltaMs;
    state.invulnerableMs = Math.max(0, state.invulnerableMs - deltaMs);
    updatePlayer(deltaMs);
    updateWardens(deltaMs);
  }
  state.caughtFlashMs = Math.max(0, state.caughtFlashMs - deltaMs);
  updateParticles(deltaMs);
  drawGame(ctx, state, shotMode ? 2400 : nowMs);
  window.requestAnimationFrame(frame);
}

startLevel(1, false);
if (shotMode) stageShotScene(shotMode);
window.requestAnimationFrame(frame);
