"use strict";

const WIDTH = 10800, HEIGHT = 7200;
const CORNERS = [1, 3, 7, 9];
const ISLANDS = [
  [1420,1180,126], [2780,1820,126], [5380,1340,126], [8940,1260,126],
  [1980,3580,126], [5400,3560,108], [6460,4140,126], [8420,3260,126],
  [9380,4180,126], [1660,5920,126], [5380,5860,126], [8940,5880,126]
];
const BUOYS = [[760,620], [5400,540], [10040,620], [620,3600], [4340,3040],
  [10180,3600], [760,6580], [5400,6660], [10040,6580]];
const ARMOR_MAX_BY_TIER = [0, 70, 110, 165, 230, 320, 430];
const ARMOR_DECAY_BY_GAP = [0, 4/5, 3/4, 1/2, 1/3, 1/5];
const REWARD = { ghost: 3800, ironclad: 2400, raider: 1200, pirate: 850, merchant: 450 };
const { round, hypot, cos, sin, atan2 } = Math;
const pick = list => list[Math.floor(Math.random() * list.length)];
const draw = list => list.splice(Math.floor(Math.random() * list.length), 1)[0];
const angle2 = a => round(a * 100) / 100;
const distance = (a, b) => hypot(a.x - b.x, a.y - b.y);

function clamp(value, min, max, fallback = min) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

function sectorAt(x, y) {
  return 7 + Math.min(2, Math.floor(x / 3600)) - 3 * Math.min(2, Math.floor(y / 2400));
}

const sectors = Array.from({ length: 9 }, (_, i) => {
  const n = i + 1, x = (i % 3) * 3600, y = (2 - Math.floor(i / 3)) * 2400;
  return { n, x, y, danger: n === 5 ? 3 : n % 2 ? 0 : 2,
    tiers: n === 5 ? [5, 5, 6, 6] : n % 2 ? [1, 2] : [3, 4] };
});

function inSector(s, x, y, pad) {
  return x >= s.x + pad && x <= s.x + 3600 - pad && y >= s.y + pad && y <= s.y + 2400 - pad;
}

function openWater(x, y, pad) {
  return ISLANDS.every(([ix, iy, r]) => (ix-x)**2 + (iy-y)**2 >= (r+pad)**2);
}

function waypoint(s, boss = false) {
  // 随机尝试后改用网格搜索，避免退化随机源导致死循环。
  for (let i = 0; i < 47; i++) {
    const x = s.x + (i < 32 ? 300 + round(Math.random() * 3000) : 500 + ((i-32) % 5) * 650);
    const y = s.y + (i < 32 ? 300 + round(Math.random() * 1800) : 450 + Math.floor((i-32) / 5) * 750);
    if (openWater(x, y, boss ? 280 : 100) &&
        BUOYS.every(([bx, by]) => hypot(bx-x, by-y) >= (boss ? 520 : 180))) return { x, y };
  }
  throw new Error("No navigable water in sector " + s.n);
}

function resolveArmorDamage(raw, armorTier, armorHp, ammoTier = 1) {
  if (armorHp <= 0) return { hpDmg: Math.max(1, round(raw)), armorDmg: 0, newArmorHp: 0, shattered: false };
  const gap = armorTier - Math.max(1, round(ammoTier || 1));
  const mult = gap > 0 ? ARMOR_DECAY_BY_GAP[Math.min(5, gap)] : gap === 0 ? 1 : gap === -1 ? 1.15 : 1.30;
  const armorDmg = Math.max(1, round(raw * mult));
  const newArmorHp = Math.max(0, armorHp - armorDmg);
  const shattered = newArmorHp === 0;
  const flesh = ammoTier >= 7 ? 1 : gap === 0 ? 0.85 : gap === -1 ? 0.95 : 1;
  const hpDmg = gap <= 0 ? Math.max(1, round(raw * flesh))
    : shattered ? round(raw * ((armorDmg - armorHp) / armorDmg)) : 0;
  return { hpDmg, armorDmg, newArmorHp, shattered };
}

