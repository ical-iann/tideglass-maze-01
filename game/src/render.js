// Tideglass Maze rendering: a glass labyrinth under shallow sea light.
// Everything is drawn with canvas paths — no images, no fonts to load.

export const VIEW = { width: 1280, height: 720, boardX: 26, boardY: 104, boardW: 852, boardH: 590 };
export const PRISM_COLOURS = ["#ff5da2", "#ffb84d", "#4dd8ff"];

export function boardGeometry(maze) {
  const tile = Math.floor(Math.min(VIEW.boardW / maze.cols, VIEW.boardH / maze.rows));
  const width = tile * maze.cols;
  const height = tile * maze.rows;
  return {
    tile,
    x: VIEW.boardX + Math.floor((VIEW.boardW - width) / 2),
    y: VIEW.boardY + Math.floor((VIEW.boardH - height) / 2),
    width,
    height,
  };
}

export function cellCentre(geometry, cellX, cellY) {
  return {
    x: geometry.x + (cellX + 0.5) * geometry.tile,
    y: geometry.y + (cellY + 0.5) * geometry.tile,
  };
}

function roundedRect(ctx, x, y, width, height, radius) {
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + width, y, x + width, y + height, radius);
  ctx.arcTo(x + width, y + height, x, y + height, radius);
  ctx.arcTo(x, y + height, x, y, radius);
  ctx.arcTo(x, y, x + width, y, radius);
  ctx.closePath();
}

