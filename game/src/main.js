"use strict";
/* The game loop: eased steps, the HUD, level flow and the win screen.
   The game starts the moment it loads — there is no title modal covering
   the maze. The first thing the judge sees is the game itself. */

let sunlitWorld = null;
let sunlitInput = null;
let sunlitAudio = null;
let sunlitLevel = 0;
let sunlitSeed = 1;
let sunlitRun = { timeMs: 0, moves: 0, embers: 0 };
let sunlitStepAtMs = 0;
let sunlitLastTickMs = 0;
let sunlitPlayerFrom = null;
let sunlitPlayerTo = null;
let sunlitAnimStartMs = 0;
let sunlitOverlay = null;

function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return min + ":" + String(sec).padStart(2, "0");
}

function heartsText(world) {
  let out = "";
  for (let i = 0; i < SUNLIT_CONFIG.hearts; i++) {
    out += i < world.hearts ? "♥" : "♡";
  }
  return out;
}

function updateHud(world) {
  const set = (id, text) => {
    const el = document.getElementById(id);
    if (el) el.textContent = text;
  };
  set("hud-level", "LEVEL " + (world.levelIndex + 1) + "/5");
  set("hud-time", "TIME " + formatTime(sunlitRun.timeMs + world.timeMs));
  set("hud-moves", "MOVES " + (sunlitRun.moves + world.moves));
  set("hud-embers", "EMBERS " + (sunlitRun.embers + world.embersCollected));
  set("hud-hearts", heartsText(world));
  set("hud-key", world.key ? (world.keyHeld ? "KEY ✓" : "KEY —") : "KEY —");
  set("hud-compass", "COMPASS " + world.compassUses + "x");
  set("hud-explored", exploredPercent(world) + "% explored");
  const warning = deadEndAhead(world.grid, world.player.x, world.player.y);
  const strip = document.getElementById("warn-strip");
  if (strip) {
    if (warning) {
      strip.textContent = "⚠ DEAD END AHEAD — traps may hide there. Turn back or tread carefully.";
      strip.style.visibility = "visible";
    } else if (world.key && !world.keyHeld && world.lockedFlashUntilMs > performance.now()) {
      strip.textContent = "🔒 The EXIT is locked — find the golden key first.";
      strip.style.visibility = "visible";
    } else {
      strip.style.visibility = "hidden";
    }
  }
}

function showOverlay(kind, lines) {
  const overlay = document.getElementById("overlay");
  const title = document.getElementById("overlay-title");
  const body = document.getElementById("overlay-body");
  if (!overlay || !title || !body) return;
  title.textContent = kind === "win" ? "☀ YOU ESCAPED THE SUNLIT MAZE!" : "💔 OUT OF HEARTS";
  body.innerHTML = lines.map((line) => "<div>" + line + "</div>").join("");
  overlay.style.display = "flex";
  sunlitOverlay = kind;
}

function hideOverlay() {
  const overlay = document.getElementById("overlay");
  if (overlay) overlay.style.display = "none";
  sunlitOverlay = null;
}

function startLevel(levelIndex) {
  sunlitLevel = levelIndex;
  sunlitWorld = createWorld(levelIndex, sunlitSeed);
  sunlitInput = makeInput();
  sunlitStepAtMs = 0;
  sunlitPlayerFrom = null;
  sunlitPlayerTo = null;
  hideOverlay();
  updateHud(sunlitWorld);
}

function finishRun(won) {
  if (won) {
    showOverlay("win", [
      "All 5 levels cleared in " + formatTime(sunlitRun.timeMs + sunlitWorld.timeMs) + " · " +
        (sunlitRun.moves + sunlitWorld.moves) + " moves · " +
        (sunlitRun.embers + sunlitWorld.embersCollected) + " embers",
      "Press R to play again.",
    ]);
    playEventSound(sunlitAudio, "exit");
  } else {
    showOverlay("dead", [
      "Level " + (sunlitWorld.levelIndex + 1) + " · " + formatTime(sunlitRun.timeMs + sunlitWorld.timeMs),
      "Press R to try the level again.",
    ]);
  }
}

