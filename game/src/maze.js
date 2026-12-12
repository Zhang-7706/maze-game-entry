// maze.js — seeded maze generation, level table and pathfinding for Lantern Labyrinth.
// A maze is a grid of cells; each cell knows which of its four walls stand.
// Generation carves a perfect maze with a recursive backtracker, then braids
// (knocks down) a few extra walls so there are loops and real route choices.

export const LEVELS = [
  { name: "The Gatehouse", cols: 15, rows: 11, gems: 6,  sentries: 1, locked: false, par: 45 },
  { name: "Mossy Passages", cols: 19, rows: 13, gems: 8,  sentries: 2, locked: true,  par: 70 },
  { name: "The Sunken Vault", cols: 23, rows: 15, gems: 10, sentries: 3, locked: true, par: 100 },
  { name: "Sentry Gallery", cols: 27, rows: 17, gems: 12, sentries: 4, locked: true, par: 135 },
  { name: "Heart of the Labyrinth", cols: 31, rows: 19, gems: 14, sentries: 5, locked: true, par: 175 },
];

export const DIRS = [
  { name: "n", dx: 0, dy: -1, opposite: "s" },
  { name: "e", dx: 1, dy: 0, opposite: "w" },
  { name: "s", dx: 0, dy: 1, opposite: "n" },
  { name: "w", dx: -1, dy: 0, opposite: "e" },
];

/** Deterministic PRNG (mulberry32) so a seed always builds the same maze. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

/** Open neighbours of a cell: [{x, y, dir}] through walls that are down. */
export function openNeighbours(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  const out = [];
  for (const dir of DIRS) {
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (!cell.walls[dir.name] && inBounds(maze, nx, ny)) out.push({ x: nx, y: ny, dir });
  }
  return out;
}

function knockDown(maze, x, y, dir) {
  maze.cells[cellIndex(maze, x, y)].walls[dir.name] = false;
  maze.cells[cellIndex(maze, x + dir.dx, y + dir.dy)].walls[dir.opposite] = false;
}

/**
 * Build one level: maze plus start, exit, key, gem and sentry placements.
 * The exit is the cell farthest (by corridor distance) from the start, the
 * key sits far from both, and gems favour dead ends so detours pay off.
 */
