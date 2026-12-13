"use strict";
/* Maze building and pathfinding.
   A grid is 0 for wall, 1 for open floor. Generation is a recursive
   backtracker over the odd cells, so every floor cell is reachable and the
   maze is always solvable. Breadth-first search answers distances, routes
   and dead ends. */

function generateMaze(cols, rows, rng) {
  const grid = [];
  for (let y = 0; y < rows; y++) {
    grid.push(new Array(cols).fill(0));
  }
  const stack = [{ x: 1, y: 1 }];
  grid[1][1] = 1;
  const dirs = [
    { dx: 2, dy: 0 },
    { dx: -2, dy: 0 },
    { dx: 0, dy: 2 },
    { dx: 0, dy: -2 },
  ];
  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const options = [];
    for (const d of dirs) {
      const nx = cell.x + d.dx;
      const ny = cell.y + d.dy;
      if (nx > 0 && nx < cols - 1 && ny > 0 && ny < rows - 1 && grid[ny][nx] === 0) {
        options.push(d);
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    shuffleInPlace(rng, options);
    const pick = options[0];
    grid[cell.y + pick.dy / 2][cell.x + pick.dx / 2] = 1;
    grid[cell.y + pick.dy][cell.x + pick.dx] = 1;
    stack.push({ x: cell.x + pick.dx, y: cell.y + pick.dy });
  }
  return grid;
}

function floorNeighbours(grid, x, y) {
  const out = [];
  const steps = [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 },
  ];
  for (const s of steps) {
    const nx = x + s.dx;
    const ny = y + s.dy;
    if (ny >= 0 && ny < grid.length && nx >= 0 && nx < grid[0].length && grid[ny][nx] === 1) {
      out.push({ x: nx, y: ny });
    }
  }
  return out;
}

function bfsDistances(grid, sx, sy) {
  const rows = grid.length;
  const cols = grid[0].length;
  const dist = [];
  for (let y = 0; y < rows; y++) dist.push(new Array(cols).fill(-1));
  dist[sy][sx] = 0;
  const queue = [{ x: sx, y: sy }];
  while (queue.length > 0) {
    const cell = queue.shift();
    for (const n of floorNeighbours(grid, cell.x, cell.y)) {
      if (dist[n.y][n.x] === -1) {
        dist[n.y][n.x] = dist[cell.y][cell.x] + 1;
        queue.push(n);
      }
    }
  }
  return dist;
}

function findPath(grid, sx, sy, tx, ty, blocked) {
  const isBlocked = blocked || function () { return false; };
  const rows = grid.length;
  const cols = grid[0].length;
  const prev = [];
  for (let y = 0; y < rows; y++) prev.push(new Array(cols).fill(null));
  const seen = [];
  for (let y = 0; y < rows; y++) seen.push(new Array(cols).fill(false));
  seen[sy][sx] = true;
  const queue = [{ x: sx, y: sy }];
  while (queue.length > 0) {
    const cell = queue.shift();
    if (cell.x === tx && cell.y === ty) break;
    for (const n of floorNeighbours(grid, cell.x, cell.y)) {
      if (!seen[n.y][n.x] && !isBlocked(n.x, n.y)) {
        seen[n.y][n.x] = true;
        prev[n.y][n.x] = cell;
        queue.push(n);
      }
    }
  }
  if (!seen[ty][tx]) return null;
  const path = [];
  let cur = { x: tx, y: ty };
  while (cur !== null) {
    path.unshift(cur);
    cur = prev[cur.y][cur.x];
  }
  return path;
}

function farthestFloorCell(grid, sx, sy) {
  const dist = bfsDistances(grid, sx, sy);
  let best = { x: sx, y: sy };
  let bestDist = -1;
  for (let y = 0; y < grid.length; y++) {
    for (let x = 0; x < grid[0].length; x++) {
      if (dist[y][x] > bestDist) {
        bestDist = dist[y][x];
        best = { x, y };
      }
    }
  }
  return best;
}

function deadEndCells(grid, keepOut) {
  const out = [];
  for (let y = 1; y < grid.length - 1; y++) {
    for (let x = 1; x < grid[0].length - 1; x++) {
      if (grid[y][x] !== 1) continue;
      if (keepOut && keepOut.has(x + "," + y)) continue;
      if (floorNeighbours(grid, x, y).length === 1) out.push({ x, y });
    }
  }
  return out;
}

/* A dead end the player is about to walk into: a degree-1 floor cell
   reachable within three steps without crossing a junction (a cell with
   more than two open neighbours). This is the "dead end you can feel
   coming" — the game warns before the player commits to the branch. */
function deadEndAhead(grid, px, py) {
  const seen = new Set([px + "," + py]);
  const queue = [{ x: px, y: py, depth: 0 }];
  while (queue.length > 0) {
    const cell = queue.shift();
    if (cell.depth > 0 && floorNeighbours(grid, cell.x, cell.y).length === 1) {
      return { x: cell.x, y: cell.y };
    }
    if (cell.depth >= 3) continue;
    if (cell.depth > 0 && floorNeighbours(grid, cell.x, cell.y).length > 2) continue;
    for (const n of floorNeighbours(grid, cell.x, cell.y)) {
      const key = n.x + "," + n.y;
      if (!seen.has(key)) {
        seen.add(key);
        queue.push({ x: n.x, y: n.y, depth: cell.depth + 1 });
      }
    }
  }
  return null;
}
