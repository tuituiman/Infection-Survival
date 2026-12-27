/**
 * game.js - Archero Room-by-Room 3-Disease Engine for BIO-HUNTER: นักล่าเชื้อจิ๋ว
 * - Screen-width locked rooms (9x15 tiles, 396x660), vertical scroll ONLY
 * - 2.5D Obstacles: solid (blocks move + bullets, bouncy_wall reflects) & low (blocks ground only)
 * - Gate progression: clear room -> vacuum XP/gold -> open Northern Gate -> walk in -> slide to next room
 * - Nurse/Angel room before Boss: cleanse all poison +45% HP OR free skill level-up
 * - Persistent poison DoT even after clearing a room (User Choice A2)
 */
(function () {
  const BD = window.BioData;

  class BioGame {
    constructor(app) {
      this.app = app;
      this.canvas = document.getElementById('game-canvas');
      this.ctx = this.canvas ? this.canvas.getContext('2d') : null;
      this.renderer = window.BioRenderer ? new window.BioRenderer() : null;
      this.rafId = null;
      this.running = false;
      this.paused = false;
      this.bound = [];

      this.keys = {};
      this.joyActive = false;
      this.joyId = null;
      this.joyOrigin = { x: 0, y: 0 };
      this.joyVec = { x: 0, y: 0 };
      this.joyEl = null;
      this.joyKnob = null;
      this.viewW = 390;
      this.viewH = 720;
      this.dpr = 1;
    }

    start(stageConfig, isEndless = false) {
      this.save = window.BioSave.load();
      this.stage = stageConfig;
      this.isEndless = isEndless;

      const t = this.save.talents;
      const maxHp = 130 + (t.maxHp || 0) * 18;
      this.player = {
        x: BD.ROOM_W / 2,
        y: BD.ROOM_H - 54,
        hp: maxHp,
        maxHp,
        baseMaxHp: maxHp,
        speed: 196 * (1 + (t.speed || 0) * 0.05),
        dirX: 0, dirY: -1,
        aimX: 0, aimY: -1,
        attackAnim: 0,
        mainCd: 0.18,
        focused: true,
        moving: false,
        dashTimer: 0,
        dashCd: 0,
        invuln: 0
      };
      this.camX = BD.ROOM_W / 2;
      this.camY = this.player.y;
      this.petPos = { x: this.player.x + 36, y: this.player.y + 10 };
      this.petCd = 1.5;

      // Run Progression
      this.elapsed = 0;
      this.kills = 0;
      this.goldEarned = 0;
      this.gemsEarned = 0;
      this.level = 1;
      this.xp = 0;
      this.xpNeed = 42;
      this.rerolls = 1 + (t.reroll || 0);
      this.tinnitusFlash = 0;
      this.hurtFlash = 0;
      this.poisonFlash = null;
      this.shakeTime = 0;
      this.shakeAmp = 0;
      this.wrongWarnCd = 0;
      this.poisonTickAcc = 0;
      this.evoZapCd = 0.8;

      // Active Disease Infections (DoT persists across rooms until cured!)
      this.infections = { dengue: 0, diarrhea: 0, influenza: 0 };

      // 3-Layer Combat Loadout
      const starterSubByWorld = { 1: 'dengue_zapper', 2: 'soap_cannon', 3: 'hepa_turret', 4: 'dengue_zapper' };
      const starterShieldByWorld = { 1: 'net_shield', 2: 'cover_shield', 3: 'mask_shield', 4: 'net_shield' };
      const starterSub = isEndless ? 'dengue_zapper' : (starterSubByWorld[stageConfig.worldId] || 'dengue_zapper');
      const starterShield = isEndless ? 'net_shield' : (starterShieldByWorld[stageConfig.worldId] || 'net_shield');

      this.mainUpgrades = {};
      this.subWeapons = { [starterSub]: 1 };
      this.subCds = { [starterSub]: 0.4 };
      this.shields = { [starterShield]: 1 };
      this.evos = new Set();

      // Room State Machine
      this.roomNum = 1;
      this.totalRooms = isEndless ? 999 : (stageConfig.rooms || 5);
      this.roomState = 'fighting'; // 'fighting' | 'cleared' | 'angel' | 'transition'
      this.gateOpen = false;
      this.obstacles = [];
      this.angelPads = [];
      this.angelUsed = false;
      this.transitionTimer = 0;
      this.runEnded = false;

      // Entities
      this.enemies = [];
      this.enemyBullets = [];
      this.boss = null;
      this.pickups = [];
      this.hazards = [];
      this.projectiles = [];
      this.particles = [];
      this.popups = [];
      this.telegraphs = [];
      this.ghosts = [];

      this.joyEl = document.getElementById('joy-el');
      this.joyKnob = document.getElementById('joy-knob');
      this.resize();
      this.bindEvents();
      this.loadRoom(1);
      this.running = true;
      this.paused = false;
      this.updateHUD();

      const world = BD.WORLDS[(stageConfig.worldId || 1) - 1];
      if (world) this.app.toast(world.trapHint, 'normal');

      this.lastTime = performance.now();
      const loop = (now) => {
        if (!this.running) return;
        const dt = Math.min(0.05, (now - this.lastTime) / 1000);
        this.lastTime = now;
        if (!this.paused) this.update(dt);
        if (this.ctx && this.renderer) {
          this.renderer.render(this.ctx, this, this.viewW, this.viewH, this.dpr, dt);
        }
        this.rafId = requestAnimationFrame(loop);
      };
      this.rafId = requestAnimationFrame(loop);
    }

    stop() {
      this.running = false;
      if (this.rafId) cancelAnimationFrame(this.rafId);
      this.rafId = null;
      this.bound.forEach(([t, e, f, o]) => t.removeEventListener(e, f, o));
      this.bound = [];
      window.BioAudio.clearTinnitus();
      if (this.joyEl) this.joyEl.classList.add('hidden');
    }

    on(t, e, f, o) {
      if (!t) return;
      t.addEventListener(e, f, o);
      this.bound.push([t, e, f, o]);
    }

    bindEvents() {
      this.on(window, 'resize', () => this.resize());
      this.on(document.getElementById('game-btn-pause'), 'click', () => this.togglePause());
      this.on(document.getElementById('game-btn-dash'), 'click', () => this.triggerDash());
      this.on(document.getElementById('btn-resume'), 'click', () => this.togglePause(false));
      this.on(document.getElementById('btn-quit'), 'click', () => this.app.returnHome());
      this.on(document.getElementById('btn-reroll'), 'click', () => this.rerollLevelUp());

      this.on(window, 'keydown', (e) => {
        if (!this.running) return;
        this.keys[e.code] = true;
        if (e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
          if (!this.paused) { e.preventDefault(); this.triggerDash(); }
        }
        if (e.code === 'Escape') this.togglePause();
        if (this.paused && document.getElementById('modal-levelup') && !document.getElementById('modal-levelup').classList.contains('hidden')) {
          if (e.key === '1' || e.key === '2' || e.key === '3') {
            const btns = document.querySelectorAll('#levelup-cards .lvl-card');
            btns[Number(e.key) - 1]?.click();
          }
        }
      });
      this.on(window, 'keyup', (e) => { this.keys[e.code] = false; });

      this.on(this.canvas, 'pointerdown', (e) => {
        if (this.paused) return;
        window.BioAudio.ensure();
        this.joyActive = true;
        this.joyId = e.pointerId;
        this.joyOrigin = { x: e.clientX, y: e.clientY };
        this.joyVec = { x: 0, y: 0 };
        if (this.joyEl) {
          this.joyEl.classList.remove('hidden');
          this.joyEl.style.left = `${e.clientX}px`;
          this.joyEl.style.top = `${e.clientY}px`;
        }
        if (this.joyKnob) this.joyKnob.style.transform = 'translate(0,0)';
      });
      this.on(window, 'pointermove', (e) => {
        if (!this.joyActive || e.pointerId !== this.joyId) return;
        const dx = e.clientX - this.joyOrigin.x;
        const dy = e.clientY - this.joyOrigin.y;
        const dist = Math.hypot(dx, dy);
        const max = 46;
        const c = Math.min(dist, max);
        const nx = dist > 0 ? dx / dist : 0;
        const ny = dist > 0 ? dy / dist : 0;
        this.joyVec = { x: nx * (c / max), y: ny * (c / max) };
        if (this.joyKnob) this.joyKnob.style.transform = `translate(${nx * c}px, ${ny * c}px)`;
      });
      const endJoy = (e) => {
        if (e.pointerId === this.joyId) {
          this.joyActive = false;
          this.joyId = null;
          this.joyVec = { x: 0, y: 0 };
          if (this.joyEl) this.joyEl.classList.add('hidden');
        }
      };
      this.on(window, 'pointerup', endJoy);
      this.on(window, 'pointercancel', endJoy);
    }

    resize() {
      if (!this.canvas || !this.canvas.parentElement) return;
      const r = this.canvas.parentElement.getBoundingClientRect();
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.viewW = Math.max(1, r.width);
      this.viewH = Math.max(1, r.height);
      this.canvas.width = Math.floor(this.viewW * this.dpr);
      this.canvas.height = Math.floor(this.viewH * this.dpr);
    }

    togglePause(forceState) {
      if (this.runEnded) return;
      const lvlOpen = !document.getElementById('modal-levelup')?.classList.contains('hidden');
      if (lvlOpen) return;
      this.paused = typeof forceState === 'boolean' ? forceState : !this.paused;
      document.getElementById('modal-pause')?.classList.toggle('hidden', !this.paused);
    }

    /* ======================================================================
       ARCHERO ROOM LOADER (Combat / Angel Nurse / Boss)
       ====================================================================== */
    loadRoom(num) {
      this.roomNum = num;
      this.enemies = [];
      this.enemyBullets = [];
      this.boss = null;
      this.projectiles = [];
      this.telegraphs = [];
      this.hazards = [];
      this.pickups = [];
      this.particles = [];
      this.ghosts = [];
      this.angelPads = [];

      // Place hero at bottom entrance (keep active poison infections intact!)
      this.player.x = BD.ROOM_W / 2;
      this.player.y = BD.ROOM_H - 54;
      this.player.invuln = 0.45;
      this.player.dirX = 0;
      this.player.dirY = -1;
      this.petPos = { x: this.player.x + 36, y: this.player.y + 10 };
      this.camX = BD.ROOM_W / 2;
      this.camY = this.player.y;

      const T = BD.TILE_SIZE;
      const isAngel = (!this.isEndless && num === this.stage.angelRoom) || (this.isEndless && num > 1 && num % 4 === 0);
      const isBoss = (!this.isEndless && this.stage.hasBoss && num === this.totalRooms) || (this.isEndless && num % 5 === 0);

      if (isAngel) {
        this.obstacles = [];
        this.roomState = 'angel';
        this.gateOpen = true;
        this.angelUsed = false;
        this.angelPads = [
          { kind: 'heal', x: BD.ROOM_W * 0.30, y: BD.ROOM_H * 0.48, r: 28, label: 'ล้างพิษ +45%' },
          { kind: 'skill', x: BD.ROOM_W * 0.70, y: BD.ROOM_H * 0.48, r: 28, label: 'สกิลฟรี +1' }
        ];
        this.app.toast('ห้องพยาบาล! เดินเลือก ล้างพิษ+ฮีล หรือ รับสกิลฟรี', 'success');
        this.updateHUD();
        return;
      }

      if (isBoss) {
        const lay = BD.ROOM_LAYOUTS[6];
        this.obstacles = lay.obstacles.map((o) => ({ x: o.c * T, y: o.r * T, w: o.w * T, h: o.h * T, kind: o.kind }));
        this.roomState = 'fighting';
        this.gateOpen = false;
        const bossId = this.isEndless
          ? Object.keys(BD.BOSSES)[Math.floor(Math.random() * Object.keys(BD.BOSSES).length)]
          : this.stage.bossId;
        this.spawnBoss(bossId);
        // 2 minions from world pool
        for (let i = 0; i < 2; i++) {
          const sp = lay.spawns[i % lay.spawns.length];
          this.spawnEnemyAt(sp[0] * T + T / 2, sp[1] * T + T / 2);
        }
        this.spawnRoomHazards(1);
        this.updateHUD();
        return;
      }

      // Standard Combat Room
      const layIdx = ((this.stage.index || 1) * 3 + num - 1) % 6;
      const lay = BD.ROOM_LAYOUTS[layIdx];
      this.obstacles = lay.obstacles.map((o) => ({ x: o.c * T, y: o.r * T, w: o.w * T, h: o.h * T, kind: o.kind }));
      this.roomState = 'fighting';
      this.gateOpen = false;

      const count = Math.min(9, (this.stage.enemyCountBase || 4) + Math.floor(num * 0.8));
      for (let i = 0; i < count; i++) {
        const sp = lay.spawns[i % lay.spawns.length];
        const jx = (i >= lay.spawns.length) ? ((i % 2 ? 12 : -12)) : 0;
        this.spawnEnemyAt(sp[0] * T + T / 2 + jx, sp[1] * T + T / 2);
      }
      this.spawnRoomHazards(num === 1 ? 1 : 2);
      this.updateHUD();
    }

    spawnRoomHazards(count = 1) {
      const wId = this.stage.worldId;
      const types = wId === 1 ? ['aspirin_trap'] : wId === 2 ? ['raw_water'] : wId === 3 ? ['abx_trap'] : ['aspirin_trap', 'raw_water', 'abx_trap'];
      let placed = 0;
      for (let attempt = 0; attempt < 24 && placed < count; attempt++) {
        const x = 52 + Math.random() * (BD.ROOM_W - 104);
        const y = 110 + Math.random() * (BD.ROOM_H - 280);
        const inObs = this.obstacles.some((o) => x > o.x - 24 && x < o.x + o.w + 24 && y > o.y - 24 && y < o.y + o.h + 24);
        const nearHero = Math.hypot(x - this.player.x, y - this.player.y) < 95;
        if (!inObs && !nearHero) {
          this.hazards.push({ kind: types[placed % types.length], x, y });
          placed++;
        }
      }
    }

    /* ======================================================================
       OBSTACLE COLLISION (Circle-vs-AABB) & LINE OF SIGHT
       ====================================================================== */
    resolveObstacles(ent, radius, isFlying = false, allowGate = false) {
      let hitX = false;
      let hitY = false;

      if (ent.x < radius) { ent.x = radius; hitX = true; }
      if (ent.x > BD.ROOM_W - radius) { ent.x = BD.ROOM_W - radius; hitX = true; }
      if (ent.y > BD.ROOM_H - radius) { ent.y = BD.ROOM_H - radius; hitY = true; }

      const inGate = allowGate && this.gateOpen && Math.abs(ent.x - BD.ROOM_W / 2) < 38;
      if (!inGate && ent.y < radius) { ent.y = radius; hitY = true; }

      for (const ob of this.obstacles) {
        if (isFlying && ob.kind === 'low') continue;
        const cx = Math.max(ob.x, Math.min(ent.x, ob.x + ob.w));
        const cy = Math.max(ob.y, Math.min(ent.y, ob.y + ob.h));
        const dx = ent.x - cx;
        const dy = ent.y - cy;
        const d2 = dx * dx + dy * dy;

        if (d2 < radius * radius) {
          if (d2 > 0.0001) {
            const d = Math.sqrt(d2);
            const push = radius - d;
            ent.x += (dx / d) * push;
            ent.y += (dy / d) * push;
            if (Math.abs(dx) > Math.abs(dy)) hitX = true;
            else hitY = true;
          } else {
            // Center inside AABB — push out along shallowest edge
            const dl = Math.abs(ent.x - ob.x);
            const dr = Math.abs(ob.x + ob.w - ent.x);
            const dt = Math.abs(ent.y - ob.y);
            const db = Math.abs(ob.y + ob.h - ent.y);
            const m = Math.min(dl, dr, dt, db);
            if (m === dl) { ent.x = ob.x - radius; hitX = true; }
            else if (m === dr) { ent.x = ob.x + ob.w + radius; hitX = true; }
            else if (m === dt) { ent.y = ob.y - radius; hitY = true; }
            else { ent.y = ob.y + ob.h + radius; hitY = true; }
          }
        }
      }
      return { hitX, hitY };
    }

    hasLineOfSight(x1, y1, x2, y2) {
      for (let i = 1; i <= 7; i++) {
        const f = i / 8;
        const px = x1 + (x2 - x1) * f;
        const py = y1 + (y2 - y1) * f;
        for (const ob of this.obstacles) {
          if (ob.kind !== 'solid') continue;
          if (px >= ob.x && px <= ob.x + ob.w && py >= ob.y && py <= ob.y + ob.h) return false;
        }
      }
      return true;
    }

    pointInSolid(x, y, r = 0) {
      for (const ob of this.obstacles) {
        if (ob.kind !== 'solid') continue;
        if (x + r > ob.x && x - r < ob.x + ob.w && y + r > ob.y && y - r < ob.y + ob.h) return ob;
      }
      return null;
    }

    triggerDash() {
      if (this.player.dashCd > 0 || this.paused) return;
      this.player.dashCd = 2.4;
      this.player.dashTimer = 0.18;
      this.player.invuln = Math.max(this.player.invuln, 0.28);
      window.BioAudio.dash();
      window.triggerHaptic(18);
    }

    getStatMults() {
      const t = this.save.talents;
      return {
        dmg: 1 + (t.attack || 0) * 0.10,
        crit: 0.10 + (t.crit || 0) * 0.05 + (this.mainUpgrades.rapid_crit || 0) * 0.05,
        armor: Math.min(0.6, (t.armor || 0) * 0.04),
        magnet: 90 + (t.magnet || 0) * 18 + (this.save.equippedPet === 'dog_vhv' ? 95 : 0),
        gold: 1 + (t.goldGain || 0) * 0.12
      };
    }

    shake(dur, amp) {
      this.shakeTime = Math.max(this.shakeTime, dur);
      this.shakeAmp = Math.max(this.shakeAmp, amp);
    }

    popup(x, y, text, color = '#fff', big = false) {
      this.popups.push({ x, y, text, color, big, life: 0.78, maxLife: 0.78 });
    }

    burst(x, y, color, count = 6) {
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const s = 45 + Math.random() * 115;
        this.particles.push({
          x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s,
          size: 2.5 + Math.random() * 3, color,
          shape: Math.random() < 0.4 ? 'star' : 'dot',
          life: 0.36, maxLife: 0.36
        });
      }
    }

    hurtHero(rawDmg, reasonText = '') {
      if (this.player.invuln > 0) return;
      const mults = this.getStatMults();
      const dmg = Math.max(1, Math.round(rawDmg * (1 - mults.armor)));
      this.player.hp = Math.max(0, this.player.hp - dmg);
      this.player.invuln = 0.55;
      this.hurtFlash = 0.65;
      this.shake(0.18, 6);
      this.popup(this.player.x, this.player.y - 24, `-${dmg}`, '#f87171', true);
      if (reasonText) this.app.toast(reasonText, 'danger');
      window.BioAudio.buzz();
      window.triggerHaptic([60, 30, 60]);
      if (this.player.hp <= 0) this.endRun(false);
    }

    /* ======================================================================
       INFECTION POISON DoT & SPECIFIC CURE SPAWNING
       ====================================================================== */
    inflictDisease(diseaseId, chance = 1.0) {
      let target = diseaseId;
      if (target === 'mixed') {
        const list = ['dengue', 'diarrhea', 'influenza'];
        target = list[Math.floor(Math.random() * list.length)];
      }
      const def = BD.DISEASES[target];
      if (!def) return false;
      if (Math.random() > chance) return false;

      const wasActive = this.infections[target] > 0;
      const durMult = this.save.equippedPet === 'para_bird' ? 0.5 : 1.0;
      this.infections[target] = def.poisonDur * durMult;
      this.poisonFlash = { color: def.color, alpha: 0.48 };

      if (!wasActive) {
        this.popup(this.player.x, this.player.y - 38, def.poisonLabel, def.color, true);
        this.app.toast(`${def.poisonLabel} รีบเก็บ ${def.cureName}!`, 'danger');
        this.spawnCurePair(def.cureId);
      }
      return true;
    }

    spawnCurePair(matchingCureId) {
      const cureCount = this.pickups.filter((p) => BD.CURE_ITEMS[p.kind]).length;
      if (cureCount >= 4) return;
      const allCures = Object.keys(BD.CURE_ITEMS);
      const decoys = allCures.filter((id) => id !== matchingCureId);
      const decoyId = decoys[Math.floor(Math.random() * decoys.length)];

      [matchingCureId, decoyId].forEach((cid, idx) => {
        for (let attempt = 0; attempt < 10; attempt++) {
          const ang = Math.random() * Math.PI * 2 + idx * Math.PI;
          const dist = 75 + Math.random() * 65;
          const cx = Math.max(36, Math.min(BD.ROOM_W - 36, this.player.x + Math.cos(ang) * dist));
          const cy = Math.max(50, Math.min(BD.ROOM_H - 42, this.player.y + Math.sin(ang) * dist));
          if (!this.pointInSolid(cx, cy, 18)) {
            this.pickups.push({ kind: cid, x: cx, y: cy });
            break;
          }
        }
      });
    }

    updateInfections(dt) {
      let anyActive = false;
      Object.keys(this.infections).forEach((id) => {
        if (this.infections[id] > 0) {
          this.infections[id] = Math.max(0, this.infections[id] - dt);
          anyActive = true;
        }
      });

      if (this.poisonFlash && this.poisonFlash.alpha > 0) {
        this.poisonFlash.alpha = Math.max(0, this.poisonFlash.alpha - dt * 1.4);
      }

      if (!anyActive) {
        this.poisonTickAcc = 0;
        return;
      }

      this.poisonTickAcc += dt;
      if (this.poisonTickAcc >= 0.8) {
        this.poisonTickAcc -= 0.8;
        Object.entries(this.infections).forEach(([id, timer]) => {
          if (timer <= 0) return;
          const def = BD.DISEASES[id];
          const tickDmg = Math.max(1, Math.round(def.poisonDps * 0.8));
          this.player.hp = Math.max(0, this.player.hp - tickDmg);
          this.poisonFlash = { color: def.color, alpha: 0.42 };
          this.popup(this.player.x + (Math.random() - 0.5) * 18, this.player.y - 26, `-${tickDmg} พิษ`, def.color, false);
        });
        if (this.player.hp <= 0) this.endRun(false);
      }
    }

    /* ======================================================================
       ORBITING PREVENTION SHIELDS GEOMETRY
       ====================================================================== */
    getShieldOrbs() {
      const orbs = [];
      Object.entries(this.shields).forEach(([id, lv]) => {
        const def = BD.ORBIT_SHIELDS[id];
        if (!def) return;
        const isEvo = this.evos.has(def.evoId);
        const count = isEvo ? 4 : Math.min(3, 1 + Math.floor((lv - 1) / 2));
        const speed = isEvo ? 3.2 : 2.3;
        const radius = def.orbitR * 0.82;
        const orbSize = isEvo ? 16 : 13.5;
        for (let i = 0; i < count; i++) {
          const ang = this.elapsed * speed + (i * Math.PI * 2) / count + (def.disease === 'diarrhea' ? 0.9 : def.disease === 'influenza' ? 1.8 : 0);
          orbs.push({
            shieldId: id,
            disease: def.disease,
            color: isEvo ? '#fde047' : def.color,
            baseColor: def.color,
            name: def.name,
            x: this.player.x + Math.cos(ang) * radius,
            y: this.player.y + Math.sin(ang) * radius,
            orbitR: radius,
            r: orbSize,
            lv,
            evo: isEvo
          });
        }
      });
      return orbs;
    }

    updateShields(dt, mults) {
      const orbs = this.getShieldOrbs();
      if (!orbs.length) return;

      for (const orb of orbs) {
        for (const e of this.enemies) {
          if (e.shieldCd > 0) continue;
          const d = Math.hypot(e.x - orb.x, e.y - orb.y);
          if (d < orb.r + e.radius) {
            if (e.disease === orb.disease || e.disease === 'mixed') {
              const dx = e.x - this.player.x;
              const dy = e.y - this.player.y;
              const dl = Math.max(1, Math.hypot(dx, dy));
              const knock = orb.evo ? 52 : 34;
              e.x += (dx / dl) * knock;
              e.y += (dy / dl) * knock;
              this.resolveObstacles(e, e.radius, !!e.flying, false);
              const cDmg = (18 + orb.lv * 8) * (orb.evo ? 1.5 : 1) * mults.dmg;
              this.damageEnemy(e, cDmg, mults, orb.color);
              e.shieldCd = 0.45;
              this.burst(orb.x, orb.y, orb.color, 5);
              this.popup(e.x, e.y - 20, 'BLOCKED!', orb.color, false);
              window.BioAudio.click();
            } else if (this.wrongWarnCd <= 0) {
              this.wrongWarnCd = 3.8;
              const disName = BD.DISEASES[e.disease]?.name || 'เชื้อนี้';
              this.app.toast(`${orb.name} กัน${disName}ไม่ได้!`, 'normal');
            }
          }
        }

        if (orb.shieldId === 'cover_shield') {
          this.hazards = this.hazards.filter((h) => {
            if (h.kind === 'raw_water' && Math.hypot(h.x - orb.x, h.y - orb.y) < orb.r + 22) {
              this.pickups.push({ kind: 'ors_cure', x: h.x, y: h.y });
              this.burst(h.x, h.y, '#d97706', 8);
              this.popup(h.x, h.y - 16, 'ล้างเป็น ORS!', '#fde047', true);
              return false;
            }
            return true;
          });
        }

        if (orb.shieldId === 'mask_shield') {
          this.enemyBullets = this.enemyBullets.filter((b) => {
            if (Math.hypot(b.x - orb.x, b.y - orb.y) < orb.r + b.r) {
              this.burst(b.x, b.y, '#a855f7', 5);
              this.popup(b.x, b.y - 12, 'BLOCKED!', '#e9d5ff', false);
              return false;
            }
            return true;
          });
        }
      }

      if (this.evos.has('evo_dengue')) {
        this.evoZapCd -= dt;
        if (this.evoZapCd <= 0) {
          this.evoZapCd = 0.9;
          const tgt = this.enemies.find((e) => (e.disease === 'dengue' || e.disease === 'mixed') && Math.hypot(e.x - this.player.x, e.y - this.player.y) < 220);
          if (tgt) {
            this.damageEnemy(tgt, 52 * mults.dmg, mults, '#fde047');
            this.projectiles.push({ kind: 'lightning', x: this.player.x, y: this.player.y, tx: tgt.x, ty: tgt.y, color: '#fde047', life: 0.14, evo: true });
          }
        }
      }
      if (this.evos.has('evo_influenza')) {
        this.enemies.forEach((e) => {
          if (e.disease !== 'influenza' && e.disease !== 'mixed') return;
          const d = Math.hypot(e.x - this.player.x, e.y - this.player.y);
          if (d < 105) {
            e.x += ((e.x - this.player.x) / Math.max(1, d)) * 55 * dt;
            e.y += ((e.y - this.player.y) / Math.max(1, d)) * 55 * dt;
            this.resolveObstacles(e, e.radius, !!e.flying, false);
          }
        });
      }
    }

    /* ======================================================================
       MAIN UPDATE LOOP
       ====================================================================== */
    update(dt) {
      this.elapsed += dt;
      if (this.roomState === 'transition') {
        this.transitionTimer -= dt;
        if (this.transitionTimer <= 0) {
          this.loadRoom(this.roomNum + 1);
        }
        return;
      }

      if (this.shakeTime > 0) this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.hurtFlash > 0) this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.5);
      if (this.tinnitusFlash > 0) this.tinnitusFlash = Math.max(0, this.tinnitusFlash - dt * 1.6);
      if (this.wrongWarnCd > 0) this.wrongWarnCd = Math.max(0, this.wrongWarnCd - dt);
      if (this.player.invuln > 0) this.player.invuln -= dt;
      if (this.player.dashCd > 0) this.player.dashCd = Math.max(0, this.player.dashCd - dt);
      if (this.player.attackAnim > 0) this.player.attackAnim = Math.max(0, this.player.attackAnim - dt);

      const mults = this.getStatMults();

      // Movement & Archero FOCUS stance
      let mx = this.joyVec.x;
      let my = this.joyVec.y;
      if (this.keys.KeyW || this.keys.ArrowUp) my -= 1;
      if (this.keys.KeyS || this.keys.ArrowDown) my += 1;
      if (this.keys.KeyA || this.keys.ArrowLeft) mx -= 1;
      if (this.keys.KeyD || this.keys.ArrowRight) mx += 1;
      const len = Math.hypot(mx, my);
      if (len > 1) { mx /= len; my /= len; }
      this.player.moving = len > 0.08;
      this.player.focused = !this.player.moving;

      if (len > 0.08) {
        this.player.dirX = mx;
        this.player.dirY = my;
        if (this.player.attackAnim <= 0) {
          this.player.aimX += (mx - this.player.aimX) * Math.min(1, dt * 12);
          this.player.aimY += (my - this.player.aimY) * Math.min(1, dt * 12);
          const al = Math.hypot(this.player.aimX, this.player.aimY);
          if (al > 0.001) { this.player.aimX /= al; this.player.aimY /= al; }
        }
      }

      if (this.player.dashTimer > 0) {
        this.player.dashTimer -= dt;
        this.player.x += this.player.dirX * 560 * dt;
        this.player.y += this.player.dirY * 560 * dt;
        this.ghosts.push({ x: this.player.x, y: this.player.y, life: 0.22 });
      } else {
        let spd = this.player.speed;
        if (this.infections.diarrhea > 0) spd *= 0.70;
        this.player.x += mx * spd * dt;
        this.player.y += my * spd * dt;
      }

      this.resolveObstacles(this.player, 15, false, true);

      // Vertical-ONLY camera locked to room width!
      this.camX = BD.ROOM_W / 2;
      const totalW = BD.ROOM_W + BD.WALL_SIDE * 2;
      const scale = this.viewW / totalW;
      const visH = this.viewH / Math.max(0.1, scale);
      const minCamY = visH / 2 - BD.WALL_TOP;
      const maxCamY = BD.ROOM_H + BD.WALL_BOT - visH / 2;
      if (minCamY >= maxCamY) {
        this.camY = (BD.ROOM_H - BD.WALL_TOP + BD.WALL_BOT) / 2;
      } else {
        const targetY = Math.max(minCamY, Math.min(maxCamY, this.player.y));
        this.camY += (targetY - this.camY) * 0.16;
      }

      // Persistent Poison DoT runs in fighting, cleared, AND angel rooms! (User Choice A2)
      this.updateInfections(dt);
      if (this.runEnded) return;

      // Companion Pet follows Hero
      const tx = this.player.x - this.player.dirX * 34 + Math.cos(this.elapsed * 2) * 12;
      const ty = this.player.y - this.player.dirY * 34 + Math.sin(this.elapsed * 2) * 12;
      this.petPos.x += (tx - this.petPos.x) * 0.14;
      this.petPos.y += (ty - this.petPos.y) * 0.14;
      if (this.roomState === 'fighting') this.updatePet(dt, mults);

      // Nurse / Angel Room Walk-Over Pads
      if (this.roomState === 'angel' && !this.angelUsed) {
        for (const pad of this.angelPads) {
          if (Math.hypot(this.player.x - pad.x, this.player.y - pad.y) < pad.r + 14) {
            this.angelUsed = true;
            if (pad.kind === 'heal') {
              this.infections = { dengue: 0, diarrhea: 0, influenza: 0 };
              const heal = Math.round(this.player.maxHp * 0.45);
              this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
              this.burst(this.player.x, this.player.y, '#4ade80', 16);
              this.popup(this.player.x, this.player.y - 26, `ล้างพิษ +${heal} HP!`, '#4ade80', true);
              this.app.toast('พยาบาลล้างพิษทุกโรค & ฟื้นเลือด +45%!', 'success');
              window.BioAudio.chest();
            } else {
              window.BioAudio.levelUp();
              this.openLevelUp();
            }
            break;
          }
        }
      }

      // 3-Layer Combat (only while fighting)
      if (this.roomState === 'fighting') {
        this.updateMainWeapon(dt, mults);
        this.updateSubWeapons(dt, mults);
        this.updateShields(dt, mults);
      }
      this.updateProjectiles(dt, mults);

      // Update Enemies with Obstacle Collision & Wall-Slide Steering
      const survivors = [];
      for (const e of this.enemies) {
        if (e.hp <= 0) {
          this.onEnemyKilled(e);
          continue;
        }
        if (e.hitFlash > 0) e.hitFlash -= dt;
        if (e.shieldCd > 0) e.shieldCd -= dt;
        const dx = this.player.x - e.x;
        const dy = this.player.y - e.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        const slow = e.slow > 0 ? 0.65 : 1;
        if (e.slow > 0) e.slow -= dt;
        e.x += (dx / d) * e.speed * slow * dt;
        e.y += (dy / d) * e.speed * slow * dt;

        const hit = this.resolveObstacles(e, e.radius, !!e.flying, false);
        // Smooth wall-sliding around pillars
        if (hit.hitX && Math.abs(dy) < 28) e.y += (e.y < BD.ROOM_H / 2 ? 1 : -1) * e.speed * 0.5 * dt;
        if (hit.hitY && Math.abs(dx) < 28) e.x += (e.x < BD.ROOM_W / 2 ? 1 : -1) * e.speed * 0.5 * dt;

        if (e.shooter && this.roomState === 'fighting') {
          e.shootCd = (e.shootCd || 2.8) - dt;
          if (e.shootCd <= 0 && d < 320 && this.hasLineOfSight(e.x, e.y, this.player.x, this.player.y)) {
            e.shootCd = 3.1;
            this.enemyBullets.push({
              x: e.x, y: e.y,
              vx: (dx / d) * 165, vy: (dy / d) * 165,
              r: 7.5, dmg: e.dmg, disease: 'influenza', life: 3.0
            });
          }
        }

        if (d < e.radius + 15 && this.player.invuln <= 0) {
          this.hurtHero(e.dmg);
          this.inflictDisease(e.disease, 0.55);
        }
        survivors.push(e);
      }
      this.enemies = survivors;

      // Update Enemy Sneeze Bullets (blocked by solid obstacles!)
      this.enemyBullets = this.enemyBullets.filter((b) => {
        b.x += b.vx * dt;
        b.y += b.vy * dt;
        b.life -= dt;
        if (b.x < b.r || b.x > BD.ROOM_W - b.r || b.y < b.r || b.y > BD.ROOM_H - b.r || this.pointInSolid(b.x, b.y, b.r)) {
          this.burst(b.x, b.y, '#c084fc', 4);
          return false;
        }
        if (Math.hypot(b.x - this.player.x, b.y - this.player.y) < b.r + 15) {
          if (this.player.dashTimer <= 0 && this.player.invuln <= 0) {
            this.hurtHero(b.dmg);
            this.inflictDisease(b.disease, 0.75);
          }
          return false;
        }
        return b.life > 0;
      });

      // Update Boss
      if (this.boss) {
        if (this.boss.hitFlash > 0) this.boss.hitFlash -= dt;
        const dx = this.player.x - this.boss.x;
        const dy = this.player.y - this.boss.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        this.boss.x += (dx / d) * this.boss.speed * dt;
        this.boss.y += (dy / d) * this.boss.speed * dt;
        this.resolveObstacles(this.boss, this.boss.radius, false, false);
        if (d < this.boss.radius + 15 && this.player.invuln <= 0) {
          this.hurtHero(this.boss.dmg);
          this.inflictDisease(this.boss.disease, 1.0);
        }

        this.boss.slamTimer -= dt;
        if (this.boss.slamTimer <= 0) {
          this.boss.slamTimer = 4.2;
          this.telegraphs.push({ x: this.player.x, y: this.player.y, r: 72, timer: 1.25, maxTimer: 1.25, dmg: this.boss.dmg, disease: this.boss.disease });
        }
        if (this.boss.hp <= 0) this.onBossKilled();
      }

      // Boss Telegraphs
      this.telegraphs = this.telegraphs.filter((tg) => {
        tg.timer -= dt;
        if (tg.timer <= 0) {
          this.burst(tg.x, tg.y, '#ef4444', 16);
          this.shake(0.24, 7);
          if (Math.hypot(this.player.x - tg.x, this.player.y - tg.y) < tg.r && this.player.dashTimer <= 0) {
            this.hurtHero(tg.dmg, 'โดนท่าบอส! กด Dash หลบวงสีแดง');
            this.inflictDisease(tg.disease, 0.85);
          }
          return false;
        }
        return true;
      });

      // Hazards collision
      this.hazards = this.hazards.filter((h) => {
        const d = Math.hypot(h.x - this.player.x, h.y - this.player.y);
        if (d < 28) {
          if (h.kind === 'aspirin_trap') {
            this.hurtHero(Math.round(this.player.maxHp * 0.22), 'ห้ามกินแอสไพรินตอนเป็นไข้เลือดออก! เสี่ยงเลือดออกช็อก');
            return false;
          }
          if (h.kind === 'raw_water') {
            this.hurtHero(8, 'ดื่มน้ำดิบไม่ต้ม! ติดอุจจาระร่วง รีบเก็บผงเกลือแร่ ORS');
            this.inflictDisease('diarrhea', 1.0);
            return false;
          }
          if (h.kind === 'abx_trap') {
            let mutated = 0;
            this.enemies.forEach((e) => {
              if (e.viral && Math.hypot(e.x - h.x, e.y - h.y) < 260) {
                e.superbug = true;
                e.armor = 0.38;
                e.hp *= 1.8;
                e.maxHp *= 1.8;
                e.color = '#7e22ce';
                mutated++;
              }
            });
            window.BioAudio.buzz();
            this.app.toast(mutated > 0
              ? `ยาปฏิชีวนะฆ่าไวรัสไม่ได้! หวัดกลายพันธุ์ดื้อยา ${mutated} ตัว!`
              : 'อย่าใช้ยาปฏิชีวนะพร่ำเพรื่อกับไวรัส! เสี่ยงเชื้อดื้อยา', 'danger');
            return false;
          }
        }
        return true;
      });

      // Pickups & Loot Vacuum when room is cleared!
      const vac = this.roomState === 'cleared';
      this.pickups = this.pickups.filter((pk) => {
        const d = Math.hypot(pk.x - this.player.x, pk.y - this.player.y);
        if ((pk.kind === 'xp' || pk.kind === 'gold') && (vac || d < mults.magnet)) {
          const sp = vac ? 520 * dt : 380 * dt;
          pk.x += ((this.player.x - pk.x) / Math.max(1, d)) * sp;
          pk.y += ((this.player.y - pk.y) / Math.max(1, d)) * sp;
        }
        if (d < 24) {
          if (pk.kind === 'xp') {
            this.gainXp(pk.val);
            window.BioAudio.gem();
          } else if (pk.kind === 'gold') {
            this.goldEarned += Math.round(pk.val * mults.gold);
            window.BioAudio.gem();
          } else if (BD.CURE_ITEMS[pk.kind]) {
            this.collectCure(pk.kind);
          } else if (pk.kind === 'magnet') {
            this.pickups.forEach((other) => {
              if (other.kind === 'xp') { other.x = this.player.x; other.y = this.player.y; }
            });
            this.app.toast('แม่เหล็กดูด XP ทั้งห้อง!', 'success');
          }
          return false;
        }
        return true;
      });

      // Room Clear Check
      if (this.roomState === 'fighting' && this.enemies.length === 0 && !this.boss) {
        if (!this.isEndless && this.roomNum >= this.totalRooms) {
          this.endRun(true);
          return;
        }
        this.roomState = 'cleared';
        this.gateOpen = true;
        window.BioAudio.chest();
        this.app.toast(`เคลียร์ห้อง ${this.roomNum}! เดินขึ้นประตูด้านบนไปห้องถัดไป`, 'success');
      }

      // Northern Gate Transition Check
      if (this.gateOpen && Math.abs(this.player.x - BD.ROOM_W / 2) < 42 && this.player.y <= 18) {
        this.roomState = 'transition';
        this.transitionTimer = 0.36;
        window.BioAudio.dash();
      }

      // FX Decay
      this.particles.forEach((pt) => { pt.x += pt.vx * dt; pt.y += pt.vy * dt; pt.life -= dt; });
      this.particles = this.particles.filter((pt) => pt.life > 0);
      this.popups.forEach((pp) => { pp.y -= 32 * dt; pp.life -= dt; });
      this.popups = this.popups.filter((pp) => pp.life > 0);
      this.ghosts.forEach((g) => { g.life -= dt; });
      this.ghosts = this.ghosts.filter((g) => g.life > 0);

      this.updateHUD();
    }

    collectCure(cureId) {
      const cDef = BD.CURE_ITEMS[cureId];
      if (!cDef) return;
      if (this.infections[cDef.disease] > 0) {
        this.infections[cDef.disease] = 0;
        const heal = Math.round(this.player.maxHp * cDef.healPct);
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + heal);
        this.popup(this.player.x, this.player.y - 28, `หายแล้ว! +${heal} HP`, '#4ade80', true);
        this.app.toast(`ใช้ ${cDef.name} ตรงโรค! ล้างพิษเรียบร้อย`, 'success');
        this.burst(this.player.x, this.player.y, '#4ade80', 10);
        window.BioAudio.chest();
      } else {
        const otherActive = Object.keys(this.infections).find((id) => this.infections[id] > 0);
        if (otherActive) {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 4);
          window.BioAudio.buzz();
          this.popup(this.player.x, this.player.y - 28, 'ผิดโรค!', '#f87171', true);
          this.app.toast(`ใช้ผิดโรค! ${BD.DISEASES[otherActive].wrongCureHint}`, 'danger');
        } else {
          this.player.hp = Math.min(this.player.maxHp, this.player.hp + 12);
          this.popup(this.player.x, this.player.y - 24, '+12 HP', '#4ade80', false);
          window.BioAudio.bubble();
        }
      }
    }

    /* ======================================================================
       LAYER 1: UNIVERSAL MAIN WEAPON (LOS-aware + bouncy_wall!)
       ====================================================================== */
    updateMainWeapon(dt, mults) {
      this.player.mainCd -= dt;
      if (this.player.mainCd > 0) return;

      const list = [...this.enemies];
      if (this.boss) list.push(this.boss);
      const inRange = list
        .map((t) => ({
          t,
          d: Math.hypot(t.x - this.player.x, t.y - this.player.y),
          los: this.hasLineOfSight(this.player.x, this.player.y, t.x, t.y)
        }))
        .filter((x) => x.d <= 520);

      if (!inRange.length) {
        this.player.mainCd = 0.08;
        return;
      }

      const losTargets = inRange.filter((x) => x.los).sort((a, b) => a.d - b.d);
      const nearest = losTargets[0] || inRange.sort((a, b) => a.d - b.d)[0];

      const rapidLv = this.mainUpgrades.rapid_crit || 0;
      const fluMult = this.infections.influenza > 0 ? 1.25 : 1.0;
      const focusMult = this.player.focused ? (1 / 1.30) : 1.0;
      const cd = Math.max(0.18, 0.56 * Math.max(0.42, 1 - rapidLv * 0.11) * focusMult * fluMult);
      this.player.mainCd = cd;

      const dx = nearest.t.x - this.player.x;
      const dy = nearest.t.y - this.player.y;
      const baseAng = Math.atan2(dy, dx);
      this.player.aimX = Math.cos(baseAng);
      this.player.aimY = Math.sin(baseAng);
      this.player.attackAnim = 0.14;

      const multiCount = 1 + (this.mainUpgrades.multishot || 0);
      const diagLv = this.mainUpgrades.diagonal || 0;
      const pierce = this.mainUpgrades.piercing || 0;
      const bounce = this.mainUpgrades.ricochet || 0;
      const wallBounce = this.mainUpgrades.bouncy_wall || 0;
      const baseDmg = 22 * mults.dmg;
      const speed = 460;

      const spawnArrow = (ang, lateralOffset = 0) => {
        const px = this.player.x + Math.cos(ang + Math.PI / 2) * lateralOffset;
        const py = this.player.y + Math.sin(ang + Math.PI / 2) * lateralOffset;
        this.projectiles.push({
          kind: 'arrow',
          x: px, y: py,
          vx: Math.cos(ang) * speed,
          vy: Math.sin(ang) * speed,
          r: 6.5,
          color: this.player.focused ? '#fde047' : '#38bdf8',
          dmg: baseDmg,
          pierceLeft: pierce,
          bouncesLeft: bounce,
          wallBouncesLeft: wallBounce,
          hitSet: new Set(),
          life: 1.6
        });
      };

      for (let i = 0; i < multiCount; i++) {
        spawnArrow(baseAng, (i - (multiCount - 1) / 2) * 11);
      }
      const diagAngles = [0.24, 0.46, 0.66];
      for (let p = 0; p < diagLv; p++) {
        const off = diagAngles[p] || 0.24 * (p + 1);
        spawnArrow(baseAng - off);
        spawnArrow(baseAng + off);
      }
    }

    /* ======================================================================
       LAYER 2: DISEASE-SPECIFIC SUB-WEAPONS (3x SUPER EFFECTIVE)
       ====================================================================== */
    updateSubWeapons(dt, mults) {
      Object.entries(this.subWeapons).forEach(([id, lv]) => {
        const def = BD.SUB_WEAPONS[id];
        if (!def) return;
        const evo = this.evos.has(def.evoId);
        this.subCds[id] = (this.subCds[id] || 0) - dt;
        if (this.subCds[id] > 0) return;

        const list = [...this.enemies];
        if (this.boss) list.push(this.boss);
        const targets = list
          .filter((e) => (e.disease === def.disease || e.disease === 'mixed') && Math.hypot(e.x - this.player.x, e.y - this.player.y) <= def.range)
          .sort((a, b) => Math.hypot(a.x - this.player.x, a.y - this.player.y) - Math.hypot(b.x - this.player.x, b.y - this.player.y));

        if (!targets.length) {
          this.subCds[id] = 0.15;
          return;
        }

        const cd = def.baseCd * (evo ? 0.72 : Math.max(0.65, 1 - (lv - 1) * 0.08));
        const dmg = def.baseDmg * (1 + (lv - 1) * 0.25) * (evo ? 1.55 : 1) * mults.dmg;
        this.subCds[id] = cd;

        if (id === 'dengue_zapper') {
          const chainCount = evo ? 5 : (def.chains + Math.floor(lv / 2));
          let prev = this.player;
          targets.slice(0, chainCount).forEach((tgt) => {
            this.damageEnemy(tgt, dmg, mults, evo ? '#fde047' : '#ef4444', 'x3');
            this.projectiles.push({ kind: 'lightning', x: prev.x, y: prev.y, tx: tgt.x, ty: tgt.y, color: evo ? '#fde047' : '#ef4444', life: 0.16, evo });
            prev = tgt;
          });
          window.BioAudio.zap();
        } else if (id === 'soap_cannon') {
          const count = evo ? 3 : Math.min(3, 1 + Math.floor(lv / 2));
          targets.slice(0, count).forEach((tgt) => {
            const ang = Math.atan2(tgt.y - this.player.y, tgt.x - this.player.x);
            this.projectiles.push({
              kind: 'orb', icon: '🫧',
              targetDisease: 'diarrhea',
              x: this.player.x, y: this.player.y,
              vx: Math.cos(ang) * 340, vy: Math.sin(ang) * 340,
              r: evo ? 14 : 11,
              color: '#d97706',
              life: 1.2, dmg, hitSlow: true, superTag: 'x3'
            });
          });
          window.BioAudio.bubble();
        } else if (id === 'hepa_turret') {
          const tgt = targets[0];
          const r = evo ? 130 : 90;
          this.projectiles.push({ kind: 'ring', x: tgt.x, y: tgt.y, r, color: '#a855f7', life: 0.3, maxLife: 0.3 });
          targets.forEach((e) => {
            if (Math.hypot(e.x - tgt.x, e.y - tgt.y) <= r) {
              this.damageEnemy(e, dmg, mults, '#c084fc', 'x3');
              const dx = e.x - this.player.x;
              const dy = e.y - this.player.y;
              const dl = Math.max(1, Math.hypot(dx, dy));
              e.x += (dx / dl) * 28;
              e.y += (dy / dl) * 28;
              this.resolveObstacles(e, e.radius, !!e.flying, false);
            }
          });
          this.enemyBullets = this.enemyBullets.filter((b) => Math.hypot(b.x - tgt.x, b.y - tgt.y) > r);
          window.BioAudio.click();
        }
      });
    }

    updateProjectiles(dt, mults) {
      this.projectiles.forEach((pr) => {
        pr.life -= dt;
        if (pr.kind === 'lightning' || pr.kind === 'ring') return;

        const prevX = pr.x;
        const prevY = pr.y;
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;

        // Check outer wall & SOLID obstacle collisions (low obstacles allow shots OVER!)
        let hitWall = false;
        let reflectX = false;
        let reflectY = false;

        if (pr.x < pr.r) { pr.x = pr.r; hitWall = true; reflectX = true; }
        else if (pr.x > BD.ROOM_W - pr.r) { pr.x = BD.ROOM_W - pr.r; hitWall = true; reflectX = true; }
        if (pr.y < pr.r) { pr.y = pr.r; hitWall = true; reflectY = true; }
        else if (pr.y > BD.ROOM_H - pr.r) { pr.y = BD.ROOM_H - pr.r; hitWall = true; reflectY = true; }

        if (!hitWall) {
          const ob = this.pointInSolid(pr.x, pr.y, pr.r);
          if (ob) {
            hitWall = true;
            if (prevX + pr.r <= ob.x || prevX - pr.r >= ob.x + ob.w) {
              reflectX = true;
              pr.x = prevX;
            } else {
              reflectY = true;
              pr.y = prevY;
            }
          }
        }

        if (hitWall) {
          if (pr.kind === 'arrow' && pr.wallBouncesLeft > 0) {
            if (reflectX) pr.vx = -pr.vx;
            if (reflectY) pr.vy = -pr.vy;
            pr.wallBouncesLeft--;
            if (pr.hitSet) pr.hitSet.clear();
            this.burst(pr.x, pr.y, '#fde047', 3);
          } else {
            this.burst(pr.x, pr.y, pr.color || '#38bdf8', 3);
            pr.life = 0;
            return;
          }
        }

        const candidates = [...this.enemies];
        if (this.boss) candidates.push(this.boss);

        for (const e of candidates) {
          if (pr.life <= 0) break;
          if (pr.hitSet && pr.hitSet.has(e)) continue;
          if (pr.targetDisease && e.disease !== pr.targetDisease && e.disease !== 'mixed') continue;

          if (Math.hypot(e.x - pr.x, e.y - pr.y) < e.radius + pr.r) {
            this.damageEnemy(e, pr.dmg, mults, pr.color, pr.superTag || '');
            if (pr.hitSlow) e.slow = 2.0;
            if (pr.hitSet) pr.hitSet.add(e);

            if (pr.kind === 'arrow') {
              if (pr.bouncesLeft > 0) {
                const next = candidates
                  .filter((o) => o !== e && (!pr.hitSet || !pr.hitSet.has(o)) && Math.hypot(o.x - pr.x, o.y - pr.y) < 190)
                  .sort((a, b) => Math.hypot(a.x - pr.x, a.y - pr.y) - Math.hypot(b.x - pr.x, b.y - pr.y))[0];
                if (next) {
                  const spd = Math.hypot(pr.vx, pr.vy) || 460;
                  const ang = Math.atan2(next.y - pr.y, next.x - pr.x);
                  pr.vx = Math.cos(ang) * spd;
                  pr.vy = Math.sin(ang) * spd;
                  pr.bouncesLeft--;
                  continue;
                }
              }
              if (pr.pierceLeft > 0) {
                pr.pierceLeft--;
                continue;
              }
            }
            pr.life = 0;
          }
        }
      });
      this.projectiles = this.projectiles.filter((p) => p.life > 0);
    }

    updatePet(dt, mults) {
      const petId = this.save.equippedPet;
      this.petCd -= dt;
      if (this.petCd > 0) return;

      if (petId === 'ors_drone') {
        this.petCd = 6.0;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 8);
        this.popup(this.petPos.x, this.petPos.y - 14, '+8 HP', '#f59e0b', false);
      } else if (petId === 'soap_bot') {
        this.petCd = 1.6;
        const tgt = this.enemies[0];
        if (tgt) {
          this.damageEnemy(tgt, 20 * mults.dmg, mults, '#d97706');
          tgt.slow = 2.0;
          this.projectiles.push({ kind: 'lightning', x: this.petPos.x, y: this.petPos.y, tx: tgt.x, ty: tgt.y, color: '#d97706', life: 0.12 });
        }
      } else if (petId === 'mask_cat') {
        this.petCd = 4.2;
        this.projectiles.push({ kind: 'ring', x: this.petPos.x, y: this.petPos.y, r: 100, color: '#a855f7', life: 0.3, maxLife: 0.3 });
        this.enemies.forEach((e) => {
          const d = Math.hypot(e.x - this.petPos.x, e.y - this.petPos.y);
          if (d < 100) {
            e.x += ((e.x - this.petPos.x) / Math.max(1, d)) * 32;
            e.y += ((e.y - this.petPos.y) / Math.max(1, d)) * 32;
            this.resolveObstacles(e, e.radius, !!e.flying, false);
          }
        });
      } else if (petId === 'zap_owl') {
        this.petCd = 1.8;
        const tgt = this.boss || [...this.enemies].sort((a, b) => b.hp - a.hp)[0];
        if (tgt) {
          this.damageEnemy(tgt, 32 * mults.dmg, mults, '#ef4444');
          this.projectiles.push({ kind: 'lightning', x: this.petPos.x, y: this.petPos.y, tx: tgt.x, ty: tgt.y, color: '#fde047', life: 0.14 });
        }
      } else if (petId === 'para_bird') {
        this.petCd = 3.5;
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 6);
        const tgt = this.enemies[0];
        if (tgt) {
          this.damageEnemy(tgt, 26 * mults.dmg, mults, '#fca5a5');
          this.projectiles.push({ kind: 'lightning', x: this.petPos.x, y: this.petPos.y, tx: tgt.x, ty: tgt.y, color: '#f87171', life: 0.12 });
        }
      } else {
        this.petCd = 5;
      }
    }

    damageEnemy(e, rawDmg, mults, color, tag = '') {
      const isCrit = Math.random() < mults.crit;
      let dmg = rawDmg * (isCrit ? 1.75 : 1);
      if (e.armor) dmg *= (1 - e.armor);
      e.hp -= dmg;
      e.hitFlash = 0.08;
      if (tag) this.popup(e.x, e.y - 18, `${tag} ${Math.round(dmg)}`, '#fde047', true);
      else if (isCrit) this.popup(e.x, e.y - 16, `CRIT ${Math.round(dmg)}`, '#fde047', true);
      else if (Math.random() < 0.3) this.popup(e.x, e.y - 12, `${Math.round(dmg)}`, color || '#fff', false);
    }

    spawnEnemyAt(x, y) {
      const world = BD.WORLDS[(this.stage.worldId || 1) - 1] || BD.WORLDS[0];
      const pool = this.isEndless ? Object.keys(BD.ENEMIES) : world.enemies;
      const eid = pool[Math.floor(Math.random() * pool.length)];
      const def = BD.ENEMIES[eid] || BD.ENEMIES.mosquito;
      const scale = this.isEndless ? (1 + (this.roomNum - 1) * 0.16) : (this.stage.enemyMult * (1 + (this.roomNum - 1) * 0.08));

      const e = {
        typeId: def.id, name: def.name, icon: def.icon,
        disease: def.disease,
        flying: !!def.flying,
        x, y,
        hp: Math.round(def.hp * scale),
        maxHp: Math.round(def.hp * scale),
        speed: def.speed,
        dmg: Math.round(def.dmg * (1 + (scale - 1) * 0.3)),
        xp: def.xp,
        radius: def.radius,
        color: def.color,
        splitter: !!def.splitter,
        viral: !!def.viral,
        shooter: !!def.shooter,
        shootCd: 1.8 + Math.random() * 1.4,
        armor: def.armor || 0,
        slow: 0, hitFlash: 0, shieldCd: 0
      };
      this.resolveObstacles(e, e.radius, !!e.flying, false);
      this.enemies.push(e);
    }

    spawnBoss(bossId) {
      const def = BD.BOSSES[bossId] || BD.BOSSES.boss_dengue;
      const scale = this.isEndless ? (1 + this.roomNum * 0.12) : 1;
      const hp = Math.round(def.hp * scale);
      this.boss = {
        id: def.id, name: def.name, icon: def.icon,
        disease: def.disease,
        x: BD.ROOM_W / 2,
        y: 130,
        hp, maxHp: hp, speed: def.speed, dmg: def.dmg,
        radius: def.radius, color: def.color,
        slamTimer: 3.2, hitFlash: 0
      };
      window.BioAudio.siren();
      this.shake(0.35, 8);
      this.app.toast(`บอสปรากฏตัว: ${def.name}!`, 'danger');
    }

    onEnemyKilled(e) {
      this.kills++;
      window.BioSave.recordKill(e.typeId);
      this.burst(e.x, e.y, e.color, 6);
      this.pickups.push({ kind: 'xp', x: e.x, y: e.y, val: e.xp });
      if (Math.random() < 0.22) this.pickups.push({ kind: 'gold', x: e.x + 8, y: e.y + 8, val: 10 });
      if (Math.random() < 0.08) {
        const dis = BD.DISEASES[e.disease];
        if (dis) this.pickups.push({ kind: dis.cureId, x: e.x - 8, y: e.y });
      }
      if (e.splitter) {
        const g = BD.ENEMIES.germ;
        for (let i = 0; i < 2; i++) {
          const sub = {
            typeId: g.id, name: g.name, icon: g.icon, disease: g.disease, flying: false,
            x: e.x + (i ? 14 : -14), y: e.y,
            hp: g.hp, maxHp: g.hp, speed: g.speed, dmg: g.dmg, xp: g.xp, radius: g.radius, color: g.color, slow: 0, hitFlash: 0, shieldCd: 0
          };
          this.resolveObstacles(sub, sub.radius, false, false);
          this.enemies.push(sub);
        }
      }
      window.BioAudio.hit();
    }

    onBossKilled() {
      const b = this.boss;
      this.boss = null;
      window.BioSave.recordKill(b.id);
      this.burst(b.x, b.y, '#fde047', 26);
      this.goldEarned += 100;
      this.gemsEarned += 18;
      this.shake(0.45, 10);
      window.BioAudio.chest();
      // Room clear handler triggers stage victory or next Endless room!
    }

    gainXp(val) {
      this.xp += val;
      if (this.xp >= this.xpNeed) {
        this.xp -= this.xpNeed;
        this.level += 1;
        this.xpNeed = Math.round(this.xpNeed * 1.24 + 10);
        this.openLevelUp();
      }
    }

    getLevelUpChoices() {
      const choices = [];
      Object.values(BD.EVOS).forEach((ev) => {
        if (!this.evos.has(ev.id) && (this.subWeapons[ev.subWeapon] || 0) >= 3 && (this.shields[ev.shield] || 0) >= 3) {
          choices.push({ kind: 'evo', id: ev.id, icon: ev.icon, title: `EVO: ${ev.name}`, desc: ev.desc, badge: 'LEGENDARY', cat: 'evo' });
        }
      });

      const mains = [];
      Object.values(BD.MAIN_UPGRADES).forEach((m) => {
        const lv = this.mainUpgrades[m.id] || 0;
        if (lv < m.max) {
          mains.push({ kind: 'main', id: m.id, icon: m.icon, title: `${m.name} Lv.${lv + 1}`, desc: m.desc, badge: 'อาวุธหลัก', cat: 'cat-main' });
        }
      });
      const subs = [];
      Object.values(BD.SUB_WEAPONS).forEach((w) => {
        const lv = this.subWeapons[w.id] || 0;
        if (lv < w.max) {
          subs.push({ kind: 'sub', id: w.id, disease: w.disease, icon: w.icon, title: `${w.name} Lv.${lv + 1}`, desc: w.desc, badge: 'อาวุธเสริม x3', cat: 'cat-sub', color: w.color });
        }
      });
      const shs = [];
      Object.values(BD.ORBIT_SHIELDS).forEach((s) => {
        const lv = this.shields[s.id] || 0;
        if (lv < s.max) {
          shs.push({ kind: 'shield', id: s.id, disease: s.disease, icon: s.icon, title: `${s.name} Lv.${lv + 1}`, desc: s.desc, badge: 'เกราะหมุนวน', cat: 'cat-shield', color: s.color });
        }
      });

      const shuffle = (arr) => arr.sort(() => Math.random() - 0.5);
      shuffle(mains); shuffle(subs); shuffle(shs);

      if (choices.length < 3 && mains.length) choices.push(mains.shift());
      if (choices.length < 3 && subs.length) choices.push(subs.shift());
      if (choices.length < 3 && shs.length) choices.push(shs.shift());

      const rest = shuffle([...mains, ...subs, ...shs]);
      while (choices.length < 3 && rest.length) choices.push(rest.shift());
      if (!choices.length) {
        choices.push({ kind: 'heal', id: 'heal', icon: '🍵', title: 'พักฟื้นเต็มพลัง', desc: 'ฟื้นเลือด +50 HP & +40 ทอง', badge: 'โบนัส', cat: 'cat-main' });
      }
      return choices.slice(0, 3);
    }

    openLevelUp() {
      this.paused = true;
      window.BioAudio.levelUp();
      const modal = document.getElementById('modal-levelup');
      const box = document.getElementById('levelup-cards');
      const rr = document.getElementById('btn-reroll');
      if (rr) rr.textContent = `🎲 สุ่มใหม่ (${this.rerolls})`;
      if (!modal || !box) return;

      box.innerHTML = '';
      this.getLevelUpChoices().forEach((c) => {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `lvl-card ${c.cat || ''}`;
        if (c.color && c.kind !== 'evo') btn.style.borderColor = c.color;
        btn.innerHTML = `
          <span class="lvl-badge">${c.badge}</span>
          <span class="lvl-ic">${c.icon}</span>
          <div class="lvl-info"><h4>${c.title}</h4><p>${c.desc}</p></div>
        `;
        btn.addEventListener('click', () => {
          this.applyChoice(c);
          modal.classList.add('hidden');
          this.paused = false;
        });
        box.appendChild(btn);
      });
      modal.classList.remove('hidden');
    }

    rerollLevelUp() {
      if (this.rerolls <= 0) return;
      this.rerolls--;
      this.openLevelUp();
    }

    applyChoice(c) {
      if (c.kind === 'evo') {
        this.evos.add(c.id);
        window.BioSave.recordEvo(c.id);
        window.BioAudio.evo();
        this.app.toast(`วิวัฒนาการสำเร็จ: ${c.title}!`, 'success');
      } else if (c.kind === 'main') {
        this.mainUpgrades[c.id] = (this.mainUpgrades[c.id] || 0) + 1;
      } else if (c.kind === 'sub') {
        this.subWeapons[c.id] = (this.subWeapons[c.id] || 0) + 1;
        this.subCds[c.id] = 0.2;
      } else if (c.kind === 'shield') {
        this.shields[c.id] = (this.shields[c.id] || 0) + 1;
      } else if (c.kind === 'heal') {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 50);
        this.goldEarned += 40;
      }
      this.updateHUD();
    }

    endRun(won) {
      if (this.runEnded) return;
      this.runEnded = true;
      this.paused = true;
      const bonusGold = won ? this.stage.goldReward : Math.round(this.roomNum * 12);
      const bonusGems = won ? this.stage.gemReward : Math.min(12, this.roomNum * 2);
      const totalGold = this.goldEarned + bonusGold;
      const totalGems = bonusGems + this.gemsEarned;

      window.BioSave.addCurrency(totalGold, totalGems);
      if (won && !this.isEndless) window.BioSave.recordStageClear(this.stage.index);
      if (this.isEndless) window.BioSave.recordEndless(this.elapsed);

      this.app.showResultModal({
        won,
        stage: this.stage,
        isEndless: this.isEndless,
        elapsed: Math.floor(this.elapsed),
        kills: this.kills,
        gold: totalGold,
        gems: totalGems
      });
    }

    updateHUD() {
      const setTxt = (id, t) => { const el = document.getElementById(id); if (el) el.textContent = t; };
      setTxt('hud-lv', `LV.${this.level}`);
      setTxt('hud-timer', this.isEndless ? `♾️ ห้อง ${this.roomNum}` : `ห้อง ${this.roomNum}/${this.totalRooms}`);
      setTxt('hud-kills', `☠️ ${this.kills}`);
      setTxt('hud-gold', `💰 ${this.goldEarned}`);
      const xpBar = document.getElementById('hud-xp-fill');
      if (xpBar) xpBar.style.width = `${Math.min(100, (this.xp / this.xpNeed) * 100)}%`;

      const stStrip = document.getElementById('hud-status-strip');
      if (stStrip) {
        const pills = Object.entries(this.infections)
          .filter(([, sec]) => sec > 0)
          .map(([id, sec]) => {
            const d = BD.DISEASES[id];
            return `<span class="status-pill dis-${id}">${d.icon} ${d.name} ${Math.ceil(sec)}วิ • เก็บ ${d.cureName}</span>`;
          });
        stStrip.innerHTML = pills.join('');
      }

      const bossBar = document.getElementById('hud-boss-wrap');
      if (bossBar) {
        bossBar.classList.toggle('hidden', !this.boss);
        if (this.boss) {
          setTxt('hud-boss-name', `${this.boss.icon} ${this.boss.name}`);
          const bf = document.getElementById('hud-boss-fill');
          if (bf) bf.style.width = `${Math.max(0, (this.boss.hp / this.boss.maxHp) * 100)}%`;
        }
      }

      const wStrip = document.getElementById('hud-weapon-strip');
      if (wStrip) {
        const parts = [`<span class="mini-slot main-slot">🏹<small>หลัก</small></span>`];
        Object.entries(this.subWeapons).forEach(([id, lv]) => {
          const w = BD.SUB_WEAPONS[id];
          if (!w) return;
          const isEvo = this.evos.has(w.evoId);
          parts.push(`<span class="mini-slot ${isEvo ? 'evo' : ''}" style="border-color:${isEvo ? '#fde047' : w.color};">${isEvo ? BD.EVOS[w.evoId].icon : w.icon}<small>${isEvo ? 'EVO' : 'x3·' + lv}</small></span>`);
        });
        Object.entries(this.shields).forEach(([id, lv]) => {
          const sh = BD.ORBIT_SHIELDS[id];
          if (!sh) return;
          const isEvo = this.evos.has(sh.evoId);
          parts.push(`<span class="mini-slot ${isEvo ? 'evo' : ''}" style="border-color:${isEvo ? '#fde047' : sh.color};">${sh.icon}<small>🛡${lv}</small></span>`);
        });
        wStrip.innerHTML = parts.join('');
      }

      const dBtn = document.getElementById('game-btn-dash');
      const dCd = document.getElementById('dash-cd');
      if (dCd) dCd.textContent = this.player.dashCd > 0.05 ? this.player.dashCd.toFixed(1) : 'Dash';
      dBtn?.classList.toggle('cooling', this.player.dashCd > 0.05);
    }
  }

  window.BioGame = BioGame;
})();
