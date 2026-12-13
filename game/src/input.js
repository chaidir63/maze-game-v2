"use strict";
/* Controls: WASD or arrow keys step at once (queued so fast taps are not
   lost), a mouse click walks the shortest open route there, C fires the
   compass and R restarts the level. */

function makeInput() {
  return {
    queue: [],
    clickPath: null,
    clickTarget: null,
  };
}

const KEY_DIRECTIONS = {
  ArrowUp: { dx: 0, dy: -1 },
  KeyW: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
  KeyS: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 },
  KeyA: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  KeyD: { dx: 1, dy: 0 },
};

function bindInput(input, canvas, hooks) {
  window.addEventListener("keydown", (event) => {
    if (event.repeat && KEY_DIRECTIONS[event.code]) return;
    const dir = KEY_DIRECTIONS[event.code];
    if (dir) {
      event.preventDefault();
      if (input.queue.length < 4) input.queue.push(dir);
      return;
    }
    if (event.code === "KeyC") hooks.onCompass();
    if (event.code === "KeyR") hooks.onRestart();
    if (event.code === "Enter") hooks.onConfirm();
  });
  canvas.addEventListener("click", (event) => {
    const tile = hooks.tileAtEvent(event);
    if (!tile) return;
    hooks.onTileClick(tile.x, tile.y);
  });
}

/* The next step to take: a queued keypress first, then the click path. */
function nextStep(input, world) {
  if (input.queue.length > 0) {
    input.clickPath = null;
    return input.queue.shift();
  }
  if (input.clickPath && input.clickPath.length > 0) {
    const next = input.clickPath.shift();
    return { dx: next.x - world.player.x, dy: next.y - world.player.y };
  }
  return null;
}

function setClickPath(input, world, tx, ty) {
  const blocked = (x, y) => isTrapAt(world, x, y);
  const path = findPath(world.grid, world.player.x, world.player.y, tx, ty, blocked);
  if (!path || path.length < 2) {
    input.clickPath = null;
    return false;
  }
  input.clickPath = path.slice(1);
  return true;
}
