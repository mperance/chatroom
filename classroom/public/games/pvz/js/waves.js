// Normal-mode Adventure Level (1-1 -> 5-10 -> Endless) continuous wave planner
// Distributes each Adventure level's authentic wave volume across Roof, Lawn, and Pool respecting terrain.
(function (global) {
  // Each stage mirrors the classic PvZ Adventure Mode progression (1-1 through 5-10)
  // waves: number of waves in this stage; basePts/stepPts: wave threat budget; pool: eligible zombie types
  const STAGES = [
    { label: '1-1', title: '前院初临', waves: 3, basePts: 1, stepPts: 0.5, pool: ['Zombie'] },
    { label: '1-2', title: '草地渐紧', waves: 3, basePts: 2, stepPts: 0.7, pool: ['Zombie'] },
    { label: '1-3', title: '路障登场', waves: 4, basePts: 3, stepPts: 0.8, flagAtEnd: true, pool: ['Zombie', 'ConeheadZombie'] },
    { label: '1-4', title: '撑杆突袭', waves: 3, basePts: 4, stepPts: 0.9, pool: ['Zombie', 'ConeheadZombie', 'PoleVaultingZombie', 'DuckyTubeZombie1'] },
    { label: '1-5', title: '前院攻坚', waves: 3, basePts: 5, stepPts: 1.0, pool: ['Zombie', 'ConeheadZombie', 'PoleVaultingZombie', 'DuckyTubeZombie1'] },
    { label: '1-6', title: '铁桶来袭', waves: 4, basePts: 6, stepPts: 1.1, flagAtEnd: true, pool: ['Zombie', 'ConeheadZombie', 'PoleVaultingZombie', 'BucketheadZombie', 'DuckyTubeZombie1', 'DuckyTubeZombie2'] },
    { label: '1-8', title: '读报怒潮', waves: 4, basePts: 7, stepPts: 1.2, pool: ['Zombie', 'ConeheadZombie', 'BucketheadZombie', 'NewspaperZombie', 'DuckyTubeZombie1', 'DuckyTubeZombie2'] },
    { label: '2-2', title: '铁门夜袭', waves: 4, basePts: 9, stepPts: 1.3, pool: ['Zombie', 'ConeheadZombie', 'BucketheadZombie', 'NewspaperZombie', 'ScreenDoorZombie', 'DuckyTubeZombie2'] },
    { label: '2-6', title: '橄榄冲锋', waves: 4, basePts: 11, stepPts: 1.4, flagAtEnd: true, pool: ['Zombie', 'ConeheadZombie', 'BucketheadZombie', 'ScreenDoorZombie', 'FootballZombie', 'DuckyTubeZombie2', 'DuckyTubeZombie3'] },
    { label: '2-9', title: '午夜舞王', waves: 4, basePts: 12, stepPts: 1.5, pool: ['Zombie', 'ConeheadZombie', 'BucketheadZombie', 'NewspaperZombie', 'ScreenDoorZombie', 'FootballZombie', 'DancingZombie', 'DuckyTubeZombie2', 'DuckyTubeZombie3'] },
    { label: '3-3', title: '深水潜袭', waves: 4, basePts: 14, stepPts: 1.6, flagAtEnd: true, pool: ['Zombie', 'ConeheadZombie', 'BucketheadZombie', 'PoleVaultingZombie', 'DuckyTubeZombie1', 'DuckyTubeZombie2', 'DuckyTubeZombie3', 'SnorkelZombie'] },
    { label: '3-6', title: '海豚与冰车', waves: 5, basePts: 16, stepPts: 1.7, pool: ['Zombie', 'ConeheadZombie', 'BucketheadZombie', 'ScreenDoorZombie', 'FootballZombie', 'DuckyTubeZombie2', 'DuckyTubeZombie3', 'SnorkelZombie', 'DolphinRiderZombie', 'Zomboni'] },
    { label: '4-2', title: '小丑惊魂', waves: 5, basePts: 18, stepPts: 1.8, flagAtEnd: true, pool: ['Zombie', 'ConeheadZombie', 'BucketheadZombie', 'NewspaperZombie', 'FootballZombie', 'DancingZombie', 'SnorkelZombie', 'DolphinRiderZombie', 'JackinTheBoxZombie'] },
    { label: '4-5', title: '气球空袭', waves: 5, basePts: 20, stepPts: 1.9, pool: ['Zombie', 'ConeheadZombie', 'BucketheadZombie', 'ScreenDoorZombie', 'FootballZombie', 'DuckyTubeZombie3', 'DolphinRiderZombie', 'JackinTheBoxZombie', 'BalloonZombie', 'Zomboni'] },
    { label: '5-2', title: '屋顶决战前夕', waves: 5, basePts: 23, stepPts: 2.1, flagAtEnd: true, pool: ['ConeheadZombie', 'BucketheadZombie', 'PoleVaultingZombie', 'ScreenDoorZombie', 'FootballZombie', 'DancingZombie', 'SnorkelZombie', 'DolphinRiderZombie', 'JackinTheBoxZombie', 'BalloonZombie', 'Zomboni'] },
    { label: '5-8', title: '巨人压境', waves: 6, basePts: 27, stepPts: 2.3, flagAtEnd: true, pool: ['ConeheadZombie', 'BucketheadZombie', 'ScreenDoorZombie', 'FootballZombie', 'DancingZombie', 'DuckyTubeZombie3', 'SnorkelZombie', 'DolphinRiderZombie', 'JackinTheBoxZombie', 'BalloonZombie', 'Zomboni', 'Gargantuar'] },
    { label: '5-10', title: '三界终极攻势', waves: 6, basePts: 32, stepPts: 2.6, flagAtEnd: true, pool: ['ConeheadZombie', 'BucketheadZombie', 'NewspaperZombie', 'ScreenDoorZombie', 'FootballZombie', 'DancingZombie', 'DuckyTubeZombie3', 'SnorkelZombie', 'DolphinRiderZombie', 'JackinTheBoxZombie', 'BalloonZombie', 'Zomboni', 'Gargantuar'] },
  ];

  // Build cumulative wave lookup
  const WAVE_TABLE = [];
  for (const st of STAGES) {
    for (let i = 0; i < st.waves; i++) {
      const isLast = i === st.waves - 1;
      const isFlag = Boolean(st.flagAtEnd && isLast);
      const pts = Math.round((st.basePts + i * st.stepPts) * (isFlag ? 1.65 : 1));
      WAVE_TABLE.push({
        stageLabel: st.label,
        stageTitle: st.title,
        stageWaveIndex: i + 1,
        stageWavesTotal: st.waves,
        isFlag,
        budget: Math.max(1, pts),
        pool: st.pool,
      });
    }
  }

  function getWavePlan(waveNumber) {
    // waveNumber is 1-based
    if (waveNumber <= WAVE_TABLE.length) {
      return Object.assign({ waveNumber }, WAVE_TABLE[waveNumber - 1]);
    }
    // Endless mode beyond 5-10!
    const extra = waveNumber - WAVE_TABLE.length;
    const endlessCycle = Math.floor((extra - 1) / 10) + 1;
    const isFlag = extra % 10 === 0;
    const baseBudget = 36 + extra * 2.4;
    const budget = Math.round(baseBudget * (isFlag ? 1.8 : 1));
    return {
      waveNumber,
      stageLabel: `无尽-${endlessCycle}`,
      stageTitle: '三界无尽轮回',
      stageWaveIndex: ((extra - 1) % 10) + 1,
      stageWavesTotal: 10,
      isFlag,
      budget,
      pool: STAGES[STAGES.length - 1].pool,
    };
  }

  function buildWaveSpawns(waveNumber, ZOMBIES, MAPS) {
    const plan = getWavePlan(waveNumber);
    const spawns = []; // { mapId, row, zombieId, delay }
    let remaining = plan.budget;

    // On Flag waves, spawn FlagZombie leading the assault (1 on early flag waves, up to 3 later)
    if (plan.isFlag) {
      const flagMaps = waveNumber < 20 ? ['lawn'] : (waveNumber < 40 ? ['lawn', 'pool'] : ['roof', 'lawn', 'pool']);
      for (const mId of flagMaps) {
        const m = MAPS[mId];
        const landRows = m.rowTypes.map((t, idx) => (t !== 'water' ? idx : -1)).filter((r) => r >= 0);
        const row = landRows[Math.floor(Math.random() * landRows.length)];
        spawns.push({ mapId: mId, row, zombieId: 'FlagZombie', delay: 0.4 + Math.random() * 0.6 });
      }
    }

    // Decide how many maps receive zombies in early waves vs all 3 maps simultaneously
    const allMaps = ['roof', 'lawn', 'pool'];
    let activeMapPool = allMaps;
    if (waveNumber === 1) {
      // Wave 1: 1 zombie on Lawn (matches 1-1 opening) so player can see action immediately
      activeMapPool = ['lawn'];
    } else if (waveNumber === 2) {
      // Wave 2: Lawn + Pool or Roof
      activeMapPool = ['lawn', 'pool'];
    } else {
      // Wave 3+: all 3 realms under attack!
      activeMapPool = allMaps;
    }

    // Ensure fair spread across the 3 maps so no map is ignored once wave >= 3
    let mapCursor = Math.floor(Math.random() * activeMapPool.length);
    let safety = 0;
    const totalExpected = Math.max(1, Math.min(45, Math.ceil(remaining / 1.5)));

    while (remaining > 0 && safety < 60) {
      safety++;
      const targetMapId = activeMapPool[mapCursor % activeMapPool.length];
      mapCursor++;

      const mapCfg = MAPS[targetMapId];
      // Pick row first so aquatic zombies naturally land in water rows on Pool
      const row = Math.floor(Math.random() * mapCfg.rows);
      const rowType = mapCfg.rowTypes[row];
      const terrainKey =
        targetMapId === 'pool'
          ? (rowType === 'water' ? 'pool_water' : 'pool_land')
          : targetMapId;

      // Filter eligible zombies by terrain & remaining budget
      let candidates = plan.pool.filter((zId) => {
        const z = ZOMBIES[zId];
        return z && z.terrains.includes(terrainKey) && z.weight <= Math.max(remaining, 1);
      });

      // Fallback if water row had no aquatic zombies unlocked yet (e.g., stages 1-1..1-3): pick land row of pool
      if (candidates.length === 0) {
        const landRows = mapCfg.rowTypes.map((t, idx) => (t !== 'water' ? idx : -1)).filter((r) => r >= 0);
        const fallbackRow = landRows[Math.floor(Math.random() * landRows.length)];
        const fallbackTerrain = targetMapId === 'pool' ? 'pool_land' : targetMapId;
        candidates = plan.pool.filter((zId) => {
          const z = ZOMBIES[zId];
          return z && z.terrains.includes(fallbackTerrain) && z.weight <= Math.max(remaining, 1);
        });
        if (candidates.length === 0) candidates = ['Zombie'];
        const pick = pickWeightedZombie(candidates, ZOMBIES, waveNumber);
        const zDef = ZOMBIES[pick];
        remaining -= zDef.weight;
        spawns.push({
          mapId: targetMapId,
          row: fallbackRow,
          zombieId: pick,
          delay: plan.isFlag ? (1.2 + Math.random() * 11.5) : (0.8 + Math.random() * Math.min(18, totalExpected * 2.1)),
        });
        continue;
      }

      const pick = pickWeightedZombie(candidates, ZOMBIES, waveNumber);
      const zDef = ZOMBIES[pick];
      remaining -= zDef.weight;
      spawns.push({
        mapId: targetMapId,
        row,
        zombieId: pick,
        delay: plan.isFlag ? (1.2 + Math.random() * 11.5) : (0.8 + Math.random() * Math.min(18, totalExpected * 2.1)),
      });
    }

    // Guarantee at least 1 zombie per wave
    if (spawns.length === 0) {
      spawns.push({ mapId: 'lawn', row: 2, zombieId: 'Zombie', delay: 0.5 });
    }

    spawns.sort((a, b) => a.delay - b.delay);
    return { plan, spawns };
  }

  function pickWeightedZombie(candidates, ZOMBIES, waveNumber) {
    // Mild bias toward variety while keeping standard zombies plentiful in early waves
    const weights = candidates.map((id) => {
      const z = ZOMBIES[id];
      if (id === 'Gargantuar') return waveNumber >= 65 ? 0.55 : 0.35;
      if (id === 'Zomboni' || id === 'FootballZombie') return 0.85;
      if (id === 'Zombie' || id === 'DuckyTubeZombie1') return waveNumber < 25 ? 2.4 : 1.0;
      if (id === 'ConeheadZombie' || id === 'DuckyTubeZombie2') return 1.8;
      return 1.3;
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    let r = Math.random() * sum;
    for (let i = 0; i < candidates.length; i++) {
      r -= weights[i];
      if (r <= 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  }

  global.PVZWaves = {
    STAGES,
    WAVE_TABLE,
    getWavePlan,
    buildWaveSpawns,
  };
})(window);
