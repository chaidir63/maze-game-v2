"use strict";
/* Screenshot staging. ?shot=start|play|key|end&seed=N replays a run to a
   fixed moment so the four screenshots are real renders of the game's own
   code: the cover shows live level-1 play, the middle shots show progress
   and the key, the last shows the win screen. Walks route around traps. */

function stagedWalk(world, target, maxSteps, avoidTraps) {
  let steps = 0;
  const blocked = avoidTraps
    ? (x, y) => isTrapAt(world, x, y)
    : null;
  while (steps < maxSteps && world.status === "playing") {
    let path = findPath(world.grid, world.player.x, world.player.y, target.x, target.y, blocked);
    if (!path && blocked) path = findPath(world.grid, world.player.x, world.player.y, target.x, target.y);
    if (!path || path.length < 2) break;
    const next = path[1];
    worldStep(world, next.x - world.player.x, next.y - world.player.y, world.timeMs);
    world.timeMs += 250;
    steps++;
  }
  return steps;
}

function stagedWander(world, maxSteps, stopAtPercent) {
  const rng = makeRng(sunlitSeed * 31 + world.levelIndex);
  let steps = 0;
  while (steps < maxSteps && world.status === "playing") {
    if (stopAtPercent && exploredPercent(world) >= stopAtPercent) break;
    const options = floorNeighbours(world.grid, world.player.x, world.player.y).filter(
      (cell) => !isTrapAt(world, cell.x, cell.y),
    );
    if (options.length === 0) break;
    const pick = options[Math.floor(rng() * options.length)];
    worldStep(world, pick.x - world.player.x, pick.y - world.player.y, world.timeMs);
    world.timeMs += 250;
    steps++;
  }
  return steps;
}

/* Systematic exploration: depth-first walk through the maze, backtracking
   at dead ends, until the map is filled to the target percent. A random
   walk revisits the same corridors and barely fills the map. */
function stagedExplore(world, maxSteps, stopAtPercent) {
  const visited = new Set([keyOf(world.player.x, world.player.y)]);
  const stack = [{ x: world.player.x, y: world.player.y }];
  let steps = 0;
  const tryStep = (nx, ny) => {
    worldStep(world, nx - world.player.x, ny - world.player.y, world.timeMs);
    world.timeMs += 250;
    steps++;
    if (world.player.x === nx && world.player.y === ny) {
      visited.add(keyOf(nx, ny));
      return true;
    }
    visited.add(keyOf(nx, ny));
    return false;
  };
  while (steps < maxSteps && world.status === "playing") {
    if (stopAtPercent && exploredPercent(world) >= stopAtPercent) break;
    const cur = stack[stack.length - 1];
    const options = floorNeighbours(world.grid, cur.x, cur.y).filter(
      (cell) => !visited.has(keyOf(cell.x, cell.y)) && !isTrapAt(world, cell.x, cell.y),
    );
    if (options.length > 0) {
      const next = options[0];
      if (tryStep(next.x, next.y)) stack.push(next);
    } else {
      stack.pop();
      if (stack.length === 0) break;
      const back = stack[stack.length - 1];
      tryStep(back.x, back.y);
    }
  }
  return steps;
}

function stageShot(shot) {
  if (!shot) return false;
  sunlitAudio = makeAudio();
  if (shot === "start") {
    startLevel(0);
    stagedWalk(sunlitWorld, sunlitWorld.exit, 14, true);
    sunlitWorld.timeMs = 12000;
    return true;
  }
  if (shot === "play") {
    startLevel(1);
    if (sunlitWorld.key) {
      const path = findPath(sunlitWorld.grid, sunlitWorld.player.x, sunlitWorld.player.y, sunlitWorld.key.x, sunlitWorld.key.y, (x, y) => isTrapAt(sunlitWorld, x, y));
      if (path && path.length > 4) stagedWalk(sunlitWorld, { x: path[path.length - 3].x, y: path[path.length - 3].y }, 60, true);
    }
    stagedExplore(sunlitWorld, 400, 78);
    /* Finish two steps short of the nearest dead end, so the amber
       dead-end warning is showing in the shot. */
    const nearDead = sunlitWorld.deadEnds
      .map((d) => ({
        d,
        path: findPath(sunlitWorld.grid, sunlitWorld.player.x, sunlitWorld.player.y, d.x, d.y, (x, y) => isTrapAt(sunlitWorld, x, y)),
      }))
      .filter((e) => e.path && e.path.length > 4)
      .sort((a, b) => a.path.length - b.path.length)[0];
    if (nearDead) {
      const stop = nearDead.path[nearDead.path.length - 3];
      stagedWalk(sunlitWorld, stop, 60, true);
    }
    return true;
  }
  if (shot === "key") {
    startLevel(2);
    if (sunlitWorld.key) stagedWalk(sunlitWorld, sunlitWorld.key, 80, true);
    stagedWalk(sunlitWorld, sunlitWorld.exit, 6, true);
    return true;
  }
  if (shot === "end") {
    sunlitRun = { timeMs: 0, moves: 0, embers: 0 };
    for (let level = 0; level < SUNLIT_CONFIG.levels.length; level++) {
      startLevel(level);
      const world = sunlitWorld;
      if (world.key) stagedWalk(world, world.key, 200, true);
      stagedWalk(world, world.exit, 200, true);
      if (world.status === "levelclear") {
        sunlitRun.timeMs += world.timeMs;
        sunlitRun.moves += world.moves;
        sunlitRun.embers += world.embersCollected;
      }
    }
    startLevel(SUNLIT_CONFIG.levels.length - 1);
    for (let y = 0; y < sunlitWorld.rows; y++) {
      for (let x = 0; x < sunlitWorld.cols; x++) {
        if (sunlitWorld.grid[y][x] === 1) sunlitWorld.explored.add(keyOf(x, y));
      }
    }
    sunlitWorld.player = { x: sunlitWorld.exit.x, y: sunlitWorld.exit.y };
    sunlitWorld.keyHeld = true;
    sunlitWorld.timeMs = 0;
    sunlitWorld.moves = 0;
    finishRun(true);
    return true;
  }
  return false;
}
