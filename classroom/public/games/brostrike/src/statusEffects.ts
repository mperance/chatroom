/* Unified StatusEffect system for BROSTRIKE (武装突击队).
 * Supports Burning (DoT + flammable grass/wood/barrel ignition & spread),
 * Fear (interrupts attacks & flees away screaming), and Stun (paralysis + telegraph interrupt).
 */
((root: any, factory: () => BroStrikeStatusEffectsAPI) => {
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.BroStrikeStatusEffects = factory();
  }
})(typeof globalThis !== "undefined" ? globalThis : (this as any), (): BroStrikeStatusEffectsAPI => {
  "use strict";

  const TUNING: BroStrikeTuningAPI =
    typeof module === "object" && module.exports && typeof require === "function"
      ? require("./tuning")
      : (globalThis as any).BroStrikeTuning;

  function createEmptyStatus(): EntityStatusState {
    return {
      burnTimer: 0,
      burnTickTimer: 0,
      burnDps: TUNING.status.burning.dpsDamage,
      burnSourceId: null,
      burnFlipTimer: 0,
      burnSpreadTimer: 0,
      poolHurtTimer: 0,
      fearTimer: 0,
      fearDir: 1,
      fearScreamTimer: 0,
      stunTimer: 0,
      stunSparkTimer: 0,
      stunResistTimer: 0,
      stunStacks: 0,
    };
  }

  function ensureStatus(ent: any): EntityStatusState {
    if (!ent.status) {
      ent.status = createEmptyStatus();
    }
    if ((ent.burnTimer || 0) > 0 && ent.status.burnTimer <= 0) {
      ent.status.burnTimer = ent.burnTimer;
    }
    return ent.status as EntityStatusState;
  }

  function syncLegacyTimers(ent: { burnTimer: number; fearTimer?: number; stunTimer?: number; status: EntityStatusState }): void {
    ent.burnTimer = Math.max(0, ent.status.burnTimer);
    if ("fearTimer" in ent) ent.fearTimer = Math.max(0, ent.status.fearTimer);
    if ("stunTimer" in ent) ent.stunTimer = Math.max(0, ent.status.stunTimer);
  }

  function applyBurning(
    _state: GameState,
    _targetKind: "player" | "enemy",
    ent: PlayerEntity | EnemyEntity,
    opts?: { duration?: number; sourceId?: string | null; dps?: number }
  ): void {
    if (_targetKind === "player" && ((ent as PlayerEntity).t800Timer || 0) > 0) return;
    const cfg = TUNING.status.burning;
    const st = ensureStatus(ent);
    const dur = opts?.duration !== undefined ? opts.duration : cfg.defaultDuration;
    st.burnTimer = Math.max(st.burnTimer, dur);
    if (st.burnTickTimer <= 0) st.burnTickTimer = cfg.tickInterval;
    if (opts?.dps !== undefined) st.burnDps = opts.dps;
    if (opts?.sourceId !== undefined) st.burnSourceId = opts.sourceId;
    syncLegacyTimers(ent);
  }

  function applyFear(
    state: GameState,
    enemy: EnemyEntity,
    opts?: { duration?: number; sourceX?: number; fleeDir?: number }
  ): void {
    if (!enemy.alive) return;
    const cfg = TUNING.status.fear;
    const st = ensureStatus(enemy);
    const rawDur = opts?.duration !== undefined ? opts.duration : cfg.defaultDuration;
    const dur = Math.max(cfg.minDuration, Math.min(cfg.maxDuration, rawDur));

    let fleeDir = opts?.fleeDir;
    if (!fleeDir) {
      if (opts?.sourceX !== undefined) {
        fleeDir = enemy.x >= opts.sourceX ? 1 : -1;
      } else {
        let nearest: PlayerEntity | null = null;
        let best = Infinity;
        for (const p of state.players) {
          if (!p.alive) continue;
          const d = Math.hypot(p.x - enemy.x, p.y - enemy.y);
          if (d < best) { best = d; nearest = p; }
        }
        fleeDir = nearest ? (enemy.x >= nearest.x ? 1 : -1) : -(enemy.dir || 1);
      }
    }

    st.fearTimer = Math.max(st.fearTimer, dur);
    st.fearDir = fleeDir >= 0 ? 1 : -1;
    st.fearScreamTimer = 0; // scream immediately on apply
    enemy.dir = st.fearDir;
    enemy.telegraph = 0;
    enemy.fireTimer = Math.max(enemy.fireTimer, st.fearTimer);
    syncLegacyTimers(enemy);
  }

  function applyStun(
    _state: GameState,
    targetKind: "player" | "enemy",
    ent: PlayerEntity | EnemyEntity,
    opts?: { duration?: number; interruptTelegraph?: boolean }
  ): void {
    if (targetKind === "player" && ((ent as PlayerEntity).t800Timer || 0) > 0) return;
    const cfg = TUNING.status.stun;
    const st = ensureStatus(ent);
    const baseDur = opts?.duration !== undefined ? opts.duration : cfg.defaultDuration;
    const hadResist = st.stunResistTimer > 0;
    const mult = hadResist ? Math.pow(cfg.diminishingFactor, Math.min(3, st.stunStacks)) : 1;
    const dur = Math.max(0.15, baseDur * mult);

    st.stunTimer = Math.max(st.stunTimer, dur);
    st.stunResistTimer = dur + cfg.resistanceWindow;
    st.stunStacks = hadResist ? st.stunStacks + 1 : 1;
    st.stunSparkTimer = 0;

    if (targetKind === "enemy") {
      const e = ent as EnemyEntity;
      if (cfg.interruptTelegraph && opts?.interruptTelegraph !== false) {
        e.telegraph = 0;
        e.fireTimer = Math.max(e.fireTimer, st.stunTimer + 0.25);
      }
      e.vx = 0;
    }
    syncLegacyTimers(ent);
  }

  function isFlammableTile(t: number): boolean {
    return t === 3 || t === 10 || t === 1; // T_WOOD, T_WOOD_BRIDGE, T_DIRT
  }

  function markScorched(state: GameState, tx: number, ty: number): void {
    if (!state.scorchedTiles) state.scorchedTiles = [];
    const existing = state.scorchedTiles.find((s) => s.tx === tx && s.ty === ty);
    if (existing) {
      existing.timer = TUNING.status.burning.scorchDuration;
      return;
    }
    if (state.scorchedTiles.length >= 64) state.scorchedTiles.shift();
    state.scorchedTiles.push({ tx, ty, timer: TUNING.status.burning.scorchDuration });
  }

  function igniteSurfaceFire(
    state: GameState,
    tx: number,
    ty: number,
    ownerId: string | null,
    life?: number,
    opts?: {
      radius?: number;
      applyFear?: boolean;
      fearDuration?: number;
      burnDuration?: number;
      dpsDamage?: number;
      tickInterval?: number;
      barrelIgniteDelay?: number;
    }
  ): void {
    const cfg = TUNING.status.burning;
    const T = TUNING.physics.tileSize;
    const fireLife = life !== undefined ? life : cfg.surfaceFireLife;
    const existing = state.firePools.find((f) => f.isSurface && f.tx === tx && f.ty === ty);
    if (existing) {
      existing.life = Math.max(existing.life, fireLife);
      if (opts?.applyFear) existing.applyFear = true;
      if (opts?.fearDuration !== undefined) existing.fearDuration = opts.fearDuration;
      if (opts?.burnDuration !== undefined) existing.burnDuration = opts.burnDuration;
      if (opts?.dpsDamage !== undefined) existing.dpsDamage = opts.dpsDamage;
      if (opts?.tickInterval !== undefined) existing.tickInterval = opts.tickInterval;
      if (opts?.barrelIgniteDelay !== undefined) existing.barrelIgniteDelay = opts.barrelIgniteDelay;
      if (opts?.radius !== undefined) existing.radius = Math.max(existing.radius, opts.radius);
      return;
    }
    if (state.firePools.length >= cfg.maxFirePools) return;
    markScorched(state, tx, ty);
    state.firePools.push({
      x: tx * T + T / 2,
      y: ty * T,
      life: fireLife,
      radius: opts?.radius ?? Math.max(6, Math.round(T * 0.7)),
      ownerId,
      tx,
      ty,
      isSurface: true,
      tickTimer: opts?.tickInterval ?? cfg.spreadCheckInterval,
      tickInterval: opts?.tickInterval,
      dpsDamage: opts?.dpsDamage,
      applyFear: opts?.applyFear,
      fearDuration: opts?.fearDuration,
      burnDuration: opts?.burnDuration,
      barrelIgniteDelay: opts?.barrelIgniteDelay,
    });
  }

  function spawnNapalmCarpet(
    state: GameState,
    cx: number,
    cy: number,
    ownerId: string | null,
    opts: {
      widthTiles: number;
      scanUpTiles?: number;
      scanDownTiles?: number;
      duration: number;
      coreRadius?: number;
      burnDuration?: number;
      fearDuration?: number;
      dpsDamage?: number;
      tickInterval?: number;
      barrelIgniteDelay?: number;
    },
    helpers: {
      getTile(st: GameState, tx: number, ty: number): number;
      isSupportTile(t: number): boolean;
      isDestructibleTile(t: number): boolean;
      emptyTile: number;
    }
  ): void {
    const T = TUNING.physics.tileSize;
    const centerTx = Math.floor(cx / T);
    const centerTy = Math.floor(cy / T);
    const halfW = Math.floor((opts.widthTiles - 1) / 2);
    const up = opts.scanUpTiles ?? 2;
    const down = opts.scanDownTiles ?? 3;
    const surfOpts = {
      radius: Math.max(7, Math.round(T * 0.8)),
      applyFear: true,
      fearDuration: opts.fearDuration,
      burnDuration: opts.burnDuration,
      dpsDamage: opts.dpsDamage,
      tickInterval: opts.tickInterval,
      barrelIgniteDelay: opts.barrelIgniteDelay,
    };

    for (let tx = Math.max(1, centerTx - halfW); tx <= Math.min(state.cols - 2, centerTx + halfW); tx++) {
      for (let ty = Math.max(1, centerTy - up); ty <= Math.min(state.rows - 2, centerTy + down); ty++) {
        const t = helpers.getTile(state, tx, ty);
        if (t === helpers.emptyTile) continue;
        if (!helpers.isSupportTile(t) && !helpers.isDestructibleTile(t)) continue;
        if (helpers.getTile(state, tx, ty - 1) === helpers.emptyTile) {
          igniteSurfaceFire(state, tx, ty, ownerId, opts.duration, surfOpts);
        }
      }
    }

    if (state.firePools.length < TUNING.status.burning.maxFirePools) {
      state.firePools.push({
        x: cx,
        y: cy,
        life: opts.duration,
        radius: opts.coreRadius ?? Math.round(T * 1.6),
        ownerId,
        isSurface: false,
        tickTimer: opts.tickInterval ?? TUNING.status.burning.spreadCheckInterval,
        tickInterval: opts.tickInterval,
        dpsDamage: opts.dpsDamage,
        applyFear: true,
        fearDuration: opts.fearDuration,
        burnDuration: opts.burnDuration,
        barrelIgniteDelay: opts.barrelIgniteDelay,
      });
    }
  }

  function spreadFromExplosion(
    state: GameState,
    cx: number,
    cy: number,
    radius: number,
    ownerId: string | null,
    helpers: {
      getTile(st: GameState, tx: number, ty: number): number;
      rngNext(st: GameState): number;
      emptyTile: number;
      woodTile: number;
      woodBridgeTile: number;
      dirtTile: number;
    }
  ): void {
    const cfg = TUNING.status.burning;
    const T = TUNING.physics.tileSize;
    const half = T / 2;
    const tx0 = Math.max(1, Math.floor((cx - radius) / T) - 1);
    const tx1 = Math.min(state.cols - 2, Math.floor((cx + radius) / T) + 1);
    const ty0 = Math.max(1, Math.floor((cy - radius) / T) - 1);
    const ty1 = Math.min(state.rows - 2, Math.floor((cy + radius) / T) + 1);

    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        const t = helpers.getTile(state, tx, ty);
        if (t !== helpers.woodTile && t !== helpers.woodBridgeTile && t !== helpers.dirtTile) continue;
        if (helpers.getTile(state, tx, ty - 1) !== helpers.emptyTile) continue;
        const dist = Math.hypot(tx * T + half - cx, ty * T + half - cy);
        if (dist <= radius + cfg.explodeIgniteExtraDist) {
          const prob = (t === helpers.woodTile || t === helpers.woodBridgeTile) ? cfg.woodIgniteProb : cfg.dirtIgniteProb;
          if (helpers.rngNext(state) < prob) {
            igniteSurfaceFire(state, tx, ty, ownerId, cfg.surfaceFireLife);
          }
        }
      }
    }
  }

  function igniteContacts(
    state: GameState,
    wx: number,
    wy: number,
    w: number,
    h: number,
    ownerId: string | null,
    helpers: {
      getTile(st: GameState, tx: number, ty: number): number;
      emit(st: GameState, ev: SimEvent): void;
      tileSize: number;
      emptyTile: number;
      woodTile: number;
      woodBridgeTile: number;
      dirtTile: number;
      stoneTile: number;
    }
  ): void {
    const cfg = TUNING.status.burning;
    const T = helpers.tileSize;
    const minTx = Math.max(1, Math.floor((wx - w * 0.5 - 4) / T));
    const maxTx = Math.min(state.cols - 2, Math.floor((wx + w * 0.5 + 4) / T));
    const minTy = Math.max(1, Math.floor((wy - h) / T));
    const maxTy = Math.min(state.rows - 2, Math.floor((wy + 3) / T));

    for (let ty = minTy; ty <= maxTy; ty++) {
      for (let tx = minTx; tx <= maxTx; tx++) {
        const t = helpers.getTile(state, tx, ty);
        const above = helpers.getTile(state, tx, ty - 1);
        const isWood = t === helpers.woodTile || t === helpers.woodBridgeTile;
        const isGrassSurface = above === helpers.emptyTile && (t === helpers.dirtTile || t === helpers.stoneTile);
        if (isWood || (isGrassSurface && ty >= Math.floor(wy / T))) {
          igniteSurfaceFire(state, tx, ty, ownerId, cfg.surfaceFireLife);
        }
      }
    }

    for (const pr of state.props) {
      if (!pr.alive || pr.lit) continue;
      const dist = Math.hypot(pr.x - wx, (pr.y - 8) - (wy - h * 0.5));
      if (dist <= cfg.spreadRadius + 8) {
        if (pr.type === "barrel") {
          pr.lit = true;
          pr.ignited = true;
          pr.fuse = cfg.barrelIgniteFuse;
          helpers.emit(state, { type: "sfx", name: "ignite", x: pr.x });
          helpers.emit(state, { type: "sparks", x: pr.x, y: pr.y - 12, count: 4, dirX: 0 });
        } else if (pr.type === "propane") {
          pr.lit = true;
          pr.ignited = true;
          pr.fuse = 0.55;
        }
      }
    }
  }

  function updateFirePools(
    state: GameState,
    dt: number,
    helpers: {
      getTile(st: GameState, tx: number, ty: number): number;
      isDestructibleTile(t: number): boolean;
      damageTile(st: GameState, tx: number, ty: number, dmg: number, isExp?: boolean): boolean;
      checkUnsupportedBoulders(st: GameState): void;
      hurtEnemy(st: GameState, e: EnemyEntity, dmg: number, atk: PlayerEntity | null, dir: number, kb: number): void;
      breakCage(st: GameState, pr: PropEntity, rescuer: PlayerEntity | null): void;
      emit(st: GameState, ev: SimEvent): void;
      rngNext(st: GameState): number;
      woodTile: number;
      woodBridgeTile: number;
    }
  ): void {
    const cfg = TUNING.status.burning;

    if (state.scorchedTiles) {
      for (let i = state.scorchedTiles.length - 1; i >= 0; i--) {
        state.scorchedTiles[i].timer -= dt;
        if (state.scorchedTiles[i].timer <= 0) state.scorchedTiles.splice(i, 1);
      }
    }

    for (let i = state.firePools.length - 1; i >= 0; i--) {
      const fp = state.firePools[i];
      fp.life -= dt;

      if (fp.isSurface && fp.tx !== undefined && fp.ty !== undefined) {
        const surfTile = helpers.getTile(state, fp.tx, fp.ty);
        if (surfTile === 0 || (!fp.applyFear && !helpers.isDestructibleTile(surfTile))) {
          fp.life = 0;
        } else if (fp.life <= 0 && (surfTile === helpers.woodTile || surfTile === helpers.woodBridgeTile)) {
          if (helpers.rngNext(state) < cfg.woodBurnChanceOnExpire) {
            helpers.damageTile(state, fp.tx, fp.ty, 1, false);
            helpers.checkUnsupportedBoulders(state);
          }
        }
      }

      if (fp.life > 0) {
        const poolTick = fp.tickInterval ?? cfg.spreadCheckInterval;
        fp.tickTimer = (fp.tickTimer !== undefined ? fp.tickTimer : poolTick) - dt;
        if (fp.tickTimer <= 0) {
          fp.tickTimer = poolTick;
          const owner = fp.ownerId ? state.players.find((p) => p.userId === fp.ownerId) || null : null;
          for (const e of state.enemies) {
            if (e.alive && Math.abs(e.x - fp.x) <= fp.radius + 6 && Math.abs(e.y - fp.y) <= 22) {
              const est = ensureStatus(e);
              applyBurning(state, "enemy", e, {
                duration: fp.burnDuration ?? cfg.defaultDuration,
                sourceId: fp.ownerId,
              });
              if (fp.applyFear) {
                applyFear(state, e, { duration: fp.fearDuration, sourceX: fp.x });
              }
              if ((fp.applyFear || !fp.isSurface) && (est.poolHurtTimer ?? 0) <= 0) {
                est.poolHurtTimer = fp.tickInterval ?? cfg.spreadCheckInterval;
                helpers.hurtEnemy(state, e, fp.dpsDamage ?? cfg.dpsDamage, owner, 0, 0);
              }
            }
          }
          for (const pr of state.props) {
            if (pr.alive && Math.abs(pr.x - fp.x) <= fp.radius + 4 && Math.abs(pr.y - fp.y) <= 22) {
              if (pr.type === "cage") helpers.breakCage(state, pr, owner);
              else if (pr.type === "barrel" && !pr.lit) {
                pr.lit = true;
                pr.ignited = true;
                pr.fuse = fp.barrelIgniteDelay ?? cfg.barrelIgniteFuse;
                helpers.emit(state, { type: "sfx", name: "ignite", x: pr.x });
              }
            }
          }
        }
      }

      if (fp.life <= 0) state.firePools.splice(i, 1);
    }
  }

  function updateEnemyStatuses(
    state: GameState,
    enemy: EnemyEntity,
    dt: number,
    helpers: {
      getTile(st: GameState, tx: number, ty: number): number;
      isSolidTile(t: number): boolean;
      isSupportTile(t: number): boolean;
      hurtEnemy(st: GameState, e: EnemyEntity, dmg: number, atk: PlayerEntity | null, dir: number, kb: number): void;
      emit(st: GameState, ev: SimEvent): void;
      tileSize: number;
      emptyTile: number;
      woodTile: number;
      woodBridgeTile: number;
      dirtTile: number;
      stoneTile: number;
    }
  ): { skipAi: boolean } {
    const st = ensureStatus(enemy);
    const burnCfg = TUNING.status.burning;
    const fearCfg = TUNING.status.fear;
    const stunCfg = TUNING.status.stun;

    if (st.stunResistTimer > 0) {
      st.stunResistTimer = Math.max(0, st.stunResistTimer - dt);
      if (st.stunResistTimer === 0) st.stunStacks = 0;
    }
    if ((st.poolHurtTimer ?? 0) > 0) {
      st.poolHurtTimer = Math.max(0, (st.poolHurtTimer ?? 0) - dt);
    }

    // 1. Burning ticks continuously even if also stunned or feared
    let burningActive = false;
    if (st.burnTimer > 0) {
      burningActive = true;
      st.burnTimer = Math.max(0, st.burnTimer - dt);
      st.burnTickTimer -= dt;
      st.burnFlipTimer -= dt;
      st.burnSpreadTimer = (st.burnSpreadTimer ?? 0) - dt;

      if (st.burnSpreadTimer <= 0) {
        st.burnSpreadTimer = burnCfg.enemySpreadInterval ?? 0.1;
        igniteContacts(state, enemy.x, enemy.y, enemy.w, enemy.h, st.burnSourceId, helpers);
      }

      if (st.burnFlipTimer <= 0) {
        st.burnFlipTimer = burnCfg.panicFlipInterval;
        if (st.stunTimer <= 0 && st.fearTimer <= 0) {
          enemy.dir = -(enemy.dir || 1);
        }
      }

      if (st.burnTickTimer <= 0) {
        st.burnTickTimer = burnCfg.tickInterval;
        const attacker = st.burnSourceId ? state.players.find((p) => p.userId === st.burnSourceId) || null : null;
        helpers.hurtEnemy(state, enemy, st.burnDps, attacker, enemy.dir, 0);
      }
    }

    if (!enemy.alive) {
      syncLegacyTimers(enemy);
      return { skipAi: true };
    }

    // 2. Stun overrides movement & interrupts charge-up attacks
    if (st.stunTimer > 0) {
      st.stunTimer = Math.max(0, st.stunTimer - dt);
      st.stunSparkTimer -= dt;
      enemy.telegraph = 0;
      enemy.vx *= Math.max(0, 1 - dt * 12);
      if (st.stunSparkTimer <= 0) {
        st.stunSparkTimer = stunCfg.sparkInterval;
        helpers.emit(state, { type: "sparks", x: enemy.x, y: enemy.y - enemy.h * 0.7, count: 3, dirX: 0 });
      }
      syncLegacyTimers(enemy);
      return { skipAi: true };
    }

    // 3. Fear halts attacks and makes enemy run away screaming
    if (st.fearTimer > 0) {
      st.fearTimer = Math.max(0, st.fearTimer - dt);
      st.fearScreamTimer -= dt;
      enemy.telegraph = 0;
      enemy.fireTimer = Math.max(enemy.fireTimer, 0.25);

      if (st.fearScreamTimer <= 0) {
        st.fearScreamTimer = fearCfg.screamInterval;
        helpers.emit(state, { type: "sfx", name: "fear_scream", x: enemy.x });
      }

      if (enemy.kind !== "turret") {
        const aheadX = enemy.x + st.fearDir * (enemy.w * 0.5 + fearCfg.wallReverseLookAheadPx);
        const wallTx = Math.floor(aheadX / helpers.tileSize);
        const chestTy = Math.floor((enemy.y - enemy.h * 0.5) / helpers.tileSize);
        const hitWall = wallTx <= 0 || wallTx >= state.cols - 1 || helpers.isSolidTile(helpers.getTile(state, wallTx, chestTy));
        if (hitWall) {
          st.fearDir = -st.fearDir;
        } else {
          const dropCheckX = enemy.x + st.fearDir * (enemy.w * 0.5 + fearCfg.ledgeLookAheadPx);
          const dropTx = Math.floor(dropCheckX / helpers.tileSize);
          const floorTy = Math.floor((enemy.y + 4) / helpers.tileSize);
          if (enemy.onGround && !helpers.isSupportTile(helpers.getTile(state, dropTx, floorTy))) {
            st.fearDir = -st.fearDir;
          }
        }
        enemy.dir = st.fearDir;
        enemy.vx = st.fearDir * Math.max(fearCfg.minFleeSpeed, enemy.speed * fearCfg.speedMultiplier);
      }

      syncLegacyTimers(enemy);
      return { skipAi: true };
    }

    // 4. Burning panic run (when neither stunned nor already fleeing in fear)
    if (burningActive) {
      if (enemy.kind !== "turret") {
        enemy.vx = (enemy.dir || 1) * burnCfg.panicMoveSpeed;
      }
      syncLegacyTimers(enemy);
      return { skipAi: true };
    }

    syncLegacyTimers(enemy);
    return { skipAi: false };
  }

  function updatePlayerStatuses(
    state: GameState,
    player: PlayerEntity,
    dt: number,
    helpers: {
      getTile(st: GameState, tx: number, ty: number): number;
      hurtPlayer(st: GameState, p: PlayerEntity, dmg: number, dir: number): void;
      emit(st: GameState, ev: SimEvent): void;
      tileSize: number;
      emptyTile: number;
      woodTile: number;
      woodBridgeTile: number;
      dirtTile: number;
      stoneTile: number;
    }
  ): { stunned: boolean } {
    const st = ensureStatus(player);
    const burnCfg = TUNING.status.burning;

    if (st.stunResistTimer > 0) {
      st.stunResistTimer = Math.max(0, st.stunResistTimer - dt);
      if (st.stunResistTimer === 0) st.stunStacks = 0;
    }
    if ((st.poolHurtTimer ?? 0) > 0) {
      st.poolHurtTimer = Math.max(0, (st.poolHurtTimer ?? 0) - dt);
    }

    if (st.burnTimer > 0) {
      st.burnTimer = Math.max(0, st.burnTimer - dt);
      st.burnTickTimer -= dt;
      st.burnFlipTimer -= dt;
      if (st.burnFlipTimer <= 0) {
        st.burnFlipTimer = burnCfg.panicFlipInterval;
        igniteContacts(state, player.x, player.y, player.w, player.h, player.userId, helpers);
      }
      if (st.burnTickTimer <= 0) {
        st.burnTickTimer = burnCfg.playerTickInterval;
        helpers.hurtPlayer(state, player, burnCfg.playerDamage, -player.dir);
      }
    }

    let stunned = false;
    if (st.stunTimer > 0) {
      st.stunTimer = Math.max(0, st.stunTimer - dt);
      st.stunSparkTimer -= dt;
      if (st.stunSparkTimer <= 0) {
        st.stunSparkTimer = TUNING.status.stun.sparkInterval;
        helpers.emit(state, { type: "sparks", x: player.x, y: player.y - player.h * 0.65, count: 3, dirX: 0 });
      }
      stunned = true;
    }

    syncLegacyTimers(player);
    return { stunned };
  }

  return {
    createEmptyStatus,
    syncLegacyTimers,
    applyBurning,
    applyFear,
    applyStun,
    isFlammableTile,
    igniteSurfaceFire,
    spawnNapalmCarpet,
    spreadFromExplosion,
    igniteContacts,
    updateFirePools,
    updateEnemyStatuses,
    updatePlayerStatuses,
  };
});
