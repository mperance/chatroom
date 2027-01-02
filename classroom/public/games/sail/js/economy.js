// 《三角舟行动》全服动态经济跑商 + 突发商讯 + 酒馆悬赏引擎
window.SailGame = window.SailGame || {};

(function (G) {
  G.PORT_INVEST_TIERS = [
    { level: 1, cost: 600,  dividend: 25,  sellBonus: 0.06, stockBonus: 2, title: 'Lv.1 特约商号' },
    { level: 2, cost: 1400, dividend: 65,  sellBonus: 0.12, stockBonus: 4, title: 'Lv.2 黄金商会' },
    { level: 3, cost: 2800, dividend: 140, sellBonus: 0.18, stockBonus: 6, title: 'Lv.3 港口大股东' },
  ];

  class EconomySystem {
    constructor(manifest) {
      this.manifest = manifest;
      this.tradePorts = manifest.islands.filter((i) => i.dockRadius > 0);
      this.prices = {};   // prices[portId][goodId] = { mult, stock, history[] }
      this.portInvest = {}; // portInvest[portId] = 0..3
      for (const p of this.tradePorts) this.portInvest[p.id] = 0;
      this.activeNews = null; // { ...event, timeLeft }
      this.newsCooldown = 22;
      this.tickTimer = 0;
      this.bounties = [];
      this.rivals = (G.RIVAL_CAPTAINS || []).map((r) => ({ ...r }));
      this.stats = {
        sellGold: 0,
        piratesSunk: 0,
        chestsOpened: 0,
        bossesSlain: 0,
        maxSynergy: 0,
        totalEarned: 0,
      };
      this._initMarkets();
      this._initBounties();
    }

    _initMarkets() {
      for (const port of this.tradePorts) {
        this.prices[port.id] = {};
        for (const g of this.manifest.goods) {
          const gd = G.GOODS_DATA[g.id];
          let baseMult = 1.0 + (Math.random() - 0.5) * 0.18;
          let stock = 0;
          if (gd.specialty.includes(port.id)) {
            baseMult = 0.66 + Math.random() * 0.12; // 产地低价抄底！
            stock = 5 + Math.floor(Math.random() * 4);
          } else if (gd.highDemand.includes(port.id)) {
            baseMult = 1.32 + Math.random() * 0.22; // 稀缺港高价收购！
            stock = gd.lootOnly ? 0 : (Math.random() < 0.35 ? 1 : 0);
          } else {
            stock = gd.lootOnly ? 0 : (Math.random() < 0.5 ? 2 : 1);
          }
          // 走私货只在黑市堡与海盗王自由城有售
          if (g.id === 'good_contraband') {
            stock = (port.id === 'port_blackmarket' || port.id === 'port_tortuga') ? 3 : 0;
          }
          const hist = [];
          for (let k = 0; k < 12; k++) {
            hist.push(Number((baseMult + (Math.random() - 0.5) * 0.12).toFixed(2)));
          }
          hist.push(Number(baseMult.toFixed(2)));
          this.prices[port.id][g.id] = { mult: baseMult, stock, history: hist };
        }
      }
    }

    _initBounties() {
      this.bounties = G.BOUNTY_TEMPLATES.map((t) => ({
        ...t,
        progress: 0,
        claimed: false,
      }));
    }

    update(dt, onNewsBroadcast) {
      // 每 12 秒全海动态供需波动一次（模拟 NPC 商队买卖）
      this.tickTimer += dt;
      if (this.tickTimer >= 12) {
        this.tickTimer = 0;
        this._simulateMarketTick();
      }

      if (this.activeNews) {
        this.activeNews.timeLeft -= dt;
        if (this.activeNews.timeLeft <= 0) {
          this.activeNews = null;
          this.newsCooldown = 24 + Math.random() * 16;
        }
      } else {
        this.newsCooldown -= dt;
        if (this.newsCooldown <= 0) {
          const ev = G.NEWS_EVENTS[Math.floor(Math.random() * G.NEWS_EVENTS.length)];
          this.activeNews = { ...ev, timeLeft: 95 };
          // 立刻把行情历史顶上去
          const entry = this.prices[ev.port]?.[ev.good];
          if (entry) {
            entry.history.push(Number(ev.mult.toFixed(2)));
            if (entry.history.length > 18) entry.history.shift();
          }
          if (onNewsBroadcast) onNewsBroadcast(this.activeNews);
        }
      }
    }

    _simulateMarketTick() {
      for (const port of this.tradePorts) {
        for (const g of this.manifest.goods) {
          const gd = G.GOODS_DATA[g.id];
          const p = this.prices[port.id][g.id];
          const anchor = gd.specialty.includes(port.id) ? 0.72 : (gd.highDemand.includes(port.id) ? 1.42 : 1.0);
          // 均值回归 + 模拟全服商船随机买卖震荡
          const drift = (anchor - p.mult) * 0.22 + (Math.random() - 0.5) * 0.16;
          p.mult = Math.max(0.55, Math.min(1.95, p.mult + drift));
          // 补货机制（商业投资等级额外提升特产库存上限！）
          const investLv = this.getPortInvestLevel(port.id);
          const stockCap = 8 + investLv * 2;
          if (gd.specialty.includes(port.id) && p.stock < stockCap) p.stock += 1;
          else if (!gd.lootOnly && g.id !== 'good_contraband' && p.stock < 2 && Math.random() < 0.3) p.stock += 1;

          const effective = this.getEffectiveMult(port.id, g.id);
          p.history.push(Number(effective.toFixed(2)));
          if (p.history.length > 18) p.history.shift();
        }
      }
      // 模拟全海 6 位竞争船长动态跑商收益波动（让榜单鲜活起来！）
      for (const rv of this.rivals) {
        const delta = Math.round((Math.random() - 0.36) * 240);
        rv.worth = Math.max(900, Math.min(35000, rv.worth + delta));
      }
    }

    getLeaderboard(playerWorth, playerShipName) {
      const rows = this.rivals.map((r) => ({ ...r, isPlayer: false }));
      rows.push({
        id: 'player', name: '⛵ 你（见习→传奇船长）', npc: 'npc_captain',
        ship: playerShipName || '轻帆商船', worth: Math.round(playerWorth), isPlayer: true,
      });
      rows.sort((a, b) => b.worth - a.worth);
      const playerRank = rows.findIndex((r) => r.isPlayer) + 1;
      return { rows, playerRank };
    }

    getEffectiveMult(portId, goodId) {
      const p = this.prices[portId]?.[goodId];
      if (!p) return 1.0;
      let m = p.mult;
      if (this.activeNews && this.activeNews.port === portId && this.activeNews.good === goodId) {
        m = Math.max(m, this.activeNews.mult);
      }
      return m;
    }

    getBuyPrice(portId, goodId) {
      const gd = G.GOODS_DATA[goodId];
      if (!gd) return 100;
      return Math.round(gd.basePrice * this.getEffectiveMult(portId, goodId));
    }

    // 卖出价 = 港口实时收购价 × 货舱连携倍率 × 丝绸远洋距离溢价！
    getSellPrice(cargoItem, portId, cargoEval = null) {
      const gd = G.GOODS_DATA[cargoItem.id];
      if (!gd) return 50;
      let mult = this.getEffectiveMult(portId, cargoItem.id);

      // 货舱相邻连携倍率（极寒冰×2、香料拼盘、青花瓷完好+60%等）
      let synMult = 1.0;
      if (cargoEval && cargoEval.itemBonuses[cargoItem.uid]) {
        synMult = cargoEval.itemBonuses[cargoItem.uid].priceMult;
      }

      // 皇家锦缎丝远洋跨港溢价（跨八海距离越远越值钱，最高 +115%！）
      let distMult = 1.0;
      if (cargoItem.id === 'good_silk') {
        const dest = this.manifest.islands.find((i) => i.id === portId);
        if (dest && cargoItem.originX != null) {
          const dist = Math.hypot(dest.x - cargoItem.originX, dest.y - cargoItem.originY);
          distMult = 1.0 + Math.min(1.15, dist / 5200);
        }
      }

      // 违禁品在黑市/海盗城之外有走私暴利倍率
      let smuggleMult = 1.0;
      if (cargoItem.id === 'good_contraband' && portId !== 'port_blackmarket' && portId !== 'port_tortuga') {
        smuggleMult = 1.85;
      }

      // 略微防止原地倒买倒卖刷钱：若在买进原港卖出，无突发暴涨时按 92% 回购
      let samePortFactor = 1.0;
      const isBoom = this.activeNews && this.activeNews.port === portId && this.activeNews.good === cargoItem.id;
      if (cargoItem.originPort === portId && !isBoom && cargoItem.buyPrice > 0) {
        samePortFactor = 0.92;
      }

      // 港口商行投资 VIP 收购价加成（Lv.1 +6% / Lv.2 +12% / Lv.3 +18%）
      const investBonus = 1 + this.getPortInvestLevel(portId) * 0.06;

      return Math.max(20, Math.round(gd.basePrice * mult * synMult * distMult * smuggleMult * samePortFactor * investBonus));
    }

    getPortInvestLevel(portId) {
      return Math.max(0, Math.min(3, this.portInvest[portId] || 0));
    }

    getNextInvestTier(portId) {
      const lv = this.getPortInvestLevel(portId);
      return G.PORT_INVEST_TIERS[lv] || null;
    }

    getTotalDividendPerCycle() {
      let sum = 0;
      for (const p of this.tradePorts) {
        const lv = this.getPortInvestLevel(p.id);
        if (lv > 0) sum += G.PORT_INVEST_TIERS[lv - 1].dividend;
      }
      return sum;
    }

    getInvestedPortCount() {
      return this.tradePorts.filter((p) => this.getPortInvestLevel(p.id) > 0).length;
    }

    investPort(portId, currentGold) {
      const tier = this.getNextInvestTier(portId);
      if (!tier) return { ok: false, msg: '该港口商行已投资至最高等级（Lv.3 港口大股东）！' };
      if (currentGold < tier.cost) return { ok: false, msg: `金币不足，升级商行还差 ${tier.cost - currentGold} G` };
      this.portInvest[portId] = tier.level;
      // 立刻为本港特产补充 +2 库存作为投资回馈！
      for (const g of this.manifest.goods) {
        const gd = G.GOODS_DATA[g.id];
        if (gd && gd.specialty.includes(portId) && this.prices[portId]?.[g.id]) {
          this.prices[portId][g.id].stock += 2;
        }
      }
      return { ok: true, tier };
    }

    resetInvestments() {
      for (const p of this.tradePorts) this.portInvest[p.id] = 0;
    }

    onPlayerBuy(portId, goodId) {
      const p = this.prices[portId]?.[goodId];
      if (!p) return;
      p.stock = Math.max(0, p.stock - 1);
      // 玩家大量扫货会小幅推高当地价格（真实供需反馈！）
      p.mult = Math.min(1.95, p.mult + 0.045);
    }

    onPlayerSell(portId, goodId, earnedGold) {
      const p = this.prices[portId]?.[goodId];
      if (p) {
        p.stock = Math.min(12, p.stock + 1);
        // 玩家倾销会小幅压低该港行情
        p.mult = Math.max(0.58, p.mult - 0.055);
      }
      this.stats.sellGold += earnedGold;
      this.stats.totalEarned += earnedGold;
      this.syncBounties();
    }

    recordEvent(type, val = 1) {
      if (type === 'sink_pirate') this.stats.piratesSunk += val;
      if (type === 'open_chest') this.stats.chestsOpened += val;
      if (type === 'slay_boss') this.stats.bossesSlain += val;
      if (type === 'synergy') this.stats.maxSynergy = Math.max(this.stats.maxSynergy, val);
      if (type === 'gold') this.stats.totalEarned = Math.max(this.stats.totalEarned, val);
      this.syncBounties();
    }

    syncBounties() {
      for (const b of this.bounties) {
        if (b.type === 'sell_gold') b.progress = this.stats.sellGold;
        if (b.type === 'sink_pirate') b.progress = this.stats.piratesSunk;
        if (b.type === 'synergy_count') b.progress = this.stats.maxSynergy;
        if (b.type === 'open_chest') b.progress = this.stats.chestsOpened;
        if (b.type === 'slay_boss') b.progress = this.stats.bossesSlain;
        if (b.type === 'total_gold') b.progress = this.stats.totalEarned;
      }
    }

    claimBounty(id) {
      const b = this.bounties.find((x) => x.id === id);
      if (!b || b.claimed || b.progress < b.target) return 0;
      b.claimed = true;
      return b.reward;
    }

    getBestOpportunity() {
      let best = null;
      for (const port of this.tradePorts) {
        for (const g of this.manifest.goods) {
          const m = this.getEffectiveMult(port.id, g.id);
          if (!best || m > best.mult) {
            best = { portId: port.id, portName: port.name, goodId: g.id, goodName: g.name, mult: m };
          }
        }
      }
      return best;
    }

    // 全海/指定港口实时暴利跑商航线推荐器（算入实时供需、丝绸距离溢价、走私倍率与突发商讯！）
    getTopTradeRoutes(fromPortId = null, limit = 3) {
      const routes = [];
      const fromPorts = fromPortId ? this.tradePorts.filter((p) => p.id === fromPortId) : this.tradePorts;
      for (const fp of fromPorts) {
        for (const g of this.manifest.goods) {
          const gd = G.GOODS_DATA[g.id];
          const entry = this.prices[fp.id]?.[g.id];
          if (!gd || gd.lootOnly || !entry || entry.stock <= 0) continue;
          const buyP = this.getBuyPrice(fp.id, g.id);
          const mockItem = { id: g.id, originPort: fp.id, originX: fp.x, originY: fp.y, buyPrice: buyP };
          for (const tp of this.tradePorts) {
            if (tp.id === fp.id) continue;
            const sellP = this.getSellPrice(mockItem, tp.id, null);
            const profit = sellP - buyP;
            if (profit <= 15) continue;
            const pct = Math.round((profit / Math.max(1, buyP)) * 100);
            routes.push({
              fromId: fp.id, fromName: fp.name,
              toId: tp.id, toName: tp.name, toX: tp.x, toY: tp.y,
              goodId: g.id, goodName: g.name, goodFile: g.file,
              buyP, sellP, profit, pct, stock: entry.stock,
            });
          }
        }
      }
      routes.sort((a, b) => b.profit - a.profit || b.pct - a.pct);
      return routes.slice(0, limit);
    }
  }

  G.EconomySystem = EconomySystem;
})(window.SailGame);
