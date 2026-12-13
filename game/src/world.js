"use strict";
/* Level state and rules: where things are, what a step costs, and how a
   level is won. The world never hides the maze — explored ground is bright,
   unexplored ground is only dimmed, and the exit always glows. */

function keyOf(x, y) {
  return x + "," + y;
}

function createWorld(levelIndex, seed) {
  const cfg = SUNLIT_CONFIG.levels[levelIndex];
  const rng = makeRng(seed + levelIndex * 7919);
  const grid = generateMaze(cfg.cols, cfg.rows, rng);
  const start = { x: 1, y: 1 };
  const exit = farthestFloorCell(grid, start.x, start.y);
  const dist = bfsDistances(grid, start.x, start.y);
  const keepOut = new Set([keyOf(start.x, start.y), keyOf(exit.x, exit.y)]);
  const floorCells = [];
  for (let y = 1; y < cfg.rows - 1; y++) {
    for (let x = 1; x < cfg.cols - 1; x++) {
      if (grid[y][x] === 1) floorCells.push({ x, y });
    }
  }
  shuffleInPlace(rng, floorCells);

  let key = null;
  if (cfg.key) {
    for (const cell of floorCells) {
      if (keepOut.has(keyOf(cell.x, cell.y))) continue;
      if (dist[cell.y][cell.x] < Math.floor(cfg.cols * 0.6)) continue;
      key = { x: cell.x, y: cell.y };
      keepOut.add(keyOf(cell.x, cell.y));
      break;
    }
  }
  /* Traps never sit on the critical route: the unique path from the start
     to the exit, to the key, and from the key to the exit. In a perfect
     maze there is only one route between two cells, so a trap on it would
     force the player to take the hit — no choice, no skill. */
  const critical = new Set();
  const markCritical = (path) => {
    if (!path) return;
    for (const cell of path) critical.add(keyOf(cell.x, cell.y));
  };
  markCritical(findPath(grid, start.x, start.y, exit.x, exit.y));
  if (key) {
    markCritical(findPath(grid, start.x, start.y, key.x, key.y));
    markCritical(findPath(grid, key.x, key.y, exit.x, exit.y));
  }
  const traps = new Set();
  for (const cell of floorCells) {
    if (traps.size >= cfg.traps) break;
    if (keepOut.has(keyOf(cell.x, cell.y))) continue;
    if (critical.has(keyOf(cell.x, cell.y))) continue;
    if (Math.abs(cell.x - start.x) + Math.abs(cell.y - start.y) <= 2) continue;
    traps.add(keyOf(cell.x, cell.y));
    keepOut.add(keyOf(cell.x, cell.y));
  }
  const torches = new Set();
  for (const cell of floorCells) {
    if (torches.size >= cfg.torches) break;
    if (keepOut.has(keyOf(cell.x, cell.y))) continue;
    torches.add(keyOf(cell.x, cell.y));
    keepOut.add(keyOf(cell.x, cell.y));
  }
  const embers = new Set();
  for (const cell of floorCells) {
    if (embers.size >= cfg.embers) break;
    if (keepOut.has(keyOf(cell.x, cell.y))) continue;
    embers.add(keyOf(cell.x, cell.y));
    keepOut.add(keyOf(cell.x, cell.y));
  }
  const wisps = [];
  for (let i = 0; i < cfg.wisps; i++) {
    for (const cell of floorCells) {
      if (keepOut.has(keyOf(cell.x, cell.y))) continue;
      if (Math.abs(cell.x - start.x) + Math.abs(cell.y - start.y) <= 4) continue;
      wisps.push({ x: cell.x, y: cell.y });
      keepOut.add(keyOf(cell.x, cell.y));
      break;
    }
  }
  const deadEnds = deadEndCells(grid, new Set([keyOf(start.x, start.y), keyOf(exit.x, exit.y)]));

  const world = {
    levelIndex,
    cols: cfg.cols,
    rows: cfg.rows,
    grid,
    start,
    exit,
    key,
    keyHeld: false,
    traps,
    torches,
    embers,
    wisps,
    deadEnds,
    player: { x: start.x, y: start.y },
    hearts: SUNLIT_CONFIG.hearts,
    moves: 0,
    timeMs: 0,
    embersCollected: 0,
    torchesLit: 0,
    compassUses: SUNLIT_CONFIG.compassUses,
    compassUntilMs: 0,
    lightRadius: SUNLIT_CONFIG.lightBaseTiles,
    explored: new Set(),
    status: "playing",
    invulnerableUntilMs: 0,
    shakeUntilMs: 0,
    lockedFlashUntilMs: 0,
    wispClockMs: 0,
    rng,
  };
  exploreAround(world);
  return world;
}