// 与 config.js 的武器射程、冷却及阶位一致。
const weapons = {
  mod_swivel: ["铁制回旋小炮", 360, 720, 1], mod_musket_rack: ["燧发齐射枪架", 310, 960, 1],
  mod_culverin: ["铸铁长管蛇炮", 520, 1180, 2], mod_chain_shot: ["铁链破帆双子炮", 410, 1280, 2],
  mod_cannon: ["铜制侧舷炮", 430, 1050, 2], mod_carronade: ["短管重击臼炮", 320, 1550, 3],
  mod_scatter: ["三管葡萄炮", 290, 1250, 3], mod_twin_brass: ["双联青铜速射炮", 440, 880, 3],
  mod_harpoon: ["夺宝鱼叉炮", 440, 1650, 3], mod_freezer: ["寒晶冰霜重炮", 460, 1320, 4],
  mod_flamethrower: ["希腊火龙炎炮", 350, 1400, 4], mod_mortar: ["重型迫击炮", 540, 2250, 4],
  mod_trident: ["海神三叉戟雷炮", 470, 1480, 5], mod_soul_cannon: ["幽灵青焰噬魂魔炮", 470, 1250, 5]
};
const mods = { mod_lantern: 2, mod_repair: 2, mod_powder: 2, mod_smoke_gen: 2, mod_sail: 3,
  mod_armor: 3, mod_spyglass: 4, mod_bell: 4, mod_aegis_shield: 5, mod_overclock_turbine: 5 };
const loadouts = [null,
  [["swivel", "musket_rack"], [], ["lantern", "repair"]],
  [["culverin", "chain_shot", "cannon"], [], ["powder", "repair", "smoke_gen"]],
  [["carronade", "scatter", "twin_brass", "harpoon"], ["swivel"], ["sail", "armor", "powder"]],
  [["freezer", "flamethrower", "mortar"], ["carronade", "twin_brass"], ["armor", "powder", "spyglass"]],
  [["trident", "flamethrower", "mortar"], ["freezer", "mortar"], ["aegis_shield", "spyglass", "powder"]],
  [["soul_cannon", "trident"], ["mortar", "flamethrower"], ["aegis_shield", "overclock_turbine"]]
];

function makeShip(uid, home, tier, now, pos, interceptor) {
  const role = tier >= 5 ? "ghost" : tier === 4 ? "ironclad" : tier === 3 ? pick(["raider", "pirate"])
    : !interceptor && Math.random() < 0.35 ? "merchant" : "pirate";
  const merchant = role === "merchant";
  const shipId = [null, "ship_skiff", merchant ? "ship_sloop" : "ship_pirate",
    role === "raider" ? "ship_raider" : pick(["ship_clipper", "ship_pirate"]),
    pick(["ship_ironclad", "ship_frigate"]), pick(["ship_ghost", "ship_galleon"]),
    pick(["ship_leviathan", "ship_ghost"])][tier];
  const name = [null, merchant ? "轻型商帆艇" : "近海劫掠艇", merchant ? "武装商队船" : "绿甲海盗船",
    role === "raider" ? "蓝甲突击快艇" : "精锐海盗巡洋舰", "紫甲重装猎舰", "金甲核心幽灵舰", "红甲龙渊终极战列舰"][tier];
  const [main, secondary, gear] = loadouts[tier];
  const loadoutWeapons = [main, secondary].filter(pool => pool.length).map(pool => "mod_" + pick(pool));
  const mod = "mod_" + pick(gear);
  const maxHp = round([0,115,185,300,450,660,920][tier] * (merchant ? 0.92 : 1)) + (mod === "mod_armor" ? 55 : 0);
  const maxArmorHp = ARMOR_MAX_BY_TIER[tier] + (mod === "mod_armor" ? 45 : 0);
  const speed = [0,132,148,178,196,182,164][tier] + (["mod_sail", "mod_overclock_turbine"].includes(mod) ? 18 : 0);
  return {
    uid, shipId, role, name: interceptor ? `[${home.n}区]撤离拦截舰` : name,
    faction: merchant ? "neutral" : "hostile", armorTier: tier, homeSectorNum: home.n, danger: home.danger,
    loadoutWeapons, loadoutMods: [mod], ammoId: "ammo_t" + tier, ammoQty: [0,26,28,30,30,10,5][tier],
    weaponLabel: weapons[loadoutWeapons[0]][0].slice(0, 6) + (secondary.length ? "+" : "") + "·" + tier + "级弹",
    maxWeaponRange: Math.max(340, ...loadoutWeapons.map(id => weapons[id][1])),
    ...pos, vx: 0, vy: 0, angle: 0, hp: maxHp, maxHp, armorHp: maxArmorHp, maxArmorHp,
    speed: speed * (merchant ? 0.86 : 1), dest: waypoint(home), alerted: !!interceptor,
    readyAt: loadoutWeapons.map((_, i) => now + 450 + i * 350), returnAt: 0,
    isExtractionInterceptor: !!interceptor, interceptorOwner: interceptor, targetId: interceptor,
    chaseAt: now, expiresAt: now + 45000
  };
}

