/**
 * gameData.js - BIO-HUNTER: นักล่าเชื้อจิ๋ว (3-Disease Pediatric Archero Edition)
 * 3 Diseases: Dengue (Red #ef4444), Acute Diarrhea (Brown #a16207/#b45309), Influenza (Purple #a855f7)
 * Universal Main Weapon + 3 Specific Sub-Weapons + 3 Specific Orbiting Shields + 3 Golden Evos
 * Poison DoT + 3 Disease-Specific Cures + 4 Chapters x 3 Stages (12 Stages + Endless)
 */
(function () {
  const ROOM_COLS = 9;
  const ROOM_ROWS = 15;
  const TILE_SIZE = 44;
  const ROOM_W = ROOM_COLS * TILE_SIZE; // 396
  const ROOM_H = ROOM_ROWS * TILE_SIZE; // 660
  const WALL_SIDE = 22;
  const WALL_TOP = 64;
  const WALL_BOT = 32;
  const WORLD_SIZE = ROOM_W;

  const DISEASES = {
    dengue: {
      id: 'dengue',
      name: 'ไข้เลือดออก',
      color: '#ef4444',
      light: '#fca5a5',
      dark: '#7f1d1d',
      icon: '🦟',
      cureId: 'paracetamol_cure',
      cureName: 'พาราฯ & ผ้าเช็ดตัว',
      poisonDps: 4.5,
      poisonDur: 9.0,
      poisonLabel: 'ติดไข้เลือดออก!',
      shieldId: 'net_shield',
      subWeaponId: 'dengue_zapper',
      evoId: 'evo_dengue',
      wrongCureHint: 'ไข้เลือดออกต้องเก็บ พาราฯ & ผ้าเช็ดตัว (ห้ามแอสไพริน!)'
    },
    diarrhea: {
      id: 'diarrhea',
      name: 'อุจจาระร่วง',
      color: '#a16207',
      light: '#f59e0b',
      dark: '#5c3415',
      icon: '🪰',
      cureId: 'ors_cure',
      cureName: 'ผงเกลือแร่ ORS',
      poisonDps: 4.0,
      poisonDur: 9.0,
      slowMult: 0.70,
      poisonLabel: 'ติดท้องร่วง! (ช้า -30%)',
      shieldId: 'cover_shield',
      subWeaponId: 'soap_cannon',
      evoId: 'evo_diarrhea',
      wrongCureHint: 'อุจจาระร่วงต้องเก็บ ผงเกลือแร่ ORS!'
    },
    influenza: {
      id: 'influenza',
      name: 'ไข้หวัดใหญ่',
      color: '#a855f7',
      light: '#e9d5ff',
      dark: '#581c87',
      icon: '🤧',
      cureId: 'flu_care_cure',
      cureName: 'ชุดดูแลหวัด',
      poisonDps: 4.0,
      poisonDur: 9.0,
      fireSlowMult: 1.25,
      poisonLabel: 'ติดไข้หวัดใหญ่! (ยิงช้า -20%)',
      shieldId: 'mask_shield',
      subWeaponId: 'hepa_turret',
      evoId: 'evo_influenza',
      wrongCureHint: 'ไข้หวัดใหญ่ต้องเก็บ ชุดดูแลหวัด (ห้ามยาปฏิชีวนะ!)'
    }
  };

  // Universal Main Weapon Upgrades (Immunity Bow hits ALL diseases 100%)
  const MAIN_UPGRADES = {
    multishot: { id: 'multishot', name: 'ยิงเบิ้ล', icon: '🏹', max: 3, desc: 'ธนูหลักยิงซ้อน +1 ดอกต่อเลเวล (โดนทุกเชื้อ 100%)' },
    diagonal: { id: 'diagonal', name: 'ยิงแฉก 3 ทิศ', icon: '🔱', max: 3, desc: 'ยิงลูกธนูเฉียงซ้าย-ขวาเพิ่มคู่ละเลเวล' },
    ricochet: { id: 'ricochet', name: 'ลูกธนูชิ่ง', icon: '⚡', max: 3, desc: 'ลูกธนูชิ่งใส่ศัตรูข้างเคียง +1 ครั้งต่อเลเวล' },
    piercing: { id: 'piercing', name: 'ลูกธนูทะลุ', icon: '🗡️', max: 3, desc: 'ลูกธนูทะลุผ่านตัวศัตรู +1 ตัวต่อเลเวล' },
    rapid_crit: { id: 'rapid_crit', name: 'ยิงรัว & คริ', icon: '🎯', max: 5, desc: 'ยิงเร็วขึ้น +11% & โอกาสคริติคอล +5% ต่อเลเวล' },
    bouncy_wall: { id: 'bouncy_wall', name: 'ชิ่งกำแพง', icon: '🏀', max: 3, desc: 'ลูกธนูชนกำแพง/เสาชิ่งเด้งต่อ +1 ครั้งต่อเลเวล!' }
  };

  // 3 Disease-Specific Sub-Weapons (Auto-lock ONLY matching disease, 3x SUPER EFFECTIVE)
  const SUB_WEAPONS = {
    dengue_zapper: {
      id: 'dengue_zapper',
      disease: 'dengue',
      color: '#ef4444',
      icon: '🏸',
      name: 'ไม้ตียุงช็อต & อะเบท',
      shieldPair: 'net_shield',
      evoId: 'evo_dengue',
      baseDmg: 34,
      baseCd: 1.05,
      range: 285,
      chains: 2,
      max: 5,
      desc: 'ล็อกเป้าเฉพาะไข้เลือดออก ช็อตสายฟ้า x3!'
    },
    soap_cannon: {
      id: 'soap_cannon',
      disease: 'diarrhea',
      color: '#b45309',
      icon: '🫧',
      name: 'ปืนฟองสบู่ & น้ำต้มสุก',
      shieldPair: 'cover_shield',
      evoId: 'evo_diarrhea',
      baseDmg: 32,
      baseCd: 1.10,
      range: 295,
      max: 5,
      desc: 'ล็อกเป้าเฉพาะอุจจาระร่วง ยิงสโลว์แรง x3!'
    },
    hepa_turret: {
      id: 'hepa_turret',
      disease: 'influenza',
      color: '#a855f7',
      icon: '🌬️',
      name: 'ปืนลมกรอง HEPA & วัคซีน',
      shieldPair: 'mask_shield',
      evoId: 'evo_influenza',
      baseDmg: 32,
      baseCd: 1.12,
      range: 300,
      max: 5,
      desc: 'ล็อกเป้าเฉพาะไข้หวัดใหญ่ ผลัก + สลายละออง x3!'
    }
  };

  // 3 Disease-Specific Orbiting Prevention Shields (Block 100% + Prevent Infection + Knockback)
  const ORBIT_SHIELDS = {
    net_shield: {
      id: 'net_shield',
      disease: 'dengue',
      color: '#ef4444',
      icon: '🛡️',
      name: 'เกราะมุ้ง & สเปรย์กันยุง',
      subPair: 'dengue_zapper',
      evoId: 'evo_dengue',
      orbitR: 72,
      max: 5,
      desc: 'หมุนวนกันเฉพาะไข้เลือดออก บล็อก 100% & สะท้อนกระเด็น!'
    },
    cover_shield: {
      id: 'cover_shield',
      disease: 'diarrhea',
      color: '#a16207',
      icon: '🍲',
      name: 'เกราะฝาชี & ช้อนกลาง',
      subPair: 'soap_cannon',
      evoId: 'evo_diarrhea',
      orbitR: 86,
      max: 5,
      desc: 'หมุนวนกันเฉพาะอุจจาระร่วง & ล้างแอ่งน้ำดิบเป็น ORS!'
    },
    mask_shield: {
      id: 'mask_shield',
      disease: 'influenza',
      color: '#a855f7',
      icon: '😷',
      name: 'เกราะหน้ากาก & ระยะ 2 ม.',
      subPair: 'hepa_turret',
      evoId: 'evo_influenza',
      orbitR: 100,
      max: 5,
      desc: 'หมุนวนกันเฉพาะไข้หวัดใหญ่ & สลายกระสุนละอองไอจาม!'
    }
  };

  // 3 Master Golden Combos (Unlock at Sub-Weapon Lv.3 + Orbit Shield Lv.3)
  const EVOS = {
    evo_dengue: {
      id: 'evo_dengue',
      disease: 'dengue',
      subWeapon: 'dengue_zapper',
      shield: 'net_shield',
      icon: '⚡',
      color: '#fde047',
      name: 'เกราะฟ้าผ่า 3 เก็บ',
      desc: 'EVO! เกราะมุ้งทอง 4 ลูก + ยิงสายฟ้าสวนยุงลายอัตโนมัติ!'
    },
    evo_diarrhea: {
      id: 'evo_diarrhea',
      disease: 'diarrhea',
      subWeapon: 'soap_cannon',
      shield: 'cover_shield',
      icon: '🌟',
      color: '#d97706',
      name: 'พายุกินร้อนช้อนกลาง',
      desc: 'EVO! เกราะฝาชีทอง 4 ลูก + ช็อตกระแทกเชื้อท้องร่วงทั้งวง!'
    },
    evo_influenza: {
      id: 'evo_influenza',
      disease: 'influenza',
      subWeapon: 'hepa_turret',
      shield: 'mask_shield',
      icon: '🌀',
      color: '#e879f9',
      name: 'เกราะไซโคลน N95',
      desc: 'EVO! เกราะหน้ากากทอง 4 ลูก + ลมกรองผลักหวัดรอบทิศ!'
    }
  };

  // 3 Disease-Specific Cure Pickups
  const CURE_ITEMS = {
    paracetamol_cure: {
      id: 'paracetamol_cure',
      disease: 'dengue',
      name: 'พาราฯ & ผ้าเช็ดตัว',
      short: 'พาราฯ',
      icon: '🧊',
      color: '#ef4444',
      healPct: 0.25
    },
    ors_cure: {
      id: 'ors_cure',
      disease: 'diarrhea',
      name: 'ผงเกลือแร่ ORS',
      short: 'ORS',
      icon: '🧂',
      color: '#b45309',
      healPct: 0.30
    },
    flu_care_cure: {
      id: 'flu_care_cure',
      disease: 'influenza',
      name: 'ชุดดูแลหวัด',
      short: 'ดูแลหวัด',
      icon: '🍵',
      color: '#a855f7',
      healPct: 0.25
    }
  };

  // 4 Chapters (3 Disease Worlds + Final School Courtyard)
  const WORLDS = [
    {
      id: 1, name: 'สวนมรณะยุงลาย', disease: 'dengue', icon: '🦟',
      bg1: '#4d8b3e', bg2: '#427b35', tileBevel: '#63a84f', tileEdge: '#2f5c25',
      wallTop: '#7c8c9c', wallFront: '#4b5968', wallDark: '#2c3540',
      accent: '#ef4444', glow: 'rgba(248, 113, 113, 0.16)',
      trapHint: 'ระวังขวดแอสไพรินสีแดง! ติดไข้เลือดออกให้เก็บ พาราฯ & ผ้าเช็ดตัว',
      bossId: 'boss_dengue', enemies: ['mosquito', 'larva', 'red_drop']
    },
    {
      id: 2, name: 'ตลาดแดดเดือด', disease: 'diarrhea', icon: '🪰',
      bg1: '#b88a52', bg2: '#a47741', tileBevel: '#d4a66c', tileEdge: '#734d22',
      wallTop: '#9a6338', wallFront: '#6e4221', wallDark: '#42240f',
      accent: '#b45309', glow: 'rgba(217, 119, 6, 0.18)',
      trapHint: 'ระวังน้ำดิบสีน้ำตาล! ติดท้องร่วงต้องเก็บ ผงเกลือแร่ ORS',
      bossId: 'boss_diarrhea', enemies: ['fly', 'germ', 'dirty_drop']
    },
    {
      id: 3, name: 'งานวัดพายุหวัด', disease: 'influenza', icon: '🤧',
      bg1: '#4c386e', bg2: '#3e2d5c', tileBevel: '#644c8f', tileEdge: '#271b3d',
      wallTop: '#735796', wallFront: '#4a3566', wallDark: '#281b3b',
      accent: '#a855f7', glow: 'rgba(192, 132, 252, 0.18)',
      trapHint: 'ห้ามเก็บยาปฏิชีวนะ! ติดไข้หวัดใหญ่ให้เก็บ ชุดดูแลหวัด',
      bossId: 'boss_flu', enemies: ['flu_cloud', 'sneeze_imp', 'superbug']
    },
    {
      id: 4, name: 'โรงเรียนปลอดโรค', disease: 'mixed', icon: '🏫',
      bg1: '#4c6d91', bg2: '#3f5d7d', tileBevel: '#678cb5', tileEdge: '#273c54',
      wallTop: '#7c8da3', wallFront: '#4e5f75', wallDark: '#263242',
      accent: '#facc15', glow: 'rgba(250, 204, 21, 0.16)',
      trapHint: 'รวม 3 โรคบุกโรงเรียน! สลับอาวุธเสริม + เกราะ + ยาให้ตรงโรค!',
      bossId: 'boss_apex', enemies: ['mosquito', 'fly', 'flu_cloud', 'larva', 'germ', 'sneeze_imp', 'dirty_drop', 'red_drop']
    }
  ];

  // 8 Archero Room Layouts on 9 x 15 grid (rows 12..14 clear for hero bottom spawn, rows 0..1 cols 3..5 clear for Northern Gate)
  const ROOM_LAYOUTS = [
    {
      id: 'twin_pillars',
      obstacles: [
        { c: 1, r: 4, w: 2, h: 2, kind: 'solid' },
        { c: 6, r: 4, w: 2, h: 2, kind: 'solid' },
        { c: 1, r: 9, w: 2, h: 1, kind: 'solid' },
        { c: 6, r: 9, w: 2, h: 1, kind: 'solid' }
      ],
      spawns: [[4, 2], [2, 2], [6, 2], [4, 4], [4, 6], [1, 7], [7, 7], [4, 8]]
    },
    {
      id: 'center_cross',
      obstacles: [
        { c: 4, r: 5, w: 1, h: 3, kind: 'solid' },
        { c: 3, r: 6, w: 3, h: 1, kind: 'solid' }
      ],
      spawns: [[1, 2], [7, 2], [4, 2], [2, 4], [6, 4], [1, 6], [7, 6], [2, 8]]
    },
    {
      id: 'water_moat',
      obstacles: [
        { c: 2, r: 6, w: 5, h: 2, kind: 'low' },
        { c: 1, r: 3, w: 1, h: 2, kind: 'solid' },
        { c: 7, r: 3, w: 1, h: 2, kind: 'solid' }
      ],
      spawns: [[4, 2], [2, 2], [6, 2], [3, 4], [5, 4], [0, 5], [8, 5], [4, 3]]
    },
    {
      id: 'zigzag_cover',
      obstacles: [
        { c: 1, r: 4, w: 4, h: 1, kind: 'solid' },
        { c: 4, r: 8, w: 4, h: 1, kind: 'solid' }
      ],
      spawns: [[2, 2], [6, 2], [7, 4], [2, 6], [5, 6], [7, 6], [1, 8], [3, 2]]
    },
    {
      id: 'four_corners',
      obstacles: [
        { c: 1, r: 3, w: 2, h: 2, kind: 'solid' },
        { c: 6, r: 3, w: 2, h: 2, kind: 'solid' },
        { c: 1, r: 8, w: 2, h: 2, kind: 'solid' },
        { c: 6, r: 8, w: 2, h: 2, kind: 'solid' }
      ],
      spawns: [[4, 2], [0, 5], [8, 5], [4, 5], [3, 2], [5, 2], [4, 7], [4, 9]]
    },
    {
      id: 'shooting_gallery',
      obstacles: [
        { c: 1, r: 5, w: 2, h: 3, kind: 'low' },
        { c: 6, r: 5, w: 2, h: 3, kind: 'low' },
        { c: 4, r: 4, w: 1, h: 2, kind: 'solid' }
      ],
      spawns: [[1, 2], [4, 2], [7, 2], [2, 3], [6, 3], [0, 6], [8, 6], [4, 7]]
    },
    {
      id: 'boss_arena',
      bossOnly: true,
      obstacles: [
        { c: 1, r: 5, w: 1, h: 2, kind: 'solid' },
        { c: 7, r: 5, w: 1, h: 2, kind: 'solid' }
      ],
      spawns: [[2, 3], [6, 3], [4, 2], [1, 8], [7, 8]]
    },
    {
      id: 'angel_room',
      angelOnly: true,
      obstacles: [],
      spawns: []
    }
  ];

  // 12 Campaign Stages (4 Worlds x 3 Stages) — Archero Room-by-Room!
  const STAGES = [];
  WORLDS.forEach((w) => {
    for (let s = 1; s <= 3; s++) {
      const idx = (w.id - 1) * 3 + s;
      STAGES.push({
        index: idx,
        worldId: w.id,
        stageNum: s,
        code: `${w.id}-${s}`,
        name: `${w.name} ${w.id}-${s}`,
        rooms: s === 3 ? 6 : 5,
        angelRoom: s === 3 ? 5 : 4,
        enemyCountBase: 4 + Math.floor(idx / 2),
        hasBoss: s === 3,
        bossId: s === 3 ? w.bossId : null,
        goldReward: 60 + idx * 16,
        gemReward: s === 3 ? 32 + w.id * 5 : 14 + w.id * 3,
        enemyMult: 1 + (idx - 1) * 0.18
      });
    }
  });

  // 9 Enemies (3 per disease — Diarrhea uses BROWN #a16207 / #92400e / #78350f)
  const ENEMIES = {
    mosquito: { id: 'mosquito', name: 'ยุงลายซิ่ง', icon: '🦟', hp: 32, speed: 94, dmg: 10, xp: 12, radius: 13, color: '#ef4444', disease: 'dengue', flying: true },
    larva: { id: 'larva', name: 'ลูกน้ำจอมกวน', icon: '🐛', hp: 26, speed: 68, dmg: 8, xp: 10, radius: 11, color: '#f87171', disease: 'dengue' },
    red_drop: { id: 'red_drop', name: 'ยุงลายคลั่ง', icon: '💢', hp: 52, speed: 110, dmg: 13, xp: 18, radius: 14, color: '#dc2626', disease: 'dengue', flying: true },

    fly: { id: 'fly', name: 'แมลงวันแตกตัว', icon: '🪰', hp: 42, speed: 80, dmg: 11, xp: 15, radius: 14, color: '#a16207', disease: 'diarrhea', splitter: true, flying: true },
    germ: { id: 'germ', name: 'เชื้อแบคทีเรียท้องร่วง', icon: '🦠', hp: 22, speed: 104, dmg: 8, xp: 9, radius: 10, color: '#92400e', disease: 'diarrhea' },
    dirty_drop: { id: 'dirty_drop', name: 'สไลม์อาหารบูด', icon: '💩', hp: 58, speed: 70, dmg: 13, xp: 18, radius: 15, color: '#78350f', disease: 'diarrhea' },

    flu_cloud: { id: 'flu_cloud', name: 'เมฆละอองหวัด', icon: '🤧', hp: 48, speed: 84, dmg: 12, xp: 16, radius: 15, color: '#a855f7', disease: 'influenza', viral: true },
    sneeze_imp: { id: 'sneeze_imp', name: 'ภูตไอจาม', icon: '💨', hp: 44, speed: 68, dmg: 11, xp: 18, radius: 14, color: '#c084fc', disease: 'influenza', viral: true, shooter: true },
    superbug: { id: 'superbug', name: 'ซูเปอร์บั๊กดื้อยา', icon: '👾', hp: 112, speed: 64, dmg: 17, xp: 28, radius: 18, color: '#7e22ce', disease: 'influenza', armor: 0.35 }
  };

  // 4 Bosses
  const BOSSES = {
    boss_dengue: { id: 'boss_dengue', name: 'ราชินียุงลาย', icon: '🦟', hp: 640, speed: 72, dmg: 20, radius: 34, color: '#ef4444', disease: 'dengue' },
    boss_diarrhea: { id: 'boss_diarrhea', name: 'พญาแมลงวันทอง', icon: '🪰', hp: 920, speed: 66, dmg: 22, radius: 36, color: '#b45309', disease: 'diarrhea' },
    boss_flu: { id: 'boss_flu', name: 'ราชาพายุหวัด', icon: '🤧', hp: 1280, speed: 66, dmg: 24, radius: 38, color: '#a855f7', disease: 'influenza' },
    boss_apex: { id: 'boss_apex', name: 'จอมมาร 3 โรคระบาด', icon: '👑', hp: 2050, speed: 68, dmg: 28, radius: 42, color: '#f59e0b', disease: 'mixed' }
  };

  // 13 Bio-Dex Entries (9 Enemies + 4 Bosses)
  const BIODEX = [
    { id: 'mosquito', name: 'ยุงลายซิ่ง', icon: '🦟', disease: 'dengue', tip: 'คว่ำกะลา ใส่ทรายอะเบท นอนกางมุ้ง และห้ามกินแอสไพริน' },
    { id: 'larva', name: 'ลูกน้ำจอมกวน', icon: '🐛', disease: 'dengue', tip: 'เปลี่ยนน้ำแจกันทุก 7 วัน ตัดวงจรลูกน้ำก่อนโตเป็นยุง' },
    { id: 'red_drop', name: 'ยุงลายคลั่ง', icon: '💢', disease: 'dengue', tip: 'ยุงลายออกหากินเช้า-พลบค่ำ ทายากันยุง & ใช้พาราฯ เมื่อไข้สูง' },
    { id: 'fly', name: 'แมลงวันแตกตัว', icon: '🪰', disease: 'diarrhea', tip: 'ใช้ฝาชีครอบอาหาร เก็บขยะมิดชิด ลดพาหะอุจจาระร่วง' },
    { id: 'germ', name: 'เชื้อแบคทีเรียท้องร่วง', icon: '🦠', disease: 'diarrhea', tip: 'ล้างมือฟอกสบู่ 7 ขั้นตอนก่อนกินอาหาร และใช้ช้อนกลางเสมอ' },
    { id: 'dirty_drop', name: 'สไลม์อาหารบูด', icon: '💩', disease: 'diarrhea', tip: 'กินอาหารปรุงสุกใหม่ ดื่มน้ำต้มสุก จิบ ORS เมื่อท้องร่วง' },
    { id: 'flu_cloud', name: 'เมฆละอองหวัด', icon: '🤧', disease: 'influenza', tip: 'สวมหน้ากากอนามัยในที่แออัด และเว้นระยะห่าง 2 เมตร' },
    { id: 'sneeze_imp', name: 'ภูตไอจาม', icon: '💨', disease: 'influenza', tip: 'ไอจามปิดปากด้วยข้อพับแขน ใช้เกราะหน้ากากสลายละอองฝอย' },
    { id: 'superbug', name: 'ซูเปอร์บั๊กดื้อยา', icon: '👾', disease: 'influenza', tip: 'ไข้หวัดเกิดจากไวรัส ห้ามใช้ยาปฏิชีวนะเพราะทำให้ดื้อยา' },
    { id: 'boss_dengue', name: 'ราชินียุงลาย', icon: '👑', disease: 'dengue', tip: 'บอสไข้เลือดออก: แพ้ไม้ตียุงช็อต & เกราะมุ้ง รักษาด้วยพาราฯ' },
    { id: 'boss_diarrhea', name: 'พญาแมลงวันทอง', icon: '👑', disease: 'diarrhea', tip: 'บอสอุจจาระร่วง: แพ้ปืนฟองสบู่ & เกราะฝาชี รักษาด้วย ORS' },
    { id: 'boss_flu', name: 'ราชาพายุหวัด', icon: '👑', disease: 'influenza', tip: 'บอสไข้หวัดใหญ่: แพ้ปืน HEPA & เกราะหน้ากาก รักษาด้วยชุดดูแลหวัด' },
    { id: 'boss_apex', name: 'จอมมาร 3 โรคระบาด', icon: '👑', disease: 'mixed', tip: 'บอสใหญ่: ใช้ธนูหลัก + อาวุธเสริม + เกราะทั้ง 3 โรครวมพลัง!' }
  ];

  const TALENTS = [
    { id: 'maxHp', name: 'เลือดสูงสุด', icon: '❤️', baseCost: 40, perLv: '+18 HP', max: 10 },
    { id: 'attack', name: 'พลังโจมตี', icon: '⚔️', baseCost: 45, perLv: '+10% DMG', max: 10 },
    { id: 'speed', name: 'ความเร็ววิ่ง', icon: '💨', baseCost: 40, perLv: '+5% SPD', max: 10 },
    { id: 'magnet', name: 'แม่เหล็กดูด XP', icon: '🧲', baseCost: 35, perLv: '+18px', max: 10 },
    { id: 'crit', name: 'โอกาสคริติคอล', icon: '✨', baseCost: 50, perLv: '+5% CRIT', max: 10 },
    { id: 'armor', name: 'เกราะกันเชื้อ', icon: '🛡️', baseCost: 50, perLv: '+4% DEF', max: 10 },
    { id: 'goldGain', name: 'โบนัสเหรียญ', icon: '💰', baseCost: 45, perLv: '+12% Gold', max: 10 },
    { id: 'reroll', name: 'สิทธิ์สุ่มสกิลใหม่', icon: '🎲', baseCost: 60, perLv: '+1 Reroll', max: 5 }
  ];

  const PETS = [
    { id: 'dog_vhv', name: 'น้องหมา อสม.', icon: '🐶', rarity: 'Common', color: '#38bdf8', desc: 'ช่วยเก็บเพชร XP ระยะไกลให้อัตโนมัติ' },
    { id: 'ors_drone', name: 'โดรน ORS', icon: '🤖', rarity: 'Rare', color: '#b45309', desc: 'ฟื้นเลือดฮีโร่ +8 HP ทุก 6 วินาที' },
    { id: 'soap_bot', name: 'หุ่นฟองสบู่', icon: '🫧', rarity: 'Rare', color: '#d97706', desc: 'ช่วยยิงฟองสบู่ชะลอศัตรูใกล้ตัว' },
    { id: 'mask_cat', name: 'แมวหน้ากาก', icon: '🐱', rarity: 'Epic', color: '#a855f7', desc: 'ปล่อยคลื่นลมผลักศัตรูกระเด็นทุก 4.2 วิ' },
    { id: 'zap_owl', name: 'นกฮูกสายฟ้า', icon: '🦉', rarity: 'Epic', color: '#ef4444', desc: 'ยิงสายฟ้าเล็งบอสและมอนเลือดเยอะสุด' },
    { id: 'para_bird', name: 'นกพาราฯ ผู้พิทักษ์', icon: '🕊️', rarity: 'Legendary', color: '#f87171', desc: 'ลดเวลาติดพิษทุกโรค 50% & ยิงแสงรักษา' }
  ];

  const SKINS = [
    { id: 'vhv_blue', name: 'ชุด อสม. ฟ้าสด', icon: '🧑‍⚕️', primary: '#0ea5e9', visor: '#bae6fd', cape: '#0369a1', trim: '#facc15', helmet: '#e0f2fe', rarity: 'Starter' },
    { id: 'medic_mint', name: 'แพทย์ภาคสนามมิ้นต์', icon: '🦸', primary: '#10b981', visor: '#a7f3d0', cape: '#047857', trim: '#fef08a', helmet: '#ecfdf5', rarity: 'Rare' },
    { id: 'cyber_amber', name: 'ฮันเตอร์เกราะทอง', icon: '🤖', primary: '#f59e0b', visor: '#fef08a', cape: '#b91c1c', trim: '#fde047', helmet: '#fef3c7', rarity: 'Epic' },
    { id: 'royal_violet', name: 'ผู้พิทักษ์ไวโอเล็ต', icon: '🧙', primary: '#9333ea', visor: '#f5d0fe', cape: '#581c87', trim: '#fbbf24', helmet: '#f3e8ff', rarity: 'Legendary' }
  ];

  const VAULT_QUIZZES = [
    { q: 'เป็นไข้เลือดออก "ห้าม" กินยาใดเด็ดขาด?', choices: ['พาราเซตามอล', 'แอสไพริน / ไอบูโพรเฟน', 'ผงเกลือแร่ ORS'], ans: 1 },
    { q: 'เมื่อติดไข้เลือดออกมีไข้สูง ควรใช้ยาใดลดไข้?', choices: ['พาราเซตามอล & เช็ดตัว', 'แอสไพริน', 'ยาปฏิชีวนะ'], ans: 0 },
    { q: 'ข้อใดคือมาตรการตัดวงจรลูกน้ำยุงลาย?', choices: ['คว่ำกะลา & ใส่ทรายอะเบท', 'เปิดประตูหน้าต่างตอนเย็น', 'เก็บน้ำฝนไม่ปิดฝา'], ans: 0 },
    { q: 'ยุงลายออกหากินชุกชุมช่วงเวลาใด?', choices: ['เที่ยงคืน', 'เช้าและพลบค่ำ', 'ตอนฝนตกหนัก'], ans: 1 },
    { q: 'เกราะป้องกันใดตรงกับโรคไข้เลือดออกที่สุด?', choices: ['มุ้ง & สเปรย์กันยุง', 'หน้ากากอนามัย', 'ฝาชีครอบอาหาร'], ans: 0 },
    { q: 'ท้องร่วงเฉียบพลันต้องรีบดื่มอะไรเป็นอันดับแรก?', choices: ['ผงเกลือแร่ ORS + น้ำต้มสุก', 'น้ำอัดลม', 'งดดื่มน้ำ'], ans: 0 },
    { q: 'ก่อนรับประทานอาหารควรทำสิ่งใดเพื่อป้องกันอุจจาระร่วง?', choices: ['ล้างมือฟอกสบู่ 7 ขั้นตอน', 'เช็ดมือกับเสื้อ', 'เป่ามือให้แห้ง'], ans: 0 },
    { q: 'ควรดื่มน้ำจากแหล่งธรรมชาติอย่างไรให้ปลอดภัย?', choices: ['ดื่มสดได้เลย', 'ต้มให้เดือดสนิทก่อนดื่ม', 'กรองด้วยผ้าขาว'], ans: 1 },
    { q: 'อุปกรณ์ใดช่วยกันแมลงวันตอมอาหารลดโรคอุจจาระร่วง?', choices: ['ฝาชี & ช้อนกลาง', 'มุ้งกันยุง', 'หน้ากาก N95'], ans: 0 },
    { q: 'เกราะป้องกันอุจจาระร่วง (สีน้ำตาล) ชนะทางเชื้อใด?', choices: ['ยุงลาย', 'แมลงวัน & แบคทีเรียท้องร่วง', 'เมฆละอองหวัด'], ans: 1 },
    { q: 'ไข้หวัดใหญ่เกิดจากเชื้อไวรัส ควรใช้ยาปฏิชีวนะไหม?', choices: ['ควรกินทันที', 'ไม่ช่วยและเสี่ยงเชื้อดื้อยา', 'กินคู่แอสไพริน'], ans: 1 },
    { q: 'เดินเข้าโรงเรียนหรือตลาดนัดคนแออัดป้องกันไข้หวัดใหญ่อย่างไร?', choices: ['สวมหน้ากากอนามัย & เว้นระยะ', 'ใส่ทรายอะเบท', 'ใช้ช้อนกลางอย่างเดียว'], ans: 0 },
    { q: 'เมื่อติดไข้หวัดใหญ่ควรดูแลตัวเองอย่างไร?', choices: ['พักผ่อน ดื่มน้ำอุ่น & กินยาลดไข้ตามอาการ', 'กินยาปฏิชีวนะเถื่อน', 'กินแอสไพริน'], ans: 0 },
    { q: 'เวลาไอหรือจามควรป้องกันไม่ให้เชื้อแพร่กระจายอย่างไร?', choices: ['ปิดปากด้วยข้อพับแขนหรือทิชชู่', 'จามใส่มือแล้วจับของเล่น', 'วิ่งหนีเพื่อน'], ans: 0 },
    { q: 'ถ้าติดอุจจาระร่วงแล้วเก็บพาราเซตามอลแทน ORS จะเกิดอะไรขึ้น?', choices: ['หายทันที', 'รักษาไม่ตรงโรค ยังท้องร่วงอยู่', 'กันยุงลายได้'], ans: 1 }
  ];

  window.BioData = {
    ROOM_COLS,
    ROOM_ROWS,
    TILE_SIZE,
    ROOM_W,
    ROOM_H,
    WALL_SIDE,
    WALL_TOP,
    WALL_BOT,
    WORLD_SIZE,
    ROOM_LAYOUTS,
    DISEASES,
    MAIN_UPGRADES,
    SUB_WEAPONS,
    ORBIT_SHIELDS,
    EVOS,
    CURE_ITEMS,
    WORLDS,
    STAGES,
    ENEMIES,
    BOSSES,
    BIODEX,
    TALENTS,
    PETS,
    SKINS,
    VAULT_QUIZZES
  };
})();
