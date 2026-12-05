/* ============================================================================
   深渊尖塔 — Long Hand-Drawn Scroll Spire Map Generator (12 Floors / Act, 24 Total)
   Authentic Slay-the-Spire multi-path DAG with zero dead ends & non-crossing edges!
   ============================================================================ */
(function (root) {
root.Spire = root.Spire || {};

root.Spire.MapGen = (function () {
  const NODE_META = {
    combat: { id: 'combat', label: '遭遇战',   icon: 'assets/map/node_combat.png', desc: '迎战尖塔中的暗黑怪物，赢取金币与新卡牌。' },
    elite:  { id: 'elite',  label: '精英强敌', icon: 'assets/map/node_elite.png',  desc: '高危战斗！击败后必定获得稀有遗物与丰厚战利品。' },
    rest:   { id: 'rest',   label: '营火休整', icon: 'assets/map/node_rest.png',   desc: '在微弱的篝火旁恢复生命，或锻造升级一张卡牌。' },
    shop:   { id: 'shop',   label: '黑市商人', icon: 'assets/map/node_shop.png',   desc: '消费金币购买卡牌、遗物、药水，或移除多余卡牌。' },
    chest:  { id: 'chest',  label: '秘宝之匣', icon: 'assets/map/node_chest.png',  desc: '开启古老宝箱，直接获得一件强力遗物与金币。' },
    event:  { id: 'event',  label: '未知异象', icon: 'assets/map/node_event.png',  desc: '踏入虚空裂隙，触发充满机遇与代价的随机事件。' },
    altar:  { id: 'altar',  label: '符文祭坛', icon: 'assets/map/node_altar.png',  desc: '古老祭坛的试炼与馈赠，抉择将改变你的命运。' },
    boss:   { id: 'boss',   label: '尖塔首领', icon: 'assets/map/node_boss.png',   desc: '本层守关巨擘！击败后方可踏入下一幕或登顶尖塔。' }
  };

  function shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      const tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }

  // Generate a 12-row long vertical Act Scroll Map:
  // Row 0 (Floor 1): Opening Combat
  // Rows 1..4 (Floors 2..5): Early Combats, Events, Altars, Shop, first Elite at Floor 5
  // Row 5 (Floor 6): Mid-Act Guaranteed Treasure Chest row!
  // Rows 6..9 (Floors 7..10): Rising challenge — Elites, Combats, Rests, Shops, Events, Altars
  // Row 10 (Floor 11): Pre-Boss Sanctuary (Rest Sites + 1 Shop)
  // Row 11 (Floor 12): Act Boss!
  function generateActMap(actNumber) {
    const rows = [];
    const totalNormalRows = 11; // rows 0..10 normal, row 11 = boss (12 floors per act!)

    const counts = [3, 4, 4, 4, 4, 3, 4, 4, 4, 4, 3, 1];

    const rowPools = {
      0: ['combat', 'combat', 'combat'],
      1: ['combat', 'event', 'combat', 'altar'],
      2: ['event', 'shop', 'combat', 'combat'],
      3: ['combat', 'altar', 'event', 'rest'],
      4: ['elite', 'combat', 'elite', 'event'],
      5: ['chest', 'chest', 'chest'],
      6: ['combat', 'shop', 'event', 'combat'],
      7: ['elite', 'rest', 'combat', 'altar'],
      8: ['combat', 'elite', 'event', 'rest'],
      9: ['elite', 'shop', 'altar', 'combat'],
      10: ['rest', 'shop', 'rest'],
      11: ['boss']
    };

    for (let r = 0; r <= totalNormalRows; r++) {
      const count = counts[r];
      let types = rowPools[r].slice(0, count);
      if (r >= 1 && r <= 9 && r !== 5) {
        types = shuffle(types);
      }

      const rowNodes = [];
      for (let c = 0; c < count; c++) {
        let xPct;
        if (count === 1) {
          xPct = 50;
        } else {
          // Keep nicely inside parchment margins (22%..78%) with organic hand-drawn jitter
          const minX = count === 3 ? 25 : 21;
          const maxX = count === 3 ? 75 : 79;
          const step = (maxX - minX) / (count - 1);
          xPct = minX + c * step + (Math.random() * 5.2 - 2.6);
        }
        const yJitter = (r === totalNormalRows || r === 0) ? 0 : (Math.random() * 18 - 9);

        rowNodes.push({
          id: `a${actNumber}_r${r}_c${c}`,
          act: actNumber,
          row: r,
          col: c,
          floor: (actNumber - 1) * 12 + r + 1,
          type: types[c],
          xPct,
          yJitter,
          next: [],
          visited: false
        });
      }
      rows.push(rowNodes);
    }

    // Build strictly non-crossing organic branching edges from row r -> row r+1
    for (let r = 0; r < totalNormalRows; r++) {
      const cur = rows[r];
      const nxt = rows[r + 1];

      if (nxt.length === 1) {
        cur.forEach(n => n.next.push(nxt[0].id));
        continue;
      }

      const incoming = new Set();
      let maxRightReached = 0;

      for (let i = 0; i < cur.length; i++) {
        const ratio = cur.length === 1 ? 0.5 : i / (cur.length - 1);
        let baseTarget = Math.round(ratio * (nxt.length - 1));
        // Prevent edge crossings by ensuring left-to-right monotonicity
        if (baseTarget < maxRightReached) {
          baseTarget = maxRightReached;
        }
        const targets = new Set([baseTarget]);

        // Optionally branch right to next neighbor (keeps graph planar & zero ugly X-crossings!)
        if (baseTarget + 1 < nxt.length && Math.random() < 0.58) {
          // Only branch right if not starving remaining cur nodes
          const remainingCur = cur.length - 1 - i;
          const remainingNxt = nxt.length - 1 - (baseTarget + 1);
          if (remainingCur > 0 || remainingNxt >= 0) {
            targets.add(baseTarget + 1);
          }
        }
        // Or allow merging left cleanly if baseTarget > 0 and no previous node went right of baseTarget-1
        if (baseTarget > 0 && baseTarget > maxRightReached && Math.random() < 0.35) {
          targets.add(baseTarget - 1);
        }

        const sorted = Array.from(targets).sort((a, b) => a - b);
        sorted.forEach(ti => {
          cur[i].next.push(nxt[ti].id);
          incoming.add(nxt[ti].id);
        });
        maxRightReached = Math.max(maxRightReached, sorted[sorted.length - 1]);
      }

      // Ensure every node in nxt has at least one incoming edge (zero unreachable nodes!)
      for (let j = 0; j < nxt.length; j++) {
        if (!incoming.has(nxt[j].id)) {
          const ratio = j / (nxt.length - 1);
          const closest = Math.round(ratio * (cur.length - 1));
          if (!cur[closest].next.includes(nxt[j].id)) {
            cur[closest].next.push(nxt[j].id);
          }
        }
      }
    }

    return {
      act: actNumber,
      title: actNumber === 1 ? '第一幕 · 幽暗哥特地牢' : '第二幕 · 终焉血祭圣殿',
      subtitle: actNumber === 1 ? 'ACT I · THE GOTHIC CRYPT' : 'ACT II · THE BLOOD SANCTUM',
      bossName: actNumber === 1 ? '诅咒魔像' : '幽魂巫妖王',
      rows
    };
  }

  return { NODE_META, generateActMap };
})();
if (typeof module !== 'undefined' && module.exports) {
  module.exports = root.Spire.MapGen;
}
})(typeof window !== 'undefined' ? window : globalThis);