const goods = [null,
  ["coffee", "spice", "rum", "ice"], ["tuna", "silk", "porcelain"],
  ["ambergris", "ambrosia", "star_chart", "goldbar"], ["pearl", "contraband", "cat_idol", "siren_harp"],
  ["mermaid_tear", "dragonscale", "chalice", "whale_crystal", "phoenix_feather", "relic"],
  ["chest", "royal_crown", "atlantis_astrolabe", "poseidon_statue", "dragon_amber", "golden_flagship"]
];
const FILTER_ID = "good_seawater_filter";
function cargo(sector, kind) {
  const core = sector === 5, boss = kind === "boss", island = kind === "island";
  const danger = sectors[sector-1].danger;
  const items = [];
  const redRate = core ? 0.10 : 0.05;
  for (let i = 0; i < (boss ? 6 : 4); i++) {
    const r = Math.random();
    let tier = 1;
    if (r < redRate) tier = 6;
    else if (r < redRate + (core ? 0.18 : 0.12)) tier = 5;
    else if (boss || (island && core)) tier = r < 0.62 ? 4 : 3;
    else if (danger) tier = r < 0.48 ? 4 : r < 0.84 ? 3 : 2;
    else tier = r < 0.22 ? 4 : r < 0.50 ? 3 : r < 0.78 ? 2 : 1;
    let id = "good_" + pick(goods[tier]);
    if (tier === 6) {
      const roll = Math.random();
      if (core && (boss || island) && roll < (boss ? 0.40 : 0.38)) id = FILTER_ID;
      else if (core && roll < (island ? 0.50 : 0.52)) id = "good_ocean_tear";
    }
    items.push({ id, tier, kind: "loot" });
  }
  if (boss && core && !items.some(it => it.id === FILTER_ID) && Math.random() < 0.55) {
    items.push({ id: FILTER_ID, tier: 6, kind: "loot" });
  }
  return items;
}

const bossNames = {
  monster_kraken: "深海海盗章鱼王", monster_lavaturtle: "熔岩火山海龙龟",
  monster_whale_phantom: "幽灵星海巨鲸王", monster_frostcrab: "极冰水晶巨蟹王", monster_serpent: "翡翠海龙王"
};

function makeBoss(id, sectorNum, now) {
  const { x, y } = waypoint(sectors[sectorNum-1], true);
  const core = sectorNum === 5, maxHp = core ? 1800 : 1150 + Math.floor(Math.random() * 251);
  const maxArmorHp = core ? 950 : 650;
  return { id, name: bossNames[id], sectorNum, armorTier: core ? 6 : 5, maxHp, hp: maxHp,
    maxArmorHp, armorHp: maxArmorHp, homeX: x, homeY: y, x, y, vx: 0, vy: 0,
    dead: false, enraged: false, readyAt: now + 1560, phase: Math.random() * 10, contributors: new Map() };
}