export function generateLevel(levelIndex, seed) {
  const spec = LEVELS[levelIndex];
  const rng = makeRng(seed * 7919 + levelIndex * 104729 + 17);
  const maze = { cols: spec.cols, rows: spec.rows, cells: [] };
  for (let y = 0; y < spec.rows; y++) {
    for (let x = 0; x < spec.cols; x++) {
      maze.cells.push({ x, y, walls: { n: true, e: true, s: true, w: true }, visited: false });
    }
  }

  // Recursive backtracker (iterative, with an explicit stack).
  const stack = [{ x: 0, y: spec.rows - 1 }];
  maze.cells[cellIndex(maze, 0, spec.rows - 1)].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = DIRS.filter((dir) => {
      const nx = current.x + dir.dx;
      const ny = current.y + dir.dy;
      return inBounds(maze, nx, ny) && !maze.cells[cellIndex(maze, nx, ny)].visited;
    });
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const dir = options[Math.floor(rng() * options.length)];
    knockDown(maze, current.x, current.y, dir);
    const next = { x: current.x + dir.dx, y: current.y + dir.dy };
    maze.cells[cellIndex(maze, next.x, next.y)].visited = true;
    stack.push(next);
  }

  // Braid: remove some dead-end walls so the maze has loops, not one answer.
  // Later levels braid a little less, keeping their dead ends more punishing.
  for (const cell of maze.cells) {
    const standing = DIRS.filter((dir) => cell.walls[dir.name] && inBounds(maze, cell.x + dir.dx, cell.y + dir.dy));
    const openCount = 4 - DIRS.filter((dir) => cell.walls[dir.name]).length;
    if (openCount === 1 && standing.length > 0 && rng() < 0.5 - levelIndex * 0.05) {
      knockDown(maze, cell.x, cell.y, standing[Math.floor(rng() * standing.length)]);
    }
  }

  const start = { x: 0, y: spec.rows - 1 };
  const distFromStart = distanceMap(maze, start);
  const exit = farthestCell(maze, distFromStart);
  const distFromExit = distanceMap(maze, exit);

  let key = null;
  if (spec.locked) {
    let bestScore = -1;
    for (const cell of maze.cells) {
      const i = cellIndex(maze, cell.x, cell.y);
      const score = Math.min(distFromStart[i], distFromExit[i]) + rng() * 4;
      if (score > bestScore && !(cell.x === start.x && cell.y === start.y)) {
        bestScore = score;
        key = { x: cell.x, y: cell.y };
      }
    }
  }

  const taken = new Set([cellIndex(maze, start.x, start.y), cellIndex(maze, exit.x, exit.y)]);
  if (key) taken.add(cellIndex(maze, key.x, key.y));
  const gemSpots = maze.cells
    .filter((cell) => !taken.has(cellIndex(maze, cell.x, cell.y)))
    .map((cell) => {
      const i = cellIndex(maze, cell.x, cell.y);
      const deadEnd = openNeighbours(maze, cell.x, cell.y).length === 1;
      return { x: cell.x, y: cell.y, rank: distFromStart[i] + (deadEnd ? 26 : 0) + rng() * 18 };
    })
    .sort((a, b) => b.rank - a.rank);
  const gems = [];
  for (const spot of gemSpots) {
    if (gems.length >= spec.gems) break;
    if (gems.some((g) => Math.abs(g.x - spot.x) + Math.abs(g.y - spot.y) < 3)) continue;
    gems.push({ x: spot.x, y: spot.y, taken: false, hue: Math.floor(rng() * 3) });
  }

  const sentrySpawns = maze.cells
    .filter((cell) => distFromStart[cellIndex(maze, cell.x, cell.y)] > spec.cols * 0.55)
    .sort(() => rng() - 0.5)
    .slice(0, spec.sentries)
    .map((cell) => ({ x: cell.x, y: cell.y }));

  return { spec, maze, start, exit, key, gems, sentrySpawns, rng };
}

/** Breadth-first corridor distances from a cell; -1 where unreachable. */
export function distanceMap(maze, from) {
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [from];
  dist[cellIndex(maze, from.x, from.y)] = 0;
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const i = cellIndex(maze, next.x, next.y);
      if (dist[i] === -1) {
        dist[i] = dist[cellIndex(maze, current.x, current.y)] + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

function farthestCell(maze, dist) {
  let best = { x: maze.cols - 1, y: 0 };
  let bestDist = -1;
  for (const cell of maze.cells) {
    const d = dist[cellIndex(maze, cell.x, cell.y)];
    if (d > bestDist) {
      bestDist = d;
      best = { x: cell.x, y: cell.y };
    }
  }
  return best;
}

/**
 * Shortest corridor path from one cell to another as a list of cells
 * (excluding the start, including the goal), or null when blocked.
 * `blocked(x, y)` may forbid entering a cell, e.g. a still-locked exit.
 */
export function findPath(maze, from, to, blocked = () => false) {
  if (from.x === to.x && from.y === to.y) return [];
  const cameFrom = new Map();
  const seen = new Set([cellIndex(maze, from.x, from.y)]);
  const queue = [from];
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const i = cellIndex(maze, next.x, next.y);
      if (seen.has(i) || blocked(next.x, next.y)) continue;
      seen.add(i);
      cameFrom.set(i, current);
      if (next.x === to.x && next.y === to.y) {
        const path = [];
        let cursor = next;
        while (!(cursor.x === from.x && cursor.y === from.y)) {
          path.unshift({ x: cursor.x, y: cursor.y });
          cursor = cameFrom.get(cellIndex(maze, cursor.x, cursor.y));
        }
        return path;
      }
      queue.push(next);
    }
  }
  return null;
}
