"use strict";
/* Drawing: a bright daylight maze. The whole maze is always visible —
   explored ground is bright parchment, ground not walked yet is only dimmed
   warm, never black. Hazards are drawn at full brightness so danger is
   seen before it is stepped on. */

function layoutWorld(world, canvasW, canvasH) {
  const tile = Math.floor(Math.min(canvasW / world.cols, canvasH / world.rows));
  const ox = Math.floor((canvasW - tile * world.cols) / 2);
  const oy = Math.floor((canvasH - tile * world.rows) / 2);
  return { tile, ox, oy };
}

function tileCenter(view, x, y) {
  return { cx: view.ox + x * view.tile + view.tile / 2, cy: view.oy + y * view.tile + view.tile / 2 };
}

function drawWorld(ctx, world, view, nowMs) {
  const p = SUNLIT_CONFIG.palette;
  ctx.fillStyle = "#fbf3df";
  ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height);
  const warning = deadEndAhead(world.grid, world.player.x, world.player.y);

  for (let y = 0; y < world.rows; y++) {
    for (let x = 0; x < world.cols; x++) {
      const px = view.ox + x * view.tile;
      const py = view.oy + y * view.tile;
      const seen = world.explored.has(keyOf(x, y));
      if (world.grid[y][x] === 0) {
        ctx.fillStyle = p.wall;
        ctx.fillRect(px, py, view.tile, view.tile);
        ctx.fillStyle = p.wallTop;
        ctx.fillRect(px, py, view.tile, Math.max(2, view.tile * 0.12));
        ctx.fillStyle = p.wallEdge;
        ctx.fillRect(px, py + view.tile - Math.max(2, view.tile * 0.08), view.tile, Math.max(2, view.tile * 0.08));
        continue;
      }
      const lit = seen ? p.floorLit : p.floorDim;
      const alt = seen ? p.floorLitAlt : p.floorDimAlt;
      ctx.fillStyle = (x + y) % 2 === 0 ? lit : alt;
      ctx.fillRect(px, py, view.tile, view.tile);
    }
  }

  /* Traps: bright red spikes with a white mark and a pulsing amber ring,
     drawn at full brightness even on dimmed ground. */
  const pulse = 0.55 + 0.45 * Math.sin(nowMs / 240);
  for (const trapKey of world.traps) {
    const parts = trapKey.split(",");
    const c = tileCenter(view, Number(parts[0]), Number(parts[1]));
    const r = view.tile * 0.32;
    ctx.strokeStyle = "rgba(217, 119, 6, " + pulse.toFixed(2) + ")";
    ctx.lineWidth = Math.max(2, view.tile * 0.07);
    ctx.beginPath();
    ctx.arc(c.cx, c.cy, r + view.tile * 0.1, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = p.trap;
    ctx.beginPath();
    ctx.moveTo(c.cx, c.cy - r);
    ctx.lineTo(c.cx - r * 0.85, c.cy + r * 0.7);
    ctx.lineTo(c.cx + r * 0.85, c.cy + r * 0.7);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = p.trapMark;
    ctx.font = "bold " + Math.max(10, view.tile * 0.5) + "px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", c.cx, c.cy + view.tile * 0.08);
  }

  for (const torchKey of world.torches) {
    const parts = torchKey.split(",");
    const c = tileCenter(view, Number(parts[0]), Number(parts[1]));
    ctx.fillStyle = "#8a5f30";
    ctx.fillRect(c.cx - view.tile * 0.05, c.cy, view.tile * 0.1, view.tile * 0.32);
    ctx.fillStyle = p.torch;
    ctx.beginPath();
    ctx.arc(c.cx, c.cy - view.tile * 0.14, view.tile * 0.2, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const emberKey of world.embers) {
    const parts = emberKey.split(",");
    const c = tileCenter(view, Number(parts[0]), Number(parts[1]));
    ctx.fillStyle = p.ember;
    ctx.beginPath();
    ctx.arc(c.cx, c.cy, view.tile * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }

  if (world.key && !world.keyHeld) {
    const c = tileCenter(view, world.key.x, world.key.y);
    ctx.fillStyle = p.key;
    ctx.beginPath();
    ctx.arc(c.cx - view.tile * 0.1, c.cy, view.tile * 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(c.cx + view.tile * 0.05, c.cy - view.tile * 0.05, view.tile * 0.34, view.tile * 0.1);
    ctx.fillRect(c.cx + view.tile * 0.28, c.cy + view.tile * 0.02, view.tile * 0.08, view.tile * 0.16);
    ctx.fillRect(c.cx + view.tile * 0.16, c.cy + view.tile * 0.02, view.tile * 0.08, view.tile * 0.16);
  }

  for (const wisp of world.wisps) {
    const c = tileCenter(view, wisp.x, wisp.y);
    ctx.fillStyle = "rgba(139, 92, 246, 0.75)";
    ctx.beginPath();
    ctx.arc(c.cx, c.cy, view.tile * 0.26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(c.cx - view.tile * 0.08, c.cy - view.tile * 0.04, view.tile * 0.05, 0, Math.PI * 2);
    ctx.arc(c.cx + view.tile * 0.08, c.cy - view.tile * 0.04, view.tile * 0.05, 0, Math.PI * 2);
    ctx.fill();
  }

  /* The exit: an emerald portal that glows, labelled in the open. A
     padlock shows while the key is still missing. */
  const ec = tileCenter(view, world.exit.x, world.exit.y);
  const glowR = view.tile * (0.75 + 0.12 * Math.sin(nowMs / 300));
  const glow = ctx.createRadialGradient(ec.cx, ec.cy, view.tile * 0.2, ec.cx, ec.cy, glowR);
  glow.addColorStop(0, "rgba(74, 222, 128, 0.75)");
  glow.addColorStop(1, "rgba(74, 222, 128, 0)");
  ctx.fillStyle = glow;
  ctx.fillRect(ec.cx - glowR, ec.cy - glowR, glowR * 2, glowR * 2);
  ctx.fillStyle = p.exit;
  const er = view.tile * 0.34;
  ctx.beginPath();
  ctx.roundRect(ec.cx - er, ec.cy - er, er * 2, er * 2, er * 0.35);
  ctx.fill();
  ctx.fillStyle = "#ffffff";
  ctx.font = "bold " + Math.max(9, view.tile * 0.26) + "px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText("EXIT", ec.cx, ec.cy);
  if (world.key && !world.keyHeld) {
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(ec.cx - view.tile * 0.14, ec.cy + er * 0.55, view.tile * 0.28, view.tile * 0.24);
    ctx.strokeStyle = "#fbbf24";
    ctx.lineWidth = Math.max(2, view.tile * 0.06);
    ctx.beginPath();
    ctx.arc(ec.cx, ec.cy + er * 0.55, view.tile * 0.11, Math.PI, 0);
    ctx.stroke();
  }

  /* Dead-end warning: an amber chevron and tag at the mouth of the branch
     the player is about to enter, so the dead end is felt coming. */
  if (warning) {
    const wc = tileCenter(view, warning.x, warning.y);
    ctx.fillStyle = "rgba(217, 119, 6, " + (0.65 + 0.35 * pulse).toFixed(2) + ")";
    ctx.beginPath();
    ctx.moveTo(wc.cx, wc.cy - view.tile * 0.42);
    ctx.lineTo(wc.cx - view.tile * 0.3, wc.cy + view.tile * 0.1);
    ctx.lineTo(wc.cx + view.tile * 0.3, wc.cy + view.tile * 0.1);
    ctx.closePath();
    ctx.fill();
    ctx.font = "bold " + Math.max(10, view.tile * 0.3) + "px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.fillText("⚠ DEAD END", wc.cx, wc.cy - view.tile * 0.5);
  }

  /* Warm daylight around the player: a soft amber glow, never black. */
  const pc = tileCenter(view, world.player.x, world.player.y);
  const lightR = view.tile * world.lightRadius * 0.9;
  const halo = ctx.createRadialGradient(pc.cx, pc.cy, view.tile * 0.4, pc.cx, pc.cy, lightR);
  halo.addColorStop(0, "rgba(255, 214, 130, 0.28)");
  halo.addColorStop(1, "rgba(255, 214, 130, 0)");
  ctx.fillStyle = halo;
  ctx.fillRect(pc.cx - lightR, pc.cy - lightR, lightR * 2, lightR * 2);

  /* Compass beam: a dashed line from the player toward the exit. */
  if (nowMs < world.compassUntilMs) {
    ctx.strokeStyle = "rgba(14, 149, 148, 0.85)";
    ctx.lineWidth = Math.max(2, view.tile * 0.08);
    ctx.setLineDash([view.tile * 0.25, view.tile * 0.18]);
    ctx.beginPath();
    ctx.moveTo(pc.cx, pc.cy);
    ctx.lineTo(ec.cx, ec.cy);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  /* The player: a teal lantern-bearer with a white ring. */
  const blink = nowMs < world.invulnerableUntilMs && Math.floor(nowMs / 120) % 2 === 0;
  if (!blink) {
    ctx.fillStyle = p.player;
    ctx.beginPath();
    ctx.arc(pc.cx, pc.cy, view.tile * 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = p.playerRing;
    ctx.lineWidth = Math.max(2, view.tile * 0.07);
    ctx.beginPath();
    ctx.arc(pc.cx, pc.cy, view.tile * 0.3, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = "#fef3c7";
    ctx.beginPath();
    ctx.arc(pc.cx, pc.cy - view.tile * 0.05, view.tile * 0.1, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawMinimap(mctx, world) {
  const p = SUNLIT_CONFIG.palette;
  const w = mctx.canvas.width;
  const h = mctx.canvas.height;
  const tile = Math.min(w / world.cols, h / world.rows);
  const ox = (w - tile * world.cols) / 2;
  const oy = (h - tile * world.rows) / 2;
  mctx.fillStyle = p.minimapWall;
  mctx.fillRect(0, 0, w, h);
  for (let y = 0; y < world.rows; y++) {
    for (let x = 0; x < world.cols; x++) {
      if (world.grid[y][x] !== 1) continue;
      mctx.fillStyle = world.explored.has(keyOf(x, y)) ? p.minimapFloor : p.minimapUnexplored;
      mctx.fillRect(ox + x * tile, oy + y * tile, Math.ceil(tile), Math.ceil(tile));
    }
  }
  for (const dead of world.deadEnds) {
    mctx.fillStyle = p.deadEnd;
    mctx.fillRect(ox + dead.x * tile + tile * 0.25, oy + dead.y * tile + tile * 0.25, tile * 0.5, tile * 0.5);
  }
  if (world.key && !world.keyHeld) {
    mctx.fillStyle = p.key;
    mctx.fillRect(ox + world.key.x * tile, oy + world.key.y * tile, tile, tile);
  }
  mctx.fillStyle = p.exit;
  mctx.fillRect(ox + world.exit.x * tile, oy + world.exit.y * tile, tile, tile);
  mctx.fillStyle = p.player;
  mctx.beginPath();
  mctx.arc(ox + (world.player.x + 0.5) * tile, oy + (world.player.y + 0.5) * tile, Math.max(3, tile * 0.7), 0, Math.PI * 2);
  mctx.fill();
  mctx.strokeStyle = "#ffffff";
  mctx.lineWidth = 1.5;
  mctx.beginPath();
  mctx.arc(ox + (world.player.x + 0.5) * tile, oy + (world.player.y + 0.5) * tile, Math.max(3, tile * 0.7), 0, Math.PI * 2);
  mctx.stroke();
}