function bossAttack(b, p, now) {
  const enraged = b.enraged, ammoTier = b.armorTier;
  const angle = atan2(p.y - b.y, p.x - b.x), projectiles = [], telegraphs = [];
  function volley(kind, offsets, offset, speed, dmg, range, radius) {
    for (const a of offsets) {
      const dir = angle + a;
      projectiles.push({ from: "enemy", kind, x: round(b.x + cos(dir)*offset), y: round(b.y + sin(dir)*offset),
        vx: round(cos(dir)*speed), vy: round(sin(dir)*speed), ammoTier, dmg: round(dmg*1.35),
        range, traveled: 0, radius, angle: angle2(dir), ...(kind === "frost_shard" && { slow: 0.42 }) });
    }
  }
  function warn(kind, lead, radius, fuse, dmg, spread = 0) {
    telegraphs.push({ kind, x: round(p.x + p.vx*lead + (Math.random()-0.5)*spread),
      y: round(p.y + p.vy*lead + (Math.random()-0.5)*spread), radius, age: 0, fuse,
      eruptAge: 0, erupted: false, ammoTier, dmg: round(dmg*1.35) });
  }
  let cooldown;
  switch (b.id) {
    case "monster_kraken":
      cooldown = enraged ? 2.4 : 3.1;
      for (let k = 0; k < (enraged ? 3 : 2); k++) {
        warn("tentacle", 0.32 + k*0.34, 66, enraged ? 0.92 : 1.05, enraged ? 30 : 26, k ? 115 : 0);
      }
      break;
    case "monster_frostcrab":
      cooldown = enraged ? 2.25 : 2.95;
      volley("frost_shard", enraged ? [-0.5,-0.3,-0.1,0.1,0.3,0.5] : [-0.36,-0.12,0.12,0.36],
        42, enraged ? 375 : 335, enraged ? 24 : 19, 520, 11);
      warn("frost_ring", 0.4, 78, enraged ? 0.95 : 1.15, enraged ? 30 : 24);
      break;
    case "monster_whale_phantom":
      cooldown = enraged ? 2.1 : 2.85;
      volley("ghost_orb", enraged ? [-0.46,-0.23,0,0.23,0.46] : [-0.3,0,0.3],
        48, enraged ? 350 : 300, enraged ? 25 : 20, 540, 12);
      warn("maelstrom", 0.35, 86, enraged ? 0.92 : 1.15, enraged ? 30 : 24);
      break;
    case "monster_lavaturtle":
      cooldown = enraged ? 2.2 : 2.95;
      volley("flame_bolt", enraged ? [-0.45,-0.22,0,0.22,0.45] : [-0.28,0,0.28],
        44, enraged ? 370 : 325, enraged ? 26 : 21, 520, 12);
      warn("magma_ring", 0.35, 80, enraged ? 0.98 : 1.15, enraged ? 34 : 28);
      if (enraged) warn("magma_ring", 0.65, 80, 0.98, 34);
      break;
    case "monster_serpent":
      cooldown = enraged ? 2.15 : 2.8;
      volley("ghost_orb", enraged ? [-0.46,-0.23,0,0.23,0.46] : [-0.26,0,0.26],
        40, enraged ? 385 : 355, enraged ? 25 : 22, 540, 11);
      warn("lightning", 0.5, 74, enraged ? 0.98 : 1.15, enraged ? 34 : 30);
      break;
  }
  b.readyAt = now + cooldown * 780;
  return { entityKind: "boss", entityId: b.id, x: round(b.x), y: round(b.y), angle: angle2(angle),
    enraged, armorTier: ammoTier, projectiles, telegraphs };
}

function motion(e) {
  return { x: round(e.x), y: round(e.y), vx: round(e.vx), vy: round(e.vy), hp: e.hp, armorHp: e.armorHp };
}

function bossSnapshot(b, now, full) {
  const { id, name, sectorNum, armorTier, maxHp, maxArmorHp, homeX, homeY, dead, enraged } = b;
  return { id, ...motion(b), dead, enraged, respawnSec: dead ? Math.max(0, Math.ceil((b.respawnAt-now)/1000)) : 0,
    ...(full && { name, sectorNum, armorTier, maxHp, maxArmorHp, homeX, homeY }) };
}

