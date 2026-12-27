/**
 * save.js - Persistent Meta-Progression Storage for BIO-HUNTER
 */
(function () {
  const SAVE_KEY = 'bio_hunter_save_v1';

  const DEFAULT_SAVE = {
    studentName: 'ฮันเตอร์น้อย',
    schoolName: 'โรงเรียนสุขภาพดี',
    gold: 100,
    gems: 60, // Enough to try 1 free Pet Gacha right away or after Stage 1!
    highestCleared: 0, // 0..15
    endlessBestSec: 0,
    talents: {
      maxHp: 0, attack: 0, speed: 0, magnet: 0,
      crit: 0, armor: 0, goldGain: 0, reroll: 0
    },
    ownedPets: ['dog_vhv'],
    equippedPet: 'dog_vhv',
    ownedSkins: ['vhv_blue'],
    equippedSkin: 'vhv_blue',
    biodex: {}, // enemyId -> kills
    unlockedEvos: [],
    soundEnabled: true
  };

  const BioSave = {
    load() {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return this.cloneDefault();
        const s = JSON.parse(raw);
        const validPetIds = window.BioData && Array.isArray(window.BioData.PETS)
          ? new Set(window.BioData.PETS.map((p) => p.id))
          : null;
        const ownedPets = Array.isArray(s.ownedPets) && s.ownedPets.length
          ? [...new Set(s.ownedPets)].filter((id) => !validPetIds || validPetIds.has(id))
          : ['dog_vhv'];
        if (!ownedPets.length) ownedPets.push('dog_vhv');
        const equippedPet = (validPetIds && !validPetIds.has(s.equippedPet)) ? 'dog_vhv' : (s.equippedPet || 'dog_vhv');
        return {
          ...this.cloneDefault(),
          ...s,
          talents: { ...DEFAULT_SAVE.talents, ...(s.talents || {}) },
          ownedPets,
          equippedPet,
          ownedSkins: Array.isArray(s.ownedSkins) && s.ownedSkins.length ? [...new Set(s.ownedSkins)] : ['vhv_blue'],
          biodex: s.biodex && typeof s.biodex === 'object' ? s.biodex : {},
          unlockedEvos: Array.isArray(s.unlockedEvos) ? [...new Set(s.unlockedEvos)] : []
        };
      } catch {
        return this.cloneDefault();
      }
    },

    cloneDefault() {
      return JSON.parse(JSON.stringify(DEFAULT_SAVE));
    },

    save(data) {
      try {
        localStorage.setItem(SAVE_KEY, JSON.stringify(data));
      } catch {}
    },

    addCurrency(gold = 0, gems = 0) {
      const s = this.load();
      s.gold = Math.max(0, Math.round((s.gold || 0) + gold));
      s.gems = Math.max(0, Math.round((s.gems || 0) + gems));
      this.save(s);
      return s;
    },

    recordKill(enemyId) {
      if (!enemyId) return;
      const s = this.load();
      s.biodex[enemyId] = (s.biodex[enemyId] || 0) + 1;
      this.save(s);
    },

    recordEvo(evoId) {
      if (!evoId) return false;
      const s = this.load();
      if (!s.unlockedEvos.includes(evoId)) {
        s.unlockedEvos.push(evoId);
        this.save(s);
        return true;
      }
      return false;
    },

    recordStageClear(stageIndex) {
      const s = this.load();
      if (stageIndex > s.highestCleared) s.highestCleared = stageIndex;
      this.save(s);
      return s;
    },

    recordEndless(sec) {
      const s = this.load();
      if (sec > s.endlessBestSec) s.endlessBestSec = Math.floor(sec);
      this.save(s);
      return s;
    },

    upgradeTalent(talentId, cost) {
      const s = this.load();
      const t = window.BioData.TALENTS.find((x) => x.id === talentId);
      if (!t) return { ok: false };
      const lv = s.talents[talentId] || 0;
      if (lv >= t.max || s.gold < cost) return { ok: false };
      s.gold -= cost;
      s.talents[talentId] = lv + 1;
      this.save(s);
      return { ok: true, save: s, level: lv + 1 };
    },

    getTalentCost(talentId, currentLv) {
      const t = window.BioData.TALENTS.find((x) => x.id === talentId);
      if (!t) return 9999;
      return Math.round(t.baseCost * (1 + currentLv * 0.65));
    }
  };

  window.BioSave = BioSave;
})();