function drawSeaBackdrop(ctx, timeMs) {
  const gradient = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  gradient.addColorStop(0, "#07304a");
  gradient.addColorStop(0.55, "#052638");
  gradient.addColorStop(1, "#031623");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Deterministic plankton sparkle so screenshots are stable.
  for (let i = 0; i < 130; i += 1) {
    const x = (i * 173 + 41) % VIEW.width;
    const y = (i * 97 + 23) % VIEW.height;
    const twinkle = 0.25 + 0.35 * Math.abs(Math.sin(timeMs / 900 + i));
    ctx.fillStyle = `rgba(150, 230, 255, ${twinkle * 0.5})`;
    ctx.beginPath();
    ctx.arc(x, y, i % 7 === 0 ? 2.2 : 1.2, 0, Math.PI * 2);
    ctx.fill();
  }
  // Slow god-rays from the surface.
  ctx.save();
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = "#bdf3ff";
  for (let i = 0; i < 5; i += 1) {
    const sway = Math.sin(timeMs / 2600 + i * 1.7) * 26;
    ctx.beginPath();
    ctx.moveTo(120 + i * 260 + sway, 0);
    ctx.lineTo(210 + i * 260 + sway, 0);
    ctx.lineTo(90 + i * 260 - sway, VIEW.height);
    ctx.lineTo(-40 + i * 260 - sway, VIEW.height);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function drawHeader(ctx, state) {
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#eafcff";
  ctx.font = "800 34px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("TIDEGLASS MAZE", 26, 40);
  ctx.font = "600 15px system-ui, sans-serif";
  ctx.fillStyle = "#8fd8ea";
  ctx.fillText("Gather the three prisms. Open the Sun Gate. Outrun the current wardens.", 28, 70);
  const chips = [
    ["LEVEL", `${state.level} / 3`],
    ["TIME", formatTime(state.elapsedMs)],
    ["STEPS", String(state.steps)],
    ["PRISMS", `${state.prismsHeld} / 3`],
    ["SCORE", String(state.score)],
  ];
  chips.forEach(([label, value], index) => {
    const x = 640 + index * 124;
    roundedRect(ctx, x, 16, 114, 58, 12);
    ctx.fillStyle = "rgba(10, 58, 82, 0.88)";
    ctx.fill();
    ctx.strokeStyle = "rgba(110, 220, 245, 0.45)";
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.fillStyle = "#7fc9de";
    ctx.font = "700 11px system-ui, sans-serif";
    ctx.fillText(label, x + 57, 32);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 22px system-ui, sans-serif";
    ctx.fillText(value, x + 57, 56);
  });
}

export function formatTime(ms) {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function visibilityAt(state, cellX, cellY) {
  const dx = cellX - state.player.cellX;
  const dy = cellY - state.player.cellY;
  const distance = Math.sqrt(dx * dx + dy * dy);
  if (distance <= state.sightRadius) return 1;
  if (state.explored.has(cellY * state.maze.cols + cellX)) return 0.42;
  return 0.1;
}

function drawMazeFloor(ctx, state, geometry) {
  const { maze } = state;
  roundedRect(ctx, geometry.x - 10, geometry.y - 10, geometry.width + 20, geometry.height + 20, 18);
  ctx.fillStyle = "#04202f";
  ctx.fill();
  ctx.strokeStyle = "rgba(120, 225, 250, 0.55)";
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const cell of maze.cells) {
    const light = visibilityAt(state, cell.x, cell.y);
    const px = geometry.x + cell.x * geometry.tile;
    const py = geometry.y + cell.y * geometry.tile;
    const checker = (cell.x + cell.y) % 2 === 0;
    const base = checker ? [13, 74, 96] : [10, 62, 84];
    ctx.fillStyle = `rgba(${base[0]}, ${base[1]}, ${base[2]}, ${0.25 + light * 0.75})`;
    ctx.fillRect(px, py, geometry.tile, geometry.tile);
    if (light > 0.9 && (cell.x * 7 + cell.y * 13) % 11 === 0) {
      ctx.fillStyle = "rgba(190, 245, 255, 0.16)";
      ctx.beginPath();
      ctx.arc(px + geometry.tile * 0.3, py + geometry.tile * 0.35, 2, 0, Math.PI * 2);
      ctx.arc(px + geometry.tile * 0.68, py + geometry.tile * 0.62, 1.4, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  // Breadcrumb trail of where the diver has actually walked.
  ctx.fillStyle = "rgba(255, 226, 150, 0.5)";
  for (const index of state.trail) {
    const x = index % maze.cols;
    const y = Math.floor(index / maze.cols);
    if (visibilityAt(state, x, y) < 0.4) continue;
    const centre = cellCentre(geometry, x, y);
    ctx.beginPath();
    ctx.arc(centre.x, centre.y, Math.max(2, geometry.tile * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGlassWalls(ctx, state, geometry) {
  const { maze } = state;
  ctx.lineCap = "round";
  for (const cell of maze.cells) {
    const light = visibilityAt(state, cell.x, cell.y);
    const px = geometry.x + cell.x * geometry.tile;
    const py = geometry.y + cell.y * geometry.tile;
    const t = geometry.tile;
    const segments = [
      [px, py, px + t, py],
      [px + t, py, px + t, py + t],
      [px, py + t, px + t, py + t],
      [px, py, px, py + t],
    ];
    cell.walls.forEach((isWall, side) => {
      if (!isWall) return;
      const [x1, y1, x2, y2] = segments[side];
      ctx.strokeStyle = `rgba(8, 42, 60, ${0.35 + light * 0.65})`;
      ctx.lineWidth = Math.max(5, t * 0.24);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(140, 232, 252, ${0.12 + light * 0.72})`;
      ctx.lineWidth = Math.max(2, t * 0.1);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    });
  }
}

function drawPrism(ctx, x, y, size, colour, timeMs, index) {
  const bob = Math.sin(timeMs / 420 + index * 2.1) * size * 0.12;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.shadowColor = colour;
  ctx.shadowBlur = 18;
  ctx.rotate(Math.sin(timeMs / 700 + index) * 0.18);
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.62, 0);
  ctx.lineTo(0, size);
  ctx.lineTo(-size * 0.62, 0);
  ctx.closePath();
  ctx.fillStyle = colour;
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.beginPath();
  ctx.moveTo(0, -size);
  ctx.lineTo(size * 0.62, 0);
  ctx.lineTo(0, 0);
  ctx.closePath();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.fill();
  ctx.restore();
}

function drawSunGate(ctx, state, geometry, timeMs) {
  const centre = cellCentre(geometry, state.exit.x, state.exit.y);
  const t = geometry.tile;
  const open = state.prismsHeld >= 3;
  const pulse = 0.75 + 0.25 * Math.sin(timeMs / 380);
  ctx.save();
  ctx.translate(centre.x, centre.y);
  const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, t * 1.5);
  glow.addColorStop(0, open ? `rgba(255, 214, 90, ${0.75 * pulse})` : "rgba(255, 190, 80, 0.34)");
  glow.addColorStop(1, "rgba(255, 190, 80, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(0, 0, t * 1.5, 0, Math.PI * 2);
  ctx.fill();
  // Arch
  ctx.strokeStyle = open ? "#ffd75e" : "#c99b45";
  ctx.lineWidth = Math.max(3, t * 0.14);
  ctx.beginPath();
  ctx.arc(0, t * 0.34, t * 0.42, Math.PI, 0);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-t * 0.42, t * 0.34);
  ctx.lineTo(-t * 0.42, t * 0.48);
  ctx.moveTo(t * 0.42, t * 0.34);
  ctx.lineTo(t * 0.42, t * 0.48);
  ctx.stroke();
  // Sun disc
  ctx.fillStyle = open ? "#fff3b0" : "#e8c877";
  ctx.beginPath();
  ctx.arc(0, -t * 0.05, t * 0.2, 0, Math.PI * 2);
  ctx.fill();
  for (let i = 0; i < 8; i += 1) {
    const angle = (i / 8) * Math.PI * 2 + timeMs / 2400;
    ctx.strokeStyle = open ? "#ffd75e" : "#b98d3e";
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(Math.cos(angle) * t * 0.26, -t * 0.05 + Math.sin(angle) * t * 0.26);
    ctx.lineTo(Math.cos(angle) * t * 0.36, -t * 0.05 + Math.sin(angle) * t * 0.36);
    ctx.stroke();
  }
  if (!open) {
    // Three empty sockets show exactly what the gate still needs.
    PRISM_COLOURS.forEach((colour, index) => {
      ctx.beginPath();
      ctx.arc((index - 1) * t * 0.3, t * 0.42, t * 0.09, 0, Math.PI * 2);
      ctx.fillStyle = index < state.prismsHeld ? colour : "rgba(20,40,55,0.9)";
      ctx.fill();
      ctx.strokeStyle = colour;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    });
  }
  ctx.restore();
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "800 12px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText(open ? "SUN GATE — OPEN" : "SUN GATE", centre.x, centre.y - t * 0.78);
}

function drawWarden(ctx, warden, geometry, timeMs) {
  const centre = cellCentre(geometry, warden.renderX, warden.renderY);
  const t = geometry.tile;
  const sway = Math.sin(timeMs / 300 + warden.phase) * t * 0.06;
  ctx.save();
  ctx.translate(centre.x + sway, centre.y);
  ctx.shadowColor = "#b06bff";
  ctx.shadowBlur = 16;
  // Jelly bell
  ctx.beginPath();
  ctx.arc(0, -t * 0.08, t * 0.34, Math.PI, 0);
  ctx.quadraticCurveTo(t * 0.34, t * 0.16, t * 0.18, t * 0.14);
  ctx.quadraticCurveTo(0, t * 0.26, -t * 0.18, t * 0.14);
  ctx.quadraticCurveTo(-t * 0.34, t * 0.16, -t * 0.34, -t * 0.08);
  ctx.closePath();
  const gradient = ctx.createLinearGradient(0, -t * 0.45, 0, t * 0.3);
  gradient.addColorStop(0, "#c99aff");
  gradient.addColorStop(1, "#6d2fb8");
  ctx.fillStyle = gradient;
  ctx.fill();
  ctx.shadowBlur = 0;
  // Tentacles
  ctx.strokeStyle = "rgba(190, 130, 255, 0.9)";
  ctx.lineWidth = 2.4;
  for (let i = -2; i <= 2; i += 1) {
    ctx.beginPath();
    ctx.moveTo(i * t * 0.13, t * 0.16);
    ctx.quadraticCurveTo(i * t * 0.13 + Math.sin(timeMs / 240 + i) * 4, t * 0.34, i * t * 0.13, t * 0.5);
    ctx.stroke();
  }
  // Eyes track the diver when hunting.
  ctx.fillStyle = warden.hunting ? "#ff4d6d" : "#2a1052";
  ctx.beginPath();
  ctx.arc(-t * 0.13, -t * 0.14, t * 0.055, 0, Math.PI * 2);
  ctx.arc(t * 0.13, -t * 0.14, t * 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawDiver(ctx, state, geometry, timeMs) {
  const centre = cellCentre(geometry, state.player.renderX, state.player.renderY);
  const t = geometry.tile;
  const glow = ctx.createRadialGradient(centre.x, centre.y, 2, centre.x, centre.y, t * 2.6);
  glow.addColorStop(0, "rgba(255, 240, 190, 0.5)");
  glow.addColorStop(1, "rgba(255, 240, 190, 0)");
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(centre.x, centre.y, t * 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.save();
  ctx.translate(centre.x, centre.y + Math.sin(timeMs / 360) * 1.6);
  // Fins
  ctx.fillStyle = "#ffb84d";
  ctx.beginPath();
  ctx.moveTo(-t * 0.12, t * 0.3);
  ctx.lineTo(-t * 0.34, t * 0.52);
  ctx.lineTo(-t * 0.02, t * 0.46);
  ctx.closePath();
  ctx.moveTo(t * 0.12, t * 0.3);
  ctx.lineTo(t * 0.34, t * 0.52);
  ctx.lineTo(t * 0.02, t * 0.46);
  ctx.closePath();
  ctx.fill();
  // Suit
  ctx.fillStyle = "#ff7a59";
  roundedRect(ctx, -t * 0.2, -t * 0.08, t * 0.4, t * 0.44, t * 0.16);
  ctx.fill();
  // Helmet
  ctx.beginPath();
  ctx.arc(0, -t * 0.24, t * 0.27, 0, Math.PI * 2);
  ctx.fillStyle = "#ffe8c9";
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#d98e4a";
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(t * 0.05, -t * 0.26, t * 0.17, 0, Math.PI * 2);
  ctx.fillStyle = "rgba(120, 220, 245, 0.55)";
  ctx.fill();
  ctx.fillStyle = "#17384a";
  ctx.beginPath();
  ctx.arc(-t * 0.02, -t * 0.27, 2.4, 0, Math.PI * 2);
  ctx.arc(t * 0.13, -t * 0.27, 2.4, 0, Math.PI * 2);
  ctx.fill();
  // Lantern in hand
  ctx.fillStyle = "#ffd75e";
  ctx.shadowColor = "#ffd75e";
  ctx.shadowBlur = 14;
  ctx.beginPath();
  ctx.arc(t * 0.34, t * 0.12, t * 0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 11px system-ui, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("YOU", centre.x, centre.y - t * 0.72);
}

function drawParticles(ctx, state) {
  for (const particle of state.particles) {
    ctx.globalAlpha = Math.max(0, particle.life);
    ctx.fillStyle = particle.colour;
    ctx.beginPath();
    ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawMinimap(ctx, state, x, y, width) {
  const { maze } = state;
  const tile = Math.min(width / maze.cols, 190 / maze.rows);
  const mapWidth = tile * maze.cols;
  const mapHeight = tile * maze.rows;
  const originX = x + (width - mapWidth) / 2;
  ctx.fillStyle = "#d9f6ff";
  ctx.font = "800 14px system-ui, sans-serif";
  ctx.textAlign = "left";
  ctx.fillText("CHART — fills as you explore", x, y - 12);
  roundedRect(ctx, originX - 6, y - 6, mapWidth + 12, mapHeight + 12, 10);
  ctx.fillStyle = "rgba(4, 30, 46, 0.95)";
  ctx.fill();
  ctx.strokeStyle = "rgba(110, 220, 245, 0.4)";
  ctx.stroke();
  for (const cell of maze.cells) {
    const index = cell.y * maze.cols + cell.x;
    if (!state.explored.has(index)) continue;
    ctx.fillStyle = (cell.x + cell.y) % 2 === 0 ? "#155e7d" : "#114e6b";
    ctx.fillRect(originX + cell.x * tile, y + cell.y * tile, tile, tile);
  }
  state.prisms.forEach((prism, index) => {
    if (prism.taken || !state.explored.has(prism.y * maze.cols + prism.x)) return;
    ctx.fillStyle = PRISM_COLOURS[index];
    ctx.beginPath();
    ctx.arc(originX + (prism.x + 0.5) * tile, y + (prism.y + 0.5) * tile, Math.max(3, tile * 0.34), 0, Math.PI * 2);
    ctx.fill();
  });
  // The gate is always charted: it is worth finding, not a secret.
  ctx.fillStyle = state.prismsHeld >= 3 ? "#ffd75e" : "#c99b45";
  ctx.beginPath();
  ctx.arc(originX + (state.exit.x + 0.5) * tile, y + (state.exit.y + 0.5) * tile, Math.max(4, tile * 0.42), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(originX + (state.player.cellX + 0.5) * tile, y + (state.player.cellY + 0.5) * tile, Math.max(3.4, tile * 0.36), 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ff7a59";
  ctx.lineWidth = 2;
  ctx.stroke();
  const exploredPercent = Math.round((state.explored.size / maze.cells.length) * 100);
  ctx.fillStyle = "#8fd8ea";
  ctx.font = "700 13px system-ui, sans-serif";
  ctx.fillText(`Explored ${exploredPercent}%`, x, y + mapHeight + 24);
  return y + mapHeight + 40;
}

function drawSidePanel(ctx, state) {
  const x = 902;
  const width = 352;
  roundedRect(ctx, x, 104, width, 590, 18);
  ctx.fillStyle = "rgba(6, 42, 62, 0.88)";
  ctx.fill();
  ctx.strokeStyle = "rgba(110, 220, 245, 0.4)";
  ctx.lineWidth = 1.5;
  ctx.stroke();
  let cursorY = drawMinimap(ctx, state, x + 22, 146, width - 44);
  ctx.textAlign = "left";
  ctx.fillStyle = "#ffffff";
  ctx.font = "800 16px system-ui, sans-serif";
  ctx.fillText("OBJECTIVE", x + 22, cursorY + 6);
  ctx.font = "600 14.5px system-ui, sans-serif";
  ctx.fillStyle = "#c7ecf7";
  const objective = state.prismsHeld >= 3
    ? "The Sun Gate is open — reach the gold arch!"
    : `Find ${3 - state.prismsHeld} more prism${3 - state.prismsHeld === 1 ? "" : "s"}, then escape through the Sun Gate.`;
  wrapText(ctx, objective, x + 22, cursorY + 32, width - 44, 20);
  cursorY += 76;
  // Prism sockets
  PRISM_COLOURS.forEach((colour, index) => {
    drawPrism(ctx, x + 48 + index * 58, cursorY, 17, index < state.prismsHeld ? colour : "rgba(90,120,135,0.55)", 0, index);
  });
  ctx.fillStyle = "#8fd8ea";
  ctx.font = "700 13px system-ui, sans-serif";
  ctx.fillText(state.prismsHeld >= 3 ? "Gate unlocked" : "Prisms held", x + 196, cursorY);
  cursorY += 42;
  // Stamina
  ctx.fillStyle = "#d9f6ff";
  ctx.font = "800 13px system-ui, sans-serif";
  ctx.fillText("SPRINT (hold Shift)", x + 22, cursorY);
  roundedRect(ctx, x + 22, cursorY + 12, width - 44, 14, 7);
  ctx.fillStyle = "rgba(255,255,255,0.14)";
  ctx.fill();
  roundedRect(ctx, x + 22, cursorY + 12, (width - 44) * state.stamina, 14, 7);
  ctx.fillStyle = state.stamina > 0.25 ? "#5ee8a6" : "#ff8a5e";
  ctx.fill();
  cursorY += 58;
  if (state.wardenWarning) {
    roundedRect(ctx, x + 22, cursorY - 16, width - 44, 38, 10);
    ctx.fillStyle = "rgba(120, 30, 70, 0.85)";
    ctx.fill();
    ctx.fillStyle = "#ffd7e6";
    ctx.font = "800 15px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("⚠ A current warden is hunting you!", x + width / 2, cursorY + 3);
    ctx.textAlign = "left";
    cursorY += 40;
  }
  ctx.fillStyle = "#ffe9a8";
  ctx.font = "700 14.5px system-ui, sans-serif";
  wrapText(ctx, state.message, x + 22, cursorY + 8, width - 44, 20);
  ctx.fillStyle = "#7fc9de";
  ctx.font = "600 13.5px system-ui, sans-serif";
  const controls = [
    "Move: WASD / arrow keys",
    "Mouse: click a corridor to swim there",
    "Shift: sprint   P: pause   R: restart level",
    "M: mute   Enter: start / next level",
  ];
  controls.forEach((line, index) => {
    ctx.fillText(line, x + 22, 624 + index * 19);
  });
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight) {
  const words = text.split(" ");
  let line = "";
  let cursorY = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, cursorY);
      line = word;
      cursorY += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, x, cursorY);
}

function drawOverlay(ctx, state) {
  if (state.phase === "playing") return;
  ctx.fillStyle = "rgba(2, 18, 30, 0.66)";
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  roundedRect(ctx, 330, 150, 620, 420, 24);
  ctx.fillStyle = "rgba(6, 48, 70, 0.96)";
  ctx.fill();
  ctx.strokeStyle = "rgba(140, 232, 252, 0.7)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  if (state.phase === "title") {
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 52px system-ui, sans-serif";
    ctx.fillText("TIDEGLASS MAZE", 640, 228);
    ctx.fillStyle = "#aee9f7";
    ctx.font = "600 19px system-ui, sans-serif";
    wrapCentred(ctx, "A glass labyrinth beneath the tide. Three prisms unlock the Sun Gate — but the current wardens patrol the corridors, and every wrong turn costs time.", 640, 292, 520, 27);
    ctx.fillStyle = "#ffe9a8";
    ctx.font = "800 21px system-ui, sans-serif";
    ctx.fillText("Press Enter or click to dive in", 640, 428);
    ctx.fillStyle = "#7fc9de";
    ctx.font = "600 15px system-ui, sans-serif";
    ctx.fillText("WASD / arrows to swim · click to chart a course · Shift to sprint", 640, 472);
    ctx.fillText("3 levels · timed · every step counted", 640, 500);
  } else if (state.phase === "paused") {
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 44px system-ui, sans-serif";
    ctx.fillText("PAUSED", 640, 300);
    ctx.fillStyle = "#aee9f7";
    ctx.font = "600 18px system-ui, sans-serif";
    ctx.fillText("Press P or Enter to keep swimming", 640, 360);
  } else if (state.phase === "levelclear") {
    ctx.fillStyle = "#ffd75e";
    ctx.font = "800 46px system-ui, sans-serif";
    ctx.fillText(`LEVEL ${state.level} CLEAR!`, 640, 240);
    drawRunStats(ctx, state, 330);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.fillText("Press Enter for the next, deeper maze", 640, 500);
  } else if (state.phase === "victory") {
    ctx.fillStyle = "#ffd75e";
    ctx.font = "800 50px system-ui, sans-serif";
    ctx.font = "800 40px system-ui, sans-serif";
    ctx.fillText("YOU ESCAPED THE TIDEGLASS!", 640, 232);
    drawRunStats(ctx, state, 322);
    ctx.fillStyle = "#ffffff";
    ctx.font = "800 20px system-ui, sans-serif";
    ctx.fillText("Press Enter to dive again", 640, 508);
  }
}

function wrapCentred(ctx, text, centreX, y, maxWidth, lineHeight) {
  const words = text.split(" ");
  let line = "";
  let cursorY = y;
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, centreX, cursorY);
      line = word;
      cursorY += lineHeight;
    } else {
      line = trial;
    }
  }
  if (line) ctx.fillText(line, centreX, cursorY);
}

function drawRunStats(ctx, state, y) {
  const rows = [
    ["Total time", formatTime(state.totalElapsedMs)],
    ["Total steps", String(state.totalSteps)],
    ["Times caught", String(state.caughtCount)],
    ["Final score", String(state.score)],
  ];
  ctx.font = "700 20px system-ui, sans-serif";
  rows.forEach(([label, value], index) => {
    ctx.textAlign = "right";
    ctx.fillStyle = "#8fd8ea";
    ctx.fillText(label, 620, y + index * 38);
    ctx.textAlign = "left";
    ctx.fillStyle = "#ffffff";
    ctx.fillText(value, 648, y + index * 38);
  });
  ctx.textAlign = "center";
}

export function drawGame(ctx, state, timeMs) {
  drawSeaBackdrop(ctx, timeMs);
  drawHeader(ctx, state);
  const geometry = boardGeometry(state.maze);
  drawMazeFloor(ctx, state, geometry);
  drawSunGate(ctx, state, geometry, timeMs);
  state.prisms.forEach((prism, index) => {
    if (prism.taken) return;
    if (visibilityAt(state, prism.x, prism.y) < 0.4) return;
    const centre = cellCentre(geometry, prism.x, prism.y);
    drawPrism(ctx, centre.x, centre.y, geometry.tile * 0.34, PRISM_COLOURS[index], timeMs, index);
  });
  for (const warden of state.wardens) {
    if (visibilityAt(state, Math.round(warden.renderX), Math.round(warden.renderY)) < 0.4) continue;
    drawWarden(ctx, warden, geometry, timeMs);
  }
  drawGlassWalls(ctx, state, geometry);
  drawDiver(ctx, state, geometry, timeMs);
  drawParticles(ctx, state);
  drawSidePanel(ctx, state);
  drawOverlay(ctx, state);
  if (state.caughtFlashMs > 0) {
    ctx.fillStyle = `rgba(255, 60, 90, ${Math.min(0.35, state.caughtFlashMs / 900)})`;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  }
}