function shipSnapshot(s, full) {
  const { uid, shipId, role, name, faction, armorTier, homeSectorNum, danger, loadoutWeapons, loadoutMods,
    ammoId, ammoQty, weaponLabel, maxWeaponRange, maxHp, maxArmorHp, alerted } = s;
  return { uid, ...motion(s), angle: angle2(s.angle), alerted, faction,
    ...(full && { shipId, role, name, armorTier, homeSectorNum, danger, loadoutWeapons, loadoutMods,
      ammoId, ammoQty, weaponLabel, maxWeaponRange, maxHp, maxArmorHp }) };
}

function move(e, angle, speed, dt, home, pad) {
  // 优先直行，受阻时尝试沿两侧绕行。速度取实际位移，供客户端插值。
  e.vx = e.vy = 0;
  for (const turn of [0, 0.7, -0.7, 1.45, -1.45, 1.9, -1.9, Math.PI]) {
    const x = e.x + cos(angle + turn) * speed * dt, y = e.y + sin(angle + turn) * speed * dt;
    if (x < 40 || y < 40 || x > WIDTH-40 || y > HEIGHT-40 ||
        !inSector(home, x, y, pad) || !openWater(x, y, e.uid ? 40 : 56)) continue;
    e.vx = (x-e.x)/dt;
    e.vy = (y-e.y)/dt;
    e.x = x;
    e.y = y;
    if (e.uid) e.angle = atan2(e.vy, e.vx);
    break;
  }
}

function wreckLoot(e) {
  const boss = !e.uid, core = e.sectorNum === 5;
  const items = cargo(boss ? e.sectorNum : e.homeSectorNum, boss ? "boss" : "ship");
  let modules, ammo;
  if (!boss) {
    modules = [...e.loadoutWeapons, ...e.loadoutMods];
    ammo = [[e.ammoId, e.armorTier, e.ammoQty]];
  } else if (core) {
    modules = [pick(["mod_soul_cannon", "mod_trident", "mod_flamethrower", "mod_mortar"]),
      pick(["mod_aegis_shield", "mod_overclock_turbine", "mod_spyglass", "mod_bell"])];
    ammo = [["ammo_t6", 6, 18], ["ammo_t5", 5, 24]];
  } else {
    modules = [pick(["mod_freezer", "mod_flamethrower", "mod_mortar"]), pick(["mod_spyglass", "mod_bell"])];
    ammo = [["ammo_t4", 4, 32]];
  }
  for (const id of modules) items.push({ id, kind: "armory", tier: weapons[id]?.[3] || mods[id] });
  for (const [id, tier, qty] of ammo) items.push({ id, tier, qty, kind: "armory" });
  return items;
}