/* Explored ground is what the player has walked near: a small radius, so
   the map genuinely fills as the run goes on (32% → 78% → 100% across the
   screenshots). The visual light is much wider — seeing is not exploring. */
function exploreAround(world) {
  const r = 2;
  for (let dy = -r; dy <= r; dy++) {
    for (let dx = -r; dx <= r; dx++) {
      if (Math.abs(dx) + Math.abs(dy) > r) continue;
      const x = world.player.x + dx;
      const y = world.player.y + dy;
      if (y >= 0 && y < world.rows && x >= 0 && x < world.cols && world.grid[y][x] === 1) {
        world.explored.add(keyOf(x, y));
      }
    }
  }
}

function exploredPercent(world) {
  let total = 0;
  for (let y = 0; y < world.rows; y++) {
    for (let x = 0; x < world.cols; x++) {
      if (world.grid[y][x] === 1) total++;
    }
  }
  return total === 0 ? 0 : Math.round((world.explored.size / total) * 100);
}

function isTrapAt(world, x, y) {
  return world.traps.has(keyOf(x, y));
}

/* One step in a direction. Returns a list of event names for sound and
   feedback: step, ember, torch, key, trap, locked, exit, win, dead. */
function worldStep(world, dx, dy, nowMs) {
  const events = [];
  if (world.status !== "playing") return events;
  const nx = world.player.x + dx;
  const ny = world.player.y + dy;
  if (ny < 0 || ny >= world.rows || nx < 0 || nx >= world.cols) return events;
  if (world.grid[ny][nx] !== 1) return events;
  const onExit = nx === world.exit.x && ny === world.exit.y;
  if (onExit && world.key && !world.keyHeld) {
    world.lockedFlashUntilMs = nowMs + 700;
    events.push("locked");
    return events;
  }
  world.player.x = nx;
  world.player.y = ny;
  world.moves++;
  world.timeMs += SUNLIT_CONFIG.stepMs;
  events.push("step");
  exploreAround(world);
  const here = keyOf(nx, ny);
  if (world.embers.has(here)) {
    world.embers.delete(here);
    world.embersCollected++;
    events.push("ember");
  }
  if (world.torches.has(here)) {
    world.torches.delete(here);
    world.torchesLit++;
    world.lightRadius += SUNLIT_CONFIG.lightTorchBonusTiles;
    events.push("torch");
  }
  if (world.key && !world.keyHeld && world.key.x === nx && world.key.y === ny) {
    world.keyHeld = true;
    events.push("key");
  }
  if (isTrapAt(world, nx, ny) && nowMs >= world.invulnerableUntilMs) {
    world.hearts--;
    world.timeMs += SUNLIT_CONFIG.trapTimePenaltySec * 1000;
    world.invulnerableUntilMs = nowMs + 1000;
    world.shakeUntilMs = nowMs + 350;
    events.push("trap");
    if (world.hearts <= 0) {
      world.status = "gameover";
      events.push("dead");
    }
  }
  if (onExit) {
    world.status = "levelclear";
    events.push("exit");
  }
  return events;
}

function useCompass(world, nowMs) {
  if (world.status !== "playing" || world.compassUses <= 0) return false;
  world.compassUses--;
  world.compassUntilMs = nowMs + SUNLIT_CONFIG.compassMs;
  return true;
}

function moveWisps(world, rng) {
  for (const wisp of world.wisps) {
    const options = floorNeighbours(world.grid, wisp.x, wisp.y);
    if (options.length === 0) continue;
    const pick = options[Math.floor(rng() * options.length)];
    wisp.x = pick.x;
    wisp.y = pick.y;
  }
}

function worldTick(world, dtMs, nowMs) {
  if (world.status !== "playing") return [];
  const events = [];
  world.wispClockMs += dtMs;
  if (world.wispClockMs >= SUNLIT_CONFIG.wispMoveMs) {
    world.wispClockMs = 0;
    moveWisps(world, world.rng);
    for (const wisp of world.wisps) {
      if (wisp.x === world.player.x && wisp.y === world.player.y && nowMs >= world.invulnerableUntilMs) {
        world.hearts--;
        world.invulnerableUntilMs = nowMs + 1000;
        world.shakeUntilMs = nowMs + 350;
        events.push("trap");
        if (world.hearts <= 0) {
          world.status = "gameover";
          events.push("dead");
        }
      }
    }
  }
  return events;
}
