// 聊天室拥有 WebSocket；游戏只与同源父窗口交换海域消息。
window.SailGame = window.SailGame || {};

(function (G) {
  class NetClient {
    constructor(world) {
      this.world = world;
      this.isChatroomEmbed = !!(window.parent && window.parent !== window &&
        window.location?.origin !== 'null' && new URLSearchParams(window.location.search).get('embed') === 'chatroom');
      G.isChatroomEmbed = this.isChatroomEmbed;
      world.mpEnabled = this.isChatroomEmbed;
      world.mpConnected = false;
      world.mpOnlineCount = 0;
      world.remotePlayers = this.remotePlayers = [];
      world.remoteProjectiles = this.remoteProjectiles = [];
      world.remoteBeacons = this.remoteBeacons = [];
      this.selfUserId = '';
      this.username = '';
      this.active = this.isChatroomEmbed;
      this.stateTimer = 0;
      this.joining = false;
      this.enabled = true;
      this.pendingTake = null;
      this.pendingPut = null;
      this.pendingIsland = null;
      this._islandOpenCb = null;
      this._islandOpenAt = 0;
      if (!this.isChatroomEmbed) return;

      window.addEventListener('message', (e) => {
        if (e.origin !== window.location.origin || e.source !== window.parent) return;
        const msg = e.data;
        if (msg?.type === 'SAIL_WS_EVENT') this.handle(msg.message);
        if (msg?.type === 'SAIL_INIT') {
          G.isTeacher = (msg.user?.isTeacher ?? msg.isTeacher ?? (msg.user?.role === 'teacher')) === true;
          world.callbacks.onResetPermissionChange?.();
          this.username = msg.user?.username || msg.user?.name || '';
          this.selfUserId = msg.user?.userId || this.selfUserId;
        }
        if (msg?.type === 'SAIL_SET_ACTIVE') {
          this.active = !!msg.active;
          if (!this.active) this.reset();
          else {
            this.enabled = true;
            this.send('sail_lobby_sub');
            if (world.mode === 'raid' && !world.mpConnected && !this.joining) this.deploy();
          }
        }
      });
      window.addEventListener('pagehide', () => {
        this.leave();
        this.send('sail_lobby_unsub');
      });
      window.parent.postMessage({ type: 'SAIL_READY' }, window.location.origin);
      this.send('sail_lobby_sub');
    }

    send(wsType, payload = {}) {
      if (!this.active) return;
      window.parent.postMessage({ type: 'SAIL_WS_SEND', wsType, payload }, window.location.origin);
    }

    reset() {
      const w = this.world;
      w.mpConnected = this.joining = false;
      this.remotePlayers.length = this.remoteProjectiles.length = this.remoteBeacons.length = 0;
      this.pendingTake = this.pendingPut = null;
      this.pendingIsland = w.pendingIsland = null;
      this._islandOpenCb = null;
      this._islandOpenAt = 0;
      for (const c of [...w.wreckCrates]) if (c.isShared) w.removeSharedCrate(c.id);
      w.enemies = w.enemies.filter(e => !e.isShared);
      w.bosses = w.bosses.filter(b => !b.isShared);
    }

    leave() {
      if (!this.active) return;
      if (this.world.mpConnected || this.joining) this.send('sail_leave');
      this.reset();
    }

    shipState() {
      const w = this.world, p = w.player, ship = w.assets.getShipMeta(w.shipId);
      return {
        shipId: w.shipId, shipName: ship.name, armorTier: p.armorTier,
        armorHp: p.armorHp, maxArmorHp: p.maxArmorHp,
        x: p.x, y: p.y, angle: p.angle, sectorNum: G.getSectorAt(p.x, p.y).num,
        hp: p.hp, maxHp: p.maxHp, shield: p.shield, maxShield: p.maxShield,
      };
    }

    deploy() {
      if (!this.active || !this.enabled) return;
      this.joining = true;
      this.lastPacketAt = Date.now();
      this.send('sail_deploy', this.shipState());
    }

    sendState() {
      const w = this.world, ex = w.extraction;
      this.send('sail_state', {
        ...this.shipState(), vx: w.paused ? 0 : w.player.vx, vy: w.paused ? 0 : w.player.vy,
        inSmoke: w._playerInSmoke(),
        extracting: ex.active, extractProgress: ex.active ? ex.progress / ex.duration : 0,
        extractBuoyId: ex.active ? ex.buoy?.id : '',
      });
    }

    sendFire(pr) {
      if (!this.world.mpConnected) return;
      const vx = pr.vx ?? (pr.tx - pr.x) / pr.flightTime;
      const vy = pr.vy ?? (pr.ty - pr.y) / pr.flightTime;
      const speed = Math.hypot(vx, vy);
      this.send('sail_fire', {
        rainbow: !!pr.rainbow, x2: pr.x2, y2: pr.y2,
        x: pr.x, y: pr.y, vx, vy, speed, angle: pr.angle ?? Math.atan2(vy, vx),
        size: pr.radius, style: pr.kind, color: G.LOOT_TIERS[pr.ammoTier]?.color || '#ffe494',
        dmg: pr.dmg, ammoTier: pr.ammoTier, pen: pr.armorPen, life: pr.flightTime || pr.range / speed,
      });
    }

    sendPvpHit(targetUserId, pr) {
      if (!this.world.mpConnected) return;
      this.send('sail_pvp_hit', {
        targetUserId, dmg: pr.dmg, pen: pr.armorPen || 0, ammoTier: pr.ammoTier,
        weaponName: pr.weaponName || pr.kind, style: pr.kind, hitX: pr.x, hitY: pr.y,
      });
    }

    wireItem(it, zone) {
      // 服务器把两个舱合并成 slots，使用协议中的 loot/armory 区分跨舱弹药和维修包。
      return {
        uid: String(it.uid), id: it.id, kind: zone === 'armory' ? 'armory' : 'loot', qty: it.qty || 1,
        tier: G.getItemTier(it.id).id, name: this.world.assets.getItemMeta(it.id)?.name || it.id,
      };
    }

    sendSunk(killerUserId, killerName) {
      const w = this.world;
      if (!w.mpConnected) return this.leave();
      const { x, y, sectorNum, shipName, armorTier } = this.shipState();
      this.send('sail_player_sunk', {
        killerUserId, killerName, x, y, sectorNum, shipName, shipTier: armorTier,
        lootItems: [...w.cargo.items, ...w.cargo.holding].map(it => this.wireItem(it)),
        armoryItems: [...w.armory.items, ...w.armory.holding].map(it => this.wireItem(it, 'armory')),
      });
      this.reset();
    }

    sendExtractStart(b) {
      if (this.world.mpConnected) this.send('sail_extract_start', { buoyId: b.id, buoyName: b.name, x: b.x, y: b.y });
    }

    sendExtractComplete(data) {
      if (!this.world.mpConnected) return this.leave();
      this.send('sail_extract_complete', data);
      this.reset();
    }

    sendPveHit(entityKind, entityId, data = {}) {
      if (!this.world.mpConnected) return;
      this.send('sail_pve_hit', { entityKind, entityId, ...data });
    }

    openIsland(isle, slots = [], cb = null) {
      if (!this.world.mpConnected || !isle) {
        cb?.({ ok: false, reason: '共享海域未连接' });
        return false;
      }
      this._islandOpenCb = cb || ((res) => this.world.handleSharedIslandOpenAck(res));
      this._islandOpenAt = Date.now();
      this.pendingIsland = { islandId: isle.id, at: this._islandOpenAt };
      this.send('sail_island_open', {
        islandId: isle.id,
        name: isle.name,
        x: isle.x,
        y: isle.y,
        sectorNum: isle.sectorNum,
        isCore: !!isle.isCore,
        slots,
      });
      return true;
    }

    upsertPlayer(s) {
      if (!s) return;
      if (s.userId === this.selfUserId) {
        if (s.username) this.username = s.username;
        return;
      }
      let p = this.remotePlayers.find(r => r.userId === s.userId);
      if (!p) {
        p = { x: s.x, y: s.y, angle: s.angle || 0, hitFlash: 0, wakeTimer: 0 };
        this.remotePlayers.push(p);
      }
      // 周期快照省略名字，保留进场包中的身份和当前绘制位置。
      const { x, y, angle, ...state } = s;
      const armorTier = s.armorTier ?? p.armorTier ?? this.world.assets.getShipMeta(s.shipId)?.armorTier ?? 1;
      const maxArmorHp = s.maxArmorHp ?? p.maxArmorHp ?? G.ARMOR_MAX_BY_TIER[armorTier];
      Object.assign(p, { extractProgress: 0, extractBuoyId: '' }, state, {
        armorTier, maxArmorHp, armorHp: s.armorHp ?? p.armorHp ?? maxArmorHp,
        targetX: x, targetY: y, targetAngle: angle || 0, vx: s.vx || 0, vy: s.vy || 0,
        username: s.username || p.username || '船长',
        shipName: s.shipName || this.world.assets.getShipMeta(s.shipId)?.name || p.shipName,
        lastUpdateAt: Date.now(),
      });
    }

    handle(message) {
      if (!this.active || !message) return;
      const w = this.world, { type } = message, d = message.payload || message;
      if (Number.isFinite(d.onlineCount)) w.mpOnlineCount = d.onlineCount;
      if (type === 'sail_lobby_state') {
        this.enabled = d.enabled !== false;
        if (!this.enabled) this.reset();
        else if (w.mode === 'raid' && !w.mpConnected && !this.joining) this.deploy();
        const me = d.players?.find(p => p.userId === this.selfUserId);
        if (me) this.username = me.username;
        return;
      }
      if (type === 'sail_paused') {
        this.reset();
        this.enabled = false;
        w.callbacks.onToast?.(d.reason || '共享海域已暂停', 'warn');
        return;
      }
      if (type === 'sail_error') {
        if (this.pendingPut) this.finishPut(false);
        if (this.joining) this.enabled = false;
        this.joining = false;
        w.callbacks.onToast?.(d.message, 'warn');
        return;
      }
      if (type === 'sail_player_leave' && d.userId === this.selfUserId) {
        this.reset();
        if (d.reason === 'timeout' && w.mode === 'raid') this.deploy();
        return;
      }
      if (w.mode !== 'raid') return;
      if (type === 'sail_joined' && this.joining) {
        this.reset();
        this.selfUserId = d.selfUserId || this.selfUserId;
        w.mpConnected = true;
        this.lastPacketAt = Date.now();
        w.applySharedSeaInit(d);
        for (const p of d.players || []) this.upsertPlayer(p);
        this.sendState();
        return;
      }
      if (!w.mpConnected) return;
      switch (type) {
        case 'sail_world_state': {
          this.lastPacketAt = Date.now();
          const ids = new Set(d.players.map(p => p.userId));
          for (let i = this.remotePlayers.length - 1; i >= 0; i--) {
            if (!ids.has(this.remotePlayers[i].userId)) this.remotePlayers.splice(i, 1);
          }
          for (const p of d.players) this.upsertPlayer(p);
          break;
        }
        case 'sail_player_join': this.upsertPlayer(d.player); break;
        case 'sail_player_leave': {
          const i = this.remotePlayers.findIndex(p => p.userId === d.userId);
          if (i >= 0) this.remotePlayers.splice(i, 1);
          break;
        }
        case 'sail_fire':
        case 'sail_remote_fire': {
          if (d.shooterId === this.selfUserId) break;
          if (d.style === 'laser' && [d.x, d.y, d.x2, d.y2].every(Number.isFinite)) {
            const rainbow = !!d.rainbow || d.ammoTier >= 7;
            w.laserBeams.push({ x0: d.x, y0: d.y, x1: d.x2, y1: d.y2, rainbow, isCrit: !!d.isCrit, age: 0, life: 0.26, width: rainbow ? 12 : 9 });
          } else this.remoteProjectiles.push({ ...d, age: 0 });
          break;
        }
        case 'sail_pvp_damage':
          if (d.style === 'laser' && w.player.invuln <= 0) w.player.burnTimer = Math.max(w.player.burnTimer, 4);
          w._damagePlayer(d.dmg, d.hitX, d.hitY, '⚔️ 玩家 ' + d.attackerName, d.ammoTier, d.pen, d.attackerId, d.attackerName);
          break;
        case 'sail_pvp_hit_fx': {
          // 服务端没有弹丸 ID，用同一射手离命中点最近的视觉弹收尾。
          let index = -1, nearest = 150;
          this.remoteProjectiles.forEach((pr, i) => {
            if (pr.shooterId !== d.attackerId || pr.style !== d.style) return;
            const distance = Math.hypot(pr.x - d.hitX, pr.y - d.hitY);
            if (distance < nearest) { index = i; nearest = distance; }
          });
          if (index >= 0) this.remoteProjectiles.splice(index, 1);
          const target = this.remotePlayers.find(p => p.userId === d.targetUserId);
          if (target && d.attackerId !== this.selfUserId) {
            target.hitFlash = 0.2;
            w.vfx.spawn('fx_hull_hit', d.hitX, d.hitY, { scale: 0.5, layer: 'top' });
          }
          break;
        }
        case 'sail_crate_spawn': w.upsertSharedCrate(d.crate); break;
        case 'sail_crate_remove': w.removeSharedCrate(d.crateId); break;
        case 'sail_crate_update': {
          const c = w.getCrateById(d.crateId);
          if (!c?.isShared) break;
          if (d.removedSlotUid) w.removeSharedSlot(c, d.removedSlotUid);
          if (d.addedSlot) {
            const put = this.pendingPut;
            const own = put && put.crateId === c.id && put.item.id === d.addedSlot.id &&
              (put.item.qty || 1) === d.addedSlot.qty &&
              (put.zone === 'armory' ? 'armory' : 'loot') === d.addedSlot.kind;
            w.addSharedSlot(c, d.addedSlot, own ? put : null);
            if (own) this.finishPut(true);
          }
          w.callbacks.onSharedChange?.(c.id);
          break;
        }
        case 'sail_crate_take_ack': this.finishTake(d); break;
        case 'sail_sea_event': this.seaEvent(d); break;
        case 'sail_pve_state':
          this.lastPacketAt = Date.now();
          w.handleSharedPveState(d);
          break;
        case 'sail_pve_boss_respawn':
          w.handleSharedBossRespawn(d.boss || d);
          break;
        case 'sail_pve_attack': w.handleSharedPveAttack(d); break;
        case 'sail_pve_hit_fx': w.handleSharedPveHitFx(d); break;
        case 'sail_pve_killed': w.handleSharedPveKilled(d); break;
        case 'sail_island_open_ack': {
          const cb = this._islandOpenCb;
          this._islandOpenCb = null;
          this._islandOpenAt = 0;
          this.pendingIsland = null;
          if (cb) cb(d);
          else w.handleSharedIslandOpenAck(d);
          break;
        }
        case 'sail_island_state': w.handleSharedIslandState(d); break;
      }
    }

    seaEvent(d) {
      if (d.userId === this.selfUserId) return;
      const w = this.world;
      if (d.kind === 'extract_start') {
        this.remoteBeacons.push({ ...d, createdAt: w.time, duration: 10, age: 0 });
      }
      if (d.kind === 'pvp_sunk' && d.killerName && d.killerName === this.username) {
        w.raidStats.playersSunk = ++w.raidPlayerKills;
        w.sound.playPvpKill ? w.sound.playPvpKill() : w.sound.playExplosion();
        w.callbacks.onPvpKill?.(d.username, w.raidPlayerKills);
      }
    }

    take(crateId, item, done) {
      if (!this.world.mpConnected || this.pendingTake || item.pending || !item.revealed) return false;
      item.pending = true;
      this.pendingTake = { crateId, item, done, at: Date.now() };
      this.send('sail_crate_take', { crateId, slotUid: item.slotUid });
      return true;
    }

    finishTake(d) {
      const pending = this.pendingTake;
      if (!pending || pending.crateId !== d.crateId || pending.item.slotUid !== d.slotUid) return;
      this.pendingTake = null;
      pending.item.pending = false;
      pending.done(d.ok && d.item?.id === pending.item.id ? d.item : null);
    }

    put(put) {
      if (!this.world.mpConnected || this.pendingPut) return false;
      this.pendingPut = { ...put, at: Date.now() };
      this.send('sail_crate_put', { crateId: put.crateId, item: this.wireItem(put.item, put.zone) });
      return true;
    }

    finishPut(ok) {
      const put = this.pendingPut;
      this.pendingPut = null;
      if (!ok) {
        const { grid, item } = put;
        if (!grid.insertItemAt(item, item.x, item.y) && !grid.placeAuto(item)) grid.holding.push(item);
        this.world._recalcPlayerStats(false);
      }
      if (!ok) this.world.callbacks.onSharedChange?.(put.crateId);
    }

    update(dt) {
      const w = this.world;
      if (!this.active || w.mode !== 'raid') return;
      const now = Date.now();
      if (!w.mpConnected) {
        if (this.joining && now - this.lastPacketAt > 5000) this.deploy();
        return;
      }
      if (now - this.lastPacketAt > 8000) {
        this.reset();
        this.deploy();
        return;
      }
      if (this.pendingTake && now - this.pendingTake.at > 4500) {
        const t = this.pendingTake;
        this.pendingTake = null;
        t.item.pending = false;
        w.callbacks.onSharedChange?.(t.crateId);
        w.callbacks.onToast?.('拿取确认超时，请重试', 'warn');
      }
      if (this._islandOpenAt && now - this._islandOpenAt > 4500) {
        const cb = this._islandOpenCb;
        this._islandOpenCb = null;
        this._islandOpenAt = 0;
        this.pendingIsland = w.pendingIsland = null;
        if (cb) cb({ ok: false, timeout: true });
        else w.callbacks.onToast?.('无人岛宝箱开启确认超时，请重试', 'warn');
      }
      if (this.pendingPut && now - this.pendingPut.at > 5000) {
        // 放回没有独立 ACK。缺失广播时重新拉取全量箱快照，不能重复提交。
        this.reset();
        this.deploy();
        return;
      }
      this.stateTimer += dt;
      if (this.stateTimer >= 1 / 14) {
        this.stateTimer %= 1 / 14;
        this.sendState();
      }
      const a = 1 - Math.exp(-12 * dt);
      for (const p of this.remotePlayers) {
        const lead = Math.min(0.2, (now - p.lastUpdateAt) / 1000 + 1 / 12);
        p.x += (p.targetX + p.vx * lead - p.x) * a;
        p.y += (p.targetY + p.vy * lead - p.y) * a;
        const diff = p.targetAngle - p.angle;
        p.angle += Math.atan2(Math.sin(diff), Math.cos(diff)) * a;
        p.hitFlash = Math.max(0, p.hitFlash - dt);
        p.wakeTimer -= dt;
        if (!w.paused && p.wakeTimer <= 0 && !p.inSmoke && Math.hypot(p.vx, p.vy) > 35) {
          p.wakeTimer = 0.16;
          w.spawnRipple(p.x, p.y, 22, '#b2f7f4');
        }
      }
      for (let i = this.remoteProjectiles.length - 1; i >= 0; i--) {
        const pr = this.remoteProjectiles[i];
        if (pr.rainbow || pr.ammoTier >= 7) {
          (pr.trail ||= []).push([pr.x, pr.y]);
          if (pr.trail.length > 8) pr.trail.shift();
        }
        pr.x += pr.vx * dt;
        pr.y += pr.vy * dt;
        pr.age += dt;
        if (pr.age >= pr.life) {
          if (!w.paused) w.vfx.spawn('sea_splash', pr.x, pr.y, { scale: 0.4, layer: 'water' });
          this.remoteProjectiles.splice(i, 1);
        }
      }
      for (let i = this.remoteBeacons.length - 1; i >= 0; i--) {
        const b = this.remoteBeacons[i];
        b.age += dt;
        if (b.age >= b.duration || w.time - b.createdAt >= b.duration) this.remoteBeacons.splice(i, 1);
      }
    }
  }

  G.NetClient = NetClient;
})(window.SailGame);