function createWorld({ players, broadcast, sendFrame, storeCrate, nextId, cleanSlot }, start) {
  const bosses = new Map(), ships = new Map(), hitTimes = new Map();
  const ids = Object.keys(bossNames).filter(id => id !== "monster_kraken");
  const mids = [2, 4, 6, 8];
  bosses.set("monster_kraken", makeBoss("monster_kraken", 5, start));
  for (let i = 0; i < 3; i++) {
    const id = draw(ids);
    bosses.set(id, makeBoss(id, draw(mids), start));
  }
  let nextRefill = start, lastStep = start, shipSeq = 0;

  function spawn(home, tier, now, pos = waypoint(home), interceptor) {
    const uid = "ai_" + (++shipSeq);
    ships.set(uid, makeShip(uid, home, tier, now, pos, interceptor));
  }

  function removeShip(uid) {
    ships.delete(uid);
    for (const player of players.values()) {
      for (const view of player.views.values()) {
        if (view.knownShipIds.delete(uid)) view.removed.add(uid);
      }
    }
  }

  function intercept(userId, x, y, sectorNum, now) {
    const home = sectors[sectorNum-1];
    for (const s of ships.values()) {
      if (s.interceptorOwner === userId && s.homeSectorNum === sectorNum && s.expiresAt > now) return;
    }
    const base = Math.random() * Math.PI * 2;
    for (let i = 0; i < (sectorNum === 5 ? 2 : 1); i++) {
      for (let j = 0; j < 32; j++) {
        const a = base + i*Math.PI + j*Math.PI/16;
        // 比脱战线略近，避免浮点舍入让拦截舰刚出现就脱战。
        const pos = { x: x + cos(a)*459, y: y + sin(a)*459 };
        if (!inSector(home, pos.x, pos.y, 60) || !openWater(pos.x, pos.y, 60)) continue;
        spawn(home, pick(home.tiers), now, pos, userId);
        break;
      }
    }
  }

  function maintain(now) {
    for (const b of bosses.values()) {
      if (!b.dead || now < b.respawnAt) continue;
      Object.assign(b, { x: b.homeX, y: b.homeY, hp: b.maxHp, armorHp: b.maxArmorHp,
        dead: false, enraged: false, readyAt: now + 1560, revivedAt: now, burn: null, slowUntil: 0 });
      b.contributors.clear();
      broadcast("sail_pve_boss_respawn", { boss: bossSnapshot(b, now, true) });
      broadcast("sail_sea_event", { kind: "boss_respawn", entityId: b.id, sectorNum: b.sectorNum,
        text: `${b.name} 已在 ${b.sectorNum} 区重生！` });
    }
    for (const s of ships.values()) {
      if (s.isExtractionInterceptor && now >= s.expiresAt) removeShip(s.uid);
    }
    if (now < nextRefill) return;
    nextRefill = now + 11000;
    const missing = sectors.map(home => home.tiers.slice());
    let count = 0;
    for (const s of ships.values()) {
      if (s.isExtractionInterceptor) continue;
      count++;
      const tiers = missing[s.homeSectorNum-1], i = tiers.indexOf(s.armorTier);
      if (i !== -1) tiers.splice(i, 1);
    }
    for (const home of sectors) {
      for (const tier of missing[home.n-1]) {
        if (count >= 24) return;
        spawn(home, tier, now);
        count++;
      }
    }
    for (const [id, times] of hitTimes) if (now - times.at(-1) >= 1000) hitTimes.delete(id);
    for (const b of bosses.values()) {
      for (const [id, at] of b.contributors) if (now-at > 30000) b.contributors.delete(id);
    }
  }
  maintain(start);

  function kill(e, attacker, now) {
    const boss = !e.uid, entityId = e.uid || e.id;
    if (boss) {
      e.dead = true;
      e.enraged = false;
      e.respawnAt = now + 110000;
      e.vx = e.vy = 0;
    } else removeShip(e.uid);
    const x = round(e.x), y = round(e.y), sectorNum = boss ? e.sectorNum : sectorAt(x, y);
    const crate = {
      id: boss ? `bosswreck_${e.id}_${nextId()}` : "aiwreck_" + e.uid,
      isShared: true, isBossDrop: boss, isPlayerWreck: false, x, y, sectorNum,
      grade: boss ? "boss" : e.armorTier >= 4 ? "elite" : "std",
      name: boss ? "👑 " + e.name + "·秘宝残骸" : e.name + "残骸",
      createdAt: now, life: boss ? 240 : 150, slots: wreckLoot(e).map(cleanSlot)
    };
    storeCrate(crate);
    const event = { entityKind: boss ? "boss" : "ship", entityId, name: e.name, x, y, sectorNum,
      killerUserId: attacker.userId, killerName: attacker.username, crateId: crate.id,
      rewardGold: boss ? 35000 : REWARD[e.role] };
    if (boss) {
      event.contributors = [...e.contributors].filter(([, t]) => now-t <= 30000).map(([id]) => id);
    } else event.role = e.role;
    broadcast("sail_pve_killed", event, boss ? {} : { near: e, radius: 1900, always: attacker.userId });
    broadcast("sail_crate_spawn", { crate });
    if (boss) broadcast("sail_sea_event", { ...event, kind: "boss_slain",
      text: `${attacker.username} 在 ${sectorNum} 区击杀了${e.name}！` });
  }

  function damage(e, attacker, now, dmg, ammoTier, p = {}) {
    const boss = !e.uid;
    const hit = resolveArmorDamage(dmg * (boss && ammoTier >= 7 ? 3.2 : 1), e.armorTier, e.armorHp, ammoTier);
    e.hp = Math.max(0, e.hp - hit.hpDmg);
    e.armorHp = hit.newArmorHp;
    const enragedNow = boss && e.hp > 0 && e.hp <= e.maxHp/2 && !e.enraged;
    if (enragedNow) {
      e.enraged = true;
      e.readyAt = Math.min(e.readyAt, now + 650);
    }
    if (boss) e.contributors.set(attacker.userId, now);
    else e.faction = "hostile";
    broadcast("sail_pve_hit_fx", {
      entityKind: boss ? "boss" : "ship", entityId: e.uid || e.id, attackerId: attacker.userId,
      hx: round(clamp(p.hx, 0, WIDTH, e.x)), hy: round(clamp(p.hy, 0, HEIGHT, e.y)),
      hpDmg: hit.hpDmg, armorDmg: hit.armorDmg, shattered: hit.shattered, isCrit: !!p.isCrit,
      ammoTier, hp: e.hp, armorHp: e.armorHp, enragedNow, faction: e.faction || "hostile"
    }, { near: e, radius: 1900, always: attacker.userId, volatile: true });
    if (!e.hp) kill(e, attacker, now);
  }

  function hit(attacker, p, now) {
    const e = p.entityKind === "boss" ? bosses.get(p.entityId) : p.entityKind === "ship" && ships.get(p.entityId);
    if (!e || e.dead) return;
    const times = hitTimes.get(attacker.userId) || [];
    while (times.length && now - times[0] >= 1000) times.shift();
    if (times.length >= 40) return;
    times.push(now);
    hitTimes.set(attacker.userId, times);
    const ammoTier = round(clamp(p.ammoTier, 1, 7));
    const burn = clamp(p.burnDps, 0, 60), slow = clamp(p.slow, 0, 4);
    if (burn) e.burn = { attacker, tier: round(clamp(p.burnTier, 1, 7, ammoTier)), dmg: round(burn*0.75),
      next: e.burn && e.burn.end > now ? e.burn.next : now + 750, end: now + 4000 };
    if (slow) e.slowUntil = now + slow*1000;
    damage(e, attacker, now, clamp(p.dmg, 1, 900), ammoTier, p);
  }

  function applyBurn(e, now) {
    const burn = e.burn;
    if (!burn) return;
    while (burn.next <= now && burn.next <= burn.end && e.hp > 0) {
      burn.next += 750;
      damage(e, burn.attacker, now, burn.dmg, burn.tier);
    }
    if (now >= burn.end || !e.hp) e.burn = null;
  }

  function nearest(e, range) {
    let best;
    for (const { state: p } of players.values()) {
      if (p.inSmoke) continue;
      const d = distance(e, p);
      if (d <= range) { best = p; range = d; }
    }
    return best;
  }

  function stepBoss(b, now, dt) {
    const home = sectors[b.sectorNum-1], p = nearest(b, 520);
    b.phase += dt;
    if (!p) {
      const dx = b.homeX + cos(b.phase*0.35)*180 - b.x, dy = b.homeY + sin(b.phase*0.35)*130 - b.y;
      move(b, atan2(dy, dx), Math.min(95, hypot(dx, dy)*0.72), dt, home, 56);
      return;
    }
    const speed = (b.id === "monster_serpent" ? 92 : 64) * (b.enraged ? 1.32 : 1.2);
    if (distance(b, p) > 140) move(b, atan2(p.y-b.y, p.x-b.x), speed, dt, home, 56);
    else b.vx = b.vy = 0;
    if (now >= b.readyAt) broadcast("sail_pve_attack", bossAttack(b, p, now),
      { near: b, radius: 1900, volatile: true });
  }

  function stepShip(s, now, dt) {
    const home = sectors[s.homeSectorNum-1];
    let p = players.get(s.targetId)?.state;
    if (s.alerted && (!p || p.inSmoke || distance(s, p) > 460 || now-s.chaseAt >= 7000 ||
        !inSector(home, s.x, s.y, -280))) {
      s.alerted = false;
      s.targetId = null;
      s.returnAt = now + 3000;
      s.dest = waypoint(home);
      p = null;
    }
    if (!s.alerted && s.faction === "hostile" && now >= s.returnAt && inSector(home, s.x, s.y, 0)) {
      p = nearest(s, s.danger === 3 ? 295 : s.danger ? 255 : 220);
      if (p) {
        s.alerted = true;
        s.targetId = p.userId;
        s.chaseAt = now;
      }
    }
    let angle;
    if (p) {
      const d = distance(s, p), idealDist = clamp(s.maxWeaponRange*0.62, 185, 310);
      angle = atan2(p.y-s.y, p.x-s.x);
      if (d <= idealDist + 55) angle += Math.PI*0.44;
      for (const [i, weaponId] of s.loadoutWeapons.entries()) {
        const [, range, cd] = weapons[weaponId];
        if (d > range + 30 || now < s.readyAt[i]) continue;
        s.readyAt[i] = now + cd;
        broadcast("sail_pve_attack", { entityKind: "ship", entityId: s.uid, x: round(s.x), y: round(s.y),
          tx: round(p.x), ty: round(p.y), weaponId }, { near: s, radius: 1500, volatile: true });
      }
    } else {
      if (distance(s, s.dest) < 80) s.dest = waypoint(home);
      angle = atan2(s.dest.y-s.y, s.dest.x-s.x);
    }
    move(s, angle, s.speed * (s.slowUntil > now ? 0.55 : 1), dt, home, -360);
  }

  function visible(s, p, range) {
    return Math.abs(s.x-p.x) <= range && Math.abs(s.y-p.y) <= range;
  }

  function join(player, ws, now) {
    maintain(now);
    const local = [...ships.values()].filter(s => visible(s, player.state, 1850));
    player.views.set(ws, { knownShipIds: new Set(local.map(s => s.uid)), removed: new Set() });
    return { bosses: [...bosses.values()].map(b => bossSnapshot(b, now, true)), ships: local.map(s => shipSnapshot(s, true)) };
  }

  function step(now) {
    const dt = clamp((now-lastStep)/1000, 0.001, 0.35);
    lastStep = now;
    maintain(now);
    for (const b of bosses.values()) {
      if (b.dead || b.revivedAt === now) continue;
      applyBurn(b, now);
      if (b.hp) stepBoss(b, now, dt);
    }
    const compact = new Map();
    for (const s of ships.values()) {
      applyBurn(s, now);
      if (!s.hp) continue;
      stepShip(s, now, dt);
      compact.set(s.uid, shipSnapshot(s, false));
    }
    const snapshots = [...bosses.values()].map(b => bossSnapshot(b, now, false));
    for (const player of players.values()) {
      for (const [ws, view] of player.views) {
        const { knownShipIds, removed } = view;
        const payload = { t: now, bosses: snapshots, ships: [] };
        const entered = [], exited = [...removed];
        for (const s of ships.values()) {
          const known = knownShipIds.has(s.uid);
          if (!visible(s, player.state, known ? 2150 : 1850)) {
            if (known) exited.push(s.uid);
            continue;
          }
          payload.ships.push(known ? compact.get(s.uid) : shipSnapshot(s, true));
          if (!known) entered.push(s.uid);
        }
        if (exited.length) payload.removedShips = exited;
        // 被背压丢弃的帧不能推进该连接的增量基线。
        if (sendFrame(ws, payload) === false) continue;
        for (const uid of entered) knownShipIds.add(uid);
        for (const uid of exited) knownShipIds.delete(uid);
        removed.clear();
      }
    }
  }
  return { step, hit, join, intercept };
}

module.exports = { createWorld, WIDTH, HEIGHT, CORNERS, clamp, sectorAt, cargo, FILTER_ID, resolveArmorDamage };
