// Exact geometry & terrain rules for the 3 simultaneous maps (Roof, Lawn, Pool)
// Backgrounds are 1666x600 official widescreen art shifted by -260px inside a 1066x600 stage.
(function (global) {
  const STAGE_W = 1066;
  const STAGE_H = 600;
  const BG_OFFSET_X = -260;

  // Vertical stack order matches spatial logic: Scroll UP -> Roof, Middle -> Lawn (default), Scroll DOWN -> Pool
  const MAP_ORDER = ['roof', 'lawn', 'pool'];

  const MAPS = {
    roof: {
      id: 'roof',
      name: '别墅屋顶',
      shortName: '屋顶',
      icon: '🏠',
      rows: 5,
      cols: 9,
      gridLeft: 128,
      colW: 80,
      rowTops: [78, 160, 242, 324, 406],
      rowH: 82,
      rowTypes: ['roof', 'roof', 'roof', 'roof', 'roof'],
      dayBg: 'assets/ui/background5.png',
      nightBg: 'assets/ui/background6boss.png',
      mowerIdle: 'assets/ui/Mowers/RoofCleaner/0.webp',
      mowerMove: 'assets/ui/Mowers/RoofCleaner/1.webp',
      mowerType: 'roof',
      // Classic PvZ Roof slope: left 5 cols rise toward ridge (col 5..8 flat), right approach slopes down slightly
      colSlopeOffset: [80, 60, 40, 20, 4, 0, 0, 0, 0],
      getSlopeY(x) {
        // Left slope from gridLeft (128) to ridge start (128 + 4.2*80 = 464)
        const ridgeLeft = 128 + 4.2 * 80; // 464
        const ridgeRight = 128 + 9 * 80;  // 848
        if (x < ridgeLeft) {
          const t = Math.max(0, Math.min(1, (ridgeLeft - x) / (4.2 * 80)));
          return t * 82;
        }
        if (x > ridgeRight) {
          const t = Math.min(1.2, (x - ridgeRight) / 240);
          return t * 50;
        }
        return 0;
      },
      getCellCenter(row, col) {
        const x = this.gridLeft + col * this.colW + this.colW * 0.5;
        const slope = this.colSlopeOffset[col] || 0;
        const y = this.rowTops[row] + this.rowH * 0.5 + slope;
        return { x, y, baseY: this.rowTops[row] + this.rowH + slope - 8 };
      },
      getEntityY(row, x) {
        return this.rowTops[row] + this.rowH + this.getSlopeY(x) - 8;
      },
      screenToCell(x, y) {
        const col = Math.floor((x - this.gridLeft) / this.colW);
        if (col < 0 || col >= this.cols) return null;
        const slope = this.colSlopeOffset[col] || 0;
        const adjY = y - slope;
        for (let r = 0; r < this.rows; r++) {
          if (adjY >= this.rowTops[r] && adjY < this.rowTops[r] + this.rowH) {
            return { row: r, col };
          }
        }
        return null;
      },
    },
    lawn: {
      id: 'lawn',
      name: '前院草地',
      shortName: '草地',
      icon: '🌿',
      rows: 5,
      cols: 9,
      gridLeft: 128,
      colW: 81,
      rowTops: [80, 180, 280, 380, 480],
      rowH: 100,
      rowTypes: ['grass', 'grass', 'grass', 'grass', 'grass'],
      dayBg: 'assets/ui/background1.png',
      nightBg: 'assets/ui/background2.png',
      mowerIdle: 'assets/ui/Mowers/LawnMower/0.webp',
      mowerMove: 'assets/ui/Mowers/LawnMower/1.webp',
      mowerType: 'lawn',
      getSlopeY() { return 0; },
      getCellCenter(row, col) {
        const x = this.gridLeft + col * this.colW + this.colW * 0.5;
        const y = this.rowTops[row] + this.rowH * 0.5;
        return { x, y, baseY: this.rowTops[row] + this.rowH - 10 };
      },
      getEntityY(row) {
        return this.rowTops[row] + this.rowH - 10;
      },
      screenToCell(x, y) {
        const col = Math.floor((x - this.gridLeft) / this.colW);
        if (col < 0 || col >= this.cols) return null;
        for (let r = 0; r < this.rows; r++) {
          if (y >= this.rowTops[r] && y < this.rowTops[r] + this.rowH) {
            return { row: r, col };
          }
        }
        return null;
      },
    },
    pool: {
      id: 'pool',
      name: '后院水池',
      shortName: '水池',
      icon: '🏊',
      rows: 6,
      cols: 9,
      gridLeft: 130,
      colW: 80,
      // Carefully matched to background3.png / background4.png grass & pool pixel measurements
      rowTops: [80, 168, 260, 348, 438, 518],
      rowHeights: [88, 92, 88, 90, 80, 78],
      rowH: 86,
      rowTypes: ['grass', 'grass', 'water', 'water', 'grass', 'grass'],
      dayBg: 'assets/ui/background3.png',
      nightBg: 'assets/ui/background4.png',
      mowerIdle: 'assets/ui/Mowers/LawnMower/0.webp',
      mowerMove: 'assets/ui/Mowers/LawnMower/1.webp',
      poolMowerIdle: 'assets/ui/Mowers/PoolCleaner/Land/0.webp',
      poolMowerMove: 'assets/ui/Mowers/PoolCleaner/Water/1.webp',
      mowerType: 'pool',
      getSlopeY() { return 0; },
      getCellCenter(row, col) {
        const x = this.gridLeft + col * this.colW + this.colW * 0.5;
        const rh = this.rowHeights[row];
        const y = this.rowTops[row] + rh * 0.5;
        return { x, y, baseY: this.rowTops[row] + rh - 8 };
      },
      getEntityY(row) {
        return this.rowTops[row] + this.rowHeights[row] - 8;
      },
      screenToCell(x, y) {
        const col = Math.floor((x - this.gridLeft) / this.colW);
        if (col < 0 || col >= this.cols) return null;
        for (let r = 0; r < this.rows; r++) {
          if (y >= this.rowTops[r] && y < this.rowTops[r] + this.rowHeights[r]) {
            return { row: r, col };
          }
        }
        return null;
      },
    },
  };

  global.PVZMaps = {
    STAGE_W,
    STAGE_H,
    BG_OFFSET_X,
    MAP_ORDER,
    MAPS,
  };
})(window);
