// Tideglass Maze — seeded maze generation, braiding, solving and placement.
// A maze is a grid of cells; each cell stores four walls [north, east, south, west].

export const DIRS = [
  { dx: 0, dy: -1, wall: 0, opposite: 2, name: "north" },
  { dx: 1, dy: 0, wall: 1, opposite: 3, name: "east" },
  { dx: 0, dy: 1, wall: 2, opposite: 0, name: "south" },
  { dx: -1, dy: 0, wall: 3, opposite: 1, name: "west" },
];

export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function nextRandom() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return ((state >>> 0) % 100000) / 100000;
  };
}

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function insideMaze(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

export function generateMaze(cols, rows, seed, braidChance) {
  const rng = makeRng(seed);
  const cells = [];
  for (let y = 0; y < rows; y += 1) {
    for (let x = 0; x < cols; x += 1) {
      cells.push({ x, y, walls: [true, true, true, true], visited: false });
    }
  }
  const maze = { cols, rows, cells, seed };
  const stack = [cells[0]];
  cells[0].visited = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const options = DIRS
      .map((dir) => ({ dir, next: insideMaze(maze, current.x + dir.dx, current.y + dir.dy)
        ? cells[cellIndex(maze, current.x + dir.dx, current.y + dir.dy)] : null }))
      .filter((option) => option.next && !option.next.visited);
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const chosen = options[Math.floor(rng() * options.length)];
    current.walls[chosen.dir.wall] = false;
    chosen.next.walls[chosen.dir.opposite] = false;
    chosen.next.visited = true;
    stack.push(chosen.next);
  }
  braidDeadEnds(maze, rng, braidChance);
  return maze;
}

// Knock extra walls out of some dead ends so a wrong turn can loop back
// instead of always forcing a full retrace.
export function braidDeadEnds(maze, rng, chance) {
  for (const cell of maze.cells) {
    const openCount = cell.walls.filter((wall) => !wall).length;
    if (openCount !== 1 || rng() > chance) continue;
    const closed = DIRS.filter((dir) => cell.walls[dir.wall]
      && insideMaze(maze, cell.x + dir.dx, cell.y + dir.dy));
    if (closed.length === 0) continue;
    const dir = closed[Math.floor(rng() * closed.length)];
    const neighbour = maze.cells[cellIndex(maze, cell.x + dir.dx, cell.y + dir.dy)];
    cell.walls[dir.wall] = false;
    neighbour.walls[dir.opposite] = false;
  }
}

export function openNeighbours(maze, x, y) {
  const cell = maze.cells[cellIndex(maze, x, y)];
  const result = [];
  for (const dir of DIRS) {
    if (cell.walls[dir.wall]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (insideMaze(maze, nx, ny)) result.push({ x: nx, y: ny, dir });
  }
  return result;
}

// Breadth-first distances from one cell; -1 means unreachable.
export function distanceField(maze, startX, startY) {
  const dist = new Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: startX, y: startY }];
  dist[cellIndex(maze, startX, startY)] = 0;
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const index = cellIndex(maze, next.x, next.y);
      if (dist[index] === -1) {
        dist[index] = dist[cellIndex(maze, current.x, current.y)] + 1;
        queue.push(next);
      }
    }
  }
  return dist;
}

// Shortest open path between two cells, as a list of cells after the start.
export function findPath(maze, fromX, fromY, toX, toY) {
  const parent = new Map();
  const seen = new Set([cellIndex(maze, fromX, fromY)]);
  const queue = [{ x: fromX, y: fromY }];
  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head];
    if (current.x === toX && current.y === toY) break;
    for (const next of openNeighbours(maze, current.x, current.y)) {
      const index = cellIndex(maze, next.x, next.y);
      if (seen.has(index)) continue;
      seen.add(index);
      parent.set(index, current);
      queue.push(next);
    }
  }
  if (!seen.has(cellIndex(maze, toX, toY))) return [];
  const path = [];
  let cursor = { x: toX, y: toY };
  while (!(cursor.x === fromX && cursor.y === fromY)) {
    path.unshift(cursor);
    cursor = parent.get(cellIndex(maze, cursor.x, cursor.y));
  }
  return path;
}

// Pick spread-out landmark cells far from the start: the exit is the farthest
// cell, prisms sit in distant corners of the distance field.
export function placeLandmarks(maze, prismCount, seed) {
  const rng = makeRng(seed * 7919 + 13);
  const dist = distanceField(maze, 0, 0);
  const ranked = maze.cells
    .map((cell) => ({ x: cell.x, y: cell.y, dist: dist[cellIndex(maze, cell.x, cell.y)] }))
    .filter((cell) => cell.dist > 6)
    .sort((a, b) => b.dist - a.dist);
  const exit = ranked[0];
  const prisms = [];
  const taken = [{ x: 0, y: 0 }, exit];
  for (const candidate of ranked) {
    if (prisms.length >= prismCount) break;
    const farEnough = taken.every((spot) => Math.abs(spot.x - candidate.x) + Math.abs(spot.y - candidate.y) >= 7);
    if (farEnough && rng() > 0.25) {
      prisms.push({ x: candidate.x, y: candidate.y, taken: false });
      taken.push(candidate);
    }
  }
  while (prisms.length < prismCount && ranked.length > prisms.length + 1) {
    const candidate = ranked[prisms.length + 1];
    prisms.push({ x: candidate.x, y: candidate.y, taken: false });
  }
  return { exit: { x: exit.x, y: exit.y }, prisms, solutionLength: exit.dist };
}