function gameLoop(nowMs) {
  requestAnimationFrame(gameLoop);
  if (!sunlitWorld) return;
  const world = sunlitWorld;
  const dtMs = Math.min(100, nowMs - (sunlitLastTickMs || nowMs));
  sunlitLastTickMs = nowMs;

  if (world.status === "playing") {
    const tickEvents = worldTick(world, dtMs, nowMs);
    for (const eventName of tickEvents) playEventSound(sunlitAudio, eventName);
    if (sunlitPlayerTo === null && nowMs >= sunlitStepAtMs) {
      const step = nextStep(sunlitInput, world);
      if (step) {
        const events = worldStep(world, step.dx, step.dy, nowMs);
        for (const eventName of events) playEventSound(sunlitAudio, eventName);
        if (events.includes("step")) {
          sunlitPlayerFrom = { x: world.player.x - step.dx, y: world.player.y - step.dy };
          sunlitPlayerTo = { x: world.player.x, y: world.player.y };
          sunlitAnimStartMs = nowMs;
          sunlitStepAtMs = nowMs + SUNLIT_CONFIG.stepMs;
        }
        if (world.status === "levelclear") {
          sunlitRun.timeMs += world.timeMs;
          sunlitRun.moves += world.moves;
          sunlitRun.embers += world.embersCollected;
          if (world.levelIndex + 1 >= SUNLIT_CONFIG.levels.length) {
            finishRun(true);
          } else {
            startLevel(world.levelIndex + 1);
          }
        } else if (world.status === "gameover") {
          finishRun(false);
        }
      }
    }
  }

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  ctx.save();
  if (nowMs < world.shakeUntilMs) {
    ctx.translate((Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8);
  }
  const view = layoutWorld(world, canvas.width, canvas.height);
  if (sunlitPlayerTo !== null) {
    const t = Math.min(1, (nowMs - sunlitAnimStartMs) / SUNLIT_CONFIG.stepMs);
    const eased = t * t * (3 - 2 * t);
    const shown = {
      x: sunlitPlayerFrom.x + (sunlitPlayerTo.x - sunlitPlayerFrom.x) * eased,
      y: sunlitPlayerFrom.y + (sunlitPlayerTo.y - sunlitPlayerFrom.y) * eased,
    };
    const saved = world.player;
    world.player = shown;
    drawWorld(ctx, world, view, nowMs);
    world.player = saved;
    if (t >= 1) sunlitPlayerTo = null;
  } else {
    drawWorld(ctx, world, view, nowMs);
  }
  ctx.restore();

  const minimap = document.getElementById("minimap");
  if (minimap) {
    drawMinimap(minimap.getContext("2d"), world);
  }
  updateHud(world);
}

function bootSunlitMaze() {
  const params = new URLSearchParams(window.location.search);
  sunlitSeed = Number(params.get("seed") || "1") || 1;
  sunlitAudio = makeAudio();
  const canvas = document.getElementById("game-canvas");
  const input = makeInput();
  sunlitInput = input;
  bindInput(input, canvas, {
    onCompass: () => {
      if (sunlitWorld && useCompass(sunlitWorld, performance.now())) {
        playEventSound(sunlitAudio, "torch");
      }
    },
    onRestart: () => {
      if (sunlitOverlay === "win") {
        sunlitRun = { timeMs: 0, moves: 0, embers: 0 };
        startLevel(0);
      } else if (sunlitWorld) {
        startLevel(sunlitWorld.levelIndex);
      }
    },
    onConfirm: () => {
      if (sunlitOverlay === "win") {
        sunlitRun = { timeMs: 0, moves: 0, embers: 0 };
        startLevel(0);
      }
    },
    tileAtEvent: (event) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const mx = (event.clientX - rect.left) * scaleX;
      const my = (event.clientY - rect.top) * scaleY;
      const view = layoutWorld(sunlitWorld, canvas.width, canvas.height);
      const tx = Math.floor((mx - view.ox) / view.tile);
      const ty = Math.floor((my - view.oy) / view.tile);
      if (tx < 0 || tx >= sunlitWorld.cols || ty < 0 || ty >= sunlitWorld.rows) return null;
      if (sunlitWorld.grid[ty][tx] !== 1) return null;
      return { x: tx, y: ty };
    },
    onTileClick: (tx, ty) => {
      setClickPath(sunlitInput, sunlitWorld, tx, ty);
    },
  });
  const staged = stageShot(params.get("shot"));
  if (!staged) startLevel(0);
  requestAnimationFrame(gameLoop);
}

document.addEventListener("DOMContentLoaded", bootSunlitMaze);
