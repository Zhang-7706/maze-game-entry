// render.js — all canvas painting for Lantern Labyrinth: the stone maze,
// lantern fog-of-war, glowing exit, gems, key, sentries, particles and the
// explorer's minimap that fills in as corridors are revealed.

const GEM_COLORS = ["#53d8fb", "#ff7ad9", "#8affc1"];

/** Geometry of the board: cell size and the maze's top-left corner. */
export function boardLayout(canvas, maze) {
  const cell = Math.min(canvas.width / maze.cols, canvas.height / maze.rows);
  return {
    cell,
    originX: (canvas.width - cell * maze.cols) / 2,
    originY: (canvas.height - cell * maze.rows) / 2,
  };
}

export function cellCenter(layout, x, y) {
  return {
    px: layout.originX + (x + 0.5) * layout.cell,
    py: layout.originY + (y + 0.5) * layout.cell,
  };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawFloor(ctx, state, layout) {
  const { maze } = state.level;
  for (const cell of maze.cells) {
    const x = layout.originX + cell.x * layout.cell;
    const y = layout.originY + cell.y * layout.cell;
    ctx.fillStyle = (cell.x + cell.y) % 2 === 0 ? "#1b2145" : "#171d3d";
    ctx.fillRect(x, y, layout.cell + 1, layout.cell + 1);
    // Faint flagstone speckle, stable per cell so it never shimmers.
    if ((cell.x * 31 + cell.y * 17) % 5 === 0) {
      ctx.fillStyle = "rgba(140,155,230,0.10)";
      ctx.fillRect(x + layout.cell * 0.2, y + layout.cell * 0.62, layout.cell * 0.24, 2);
    }
  }
}

function drawWalls(ctx, state, layout) {
  const { maze } = state.level;
  const c = layout.cell;
  ctx.lineCap = "round";
  // Shadow pass first, then the lit stone face, then a mossy top edge.
  for (const pass of [
    { width: c * 0.34, color: "#0a0e24", dy: c * 0.07 },
    { width: c * 0.3, color: "#4b5aa8", dy: 0 },
    { width: c * 0.13, color: "#7d8fe0", dy: -c * 0.055 },
  ]) {
    ctx.strokeStyle = pass.color;
    ctx.lineWidth = Math.max(2, pass.width);
    ctx.beginPath();
    for (const cell of maze.cells) {
      const x = layout.originX + cell.x * c;
      const y = layout.originY + cell.y * c + pass.dy;
      if (cell.walls.n) { ctx.moveTo(x, y); ctx.lineTo(x + c, y); }
      if (cell.walls.w) { ctx.moveTo(x, y); ctx.lineTo(x, y + c); }
      if (cell.x === maze.cols - 1 && cell.walls.e) { ctx.moveTo(x + c, y); ctx.lineTo(x + c, y + c); }
      if (cell.y === maze.rows - 1 && cell.walls.s) { ctx.moveTo(x, y + c); ctx.lineTo(x + c, y + c); }
    }
    ctx.stroke();
  }
}

/** The stone arch you entered by, so a sentry scramble home reads clearly. */
function drawEntrance(ctx, state, layout) {
  const { start } = state.level;
  const { px, py } = cellCenter(layout, start.x, start.y);
  const c = layout.cell;
  ctx.strokeStyle = "rgba(170,180,240,0.75)";
  ctx.lineWidth = Math.max(1.6, c * 0.06);
  ctx.beginPath();
  ctx.arc(px, py + c * 0.28, c * 0.34, Math.PI, 0);
  ctx.stroke();
  ctx.fillStyle = "rgba(200,208,255,0.85)";
  ctx.font = `bold ${Math.max(9, c * 0.24)}px Trebuchet MS, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("IN", px, py + c * 0.3);
}

function drawExit(ctx, state, layout, now) {
  const { exit } = state.level;
  const { px, py } = cellCenter(layout, exit.x, exit.y);
  const c = layout.cell;
  const pulse = 0.72 + 0.28 * Math.sin(now / 320);
  const locked = state.level.spec.locked && !state.hasKey;

  // Beacon: a soft pillar of light, faintly visible even through the fog,
  // so the way out is always worth hunting toward.
  const beam = ctx.createRadialGradient(px, py, 2, px, py, c * 2.6);
  beam.addColorStop(0, locked ? `rgba(255,190,80,${0.34 * pulse})` : `rgba(70,255,160,${0.42 * pulse})`);
  beam.addColorStop(1, "rgba(70,255,160,0)");
  ctx.fillStyle = beam;
  ctx.fillRect(px - c * 2.6, py - c * 2.6, c * 5.2, c * 5.2);

  // Arched door with a glowing threshold.
  const w = c * 0.62;
  const h = c * 0.86;
  ctx.fillStyle = locked ? "#5a4320" : "#0f5132";
  ctx.strokeStyle = locked ? "#ffcf3f" : "#3ddc84";
  ctx.lineWidth = Math.max(2, c * 0.07);
  ctx.beginPath();
  ctx.moveTo(px - w / 2, py + h / 2);
  ctx.lineTo(px - w / 2, py - h * 0.08);
  ctx.quadraticCurveTo(px, py - h * 0.72, px + w / 2, py - h * 0.08);
  ctx.lineTo(px + w / 2, py + h / 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = locked ? "#ffcf3f" : "#c8ffe2";
  ctx.font = `bold ${Math.max(11, c * 0.34)}px Trebuchet MS, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(locked ? "🔒" : "EXIT", px, py + c * 0.05);
}

function drawGem(ctx, gem, layout, now) {
  const { px, py } = cellCenter(layout, gem.x, gem.y);
  const c = layout.cell;
  const bob = Math.sin(now / 380 + gem.x * 1.7 + gem.y) * c * 0.05;
  const r = c * 0.24;
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.rotate(Math.sin(now / 900 + gem.x) * 0.25);
  ctx.fillStyle = GEM_COLORS[gem.hue];
  ctx.shadowColor = GEM_COLORS[gem.hue];
  ctx.shadowBlur = c * 0.45;
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.78, 0);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.78, 0);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.4, -r * 0.1);
  ctx.lineTo(-r * 0.4, -r * 0.1);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawKey(ctx, state, layout, now) {
  const key = state.level.key;
  if (!key || state.hasKey) return;
  const { px, py } = cellCenter(layout, key.x, key.y);
  const c = layout.cell;
  const bob = Math.sin(now / 300) * c * 0.06;
  ctx.save();
  ctx.translate(px, py + bob);
  ctx.rotate(-0.6 + Math.sin(now / 700) * 0.12);
  ctx.strokeStyle = "#ffcf3f";
  ctx.fillStyle = "#ffcf3f";
  ctx.shadowColor = "#ffcf3f";
  ctx.shadowBlur = c * 0.5;
  ctx.lineWidth = Math.max(2.5, c * 0.11);
  ctx.beginPath();
  ctx.arc(-c * 0.16, 0, c * 0.17, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(c * 0.34, 0);
  ctx.moveTo(c * 0.24, 0);
  ctx.lineTo(c * 0.24, c * 0.16);
  ctx.moveTo(c * 0.34, 0);
  ctx.lineTo(c * 0.34, c * 0.2);
  ctx.stroke();
  ctx.restore();
}

function drawSentry(ctx, sentry, layout, now) {
  const { px, py } = cellCenter(layout, sentry.fx, sentry.fy);
  const c = layout.cell;
  const hover = Math.sin(now / 260 + sentry.phase) * c * 0.045;
  ctx.save();
  ctx.translate(px, py + hover);
  // Tattered cloak.
  ctx.fillStyle = "#2a1030";
  ctx.strokeStyle = "#ff5470";
  ctx.lineWidth = Math.max(1.6, c * 0.05);
  ctx.shadowColor = "rgba(255,84,112,0.8)";
  ctx.shadowBlur = c * 0.4;
  ctx.beginPath();
  ctx.moveTo(0, -c * 0.4);
  ctx.quadraticCurveTo(c * 0.34, -c * 0.3, c * 0.3, c * 0.18);
  ctx.lineTo(c * 0.16, c * 0.38);
  ctx.lineTo(c * 0.05, c * 0.24);
  ctx.lineTo(-c * 0.06, c * 0.4);
  ctx.lineTo(-c * 0.17, c * 0.24);
  ctx.lineTo(-c * 0.3, c * 0.36);
  ctx.quadraticCurveTo(-c * 0.34, -c * 0.3, 0, -c * 0.4);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  ctx.shadowBlur = 0;
  // Two burning eyes that track the player.
  const look = sentry.lookAngle || 0;
  for (const side of [-1, 1]) {
    ctx.fillStyle = "#ff5470";
    ctx.beginPath();
    ctx.arc(side * c * 0.12 + Math.cos(look) * c * 0.04, -c * 0.14 + Math.sin(look) * c * 0.04, c * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayer(ctx, state, layout, now) {
  const { px, py } = cellCenter(layout, state.player.fx, state.player.fy);
  const c = layout.cell;
  if (state.invulnerable > 0 && Math.floor(now / 110) % 2 === 0) ctx.globalAlpha = 0.45;
  // Lantern halo.
  const halo = ctx.createRadialGradient(px, py, 2, px, py, c * 1.7);
  halo.addColorStop(0, "rgba(255,205,110,0.5)");
  halo.addColorStop(1, "rgba(255,205,110,0)");
  ctx.fillStyle = halo;
  ctx.fillRect(px - c * 1.7, py - c * 1.7, c * 3.4, c * 3.4);
  // Cloaked explorer.
  ctx.fillStyle = "#f4a259";
  ctx.strokeStyle = "#7a3c10";
  ctx.lineWidth = Math.max(1.6, c * 0.05);
  ctx.beginPath();
  ctx.arc(px, py - c * 0.05, c * 0.3, Math.PI, 0);
  ctx.quadraticCurveTo(px + c * 0.32, py + c * 0.34, px + c * 0.14, py + c * 0.36);
  ctx.lineTo(px - c * 0.14, py + c * 0.36);
  ctx.quadraticCurveTo(px - c * 0.32, py + c * 0.34, px - c * 0.3, py - c * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // Face in the hood.
  ctx.fillStyle = "#ffe3c2";
  ctx.beginPath();
  ctx.arc(px, py - c * 0.08, c * 0.17, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#33241a";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(px + side * c * 0.065, py - c * 0.1, c * 0.028, 0, Math.PI * 2);
    ctx.fill();
  }
  // The lantern itself, swinging as she walks.
  const swing = Math.sin(now / 240) * (state.player.moving ? 0.35 : 0.1);
  const lx = px + c * 0.34 + Math.sin(swing) * c * 0.08;
  const ly = py + c * 0.14 + Math.abs(Math.cos(swing)) * c * 0.05;
  ctx.strokeStyle = "#8a5a1d";
  ctx.lineWidth = Math.max(1.5, c * 0.045);
  ctx.beginPath();
  ctx.moveTo(px + c * 0.2, py + c * 0.02);
  ctx.lineTo(lx, ly - c * 0.16);
  ctx.stroke();
  ctx.fillStyle = "#ffd166";
  ctx.shadowColor = "#ffb340";
  ctx.shadowBlur = c * 0.7;
  roundRect(ctx, lx - c * 0.11, ly - c * 0.16, c * 0.22, c * 0.3, c * 0.06);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#fff6da";
  ctx.beginPath();
  ctx.arc(lx, ly, c * 0.055, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/** Fog of war: unexplored cells are near-black, explored ones stay dim. */
function drawFog(ctx, state, layout) {
  const { maze } = state.level;
  const c = layout.cell;
  for (const cell of maze.cells) {
    const dist = Math.hypot(cell.x - state.player.fx, cell.y - state.player.fy);
    const seen = state.explored.has(cell.y * maze.cols + cell.x);
    let alpha;
    if (dist <= state.lanternRadius) alpha = Math.max(0, (dist / state.lanternRadius - 0.45)) * 0.55;
    else alpha = seen ? 0.52 : 0.93;
    if (alpha <= 0.01) continue;
    ctx.fillStyle = `rgba(5,7,20,${alpha})`;
    ctx.fillRect(layout.originX + cell.x * c - 0.5, layout.originY + cell.y * c - 0.5, c + 1, c + 1);
  }
}

function drawParticles(ctx, state, layout) {
  for (const p of state.particles) {
    const { px, py } = cellCenter(layout, p.x, p.y);
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1, layout.cell * 0.06 * (p.life / p.maxLife)), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawPathHint(ctx, state, layout) {
  if (!state.pathHint || state.pathHint.length === 0) return;
  ctx.fillStyle = "rgba(255,217,138,0.75)";
  for (const step of state.pathHint) {
    const { px, py } = cellCenter(layout, step.x, step.y);
    ctx.beginPath();
    ctx.arc(px, py, Math.max(2, layout.cell * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
}

/** Paint the whole board for one frame. */
export function drawBoard(ctx, state, now) {
  const layout = boardLayout(ctx.canvas, state.level.maze);
  ctx.clearRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const bg = ctx.createRadialGradient(410, 280, 60, 410, 300, 640);
  bg.addColorStop(0, "#141a3c");
  bg.addColorStop(1, "#0a0e24");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  drawFloor(ctx, state, layout);
  drawEntrance(ctx, state, layout);
  drawPathHint(ctx, state, layout);
  drawExit(ctx, state, layout, now);
  for (const gem of state.level.gems) if (!gem.taken) drawGem(ctx, gem, layout, now);
  drawKey(ctx, state, layout, now);
  drawWalls(ctx, state, layout);
  for (const sentry of state.sentries) drawSentry(ctx, sentry, layout, now);
  drawFog(ctx, state, layout);
  // Exit beacon and player stay readable above the fog.
  drawExitBeacon(ctx, state, layout, now);
  drawParticles(ctx, state, layout);
  drawPlayer(ctx, state, layout, now);
  return layout;
}

function drawExitBeacon(ctx, state, layout, now) {
  const { exit } = state.level;
  const explored = state.explored.has(exit.y * state.level.maze.cols + exit.x);
  if (explored) return;
  const { px, py } = cellCenter(layout, exit.x, exit.y);
  const c = layout.cell;
  const pulse = 0.5 + 0.5 * Math.sin(now / 420);
  ctx.fillStyle = `rgba(61,220,132,${0.25 + 0.3 * pulse})`;
  ctx.beginPath();
  ctx.arc(px, py, c * (0.16 + 0.05 * pulse), 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "rgba(200,255,226,0.9)";
  ctx.font = `bold ${Math.max(10, c * 0.3)}px Trebuchet MS, sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("✦", px, py);
}

/** The explorer's map: only explored corridors, filling in as you walk. */
export function drawMinimap(ctx, state) {
  const { maze, exit, key } = state.level;
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#0a0e22";
  ctx.fillRect(0, 0, w, h);
  const cell = Math.min(w / maze.cols, h / maze.rows);
  const ox = (w - cell * maze.cols) / 2;
  const oy = (h - cell * maze.rows) / 2;
  const isExplored = (x, y) => state.explored.has(y * maze.cols + x);

  for (const c of maze.cells) {
    if (!isExplored(c.x, c.y)) continue;
    ctx.fillStyle = "#2a3468";
    ctx.fillRect(ox + c.x * cell, oy + c.y * cell, cell + 0.5, cell + 0.5);
  }
  ctx.strokeStyle = "#8fa2f2";
  ctx.lineWidth = Math.max(1, cell * 0.16);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const c of maze.cells) {
    if (!isExplored(c.x, c.y)) continue;
    const x = ox + c.x * cell;
    const y = oy + c.y * cell;
    if (c.walls.n) { ctx.moveTo(x, y); ctx.lineTo(x + cell, y); }
    if (c.walls.w) { ctx.moveTo(x, y); ctx.lineTo(x, y + cell); }
    if (c.x === maze.cols - 1 && c.walls.e) { ctx.moveTo(x + cell, y); ctx.lineTo(x + cell, y + cell); }
    if (c.y === maze.rows - 1 && c.walls.s) { ctx.moveTo(x, y + cell); ctx.lineTo(x + cell, y + cell); }
  }
  ctx.stroke();

  const dot = (x, y, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const gem of state.level.gems) {
    if (!gem.taken && isExplored(gem.x, gem.y)) dot(gem.x, gem.y, "#53d8fb", Math.max(1.6, cell * 0.16));
  }
  if (key && !state.hasKey && isExplored(key.x, key.y)) dot(key.x, key.y, "#ffcf3f", Math.max(2.4, cell * 0.26));
  // The exit is marked on the map from the start: a goal worth finding.
  dot(exit.x, exit.y, "#3ddc84", Math.max(3, cell * 0.34));
  ctx.strokeStyle = "#c8ffe2";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.arc(ox + (exit.x + 0.5) * cell, oy + (exit.y + 0.5) * cell, Math.max(4.5, cell * 0.48), 0, Math.PI * 2);
  ctx.stroke();
  for (const sentry of state.sentries) {
    if (isExplored(Math.round(sentry.fx), Math.round(sentry.fy))) {
      dot(sentry.fx, sentry.fy, "#ff5470", Math.max(2.2, cell * 0.24));
    }
  }
  dot(state.player.fx, state.player.fy, "#ffd166", Math.max(3, cell * 0.32));
  ctx.strokeStyle = "#fff3d6";
  ctx.beginPath();
  ctx.arc(ox + (state.player.fx + 0.5) * cell, oy + (state.player.fy + 0.5) * cell, Math.max(4.5, cell * 0.46), 0, Math.PI * 2);
  ctx.stroke();
}
