/**
 * renderer.js - 60 FPS Archero-Style 2.5D Cartoon RPG Renderer for BIO-HUNTER
 * 3-Disease Edition: Dengue (Red #ef4444), Acute Diarrhea (Brown #a16207/#b45309), Influenza (Purple #a855f7)
 * Zero ctx.shadowBlur inside per-entity/per-particle loops for smooth mobile FPS.
 */
(function () {
  const BD = window.BioData;
  const OUT = '#0f172a';

  function rRect(ctx, x, y, w, h, r) {
    if (ctx.roundRect) {
      ctx.beginPath();
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.beginPath();
      ctx.rect(x, y, w, h);
    }
  }

  function safeRadialGrad(ctx, x0, y0, r0, x1, y1, r1, stops) {
    if (typeof ctx.createRadialGradient === 'function') {
      const g = ctx.createRadialGradient(x0, y0, r0, x1, y1, r1);
      if (g && typeof g.addColorStop === 'function') {
        stops.forEach(([pos, col]) => g.addColorStop(pos, col));
        return g;
      }
    }
    return stops[0] ? stops[0][1] : '#ffffff';
  }

  function safeLinearGrad(ctx, x0, y0, x1, y1, stops) {
    if (typeof ctx.createLinearGradient === 'function') {
      const g = ctx.createLinearGradient(x0, y0, x1, y1);
      if (g && typeof g.addColorStop === 'function') {
        stops.forEach(([pos, col]) => g.addColorStop(pos, col));
        return g;
      }
    }
    return stops[0] ? stops[0][1] : '#ffffff';
  }

  function hash2(x, y) {
    const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
    return n - Math.floor(n);
  }

  function drawShadow(ctx, x, y, rx, ry, alpha = 0.34) {
    ctx.fillStyle = `rgba(9, 14, 26, ${alpha})`;
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawStar(ctx, x, y, r, pts = 4, innerRatio = 0.38) {
    ctx.beginPath();
    for (let i = 0; i < pts * 2; i++) {
      const rad = (i % 2 === 0) ? r : r * innerRatio;
      const a = (i * Math.PI) / pts - Math.PI / 2;
      const px = x + Math.cos(a) * rad;
      const py = y + Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
  }

  function drawOutlinedText(ctx, text, x, y, fill, stroke = OUT, lw = 3.5) {
    ctx.lineJoin = 'round';
    ctx.miterLimit = 2;
    if (typeof ctx.strokeText === 'function') {
      ctx.strokeStyle = stroke;
      ctx.lineWidth = lw;
      ctx.strokeText(text, x, y);
    } else {
      ctx.fillStyle = stroke;
      ctx.fillText(text, x + 1, y + 1);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  class BioRenderer {
    constructor() {
      this.time = 0;
      this.motes = Array.from({ length: 24 }, () => ({
        x: Math.random(),
        y: Math.random(),
        r: 1.5 + Math.random() * 2.5,
        s: 0.25 + Math.random() * 0.5,
        p: Math.random() * Math.PI * 2
      }));
    }

    render(ctx, g, viewW, viewH, dpr, dt) {
      this.time += dt;
      const world = BD.WORLDS[(g.stage.worldId || 1) - 1] || BD.WORLDS[0];

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = world.wallDark || '#111827';
      ctx.fillRect(0, 0, viewW, viewH);

      const shakeX = g.shakeTime > 0 ? (Math.random() - 0.5) * g.shakeAmp : 0;
      const shakeY = g.shakeTime > 0 ? (Math.random() - 0.5) * g.shakeAmp : 0;

      // Viewport-width fit scale: room + side walls fill 100% of screen width (NO horizontal scroll!)
      const totalW = BD.ROOM_W + BD.WALL_SIDE * 2;
      const scale = viewW / totalW;
      const camX = BD.ROOM_W / 2 + shakeX;
      const camY = g.camY + shakeY;

      ctx.save();
      ctx.translate(viewW / 2, viewH / 2);
      ctx.scale(scale, scale);
      ctx.translate(-camX, -camY);

      this.drawArenaFloor(ctx, world);
      this.drawArenaWalls(ctx, world, !!g.gateOpen);
      if (g.roomState === 'angel') this.drawAngelRoom(ctx, g);
      this.drawObstacles(ctx, g.obstacles || [], world);
      this.drawHazards(ctx, g.hazards || []);
      this.drawTelegraphs(ctx, g.telegraphs || []);
      this.drawPickups(ctx, g.pickups || []);
      this.drawEnemies(ctx, g.enemies || [], g.player);
      if (g.boss) this.drawBoss(ctx, g.boss, g.player);
      this.drawHero(ctx, g);
      this.drawOrbitShields(ctx, g);
      this.drawPet(ctx, g);
      this.drawProjectiles(ctx, g.projectiles || []);
      this.drawEnemyBullets(ctx, g.enemyBullets || []);
      this.drawParticles(ctx, g.particles || []);
      this.drawPopups(ctx, g.popups || []);

      ctx.restore();

      this.drawAtmosphere(ctx, world, viewW, viewH, dt, g.tinnitusFlash, g.hurtFlash, g.infections, g.poisonFlash);

      // Smooth vertical room-slide transition overlay
      if (g.roomState === 'transition') {
        const a = Math.sin(Math.max(0, Math.min(1, g.transitionTimer / 0.36)) * Math.PI);
        ctx.fillStyle = `rgba(10, 16, 36, ${Math.min(0.95, a * 1.15)})`;
        ctx.fillRect(0, 0, viewW, viewH);
      }
    }

    /* ======================================================================
       LIVE LOBBY PEDESTAL SHOWCASE (Archero Hero Screen)
       ====================================================================== */
    renderLobbyShowcase(ctx, w, h, skin, pet, world, time) {
      const t = time != null ? time : this.time;
      const wd = world || BD.WORLDS[0];
      const sk = skin || BD.SKINS[0];
      const pt = pet || BD.PETS[0];

      const bg = safeLinearGrad(ctx, 0, 0, 0, h, [
        [0, wd.wallDark || '#1e1b4b'],
        [0.58, wd.wallFront || '#334155'],
        [1, wd.bg2 || '#1e293b']
      ]);
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(0,0,0,0.22)';
      ctx.beginPath();
      ctx.arc(w / 2, h * 0.56, Math.min(w, h) * 0.62, Math.PI, 0);
      ctx.lineTo(w / 2 + Math.min(w, h) * 0.62, h);
      ctx.lineTo(w / 2 - Math.min(w, h) * 0.62, h);
      ctx.closePath();
      ctx.fill();

      const spot = safeRadialGrad(ctx, w / 2, h * 0.12, 8, w / 2, h * 0.56, Math.max(w, h) * 0.62, [
        [0, 'rgba(255, 250, 210, 0.34)'],
        [0.45, wd.glow || 'rgba(56, 189, 248, 0.14)'],
        [1, 'rgba(0,0,0,0)']
      ]);
      ctx.fillStyle = spot;
      ctx.fillRect(0, 0, w, h);

      const cx = w / 2;
      const cy = h * 0.77;
      const rx = Math.min(122, w * 0.33);
      const ry = 22;

      drawShadow(ctx, cx, cy + 16, rx * 1.06, ry * 1.15, 0.42);

      const skirtGrad = safeLinearGrad(ctx, cx - rx, cy, cx + rx, cy, [
        [0, wd.wallDark || '#1e293b'],
        [0.5, wd.wallFront || '#475569'],
        [1, wd.wallDark || '#1e293b']
      ]);
      ctx.fillStyle = skirtGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy + 12, rx, ry, 0, 0, Math.PI);
      ctx.lineTo(cx - rx, cy);
      ctx.ellipse(cx, cy, rx, ry, 0, Math.PI, 0, true);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.stroke();

      const topGrad = safeRadialGrad(ctx, cx, cy - 4, 4, cx, cy, rx, [
        [0, wd.tileBevel || '#94a3b8'],
        [0.72, wd.bg1 || '#475569'],
        [1, wd.tileEdge || '#1e293b']
      ]);
      ctx.fillStyle = topGrad;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = wd.accent || '#facc15';
      ctx.lineWidth = 2.8;
      ctx.stroke();

      // Preview 3 orbiting disease shields faintly around pedestal!
      const shieldColors = ['#ef4444', '#a16207', '#a855f7'];
      shieldColors.forEach((col, i) => {
        const a = t * 1.2 + (i * Math.PI * 2) / 3;
        const sx = cx + Math.cos(a) * (rx * 0.85);
        const sy = cy - 28 + Math.sin(a) * 16;
        ctx.fillStyle = col;
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.arc(sx, sy, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      });

      const petX = cx + 62;
      const petY = cy - 30 + Math.sin(t * 3.1 + 1.2) * 5;
      drawShadow(ctx, petX, cy + 2, 18, 6, 0.3);
      ctx.save();
      ctx.translate(petX, petY);
      ctx.scale(1.42, 1.42);
      this.drawChibiPet(ctx, 0, 0, pt, t);
      ctx.restore();

      const heroX = cx - 12;
      const heroY = cy - 38 + Math.sin(t * 2.6) * 2.2;
      drawShadow(ctx, heroX, cy + 3, 28, 9, 0.38);
      ctx.save();
      ctx.translate(heroX, heroY);
      ctx.scale(1.85, 1.85);
      this.drawChibiHero(ctx, 0, 0, sk, {
        time: t, moving: false, aimX: 0.7, aimY: 0.25, attackAnim: 0, focused: false
      });
      ctx.restore();

      for (let i = 0; i < 12; i++) {
        const px = ((hash2(i, 1.3) * 0.86 + 0.07) * w) + Math.sin(t * 1.4 + i) * 8;
        const py = h - ((t * (16 + (i % 4) * 5) + i * 31) % (h + 16));
        const a = 0.25 + 0.45 * Math.sin(t * 3 + i * 1.7);
        ctx.globalAlpha = Math.max(0.08, a);
        ctx.fillStyle = (i % 2 === 0) ? '#fde047' : '#ffffff';
        drawStar(ctx, px, py, 2.5 + (i % 3), 4, 0.35);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    /* ======================================================================
       2.5D BEVELED ROOM FLOOR (9 x 15 tiles = 396 x 660)
       ====================================================================== */
    drawArenaFloor(ctx, world) {
      const T = BD.TILE_SIZE;
      const bevel = world.tileBevel || 'rgba(255,255,255,0.16)';
      const edge = world.tileEdge || 'rgba(0,0,0,0.22)';

      for (let r = 0; r < BD.ROOM_ROWS; r++) {
        for (let c = 0; c < BD.ROOM_COLS; c++) {
          const x = c * T;
          const y = r * T;
          const odd = (c + r) & 1;
          const h = hash2(c, r);

          ctx.fillStyle = edge;
          ctx.fillRect(x, y, T, T);

          ctx.fillStyle = odd ? world.bg1 : world.bg2;
          rRect(ctx, x + 1, y + 1, T - 2, T - 2, 5);
          ctx.fill();

          ctx.fillStyle = bevel;
          ctx.globalAlpha = odd ? 0.34 : 0.2;
          ctx.fillRect(x + 3, y + 2, T - 6, 3);
          ctx.globalAlpha = 1;

          if (world.id === 1 && h > 0.72) {
            ctx.fillStyle = '#74c353';
            ctx.beginPath();
            ctx.moveTo(x + 12, y + 26); ctx.lineTo(x + 9, y + 18); ctx.lineTo(x + 15, y + 22);
            ctx.lineTo(x + 18, y + 16); ctx.lineTo(x + 21, y + 26); ctx.closePath(); ctx.fill();
          } else if (world.id === 2 && h > 0.74) {
            ctx.fillStyle = 'rgba(146, 64, 14, 0.24)';
            ctx.save(); ctx.translate(x + T / 2, y + T / 2); ctx.rotate(Math.PI / 4);
            ctx.fillRect(-7, -7, 14, 14); ctx.restore();
          } else if (world.id === 3 && h > 0.76) {
            ctx.strokeStyle = 'rgba(233, 213, 255, 0.16)';
            ctx.lineWidth = 1.4;
            ctx.strokeRect(x + 9, y + 9, T - 18, T - 18);
          } else if (world.id === 4 && (c + r) % 2 === 0 && h > 0.72) {
            ctx.strokeStyle = 'rgba(253, 224, 71, 0.2)';
            ctx.lineWidth = 1.4;
            ctx.strokeRect(x + 7, y + 7, T - 14, T - 14);
          }
        }
      }
    }

    drawArenaWalls(ctx, world, gateOpen) {
      const W = BD.ROOM_W;
      const H = BD.ROOM_H;
      const ws = BD.WALL_SIDE;
      const wt = BD.WALL_TOP;
      const wb = BD.WALL_BOT;
      const wTop = world.wallTop || '#64748b';
      const wFront = world.wallFront || '#334155';
      const wDark = world.wallDark || '#0f172a';
      const frontH = 38;

      // Cast drop shadow onto floor edges
      ctx.fillStyle = 'rgba(0, 0, 0, 0.26)';
      ctx.fillRect(0, 0, W, 14);
      ctx.fillRect(0, 0, 10, H);
      ctx.fillRect(W - 10, 0, 10, H);

      // Top wall front masonry face
      ctx.fillStyle = wFront;
      ctx.fillRect(-ws, -frontH, W + ws * 2, frontH);
      ctx.strokeStyle = wDark;
      ctx.lineWidth = 1.8;
      for (let x = 0; x < W; x += 44) {
        ctx.beginPath(); ctx.moveTo(x, -frontH); ctx.lineTo(x, 0); ctx.stroke();
      }
      ctx.beginPath(); ctx.moveTo(0, -frontH / 2); ctx.lineTo(W, -frontH / 2); ctx.stroke();

      // Top parapet
      ctx.fillStyle = wTop;
      ctx.fillRect(-ws, -wt, W + ws * 2, wt - frontH);
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.5;
      ctx.strokeRect(-ws, -wt, W + ws * 2, wt - frontH);

      // Side & bottom walls
      ctx.fillStyle = wTop;
      ctx.fillRect(-ws, -frontH, ws, H + frontH + wb);
      ctx.fillRect(W, -frontH, ws, H + frontH + wb);
      ctx.fillStyle = wFront;
      ctx.fillRect(-ws, H, W + ws * 2, wb);

      ctx.strokeStyle = OUT; ctx.lineWidth = 3.5;
      ctx.strokeRect(0, 0, W, H);
      ctx.strokeStyle = world.accent; ctx.lineWidth = 2;
      ctx.strokeRect(1, 1, W - 2, H - 2);

      // Wall torches
      this.drawWallTorch(ctx, 64, -18, world.accent);
      this.drawWallTorch(ctx, W - 64, -18, world.accent);

      // Northern Archway Gate (Closed red bars vs Open golden portal!)
      const gx = W / 2;
      ctx.fillStyle = wDark;
      rRect(ctx, gx - 46, -wt + 6, 92, wt - 6, 12); ctx.fill();
      ctx.strokeStyle = gateOpen ? '#fde047' : '#ef4444';
      ctx.lineWidth = 3.5;
      ctx.stroke();

      if (gateOpen) {
        // Golden glowing portal + spill light onto floor
        const pGrad = safeRadialGrad(ctx, gx, -12, 4, gx, -4, 48, [
          [0, '#fef9c3'],
          [0.5, '#f59e0b'],
          [1, 'rgba(245, 158, 11, 0)']
        ]);
        ctx.fillStyle = pGrad;
        ctx.beginPath(); ctx.arc(gx, -4, 42, Math.PI, 0); ctx.lineTo(gx + 42, 2); ctx.lineTo(gx - 42, 2); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(253, 224, 71, 0.22)';
        ctx.beginPath();
        ctx.moveTo(gx - 38, 0); ctx.lineTo(gx + 38, 0);
        ctx.lineTo(gx + 56, 56); ctx.lineTo(gx - 56, 56);
        ctx.closePath(); ctx.fill();

        // Bouncing golden arrow indicator
        const by = 26 + Math.sin(this.time * 7) * 6;
        ctx.fillStyle = '#fde047';
        ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(gx, by - 12); ctx.lineTo(gx + 13, by + 4); ctx.lineTo(gx + 5, by + 4);
        ctx.lineTo(gx + 5, by + 13); ctx.lineTo(gx - 5, by + 13); ctx.lineTo(gx - 5, by + 4);
        ctx.lineTo(gx - 13, by + 4); ctx.closePath();
        ctx.fill(); ctx.stroke();
      } else {
        // Closed iron bars + red lock seal
        ctx.strokeStyle = '#94a3b8'; ctx.lineWidth = 3.5;
        for (let bx = gx - 30; bx <= gx + 30; bx += 15) {
          ctx.beginPath(); ctx.moveTo(bx, -wt + 12); ctx.lineTo(bx, 0); ctx.stroke();
        }
        ctx.fillStyle = '#ef4444';
        ctx.strokeStyle = OUT; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.arc(gx, -22, 10, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fef08a';
        ctx.fillRect(gx - 3.5, -24, 7, 5);
      }
      this.drawWallTorch(ctx, gx - 54, -wt + 10, '#fb923c');
      this.drawWallTorch(ctx, gx + 54, -wt + 10, '#fb923c');
    }

    /* ======================================================================
       2.5D THEMED OBSTACLES (low = water/planter, solid = extruded cover)
       ====================================================================== */
    drawObstacles(ctx, obstacles, world) {
      // Pass 1: Low obstacles (arrows & flyers pass over!)
      obstacles.forEach((ob) => {
        if (ob.kind !== 'low') return;
        ctx.fillStyle = world.id === 4 ? '#15803d' : '#0c4a6e';
        rRect(ctx, ob.x + 1, ob.y + 1, ob.w - 2, ob.h - 2, 7); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; ctx.stroke();
        if (world.id === 4) {
          // School flowerbed blossoms
          for (let fx = ob.x + 14; fx < ob.x + ob.w - 10; fx += 24) {
            ctx.fillStyle = '#fde047';
            ctx.beginPath(); ctx.arc(fx, ob.y + ob.h / 2, 4, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = '#f472b6';
            ctx.beginPath(); ctx.arc(fx + 9, ob.y + ob.h / 2 + 8, 3, 0, Math.PI * 2); ctx.fill();
          }
        } else {
          // Shimmering water pit ripples
          const rip = Math.sin(this.time * 3 + ob.x) * 3;
          ctx.fillStyle = '#0284c7';
          rRect(ctx, ob.x + 5, ob.y + 5, ob.w - 10, ob.h - 10, 5); ctx.fill();
          ctx.strokeStyle = 'rgba(224, 242, 254, 0.5)'; ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(ob.x + 14 + rip, ob.y + 16); ctx.lineTo(ob.x + ob.w - 18 + rip, ob.y + 16);
          ctx.moveTo(ob.x + 22 - rip, ob.y + ob.h - 16); ctx.lineTo(ob.x + ob.w - 14 - rip, ob.y + ob.h - 16);
          ctx.stroke();
        }
      });

      // Pass 2: Solid 3D extruded cover obstacles (blocks walk + bullets!)
      obstacles.forEach((ob) => {
        if (ob.kind !== 'solid') return;
        const elev = 10;
        // Ground shadow
        ctx.fillStyle = 'rgba(9, 14, 26, 0.38)';
        rRect(ctx, ob.x + 4, ob.y + 8, ob.w, ob.h, 6); ctx.fill();

        const frontCol = world.id === 1 ? '#4b5563' : world.id === 2 ? '#78350f' : world.id === 3 ? '#4c1d95' : '#334155';
        const topCol = world.id === 1 ? '#9ca3af' : world.id === 2 ? '#d97706' : world.id === 3 ? '#7c3aed' : '#64748b';
        const hiCol = world.id === 1 ? '#d1d5db' : world.id === 2 ? '#fde68a' : world.id === 3 ? '#c4b5fd' : '#cbd5e1';

        // Vertical front face
        ctx.fillStyle = frontCol;
        rRect(ctx, ob.x, ob.y, ob.w, ob.h, 5); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 2.5; ctx.stroke();

        // Extruded top cap
        ctx.fillStyle = topCol;
        rRect(ctx, ob.x, ob.y - elev, ob.w, ob.h - 6, 6); ctx.fill();
        ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; ctx.stroke();

        // Bevel highlight on top edge
        ctx.fillStyle = hiCol;
        ctx.globalAlpha = 0.52;
        ctx.fillRect(ob.x + 4, ob.y - elev + 3, ob.w - 8, 4);
        ctx.globalAlpha = 1;

        // World-specific detail
        if (world.id === 2) {
          // Wooden crate cross brace
          ctx.strokeStyle = '#78350f'; ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(ob.x + 6, ob.y - elev + 6); ctx.lineTo(ob.x + ob.w - 6, ob.y - elev + ob.h - 12);
          ctx.stroke();
        } else if (world.id === 3) {
          // Glowing lantern dot on pillar top
          ctx.fillStyle = '#fde047';
          ctx.beginPath(); ctx.arc(ob.x + ob.w / 2, ob.y - elev + (ob.h - 6) / 2, 5, 0, Math.PI * 2); ctx.fill();
        } else if (world.id === 4) {
          // School locker vents
          ctx.fillStyle = '#1e293b';
          ctx.fillRect(ob.x + 8, ob.y + ob.h - 14, ob.w - 16, 3);
        }
      });
    }

    /* ======================================================================
       NURSE / ANGEL ROOM (Sanctuary Before Boss)
       ====================================================================== */
    drawAngelRoom(ctx, g) {
      const cx = BD.ROOM_W / 2;
      const ny = BD.ROOM_H * 0.32;

      // Soft golden sanctuary rug
      ctx.fillStyle = 'rgba(253, 224, 71, 0.16)';
      ctx.strokeStyle = '#facc15';
      ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.ellipse(cx, BD.ROOM_H * 0.44, 148, 92, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Cute 2.5D Nurse character
      const bob = Math.sin(this.time * 3) * 2.5;
      drawShadow(ctx, cx, ny + 18, 18, 7, 0.32);
      ctx.save();
      ctx.translate(cx, ny - bob);
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.4;
      ctx.fillStyle = '#38bdf8'; rRect(ctx, -12, -2, 24, 18, 7); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.arc(0, -14, 13, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      // Nurse cap + red cross
      ctx.fillStyle = '#ffffff'; rRect(ctx, -10, -30, 20, 10, 3); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ef4444'; ctx.fillRect(-3.5, -27, 7, 2.5); ctx.fillRect(-1.2, -29, 2.4, 7);
      // Smiling eyes
      ctx.fillStyle = OUT;
      ctx.beginPath(); ctx.arc(-4.5, -14, 1.8, 0, Math.PI * 2); ctx.arc(4.5, -14, 1.8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      if (!g.angelUsed && Array.isArray(g.angelPads)) {
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        g.angelPads.forEach((pad) => {
          const p = 1 + Math.sin(this.time * 5 + (pad.kind === 'heal' ? 0 : 2)) * 0.06;
          const col = pad.kind === 'heal' ? '#22c55e' : '#facc15';
          ctx.save();
          ctx.translate(pad.x, pad.y);
          ctx.fillStyle = `${col}33`;
          ctx.strokeStyle = col;
          ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(0, 0, pad.r * p, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = col;
          if (pad.kind === 'heal') {
            ctx.fillRect(-9, -3.5, 18, 7); ctx.fillRect(-3.5, -9, 7, 18);
          } else {
            drawStar(ctx, 0, 0, 13, 5, 0.48); ctx.fill();
          }
          ctx.restore();
          ctx.font = 'bold 11px Prompt, sans-serif';
          drawOutlinedText(ctx, pad.label, pad.x, pad.y + pad.r + 14, col, OUT, 3);
        });
      }
    }

    drawWallTorch(ctx, x, y, color) {
      const flick = 1 + Math.sin(this.time * 11 + x) * 0.14;
      const g = safeRadialGrad(ctx, x, y, 2, x, y, 32 * flick, [
        [0, 'rgba(253, 224, 71, 0.44)'],
        [0.5, 'rgba(249, 115, 22, 0.18)'],
        [1, 'rgba(0,0,0,0)']
      ]);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, 32 * flick, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#334155'; ctx.fillRect(x - 4, y, 8, 12);
      ctx.fillStyle = '#f97316'; ctx.beginPath(); ctx.arc(x, y - 2, 6 * flick, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(x, y - 1, 3.2 * flick, 0, Math.PI * 2); ctx.fill();
    }

    /* ======================================================================
       HAZARDS (3 Disease-Specific Forbidden Traps)
       ====================================================================== */
    drawHazards(ctx, hazards) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      hazards.forEach((h) => {
        if (h.kind === 'aspirin_trap') {
          const p = 1 + Math.sin(this.time * 7) * 0.08;
          ctx.save();
          ctx.translate(h.x, h.y);
          ctx.strokeStyle = 'rgba(239, 68, 68, 0.78)'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(0, 0, 26 * p, 0, Math.PI * 2); ctx.stroke();
          drawShadow(ctx, 0, 14, 15, 5, 0.32);
          ctx.scale(p, p);
          ctx.fillStyle = '#ffffff';
          rRect(ctx, -11, -13, 22, 24, 6); ctx.fill();
          ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; ctx.stroke();
          ctx.fillStyle = '#dc2626';
          rRect(ctx, -9, -18, 18, 7, 3); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#ef4444'; ctx.fillRect(-10, -4, 20, 11);
          ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.moveTo(-5, -2); ctx.lineTo(5, 5); ctx.moveTo(5, -2); ctx.lineTo(-5, 5); ctx.stroke();
          ctx.restore();
          ctx.font = 'bold 10px Prompt, sans-serif';
          drawOutlinedText(ctx, 'ห้าม! แอสไพริน', h.x, h.y + 27, '#fef08a', OUT, 3.2);
        } else if (h.kind === 'raw_water') {
          // BROWN muddy contaminated water puddle + dirty bottle
          const wob = Math.sin(this.time * 4 + h.x) * 2;
          ctx.save();
          ctx.translate(h.x, h.y);
          ctx.fillStyle = 'rgba(120, 53, 15, 0.56)';
          ctx.beginPath(); ctx.ellipse(0, 8, 24, 11, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#d97706'; ctx.lineWidth = 2; ctx.stroke();
          ctx.rotate(-0.45);
          ctx.fillStyle = '#92400e';
          rRect(ctx, -8, -12, 16, 22, 5); ctx.fill();
          ctx.strokeStyle = OUT; ctx.lineWidth = 2.2; ctx.stroke();
          ctx.fillStyle = '#451a03'; ctx.fillRect(-5, -16, 10, 5);
          ctx.restore();
          ctx.fillStyle = '#d97706';
          ctx.beginPath(); ctx.arc(h.x + 12, h.y - 12 - wob, 3.5, 0, Math.PI * 2); ctx.fill();
          ctx.beginPath(); ctx.arc(h.x - 10, h.y - 16 + wob, 2.5, 0, Math.PI * 2); ctx.fill();
          ctx.font = 'bold 10px Prompt, sans-serif';
          drawOutlinedText(ctx, 'น้ำดิบ', h.x, h.y + 26, '#fde68a', OUT, 3.2);
        } else if (h.kind === 'abx_trap') {
          const p = 1 + Math.sin(this.time * 7) * 0.08;
          ctx.save();
          ctx.translate(h.x, h.y);
          ctx.strokeStyle = 'rgba(168, 85, 247, 0.85)'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(0, 0, 26 * p, 0, Math.PI * 2); ctx.stroke();
          drawShadow(ctx, 0, 13, 15, 5, 0.32);
          ctx.scale(p, p);
          ctx.save();
          ctx.rotate(-0.55);
          ctx.fillStyle = '#7e22ce'; rRect(ctx, -14, -7, 14, 14, 7); ctx.fill();
          ctx.fillStyle = '#e9d5ff'; rRect(ctx, 0, -7, 14, 14, 7); ctx.fill();
          ctx.strokeStyle = OUT; ctx.lineWidth = 2.4; rRect(ctx, -14, -7, 28, 14, 7); ctx.stroke();
          ctx.restore();
          ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 3.2;
          ctx.beginPath(); ctx.arc(0, 0, 14, 0, Math.PI * 2); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(-10, -10); ctx.lineTo(10, 10); ctx.stroke();
          ctx.restore();
          ctx.font = 'bold 9.5px Prompt, sans-serif';
          drawOutlinedText(ctx, 'ห้ามใช้กับไวรัส', h.x, h.y + 27, '#f5d0fe', OUT, 3.2);
        }
      });
    }

    /* ======================================================================
       PICKUPS & 3 DISEASE-SPECIFIC CURES
       ====================================================================== */
    drawPickups(ctx, pickups) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      pickups.forEach((pk) => {
        const bob = Math.sin(this.time * 5 + pk.x * 0.1) * 3;
        const py = pk.y + bob;

        if (pk.kind === 'xp') {
          drawShadow(ctx, pk.x, pk.y + 8, 6, 2.5, 0.28);
          const col = pk.val >= 25 ? '#facc15' : pk.val >= 14 ? '#38bdf8' : '#7dd3fc';
          const s = pk.val >= 25 ? 8.5 : 6.8;
          ctx.save();
          ctx.translate(pk.x, py);
          ctx.fillStyle = col;
          ctx.beginPath();
          ctx.moveTo(0, -s); ctx.lineTo(s * 0.8, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.8, 0);
          ctx.closePath(); ctx.fill();
          ctx.strokeStyle = OUT; ctx.lineWidth = 1.8; ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.moveTo(0, -s + 1.5); ctx.lineTo(s * 0.4, -0.5); ctx.lineTo(0, 1); ctx.lineTo(-s * 0.4, -0.5);
          ctx.closePath(); ctx.fill();
          ctx.restore();
        } else if (pk.kind === 'gold') {
          drawShadow(ctx, pk.x, pk.y + 9, 7, 2.8, 0.3);
          const spin = Math.max(0.32, Math.abs(Math.cos(this.time * 4 + pk.x)));
          ctx.save();
          ctx.translate(pk.x, py);
          ctx.scale(spin, 1);
          ctx.fillStyle = '#f59e0b'; ctx.beginPath(); ctx.arc(0, 0, 8.5, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = OUT; ctx.lineWidth = 2; ctx.stroke();
          ctx.fillStyle = '#fde047'; ctx.beginPath(); ctx.arc(0, 0, 5.5, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
        } else if (pk.kind === 'paracetamol_cure') {
          // Dengue Cure: Red-white paracetamol pack + cool cloth
          drawShadow(ctx, pk.x, pk.y + 14, 13, 4.5, 0.32);
          ctx.save();
          ctx.translate(pk.x, py);
          ctx.fillStyle = 'rgba(239, 68, 68, 0.30)';
          ctx.beginPath(); ctx.arc(0, 0, 21, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ffffff';
          rRect(ctx, -12, -12, 24, 24, 6); ctx.fill();
          ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 2.6; ctx.stroke();
          ctx.fillStyle = '#ef4444';
          ctx.fillRect(-6, -2.5, 12, 5);
          ctx.fillRect(-2.5, -6, 5, 12);
          ctx.restore();
          ctx.font = 'bold 9.5px Prompt, sans-serif';
          drawOutlinedText(ctx, 'พาราฯ', pk.x, pk.y + 24, '#fca5a5', OUT, 3);
        } else if (pk.kind === 'ors_cure') {
          // Diarrhea Cure: Warm BROWN-GOLD ORS medical packet
          drawShadow(ctx, pk.x, pk.y + 14, 13, 4.5, 0.32);
          ctx.save();
          ctx.translate(pk.x, py);
          ctx.fillStyle = 'rgba(180, 83, 9, 0.34)';
          ctx.beginPath(); ctx.arc(0, 0, 21, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#b45309';
          rRect(ctx, -12, -13, 24, 26, 5); ctx.fill();
          ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2.4; ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-6, -2.5, 12, 5);
          ctx.fillRect(-2.5, -6, 5, 12);
          ctx.restore();
          ctx.font = 'bold 9.5px Prompt, sans-serif';
          drawOutlinedText(ctx, 'ORS', pk.x, pk.y + 24, '#fde68a', OUT, 3);
        } else if (pk.kind === 'flu_care_cure') {
          // Influenza Cure: Purple fever care kit / warm cup
          drawShadow(ctx, pk.x, pk.y + 14, 13, 4.5, 0.32);
          ctx.save();
          ctx.translate(pk.x, py);
          ctx.fillStyle = 'rgba(168, 85, 247, 0.34)';
          ctx.beginPath(); ctx.arc(0, 0, 21, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#9333ea';
          rRect(ctx, -12, -12, 24, 24, 6); ctx.fill();
          ctx.strokeStyle = '#f5d0fe'; ctx.lineWidth = 2.4; ctx.stroke();
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(-6, -2.5, 12, 5);
          ctx.fillRect(-2.5, -6, 5, 12);
          ctx.restore();
          ctx.font = 'bold 9.5px Prompt, sans-serif';
          drawOutlinedText(ctx, 'ดูแลหวัด', pk.x, pk.y + 24, '#e9d5ff', OUT, 3);
        } else if (pk.kind === 'magnet') {
          drawShadow(ctx, pk.x, pk.y + 12, 11, 4, 0.3);
          ctx.save();
          ctx.translate(pk.x, py);
          ctx.strokeStyle = OUT; ctx.lineWidth = 9;
          ctx.beginPath(); ctx.arc(0, 2, 8.5, Math.PI, 0, false); ctx.stroke();
          ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 5.5;
          ctx.beginPath(); ctx.arc(0, 2, 8.5, Math.PI, 0, false); ctx.stroke();
          ctx.fillStyle = '#38bdf8';
          ctx.fillRect(-11.5, 2, 6, 7); ctx.fillRect(5.5, 2, 6, 7);
          ctx.restore();
        }
      });
    }

    drawTelegraphs(ctx, telegraphs) {
      telegraphs.forEach((tg) => {
        const p = 1 - Math.max(0, tg.timer / tg.maxTimer);
        ctx.save();
        ctx.translate(tg.x, tg.y);
        ctx.fillStyle = `rgba(239, 68, 68, ${0.14 + p * 0.28})`;
        ctx.beginPath(); ctx.arc(0, 0, tg.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#ef4444'; ctx.lineWidth = 3;
        ctx.setLineDash([10, 7]);
        ctx.beginPath(); ctx.arc(0, 0, tg.r, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = `rgba(254, 202, 202, ${0.15 + p * 0.35})`;
        ctx.beginPath(); ctx.arc(0, 0, tg.r * p, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#fef08a'; ctx.lineWidth = 2.5; ctx.stroke();
        ctx.font = 'bold 24px Outfit, Prompt, sans-serif';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        drawOutlinedText(ctx, '!', 0, 0, '#fef08a', '#7f1d1d', 4);
        ctx.restore();
      });
    }

    /* ======================================================================
       CUSTOM 2.5D MONSTERS (Dengue Red / Diarrhea Brown / Flu Purple)
       ====================================================================== */
    drawEnemies(ctx, enemies, player) {
      enemies.forEach((e) => {
        const flash = e.hitFlash > 0;
        const r = e.radius;
        const bounce = Math.abs(Math.sin(this.time * 8 + (e.x + e.y) * 0.02)) * 3.5;
        const flip = (player && player.x < e.x) ? -1 : 1;
        const sx = flash ? 1.18 * flip : (1 + Math.sin(this.time * 8 + e.x) * 0.05) * flip;
        const sy = flash ? 0.84 : (1 - Math.sin(this.time * 8 + e.x) * 0.05);

        drawShadow(ctx, e.x, e.y + r * 0.78, r * 0.88, r * 0.36, 0.34);

        if (e.superbug) {
          ctx.strokeStyle = '#f0abfc'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(e.x, e.y, r + 6, 0, Math.PI * 2); ctx.stroke();
        }
        if (e.slow > 0) {
          ctx.strokeStyle = '#fde68a'; ctx.lineWidth = 2.2;
          ctx.setLineDash([5, 4]);
          ctx.beginPath(); ctx.arc(e.x, e.y + r * 0.55, r + 3, 0, Math.PI * 2); ctx.stroke();
          ctx.setLineDash([]);
        }

        ctx.save();
        ctx.translate(e.x, e.y - bounce);
        ctx.scale(sx, sy);
        this.drawMonsterSprite(ctx, e.typeId, r, flash, e.superbug, e.color);
        ctx.restore();

        if (e.hp < e.maxHp) {
          const bw = Math.max(24, r * 2.1);
          const bx = e.x - bw / 2;
          const by = e.y - r - 14;
          ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
          rRect(ctx, bx - 1, by - 1, bw + 2, 6, 3); ctx.fill();
          ctx.fillStyle = e.color || '#ef4444';
          rRect(ctx, bx, by, bw * Math.max(0, e.hp / e.maxHp), 4, 2); ctx.fill();
        }
      });
    }

    drawMonsterSprite(ctx, typeId, r, flash, isSuperbug, fallbackColor) {
      const f = (c) => (flash ? '#ffffff' : c);
      ctx.strokeStyle = OUT;
      ctx.lineWidth = 2.4;

      if (typeId === 'mosquito' || typeId === 'red_drop') {
        const wingFlap = Math.sin(this.time * 36) * 0.35;
        ctx.fillStyle = 'rgba(254, 226, 226, 0.65)';
        ctx.save(); ctx.rotate(-0.6 + wingFlap);
        ctx.beginPath(); ctx.ellipse(-r * 0.2, -r * 0.65, r * 0.85, r * 0.34, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
        ctx.save(); ctx.rotate(0.45 - wingFlap);
        ctx.beginPath(); ctx.ellipse(r * 0.1, -r * 0.65, r * 0.72, r * 0.28, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = f(typeId === 'red_drop' ? '#dc2626' : '#7f1d1d');
        ctx.beginPath(); ctx.ellipse(-r * 0.25, r * 0.15, r * 0.75, r * 0.55, -0.2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (!flash) {
          ctx.fillStyle = '#fee2e2';
          ctx.fillRect(-r * 0.65, -r * 0.12, r * 0.22, r * 0.55);
          ctx.fillRect(-r * 0.25, -r * 0.15, r * 0.2, r * 0.55);
        }
        ctx.fillStyle = f('#ef4444');
        ctx.beginPath(); ctx.arc(r * 0.45, -r * 0.05, r * 0.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.strokeStyle = f(OUT); ctx.lineWidth = 2.6;
        ctx.beginPath(); ctx.moveTo(r * 0.85, r * 0.05); ctx.lineTo(r * 1.4, r * 0.3); ctx.stroke();
        if (typeId === 'red_drop' && !flash) {
          ctx.fillStyle = '#fde047';
          ctx.beginPath(); ctx.moveTo(r * 0.3, -r * 0.5); ctx.lineTo(r * 0.6, -r * 1.0); ctx.lineTo(r * 0.72, -r * 0.42); ctx.closePath(); ctx.fill();
        }
        if (!flash) {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath(); ctx.arc(r * 0.62, -r * 0.12, r * 0.2, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(r * 0.68, -r * 0.12, r * 0.09, 0, Math.PI * 2); ctx.fill();
        }
      } else if (typeId === 'larva') {
        const w = Math.sin(this.time * 12) * 2.5;
        ctx.fillStyle = f('#f87171'); ctx.beginPath(); ctx.arc(-r * 0.55, w * 0.4, r * 0.38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = f('#ef4444'); ctx.beginPath(); ctx.arc(0, -w * 0.3, r * 0.48, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = f('#dc2626'); ctx.beginPath(); ctx.arc(r * 0.52, w * 0.2, r * 0.44, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (!flash) {
          ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(r * 0.68, -r * 0.05, r * 0.18, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(r * 0.74, -r * 0.05, r * 0.08, 0, Math.PI * 2); ctx.fill();
        }
      } else if (typeId === 'fly') {
        // BROWN-BRONZE Diarrhea Fly (NOT green!)
        const wf = Math.sin(this.time * 40) * 0.3;
        ctx.fillStyle = 'rgba(254, 243, 199, 0.72)';
        ctx.save(); ctx.rotate(-0.4 + wf);
        ctx.beginPath(); ctx.ellipse(-r * 0.2, -r * 0.75, r * 0.75, r * 0.42, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.restore();
        ctx.fillStyle = f('#a16207');
        ctx.beginPath(); ctx.arc(0, 0, r * 0.88, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (!flash) {
          ctx.fillStyle = '#f59e0b';
          ctx.beginPath(); ctx.ellipse(-r * 0.22, -r * 0.28, r * 0.38, r * 0.2, -0.3, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#78350f';
          ctx.beginPath(); ctx.arc(r * 0.38, -r * 0.15, r * 0.38, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#fde68a';
          ctx.beginPath(); ctx.arc(r * 0.32, -r * 0.3, r * 0.14, 0, Math.PI * 2); ctx.fill();
        }
      } else if (typeId === 'germ') {
        // BROWN Diarrhea Bacteria Blob (NOT green!)
        ctx.fillStyle = f('#92400e');
        ctx.beginPath(); ctx.arc(0, 0, r * 0.92, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        for (let i = 0; i < 6; i++) {
          const a = (i * Math.PI * 2) / 6 + this.time * 1.5;
          ctx.fillStyle = f('#d97706');
          ctx.beginPath(); ctx.arc(Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92, r * 0.28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        if (!flash) {
          ctx.fillStyle = '#fde68a';
          ctx.beginPath(); ctx.arc(-r * 0.25, -r * 0.25, r * 0.28, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = OUT;
          ctx.beginPath(); ctx.arc(r * 0.18, -r * 0.08, 2.2, 0, Math.PI * 2); ctx.arc(r * 0.5, -r * 0.08, 2.2, 0, Math.PI * 2); ctx.fill();
        }
      } else if (typeId === 'dirty_drop') {
        // Dark-BROWN spoiled-food slime
        ctx.fillStyle = f('#78350f');
        ctx.beginPath(); ctx.arc(0, r * 0.2, r * 0.85, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = f('#92400e');
        ctx.beginPath(); ctx.arc(0, -r * 0.25, r * 0.62, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = f('#b45309');
        ctx.beginPath(); ctx.arc(0, -r * 0.62, r * 0.36, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (!flash) {
          ctx.fillStyle = '#fef08a';
          ctx.beginPath(); ctx.arc(-r * 0.22, -r * 0.1, r * 0.18, 0, Math.PI * 2); ctx.arc(r * 0.28, -r * 0.1, r * 0.18, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = OUT;
          ctx.beginPath(); ctx.arc(-r * 0.18, -r * 0.1, r * 0.09, 0, Math.PI * 2); ctx.arc(r * 0.32, -r * 0.1, r * 0.09, 0, Math.PI * 2); ctx.fill();
        }
      } else if (typeId === 'flu_cloud' && !isSuperbug) {
        ctx.fillStyle = f('#a855f7');
        ctx.beginPath();
        ctx.arc(-r * 0.42, r * 0.05, r * 0.58, 0, Math.PI * 2);
        ctx.arc(r * 0.42, r * 0.05, r * 0.58, 0, Math.PI * 2);
        ctx.arc(0, -r * 0.35, r * 0.65, 0, Math.PI * 2);
        ctx.fill(); ctx.stroke();
        if (!flash) {
          ctx.fillStyle = '#e9d5ff'; ctx.beginPath(); ctx.arc(-r * 0.15, -r * 0.5, r * 0.26, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath(); ctx.arc(-r * 0.12, r * 0.05, r * 0.18, 0, Math.PI * 2); ctx.arc(r * 0.38, r * 0.05, r * 0.18, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = OUT;
          ctx.beginPath(); ctx.arc(-r * 0.08, r * 0.05, r * 0.08, 0, Math.PI * 2); ctx.arc(r * 0.42, r * 0.05, r * 0.08, 0, Math.PI * 2); ctx.fill();
        }
      } else if (typeId === 'sneeze_imp') {
        // Purple Sneezing Imp (shoots droplets!)
        ctx.fillStyle = f('#c084fc');
        ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        // Puffy cheeks & horn
        ctx.fillStyle = f('#7e22ce');
        ctx.beginPath(); ctx.moveTo(-r * 0.4, -r * 0.7); ctx.lineTo(0, -r * 1.25); ctx.lineTo(r * 0.4, -r * 0.7); ctx.closePath(); ctx.fill(); ctx.stroke();
        if (!flash) {
          ctx.fillStyle = '#f5d0fe';
          ctx.beginPath(); ctx.arc(r * 0.45, r * 0.22, r * 0.32, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath(); ctx.arc(-r * 0.12, -r * 0.15, r * 0.2, 0, Math.PI * 2); ctx.arc(r * 0.36, -r * 0.15, r * 0.2, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = OUT;
          ctx.beginPath(); ctx.arc(r * 0.8, r * 0.2, r * 0.12, 0, Math.PI * 2); ctx.fill();
        }
      } else if (typeId === 'superbug' || isSuperbug) {
        for (let i = 0; i < 8; i++) {
          const a = (i * Math.PI * 2) / 8 + this.time * 1.4;
          ctx.fillStyle = f('#f59e0b');
          ctx.beginPath(); ctx.arc(Math.cos(a) * r, Math.sin(a) * r, r * 0.28, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = f('#581c87');
        ctx.beginPath(); ctx.arc(0, 0, r * 0.9, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (!flash) {
          ctx.strokeStyle = '#f0abfc'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.arc(0, 0, r * 0.55, 0, Math.PI * 2); ctx.stroke();
          ctx.fillStyle = '#fef08a'; ctx.fillRect(-r * 0.45, -r * 0.2, r * 0.9, r * 0.28);
        }
      } else {
        ctx.fillStyle = f(fallbackColor || '#ef4444');
        ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      }
    }

    /* ======================================================================
       EPIC 2.5D BOSSES (4 Bosses including 3-Disease Tri-Orb Overlord)
       ====================================================================== */
    drawBoss(ctx, boss, player) {
      const r = boss.radius;
      const pulse = 1 + Math.sin(this.time * 5) * 0.06;
      const flash = boss.hitFlash > 0;
      const flip = (player && player.x < boss.x) ? -1 : 1;

      drawShadow(ctx, boss.x, boss.y + r * 0.82, r * 1.08, r * 0.42, 0.42);

      ctx.save();
      ctx.translate(boss.x, boss.y);
      ctx.rotate(this.time * 1.8);
      ctx.strokeStyle = boss.color;
      ctx.lineWidth = 4;
      ctx.setLineDash([18, 12]);
      ctx.beginPath(); ctx.arc(0, 0, (r + 16) * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#fde047'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(0, 0, (r + 8) * pulse, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();

      const bounce = Math.abs(Math.sin(this.time * 4.5)) * 5;
      ctx.save();
      ctx.translate(boss.x, boss.y - bounce);
      ctx.scale(flash ? 1.1 * flip : flip, flash ? 0.9 : 1);

      if (boss.id === 'boss_apex') {
        // Giant 3-disease tri-orb overlord (Red Dengue + Brown Diarrhea + Purple Flu)
        const colors = ['#ef4444', '#a16207', '#a855f7'];
        colors.forEach((col, i) => {
          const a = this.time * 2.2 + (i * Math.PI * 2) / 3;
          ctx.fillStyle = flash ? '#ffffff' : col;
          ctx.strokeStyle = OUT; ctx.lineWidth = 2.6;
          ctx.beginPath(); ctx.arc(Math.cos(a) * (r * 0.88), Math.sin(a) * (r * 0.88), r * 0.34, 0, Math.PI * 2);
          ctx.fill(); ctx.stroke();
        });
        ctx.fillStyle = flash ? '#ffffff' : '#1e1b4b';
        ctx.strokeStyle = '#facc15'; ctx.lineWidth = 3.5;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.86, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        if (!flash) {
          ctx.fillStyle = '#fde047';
          ctx.beginPath(); ctx.arc(-10, -4, 6, 0, Math.PI * 2); ctx.arc(10, -4, 6, 0, Math.PI * 2); ctx.fill();
        }
      } else {
        const baseType = {
          boss_dengue: 'red_drop',
          boss_diarrhea: 'fly',
          boss_flu: 'flu_cloud'
        }[boss.id] || 'superbug';
        this.drawMonsterSprite(ctx, baseType, r * 0.96, flash, false, boss.color);
      }

      // Golden 3-point Boss Crown
      ctx.fillStyle = '#facc15'; ctx.strokeStyle = OUT; ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-r * 0.55, -r * 0.78);
      ctx.lineTo(-r * 0.62, -r * 1.32);
      ctx.lineTo(-r * 0.2, -r * 1.02);
      ctx.lineTo(0, -r * 1.44);
      ctx.lineTo(r * 0.2, -r * 1.02);
      ctx.lineTo(r * 0.62, -r * 1.32);
      ctx.lineTo(r * 0.55, -r * 0.78);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = boss.color;
      ctx.beginPath(); ctx.arc(0, -r * 0.96, r * 0.14, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }

    /* ======================================================================
       ORBITING PREVENTION SHIELDS (Layer 3 - 2.5D Specific Barriers)
       ====================================================================== */
    drawOrbitShields(ctx, g) {
      if (typeof g.getShieldOrbs !== 'function') return;
      const orbs = g.getShieldOrbs();
      if (!orbs.length) return;

      // Subtle dashed orbital guide rings per unique orbit radius
      const seenR = new Set();
      orbs.forEach((o) => {
        if (seenR.has(o.orbitR)) return;
        seenR.add(o.orbitR);
        ctx.save();
        ctx.strokeStyle = o.evo ? 'rgba(253, 224, 71, 0.38)' : `${o.baseColor}44`;
        ctx.lineWidth = 1.6;
        ctx.setLineDash([7, 9]);
        ctx.beginPath(); ctx.arc(g.player.x, g.player.y, o.orbitR, 0, Math.PI * 2); ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      });

      // Draw each custom 2.5D shield orb
      orbs.forEach((o) => {
        ctx.save();
        ctx.translate(o.x, o.y);
        // Translucent aura ring
        ctx.fillStyle = o.evo ? 'rgba(253, 224, 71, 0.30)' : `${o.baseColor}38`;
        ctx.beginPath(); ctx.arc(0, 0, o.r + 5, 0, Math.PI * 2); ctx.fill();

        ctx.strokeStyle = o.evo ? '#fde047' : OUT;
        ctx.lineWidth = o.evo ? 2.8 : 2.2;

        if (o.shieldId === 'net_shield') {
          // Red hex mosquito-net shield
          ctx.fillStyle = o.evo ? '#f59e0b' : '#ef4444';
          ctx.beginPath();
          for (let i = 0; i < 6; i++) {
            const a = (i * Math.PI) / 3 - Math.PI / 6;
            const px = Math.cos(a) * o.r;
            const py = Math.sin(a) * o.r;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath(); ctx.fill(); ctx.stroke();
          // Criss-cross mosquito net mesh
          ctx.strokeStyle = '#fef2f2'; ctx.lineWidth = 1.4;
          ctx.beginPath();
          ctx.moveTo(-6, -6); ctx.lineTo(6, 6);
          ctx.moveTo(6, -6); ctx.lineTo(-6, 6);
          ctx.moveTo(0, -8); ctx.lineTo(0, 8);
          ctx.stroke();
        } else if (o.shieldId === 'cover_shield') {
          // Brown 2.5D Thai food cover (ฝาชี)
          ctx.fillStyle = o.evo ? '#f59e0b' : '#a16207';
          ctx.beginPath();
          ctx.arc(0, 3, o.r * 0.92, Math.PI, 0);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          // Top knob
          ctx.fillStyle = '#fde047';
          ctx.beginPath(); ctx.arc(0, -o.r * 0.72, 3.8, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          // Rim stripe
          ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(-o.r * 0.85, 3); ctx.lineTo(o.r * 0.85, 3); ctx.stroke();
        } else {
          // Purple pleated mask barrier
          ctx.fillStyle = o.evo ? '#e879f9' : '#a855f7';
          ctx.beginPath(); ctx.arc(0, 0, o.r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#f5f3ff';
          rRect(ctx, -8, -5.5, 16, 11, 3); ctx.fill();
          ctx.strokeStyle = '#7e22ce'; ctx.lineWidth = 1.3;
          ctx.beginPath();
          ctx.moveTo(-6, -1.8); ctx.lineTo(6, -1.8);
          ctx.moveTo(-6, 1.8); ctx.lineTo(6, 1.8);
          ctx.stroke();
        }
        ctx.restore();
      });
    }

    /* ======================================================================
       CUSTOM 2.5D CHIBI HERO + ARCHERO FOCUS RING
       ====================================================================== */
    drawHero(ctx, g) {
      const p = g.player;
      const skin = BD.SKINS.find((s) => s.id === g.save.equippedSkin) || BD.SKINS[0];
      const aimX = p.aimX != null ? p.aimX : p.dirX;
      const aimY = p.aimY != null ? p.aimY : p.dirY;
      const aimAng = Math.atan2(aimY, aimX);

      g.ghosts.forEach((gh) => {
        ctx.globalAlpha = Math.max(0, gh.life / 0.22) * 0.42;
        ctx.fillStyle = '#38bdf8';
        ctx.beginPath(); ctx.arc(gh.x, gh.y, 17, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = 1;
      });

      // Archero Focus Ring (golden pulse when standing still +30% fire rate!)
      ctx.save();
      ctx.translate(p.x, p.y + 12);
      if (p.focused) {
        const fp = 1 + Math.sin(this.time * 8) * 0.06;
        ctx.strokeStyle = 'rgba(250, 204, 21, 0.92)';
        ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.ellipse(0, 0, 28 * fp, 14 * fp, 0, 0, Math.PI * 2); ctx.stroke();
      } else {
        ctx.strokeStyle = 'rgba(56, 189, 248, 0.72)';
        ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.ellipse(0, 0, 25, 12.5, 0, 0, Math.PI * 2); ctx.stroke();
      }
      ctx.rotate(aimAng);
      ctx.fillStyle = '#fde047'; ctx.strokeStyle = OUT; ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(31, 0); ctx.lineTo(22, -6); ctx.lineTo(24, 0); ctx.lineTo(22, 6);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.restore();

      drawShadow(ctx, p.x, p.y + 16, 17, 7, 0.36);

      ctx.save();
      ctx.translate(p.x, p.y);
      this.drawChibiHero(ctx, 0, 0, skin, {
        time: this.time,
        moving: p.moving,
        aimX,
        aimY,
        attackAnim: p.attackAnim || 0,
        focused: p.focused
      });
      ctx.restore();

      // Active poison bubbles rising around hero
      if (g.infections) {
        let bx = -18;
        Object.entries(g.infections).forEach(([id, sec]) => {
          if (sec <= 0) return;
          const d = BD.DISEASES[id];
          const py = p.y - 12 - ((this.time * 28 + Math.abs(bx) * 3) % 28);
          ctx.fillStyle = d ? d.color : '#ef4444';
          ctx.beginPath(); ctx.arc(p.x + bx, py, 4.2, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.stroke();
          bx += 18;
        });
      }

      // Floating HP bar above Hero
      const bw = 48;
      const bx = p.x - bw / 2;
      const by = p.y - 45;
      const ratio = Math.max(0, Math.min(1, p.hp / p.maxHp));
      ctx.fillStyle = OUT; rRect(ctx, bx - 2, by - 2, bw + 4, 11, 5); ctx.fill();
      ctx.fillStyle = '#1e293b'; rRect(ctx, bx, by, bw, 7, 3.5); ctx.fill();
      ctx.fillStyle = ratio < 0.3 ? '#ef4444' : ratio < 0.6 ? '#f59e0b' : '#22c55e';
      if (ratio > 0) {
        rRect(ctx, bx, by, bw * ratio, 7, 3.5); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.32)';
        ctx.fillRect(bx + 2, by + 1, Math.max(0, bw * ratio - 4), 2.5);
      }
      ctx.font = 'bold 9.5px Outfit, Prompt, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      drawOutlinedText(ctx, `${Math.ceil(p.hp)}`, p.x, by - 6, '#ffffff', OUT, 3);
      if (p.focused) {
        ctx.font = 'bold 8.5px Outfit, Prompt, sans-serif';
        drawOutlinedText(ctx, 'FOCUS +30%', p.x, p.y + 33, '#fde047', OUT, 2.8);
      }
    }

    drawChibiHero(ctx, x, y, skin, opts) {
      const t = opts.time || 0;
      const moving = !!opts.moving;
      const bounce = moving ? Math.abs(Math.sin(t * 13)) * 3.5 : Math.sin(t * 3) * 1.2;
      const step = moving ? Math.sin(t * 13) * 4.5 : 0;
      const faceFlip = (opts.aimX < -0.15) ? -1 : 1;
      const aimAng = Math.atan2(opts.aimY || 0, opts.aimX || 1);
      const recoil = (opts.attackAnim > 0) ? Math.sin((opts.attackAnim / 0.14) * Math.PI) * 5 : 0;

      ctx.save();
      ctx.translate(x, y - bounce);
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.4;

      // Cape
      const capeWave = Math.sin(t * (moving ? 12 : 4)) * 3.5;
      ctx.fillStyle = skin.cape || '#0369a1';
      ctx.beginPath();
      ctx.moveTo(-10 * faceFlip, -4);
      ctx.lineTo(-16 * faceFlip + capeWave * 0.5, 14);
      ctx.lineTo(4 * faceFlip, 12);
      ctx.lineTo(6 * faceFlip, -4);
      ctx.closePath(); ctx.fill(); ctx.stroke();

      // Boots
      ctx.fillStyle = '#1e293b';
      rRect(ctx, -9, 9 + step * 0.55, 7, 7, 3); ctx.fill(); ctx.stroke();
      rRect(ctx, 2, 9 - step * 0.55, 7, 7, 3); ctx.fill(); ctx.stroke();

      // Torso
      ctx.fillStyle = safeLinearGrad(ctx, 0, -6, 0, 12, [[0, skin.primary], [1, skin.cape || '#0f172a']]);
      rRect(ctx, -11, -5, 22, 16, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = skin.trim || '#facc15'; ctx.fillRect(-10, 5, 20, 3.2);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(-4, -2, 8, 3); ctx.fillRect(-1.5, -4.5, 3, 8);

      // Shoulders
      ctx.fillStyle = skin.primary;
      ctx.beginPath(); ctx.arc(-11, -1, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath(); ctx.arc(11, -1, 5.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();

      // Chibi Helmet
      ctx.fillStyle = skin.helmet || '#e0f2fe';
      ctx.beginPath(); ctx.arc(0, -13, 14.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.65)';
      ctx.beginPath(); ctx.ellipse(-5, -21, 6, 3.2, -0.45, 0, Math.PI * 2); ctx.fill();

      // Glowing visor
      const vx = Math.max(-3.5, Math.min(3.5, (opts.aimX || 0) * 3.5));
      ctx.fillStyle = '#0f172a'; rRect(ctx, -10 + vx, -17, 20, 9.5, 4.5); ctx.fill();
      ctx.fillStyle = skin.visor || '#7dd3fc'; rRect(ctx, -8 + vx, -15.5, 16, 6, 3); ctx.fill();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-4 + vx, -13.5, 1.8, 0, Math.PI * 2); ctx.fill();

      // Archero Immunity Energy Bow
      ctx.save();
      ctx.rotate(aimAng);
      ctx.translate(15 - recoil, 0);
      ctx.strokeStyle = opts.focused ? '#fde047' : (skin.trim || '#facc15');
      ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.arc(-2, 0, 10, -1.1, 1.1); ctx.stroke();
      ctx.strokeStyle = '#7dd3fc'; ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.moveTo(2.5, -9); ctx.lineTo(2.5, 9); ctx.stroke();
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(5, 0, 2.8, 0, Math.PI * 2); ctx.fill();
      ctx.restore();

      ctx.restore();
    }

    /* ======================================================================
       CUSTOM 2.5D CHIBI PETS (All 6 incl. para_bird)
       ====================================================================== */
    drawPet(ctx, g) {
      const pet = BD.PETS.find((x) => x.id === g.save.equippedPet) || BD.PETS[0];
      if (!pet) return;
      const px = g.petPos.x;
      const py = g.petPos.y + Math.sin(this.time * 4.2) * 3;
      drawShadow(ctx, g.petPos.x, g.petPos.y + 15, 11, 4.5, 0.3);
      ctx.save();
      ctx.translate(px, py);
      this.drawChibiPet(ctx, 0, 0, pet, this.time);
      ctx.restore();
    }

    drawChibiPet(ctx, x, y, pet, time) {
      const t = time || 0;
      ctx.save();
      ctx.translate(x, y);
      ctx.strokeStyle = OUT; ctx.lineWidth = 2.2;

      if (pet.id === 'dog_vhv') {
        ctx.fillStyle = '#f59e0b';
        ctx.beginPath(); ctx.moveTo(-10, -5); ctx.lineTo(-12, -16); ctx.lineTo(-3, -10); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(10, -5); ctx.lineTo(12, -16); ctx.lineTo(3, -10); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fbbf24'; ctx.beginPath(); ctx.arc(0, -1, 11.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fef3c7'; ctx.beginPath(); ctx.ellipse(0, 3, 7.5, 5.5, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#0284c7'; rRect(ctx, -9, 7, 18, 5, 2.5); ctx.fill(); ctx.stroke();
        ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(-4, -2, 2, 0, Math.PI * 2); ctx.arc(4, -2, 2, 0, Math.PI * 2); ctx.fill();
      } else if (pet.id === 'ors_drone') {
        const pw = 14 + Math.sin(t * 28) * 6;
        ctx.fillStyle = '#94a3b8'; ctx.fillRect(-pw, -15, pw * 2, 3);
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, 11.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#b45309'; ctx.fillRect(-5, -2, 10, 4); ctx.fillRect(-2, -5, 4, 10);
      } else if (pet.id === 'soap_bot') {
        this.drawGlossyBubble(ctx, 0, 0, 12.5, '#d97706');
        ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(-4, -1, 2, 0, Math.PI * 2); ctx.arc(4, -1, 2, 0, Math.PI * 2); ctx.fill();
      } else if (pet.id === 'mask_cat') {
        ctx.fillStyle = '#f8fafc';
        ctx.beginPath(); ctx.moveTo(-10, -4); ctx.lineTo(-11, -16); ctx.lineTo(-2, -10); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(10, -4); ctx.lineTo(11, -16); ctx.lineTo(2, -10); ctx.closePath(); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#9333ea'; rRect(ctx, -10, -5, 20, 7, 3); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#fef08a'; ctx.beginPath(); ctx.arc(-4, -1.5, 2, 0, Math.PI * 2); ctx.arc(4, -1.5, 2, 0, Math.PI * 2); ctx.fill();
      } else if (pet.id === 'zap_owl') {
        const wf = Math.sin(t * 16) * 4;
        ctx.fillStyle = '#dc2626';
        ctx.beginPath(); ctx.ellipse(-11, wf * 0.4, 5, 8, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(11, -wf * 0.4, 5, 8, 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#facc15'; ctx.beginPath(); ctx.arc(0, 0, 11, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(-4, -2, 3.6, 0, Math.PI * 2); ctx.arc(4, -2, 3.6, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(-4, -2, 1.8, 0, Math.PI * 2); ctx.arc(4, -2, 1.8, 0, Math.PI * 2); ctx.fill();
      } else {
        // para_bird - Red/white guardian bird
        const wf = Math.sin(t * 15) * 4;
        ctx.fillStyle = '#fca5a5';
        ctx.beginPath(); ctx.ellipse(-12, wf * 0.4, 6, 8, -0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.beginPath(); ctx.ellipse(12, -wf * 0.4, 6, 8, 0.4, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(0, 0, 11.5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        ctx.fillStyle = '#ef4444'; ctx.fillRect(-4.5, -6, 9, 3); ctx.fillRect(-1.5, -9, 3, 9);
        ctx.fillStyle = OUT; ctx.beginPath(); ctx.arc(-4, 1, 1.8, 0, Math.PI * 2); ctx.arc(4, 1, 1.8, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }

    drawGlossyBubble(ctx, x, y, r, tint = '#2dd4bf') {
      ctx.fillStyle = safeRadialGrad(ctx, x - r * 0.3, y - r * 0.3, r * 0.1, x, y, r, [
        [0, 'rgba(255, 255, 255, 0.78)'],
        [0.52, `${tint}99`],
        [1, 'rgba(15, 23, 42, 0.55)']
      ]);
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#fef3c7'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.beginPath(); ctx.ellipse(x - r * 0.36, y - r * 0.36, r * 0.28, r * 0.16, -0.6, 0, Math.PI * 2); ctx.fill();
    }

    /* ======================================================================
       PROJECTILES (Arrows, Lightning, Bubbles, HEPA Rings, Enemy Sneeze Orbs)
       ====================================================================== */
    drawProjectiles(ctx, projectiles) {
      projectiles.forEach((pr) => {
        if (pr.kind === 'arrow') {
          const ang = Math.atan2(pr.vy || 0, pr.vx || 1);
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(ang);
          // Light trail
          ctx.fillStyle = pr.color === '#fde047' ? 'rgba(253, 224, 71, 0.32)' : 'rgba(56, 189, 248, 0.32)';
          ctx.fillRect(-20, -2.5, 16, 5);
          // Arrow shaft
          ctx.strokeStyle = OUT; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.stroke();
          ctx.strokeStyle = pr.color || '#38bdf8'; ctx.lineWidth = 2.6;
          ctx.stroke();
          // Arrowhead
          ctx.fillStyle = '#ffffff';
          ctx.beginPath(); ctx.moveTo(13, 0); ctx.lineTo(5, -4.5); ctx.lineTo(5, 4.5); ctx.closePath(); ctx.fill();
          ctx.restore();
        } else if (pr.kind === 'lightning') {
          const segs = 4;
          const pts = [{ x: pr.x, y: pr.y }];
          for (let i = 1; i < segs; i++) {
            const f = i / segs;
            pts.push({
              x: pr.x + (pr.tx - pr.x) * f + (Math.random() - 0.5) * 20,
              y: pr.y + (pr.ty - pr.y) * f + (Math.random() - 0.5) * 20
            });
          }
          pts.push({ x: pr.tx, y: pr.ty });
          ctx.lineCap = 'round'; ctx.lineJoin = 'round';
          ctx.strokeStyle = pr.color; ctx.lineWidth = pr.evo ? 8 : 6; ctx.globalAlpha = 0.65;
          ctx.beginPath();
          pts.forEach((pt, idx) => (idx === 0 ? ctx.moveTo(pt.x, pt.y) : ctx.lineTo(pt.x, pt.y)));
          ctx.stroke();
          ctx.globalAlpha = 1; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = pr.evo ? 3 : 2.2; ctx.stroke();
          ctx.fillStyle = '#fef08a'; drawStar(ctx, pr.tx, pr.ty, pr.evo ? 12 : 8, 4, 0.35); ctx.fill();
        } else if (pr.kind === 'ring') {
          const p = 1 - Math.max(0, pr.life / pr.maxLife);
          const rad = pr.r * (0.35 + p * 0.65);
          ctx.globalAlpha = (1 - p) * 0.85;
          ctx.strokeStyle = pr.color; ctx.lineWidth = 6 * (1 - p * 0.5);
          ctx.beginPath(); ctx.arc(pr.x, pr.y, rad, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(pr.x, pr.y, rad * 0.88, 0, Math.PI * 2); ctx.stroke();
          ctx.globalAlpha = 1;
        } else if (pr.icon === '🫧') {
          this.drawGlossyBubble(ctx, pr.x, pr.y, pr.r || 12, '#d97706');
        } else {
          ctx.fillStyle = pr.color || '#38bdf8';
          ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.r || 8, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2; ctx.stroke();
        }
      });
    }

    drawEnemyBullets(ctx, bullets) {
      bullets.forEach((b) => {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.fillStyle = 'rgba(168, 85, 247, 0.32)';
        ctx.beginPath(); ctx.arc(0, 0, b.r + 4, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#a855f7';
        ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#f5d0fe'; ctx.lineWidth = 2; ctx.stroke();
        ctx.restore();
      });
    }

    drawParticles(ctx, particles) {
      particles.forEach((pt) => {
        ctx.globalAlpha = Math.max(0, pt.life / pt.maxLife);
        ctx.fillStyle = pt.color;
        if (pt.shape === 'star') {
          drawStar(ctx, pt.x, pt.y, pt.size * 1.9, 4, 0.35);
          ctx.fill();
        } else {
          ctx.beginPath(); ctx.arc(pt.x, pt.y, pt.size, 0, Math.PI * 2); ctx.fill();
        }
      });
      ctx.globalAlpha = 1;
    }

    drawPopups(ctx, popups) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      popups.forEach((pp) => {
        const age = 1 - Math.max(0, pp.life / pp.maxLife);
        const popScale = age < 0.18 ? (0.7 + (age / 0.18) * 0.55) : 1;
        ctx.save();
        ctx.translate(pp.x, pp.y);
        ctx.scale(popScale, popScale);
        ctx.globalAlpha = Math.max(0, pp.life / pp.maxLife);
        ctx.font = pp.big ? '800 17px Outfit, Prompt, sans-serif' : '700 13px Outfit, Prompt, sans-serif';
        drawOutlinedText(ctx, pp.text, 0, 0, pp.color, OUT, pp.big ? 4 : 3);
        ctx.restore();
      });
      ctx.globalAlpha = 1;
    }

    drawAtmosphere(ctx, world, vw, vh, dt, tinFlash, hurtFlash, infections, poisonFlash) {
      const mCol = world.id === 1 ? '#d9f99d' : world.id === 2 ? '#fde68a' : world.id === 3 ? '#e9d5ff' : '#fef9c3';
      this.motes.forEach((m) => {
        m.y = (m.y - dt * m.s * 0.08 + 1) % 1;
        const x = m.x * vw + Math.sin(this.time * 1.4 + m.p) * 16;
        const y = m.y * vh;
        ctx.globalAlpha = 0.22 + 0.2 * Math.sin(this.time * 3 + m.p);
        ctx.fillStyle = mCol;
        ctx.beginPath(); ctx.arc(x, y, m.r, 0, Math.PI * 2); ctx.fill();
      });
      ctx.globalAlpha = 1;

      const vig = safeRadialGrad(ctx, vw / 2, vh / 2, Math.min(vw, vh) * 0.36, vw / 2, vh / 2, Math.max(vw, vh) * 0.72, [
        [0, 'rgba(0,0,0,0)'],
        [1, 'rgba(6, 10, 22, 0.34)']
      ]);
      ctx.fillStyle = vig; ctx.fillRect(0, 0, vw, vh);

      // Subtle continuous poison edge tint if infected!
      if (infections) {
        const activeId = Object.keys(infections).find((id) => infections[id] > 0);
        if (activeId && BD.DISEASES[activeId]) {
          const dCol = BD.DISEASES[activeId].color;
          const pulse = 0.22 + Math.sin(this.time * 6) * 0.08;
          ctx.strokeStyle = dCol;
          ctx.globalAlpha = pulse;
          ctx.lineWidth = 14;
          ctx.strokeRect(0, 0, vw, vh);
          ctx.globalAlpha = 1;
        }
      }
      if (poisonFlash && poisonFlash.alpha > 0) {
        ctx.strokeStyle = poisonFlash.color;
        ctx.globalAlpha = poisonFlash.alpha;
        ctx.lineWidth = 18;
        ctx.strokeRect(0, 0, vw, vh);
        ctx.globalAlpha = 1;
      }
      if (hurtFlash > 0) {
        const hv = safeRadialGrad(ctx, vw / 2, vh / 2, Math.min(vw, vh) * 0.25, vw / 2, vh / 2, Math.max(vw, vh) * 0.65, [
          [0, 'rgba(239, 68, 68, 0)'],
          [1, `rgba(239, 68, 68, ${hurtFlash * 0.62})`]
        ]);
        ctx.fillStyle = hv; ctx.fillRect(0, 0, vw, vh);
      }
      if (tinFlash > 0) {
        ctx.fillStyle = `rgba(255, 255, 255, ${tinFlash * 0.5})`;
        ctx.fillRect(0, 0, vw, vh);
      }
    }
  }

  window.BioRenderer = BioRenderer;
})();
