// 《三角舟行动》背包乱斗式「网格货舱 + 40物品相邻连携 + 智能中心寻优」核心引擎
window.SailGame = window.SailGame || {};

(function (G) {
  let _uidSeq = 1;

  class CargoGrid {
    constructor(cols = 6, rows = 4, allowedKind = 'any') {
      this.cols = cols;
      this.rows = rows;
      this.allowedKind = allowedKind; // 'any' | 'good' | 'module'
      this.items = []; // { uid, id, kind('good'|'module'), x, y, w, h, rotated, originPort, originX, originY, buyPrice, damaged }
      this.holding = []; // 临时整理托盘（换船或拖拽整理时绝不丢物品！）
      this.cachedEval = null;
    }

    acceptsKind(kind) {
      if (this.allowedKind === 'any') return true;
      if (Array.isArray(this.allowedKind)) return this.allowedKind.includes(kind);
      if (this.allowedKind === 'good') return kind === 'good' || kind === 'ammo' || kind === 'kit';
      if (this.allowedKind === 'module') return kind === 'module' || kind === 'ammo' || kind === 'kit';
      return this.allowedKind === kind;
    }

    insertItemAt(item, gx, gy, wantRotated = null) {
      if (!item || !this.acceptsKind(item.kind)) return false;
      const rot = wantRotated != null ? !!wantRotated : !!item.rotated;
      const nw = rot ? (item.baseH || item.h) : (item.baseW || item.w);
      const nh = rot ? (item.baseW || item.w) : (item.baseH || item.h);
      if (!this.canPlace(gx, gy, nw, nh, item.uid)) return false;
      item.x = gx; item.y = gy;
      item.rotated = rot; item.w = nw; item.h = nh;
      if (!this.items.some((i) => i.uid === item.uid)) this.items.push(item);
      this.holding = this.holding.filter((i) => i.uid !== item.uid);
      this.invalidate();
      return true;
    }

    resize(newCols, newRows) {
      this.cols = newCols;
      this.rows = newRows;
      // 保留仍在边界内的物品，超出边界的先移入整理托盘再自动放回
      const kept = [];
      const overflow = [];
      for (const it of this.items) {
        if (it.x + it.w <= this.cols && it.y + it.h <= this.rows) kept.push(it);
        else overflow.push(it);
      }
      this.items = kept;
      for (const it of overflow) {
        if (!this.placeAuto(it)) this.holding.push(it);
      }
      this.invalidate();
    }

    invalidate() {
      this.cachedEval = null;
    }

    static resolveKind(id) {
      if (G.GOODS_DATA && G.GOODS_DATA[id]) return 'good';
      if (G.MODULES_DATA && G.MODULES_DATA[id]) return 'module';
      if (G.AMMO_TYPES && G.AMMO_TYPES[id]) return 'ammo';
      if (G.REPAIR_KITS && G.REPAIR_KITS[id]) return 'kit';
      if (G.CARGO_PACKS && G.CARGO_PACKS.some((p) => p.id === id)) return 'pack';
      if (G.ARMORY_RIGS && G.ARMORY_RIGS.some((r) => r.id === id)) return 'rig';
      return 'module';
    }

    makeItem(id, extra = {}) {
      const meta = G.assets.getItemMeta(id);
      const kind = CargoGrid.resolveKind(id);
      const [bw, bh] = meta && meta.size ? meta.size : [1, 1];
      const item = {
        uid: _uidSeq++,
        id,
        kind,
        x: 0,
        y: 0,
        w: bw,
        h: bh,
        baseW: bw,
        baseH: bh,
        rotated: false,
        originPort: extra.originPort || 'port_sunhaven',
        originX: extra.originX || 760,
        originY: extra.originY || 1620,
        buyPrice: extra.buyPrice || 0,
        damaged: false,
      };
      if (kind === 'ammo') {
        const ad = G.AMMO_TYPES[id];
        const maxS = (ad && ad.maxStack) || 60;
        item.maxStack = maxS;
        item.qty = Math.max(1, Math.min(maxS, extra.qty != null ? extra.qty : ((ad && ad.packQty) || 30)));
      }
      if (kind === 'kit') {
        const kt = G.REPAIR_KITS[id];
        const maxH = (kt && kt.maxHp) || 120;
        item.maxHp = maxH;
        item.hpLeft = Math.max(1, Math.min(maxH, extra.hpLeft != null ? extra.hpLeft : maxH));
      }
      return item;
    }

    addAmmo(ammoId, qty = 30) {
      const ad = G.AMMO_TYPES && G.AMMO_TYPES[ammoId];
      if (!ad || !this.acceptsKind('ammo') || qty <= 0) return 0;
      const maxS = ad.maxStack || 60;
      let left = Math.floor(qty);
      let added = 0;
      // 优先合并到已有同类未满弹药堆
      for (const it of this.items) {
        if (left <= 0) break;
        if (it.kind === 'ammo' && it.id === ammoId) {
          const cur = it.qty || 0;
          const room = Math.max(0, maxS - cur);
          if (room > 0) {
            const take = Math.min(room, left);
            it.qty = cur + take;
            left -= take;
            added += take;
          }
        }
      }
      // 剩余弹药新建 1×1 堆叠格
      while (left > 0) {
        const take = Math.min(maxS, left);
        const stack = this.makeItem(ammoId, { qty: take });
        if (!this.placeAuto(stack)) break;
        left -= take;
        added += take;
      }
      if (added > 0) this.invalidate();
      return added;
    }

    getAmmoCount(ammoId) {
      let total = 0;
      for (const it of this.items) {
        if (it.kind === 'ammo' && (!ammoId || it.id === ammoId)) {
          total += it.qty || 0;
        }
      }
      return total;
    }

    consumeAmmo(ammoId, count = 1) {
      if (!ammoId || count <= 0) return 0;
      const stacks = this.items
        .filter((it) => it.kind === 'ammo' && it.id === ammoId && (it.qty || 0) > 0)
        .sort((a, b) => (a.qty || 0) - (b.qty || 0));
      let need = count;
      let used = 0;
      let removedAny = false;
      for (const st of stacks) {
        if (need <= 0) break;
        const take = Math.min(st.qty || 0, need);
        st.qty = (st.qty || 0) - take;
        need -= take;
        used += take;
        if (st.qty <= 0) {
          this.items = this.items.filter((x) => x.uid !== st.uid);
          removedAny = true;
        }
      }
      if (removedAny) this.invalidate();
      return used;
    }

    canPlace(x, y, w, h, ignoreUid = -1) {
      if (x < 0 || y < 0 || x + w > this.cols || y + h > this.rows) return false;
      for (const it of this.items) {
        if (it.uid === ignoreUid) continue;
        if (x < it.x + it.w && x + w > it.x && y < it.y + it.h && y + h > it.y) return false;
      }
      return true;
    }

    findSpot(w, h, ignoreUid = -1) {
      for (let y = 0; y <= this.rows - h; y++) {
        for (let x = 0; x <= this.cols - w; x++) {
          if (this.canPlace(x, y, w, h, ignoreUid)) return { x, y, rotated: false };
        }
      }
      if (w !== h) {
        for (let y = 0; y <= this.rows - w; y++) {
          for (let x = 0; x <= this.cols - h; x++) {
            if (this.canPlace(x, y, h, w, ignoreUid)) return { x, y, rotated: true };
          }
        }
      }
      return null;
    }

    placeAuto(item) {
      if (!item || !this.acceptsKind(item.kind)) return false;
      const spot = this.findSpot(item.baseW || item.w, item.baseH || item.h, item.uid);
      if (!spot) return false;
      item.x = spot.x;
      item.y = spot.y;
      item.rotated = spot.rotated;
      item.w = spot.rotated ? (item.baseH || item.h) : (item.baseW || item.w);
      item.h = spot.rotated ? (item.baseW || item.w) : (item.baseH || item.h);
      if (!this.items.some((i) => i.uid === item.uid)) this.items.push(item);
      this.holding = this.holding.filter((i) => i.uid !== item.uid);
      this.invalidate();
      return true;
    }

    addItem(id, extra = {}) {
      const item = this.makeItem(id, extra);
      if (!this.acceptsKind(item.kind)) return null;
      if (this.placeAuto(item)) return item;
      return null;
    }

    moveItem(uid, newX, newY, wantRotated = null) {
      let item = this.items.find((i) => i.uid === uid);
      let fromHolding = false;
      if (!item) {
        item = this.holding.find((i) => i.uid === uid);
        fromHolding = !!item;
      }
      if (!item) return false;
      const rot = wantRotated != null ? wantRotated : item.rotated;
      const nw = rot ? item.baseH : item.baseW;
      const nh = rot ? item.baseW : item.baseH;
      if (!this.canPlace(newX, newY, nw, nh, uid)) return false;
      item.x = newX;
      item.y = newY;
      item.rotated = rot;
      item.w = nw;
      item.h = nh;
      if (fromHolding) {
        this.holding = this.holding.filter((i) => i.uid !== uid);
        this.items.push(item);
      }
      this.invalidate();
      return true;
    }

    rotateItem(uid) {
      const item = this.items.find((i) => i.uid === uid);
      if (!item || item.baseW === item.baseH) return false;
      const nextRot = !item.rotated;
      const nw = nextRot ? item.baseH : item.baseW;
      const nh = nextRot ? item.baseW : item.baseH;
      // 优先原地旋转，放不下则微调 1 格尝试
      const tries = [[0, 0], [-1, 0], [0, -1], [1, 0], [0, 1], [-1, -1]];
      for (const [dx, dy] of tries) {
        if (this.canPlace(item.x + dx, item.y + dy, nw, nh, uid)) {
          item.x += dx; item.y += dy;
          item.rotated = nextRot; item.w = nw; item.h = nh;
          this.invalidate();
          return true;
        }
      }
      return false;
    }

    moveToHolding(uid) {
      const idx = this.items.findIndex((i) => i.uid === uid);
      if (idx < 0) return false;
      const [item] = this.items.splice(idx, 1);
      this.holding.push(item);
      this.invalidate();
      return true;
    }

    removeItem(uid) {
      const idx = this.items.findIndex((i) => i.uid === uid);
      if (idx >= 0) {
        const [removed] = this.items.splice(idx, 1);
        this.invalidate();
        return removed;
      }
      const hidx = this.holding.findIndex((i) => i.uid === uid);
      if (hidx >= 0) {
        const [removed] = this.holding.splice(hidx, 1);
        this.invalidate();
        return removed;
      }
      return null;
    }

    // 检查两个网格物品是否正交紧邻（共享至少 1 条边）
    areAdjacent(a, b) {
      if (a.uid === b.uid) return false;
      const horizTouch = (a.x + a.w === b.x || b.x + b.w === a.x) && (a.y < b.y + b.h && a.y + a.h > b.y);
      const vertTouch  = (a.y + a.h === b.y || b.y + b.h === a.y) && (a.x < b.x + b.w && a.x + a.w > b.x);
      return horizTouch || vertTouch;
    }

    getNeighbors(item) {
      return this.items.filter((other) => this.areAdjacent(item, other));
    }

    // 遭炮击时：未被「铆钉铁甲板」紧邻保护的青花瓷可能会出现裂纹
    onHullHit(dmg) {
      if (dmg < 10) return [];
      const ev = this.evaluate();
      const cracked = [];
      for (const it of this.items) {
        if (it.id === 'good_porcelain' && !it.damaged) {
          const shielded = ev.itemBonuses[it.uid] && ev.itemBonuses[it.uid].shielded;
          if (!shielded && Math.random() < 0.45) {
            it.damaged = true;
            cracked.push(it);
          }
        }
      }
      if (cracked.length) this.invalidate();
      return cracked;
    }

    // 核心连携结算引擎：实时算出所有连线、武器强化、船只属性与每件货物价值加成！
    evaluate() {
      if (this.cachedEval) return this.cachedEval;

      const links = [];
      const linkSeen = new Set();
      const addLink = (a, b, label, color) => {
        const key = a.uid < b.uid ? `${a.uid}-${b.uid}-${label}` : `${b.uid}-${a.uid}-${label}`;
        if (linkSeen.has(key)) return;
        linkSeen.add(key);
        links.push({ fromUid: a.uid, toUid: b.uid, label, color });
      };

      const itemBonuses = {};
      for (const it of this.items) {
        itemBonuses[it.uid] = {
          priceMult: 1.0,
          tags: [],
          shielded: false,
          dmgMult: 1.0,
          fireRateMult: 1.0,
        };
      }

      const stats = {
        speedBonus: 0,
        speedMult: 1.0,
        dashBonus: 0,
        dashCdReduce: 0,
        ramMult: 1.0,
        hpBonus: 0,
        shieldBonus: 0,
        dmgReduce: 0,
        regenRate: 0,
        visionBonus: 0,
        marketRadar: false,
        lootRange: 0,
        stealthBonus: 0,
        ramDamage: 0,
        antiWhirlpool: false,
        sonarBoost: false,
        hasDashMod: false,
        hasSmokeMod: false,
        hasTorpedoMod: false,
        bountyMult: 1.0,
        tradeBonus: 0,
        critDmgBonus: 0,
        totalWeight: 0,
        weightSlow: 0,
        contrabandHeat: 0,
        cursedCount: 0,
        powderCount: 0,
        weapons: [],
        synergyCount: 0,
      };

      for (const it of this.items) {
        const neighbors = this.getNeighbors(it);
        const gData = G.GOODS_DATA[it.id];
        const mData = G.MODULES_DATA[it.id];

        if (gData) {
          stats.totalWeight += gData.weight;
          if (gData.heat) stats.contrabandHeat += gData.heat;
          if (gData.cursed) stats.cursedCount += 1;

          // 1. 极寒冰保鲜连携：紧邻蓝鳍鱼或朗姆酒 -> 售价 ×2.0！
          if (it.id === 'good_ice') {
            for (const nb of neighbors) {
              if (nb.id === 'good_tuna' || nb.id === 'good_rum') {
                itemBonuses[nb.uid].priceMult *= 2.0;
                itemBonuses[nb.uid].tags.push('❄️极寒保鲜×2');
                addLink(it, nb, '❄️极寒保鲜 ×2售价', '#7de0dc');
              }
            }
          }

          // 2. 黄金番红花拼盘连携：相邻每件不同种类特产货物售价 +15%！
          if (it.id === 'good_spice') {
            const distinct = new Set();
            for (const nb of neighbors) {
              if (nb.kind === 'good' && nb.id !== 'good_spice') {
                distinct.add(nb.id);
                addLink(it, nb, '🌶️香料拼盘 +15%', '#ffae42');
              }
            }
            if (distinct.size > 0) {
              const boost = 1 + distinct.size * 0.15;
              itemBonuses[it.uid].priceMult *= boost;
              itemBonuses[it.uid].tags.push(`🌶️拼盘+${Math.round(distinct.size * 15)}%`);
            }
          }

          // 3. 烘焙咖啡豆提神连携：紧邻疾风副帆 -> 航速额外 +12%！
          if (it.id === 'good_coffee') {
            for (const nb of neighbors) {
              if (nb.id === 'mod_sail') {
                stats.speedMult += 0.12;
                itemBonuses[it.uid].tags.push('☕提神+12%航速');
                addLink(it, nb, '☕咖啡提神 +12%航速', '#e8b36d');
              }
            }
          }

          // 4. 青花御瓷瓶无损品相奖（+60%！）
          if (it.id === 'good_porcelain') {
            if (!it.damaged) {
              itemBonuses[it.uid].priceMult *= 1.6;
              itemBonuses[it.uid].tags.push('🏺完好品相+60%');
            } else {
              itemBonuses[it.uid].priceMult *= 0.65;
              itemBonuses[it.uid].tags.push('💔磕碰裂纹-35%');
            }
          }
          // 4B. 海龙翠鳞连携：紧邻铁甲板 +25HP，紧邻夜明珠/遗物售价 +40%！
          if (it.id === 'good_dragonscale') {
            for (const nb of neighbors) {
              if (nb.id === 'mod_armor') {
                stats.hpBonus += 25;
                addLink(it, nb, '🐉龙鳞淬甲 +25HP', '#4bf2d8');
              } else if (nb.id === 'good_pearl' || nb.id === 'good_relic') {
                itemBonuses[nb.uid].priceMult *= 1.4;
                itemBonuses[nb.uid].tags.push('🐉龙鳞增辉+40%');
                addLink(it, nb, '🐉龙鳞增辉 +40%售价', '#4bf2d8');
              }
            }
          }

          // 4C. 黄金蜜酒连携：紧邻朗姆酒或咖啡豆使其售价 +35%！
          if (it.id === 'good_ambrosia') {
            for (const nb of neighbors) {
              if (nb.id === 'good_rum' || nb.id === 'good_coffee') {
                itemBonuses[nb.uid].priceMult *= 1.35;
                itemBonuses[nb.uid].tags.push('🍯蜜酒陈香+35%');
                addLink(it, nb, '🍯蜜酒陈香 +35%售价', '#ffcb52');
              }
            }
          }

          // 4D. 极地龙涎香调香连携：紧邻番红花或皇家丝绸，双方售价各 +45%！
          if (it.id === 'good_ambergris') {
            for (const nb of neighbors) {
              if (nb.id === 'good_spice' || nb.id === 'good_silk') {
                itemBonuses[it.uid].priceMult *= 1.45;
                itemBonuses[nb.uid].priceMult *= 1.45;
                itemBonuses[it.uid].tags.push('🐋龙涎御香+45%');
                itemBonuses[nb.uid].tags.push('🐋龙涎薰香+45%');
                addLink(it, nb, '🐋极地龙涎调香 双方+45%售价', '#f5c26b');
              }
            }
          }

          // 4E. 远古星图卷轴：紧邻罗盘/金灯或任意紫/金/红珍宝 -> 售价大涨 + 全船航速 +6%！
          if (it.id === 'good_star_chart') {
            for (const nb of neighbors) {
              const nbTier = G.getItemTier ? G.getItemTier(nb.id).id : 1;
              if (nb.id === 'mod_compass' || nb.id === 'mod_lantern') {
                itemBonuses[it.uid].priceMult *= 1.55;
                stats.speedMult += 0.06;
                itemBonuses[it.uid].tags.push('🗺️星图领航+55%价/+6%速');
                addLink(it, nb, '🗺️远古星图领航 +55%售价/+6%航速', '#8ac5ff');
              } else if (nb.kind === 'good' && nbTier >= 4) {
                itemBonuses[it.uid].priceMult *= 1.45;
                stats.speedMult += 0.06;
                itemBonuses[it.uid].tags.push('🗺️星图探秘+45%价/+6%速');
                addLink(it, nb, '🗺️星图探秘 +45%售价/+6%航速', '#8ac5ff');
                break;
              }
            }
          }

          if (it.id === 'good_seawater_filter') {
            stats.regenRate += 3;
            itemBonuses[it.uid].tags.push('净水续航 +3HP/s');
          }
          // 4F. 沉没黄金海王冠（2×3 绝密大红）：四邻每一件贸易货物售价直接 +35%！
          if (it.id === 'good_royal_crown') {
            for (const nb of neighbors) {
              if (nb.kind === 'good') {
                itemBonuses[nb.uid].priceMult *= 1.35;
                itemBonuses[nb.uid].tags.push('👑海王冠+35%');
                addLink(it, nb, '👑沉没海王冠 紧邻货物+35%售价', '#ff4757');
              }
            }
          }

          // 4M. 海洋之泪（1×1 至高绝密大红！）：携舱航速 +8%，四邻所有珍宝售价 +35%！
          if (it.id === 'good_ocean_tear') {
            stats.speedMult += 0.08;
            itemBonuses[it.uid].tags.push('💎海洋之泪+8%航速');
            for (const nb of neighbors) {
              if (nb.kind === 'good') {
                itemBonuses[nb.uid].priceMult *= 1.35;
                itemBonuses[nb.uid].tags.push('💎海洋之泪+35%');
                addLink(it, nb, '💎海洋之泪增辉 紧邻藏品+35%售价', '#4bf2e8');
              }
            }
          }

          // 4N. 亚特兰蒂斯黄金浑天仪（2×3 绝密大红）：测绘视野 +200，四邻星图/珍宝 +30%！
          if (it.id === 'good_atlantis_astrolabe') {
            stats.visionBonus += 200;
            itemBonuses[it.uid].tags.push('🧭浑天仪+200视野');
            for (const nb of neighbors) {
              if (nb.kind === 'good') {
                itemBonuses[nb.uid].priceMult *= 1.30;
                itemBonuses[nb.uid].tags.push('🧭浑天星象+30%');
                addLink(it, nb, '🧭黄金浑天仪 四邻藏品+30%售价', '#ff4757');
              }
            }
          }

          // 4O. 海神三叉戟黄金巨像（2×3 绝密大红）：携舱暴击伤害 +15%，四邻货物 +30%！
          if (it.id === 'good_poseidon_statue') {
            stats.critDmgBonus += 0.15;
            itemBonuses[it.uid].tags.push('🔱海神像+15%暴伤');
            for (const nb of neighbors) {
              if (nb.kind === 'good') {
                itemBonuses[nb.uid].priceMult *= 1.30;
                itemBonuses[nb.uid].tags.push('🔱海神加护+30%');
                addLink(it, nb, '🔱海神黄金巨像 四邻货物+30%售价', '#ff4757');
              }
            }
          }

          // 4P. 深海巨龙琥珀心（2×3 绝密大红）：紧邻海龙翠鳞/火凤羽双方暴涨 +45%！
          if (it.id === 'good_dragon_amber') {
            for (const nb of neighbors) {
              if (nb.id === 'good_dragonscale' || nb.id === 'good_phoenix_feather' || nb.id === 'good_ocean_tear') {
                itemBonuses[it.uid].priceMult *= 1.45;
                itemBonuses[nb.uid].priceMult *= 1.45;
                itemBonuses[it.uid].tags.push('🐉龙心共鸣+45%');
                itemBonuses[nb.uid].tags.push('🐉龙心增辉+45%');
                addLink(it, nb, '🐉深海巨龙琥珀心 双方+45%售价', '#ff7426');
              }
            }
          }

          // 4Q. 皇家传国金帆船模（2×3 绝密大红）：紧邻金锭/丝绸/青花瓷使其售价 +40%！
          if (it.id === 'good_golden_flagship') {
            for (const nb of neighbors) {
              if (nb.id === 'good_goldbar' || nb.id === 'good_silk' || nb.id === 'good_porcelain') {
                itemBonuses[nb.uid].priceMult *= 1.40;
                itemBonuses[nb.uid].tags.push('⛵金帆传世+40%');
                addLink(it, nb, '⛵皇家传国金帆 紧邻珍货+40%售价', '#facc15');
              }
            }
          }

          // 4G. 海王黄金圣杯：紧邻朗姆酒或黄金蜜酒时，双方售价各暴涨 +45%！
          if (it.id === 'good_chalice') {
            for (const nb of neighbors) {
              if (nb.id === 'good_rum' || nb.id === 'good_ambrosia') {
                itemBonuses[it.uid].priceMult *= 1.45;
                itemBonuses[nb.uid].priceMult *= 1.45;
                itemBonuses[it.uid].tags.push('🍷圣杯御酿+45%');
                itemBonuses[nb.uid].tags.push('🍷圣杯陈酿+45%');
                addLink(it, nb, '🍷海王圣杯御酿 双方+45%售价', '#ffe57f');
              }
            }
          }

          // 4H. 招财黑猫金偶：携舱赏金 +15%！紧邻金算盘或 >=2 件货物，自身售价 +40%！
          if (it.id === 'good_cat_idol') {
            stats.bountyMult += 0.15;
            itemBonuses[it.uid].tags.push('🐈‍⬛携舱赏金+15%');
            const adjAbacus = neighbors.find((nb) => nb.id === 'mod_abacus');
            const adjGoods = neighbors.filter((nb) => nb.kind === 'good');
            if (adjAbacus || adjGoods.length >= 2) {
              itemBonuses[it.uid].priceMult *= 1.40;
              itemBonuses[it.uid].tags.push('🐈‍⬛招财进宝+40%');
              addLink(it, adjAbacus || adjGoods[0], '🐈‍⬛黑猫招财 售价+40%', '#ffe57f');
            }
          }

          // 4I. 人鱼金竖琴：在舱每时每刻温柔恢复 +3 HP/s！紧邻夜明珠/星图/圣杯，双方售价各 +40%！
          if (it.id === 'good_siren_harp') {
            stats.regenRate += 3.0;
            itemBonuses[it.uid].tags.push('🎵仙乐回血+3/s');
            for (const nb of neighbors) {
              if (nb.id === 'good_pearl' || nb.id === 'good_star_chart' || nb.id === 'good_chalice') {
                itemBonuses[it.uid].priceMult *= 1.40;
                itemBonuses[nb.uid].priceMult *= 1.40;
                itemBonuses[it.uid].tags.push('🎵人鱼仙乐+40%');
                itemBonuses[nb.uid].tags.push('🎵琴音增辉+40%');
                addLink(it, nb, '🎵人鱼金竖琴共鸣 双方+40%售价', '#7de0dc');
              }
            }
          }

          // 4J. 星海鲸魄晶石：紧邻人鱼竖琴/星图/夜明珠/古遗物，双方售价各暴涨 +45%！
          if (it.id === 'good_whale_crystal') {
            for (const nb of neighbors) {
              if (['good_siren_harp', 'good_star_chart', 'good_pearl', 'good_relic'].includes(nb.id)) {
                itemBonuses[it.uid].priceMult *= 1.45;
                itemBonuses[nb.uid].priceMult *= 1.45;
                itemBonuses[it.uid].tags.push('🐋鲸魄共鸣+45%');
                itemBonuses[nb.uid].tags.push('🐋星海增辉+45%');
                addLink(it, nb, '🐋星海鲸魄共鸣 双方+45%售价', '#4bf2d8');
              }
            }
          }

          // 4K. 烈焰火凤羽：紧邻沉没皇冠/极地龙涎香/黄金番红花，双方售价各暴涨 +45%！
          if (it.id === 'good_phoenix_feather') {
            for (const nb of neighbors) {
              if (['good_royal_crown', 'good_ambergris', 'good_spice'].includes(nb.id)) {
                itemBonuses[it.uid].priceMult *= 1.45;
                itemBonuses[nb.uid].priceMult *= 1.45;
                itemBonuses[it.uid].tags.push('🔥火凤炽辉+45%');
                itemBonuses[nb.uid].tags.push('🔥凤羽增价+45%');
                addLink(it, nb, '🔥烈焰火凤羽共鸣 双方+45%售价', '#ff7a3b');
              }
            }
          }

          // 4L. 人鱼碧蓝星泪：携舱每秒温柔回血 +2 HP/s！紧邻人鱼竖琴/星海鲸魄/火凤羽/夜明珠，双方售价各暴涨 +50%！
          if (it.id === 'good_mermaid_tear') {
            stats.regenRate += 2.0;
            itemBonuses[it.uid].tags.push('💧星泪回血+2/s');
            for (const nb of neighbors) {
              if (['good_siren_harp', 'good_whale_crystal', 'good_phoenix_feather', 'good_pearl'].includes(nb.id)) {
                itemBonuses[it.uid].priceMult *= 1.50;
                itemBonuses[nb.uid].priceMult *= 1.50;
                itemBonuses[it.uid].tags.push('💧星泪晶辉+50%');
                itemBonuses[nb.uid].tags.push('💧人鱼增辉+50%');
                addLink(it, nb, '💧人鱼碧蓝星泪共鸣 双方+50%售价', '#5ce1ff');
              }
            }
          }
        }

        if (mData) {
          stats.totalWeight += mData.weight;
          if (mData.speedBonus) stats.speedBonus += mData.speedBonus;
          if (mData.dashBonus) stats.dashBonus += mData.dashBonus;
          if (mData.dashCdReduce) stats.dashCdReduce = Math.min(0.45, stats.dashCdReduce + mData.dashCdReduce);
          if (mData.hpBonus) stats.hpBonus += mData.hpBonus;
          if (mData.shieldBonus) stats.shieldBonus += mData.shieldBonus;
          if (mData.dmgReduce) stats.dmgReduce += mData.dmgReduce;
          if (mData.regenRate) stats.regenRate += mData.regenRate;
          if (mData.visionBonus) stats.visionBonus += mData.visionBonus;
          if (mData.marketRadar) stats.marketRadar = true;
          if (mData.lootRange) stats.lootRange += mData.lootRange;
          if (mData.stealthBonus) stats.stealthBonus += mData.stealthBonus;
          if (mData.ramDamage) stats.ramDamage += mData.ramDamage;
          if (mData.antiWhirlpool) stats.antiWhirlpool = true;
          if (mData.sonarBoost) stats.sonarBoost = true;
          if (mData.unlocksDash) stats.hasDashMod = true;
          if (mData.unlocksSmoke) stats.hasSmokeMod = true;
          if (mData.unlocksTorpedo) stats.hasTorpedoMod = true;
          if (it.id === 'mod_powder') stats.powderCount += 1;

          // 5B. 黄金大算盘：武器库装入即享全海卖价 +10%（紧邻罗盘再 +8%）；若混放紧邻货物亦享 +25%！
          if (it.id === 'mod_abacus') {
            stats.tradeBonus += (mData.tradeBonus || 0.10);
            itemBonuses[it.uid].tags.push('🧮金算盘全海+10%卖价');
            for (const nb of neighbors) {
              if (nb.id === 'mod_compass') {
                stats.tradeBonus += 0.08;
                itemBonuses[it.uid].tags.push('🧭商路精算+8%卖价');
                addLink(it, nb, '🧮金算盘×罗盘 全海卖价+8%', '#ffe57f');
              } else if (nb.kind === 'good') {
                itemBonuses[nb.uid].priceMult *= 1.25;
                itemBonuses[nb.uid].tags.push('🧮金算盘+25%');
                addLink(it, nb, '🧮黄金大算盘 +25%售价', '#ffe57f');
              }
            }
          }

          // 5E. 武器库纯模块连携：铁甲板 + 修船台 -> 铜墙铁壁 +6% 减伤；破浪撞角 + 副帆 -> +25% 撞伤
          if (it.id === 'mod_armor') {
            for (const nb of neighbors) {
              if (nb.id === 'mod_repair') {
                stats.dmgReduce += 0.06;
                itemBonuses[it.uid].tags.push('🛡️铁壁修补+6%减伤');
                addLink(it, nb, '🛡️铁甲×修船台 额外+6%减伤', '#9db3db');
              }
            }
          }
          if (it.id === 'mod_ram') {
            for (const nb of neighbors) {
              if (nb.id === 'mod_sail') {
                stats.ramMult += 0.25;
                itemBonuses[it.uid].tags.push('🦏疾风冲锋+25%撞伤');
                addLink(it, nb, '🦏破浪撞角×副帆 +25%撞伤', '#5ca8eb');
              }
            }
          }

          // 5C. 海神庇护晶盾仪：紧邻铆钉铁甲板或木工修船台额外 +35 HP！
          if (it.id === 'mod_aegis_shield') {
            for (const nb of neighbors) {
              if (nb.id === 'mod_armor' || nb.id === 'mod_repair') {
                stats.hpBonus += 35;
                itemBonuses[it.uid].tags.push('🛡️晶盾共鸣+35HP');
                addLink(it, nb, '🛡️海神晶盾护甲 +35HP', '#4bf2d8');
              }
            }
          }

          // 5D. 蒸汽涡轮增压器：紧邻疾风副帆或精钢破浪撞角，额外 +0.25s 疾驰时长且撞角伤害 +25%！
          if (it.id === 'mod_overclock_turbine') {
            for (const nb of neighbors) {
              if (nb.id === 'mod_sail' || nb.id === 'mod_ram') {
                stats.dashBonus += 0.25;
                stats.ramMult += 0.25;
                itemBonuses[it.uid].tags.push('⚙️涡轮超频+25%疾驰/撞伤');
                addLink(it, nb, '⚙️蒸汽涡轮增压 疾驰/撞角+25%', '#4bf2d8');
              }
            }
          }

          // 5. 铆钉铁甲板护航青花瓷：紧邻青花瓷防破损！
          if (it.id === 'mod_armor') {
            for (const nb of neighbors) {
              if (nb.id === 'good_porcelain') {
                itemBonuses[nb.uid].shielded = true;
                itemBonuses[nb.uid].tags.push('🛡️铁甲防碎');
                addLink(it, nb, '🛡️铁甲防碎保护', '#9db3db');
              }
            }
          }
        }
      }

      // 第二轮：结算所有火炮武器及其相邻的「黑火药桶」「朗姆酒」「极寒冰」「提督望远镜」连携！
      for (const it of this.items) {
        const mData = G.MODULES_DATA[it.id];
        if (!mData || mData.kind !== 'weapon') continue;
        const neighbors = this.getNeighbors(it);
        let fireRateMult = 1.0;
        let dmgMult = 1.0;
        let rangeMult = 1.0;
        let critChance = 0.0;
        let chainBonus = 0;
        let bonusArmorPen = 0;
        let bonusBurnDmg = 0;
        let lifesteal = mData.lifesteal || 0;
        let phoenixNova = false;

        // 装备区弹药×武器相邻联动（像火药桶一样！紧邻装弹直接激发射速/增伤/破甲/暴击连线！）
        const adjAmmos = neighbors
          .filter((nb) => nb.kind === 'ammo' && (nb.qty || 0) > 0 && G.AMMO_TYPES && G.AMMO_TYPES[nb.id])
          .sort((a, b) => (G.AMMO_TYPES[b.id].tier || 1) - (G.AMMO_TYPES[a.id].tier || 1));
        adjAmmos.forEach((nb, idx) => {
          const ad = G.AMMO_TYPES[nb.id];
          const scale = idx === 0 ? 1.0 : 0.4; // 主贴弹药 100% 满联动，多盒副弹药 40% 叠加防失衡
          const fr = (ad.linkFireRate || 0.12) * scale;
          const dm = (ad.linkDmg || 0.05) * scale;
          const pn = (ad.linkPen || 0) * scale;
          const cr = (ad.linkCrit || 0) * scale;
          const rg = (ad.linkRange || 0) * scale;
          fireRateMult += fr;
          dmgMult += dm;
          bonusArmorPen += pn;
          critChance += cr;
          rangeMult += rg;
          if (ad.linkBurn) bonusBurnDmg = Math.max(bonusBurnDmg, ad.linkBurn);
          const parts = [`+${Math.round(fr * 100)}%射速`, `+${Math.round(dm * 100)}%伤`];
          if (pn > 0.005) parts.push(`+${Math.round(pn * 100)}%破甲`);
          if (cr > 0.005) parts.push(`+${Math.round(cr * 100)}%暴击`);
          if (ad.linkBurn) parts.push('灼烧');
          const tagStr = `💥${ad.short}联动 ${parts.join('/')}`;
          itemBonuses[it.uid].tags.push(tagStr);
          if (itemBonuses[nb.uid]) itemBonuses[nb.uid].tags.push(`🔗供弹增幅→${G.assets.getItemMeta(it.id)?.name || '火炮'}`);
          addLink(nb, it, tagStr, ad.color || '#ffe57f');
        });

        for (const nb of neighbors) {
          if (nb.id === 'mod_powder') {
            fireRateMult += 0.45;
            dmgMult += (it.id === 'mod_flamethrower' ? 0.50 : 0.25);
            itemBonuses[it.uid].tags.push(it.id === 'mod_flamethrower' ? '💣火药龙炎+45%射速/+50%伤' : '💣火药桶+45%射速/+25%伤');
            addLink(nb, it, it.id === 'mod_flamethrower' ? '💣火药桶助燃 龙炎+50%伤害' : '💣火药桶 +45%射速/+25%伤', '#ff6352');
          } else if (nb.id === 'good_rum') {
            fireRateMult += 0.20;
            if (it.id === 'mod_flamethrower') {
              dmgMult += 0.35;
              itemBonuses[it.uid].tags.push('🔥烈酒助燃+35%炎伤');
              addLink(nb, it, '🔥朗姆酒助燃 龙炎+35%伤害', '#ff8547');
            } else {
              itemBonuses[it.uid].tags.push('🍺朗姆士气+20%装填');
              addLink(nb, it, '🍺朗姆酒士气 +20%射速', '#ffca59');
            }
          } else if (it.id === 'mod_freezer' && (nb.id === 'good_ice' || nb.id === 'mod_anchor_charm')) {
            const b = nb.id === 'good_ice' ? 0.50 : 0.35;
            dmgMult += b;
            itemBonuses[it.uid].tags.push(`❄️极冰充能+${Math.round(b * 100)}%冰伤`);
            addLink(nb, it, `❄️极冰充能 冰炮+${Math.round(b * 100)}%伤害`, '#7de0dc');
          } else if (it.id === 'mod_prism_laser' && (nb.id === 'mod_aegis_shield' || nb.id === 'mod_sonar_bell')) {
            dmgMult += 0.30;
            itemBonuses[it.uid].tags.push('激光聚能 +30%伤');
            addLink(nb, it, '激光聚能 +30%伤', '#ff2e55');
          } else if (it.id === 'mod_trident' && (nb.id === 'good_pearl' || nb.id === 'mod_aegis_shield' || nb.id === 'mod_sonar_bell')) {
            const b = nb.id === 'good_pearl' ? 0.45 : 0.40;
            dmgMult += b;
            chainBonus += 1;
            itemBonuses[it.uid].tags.push(`⚡充能引雷+${Math.round(b * 100)}%伤/+1连锁`);
            addLink(nb, it, `⚡雷霆充能 三叉戟+${Math.round(b * 100)}%伤害/+1连锁`, '#4bf2d8');
          } else if (it.id === 'mod_soul_cannon' && (nb.id === 'good_whale_crystal' || nb.id === 'good_relic' || nb.id === 'mod_bell' || nb.id === 'mod_aegis_shield')) {
            const b = (nb.id === 'good_whale_crystal' || nb.id === 'good_relic') ? 0.50 : 0.45;
            dmgMult += b;
            lifesteal = Math.max(lifesteal, 0.30);
            itemBonuses[it.uid].tags.push(`👻噬魂增幅+${Math.round(b * 100)}%伤/30%吸血`);
            addLink(nb, it, `👻噬魂增幅 魔炮+${Math.round(b * 100)}%伤害/30%吸血`, '#8a5bd6');
          } else if (it.id === 'mod_flamethrower' && nb.id === 'mod_armor') {
            dmgMult += 0.30;
            itemBonuses[it.uid].tags.push('🔥重甲龙炎+30%伤');
            addLink(nb, it, '🔥重甲护炉 龙炎炮+30%伤害', '#ff8547');
          } else if ((it.id === 'mod_flamethrower' || it.id === 'mod_mortar') && nb.id === 'good_phoenix_feather') {
            dmgMult += 0.55;
            phoenixNova = true;
            itemBonuses[it.uid].tags.push('🔥火凤炽炎+55%伤/凤翼爆');
            addLink(nb, it, '🔥烈焰火凤羽 +55%伤害+火凤双翼爆裂', '#ff7a3b');
          } else if (nb.id === 'mod_spyglass') {
            rangeMult += 0.25;
            critChance += 0.15;
            itemBonuses[it.uid].tags.push('🔭望远镜+25%射程/+15%暴击');
            addLink(nb, it, '🔭提督望远镜 +25%射程/+15%暴击', '#ffcb52');
          } else if (nb.id === 'mod_anchor_charm') {
            fireRateMult += 0.18;
            itemBonuses[it.uid].tags.push('⚓定风稳炮+18%射速');
            addLink(nb, it, '⚓定风锚符 火炮+18%射速', '#4bf2d8');
          }
        }
        itemBonuses[it.uid].fireRateMult = fireRateMult;
        itemBonuses[it.uid].dmgMult = dmgMult;
        itemBonuses[it.uid].bonusArmorPen = bonusArmorPen;

        stats.weapons.push({
          uid: it.uid,
          id: it.id,
          weaponType: mData.weaponType,
          dmg: Math.round(mData.dmg * dmgMult),
          cd: Math.max(0.24, mData.cd / fireRateMult),
          range: Math.round(mData.range * rangeMult),
          projSpeed: mData.projSpeed,
          count: mData.count || 1,
          spread: mData.spread || 0,
          aoe: mData.aoe || 0,
          slow: mData.slow || 0,
          knockback: mData.knockback || 0,
          burnDmg: Math.max(mData.burnDmg || 0, bonusBurnDmg),
          bonusArmorPen,
          chainCount: (mData.chainCount || 0) + chainBonus,
          lifesteal,
          phoenixNova,
          critChance: Math.min(0.75, critChance),
          pullLoot: !!mData.pullLoot,
          timer: 0,
        });
      }

      // 若玩家把所有炮都卖光了，保留一门船体自带的基础小舷炮防卡死
      if (stats.weapons.length === 0) {
        stats.weapons.push({
          uid: -1, id: 'base_gun', weaponType: 'cannon',
          dmg: 14, cd: 1.35, range: 360, projSpeed: 440, count: 1, spread: 0, aoe: 0, slow: 0, pullLoot: false, timer: 0,
        });
      }

      stats.dmgReduce = Math.min(0.55, stats.dmgReduce);
      stats.stealthBonus = Math.min(0.75, stats.stealthBonus);
      // 轻量化满载负重：超过 12 点重量才开始温和降速，最多降 22%，鼓励买副帆或大船！
      stats.weightSlow = Math.min(0.22, Math.max(0, (stats.totalWeight - 12) * 0.0085));
      stats.synergyCount = links.length;

      this.cachedEval = { links, itemBonuses, stats };
      return this.cachedEval;
    }

    // 计算当前货舱所有货物的估算总价值（供 HUD 实时显示搜打撤身价！）
    estimateCargoValue(economy, portId = null) {
      const ev = this.evaluate();
      let total = 0;
      for (const it of this.items) {
        if (it.kind !== 'good') continue;
        const unit = economy ? economy.getSellPrice(it, portId || it.originPort, ev) : (G.GOODS_DATA[it.id]?.basePrice || 100);
        total += unit;
      }
      return Math.round(total);
    }

    // 被击沉时：掉落所有可交易货物（保留模块或掉落一部分货物到海面，绝不恶性清零船只与基础火炮！）
    dropGoodsOnSink() {
      const dropped = [];
      const kept = [];
      for (const it of this.items) {
        if (it.kind === 'good') dropped.push(it);
        else kept.push(it);
      }
      this.items = kept;
      this.invalidate();
      return dropped;
    }

    // 智能连携一键整理：多策略搜索最高连携数量的最佳紧凑排布！
    smartAutoPack() {
      const all = [...this.items, ...this.holding];
      const allWeapons = Object.keys(G.MODULES_DATA).filter(id => G.MODULES_DATA[id].kind === 'weapon');
      const allAmmos = [...G.AMMO_ORDER].reverse();
      const wantsAdj = {
        mod_powder: allWeapons,
        mod_spyglass: allWeapons,
        mod_anchor_charm: allWeapons,
        ...Object.fromEntries(allAmmos.map(id => [id, allWeapons])),
        mod_prism_laser: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'mod_aegis_shield', 'mod_sonar_bell'],
        mod_swivel: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm'],
        mod_musket_rack: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm'],
        mod_culverin: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm'],
        mod_chain_shot: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm'],
        mod_carronade: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm'],
        mod_twin_brass: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm'],
        mod_soul_cannon: [...allAmmos, 'good_whale_crystal', 'good_relic', 'mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'good_rum'],
        good_whale_crystal: ['mod_soul_cannon', 'good_siren_harp', 'good_star_chart', 'good_pearl', 'good_relic', 'good_mermaid_tear'],
        good_phoenix_feather: ['mod_flamethrower', 'mod_mortar', 'good_royal_crown', 'good_ambergris', 'good_spice', 'good_mermaid_tear'],
        good_mermaid_tear: ['good_siren_harp', 'good_whale_crystal', 'good_phoenix_feather', 'good_pearl'],
        mod_aegis_shield: ['mod_armor', 'mod_repair'],
        mod_overclock_turbine: ['mod_sail', 'mod_ram'],
        mod_ram: ['mod_overclock_turbine'],
        good_cat_idol: ['mod_abacus', 'good_royal_crown', 'good_rum', 'good_spice'],
        good_siren_harp: ['good_pearl', 'good_star_chart', 'good_chalice', 'good_whale_crystal', 'good_mermaid_tear'],
        good_rum: ['good_chalice', ...allWeapons, 'good_ice'],
        good_ice: ['good_tuna', 'good_rum', 'mod_freezer'],
        mod_freezer: [...allAmmos, 'good_ice', 'mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'good_rum'],
        mod_flamethrower: [...allAmmos, 'mod_powder', 'good_rum', 'mod_spyglass', 'mod_anchor_charm', 'good_phoenix_feather'],
        mod_trident: [...allAmmos, 'good_pearl', 'mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'good_rum'],
        good_pearl: ['mod_trident', 'good_dragonscale', 'good_siren_harp', 'good_whale_crystal', 'good_mermaid_tear'],
        good_chalice: ['good_rum', 'good_ambrosia', 'good_siren_harp'],
        good_ambergris: ['good_spice', 'good_silk', 'good_phoenix_feather'],
        good_star_chart: ['mod_compass', 'mod_lantern', 'good_siren_harp', 'good_whale_crystal'],
        mod_compass: ['good_star_chart'],
        mod_lantern: ['good_star_chart'],
        mod_armor: ['good_porcelain', 'good_dragonscale', 'mod_aegis_shield'],
        mod_repair: ['mod_aegis_shield'],
        mod_abacus: ['good_rum', 'good_spice', 'good_silk', 'good_porcelain', 'good_tuna', 'good_ice', 'good_coffee', 'good_pearl', 'good_goldbar', 'good_contraband', 'good_relic', 'good_dragonscale', 'good_ambrosia', 'good_ambergris', 'good_star_chart', 'good_chalice', 'good_cat_idol', 'good_siren_harp', 'good_whale_crystal', 'good_phoenix_feather', 'good_mermaid_tear'],
        good_royal_crown: ['good_rum', 'good_spice', 'good_silk', 'good_porcelain', 'good_tuna', 'good_ice', 'good_coffee', 'good_pearl', 'good_goldbar', 'good_contraband', 'good_relic', 'good_dragonscale', 'good_ambrosia', 'good_ambergris', 'good_star_chart', 'good_chalice', 'good_cat_idol', 'good_siren_harp', 'good_whale_crystal', 'good_phoenix_feather', 'good_mermaid_tear'],
        good_dragonscale: ['mod_armor', 'good_pearl', 'good_relic'],
        good_ambrosia: ['good_chalice', 'good_rum', 'good_coffee'],
        good_coffee: ['mod_sail'],
        good_spice: ['good_ambergris', 'good_rum', 'good_silk', 'good_tuna', 'good_coffee', 'good_porcelain', 'good_ice', 'good_goldbar', 'good_pearl', 'good_siren_harp', 'good_cat_idol', 'good_phoenix_feather', 'good_mermaid_tear'],
        good_silk: ['good_ambergris', 'good_spice'],
        mod_cannon: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'good_rum'],
        mod_mortar: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'good_rum', 'good_phoenix_feather'],
        mod_scatter: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'good_rum'],
        mod_harpoon: [...allAmmos, 'mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'good_rum'],
        good_tuna: ['good_ice', 'good_spice'],
        good_porcelain: ['good_armor', 'mod_armor', 'good_spice'],
        mod_sail: ['good_coffee', 'mod_overclock_turbine'],
      };

      // 四向中心枢纽（含弹药盒/火药桶/望远镜/定风锚符/金算盘/皇冠）优先坐镇棋盘内格，四面围满最大化连携！
      const centerHubs = new Set(['mod_abacus', 'good_royal_crown', 'mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'good_spice', 'good_siren_harp', ...allAmmos]);

      // 成对连携优先级排序：让互为连携的物品紧挨着依序落位！
      const pairWeight = (id) => {
        if (allWeapons.includes(id)) return 100;
        if (allAmmos.includes(id) || ['mod_powder', 'mod_spyglass', 'mod_anchor_charm', 'good_whale_crystal', 'good_phoenix_feather', 'good_pearl', 'good_rum'].includes(id)) return 95;
        if (['good_royal_crown', 'mod_abacus', 'good_chalice', 'good_siren_harp', 'good_mermaid_tear', 'good_cat_idol'].includes(id)) return 90;
        if (['good_tuna', 'good_ice'].includes(id)) return 85;
        if (['good_porcelain', 'mod_armor', 'mod_aegis_shield', 'mod_repair'].includes(id)) return 75;
        if (['good_ambergris', 'good_silk', 'good_spice', 'good_star_chart'].includes(id)) return 70;
        if (['mod_sail', 'mod_overclock_turbine', 'mod_ram', 'good_coffee', 'mod_compass', 'mod_lantern'].includes(id)) return 65;
        return 20;
      };

      const orderings = [
        // 策略1：按连携对成组紧跟落位（火炮→火药桶，鱼→冰，瓷→铁甲）
        [...all].sort((a, b) => pairWeight(b.id) - pairWeight(a.id) || (b.baseW * b.baseH) - (a.baseW * a.baseH)),
        // 策略2：大件优先 + 连携件紧跟
        [...all].sort((a, b) => (b.baseW * b.baseH) - (a.baseW * a.baseH) || pairWeight(b.id) - pairWeight(a.id)),
        // 策略3：连携触发器先占中心位，再围着摆目标物
        [...all].sort((a, b) => (wantsAdj[b.id]?.length || 0) - (wantsAdj[a.id]?.length || 0) || (b.baseW * b.baseH) - (a.baseW * a.baseH)),
        // 策略4：四向核心枢纽率先占据货舱腹地，其余货品环绕贴满四邻！
        [...all].sort((a, b) => (centerHubs.has(b.id) ? 1 : 0) - (centerHubs.has(a.id) ? 1 : 0) || (wantsAdj[b.id]?.length || 0) - (wantsAdj[a.id]?.length || 0)),
      ];

      let bestLayout = null;
      let bestMetric = -1;

      for (let oi = 0; oi < orderings.length; oi++) {
        this.items = [];
        this.holding = [];
        for (const orig of orderings[oi]) {
          const it = { ...orig };
          const targets = wantsAdj[it.id] || [];
          const isHub = centerHubs.has(it.id);
          let bestSpot = null, bestScore = -1e9;
          const rots = it.baseW === it.baseH ? [false] : (oi >= 2 ? [true, false] : [false, true]);

          for (const rot of rots) {
            const w = rot ? it.baseH : it.baseW;
            const h = rot ? it.baseW : it.baseH;
            for (let y = 0; y <= this.rows - h; y++) {
              for (let x = 0; x <= this.cols - w; x++) {
                if (!this.canPlace(x, y, w, h, it.uid)) continue;
                let score = 0;
                const probe = { uid: -999, x, y, w, h };
                for (const placed of this.items) {
                  if (targets.includes(placed.id) && this.areAdjacent(probe, placed)) score += 30;
                  else if ((wantsAdj[placed.id] || []).includes(it.id) && this.areAdjacent(probe, placed)) score += 30;
                }
                // 枢纽型四向增益物（金算盘/皇冠/火药桶等）优先贴近棋盘内腹，获得 4 边满邻位！
                if (isHub && oi === 3) {
                  const cx = x + w * 0.5, cy = y + h * 0.5;
                  const distMid = Math.abs(cx - this.cols * 0.5) + Math.abs(cy - this.rows * 0.5);
                  score += (6 - distMid) * 4.5;
                } else {
                  score += (this.rows - y) * 0.2 + (this.cols - x) * 0.1;
                }
                if (score > bestScore) { bestScore = score; bestSpot = { x, y, w, h, rot }; }
              }
            }
          }
          if (bestSpot) {
            it.x = bestSpot.x; it.y = bestSpot.y; it.w = bestSpot.w; it.h = bestSpot.h; it.rotated = bestSpot.rot;
            this.items.push(it);
          } else {
            this.holding.push(it);
          }
        }
        this.invalidate();
        const ev = this.evaluate();
        const metric = this.items.length * 100 + ev.stats.synergyCount * 25;
        if (metric > bestMetric) {
          bestMetric = metric;
          bestLayout = { items: this.items.map((i) => ({ ...i })), holding: this.holding.map((i) => ({ ...i })) };
        }
      }

      if (bestLayout) {
        this.items = bestLayout.items;
        this.holding = bestLayout.holding;
      }
      this.invalidate();
      return this.evaluate();
    }

    // 智能货舱连携教练：实时扫描当前货舱，提示尚未紧邻摆放的现成连携，或推荐下一件最佳配对神器！
    getSynergyCoachHints() {
      const hints = [];
      const pairs = [
        ['mod_powder', ['mod_cannon', 'mod_mortar', 'mod_scatter', 'mod_harpoon', 'mod_freezer', 'mod_flamethrower', 'mod_trident', 'mod_soul_cannon'], '把「黑火药桶」紧贴火炮，立刻飙升 +45% 射速与伤害！'],
        ['mod_spyglass', ['mod_cannon', 'mod_mortar', 'mod_scatter', 'mod_harpoon', 'mod_freezer', 'mod_flamethrower', 'mod_trident', 'mod_soul_cannon'], '把「提督望远镜」贴紧火炮，解锁 +25% 射程与 15% 暴击！'],
        ['good_ice', ['good_tuna', 'good_rum', 'mod_freezer'], '把「万年极寒冰」紧贴蓝鳍鱼/朗姆酒（售价×2）或寒晶冰炮（+50%伤）！'],
        ['good_phoenix_feather', ['mod_flamethrower', 'mod_mortar', 'good_royal_crown', 'good_ambergris', 'good_spice'], '把「烈焰火凤羽」紧贴龙炎炮/迫击炮触发火凤爆裂（+55%伤）或贴香辛/皇冠 +45%价！'],
        ['good_whale_crystal', ['mod_soul_cannon', 'good_siren_harp', 'good_mermaid_tear', 'good_pearl'], '把「星海鲸魄晶石」紧贴幽灵噬魂魔炮升至 30% 吸血，或贴人鱼星泪/竖琴暴涨售价！'],
        ['good_mermaid_tear', ['good_siren_harp', 'good_whale_crystal', 'good_phoenix_feather', 'good_pearl'], '把「人鱼碧蓝星泪」贴紧竖琴/鲸魄/火凤羽/夜明珠，双方售价暴涨 +50%！'],
        ['mod_aegis_shield', ['mod_armor', 'mod_repair'], '把「海神庇护晶盾仪」紧贴铁甲板或修船台，额外白赚 +35 HP 上限！'],
        ['mod_overclock_turbine', ['mod_sail', 'mod_ram'], '把「蒸汽涡轮增压器」紧贴疾风副帆或破浪撞角，解锁 +25% 疾驰与撞角巨伤！'],
        ['mod_armor', ['good_porcelain', 'good_dragonscale'], '把「铆钉铁甲板」紧贴青花御瓷防破损，或贴海龙翠鳞 +25 HP！'],
      ];
      for (const [aId, bList, msg] of pairs) {
        const aItems = this.items.filter((i) => i.id === aId);
        const bItems = this.items.filter((i) => bList.includes(i.id));
        if (aItems.length && bItems.length) {
          const linked = aItems.some((a) => bItems.some((b) => this.areAdjacent(a, b)));
          if (!linked) hints.push(`⚡ 发现未连线组合：${msg}（点上方「智能连携整理」可一键排好！）`);
        }
        if (hints.length >= 2) return hints;
      }
      const ownedIds = new Set(this.items.map((i) => i.id));
      const buys = [
        ['mod_soul_cannon', 'good_whale_crystal', '击败北方「幽灵星海巨鲸王」拿到「星海鲸魄晶石」贴紧噬魂魔炮，吸血直冲 30%！'],
        ['mod_flamethrower', 'good_phoenix_feather', '击败东南「熔岩海龙龟」夺取「烈焰火凤羽」贴紧龙炎炮，伤害 +55% 并触发火凤新星！'],
        ['mod_aegis_shield', 'mod_armor', '在船厂购入「铆钉铁甲板」或「木工修船台」贴紧晶盾仪，再加 +35 HP 铜墙铁壁！'],
        ['mod_overclock_turbine', 'mod_sail', '把「蒸汽涡轮增压器」搭配「疾风副帆」或「破浪撞角」，化身全海最猛极速战舰！'],
        ['mod_cannon', 'mod_spyglass', '铁锚港船厂购入「提督望远镜」贴紧火炮，即可激活 1.8× 黄金暴击光爆！'],
        ['good_rum', 'good_ice', '去极冰白鲸港进一块「万年极寒冰」贴紧朗姆酒或蓝鳍鱼，卖价直接翻倍 ×2！'],
      ];
      for (const [hasId, wantId, msg] of buys) {
        if (ownedIds.has(hasId) && !ownedIds.has(wantId)) {
          hints.push(`💡 进阶配装建议：${msg}`);
          if (hints.length >= 2) break;
        }
      }
      if (hints.length === 0) {
        hints.push('🌟 当前货舱排版极其精妙！继续升级大船解锁 24~30 格巨舱可堆出 8+ 组梦幻连携！');
      }
      return hints;
    }

    // 拖拽悬停实时连携预演（零副作用：不修改当前货舱状态！）
    previewPlacement(itemId, gx, gy, w, h, ignoreUid = -1) {
      const kind = CargoGrid.resolveKind(itemId);
      if (!this.acceptsKind(kind)) {
        return { ok: false, reason: 'wrong_kind', links: [], delta: 0, touchedLinks: [] };
      }
      if (!this.canPlace(gx, gy, w, h, ignoreUid)) {
        return { ok: false, reason: 'space', links: [], delta: 0, touchedLinks: [] };
      }
      const curLinks = this.evaluate().links;
      const probe = new CargoGrid(this.cols, this.rows, this.allowedKind);
      const probeUid = ignoreUid > 0 ? ignoreUid : -7777;
      probe.items = this.items
        .filter((i) => i.uid !== ignoreUid)
        .map((i) => ({ ...i }));
      probe.items.push({
        uid: probeUid,
        id: itemId,
        kind,
        x: gx, y: gy, w, h,
        baseW: w, baseH: h,
        qty: kind === 'ammo' ? 30 : undefined,
        rotated: false,
        damaged: false,
      });
      const nextEv = probe.evaluate();
      const touchedLinks = nextEv.links.filter((l) => l.fromUid === probeUid || l.toUid === probeUid);
      return {
        ok: true,
        probeUid,
        links: nextEv.links,
        touchedLinks,
        delta: nextEv.links.length - curLinks.length,
        probeItems: probe.items,
      };
    }

    // 合并「货舱 + 武器库 + 秘密保险箱」三舱评估结果，供世界战斗与交易统一读取！
    static mergeEvaluations(cargoEv, armoryEv, safeEv) {
      const list = [cargoEv, armoryEv, safeEv].filter(Boolean);
      const s = {
        speedBonus: 0,
        speedMult: 1.0,
        dashBonus: 0,
        dashCdReduce: 0,
        ramMult: 1.0,
        hpBonus: 0,
        shieldBonus: 0,
        dmgReduce: 0,
        regenRate: 0,
        visionBonus: 0,
        marketRadar: false,
        lootRange: 0,
        stealthBonus: 0,
        ramDamage: 0,
        antiWhirlpool: false,
        sonarBoost: false,
        hasDashMod: false,
        hasSmokeMod: false,
        hasTorpedoMod: false,
        bountyMult: 1.0,
        tradeBonus: 0,
        critDmgBonus: 0,
        totalWeight: 0,
        weightSlow: 0,
        contrabandHeat: 0,
        cursedCount: 0,
        powderCount: 0,
        weapons: [],
        synergyCount: 0,
      };
      const itemBonuses = {};
      const links = [];
      for (const ev of list) {
        Object.assign(itemBonuses, ev.itemBonuses || {});
        if (ev.links) links.push(...ev.links);
        const st = ev.stats;
        if (!st) continue;
        s.speedBonus += st.speedBonus || 0;
        s.speedMult += (st.speedMult || 1.0) - 1.0;
        s.dashBonus += st.dashBonus || 0;
        s.dashCdReduce = Math.min(0.45, s.dashCdReduce + (st.dashCdReduce || 0));
        s.ramMult += (st.ramMult || 1.0) - 1.0;
        s.hpBonus += st.hpBonus || 0;
        s.shieldBonus += st.shieldBonus || 0;
        s.dmgReduce += st.dmgReduce || 0;
        s.regenRate += st.regenRate || 0;
        s.visionBonus += st.visionBonus || 0;
        s.marketRadar = s.marketRadar || !!st.marketRadar;
        s.lootRange += st.lootRange || 0;
        s.stealthBonus += st.stealthBonus || 0;
        s.ramDamage += st.ramDamage || 0;
        s.antiWhirlpool = s.antiWhirlpool || !!st.antiWhirlpool;
        s.sonarBoost = s.sonarBoost || !!st.sonarBoost;
        s.hasDashMod = s.hasDashMod || !!st.hasDashMod;
        s.hasSmokeMod = s.hasSmokeMod || !!st.hasSmokeMod;
        s.hasTorpedoMod = s.hasTorpedoMod || !!st.hasTorpedoMod;
        s.bountyMult += (st.bountyMult || 1.0) - 1.0;
        s.tradeBonus += st.tradeBonus || 0;
        s.critDmgBonus += st.critDmgBonus || 0;
        s.totalWeight += st.totalWeight || 0;
        s.contrabandHeat += st.contrabandHeat || 0;
        s.cursedCount += st.cursedCount || 0;
        s.powderCount += st.powderCount || 0;
        s.synergyCount += st.synergyCount || 0;
      }
      // 主武器列表直接取自独立武器库（若传入混合测试舱则回退到 cargoEv）
      const wSrc = (armoryEv && armoryEv.stats && armoryEv.stats.weapons) || (cargoEv && cargoEv.stats && cargoEv.stats.weapons) || [];
      s.weapons = wSrc;
      s.dmgReduce = Math.min(0.60, s.dmgReduce);
      s.stealthBonus = Math.min(0.75, s.stealthBonus);
      s.weightSlow = Math.min(0.18, Math.max(0, (s.totalWeight - 22) * 0.006));
      return { links, itemBonuses, stats: s };
    }

    serialize() {
      return {
        cols: this.cols,
        rows: this.rows,
        allowedKind: this.allowedKind || 'any',
        items: this.items.map((i) => ({ ...i })),
        holding: this.holding.map((i) => ({ ...i })),
      };
    }

    static deserialize(data, fallbackKind = 'any') {
      const cg = new CargoGrid(data.cols || 6, data.rows || 4, data.allowedKind || fallbackKind);
      const hydrate = (raw) => {
        const it = { ...raw };
        if (!it.uid) it.uid = _uidSeq++;
        else _uidSeq = Math.max(_uidSeq, it.uid + 1);
        if (!it.kind) it.kind = CargoGrid.resolveKind(it.id);
        const meta = G.assets && G.assets.getItemMeta ? G.assets.getItemMeta(it.id) : null;
        if (meta && meta.size) {
          it.baseW = meta.size[0];
          it.baseH = meta.size[1];
          it.w = it.rotated ? it.baseH : it.baseW;
          it.h = it.rotated ? it.baseW : it.baseH;
        } else {
          if (!it.baseW) it.baseW = 1;
          if (!it.baseH) it.baseH = 1;
          if (!it.w) it.w = it.rotated ? it.baseH : it.baseW;
          if (!it.h) it.h = it.rotated ? it.baseW : it.baseH;
        }
        if (it.kind === 'kit' && G.REPAIR_KITS && G.REPAIR_KITS[it.id]) {
          const kt = G.REPAIR_KITS[it.id];
          if (!it.maxHp) it.maxHp = kt.maxHp;
          if (it.hpLeft == null) it.hpLeft = kt.maxHp;
        }
        return it;
      };
      const rawItems = (data.items || []).map(hydrate);
      cg.items = [];
      cg.holding = (data.holding || []).map(hydrate);
      for (const it of rawItems) {
        if (cg.canPlace(it.x, it.y, it.w, it.h, it.uid)) cg.items.push(it);
        else if (!cg.placeAuto(it)) cg.holding.push(it);
      }
      return cg;
    }
  }

  G.CargoGrid = CargoGrid;
})(window.SailGame);
