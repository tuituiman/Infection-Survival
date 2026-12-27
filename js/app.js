/**
 * app.js - BIO-HUNTER Portrait App Shell, Meta-Progression Tabs, Free Gacha, Bio-Dex & Vault Quiz
 */
(function () {
  const BD = window.BioData;

  class BioApp {
    constructor() {
      this.activeTab = 'play';
      this.selectedWorld = 1;
      this.selectedStageIdx = 1;
      this.game = new window.BioGame(this);
      this.previewRenderer = window.BioRenderer ? new window.BioRenderer() : null;
      this.lobbyRaf = null;
      this.lobbyTime = 0;
      this.lobbyLastNow = 0;
      this.pendingResult = null;
    }

    init() {
      this.bindEvents();
      this.syncTopBar();
      this.renderPlayTab();
      this.startLobbyAnim();
    }

    startLobbyAnim() {
      if (this.lobbyRaf) return;
      const canvas = document.getElementById('lobby-hero-canvas');
      if (!canvas || !this.previewRenderer) return;
      const viewGame = document.getElementById('view-game');
      if (this.activeTab !== 'play' || (viewGame && !viewGame.classList.contains('hidden'))) return;
      this.lobbyLastNow = performance.now();
      const tick = (now) => {
        const vg = document.getElementById('view-game');
        if (this.activeTab !== 'play' || (vg && !vg.classList.contains('hidden'))) {
          this.lobbyRaf = null;
          return;
        }
        const dt = Math.min(0.05, (now - this.lobbyLastNow) / 1000);
        this.lobbyLastNow = now;
        this.lobbyTime += dt;
        const rect = canvas.getBoundingClientRect();
        const w = Math.max(1, rect.width);
        const h = Math.max(1, rect.height);
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const tw = Math.floor(w * dpr);
        const th = Math.floor(h * dpr);
        if (canvas.width !== tw || canvas.height !== th) {
          canvas.width = tw;
          canvas.height = th;
        }
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          const s = window.BioSave.load();
          const skin = BD.SKINS.find((x) => x.id === s.equippedSkin) || BD.SKINS[0];
          const pet = BD.PETS.find((x) => x.id === s.equippedPet) || BD.PETS[0];
          const world = BD.WORLDS[this.selectedWorld - 1] || BD.WORLDS[0];
          this.previewRenderer.renderLobbyShowcase(ctx, w, h, skin, pet, world, this.lobbyTime);
        }
        this.lobbyRaf = requestAnimationFrame(tick);
      };
      this.lobbyRaf = requestAnimationFrame(tick);
    }

    stopLobbyAnim() {
      if (this.lobbyRaf) {
        cancelAnimationFrame(this.lobbyRaf);
        this.lobbyRaf = null;
      }
    }

    bindEvents() {
      const bind = (id, fn) => document.getElementById(id)?.addEventListener('click', fn);

      // Bottom Nav Tabs
      document.querySelectorAll('.nav-btn[data-tab]').forEach((btn) => {
        btn.addEventListener('click', () => this.switchTab(btn.dataset.tab));
      });

      // Top bar
      bind('btn-sound', () => {
        const on = window.BioAudio.toggle();
        document.getElementById('btn-sound').textContent = on ? '🔊' : '🔇';
        this.toast(on ? 'เปิดเสียงแล้ว' : 'ปิดเสียงแล้ว', 'normal');
      });
      bind('btn-open-cert', () => this.openCertModal());
      bind('close-cert', () => this.closeModal('modal-cert'));
      bind('btn-cert-dl', () => {
        this.saveIdentityFromCert();
        window.BioCert.download(window.BioSave.load(), (url) => {
          document.getElementById('cert-img-preview').src = url;
          document.getElementById('cert-img-wrap').classList.remove('hidden');
        });
        window.BioAudio.chest();
      });
      bind('btn-cert-share', async () => {
        this.saveIdentityFromCert();
        await window.BioCert.share(window.BioSave.load(), (url) => {
          document.getElementById('cert-img-preview').src = url;
          document.getElementById('cert-img-wrap').classList.remove('hidden');
        });
      });

      // Play triggers
      bind('btn-start-stage', () => this.launchStage(this.selectedStageIdx, false));
      bind('btn-start-endless', () => this.launchStage(12, true));

      // Gacha chests
      bind('btn-gacha-pet', () => this.rollPetChest());
      bind('btn-gacha-skin', () => this.rollSkinChest());

      // Result / Bonus Vault
      bind('btn-result-home', () => {
        this.closeModal('modal-result');
        this.returnHome();
      });
      bind('btn-result-retry', () => {
        this.closeModal('modal-result');
        if (this.pendingResult) {
          this.launchStage(this.pendingResult.stage.index, this.pendingResult.isEndless);
        }
      });
      bind('btn-open-vault', () => this.openVaultQuiz());
    }

    saveIdentityFromCert() {
      const s = window.BioSave.load();
      s.studentName = document.getElementById('cert-name-in')?.value || s.studentName;
      s.schoolName = document.getElementById('cert-school-in')?.value || s.schoolName;
      window.BioSave.save(s);
    }

    switchTab(tab) {
      this.activeTab = tab;
      window.BioAudio.click();
      document.querySelectorAll('.nav-btn[data-tab]').forEach((b) => {
        b.classList.toggle('active', b.dataset.tab === tab);
      });
      ['tab-play', 'tab-lab', 'tab-gacha', 'tab-dex'].forEach((id) => {
        document.getElementById(id)?.classList.toggle('hidden', id !== `tab-${tab}`);
      });
      if (tab === 'play') { this.renderPlayTab(); this.startLobbyAnim(); }
      else { this.stopLobbyAnim(); }
      if (tab === 'lab') this.renderLabTab();
      if (tab === 'gacha') this.renderGachaTab();
      if (tab === 'dex') this.renderDexTab();
    }

    syncTopBar() {
      const s = window.BioSave.load();
      document.getElementById('top-gold').textContent = s.gold;
      document.getElementById('top-gems').textContent = s.gems;
      document.getElementById('btn-sound').textContent = s.soundEnabled !== false ? '🔊' : '🔇';
    }

    renderPlayTab() {
      const s = window.BioSave.load();
      const pet = BD.PETS.find((x) => x.id === s.equippedPet) || BD.PETS[0];
      const skin = BD.SKINS.find((x) => x.id === s.equippedSkin) || BD.SKINS[0];
      document.getElementById('preview-skin').innerHTML = `<span class="ic">${skin.icon}</span><span>${skin.name}</span>`;
      document.getElementById('preview-pet').innerHTML = `<span class="ic">${pet.icon}</span><span>${pet.name}</span>`;

      const wTabs = document.getElementById('world-tabs');
      if (wTabs) {
        wTabs.innerHTML = '';
        BD.WORLDS.forEach((w) => {
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `world-pill ${this.selectedWorld === w.id ? 'active' : ''}`;
          btn.innerHTML = `<span class="ic">${w.icon}</span><span>บท ${w.id}</span>`;
          btn.addEventListener('click', () => {
            this.selectedWorld = w.id;
            const first = BD.STAGES.find((st) => st.worldId === w.id);
            if (first) this.selectedStageIdx = first.index;
            window.BioAudio.click();
            this.renderPlayTab();
          });
          wTabs.appendChild(btn);
        });
      }

      const world = BD.WORLDS[this.selectedWorld - 1] || BD.WORLDS[0];
      const badge = document.getElementById('showcase-chapter-badge');
      if (badge) badge.textContent = `CHAPTER ${world.id} • ${world.name}`;
      document.getElementById('world-title').textContent = `บทที่ ${world.id}: ${world.name}`;
      document.getElementById('world-hint').textContent = `⚠️ ${world.trapHint}`;

      const sRow = document.getElementById('stage-row');
      if (sRow) {
        sRow.innerHTML = '';
        BD.STAGES.filter((st) => st.worldId === world.id).forEach((st) => {
          const unlocked = st.index <= s.highestCleared + 1;
          const cleared = st.index <= s.highestCleared;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.disabled = !unlocked;
          btn.className = `stage-btn ${this.selectedStageIdx === st.index ? 'selected' : ''} ${cleared ? 'cleared' : ''}`;
          btn.innerHTML = `<strong>${st.code}</strong><span>${cleared ? '✅ ผ่านแล้ว' : st.hasBoss ? '👑 บอส' : unlocked ? 'พร้อมลุย' : '🔒'}</span>`;
          btn.addEventListener('click', () => {
            this.selectedStageIdx = st.index;
            window.BioAudio.click();
            this.renderPlayTab();
          });
          sRow.appendChild(btn);
        });
      }
      document.getElementById('endless-best-label').textContent = s.endlessBestSec > 0 ? `สถิติสูงสุด ${s.endlessBestSec} วิ` : 'เอาตัวรอดไร้ขีดจำกัด!';
    }

    renderLabTab() {
      const s = window.BioSave.load();
      const grid = document.getElementById('talent-grid');
      if (!grid) return;
      grid.innerHTML = '';
      BD.TALENTS.forEach((t) => {
        const lv = s.talents[t.id] || 0;
        const cost = window.BioSave.getTalentCost(t.id, lv);
        const maxed = lv >= t.max;
        const card = document.createElement('div');
        card.className = 'talent-card';
        card.innerHTML = `
          <div class="talent-head"><span class="ic">${t.icon}</span><div><strong>${t.name}</strong><small>${t.perLv}</small></div></div>
          <div class="talent-lv">Lv.${lv}/${t.max}</div>
        `;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = maxed ? 'btn btn-ghost' : 'btn btn-amber';
        btn.disabled = maxed || s.gold < cost;
        btn.textContent = maxed ? 'MAX' : `อัปเกรด ${cost} 💰`;
        btn.addEventListener('click', () => {
          const res = window.BioSave.upgradeTalent(t.id, cost);
          if (res.ok) {
            window.BioAudio.levelUp();
            this.syncTopBar();
            this.renderLabTab();
          }
        });
        card.appendChild(btn);
        grid.appendChild(card);
      });
    }

    renderGachaTab() {
      const s = window.BioSave.load();
      const petGrid = document.getElementById('pets-grid');
      if (petGrid) {
        petGrid.innerHTML = '';
        BD.PETS.forEach((p) => {
          const owned = s.ownedPets.includes(p.id);
          const eq = s.equippedPet === p.id;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `col-item ${eq ? 'equipped' : ''} ${owned ? '' : 'locked'}`;
          btn.innerHTML = `<span class="ic">${owned ? p.icon : '🔒'}</span><strong>${p.name}</strong><small>${p.desc}</small>`;
          btn.addEventListener('click', () => {
            if (!owned) return;
            const d = window.BioSave.load();
            d.equippedPet = p.id;
            window.BioSave.save(d);
            window.BioAudio.click();
            this.renderGachaTab();
          });
          petGrid.appendChild(btn);
        });
      }

      const skinGrid = document.getElementById('skins-grid');
      if (skinGrid) {
        skinGrid.innerHTML = '';
        BD.SKINS.forEach((sk) => {
          const owned = s.ownedSkins.includes(sk.id);
          const eq = s.equippedSkin === sk.id;
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = `col-item ${eq ? 'equipped' : ''} ${owned ? '' : 'locked'}`;
          btn.innerHTML = `<span class="ic">${owned ? sk.icon : '🔒'}</span><strong>${sk.name}</strong><small>${eq ? 'สวมใส่อยู่' : owned ? 'แตะเพื่อสวม' : sk.rarity}</small>`;
          btn.addEventListener('click', () => {
            if (!owned) return;
            const d = window.BioSave.load();
            d.equippedSkin = sk.id;
            window.BioSave.save(d);
            window.BioAudio.click();
            this.renderGachaTab();
          });
          skinGrid.appendChild(btn);
        });
      }
    }

    rollPetChest() {
      const s = window.BioSave.load();
      if (s.gems < 60) {
        window.BioAudio.buzz();
        this.toast('เพชรไม่พอ (ต้องใช้ 60 💎)', 'danger');
        return;
      }
      s.gems -= 60;
      const pick = BD.PETS[Math.floor(Math.random() * BD.PETS.length)];
      let msg;
      if (!s.ownedPets.includes(pick.id)) {
        s.ownedPets.push(pick.id);
        s.equippedPet = pick.id;
        msg = `🎉 ได้คู่หูใหม่: ${pick.icon} ${pick.name}! (สวมใส่ให้อัตโนมัติ)`;
      } else {
        s.gold += 120;
        msg = `ซ้ำกับ ${pick.icon} ${pick.name} — เปลี่ยนเป็น +120 💰 ทอง!`;
      }
      window.BioSave.save(s);
      window.BioAudio.chest();
      this.toast(msg, 'success');
      this.syncTopBar();
      this.renderGachaTab();
    }

    rollSkinChest() {
      const s = window.BioSave.load();
      if (s.gems < 80) {
        window.BioAudio.buzz();
        this.toast('เพชรไม่พอ (ต้องใช้ 80 💎)', 'danger');
        return;
      }
      s.gems -= 80;
      const pick = BD.SKINS[Math.floor(Math.random() * BD.SKINS.length)];
      let msg;
      if (!s.ownedSkins.includes(pick.id)) {
        s.ownedSkins.push(pick.id);
        s.equippedSkin = pick.id;
        msg = `🎉 ได้สกินใหม่: ${pick.icon} ${pick.name}!`;
      } else {
        s.gold += 150;
        msg = `ซ้ำกับ ${pick.name} — เปลี่ยนเป็น +150 💰 ทอง!`;
      }
      window.BioSave.save(s);
      window.BioAudio.chest();
      this.toast(msg, 'success');
      this.syncTopBar();
      this.renderGachaTab();
    }

    renderDexTab() {
      const s = window.BioSave.load();
      const evoEl = document.getElementById('evo-recipes');
      if (evoEl) {
        evoEl.innerHTML = Object.values(BD.DISEASES).map((d) => {
          const w = BD.SUB_WEAPONS[d.subWeaponId];
          const sh = BD.ORBIT_SHIELDS[d.shieldId];
          const ev = BD.EVOS[d.evoId];
          const ok = s.unlockedEvos.includes(ev.id);
          return `<div class="disease-guide-card dis-${d.id}">
            <strong>${d.icon} ${d.name}</strong>
            <div>⚔️ อาวุธเสริม x3: <b>${w.name}</b></div>
            <div>🛡️ เกราะหมุนวน: <b>${sh.name}</b></div>
            <div>💊 ยารักษาตรงโรค: <b>${d.cureName}</b></div>
            <div style="color:#fde047;">${ok ? ev.icon : '🔒'} Evo (Lv.3+Lv.3): <b>${ev.name}</b></div>
          </div>`;
        }).join('');
      }
      const dexEl = document.getElementById('dex-grid');
      if (dexEl) {
        dexEl.innerHTML = BD.BIODEX.map((item) => {
          const k = s.biodex[item.id] || 0;
          const dis = BD.DISEASES[item.disease];
          const borderCol = dis ? dis.color : '#facc15';
          const disLabel = dis ? dis.name : 'รวม 3 โรค';
          return `<div class="dex-card ${k > 0 ? '' : 'locked'}" style="border-color:${borderCol};">
            <div class="dex-head"><span class="ic">${k > 0 ? item.icon : '❓'}</span><div><strong>${k > 0 ? item.name : 'ยังไม่ค้นพบ'}</strong><small style="display:block;color:${borderCol};font-weight:700;">${disLabel} • กำจัด ${k}</small></div></div>
            <small>${k > 0 ? item.tip : 'ออกล่าในด่านเพื่อปลดล็อกข้อมูลจุดอ่อน'}</small>
          </div>`;
        }).join('');
      }
    }

    launchStage(stageIdx, isEndless = false) {
      const st = BD.STAGES.find((x) => x.index === stageIdx) || BD.STAGES[0];
      this.stopLobbyAnim();
      window.BioAudio.ensure();
      window.BioAudio.click();
      document.getElementById('view-game')?.classList.remove('hidden');
      this.game.start(st, isEndless);
    }

    returnHome() {
      this.game.stop();
      document.getElementById('modal-pause')?.classList.add('hidden');
      document.getElementById('modal-levelup')?.classList.add('hidden');
      document.getElementById('view-game')?.classList.add('hidden');
      this.syncTopBar();
      this.renderPlayTab();
      this.startLobbyAnim();
    }

    showResultModal(res) {
      this.pendingResult = res;
      document.getElementById('res-title').textContent = res.won
        ? `🏆 ผ่านด่าน ${res.stage.code}!`
        : res.isEndless ? '♾️ จบรอบ Endless!' : '💥 พ่ายแพ้ — ลุยอัปเกรดใหม่!';
      document.getElementById('res-stats').textContent =
        `เวลา ${res.elapsed} วิ • กำจัด ${res.kills} ตัว • ได้รับ +${res.gold} 💰 +${res.gems} 💎`;
      document.getElementById('btn-open-vault')?.classList.toggle('hidden', !res.won && res.gold < 20);
      document.getElementById('vault-quiz-box')?.classList.add('hidden');
      document.getElementById('modal-result')?.classList.remove('hidden');
    }

    openVaultQuiz() {
      const box = document.getElementById('vault-quiz-box');
      const btnOpen = document.getElementById('btn-open-vault');
      if (!box || !this.pendingResult) return;
      btnOpen?.classList.add('hidden');
      const q = BD.VAULT_QUIZZES[Math.floor(Math.random() * BD.VAULT_QUIZZES.length)];
      box.innerHTML = `<p style="font-weight:700; font-size:0.9rem; color:#fde047;">🔐 ${q.q}</p>` +
        q.choices.map((c, idx) => `<button type="button" class="quiz-choice" data-i="${idx}">${c}</button>`).join('');
      box.querySelectorAll('.quiz-choice').forEach((btn) => {
        btn.addEventListener('click', () => {
          const ok = Number(btn.dataset.i) === q.ans;
          if (ok) {
            window.BioSave.addCurrency(this.pendingResult.gold, this.pendingResult.gems);
            window.BioAudio.evo();
            this.toast(`ตอบถูก! รับรางวัล x2 (+${this.pendingResult.gold}💰 +${this.pendingResult.gems}💎)`, 'success');
            box.innerHTML = `<p style="color:#34d399; font-weight:700;">✅ ถูกต้อง! รับโบนัส x2 แล้ว!</p>`;
          } else {
            window.BioAudio.buzz();
            box.innerHTML = `<p style="color:#fca5a5;">คำตอบที่ถูกคือ: <strong>${q.choices[q.ans]}</strong></p>`;
          }
          this.syncTopBar();
        });
      });
      box.classList.remove('hidden');
    }

    openCertModal() {
      const s = window.BioSave.load();
      document.getElementById('cert-name-in').value = s.studentName || '';
      document.getElementById('cert-school-in').value = s.schoolName || '';
      document.getElementById('cert-img-wrap').classList.add('hidden');
      document.getElementById('modal-cert')?.classList.remove('hidden');
      window.BioAudio.click();
    }

    closeModal(id) {
      document.getElementById(id)?.classList.add('hidden');
    }

    toast(msg, type = 'normal') {
      const wrap = document.getElementById('toast-wrap');
      if (!wrap) return;
      const el = document.createElement('div');
      el.className = `toast ${type}`;
      el.textContent = msg;
      wrap.appendChild(el);
      while (wrap.children.length > 2) wrap.firstChild.remove();
      setTimeout(() => { el.style.opacity = '0'; setTimeout(() => el.remove(), 300); }, 2800);
    }
  }

  window.addEventListener('DOMContentLoaded', () => {
    window.BioApp = new BioApp();
    window.BioApp.init();
  });
})();
