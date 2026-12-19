/* 《再派见习骑士来！》2.5D HD-2D 立体世界渲染器（13种定制高清像素怪物与Boss战旗 + 外围举刀助威动画 + 主题立体据点巢穴与精细微缩地貌） */
(() => {
  "use strict";

  const { WORLD, HERO_DEFS, ENEMY_DEFS, ELEMENT_DEFS, BUILDING_SLOTS, REGIONS, CAMPS } = window.SquireData;

  function applyColorSpace(tex) {
    if (!tex) return tex;
    if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
    else if (THREE.sRGBEncoding) tex.encoding = THREE.sRGBEncoding;
    tex.magFilter = THREE.NearestFilter;
    tex.minFilter = THREE.NearestFilter;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return tex;
  }

  // 确定性伪随机（用于纹理细节生成，干净稳定）
  function hash2(x, y, seed = 1) {
    const n = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453123;
    return n - Math.floor(n);
  }

  // 升级版 128x128 手绘像素风地表贴图（含草叶簇、野花、落叶、贝壳卵石、黑曜熔岩裂纹）
  function makePixelGroundTexture(baseHex, accentHex, darkHex, theme = "forest") {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = baseHex;
    g.fillRect(0, 0, 128, 128);

    // 基础有机苔藓色块
    for (let y = 0; y < 128; y += 4) {
      for (let x = 0; x < 128; x += 4) {
        const r = hash2(x, y, 1);
        if (r < 0.14) {
          g.fillStyle = accentHex;
          g.fillRect(x, y, 4, 4);
        } else if (r < 0.25) {
          g.fillStyle = darkHex;
          g.fillRect(x, y, 4, 4);
        }
      }
    }

    // 区域专属精致像素地貌细节
    for (let i = 0; i < 28; i++) {
      const px = Math.floor(hash2(i, 3, 2) * 30) * 4 + 4;
      const py = Math.floor(hash2(i, 9, 3) * 30) * 4 + 4;
      if (theme === "village" || theme === "forest") {
        // 像素三叶草簇与小雏菊
        g.fillStyle = darkHex;
        g.fillRect(px, py + 2, 6, 2);
        g.fillStyle = accentHex;
        g.fillRect(px, py, 2, 4);
        g.fillRect(px + 4, py - 2, 2, 4);
        if (i % 5 === 0) {
          g.fillStyle = i % 10 === 0 ? "#fff3a1" : "#ffd166";
          g.fillRect(px + 2, py - 2, 2, 2);
        }
      } else if (theme === "autumn") {
        // 金秋枫叶散落与碎石
        g.fillStyle = i % 2 === 0 ? "#d97828" : "#c4492b";
        g.fillRect(px, py, 4, 2);
        g.fillRect(px + 2, py + 2, 2, 2);
      } else if (theme === "beach") {
        // 海岸细沙波纹与小贝壳
        g.fillStyle = darkHex;
        g.fillRect(px, py, 8, 2);
        if (i % 4 === 0) {
          g.fillStyle = "#fff5e4";
          g.fillRect(px + 2, py - 2, 3, 3);
        }
      } else if (theme === "fortress") {
        // 暗黑玄武岩板缝与微弱熔岩余烬
        g.fillStyle = "#221922";
        g.fillRect(px, py, 10, 2);
        if (i % 6 === 0) {
          g.fillStyle = "#ff542e";
          g.fillRect(px + 2, py, 4, 2);
        }
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return applyColorSpace(tex);
  }

  // 升级版 128x128 镶边石砌古道贴图（自带南北石砖路肩、鹅卵石镶嵌、双车辙印与草边过渡，彻底消除生硬色块边缘！）
  function makeBorderedRoadTexture(roadHex, roadAcc, roadDark, curbHex, grassHex) {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = roadHex;
    g.fillRect(0, 0, 128, 128);

    // 路面肌理与车辙深印
    for (let y = 12; y < 116; y += 4) {
      const isRut = (y >= 34 && y <= 42) || (y >= 84 && y <= 92);
      for (let x = 0; x < 128; x += 4) {
        const r = hash2(x, y, 7);
        if (isRut && r < 0.52) {
          g.fillStyle = roadDark;
          g.fillRect(x, y, 4, 4);
        } else if (r < 0.16) {
          g.fillStyle = roadAcc;
          g.fillRect(x, y, 4, 4);
        } else if (r < 0.28) {
          g.fillStyle = roadDark;
          g.fillRect(x, y, 4, 4);
        }
      }
    }

    // 散落鹅卵石块
    for (let i = 0; i < 22; i++) {
      const sx = Math.floor(hash2(i, 1, 11) * 28) * 4 + 6;
      const sy = Math.floor(hash2(i, 2, 13) * 22) * 4 + 18;
      g.fillStyle = i % 2 === 0 ? curbHex : roadAcc;
      g.fillRect(sx, sy, 6, 4);
      g.fillStyle = roadDark;
      g.fillRect(sx, sy + 4, 6, 2);
    }

    // 南北两侧古典路缘石砖 + 咬合野草簇
    for (let x = 0; x < 128; x += 16) {
      // 北侧路肩
      g.fillStyle = grassHex;
      g.fillRect(x, 0, 16, 4);
      g.fillStyle = curbHex;
      g.fillRect(x + 1, 4, 14, 7);
      g.fillStyle = "#4a3b2e";
      g.fillRect(x, 4, 1, 7);
      g.fillRect(x, 11, 16, 2);
      if ((x / 16) % 2 === 0) {
        g.fillStyle = grassHex;
        g.fillRect(x + 4, 4, 4, 3);
      }
      // 南侧路肩
      g.fillStyle = grassHex;
      g.fillRect(x, 124, 16, 4);
      g.fillStyle = curbHex;
      g.fillRect(x + 1, 117, 14, 7);
      g.fillStyle = "#4a3b2e";
      g.fillRect(x, 117, 1, 7);
      g.fillRect(x, 115, 16, 2);
      if ((x / 16) % 2 === 1) {
        g.fillStyle = grassHex;
        g.fillRect(x + 6, 121, 4, 3);
      }
    }

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return applyColorSpace(tex);
  }

  // 升级版 128x128 像素风海岸重木栈桥贴图（含木纹、横梁护栏边与黄铜铆钉）
  function makeWoodPlankTexture() {
    const c = document.createElement("canvas");
    c.width = 128;
    c.height = 128;
    const g = c.getContext("2d");
    g.fillStyle = "#7b4e29";
    g.fillRect(0, 0, 128, 128);
    for (let x = 0; x < 128; x += 16) {
      g.fillStyle = (x / 16) % 2 === 0 ? "#956235" : "#84542c";
      g.fillRect(x + 2, 8, 13, 112);
      g.fillStyle = "#4a2c15";
      g.fillRect(x, 0, 2, 128);
      // 木纹细线
      g.fillStyle = "#754823";
      g.fillRect(x + 6, 18, 2, 36);
      g.fillRect(x + 10, 68, 2, 38);
      // 黄铜铆钉
      g.fillStyle = "#caa25e";
      g.fillRect(x + 7, 12, 3, 3);
      g.fillRect(x + 7, 113, 3, 3);
    }
    // 栈桥南北厚木护边横梁
    g.fillStyle = "#5c371b";
    g.fillRect(0, 0, 128, 8);
    g.fillRect(0, 120, 128, 8);
    g.fillStyle = "#a67342";
    g.fillRect(0, 2, 128, 3);
    g.fillRect(0, 122, 128, 3);

    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return applyColorSpace(tex);
  }

  // 生成燕尾军旗贴图（敌方骷髅战旗 vs 我方蓝底金剑狮心王旗）
  function makeWarFlagTexture(captured, isBoss = false) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 40;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 64, 40);

    const mainCol = captured ? "#2574d9" : (isBoss ? "#8f1622" : "#c72c2c");
    const trimCol = captured ? "#ffd85e" : (isBoss ? "#ffae38" : "#3a1212");

    // 燕尾旗剪影
    g.fillStyle = mainCol;
    for (let x = 0; x < 60; x += 2) {
      const notch = x > 44 ? Math.floor((x - 44) * 0.75) : 0;
      g.fillRect(x, 2, 2, Math.max(4, 17 - notch));
      g.fillRect(x, 21 + notch, 2, Math.max(4, 17 - notch));
      if (x <= 44) g.fillRect(x, 18, 2, 4);
    }
    // 金边/暗边饰条
    g.fillStyle = trimCol;
    g.fillRect(0, 2, 46, 3);
    g.fillRect(0, 35, 46, 3);
    g.fillRect(0, 2, 4, 36);

    // 旗心徽章（占领后为金色十字圣剑，未占领为像素骷髅/恶魔角）
    if (captured) {
      g.fillStyle = "#ffe478";
      g.fillRect(22, 9, 4, 22);
      g.fillRect(16, 15, 16, 4);
      g.fillStyle = "#ffffff";
      g.fillRect(23, 10, 2, 16);
    } else {
      g.fillStyle = isBoss ? "#ffe070" : "#f2e5d5";
      g.fillRect(18, 11, 12, 10);
      g.fillRect(20, 21, 8, 5);
      g.fillStyle = "#1d0a0c";
      g.fillRect(20, 14, 3, 3);
      g.fillRect(25, 14, 3, 3);
      g.fillRect(22, 22, 2, 4);
      g.fillRect(25, 22, 2, 4);
      if (isBoss) {
        g.fillStyle = "#ff5e36";
        g.fillRect(15, 8, 4, 5);
        g.fillRect(29, 8, 4, 5);
      }
    }
    return applyColorSpace(new THREE.CanvasTexture(c));
  }

  // 生成「外围举刀助威」像素战吼刀徽贴图（让未持令牌的外围怪助威动作一目了然！）
  function makeCheerBladeTexture() {
    const c = document.createElement("canvas");
    c.width = 48;
    c.height = 48;
    const g = c.getContext("2d");
    g.clearRect(0, 0, 48, 48);
    // 像素弯刀高举 + 战吼金芒
    g.fillStyle = "#23110c";
    g.fillRect(19, 6, 10, 26);
    g.fillRect(15, 28, 18, 6);
    g.fillRect(21, 34, 6, 9);
    g.fillStyle = "#e7eef7";
    g.fillRect(21, 8, 6, 20);
    g.fillStyle = "#ffffff";
    g.fillRect(21, 8, 2, 18);
    g.fillStyle = "#f2b63d";
    g.fillRect(17, 30, 14, 3);
    g.fillStyle = "#8c4b23";
    g.fillRect(22, 34, 4, 7);
    // 两侧助威怒气火星
    g.fillStyle = "#ff6a33";
    g.fillRect(8, 12, 5, 3);
    g.fillRect(35, 12, 5, 3);
    g.fillStyle = "#ffe36e";
    g.fillRect(10, 6, 3, 4);
    g.fillRect(35, 6, 3, 4);
    return applyColorSpace(new THREE.CanvasTexture(c));
  }

  // 程序化脚底圆形软影贴图
  function makeShadowTexture() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, "rgba(18, 12, 8, 0.58)");
    grad.addColorStop(0.65, "rgba(18, 12, 8, 0.28)");
    grad.addColorStop(1, "rgba(18, 12, 8, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // 在 160x160 像素画布上为立绘添加锐利 HD-2D 像素描边，大幅提升微缩角色辨识度！
  function applyPixelOutline(ctx, w, h, outlineRgba = [26, 14, 12, 245], thickness = 2) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const src = imgData.data;
    const out = new Uint8ClampedArray(src);
    for (let y = thickness; y < h - thickness; y++) {
      for (let x = thickness; x < w - thickness; x++) {
        const idx = (y * w + x) * 4;
        if (src[idx + 3] > 35) continue;
        let nearOpaque = false;
        for (let dy = -thickness; dy <= thickness && !nearOpaque; dy++) {
          for (let dx = -thickness; dx <= thickness; dx++) {
            if (dx === 0 && dy === 0) continue;
            if (Math.abs(dx) + Math.abs(dy) > thickness + 1) continue;
            const nIdx = ((y + dy) * w + (x + dx)) * 4;
            if (src[nIdx + 3] > 90) {
              nearOpaque = true;
              break;
            }
          }
        }
        if (nearOpaque) {
          out[idx] = outlineRgba[0];
          out[idx + 1] = outlineRgba[1];
          out[idx + 2] = outlineRgba[2];
          out[idx + 3] = outlineRgba[3];
        }
      }
    }
    imgData.data.set(out);
    ctx.putImageData(imgData, 0, 0);
  }

  // 对立绘做像素级色彩重绘（让 13 种怪物拥有截然不同的装甲/毛色/魔王配色！）
  function tintOpaquePixels(ctx, w, h, rMult, gMult, bMult, rAdd = 0, gAdd = 0, bAdd = 0) {
    const imgData = ctx.getImageData(0, 0, w, h);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (d[i + 3] < 40) continue;
      d[i] = Math.max(0, Math.min(255, Math.round(d[i] * rMult + rAdd)));
      d[i + 1] = Math.max(0, Math.min(255, Math.round(d[i + 1] * gMult + gAdd)));
      d[i + 2] = Math.max(0, Math.min(255, Math.round(d[i + 2] * bMult + bAdd)));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  // 精灵图集加载 + 紧凑裁切 + 13 种怪物专属像素配件/王冠/魔翼精修工厂
  class PixelAtlas {
    constructor() {
      this.images = {};
      this.cellCache = new Map();
      this.unitCache = new Map();
      this.onReadyCallbacks = [];
      this.pending = 0;
      this.loadImage("allyCastle", "assets/ally_castle.png");
      this.loadImage("enemyCastle", "assets/enemy_castle.png");
      this.loadImage("heroes", "assets/heroes_sheet.png");
      this.loadImage("enemies", "assets/enemies_sheet.png");
      this.loadImage("logistics", "assets/logistics_sheet.png");
      this.loadImage("icons", "assets/icons_sheet.png");
      this.loadImage("elements", "assets/elements_sheet.png");
    }

    loadImage(key, src) {
      this.pending += 1;
      const img = new Image();
      img.onload = () => {
        this.images[key] = img;
        this.pending -= 1;
        this.rebuildCachedTextures();
        if (this.pending === 0) {
          this.onReadyCallbacks.forEach((cb) => cb());
        }
      };
      img.onerror = () => {
        this.pending -= 1;
      };
      img.src = src;
    }

    onReady(cb) {
      if (this.pending === 0) cb();
      else this.onReadyCallbacks.push(cb);
    }

    getCellTexture(sheetKey, rows, cols, row, col, fallbackColor = "#e2b254", fallbackLabel = "?") {
      const cacheKey = `${sheetKey}_${rows}x${cols}_${row}_${col}`;
      if (this.cellCache.has(cacheKey)) return this.cellCache.get(cacheKey);
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 160;
      const tex = applyColorSpace(new THREE.CanvasTexture(canvas));
      const entry = { tex, canvas, sheetKey, rows, cols, row, col, fallbackColor, fallbackLabel };
      this.paintEntry(entry);
      this.cellCache.set(cacheKey, tex);
      this._entries = this._entries || [];
      this._entries.push(entry);
      return tex;
    }

    // 友军 & 13 种敌军专属高清紧致裁切 + 描边 + 差异化造型纹理！
    getUnitTexture(isAlly, unitKey, def) {
      const cacheKey = `${isAlly ? "ally" : "enemy"}_${unitKey}`;
      if (this.unitCache.has(cacheKey)) return this.unitCache.get(cacheKey);
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 160;
      const tex = applyColorSpace(new THREE.CanvasTexture(canvas));
      const entry = { tex, canvas, isAlly, unitKey, def };
      this.paintUnitEntry(entry);
      this.unitCache.set(cacheKey, tex);
      this._unitEntries = this._unitEntries || [];
      this._unitEntries.push(entry);
      return tex;
    }

    getSingleTexture(key, fallbackColor = "#5577bb", fallbackLabel = "城") {
      return this.getCellTexture(key, 1, 1, 0, 0, fallbackColor, fallbackLabel);
    }

    paintEntry(entry) {
      const { canvas, tex, sheetKey, rows, cols, row, col, fallbackColor, fallbackLabel } = entry;
      const g = canvas.getContext("2d");
      g.clearRect(0, 0, canvas.width, canvas.height);
      g.imageSmoothingEnabled = false;
      const img = this.images[sheetKey];
      if (img && img.naturalWidth > 0) {
        const cw = img.naturalWidth / cols;
        const ch = img.naturalHeight / rows;
        g.drawImage(img, col * cw, row * ch, cw, ch, 0, 0, canvas.width, canvas.height);
      } else {
        g.fillStyle = fallbackColor;
        g.fillRect(26, 26, 108, 108);
        g.strokeStyle = "#1b1008";
        g.lineWidth = 6;
        g.strokeRect(26, 26, 108, 108);
        g.fillStyle = "#ffffff";
        g.font = "bold 52px sans-serif";
        g.textAlign = "center";
        g.textBaseline = "middle";
        g.fillText(fallbackLabel, 80, 82);
      }
      tex.needsUpdate = true;
    }

    paintUnitEntry(entry) {
      const { canvas, tex, isAlly, unitKey, def } = entry;
      const g = canvas.getContext("2d");
      g.clearRect(0, 0, 160, 160);
      g.imageSmoothingEnabled = false;
      const sheetKey = isAlly ? "heroes" : "enemies";
      const img = this.images[sheetKey];
      if (!img || !img.naturalWidth) {
        g.fillStyle = def.color || "#d69e56";
        g.fillRect(36, 30, 88, 118);
        tex.needsUpdate = true;
        return;
      }

      // 1. 提取原始格子并自动扫描紧致像素包围盒（消除原图大面积空白边距，脚底精准落地！）
      const cw = Math.floor(img.naturalWidth / 3);
      const ch = Math.floor(img.naturalHeight / 2);
      const tmp = document.createElement("canvas");
      tmp.width = cw;
      tmp.height = ch;
      const tg = tmp.getContext("2d");
      tg.imageSmoothingEnabled = false;
      tg.drawImage(img, def.col * cw, def.row * ch, cw, ch, 0, 0, cw, ch);
      const td = tg.getImageData(0, 0, cw, ch).data;

      let minX = cw, minY = ch, maxX = 0, maxY = 0, found = false;
      for (let y = 0; y < ch; y++) {
        for (let x = 0; x < cw; x++) {
          if (td[(y * cw + x) * 4 + 3] > 28) {
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
            found = true;
          }
        }
      }
      if (!found) { minX = 0; minY = 0; maxX = cw - 1; maxY = ch - 1; }

      const bw = Math.max(8, maxX - minX + 1);
      const bh = Math.max(8, maxY - minY + 1);
      // 魔王与首领预留头顶皇冠/双翼空间
      const hasCrownSpace = !isAlly && (def.boss || def.elite);
      const targetMaxH = hasCrownSpace ? 116 : 132;
      const targetMaxW = unitKey === "dark_king" ? 116 : 134;
      const fit = Math.min(targetMaxW / bw, targetMaxH / bh);
      const dw = Math.round(bw * fit);
      const dh = Math.round(bh * fit);
      const dx = Math.round((160 - dw) / 2);
      const dy = 152 - dh;

      // 2. 红城堡魔王专属：先在背后绘制像素恶魔骨翼与暗焰披风！
      if (!isAlly && unitKey === "dark_king") {
        g.fillStyle = "#3a0d22";
        // 左魔翼
        g.fillRect(10, 42, 34, 14);
        g.fillRect(6, 56, 26, 28);
        g.fillRect(18, 56, 22, 18);
        // 右魔翼
        g.fillRect(116, 42, 34, 14);
        g.fillRect(128, 56, 26, 28);
        g.fillRect(120, 56, 22, 18);
        g.fillStyle = "#b81d48";
        g.fillRect(14, 46, 26, 6);
        g.fillRect(120, 46, 26, 6);
        g.fillRect(10, 60, 12, 18);
        g.fillRect(138, 60, 12, 18);
      }

      g.drawImage(tmp, minX, minY, bw, bh, dx, dy, dw, dh);

      // 3. 针对 13 种不同怪物施加专属色调分化与像素武具/王冠精修（告别同模换皮感！）
      if (!isAlly) {
        if (unitKey === "slime") {
          // 晶莹翡翠果冻核心 + 高光点
          g.fillStyle = "#1f8f46";
          g.fillRect(72, 102, 16, 16);
          g.fillStyle = "#aefcc2";
          g.fillRect(75, 105, 7, 7);
          g.fillStyle = "#ffffff";
          g.fillRect(58, 72, 8, 8);
        } else if (unitKey === "goblin") {
          // 狼牙棒铁钉 + 劫匪红头巾
          g.fillStyle = "#d93636";
          g.fillRect(66, Math.max(14, dy + 10), 34, 7);
          g.fillStyle = "#dfe6ed";
          g.fillRect(dx + 6, dy + 18, 6, 6);
          g.fillRect(dx + 18, dy + 12, 6, 6);
          g.fillRect(dx + 4, dy + 32, 6, 6);
        } else if (unitKey === "wolf") {
          // 琥珀凶光狼眼
          g.fillStyle = "#ffbe2e";
          g.fillRect(dx + 22, dy + 28, 5, 4);
        } else if (unitKey === "bear") {
          // 森林巨熊 Boss：额头翠绿古树图腾 + 肩甲钢刺
          g.fillStyle = "#62ff9c";
          g.fillRect(52, dy + 26, 8, 8);
          g.fillStyle = "#e0e7ef";
          g.fillRect(82, dy + 34, 7, 10);
          g.fillRect(96, dy + 40, 7, 10);
        } else if (unitKey === "bear_lord") {
          // 狂暴古道熊王 Boss：熔岩赤棕毛色 + 头顶黄金兽骨皇冠 + 怒焰红眼！
          tintOpaquePixels(g, 160, 160, 1.24, 0.76, 0.70, 18, -6, -8);
          const cy = Math.max(8, dy - 10);
          g.fillStyle = "#ffcf40";
          g.fillRect(42, cy + 10, 32, 8);
          g.fillRect(42, cy, 6, 12);
          g.fillRect(55, cy - 4, 6, 16);
          g.fillRect(68, cy, 6, 12);
          g.fillStyle = "#ff2e43";
          g.fillRect(55, cy + 11, 6, 5);
        } else if (unitKey === "pirate_lord") {
          // 海盗骷髅统领 Boss：皇家猩红金边大衣 + 黄金船长冠羽 + 金色弯刀！
          tintOpaquePixels(g, 160, 160, 1.18, 0.96, 0.78, 22, 6, -12);
          const cy = Math.max(6, dy - 10);
          g.fillStyle = "#ffd644";
          g.fillRect(64, cy + 6, 34, 7);
          g.fillRect(76, cy - 4, 10, 12);
          g.fillStyle = "#ff2f4e";
          g.fillRect(92, cy - 6, 14, 10);
        } else if (unitKey === "dark_guard") {
          // 暗黑禁卫重骑（精英）：深红金纹禁卫重甲 + 猩红符文剑芒
          tintOpaquePixels(g, 160, 160, 1.32, 0.78, 0.92, 24, -4, 6);
          g.fillStyle = "#ffd447";
          g.fillRect(72, Math.max(10, dy + 4), 16, 6);
        } else if (unitKey === "dark_king") {
          // 红城堡魔王 · 暗黑骑士王：黑金魔帝铠 + 五芒烈焰皇冠！
          tintOpaquePixels(g, 160, 160, 1.25, 0.72, 0.85, 20, -6, 8);
          const cy = Math.max(6, dy - 14);
          g.fillStyle = "#ffd84a";
          g.fillRect(58, cy + 12, 44, 8);
          g.fillRect(58, cy + 2, 6, 12);
          g.fillRect(68, cy - 2, 6, 16);
          g.fillRect(77, cy - 6, 6, 20);
          g.fillRect(86, cy - 2, 6, 16);
          g.fillRect(96, cy + 2, 6, 12);
          g.fillStyle = "#ff2442";
          g.fillRect(77, cy + 13, 6, 6);
        } else if (unitKey === "raid_wolf_chief") {
          // 反攻小Boss 狂狼首领：赤焰狼毛 + 战酋赤冠
          tintOpaquePixels(g, 160, 160, 1.28, 0.82, 0.72, 22, -4, -8);
          g.fillStyle = "#ff4d2e";
          g.fillRect(50, Math.max(8, dy - 6), 22, 10);
          g.fillStyle = "#ffe055";
          g.fillRect(56, Math.max(4, dy - 12), 8, 8);
        } else if (unitKey === "raid_pirate_cap") {
          // 反攻小Boss 海盗大副：幽冥翠金骸骨光晕
          tintOpaquePixels(g, 160, 160, 1.05, 1.15, 0.76, 8, 18, -10);
          g.fillStyle = "#ff6a2b";
          g.fillRect(68, Math.max(8, dy - 6), 24, 8);
        } else if (unitKey === "raid_dark_vanguard") {
          // 反攻小Boss 暗黑先锋官：紫焰魔铠 + 先锋金角
          tintOpaquePixels(g, 160, 160, 1.35, 0.72, 1.15, 25, -8, 18);
          g.fillStyle = "#ffe055";
          g.fillRect(66, Math.max(8, dy - 8), 28, 8);
        }
      }

      // 4. 统一加上清晰锐利的 HD-2D 像素描边（Boss 带暗红金辉描边，普通单位深棕墨线描边）
      const outlineColor = !isAlly && def.boss
        ? [52, 10, 18, 252]
        : (!isAlly && def.elite ? [44, 12, 48, 248] : [24, 14, 10, 242]);
      applyPixelOutline(g, 160, 160, outlineColor, 2);

      tex.needsUpdate = true;
    }

    rebuildCachedTextures() {
      if (this._entries) {
        for (const e of this._entries) this.paintEntry(e);
      }
      if (this._unitEntries) {
        for (const u of this._unitEntries) this.paintUnitEntry(u);
      }
    }
  }

  // 创建 2.5D 立体建筑模型（上排职业建筑 + 下排后勤建筑 + 图一精致农田/投石机）
  function createBuildingMesh(slot, atlas) {
    const group = new THREE.Group();
    group.position.set(slot.x, 0, slot.z);
    group.userData.buildingId = slot.id;

    // 双层石砖基座（始终存在，可点击射线命中！）
    const baseGeo = new THREE.BoxGeometry(3.42, 0.32, 3.12);
    const baseMat = new THREE.MeshLambertMaterial({ color: 0x968c7e });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = 0.16;
    base.userData.buildingId = slot.id;
    group.add(base);

    const trim = new THREE.Mesh(
      new THREE.BoxGeometry(3.18, 0.10, 2.88),
      new THREE.MeshLambertMaterial({ color: 0xb2a796 })
    );
    trim.position.y = 0.34;
    group.add(trim);

    // 悬停高亮金圈
    const ringGeo = new THREE.RingGeometry(1.78, 2.04, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffd75e,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.0
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.05;
    group.add(ring);

    // 空地提示桩（等级 0 时显示）
    const emptyGroup = new THREE.Group();
    const postGeo = new THREE.BoxGeometry(0.18, 0.9, 0.18);
    const postMat = new THREE.MeshLambertMaterial({ color: 0x7c5432 });
    [[-1.2, -1.0], [1.2, -1.0], [-1.2, 1.0], [1.2, 1.0]].forEach(([px, pz]) => {
      const p = new THREE.Mesh(postGeo, postMat);
      p.position.set(px, 0.6, pz);
      emptyGroup.add(p);
    });
    const plusMat = new THREE.MeshBasicMaterial({ color: 0xffe073 });
    const plusH = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.12, 0.28), plusMat);
    plusH.position.y = 0.44;
    const plusV = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 1.1), plusMat);
    plusV.position.y = 0.44;
    emptyGroup.add(plusH, plusV);
    group.add(emptyGroup);

    // 已建造立体屋舍组（等级 >= 1 时显示）
    const builtGroup = new THREE.Group();
    builtGroup.visible = false;

    if (slot.style === "tent") {
      // 野战医院：精致像素帐篷立绘 + 3D 红十字木牌
      const tentTex = atlas.getCellTexture("logistics", 1, 3, 0, 1, "#efe7d2", "医");
      const tentMat = new THREE.MeshBasicMaterial({ map: tentTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide });
      const tentPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), tentMat);
      tentPlane.position.set(0, 1.88, 0);
      tentPlane.rotation.x = -0.22;
      tentPlane.userData.buildingId = slot.id;
      builtGroup.add(tentPlane);
    } else if (slot.style === "farm") {
      // 升级版黄金农田：深褐垄沟沃土 + 木围栏 + 多簇错落麦穗束 + 红巾草帽稻草人！
      const soilMat = new THREE.MeshLambertMaterial({ color: 0x5c391c });
      const furrowMat = new THREE.MeshLambertMaterial({ color: 0x472a13 });
      const fenceWood = new THREE.MeshLambertMaterial({ color: 0x7d5029 });
      const soil = new THREE.Mesh(new THREE.BoxGeometry(2.96, 0.20, 2.60), soilMat);
      soil.position.y = 0.44;
      builtGroup.add(soil);

      for (let fz = -0.92; fz <= 0.95; fz += 0.46) {
        const ridge = new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.09, 0.22), furrowMat);
        ridge.position.set(0, 0.56, fz);
        builtGroup.add(ridge);
      }

      // 农田四角木桩与矮横栏
      [[-1.44, -1.26], [1.44, -1.26], [-1.44, 1.26], [1.44, 1.26]].forEach(([fx, fz]) => {
        const fp = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.62, 0.14), fenceWood);
        fp.position.set(fx, 0.66, fz);
        builtGroup.add(fp);
      });
      [-1.26, 1.26].forEach((fz) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(2.88, 0.08, 0.08), fenceWood);
        rail.position.set(0, 0.82, fz);
        builtGroup.add(rail);
      });

      const stemMat = new THREE.MeshLambertMaterial({ color: 0xc89628 });
      const earMat1 = new THREE.MeshLambertMaterial({ color: 0xf4c842 });
      const earMat2 = new THREE.MeshLambertMaterial({ color: 0xe3ad2b });
      const wheatGroup = new THREE.Group();
      for (let gx = -1.08; gx <= 1.10; gx += 0.54) {
        for (let gz = -0.92; gz <= 0.95; gz += 0.46) {
          if (Math.abs(gx) < 0.2 && Math.abs(gz) < 0.2) continue;
          const sheaf = new THREE.Group();
          sheaf.position.set(gx, 0.58, gz);
          const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, 0.46, 5), stemMat);
          stem.position.y = 0.23;
          const ear = new THREE.Mesh(
            new THREE.ConeGeometry(0.16, 0.42, 5),
            ((Math.round(gx * 10) + Math.round(gz * 10)) % 2 === 0) ? earMat1 : earMat2
          );
          ear.position.y = 0.54;
          sheaf.add(stem, ear);
          wheatGroup.add(sheaf);
        }
      }
      builtGroup.add(wheatGroup);

      // 红衣草帽小稻草人
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), fenceWood);
      pole.position.set(0, 1.18, 0);
      const arms = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.10, 0.10), fenceWood);
      arms.position.set(0, 1.46, 0);
      const coat = new THREE.Mesh(new THREE.ConeGeometry(0.28, 0.54, 5), new THREE.MeshLambertMaterial({ color: 0xc84332 }));
      coat.position.set(0, 1.38, 0);
      const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.17, 0), new THREE.MeshLambertMaterial({ color: 0xe6c48a }));
      head.position.set(0, 1.76, 0);
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.46, 0.34, 6), earMat1);
      hat.position.set(0, 2.02, 0);
      builtGroup.add(pole, arms, coat, head, hat);
      builtGroup.userData.wheatGroup = wheatGroup;
    } else if (slot.style === "catapult") {
      // 升级版守城投石机：铁箍重木车架 + 配重铁箱 + 弹药石堆 + 可动抛石长臂
      const woodDark = new THREE.MeshLambertMaterial({ color: 0x5c361a });
      const woodMid = new THREE.MeshLambertMaterial({ color: 0x8a562d });
      const ironMat = new THREE.MeshLambertMaterial({ color: 0x4a4e57 });
      const rockMat = new THREE.MeshLambertMaterial({ color: 0x8d887f });

      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.55, 0.36, 1.74), woodMid);
      frame.position.y = 0.64;
      builtGroup.add(frame);
      [[-0.92, -0.94], [0.92, -0.94], [-0.92, 0.94], [0.92, 0.94]].forEach(([wx, wz]) => {
        const tire = new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.41, 0.16, 12), ironMat);
        tire.rotation.x = Math.PI / 2;
        tire.position.set(wx, 0.46, wz);
        const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.20, 10), woodDark);
        hub.rotation.x = Math.PI / 2;
        hub.position.set(wx, 0.46, wz);
        builtGroup.add(tire, hub);
      });
      [-0.64, 0.64].forEach((uz) => {
        const up = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.5, 0.22), woodDark);
        up.position.set(0.18, 1.46, uz);
        const brace = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.16, 0.16), woodDark);
        brace.position.set(-0.24, 1.12, uz);
        brace.rotation.z = 0.58;
        builtGroup.add(up, brace);
      });
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 1.54), ironMat);
      crossbar.position.set(0.18, 2.02, 0);
      builtGroup.add(crossbar);

      // 旁侧备用巨石堆
      [[-1.15, 0.95, 0.22], [-0.88, 1.05, 0.19], [-1.02, 0.82, 0.18]].forEach(([rx, rz, rr]) => {
        const ammo = new THREE.Mesh(new THREE.DodecahedronGeometry(rr, 0), rockMat);
        ammo.position.set(rx, 0.46 + rr * 0.6, rz);
        builtGroup.add(ammo);
      });

      const armGroup = new THREE.Group();
      armGroup.position.set(0.18, 1.38, 0);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.20, 0.22), woodMid);
      beam.position.set(-0.62, 0.44, 0);
      beam.rotation.z = -0.45;
      const counterWeight = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.48, 0.52), ironMat);
      counterWeight.position.set(0.52, -0.06, 0);
      const cup = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.28, 0.66), ironMat);
      cup.position.set(-1.62, 0.94, 0);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.33, 0), rockMat);
      rock.position.set(-1.62, 1.20, 0);
      armGroup.add(beam, counterWeight, cup, rock);
      builtGroup.add(armGroup);
      builtGroup.userData.catapultArm = armGroup;
    } else {
      // 3D 中世纪木筋石屋 + 烟囱 + 屋顶 + 木门 + 像素职业挂牌
      const bodyH = slot.style === "tower" ? 2.55 : 1.74;
      const bodyW = slot.style === "tower" ? 2.05 : 2.62;
      const bodyD = slot.style === "tower" ? 2.05 : 2.32;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, bodyH, bodyD),
        new THREE.MeshLambertMaterial({ color: slot.wallColor })
      );
      body.position.y = 0.38 + bodyH / 2;
      body.userData.buildingId = slot.id;
      builtGroup.add(body);

      // 中世纪木筋立柱装饰
      const timberMat = new THREE.MeshLambertMaterial({ color: 0x5c3b20 });
      [[-bodyW / 2, -bodyD / 2], [bodyW / 2, -bodyD / 2], [-bodyW / 2, bodyD / 2], [bodyW / 2, bodyD / 2]].forEach(([tx, tz]) => {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.14, bodyH, 0.14), timberMat);
        post.position.set(tx, 0.38 + bodyH / 2, tz);
        builtGroup.add(post);
      });

      // 立体屋顶 + 石烟囱
      let roof;
      if (slot.style === "tower" || slot.style === "chapel") {
        roof = new THREE.Mesh(
          new THREE.ConeGeometry(slot.style === "tower" ? 1.60 : 1.90, 1.68, 4),
          new THREE.MeshLambertMaterial({ color: slot.roofColor })
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 0.38 + bodyH + 0.84;
      } else {
        roof = new THREE.Mesh(
          new THREE.ConeGeometry(2.10, 1.28, 4),
          new THREE.MeshLambertMaterial({ color: slot.roofColor })
        );
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.08, 1, 0.96);
        roof.position.y = 0.38 + bodyH + 0.64;

        const chimney = new THREE.Mesh(
          new THREE.BoxGeometry(0.38, 0.85, 0.38),
          new THREE.MeshLambertMaterial({ color: 0x7a6e65 })
        );
        chimney.position.set(0.75, 0.38 + bodyH + 0.72, -0.45);
        builtGroup.add(chimney);
      }
      roof.userData.buildingId = slot.id;
      builtGroup.add(roof);

      const door = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 1.04, 0.16),
        new THREE.MeshLambertMaterial({ color: 0x5c361a })
      );
      door.position.set(0, 0.88, bodyD / 2 + 0.04);
      builtGroup.add(door);

      const winMat = new THREE.MeshBasicMaterial({ color: 0xffdf7a });
      [-0.75, 0.75].forEach((wx) => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.12), winMat);
        w.position.set(wx, 1.38, bodyD / 2 + 0.04);
        builtGroup.add(w);
      });

      // 顶部悬浮像素招牌
      const ic = slot.icon;
      const rows = ic.sheet === "heroes" ? 2 : (ic.sheet === "icons" ? 3 : 1);
      const cols = 3;
      const signTex = atlas.getCellTexture(ic.sheet, rows, cols, ic.row, ic.col, "#ffd566", slot.name[0]);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45, 1.45),
        new THREE.MeshBasicMaterial({ map: signTex, transparent: true, alphaTest: 0.12, side: THREE.DoubleSide })
      );
      sign.position.set(0, 0.38 + bodyH + 1.58, 0.35);
      sign.rotation.x = -0.35;
      sign.userData.buildingId = slot.id;
      builtGroup.add(sign);
    }

    group.add(builtGroup);

    const hitBox = new THREE.Mesh(
      new THREE.BoxGeometry(3.5, 4.2, 3.2),
      new THREE.MeshBasicMaterial({ visible: false })
    );
    hitBox.position.y = 2.1;
    hitBox.userData.buildingId = slot.id;
    group.add(hitBox);

    return {
      id: slot.id,
      slot,
      group,
      ring,
      ringMat,
      emptyGroup,
      builtGroup,
      hitBox,
      popAnim: 0,
      lastLevel: -1
    };
  }

  class Scene3D {
    constructor(canvas3d, overlayCanvas) {
      this.canvas3d = canvas3d;
      this.overlay = overlayCanvas;
      this.octx = overlayCanvas.getContext("2d");
      this.atlas = new PixelAtlas();
      this.shadowTex = makeShadowTexture();
      this.cheerBladeTex = makeCheerBladeTexture();
      this.flagTexEnemy = makeWarFlagTexture(false, false);
      this.flagTexBoss = makeWarFlagTexture(false, true);
      this.flagTexAlly = makeWarFlagTexture(true, false);

      this.renderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true, powerPreference: "high-performance" });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      if (THREE.ACESFilmicToneMapping !== undefined) {
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 0.95;
      }

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x76b8e6);
      this.scene.fog = new THREE.FogExp2(0x88c4e8, 0.0046);

      this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 240);
      this.camTargetX = 8.5;
      this.camCurrentX = 8.5;
      this.camZoom = 1.0;
      this.camTargetZoom = 1.0;
      this.followFrontline = false;
      this.screenShake = 0;

      const hemi = new THREE.HemisphereLight(0xfff5e0, 0x3e5438, 0.70);
      this.scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xffecc6, 0.68);
      sun.position.set(28, 46, 30);
      this.scene.add(sun);

      this.planeGeo = new THREE.PlaneGeometry(1, 1);
      this.shadowGeo = new THREE.PlaneGeometry(1, 1);
      this.shadowMat = new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false });
      this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
      this.ringGeo = new THREE.RingGeometry(0.84, 1.0, 28);

      this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      this.raycaster = new THREE.Raycaster();
      this.pointerNdc = new THREE.Vector2(-99, -99);
      this.cursorWorld = new THREE.Vector3(0, 0, 0);
      this.cursorOnGround = false;

      this.buildingObjs = new Map();
      this.buildingHitMeshes = [];
      this.dummyObjs = new Map();
      this.dummyHitMeshes = [];
      this.castleHitMesh = null;
      this.castleRingMat = null;
      this.wallObj = null;
      this.wallHovered = false;
      this.hoveredTrainKey = null;
      this.campObjs = [];
      this.unitMeshes = new Map();
      this.cartMeshes = new Map();
      this.dropMeshes = new Map();
      this.projMeshes = new Map();
      this.effectMeshes = new Map();
      this.particleMeshes = new Map();
      this.swayTrees = [];
      this.fireFlames = [];
      this.driftClouds = [];
      this.seaMesh = null;
      this.pirateShip = null;

      this.magnetRing = new THREE.Mesh(
        new THREE.RingGeometry(0.88, 1.0, 32),
        new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.48, side: THREE.DoubleSide, depthWrite: false })
      );
      this.magnetRing.rotation.x = -Math.PI / 2;
      this.magnetRing.position.y = 0.08;
      this.magnetRing.visible = false;
      this.scene.add(this.magnetRing);

      this.buildStaticWorld();
      this.buildBuildings();
      this.buildBorderWall();
      this.buildCamps();
      this.resize();
      window.addEventListener("resize", () => this.resize());
    }

    resize() {
      const rect = this.canvas3d.parentElement.getBoundingClientRect();
      const w = Math.max(320, Math.floor(rect.width));
      const h = Math.max(240, Math.floor(rect.height));
      this.width = w;
      this.height = h;
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      this.overlay.width = Math.floor(w * dpr);
      this.overlay.height = Math.floor(h * dpr);
      this.octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }

    buildStaticWorld() {
      // 1. 村庄繁花草坪区 (X: -22 .. 24)
      const villageGrass = makePixelGroundTexture("#4e8e41", "#5fa84e", "#3d7532", "village");
      villageGrass.repeat.set(14, 12);
      const villagePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(46, 44),
        new THREE.MeshLambertMaterial({ map: villageGrass })
      );
      villagePlane.rotation.x = -Math.PI / 2;
      villagePlane.position.set(1, -0.02, 0);
      this.scene.add(villagePlane);

      // 5 排镶边夯土训练场
      const yardTex = makeBorderedRoadTexture("#b08a56", "#c49e68", "#967140", "#8e887d", "#4e8e41");
      yardTex.repeat.set(6, 1);
      const yard = new THREE.Mesh(
        new THREE.PlaneGeometry(21.5, 11.4),
        new THREE.MeshLambertMaterial({ map: yardTex })
      );
      yard.rotation.x = -Math.PI / 2;
      yard.position.set(8.6, 0.01, 0);
      this.scene.add(yard);

      // 5 排清晰木桩分道线与右侧金色整备集结带
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xe6cfa0, transparent: true, opacity: 0.42 });
      [-5.25, -3.15, -1.05, 1.05, 3.15, 5.25].forEach((lz) => {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(20.6, 0.08), lineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(8.8, 0.025, lz);
        this.scene.add(line);
      });
      const rallyStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(1.6, 10.6),
        new THREE.MeshBasicMaterial({ color: 0xe8b438, transparent: true, opacity: 0.40 })
      );
      rallyStrip.rotation.x = -Math.PI / 2;
      rallyStrip.position.set(WORLD.RALLY_X, 0.03, 0);
      this.scene.add(rallyStrip);

      // 训练场南北矮木栅栏
      const fenceMat = new THREE.MeshLambertMaterial({ color: 0x724523 });
      [-5.75, 5.75].forEach((fz) => {
        const rail = new THREE.Mesh(new THREE.BoxGeometry(21.4, 0.16, 0.14), fenceMat);
        rail.position.set(8.6, 0.48, fz);
        this.scene.add(rail);
        for (let fx = -1.6; fx <= 19.2; fx += 2.6) {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.72, 0.18), fenceMat);
          post.position.set(fx, 0.36, fz);
          this.scene.add(post);
        }
      });

      // 村庄出征木桥与清澈小溪（X = 23.6 村庄与迷雾森林交界处点睛景观！）
      const streamMat = new THREE.MeshLambertMaterial({ color: 0x3b96d4, transparent: true, opacity: 0.88 });
      [-14.8, 14.8].forEach((sz) => {
        const stream = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 18.2), streamMat);
        stream.rotation.x = -Math.PI / 2;
        stream.position.set(23.7, 0.01, sz);
        this.scene.add(stream);
      });
      const bridgeWood = new THREE.MeshLambertMaterial({ color: 0x7d502b });
      [-5.45, 5.45].forEach((bz) => {
        const parapet = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.65, 0.24), bridgeWood);
        parapet.position.set(23.7, 0.35, bz);
        this.scene.add(parapet);
      });

      // 2. 4 大连续区域精细地貌拼接（镶边石砌古道 + 海岸重木栈桥）
      const regionConfigs = [
        { start: 24, end: 48, theme: "forest", base: "#458439", acc: "#559a46", dark: "#356a2b", road: "#9f7b4c", roadAcc: "#b28d5b", roadDark: "#856338", curb: "#8c8980" },
        { start: 48, end: 72, theme: "autumn", base: "#797e38", acc: "#909445", dark: "#61662b", road: "#8d6d46", roadAcc: "#a17e54", roadDark: "#735635", curb: "#7d756b" },
        { start: 72, end: 95, theme: "beach",  base: "#cfa96a", acc: "#dfb978", dark: "#b69052", isPier: true },
        { start: 95, end: 128, theme: "fortress", base: "#3a2e38", acc: "#4a3b47", dark: "#292028", road: "#504148", roadAcc: "#63515a", roadDark: "#3c3036", curb: "#2c222a" }
      ];
      for (const rc of regionConfigs) {
        const len = rc.end - rc.start;
        const cx = (rc.start + rc.end) / 2;
        const gTex = makePixelGroundTexture(rc.base, rc.acc, rc.dark, rc.theme);
        gTex.repeat.set(Math.ceil(len / 3.5), 11);
        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(len, 44),
          new THREE.MeshLambertMaterial({ map: gTex })
        );
        ground.rotation.x = -Math.PI / 2;
        ground.position.set(cx, -0.02, 0);
        this.scene.add(ground);

        const rTex = rc.isPier
          ? makeWoodPlankTexture()
          : makeBorderedRoadTexture(rc.road, rc.roadAcc, rc.roadDark, rc.curb, rc.base);
        rTex.repeat.set(rc.isPier ? Math.ceil(len / 2.6) : Math.ceil(len / 3.2), 1);
        const road = new THREE.Mesh(
          new THREE.PlaneGeometry(len, 10.7),
          new THREE.MeshLambertMaterial({ map: rTex })
        );
        road.rotation.x = -Math.PI / 2;
        road.position.set(cx, 0.016, 0);
        this.scene.add(road);
      }

      // 3. 海盗海岸段（X: 72..95）：碧蓝波浪大海 + 精细双桅海盗战舰 + 礁石灯塔 + 码头缆桩
      const seaTex = makePixelGroundTexture("#1d72ad", "#3290cf", "#15598a", "beach");
      seaTex.repeat.set(9, 5);
      this.seaMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(25, 17),
        new THREE.MeshLambertMaterial({ map: seaTex, transparent: true, opacity: 0.93 })
      );
      this.seaMesh.rotation.x = -Math.PI / 2;
      this.seaMesh.position.set(83.5, 0.04, -14.4);
      this.scene.add(this.seaMesh);

      // 升级版 3D 双桅海盗大帆船（含船首斜桅、船尾楼、火炮舷窗、双层鼓风帆与骷髅黑旗！）
      this.pirateShip = new THREE.Group();
      const hullMat = new THREE.MeshLambertMaterial({ color: 0x58341d });
      const deckMat = new THREE.MeshLambertMaterial({ color: 0x7c4e2b });
      const sailMat = new THREE.MeshLambertMaterial({ color: 0xf3ead6 });
      const darkIron = new THREE.MeshLambertMaterial({ color: 0x2c2d33 });

      const hull = new THREE.Mesh(new THREE.BoxGeometry(5.2, 1.15, 1.85), hullMat);
      hull.position.y = 0.55;
      const bow = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.5, 4), hullMat);
      bow.rotation.z = Math.PI / 2;
      bow.rotation.x = Math.PI / 4;
      bow.position.set(-3.1, 0.65, 0);
      const sternCastle = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.95, 1.75), deckMat);
      sternCastle.position.set(1.95, 1.45, 0);
      const bowsprit = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.10, 1.9, 6), deckMat);
      bowsprit.rotation.z = 1.25;
      bowsprit.position.set(-3.9, 1.15, 0);

      // 船舷 4 门黑铁加农炮
      [-1.4, -0.4, 0.6, 1.6].forEach((cx) => {
        const cannon = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.13, 0.55, 6), darkIron);
        cannon.rotation.x = Math.PI / 2;
        cannon.position.set(cx, 0.72, 0.98);
        this.pirateShip.add(cannon);
      });

      // 主桅与前桅 + 双层横帆 + 瞭望篮
      [[-0.8, 3.6, 2.1], [1.0, 4.2, 2.5]].forEach(([mx, mh, sw]) => {
        const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.10, 0.14, mh, 6), hullMat);
        mast.position.set(mx, mh * 0.5 + 0.4, 0);
        const crow = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.22, 0.25, 7), deckMat);
        crow.position.set(mx, mh - 0.15, 0);
        const sailLow = new THREE.Mesh(new THREE.BoxGeometry(sw, 1.35, 0.14), sailMat);
        sailLow.position.set(mx, 2.05, 0.18);
        const sailHigh = new THREE.Mesh(new THREE.BoxGeometry(sw * 0.78, 1.0, 0.12), sailMat);
        sailHigh.position.set(mx, 3.35, 0.16);
        this.pirateShip.add(mast, crow, sailLow, sailHigh);
      });
      const skullBanner = new THREE.Mesh(
        new THREE.PlaneGeometry(1.15, 0.68),
        new THREE.MeshBasicMaterial({ map: this.flagTexBoss, transparent: true, alphaTest: 0.1, side: THREE.DoubleSide })
      );
      skullBanner.position.set(1.55, 4.55, 0);
      this.pirateShip.add(hull, bow, sternCastle, bowsprit, skullBanner);
      this.pirateShip.position.set(84.5, 0.05, -15.4);
      this.scene.add(this.pirateShip);

      // 码头系船木桩
      const pierMat = new THREE.MeshLambertMaterial({ color: 0x6b4523 });
      for (let px = 73.5; px <= 94; px += 3.2) {
        [-5.55, 5.55].forEach((pz) => {
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.22, 1.05, 7), pierMat);
          post.position.set(px, 0.42, pz);
          const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.12, 7), darkIron);
          cap.position.set(px, 0.96, pz);
          this.scene.add(post, cap);
        });
      }

      // 4. 最左侧：我方蓝色石砌主城堡
      const allyTex = this.atlas.getSingleTexture("allyCastle", "#3b74c7", "蓝堡");
      const allyPlinth = new THREE.Mesh(
        new THREE.BoxGeometry(10.5, 0.48, 11.2),
        new THREE.MeshLambertMaterial({ color: 0x898c94 })
      );
      allyPlinth.position.set(WORLD.CASTLE_X - 0.8, 0.24, 0);
      this.scene.add(allyPlinth);
      const allySprite = new THREE.Mesh(
        new THREE.PlaneGeometry(11.4, 8.2),
        new THREE.MeshBasicMaterial({ map: allyTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
      );
      allySprite.position.set(WORLD.CASTLE_X - 0.8, 4.18, -0.5);
      allySprite.rotation.x = -0.22;
      this.scene.add(allySprite);

      this.castleRingMat = new THREE.MeshBasicMaterial({
        color: 0x76d6ff, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false
      });
      const castleRing = new THREE.Mesh(new THREE.RingGeometry(5.1, 5.7, 36), this.castleRingMat);
      castleRing.rotation.x = -Math.PI / 2;
      castleRing.position.set(WORLD.CASTLE_X - 0.8, 0.08, 0);
      this.scene.add(castleRing);
      this.castleHitMesh = new THREE.Mesh(
        new THREE.BoxGeometry(10.6, 8.6, 11.2),
        new THREE.MeshBasicMaterial({ visible: false })
      );
      this.castleHitMesh.position.set(WORLD.CASTLE_X - 0.8, 4.3, 0);
      this.castleHitMesh.userData = { interactType: "castle" };
      this.scene.add(this.castleHitMesh);

      // 5. 最右侧：敌方红顶暗黑城堡（位于第 12 关魔王殿右侧 X = 119.9，完整展现门前红城堡魔王！）
      const enemyTex = this.atlas.getSingleTexture("enemyCastle", "#8a2626", "红堡");
      const enemyPlinth = new THREE.Mesh(
        new THREE.BoxGeometry(11.2, 0.56, 12.2),
        new THREE.MeshLambertMaterial({ color: 0x3b313a })
      );
      enemyPlinth.position.set(WORLD.ENEMY_CASTLE_X + 6.4, 0.28, 0);
      this.scene.add(enemyPlinth);
      const enemySteps = new THREE.Mesh(
        new THREE.BoxGeometry(1.2, 0.26, 6.8),
        new THREE.MeshLambertMaterial({ color: 0x4c3f4a })
      );
      enemySteps.position.set(WORLD.ENEMY_CASTLE_X + 0.5, 0.13, 0);
      this.scene.add(enemySteps);
      const enemySprite = new THREE.Mesh(
        new THREE.PlaneGeometry(11.4, 10.6),
        new THREE.MeshBasicMaterial({ map: enemyTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
      );
      enemySprite.position.set(WORLD.ENEMY_CASTLE_X + 6.2, 5.55, -0.5);
      enemySprite.rotation.x = -0.22;
      this.scene.add(enemySprite);

      // 6. 远景立体山峦剪影、漂浮体素云朵与沿途 3D 微缩沙盘景物
      this.decorateScenery();
    }

    decorateScenery() {
      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4426 });
      const pineMat1 = new THREE.MeshLambertMaterial({ color: 0x2b7536 });
      const pineMat2 = new THREE.MeshLambertMaterial({ color: 0x3a9145 });
      const pineMat3 = new THREE.MeshLambertMaterial({ color: 0x4ca856 });
      const autumnMat1 = new THREE.MeshLambertMaterial({ color: 0xc26c24 });
      const autumnMat2 = new THREE.MeshLambertMaterial({ color: 0xd88c2c });
      const autumnMat3 = new THREE.MeshLambertMaterial({ color: 0xb84327 });
      const palmMat = new THREE.MeshLambertMaterial({ color: 0x4fa842 });
      const rockMat = new THREE.MeshLambertMaterial({ color: 0x7a7d84 });
      const mossMat = new THREE.MeshLambertMaterial({ color: 0x4c8740 });
      const darkPillarMat = new THREE.MeshLambertMaterial({ color: 0x332832 });

      // 1) 远景立体层叠山峦与海岸礁崖（极大地增强 2.5D 沙盘纵深感！）
      const hillConfigs = [
        { x: -8, w: 9, h: 5.5, col: 0x3d7a3c }, { x: 6, w: 11, h: 6.4, col: 0x468744 },
        { x: 20, w: 10, h: 5.8, col: 0x3b7539 }, { x: 34, w: 12, h: 7.0, col: 0x356b34 },
        { x: 46, w: 9, h: 6.2, col: 0x5c6835 }, { x: 58, w: 11, h: 7.4, col: 0x6e633b },
        { x: 70, w: 9, h: 6.0, col: 0x7d6c48 }, { x: 96, w: 10, h: 7.8, col: 0x342833 },
        { x: 108, w: 13, h: 9.6, col: 0x2a1e29 }, { x: 120, w: 12, h: 8.8, col: 0x241823 }
      ];
      for (const hc of hillConfigs) {
        const hill = new THREE.Mesh(
          new THREE.ConeGeometry(hc.w * 0.65, hc.h, 6),
          new THREE.MeshLambertMaterial({ color: hc.col })
        );
        hill.position.set(hc.x, hc.h * 0.45 - 0.3, -20.2 - (hc.h % 2));
        hill.scale.set(1.35, 1, 0.72);
        this.scene.add(hill);
      }

      // 海盗海岸远海礁石岛与暖光小灯塔
      const reef = new THREE.Mesh(new THREE.ConeGeometry(2.6, 2.2, 6), rockMat);
      reef.position.set(76.2, 0.8, -17.6);
      const lighthouse = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.62, 3.2, 8), new THREE.MeshLambertMaterial({ color: 0xebe5d8 }));
      lighthouse.position.set(76.2, 2.9, -17.6);
      const beacon = new THREE.Mesh(new THREE.OctahedronGeometry(0.42, 0), new THREE.MeshBasicMaterial({ color: 0xffe478 }));
      beacon.position.set(76.2, 4.75, -17.6);
      this.scene.add(reef, lighthouse, beacon);

      // 漂浮高空体素云朵
      const cloudMat = new THREE.MeshBasicMaterial({ color: 0xf4f9ff, transparent: true, opacity: 0.72 });
      for (let cx = -10; cx <= 118; cx += 18) {
        const cg = new THREE.Group();
        const b1 = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.85, 1.4), cloudMat);
        const b2 = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.75, 1.2), cloudMat);
        b2.position.set(0.5, 0.55, 0);
        cg.add(b1, b2);
        cg.position.set(cx, 11.2 + (Math.abs(cx) % 2.4), -22.5);
        this.scene.add(cg);
        this.driftClouds.push({ mesh: cg, baseX: cx, speed: 0.25 + (Math.abs(cx) % 3) * 0.08 });
      }

      // 2) 升级版三层丰茂松树/秋枫 + 树根灌木簇
      const addPine = (x, z, sc = 1, autumn = false) => {
        const g = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.27, 1.15, 6), trunkMat);
        trunk.position.y = 0.56;
        const bush = new THREE.Mesh(new THREE.DodecahedronGeometry(0.42, 0), autumn ? autumnMat1 : mossMat);
        bush.position.set(0.25, 0.26, 0.18);
        const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.22, 1.55, 7), autumn ? autumnMat1 : pineMat1);
        c1.position.y = 1.62;
        const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.96, 1.38, 7), autumn ? autumnMat2 : pineMat2);
        c2.position.set(0.04, 2.45, 0);
        const c3 = new THREE.Mesh(new THREE.ConeGeometry(0.66, 1.12, 7), autumn ? autumnMat3 : pineMat3);
        c3.position.set(-0.03, 3.18, 0);
        const sh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
        sh.rotation.x = -Math.PI / 2;
        sh.scale.set(2.4, 2.4, 1);
        sh.position.y = 0.03;
        g.add(sh, trunk, bush, c1, c2, c3);
        g.position.set(x, 0, z);
        g.scale.setScalar(sc);
        this.scene.add(g);
        this.swayTrees.push({ mesh: g, phase: Math.random() * Math.PI * 2 });
      };

      const addPalm = (x, z, sc = 1) => {
        const g = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.25, 2.55, 6), trunkMat);
        trunk.position.y = 1.26;
        trunk.rotation.z = 0.14;
        g.add(trunk);
        // 椰果簇
        const cocoMat = new THREE.MeshLambertMaterial({ color: 0x543318 });
        [[-0.22, 0.12], [-0.05, -0.14]].forEach(([ox, oz]) => {
          const coco = new THREE.Mesh(new THREE.DodecahedronGeometry(0.14, 0), cocoMat);
          coco.position.set(ox, 2.35, oz);
          g.add(coco);
        });
        for (let i = 0; i < 6; i++) {
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.48, 0.12, 0.44), palmMat);
          const ang = (i / 6) * Math.PI * 2;
          leaf.position.set(Math.cos(ang) * 0.68 - 0.15, 2.52, Math.sin(ang) * 0.68);
          leaf.rotation.y = -ang;
          leaf.rotation.z = -0.36;
          g.add(leaf);
        }
        g.position.set(x, 0, z);
        g.scale.setScalar(sc);
        this.scene.add(g);
        this.swayTrees.push({ mesh: g, phase: Math.random() * Math.PI * 2 });
      };

      // 路边中世纪暖光木路灯与里程石组合
      const lanternWood = new THREE.MeshLambertMaterial({ color: 0x5e3b1e });
      const lanternGlow = new THREE.MeshBasicMaterial({ color: 0xffd86b });
      const addRoadLantern = (x, z) => {
        const g = new THREE.Group();
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.85, 0.16), lanternWood);
        post.position.y = 0.92;
        const arm = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.14, 0.56), lanternWood);
        arm.position.set(0, 1.78, z < 0 ? 0.22 : -0.22);
        const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.34, 0.28), lanternGlow);
        lamp.position.set(0, 1.54, z < 0 ? 0.40 : -0.40);
        g.add(post, arm, lamp);
        g.position.set(x, 0, z);
        this.scene.add(g);
      };

      const addBoulderCluster = (x, z, mossy = true) => {
        const g = new THREE.Group();
        const r1 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.56, 0), rockMat);
        r1.position.set(0, 0.32, 0);
        const r2 = new THREE.Mesh(new THREE.DodecahedronGeometry(0.36, 0), rockMat);
        r2.position.set(0.45, 0.22, 0.25);
        g.add(r1, r2);
        if (mossy) {
          const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.34, 0.52, 5), mossMat);
          tuft.position.set(-0.32, 0.26, 0.22);
          g.add(tuft);
        }
        g.position.set(x, 0, z);
        this.scene.add(g);
      };

      const addTorchPillar = (x, z) => {
        const g = new THREE.Group();
        const base = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.35, 1.05), darkPillarMat);
        base.position.y = 0.18;
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.74, 2.2, 0.74), darkPillarMat);
        col.position.y = 1.25;
        const bowl = new THREE.Mesh(new THREE.CylinderGeometry(0.52, 0.32, 0.28, 6), new THREE.MeshLambertMaterial({ color: 0x1e1820 }));
        bowl.position.y = 2.42;
        const flame = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.44, 0),
          new THREE.MeshBasicMaterial({ color: 0xff6b26 })
        );
        flame.position.y = 2.75;
        g.add(base, col, bowl, flame);
        g.position.set(x, 0, z);
        this.scene.add(g);
        this.fireFlames.push({ mesh: flame, phase: Math.random() * 6 });
      };

      // 红城堡要塞入口黑曜魔门（X = 95.1）
      [-5.9, 5.9].forEach((gz) => {
        const obelisk = new THREE.Mesh(new THREE.BoxGeometry(1.4, 4.2, 1.4), darkPillarMat);
        obelisk.position.set(95.1, 2.1, gz);
        const spike = new THREE.Mesh(new THREE.ConeGeometry(0.95, 1.4, 4), new THREE.MeshLambertMaterial({ color: 0x7a1c2e }));
        spike.rotation.y = Math.PI / 4;
        spike.position.set(95.1, 4.9, gz);
        const rune = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.8, 0.24), new THREE.MeshBasicMaterial({ color: 0xff3b56 }));
        rune.position.set(94.38, 2.3, gz);
        this.scene.add(obelisk, spike, rune);
      });

      // 村庄周围翠绿松树与路灯
      for (let x = -14; x <= 22; x += 5.5) {
        addPine(x + (Math.random() - 0.5) * 1.8, -13.2 - Math.random() * 3.5, 0.95 + Math.random() * 0.35);
        addPine(x + (Math.random() - 0.5) * 1.8, 12.8 + Math.random() * 3.5, 0.95 + Math.random() * 0.35);
      }
      addRoadLantern(20.6, -5.65);
      addRoadLantern(20.6, 5.65);

      // 迷雾森林密林 + 路边苔石路灯（为图一 z = ±8.0 农田/投石机留出开阔空地）
      for (let x = 25; x <= 47; x += 3.8) {
        addPine(x, -11.8 - Math.random() * 4.5, 1.0 + Math.random() * 0.42, false);
        addPine(x + 1.2, 11.8 + Math.random() * 4.5, 1.0 + Math.random() * 0.42, false);
      }
      [26.2, 38.6].forEach((lx) => {
        addRoadLantern(lx, 5.62);
        addBoulderCluster(lx + 3.2, -5.85, true);
      });

      // 秘境古道秋枫林、苔石群与路灯
      for (let x = 49; x <= 71; x += 4.2) {
        addPine(x, -8.5 - Math.random() * 4.5, 1.0 + Math.random() * 0.4, true);
        addPine(x + 1.4, 8.5 + Math.random() * 4.5, 1.0 + Math.random() * 0.4, true);
        if (x % 8 < 4) addBoulderCluster(x + 0.8, (x % 2 === 0 ? 1 : -1) * 6.35, false);
      }
      addRoadLantern(57.2, 5.65);
      addRoadLantern(65.8, -5.65);

      // 海盗海岸椰林
      for (let x = 73; x <= 93; x += 5.2) {
        addPalm(x, 8.4 + Math.random() * 4.2, 0.95 + Math.random() * 0.3);
        if (x < 77 || x > 90) addPalm(x, -7.2, 0.9);
      }

      // 红城堡要塞燃烧火盆石柱
      for (let x = 97; x <= 112; x += 4.6) {
        addTorchPillar(x, -7.0);
        addTorchPillar(x, 7.0);
      }
    }

    buildBuildings() {
      for (const slot of BUILDING_SLOTS) {
        const obj = createBuildingMesh(slot, this.atlas);
        if (slot.requiresRegion1) obj.group.visible = false;
        this.scene.add(obj.group);
        this.buildingObjs.set(slot.id, obj);
        this.buildingHitMeshes.push(obj.hitBox);
      }
    }

    // 边界主城墙（X = 48.0 交界处，含拱门、南北箭楼、垛口与 3 名驻守士兵）
    buildBorderWall() {
      const group = new THREE.Group();
      group.position.set(WORLD.WALL_X, 0, 0);
      group.visible = false;

      const stoneMain = new THREE.MeshLambertMaterial({ color: 0x9aa0a8 });
      const stoneDark = new THREE.MeshLambertMaterial({ color: 0x6f747d });
      const roofBlue = new THREE.MeshLambertMaterial({ color: 0x2f68bd });

      const intact = new THREE.Group();
      [-3.85, 3.85].forEach((wz) => {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.55, 3.8), stoneMain);
        seg.position.set(0, 1.275, wz);
        intact.add(seg);
      });
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.05, 4.1), stoneDark);
      lintel.position.set(0, 2.08, 0);
      intact.add(lintel);

      for (let cz = -5.4; cz <= 5.5; cz += 1.2) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.52, 0.62), stoneDark);
        merlon.position.set(0.68, 2.82, cz);
        intact.add(merlon);
      }

      [-6.0, 6.0].forEach((tz) => {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.4, 2.1), stoneDark);
        tower.position.set(0, 1.7, tz);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.35, 4), roofBlue);
        cap.rotation.y = Math.PI / 4;
        cap.position.set(0, 4.08, tz);
        intact.add(tower, cap);
      });

      const garrisonMeshes = [];
      [-3.1, 0, 3.1].forEach((gz) => {
        const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.15, side: THREE.DoubleSide });
        const sp = new THREE.Mesh(this.planeGeo, mat);
        sp.position.set(0.1, 3.18, gz);
        sp.scale.set(1.06, 1.06, 1);
        sp.rotation.x = -0.25;
        sp.visible = false;
        intact.add(sp);
        garrisonMeshes.push({ mesh: sp, mat, lastJob: null });
      });

      const rubble = new THREE.Group();
      rubble.visible = false;
      for (let rz = -5.0; rz <= 5.0; rz += 1.4) {
        const blk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + (Math.abs(rz) % 0.3), 0), stoneDark);
        blk.position.set((Math.random() - 0.5) * 0.8, 0.35, rz);
        rubble.add(blk);
      }

      const hoverMat = new THREE.MeshBasicMaterial({ color: 0x76d6ff, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false });
      const hoverBar = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 13.6), hoverMat);
      hoverBar.rotation.x = -Math.PI / 2;
      hoverBar.position.y = 0.06;
      const hitBox = new THREE.Mesh(new THREE.BoxGeometry(2.8, 4.6, 13.8), new THREE.MeshBasicMaterial({ visible: false }));
      hitBox.position.y = 2.3;
      hitBox.userData = { interactType: "wall" };

      group.add(intact, rubble, hoverBar, hitBox);
      this.scene.add(group);
      this.wallObj = { group, intact, rubble, garrisonMeshes, hoverMat, hitBox };
    }

    syncBorderWall(ws) {
      if (!this.wallObj) return;
      const show = !!ws.frontierUnlocked && (ws.wallLevel || 0) > 0;
      this.wallObj.group.visible = show;
      if (!show) return;
      const standing = (ws.wallHp || 0) > 0;
      this.wallObj.intact.visible = standing;
      this.wallObj.rubble.visible = !standing;
      this.wallObj.hoverMat.opacity = this.wallHovered ? 0.45 : 0.0;

      const garr = ws.wallGarrison || [];
      for (let i = 0; i < 3; i++) {
        const slot = this.wallObj.garrisonMeshes[i];
        const jid = standing ? garr[i] : null;
        if (!jid || !HERO_DEFS[jid]) {
          slot.mesh.visible = false;
          continue;
        }
        slot.mesh.visible = true;
        if (slot.lastJob !== jid) {
          slot.lastJob = jid;
          const def = HERO_DEFS[jid];
          slot.mat.map = this.atlas.getUnitTexture(true, jid, def);
          slot.mat.needsUpdate = true;
        }
        slot.mesh.position.y = 3.14 + Math.sin(ws.time * 4 + i * 1.7) * 0.05;
      }
    }

    // 升级版 12 座四大生态主题立体怪物营寨与 Boss 巢穴模型（彻底告别简陋单调的红圆锥！）
    buildCamps() {
      const logMat = new THREE.MeshLambertMaterial({ color: 0x734928 });
      const logDark = new THREE.MeshLambertMaterial({ color: 0x523219 });
      const rockMat = new THREE.MeshLambertMaterial({ color: 0x6f737a });
      const ruinStone = new THREE.MeshLambertMaterial({ color: 0x8a8377 });
      const ironMat = new THREE.MeshLambertMaterial({ color: 0x35373f });
      const obsidianMat = new THREE.MeshLambertMaterial({ color: 0x2a202b });
      const boneMat = new THREE.MeshLambertMaterial({ color: 0xe3dac9 });
      const goldMat = new THREE.MeshLambertMaterial({ color: 0xdca83a });

      for (const camp of CAMPS) {
        const group = new THREE.Group();
        group.position.set(camp.x, 0, -6.15);

        // 地面精致双环阵地纹章（弱化刺眼大红圈，呈现细腻法阵感）
        const zone = new THREE.Mesh(
          new THREE.RingGeometry(0.95, 1.22, 24),
          new THREE.MeshBasicMaterial({ color: 0xd94848, transparent: true, opacity: 0.36, side: THREE.DoubleSide })
        );
        zone.rotation.x = -Math.PI / 2;
        zone.position.set(0, 0.04, 6.15);
        group.add(zone);

        // 燕尾徽章战旗杆 + 高清燕尾像素旗帜
        const poleH = camp.isBoss ? 4.4 : 3.35;
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, poleH, 6), logDark);
        pole.position.y = poleH / 2;
        const finial = new THREE.Mesh(new THREE.OctahedronGeometry(0.18, 0), goldMat);
        finial.position.y = poleH + 0.12;
        const initFlagTex = camp.isBoss ? this.flagTexBoss : this.flagTexEnemy;
        const flagMat = new THREE.MeshBasicMaterial({
          map: initFlagTex, transparent: true, alphaTest: 0.12, side: THREE.DoubleSide
        });
        const flagW = camp.isBoss ? 2.05 : 1.55;
        const flagH = camp.isBoss ? 1.22 : 0.92;
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(flagW, flagH), flagMat);
        flag.position.set(flagW * 0.5, poleH - flagH * 0.55, 0);
        group.add(pole, finial, flag);

        // 四大区域专属立体怪物据点/巢穴建筑组（lairGroup）
        const lair = new THREE.Group();
        lair.position.set(-1.35, 0, -0.35);

        if (camp.region === 1) {
          // 区域 1（迷雾森林）：哥布林尖木寨墙 + 瞭望木塔 / 巨熊岩洞巢穴
          for (let i = -2; i <= 2; i++) {
            const stakeH = 1.05 + (Math.abs(i) % 2) * 0.24;
            const stake = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.15, stakeH, 5), logMat);
            stake.position.set(i * 0.34 - 0.3, stakeH * 0.5, 0.48);
            stake.rotation.x = 0.14;
            lair.add(stake);
          }
          if (camp.isBoss) {
            // 森林巨熊巢穴：巨石岩洞拱门 + 兽骨图腾柱
            const caveBack = new THREE.Mesh(new THREE.DodecahedronGeometry(1.45, 0), rockMat);
            caveBack.position.set(0, 1.05, -0.55);
            caveBack.scale.set(1.35, 1.15, 0.95);
            const caveDark = new THREE.Mesh(new THREE.BoxGeometry(1.12, 1.05, 0.65), new THREE.MeshBasicMaterial({ color: 0x16110e }));
            caveDark.position.set(0, 0.58, 0.42);
            const hornL = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.72, 5), boneMat);
            hornL.position.set(-0.85, 1.55, 0.1);
            hornL.rotation.z = 0.45;
            const hornR = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.72, 5), boneMat);
            hornR.position.set(0.85, 1.55, 0.1);
            hornR.rotation.z = -0.45;
            lair.add(caveBack, caveDark, hornL, hornR);
          } else {
            // 哥布林木质哨塔平台 + 兽皮斜顶
            [[-0.55, -0.45], [0.55, -0.45], [-0.55, 0.25], [0.55, 0.25]].forEach(([px, pz]) => {
              const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 0.14), logDark);
              leg.position.set(px, 0.72, pz);
              lair.add(leg);
            });
            const deck = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.14, 1.05), logMat);
            deck.position.set(0, 1.45, -0.1);
            const canopy = new THREE.Mesh(new THREE.ConeGeometry(1.05, 0.85, 4), new THREE.MeshLambertMaterial({ color: 0x9e3b2e }));
            canopy.rotation.y = Math.PI / 4;
            canopy.position.set(0, 2.22, -0.1);
            lair.add(deck, canopy);
          }
        } else if (camp.region === 2) {
          // 区域 2（秘境古道）：残破石砌遗迹立柱 + 篝火营地 / 狂暴熊王角斗祭坛
          const col1 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.85, 0.48), ruinStone);
          col1.position.set(-0.75, 0.92, -0.25);
          const col2 = new THREE.Mesh(new THREE.BoxGeometry(0.48, 1.25, 0.48), ruinStone);
          col2.position.set(0.65, 0.62, -0.25);
          // 跃动营火
          const fireLogs = new THREE.Mesh(new THREE.BoxGeometry(0.68, 0.16, 0.22), logDark);
          fireLogs.position.set(-0.05, 0.12, 0.38);
          const campFire = new THREE.Mesh(new THREE.OctahedronGeometry(0.32, 0), new THREE.MeshBasicMaterial({ color: 0xff7728 }));
          campFire.position.set(-0.05, 0.42, 0.38);
          this.fireFlames.push({ mesh: campFire, phase: camp.idx * 1.3 });
          lair.add(col1, col2, fireLogs, campFire);
          if (camp.isBoss) {
            const lintel = new THREE.Mesh(new THREE.BoxGeometry(2.1, 0.42, 0.62), ruinStone);
            lintel.position.set(-0.05, 2.02, -0.25);
            const skullTotem = new THREE.Mesh(new THREE.DodecahedronGeometry(0.38, 0), boneMat);
            skullTotem.position.set(-0.05, 2.52, -0.20);
            lair.add(lintel, skullTotem);
          }
        } else if (camp.region === 3) {
          // 区域 3（海盗海岸）：朗姆酒木桶 + 铁箍宝箱 + 海岸黑铁火炮！
          const barrelMat = new THREE.MeshLambertMaterial({ color: 0x8c562b });
          [[-0.75, 0.0], [-0.32, -0.22]].forEach(([bx, bz]) => {
            const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.28, 0.68, 8), barrelMat);
            barrel.position.set(bx, 0.34, bz);
            lair.add(barrel);
          });
          // 海盗加农炮
          const carriage = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.32, 0.46), logDark);
          carriage.position.set(0.45, 0.22, 0.25);
          const barrelGun = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.21, 1.15, 8), ironMat);
          barrelGun.rotation.z = Math.PI / 2 - 0.18;
          barrelGun.position.set(0.22, 0.52, 0.25);
          lair.add(carriage, barrelGun);
          if (camp.isBoss) {
            const chest = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.56, 0.58), goldMat);
            chest.position.set(-0.55, 0.28, 0.48);
            lair.add(chest);
          }
        } else {
          // 区域 4（红城堡要塞）：黑曜尖刺壁垒 + 猩红魔晶方尖碑 + 暗火盆！
          const wallBlk = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.25, 0.52), obsidianMat);
          wallBlk.position.set(0, 0.62, -0.25);
          const crystal = new THREE.Mesh(
            new THREE.OctahedronGeometry(camp.isBoss ? 0.62 : 0.44, 0),
            new THREE.MeshBasicMaterial({ color: 0xff2b56 })
          );
          crystal.position.set(0, camp.isBoss ? 1.95 : 1.65, -0.25);
          this.fireFlames.push({ mesh: crystal, phase: camp.idx * 0.9 });
          [-0.78, 0.78].forEach((sx) => {
            const horn = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.85, 4), obsidianMat);
            horn.position.set(sx, 1.62, -0.25);
            lair.add(horn);
          });
          lair.add(wallBlk, crystal);
        }

        group.add(lair);
        this.scene.add(group);
        this.campObjs.push({ camp, group, zone, flag, flagMat, lair, captured: false });
      }
    }

    syncBuildingLevels(buildingsMap, frontierUnlocked, catapultAnims, time) {
      for (const [id, obj] of this.buildingObjs.entries()) {
        if (obj.slot.requiresRegion1) {
          obj.group.visible = !!frontierUnlocked;
          if (!frontierUnlocked) continue;
        }
        const lv = buildingsMap[id] || 0;
        if (lv !== obj.lastLevel) {
          if (obj.lastLevel >= 0 && lv > obj.lastLevel) obj.popAnim = 0.4;
          obj.lastLevel = lv;
          obj.emptyGroup.visible = lv <= 0;
          obj.builtGroup.visible = lv > 0;
          if (lv > 0 && obj.slot.style !== "farm" && obj.slot.style !== "catapult") {
            const sc = 1 + Math.min(0.24, (lv - 1) * 0.025);
            obj.builtGroup.scale.set(1, sc, 1);
          }
        }
        if (lv > 0 && obj.builtGroup.userData.wheatGroup) {
          obj.builtGroup.userData.wheatGroup.rotation.z = Math.sin(time * 2.4 + obj.slot.x) * 0.05;
        }
        if (lv > 0 && obj.builtGroup.userData.catapultArm) {
          const anim = (catapultAnims && catapultAnims[id]) || 0;
          obj.builtGroup.userData.catapultArm.rotation.z = anim > 0 ? -Math.sin((anim / 0.45) * Math.PI) * 1.15 : 0;
        }
      }
    }

    syncDummies(dummiesList) {
      const activeIds = new Set();
      const dummyTex = this.atlas.getCellTexture("logistics", 1, 3, 0, 2, "#c99652", "桩");
      let changed = false;
      for (const d of dummiesList) {
        activeIds.add(d.id);
        let obj = this.dummyObjs.get(d.id);
        if (!obj) {
          changed = true;
          const g = new THREE.Group();
          const sh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
          sh.rotation.x = -Math.PI / 2;
          sh.scale.set(1.3, 1.3, 1);
          sh.position.y = 0.03;

          const hoverRingMat = new THREE.MeshBasicMaterial({
            color: 0xffe26b, transparent: true, opacity: 0.0, side: THREE.DoubleSide, depthWrite: false
          });
          const hoverRing = new THREE.Mesh(new THREE.RingGeometry(0.75, 1.02, 24), hoverRingMat);
          hoverRing.rotation.x = -Math.PI / 2;
          hoverRing.position.y = 0.06;

          const sprite = new THREE.Mesh(
            this.planeGeo,
            new THREE.MeshBasicMaterial({ map: dummyTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
          );
          sprite.scale.set(1.06, 1.06, 1);
          sprite.position.y = 0.54;
          sprite.rotation.x = -0.32;

          const hitBox = new THREE.Mesh(
            new THREE.BoxGeometry(2.1, 2.5, 1.85),
            new THREE.MeshBasicMaterial({ visible: false })
          );
          hitBox.position.y = 1.15;
          hitBox.userData = { interactType: "dummy", dummyId: d.id };

          g.add(sh, hoverRing, sprite, hitBox);
          this.scene.add(g);
          obj = { group: g, sprite, hoverRingMat, hitBox };
          this.dummyObjs.set(d.id, obj);
        }
        obj.group.position.set(d.x, 0, d.z);
        obj.sprite.rotation.z = d.shake > 0 ? Math.sin(d.shake * 56) * 0.25 : 0;
        const isHov = this.hoveredTrainKey === d.id;
        obj.hoverRingMat.opacity = isHov ? 0.85 : 0.0;
      }
      for (const [id, obj] of this.dummyObjs.entries()) {
        if (!activeIds.has(id)) {
          changed = true;
          this.scene.remove(obj.group);
          this.dummyObjs.delete(id);
        }
      }
      if (changed) {
        this.dummyHitMeshes = Array.from(this.dummyObjs.values()).map((o) => o.hitBox);
      }
    }

    syncCamps(capturedCount, time) {
      for (const c of this.campObjs) {
        const isCap = c.camp.idx < capturedCount;
        if (isCap !== c.captured) {
          c.captured = isCap;
          c.flagMat.map = isCap ? this.flagTexAlly : (c.camp.isBoss ? this.flagTexBoss : this.flagTexEnemy);
          c.flagMat.needsUpdate = true;
          c.zone.material.color.setHex(isCap ? 0x4cc2ff : 0xd94848);
          c.lair.visible = !isCap;
        }
        c.flag.rotation.y = Math.sin(time * 4.5 + c.camp.idx) * 0.22;
      }
    }

    createUnitVisual(u) {
      const g = new THREE.Group();
      const sh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
      sh.rotation.x = -Math.PI / 2;
      sh.position.y = 0.035;

      const isAlly = u.side === "ally";
      const def = u.def;
      const unitKey = isAlly ? u.jobId : u.enemyId;
      const tex = this.atlas.getUnitTexture(isAlly, unitKey, def);
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.15,
        side: THREE.DoubleSide
      });
      const sprite = new THREE.Mesh(this.planeGeo, mat);
      sprite.rotation.x = -0.28;

      const aura = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({ color: u.boss ? 0xff3b54 : 0xffd754, transparent: true, opacity: 0.75, side: THREE.DoubleSide })
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.045;
      aura.visible = !!u.boss;

      // Boss 专属 3D 背后立旗（让关底与反攻小 Boss 极具立体威压！）
      let bossBanner = null;
      if (!isAlly && u.boss) {
        bossBanner = new THREE.Group();
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.03, 0.04, 1.55, 5),
          new THREE.MeshLambertMaterial({ color: 0x3b2218 })
        );
        pole.position.set(0.32, 0.95, -0.14);
        const pennant = new THREE.Mesh(
          new THREE.PlaneGeometry(0.72, 0.44),
          new THREE.MeshBasicMaterial({ map: this.flagTexBoss, transparent: true, alphaTest: 0.12, side: THREE.DoubleSide })
        );
        pennant.position.set(0.66, 1.48, -0.14);
        bossBanner.add(pole, pennant);
        g.add(bossBanner);
      }

      // 敌方外围「举刀助威」战吼刀徽（未拿到攻击令牌的怪物在圈外高举刀刃欢呼助威！）
      let cheerMesh = null;
      if (!isAlly) {
        cheerMesh = new THREE.Mesh(
          this.planeGeo,
          new THREE.MeshBasicMaterial({ map: this.cheerBladeTex, transparent: true, alphaTest: 0.12, side: THREE.DoubleSide })
        );
        cheerMesh.scale.set(0.38, 0.38, 1);
        cheerMesh.rotation.x = -0.28;
        cheerMesh.visible = false;
        g.add(cheerMesh);
      }

      // 敌方头顶元素附着像素图标
      const elemMesh = new THREE.Mesh(
        this.planeGeo,
        new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.12, side: THREE.DoubleSide })
      );
      elemMesh.scale.set(0.40, 0.40, 1);
      elemMesh.rotation.x = -0.28;
      elemMesh.visible = false;

      g.add(sh, aura, sprite, elemMesh);
      this.scene.add(g);
      return { group: g, sh, sprite, mat, aura, bossBanner, cheerMesh, elemMesh, lastJob: unitKey, lastElem: null };
    }

    syncUnits(allies, enemies, time) {
      const alive = new Set();
      const all = allies.concat(enemies);
      for (const u of all) {
        if (u._retired || u.state === "healing") continue;
        if (Math.abs(u.x - this.camCurrentX) > 36) continue;
        alive.add(u.id);
        let v = this.unitMeshes.get(u.id);
        if (!v) {
          v = this.createUnitVisual(u);
          this.unitMeshes.set(u.id, v);
        }
        const keyId = u.side === "ally" ? u.jobId : u.enemyId;
        if (v.lastJob !== keyId) {
          v.lastJob = keyId;
          v.mat.map = this.atlas.getUnitTexture(u.side === "ally", keyId, u.def);
          v.mat.needsUpdate = true;
        }

        const promoScale = 1 + (u.stars || 0) * 0.12;
        const baseUnitMult = u.boss ? 0.58 : 0.47;
        const sc = u.def.scale * baseUnitMult * promoScale;
        v.sh.scale.set(sc * 0.72, sc * 0.50, 1);

        const isCheering = u.side === "enemy" && u.combatRole === "cheer";
        const cheerWave = isCheering ? Math.sin(time * 10.5 + u.id * 1.7) : 0;
        const bounce = isCheering
          ? Math.abs(cheerWave) * 0.19
          : ((u.state === "march" || u.state === "walk_to_dummy" || u.state === "walk_to_rally" || u.state === "retreat" || (u.side === "enemy" && u.combatRole === "attack"))
            ? Math.abs(Math.sin(u.walkPhase || 0)) * 0.10
            : 0);
        const lunge = u.atkAnim > 0 ? Math.sin((u.atkAnim / 0.22) * Math.PI) * 0.20 * (u.side === "ally" ? 1 : -1) : 0;

        v.group.position.set(u.x + lunge, 0, u.z);
        const flipX = u.side === "ally" && u.state === "retreat" ? -1 : 1;
        const stretchY = isCheering ? (1 + Math.max(0, cheerWave) * 0.08) : 1;
        v.sprite.scale.set(sc * flipX, sc * stretchY, 1);
        v.sprite.position.y = (sc * stretchY) * 0.49 + bounce;
        v.sprite.rotation.z = u.state === "train"
          ? Math.sin(time * 16 + u.id) * 0.14
          : (isCheering ? cheerWave * 0.20 : (bounce > 0.02 ? Math.sin(u.walkPhase || 0) * 0.07 : 0));

        if (v.bossBanner) {
          v.bossBanner.rotation.y = Math.sin(time * 4.5 + u.id) * 0.18;
        }
        if (v.cheerMesh) {
          v.cheerMesh.visible = isCheering;
          if (isCheering) {
            v.cheerMesh.position.set(-sc * 0.34, sc * 0.96 + bounce + Math.abs(cheerWave) * 0.08, 0.04);
            v.cheerMesh.rotation.z = 0.18 + cheerWave * 0.32;
          }
        }

        v.mat.opacity = u.state === "retreat" ? 0.72 : 1.0;
        if (u.hitFlash > 0) {
          v.mat.color.setHex(0xffffff);
          v.sprite.scale.multiplyScalar(1.08);
        } else if (u.slowTimer > 0) {
          v.mat.color.setHex(0x9ceeff);
        } else if (u.inspiredTimer > 0) {
          v.mat.color.setHex(0xfff0aa);
        } else if (u.isRaider) {
          v.mat.color.setHex(0xffd6d6);
        } else {
          v.mat.color.setHex(0xffffff);
        }

        if (u.boss || u.elite || u.isRaider || (u.stars && u.stars > 0)) {
          v.aura.visible = true;
          v.aura.scale.setScalar(u.boss ? 0.92 : (u.isRaider ? 0.46 : (u.elite ? 0.56 : 0.42 + (u.stars || 0) * 0.07)));
          v.aura.material.color.setHex(u.boss ? 0xff3b54 : (u.isRaider ? 0xff2644 : (u.elite ? 0xc24bff : 0xffd754)));
        } else {
          v.aura.visible = false;
        }

        if (u.side === "enemy" && u.element && ELEMENT_DEFS[u.element]) {
          if (v.lastElem !== u.element) {
            v.lastElem = u.element;
            const ed = ELEMENT_DEFS[u.element];
            v.elemMesh.material.map = this.atlas.getCellTexture("elements", 2, 3, ed.row, ed.col, ed.color, ed.name);
            v.elemMesh.material.needsUpdate = true;
          }
          v.elemMesh.visible = true;
          v.elemMesh.position.y = sc + 0.24 + Math.sin(time * 5 + u.id) * 0.04;
        } else {
          v.elemMesh.visible = false;
        }
      }
      for (const [id, v] of this.unitMeshes.entries()) {
        if (!alive.has(id)) {
          this.scene.remove(v.group);
          this.unitMeshes.delete(id);
        }
      }
    }

    syncCarts(carts) {
      const alive = new Set();
      const cartTex = this.atlas.getCellTexture("logistics", 1, 3, 0, 0, "#a86b32", "车");
      for (const c of carts) {
        alive.add(c.id);
        let v = this.cartMeshes.get(c.id);
        if (!v) {
          const g = new THREE.Group();
          const sh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
          sh.rotation.x = -Math.PI / 2;
          sh.scale.set(2.1, 1.5, 1);
          sh.position.y = 0.035;
          const sprite = new THREE.Mesh(
            this.planeGeo,
            new THREE.MeshBasicMaterial({ map: cartTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
          );
          sprite.rotation.x = -0.28;
          g.add(sh, sprite);
          this.scene.add(g);
          v = { group: g, sprite };
          this.cartMeshes.set(c.id, v);
        }
        const bob = c.state === "idle" ? 0 : Math.abs(Math.sin(c.bobPhase)) * 0.14;
        const flip = c.state === "out" ? -1 : 1;
        v.group.position.set(c.x, 0, c.z);
        v.sprite.scale.set(2.15 * flip, 2.15, 1);
        v.sprite.position.y = 1.0 + bob;
      }
      for (const [id, v] of this.cartMeshes.entries()) {
        if (!alive.has(id)) {
          this.scene.remove(v.group);
          this.cartMeshes.delete(id);
        }
      }
    }

    syncDrops(drops, time) {
      const alive = new Set();
      for (const d of drops) {
        if (d.collected) continue;
        alive.add(d.id);
        let v = this.dropMeshes.get(d.id);
        if (!v) {
          const g = new THREE.Group();
          const col = d.type === "gold" ? 0 : (d.type === "ruby" ? 1 : 2);
          const tex = this.atlas.getCellTexture("icons", 3, 3, 0, col, "#ffd54f", "$");
          const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.12, side: THREE.DoubleSide });
          const sprite = new THREE.Mesh(this.planeGeo, mat);
          sprite.rotation.x = -0.32;

          const glow = new THREE.Mesh(
            this.ringGeo,
            new THREE.MeshBasicMaterial({
              color: d.type === "gold" ? 0xffdf55 : (d.type === "ruby" ? 0xff4b72 : 0x55d0ff),
              transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false
            })
          );
          glow.rotation.x = -Math.PI / 2;
          glow.position.y = 0.04;
          glow.scale.setScalar(0.56);

          g.add(glow, sprite);
          this.scene.add(g);
          v = { group: g, sprite, glow };
          this.dropMeshes.set(d.id, v);
        }
        const bob = d.y <= 0.05 ? Math.abs(Math.sin(time * 4.5 + d.id)) * 0.14 : 0;
        const spin = Math.cos(time * 5.2 + d.id * 0.7);
        const tier = d.tier || (d.big ? 2 : 1);
        const baseScale = tier >= 3 ? 1.22 : (tier === 2 ? 0.88 : 0.56);
        const hoverBoost = d.hoverHighlight ? 1.28 : 1.0;
        v.group.position.set(d.x, 0, d.z);
        v.sprite.position.y = Math.max(0.28, d.y + baseScale * 0.45) + bob;
        v.sprite.scale.set(baseScale * hoverBoost * (0.70 + 0.30 * Math.abs(spin)), baseScale * hoverBoost, 1);
        v.glow.scale.setScalar((baseScale * 0.52 + 0.08 * Math.sin(time * 6 + d.id)) * hoverBoost);
        v.glow.material.opacity = tier >= 3 ? 0.85 : (tier === 2 ? 0.68 : 0.42);
      }
      for (const [id, v] of this.dropMeshes.entries()) {
        if (!alive.has(id)) {
          this.scene.remove(v.group);
          this.dropMeshes.delete(id);
        }
      }
    }

    syncProjectilesAndVfx(projectiles, effects, particles) {
      const pAlive = new Set();
      for (const p of projectiles) {
        pAlive.add(p.id);
        let m = this.projMeshes.get(p.id);
        if (!m) {
          const geo = p.kind === "boulder"
            ? new THREE.DodecahedronGeometry(0.42, 0)
            : (p.kind === "arrow" ? new THREE.BoxGeometry(0.52, 0.08, 0.08) : new THREE.OctahedronGeometry(0.18, 0));
          const mat = p.kind === "boulder"
            ? new THREE.MeshLambertMaterial({ color: p.colorHex || 0x8f877d })
            : new THREE.MeshBasicMaterial({ color: p.colorHex || 0xffe699 });
          m = new THREE.Mesh(geo, mat);
          this.scene.add(m);
          this.projMeshes.set(p.id, m);
        }
        m.position.set(p.x, p.y, p.z);
        if (p.kind === "magic" || p.kind === "boulder") {
          m.rotation.x += 0.18;
          m.rotation.y += 0.22;
        }
      }
      for (const [id, m] of this.projMeshes.entries()) {
        if (!pAlive.has(id)) {
          this.scene.remove(m);
          this.projMeshes.delete(id);
        }
      }

      const eAlive = new Set();
      for (const ef of effects) {
        eAlive.add(ef.id);
        let m = this.effectMeshes.get(ef.id);
        if (!m) {
          m = new THREE.Mesh(
            this.ringGeo,
            new THREE.MeshBasicMaterial({ color: ef.colorHex, transparent: true, opacity: 0.85, side: THREE.DoubleSide, depthWrite: false })
          );
          m.rotation.x = -Math.PI / 2;
          m.position.set(ef.x, 0.12, ef.z);
          this.scene.add(m);
          this.effectMeshes.set(ef.id, m);
        }
        const prog = 1 - ef.life / ef.maxLife;
        m.scale.setScalar(0.5 + ef.maxRadius * prog);
        m.material.opacity = Math.max(0, (ef.life / ef.maxLife) * 0.85);
      }
      for (const [id, m] of this.effectMeshes.entries()) {
        if (!eAlive.has(id)) {
          this.scene.remove(m);
          this.effectMeshes.delete(id);
        }
      }

      const ptAlive = new Set();
      for (const pt of particles) {
        ptAlive.add(pt.id);
        let m = this.particleMeshes.get(pt.id);
        if (!m) {
          m = new THREE.Mesh(this.boxGeo, new THREE.MeshBasicMaterial({ color: pt.colorHex, transparent: true }));
          m.scale.setScalar(pt.size || 0.2);
          this.scene.add(m);
          this.particleMeshes.set(pt.id, m);
        }
        m.position.set(pt.x, Math.max(0.08, pt.y), pt.z);
        m.material.opacity = Math.max(0, pt.life / pt.maxLife);
      }
      for (const [id, m] of this.particleMeshes.entries()) {
        if (!ptAlive.has(id)) {
          this.scene.remove(m);
          this.particleMeshes.delete(id);
        }
      }
    }

    projectToScreen(x, y, z) {
      const v = new THREE.Vector3(x, y, z);
      v.project(this.camera);
      return {
        x: (v.x * 0.5 + 0.5) * this.width,
        y: (-v.y * 0.5 + 0.5) * this.height,
        visible: v.z < 1
      };
    }

    screenToGround(clientX, clientY) {
      const rect = this.canvas3d.getBoundingClientRect();
      this.pointerNdc.x = ((clientX - rect.left) / rect.width) * 2 - 1;
      this.pointerNdc.y = -((clientY - rect.top) / rect.height) * 2 + 1;
      this.raycaster.setFromCamera(this.pointerNdc, this.camera);
      const hit = this.raycaster.ray.intersectPlane(this.groundPlane, this.cursorWorld);
      this.cursorOnGround = !!hit;
      return hit ? this.cursorWorld.clone() : null;
    }

    pickBuildingAt(clientX, clientY) {
      const rect = this.canvas3d.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const visibleHits = this.buildingHitMeshes.filter((m) => m.parent && m.parent.visible);
      const hits = this.raycaster.intersectObjects(visibleHits, false);
      if (hits.length > 0) return hits[0].object.userData.buildingId || null;
      return null;
    }

    pickWallAt(clientX, clientY) {
      if (!this.wallObj || !this.wallObj.group.visible) return false;
      const rect = this.canvas3d.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      return this.raycaster.intersectObject(this.wallObj.hitBox, false).length > 0;
    }

    setHoveredWall(hovered) {
      this.wallHovered = !!hovered;
    }

    setHoveredBuilding(buildingId) {
      for (const [id, obj] of this.buildingObjs.entries()) {
        obj.ringMat.opacity = id === buildingId ? 0.85 : 0.0;
      }
    }

    pickTrainTargetAt(clientX, clientY) {
      const rect = this.canvas3d.getBoundingClientRect();
      const ndc = new THREE.Vector2(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1
      );
      this.raycaster.setFromCamera(ndc, this.camera);
      const targets = this.castleHitMesh ? [this.castleHitMesh, ...this.dummyHitMeshes] : this.dummyHitMeshes;
      const hits = this.raycaster.intersectObjects(targets, false);
      if (hits.length > 0) {
        const ud = hits[0].object.userData || {};
        if (ud.interactType === "dummy") return { type: "dummy", dummyId: ud.dummyId };
        if (ud.interactType === "castle") return { type: "castle" };
      }
      return null;
    }

    setHoveredTrainTarget(hit) {
      this.hoveredTrainKey = hit ? (hit.type === "dummy" ? hit.dummyId : "castle") : null;
      if (this.castleRingMat) {
        this.castleRingMat.opacity = this.hoveredTrainKey === "castle" ? 0.78 : 0.0;
      }
    }

    renderFrame(worldState, dt) {
      const time = worldState.time;

      this.camTargetX = Math.max(-8, Math.min(115, this.camTargetX));
      this.camCurrentX += (this.camTargetX - this.camCurrentX) * Math.min(1, dt * 8.5);
      this.camZoom += (this.camTargetZoom - this.camZoom) * Math.min(1, dt * 10);

      let shakeX = 0, shakeY = 0;
      if (this.screenShake > 0) {
        this.screenShake = Math.max(0, this.screenShake - dt);
        shakeX = (Math.random() - 0.5) * this.screenShake * 0.9;
        shakeY = (Math.random() - 0.5) * this.screenShake * 0.9;
      }

      const distY = 15.2 / this.camZoom;
      const distZ = 18.6 / this.camZoom;
      this.camera.position.set(this.camCurrentX + shakeX, distY + shakeY, distZ);
      this.camera.lookAt(this.camCurrentX, 0.7, 0.1);

      for (const t of this.swayTrees) {
        t.mesh.rotation.z = Math.sin(time * 1.8 + t.phase) * 0.032;
      }
      for (const f of this.fireFlames) {
        f.mesh.scale.setScalar(0.86 + Math.sin(time * 11 + f.phase) * 0.18);
        f.mesh.rotation.y += dt * 3.8;
      }
      for (const cl of this.driftClouds) {
        cl.mesh.position.x = cl.baseX + Math.sin(time * 0.12 * cl.speed + cl.baseX) * 2.6;
      }
      if (this.seaMesh) {
        this.seaMesh.material.map.offset.x = (time * 0.04) % 1;
      }
      if (this.pirateShip) {
        this.pirateShip.rotation.z = Math.sin(time * 1.7) * 0.055;
        this.pirateShip.position.y = 0.05 + Math.sin(time * 2.2) * 0.08;
      }
      for (const obj of this.buildingObjs.values()) {
        if (obj.popAnim > 0) {
          obj.popAnim = Math.max(0, obj.popAnim - dt);
          const s = 1 + Math.sin((obj.popAnim / 0.4) * Math.PI) * 0.28;
          obj.builtGroup.scale.x = s;
          obj.builtGroup.scale.z = s;
        } else {
          obj.builtGroup.scale.x = 1;
          obj.builtGroup.scale.z = 1;
        }
      }

      if (this.cursorOnGround && worldState.magnetRadius > 0) {
        this.magnetRing.visible = true;
        this.magnetRing.position.set(this.cursorWorld.x, 0.08, this.cursorWorld.z);
        this.magnetRing.scale.setScalar(worldState.magnetRadius);
        this.magnetRing.material.opacity = worldState.cursorNearDrop ? 0.85 : 0.24;
      } else {
        this.magnetRing.visible = false;
      }

      this.syncBuildingLevels(worldState.buildings, worldState.frontierUnlocked, worldState.catapultAnims, time);
      this.syncBorderWall(worldState);
      this.syncDummies(worldState.dummies);
      this.syncCamps(worldState.capturedCamps, time);
      this.syncUnits(worldState.allies, worldState.enemies, time);
      this.syncCarts(worldState.carts);
      this.syncDrops(worldState.drops, time);
      this.syncProjectilesAndVfx(worldState.projectiles, worldState.effects, worldState.particles);

      this.renderer.render(this.scene, this.camera);
      this.renderOverlay2D(worldState);
    }

    renderOverlay2D(ws) {
      const ctx = this.octx;
      ctx.clearRect(0, 0, this.width, this.height);

      // 1. 建筑浮标
      for (const slot of BUILDING_SLOTS) {
        if (slot.requiresRegion1 && !ws.frontierUnlocked) continue;
        const lv = ws.buildings[slot.id] || 0;
        const p = this.projectToScreen(slot.x, lv > 0 ? (slot.style === "farm" ? 2.5 : 3.4) : 1.4, slot.z);
        if (!p.visible || p.x < -90 || p.x > this.width + 90) continue;
        const label = lv > 0 ? `${slot.name} Lv.${lv}` : `+ 建造 ${slot.name}`;
        ctx.font = "700 11px 'Microsoft YaHei', sans-serif";
        const tw = ctx.measureText(label).width + 12;
        ctx.fillStyle = lv > 0 ? "rgba(28, 18, 12, 0.82)" : "rgba(42, 26, 12, 0.78)";
        ctx.fillRect(p.x - tw / 2, p.y - 10, tw, 18);
        ctx.strokeStyle = lv > 0 ? "#c8973f" : "#ffe066";
        ctx.lineWidth = 1.2;
        ctx.strokeRect(p.x - tw / 2, p.y - 10, tw, 18);
        ctx.fillStyle = lv > 0 ? "#ffe8ae" : "#fff199";
        ctx.textAlign = "center";
        ctx.fillText(label, p.x, p.y + 3);
      }

      // 1.2 边界主城墙浮标与血条
      if (ws.frontierUnlocked && ws.wallLevel > 0) {
        const wp = this.projectToScreen(WORLD.WALL_X, 5.7, -5.8);
        if (wp.visible && wp.x > -140 && wp.x < this.width + 140) {
          const broken = ws.wallHp <= 0;
          const wTxt = broken
            ? `💥 主城墙已攻破! 点击修复`
            : `🏰 边界主城墙 Lv.${ws.wallLevel} · 守军 ${(ws.wallGarrison || []).length}/3`;
          ctx.font = "800 12px 'Microsoft YaHei', sans-serif";
          const tw = ctx.measureText(wTxt).width + 16;
          ctx.fillStyle = broken ? "rgba(110, 18, 22, 0.94)" : "rgba(22, 38, 62, 0.90)";
          ctx.fillRect(wp.x - tw / 2, wp.y - 12, tw, 20);
          ctx.strokeStyle = broken ? "#ff5c6c" : "#76d6ff";
          ctx.lineWidth = 1.6;
          ctx.strokeRect(wp.x - tw / 2, wp.y - 12, tw, 20);
          ctx.fillStyle = broken ? "#ffd2d2" : "#e2f5ff";
          ctx.textAlign = "center";
          ctx.fillText(wTxt, wp.x, wp.y + 2);

          const bw = 96;
          const ratio = ws.wallMaxHp > 0 ? Math.max(0, ws.wallHp / ws.wallMaxHp) : 0;
          ctx.fillStyle = "rgba(12, 10, 12, 0.88)";
          ctx.fillRect(wp.x - bw / 2 - 1, wp.y + 11, bw + 2, 7);
          ctx.fillStyle = ratio > 0.4 ? "#4ec8ff" : "#ff5252";
          ctx.fillRect(wp.x - bw / 2, wp.y + 12, Math.round(bw * ratio), 5);
        }
      }

      // 1.3 蓝城堡血条
      if (ws.raidActive || ws.castleHp < ws.castleMaxHp) {
        const chp = this.projectToScreen(WORLD.CASTLE_X - 0.5, 6.2, 0);
        if (chp.visible && chp.x > -120 && chp.x < this.width + 120) {
          const bw = 110;
          const ratio = ws.castleMaxHp > 0 ? Math.max(0, ws.castleHp / ws.castleMaxHp) : 1;
          ctx.fillStyle = "rgba(18, 8, 8, 0.9)";
          ctx.fillRect(chp.x - bw / 2 - 1, chp.y - 4, bw + 2, 9);
          ctx.fillStyle = ratio > 0.35 ? "#52d480" : "#ff3d52";
          ctx.fillRect(chp.x - bw / 2, chp.y - 3, Math.round(bw * ratio), 7);
          ctx.font = "800 11px 'Microsoft YaHei', sans-serif";
          ctx.textAlign = "center";
          ctx.fillStyle = "#fff1c7";
          ctx.fillText(`🏰 主城堡 ${ws.castleHp}/${ws.castleMaxHp}`, chp.x, chp.y - 8);
        }
      }

      // 1.5 蓝城堡训兵与战后补兵状态标牌
      const castlePos = this.projectToScreen(WORLD.CASTLE_X - 0.5, 7.6, 0);
      if (castlePos.visible && castlePos.x > -140 && castlePos.x < this.width + 140) {
        const totalArmy = ws.totalArmyCount ?? ws.preparingCount;
        const pulse = Math.sin(ws.time * 5.2) * 3;
        const cTxt = ws.expeditionActive
          ? `⏳ 骑士团出征中 (${ws.activeBattleCount}/${ws.batchTarget}) · 战后按缺额补兵`
          : (ws.autoTrainUnlocked
            ? `⚙️ 自动补兵 (${totalArmy}/${ws.batchTarget})`
            : (totalArmy < ws.batchTarget
              ? `👆 点此城堡或木桩补兵 (${totalArmy}/${ws.batchTarget})`
              : `✅ 队列整备中 (${ws.ralliedCount}/${ws.batchTarget} 已就绪)`));
        ctx.font = "800 12px 'Microsoft YaHei', sans-serif";
        const tw = ctx.measureText(cTxt).width + 16;
        const cy = castlePos.y + (!ws.expeditionActive && !ws.autoTrainUnlocked && totalArmy < ws.batchTarget ? pulse : 0);
        ctx.fillStyle = ws.expeditionActive ? "rgba(56, 32, 14, 0.90)" : (ws.autoTrainUnlocked ? "rgba(18, 46, 36, 0.88)" : "rgba(22, 42, 74, 0.92)");
        ctx.fillRect(castlePos.x - tw / 2, cy - 12, tw, 22);
        ctx.strokeStyle = ws.expeditionActive ? "#ffb963" : (ws.autoTrainUnlocked ? "#6ef2a8" : "#7ed8ff");
        ctx.lineWidth = 1.6;
        ctx.strokeRect(castlePos.x - tw / 2, cy - 12, tw, 22);
        ctx.fillStyle = ws.expeditionActive ? "#ffe3b3" : (ws.autoTrainUnlocked ? "#b8ffd4" : "#fff1a8");
        ctx.textAlign = "center";
        ctx.fillText(cTxt, castlePos.x, cy + 3);
      }

      // 2. 满编集结进度浮标
      const rallyPos = this.projectToScreen(WORLD.RALLY_X, 0.85, -5.35);
      if (rallyPos.visible && rallyPos.x > -140 && rallyPos.x < this.width + 140) {
        const txt = ws.expeditionActive
          ? `⚔️ 前线出征作战中 (${ws.activeBattleCount}/${ws.batchTarget}) · 结束后补兵`
          : (ws.ralliedCount > 0
            ? `🎺 已集结 ${ws.ralliedCount}/${ws.batchTarget} · 点「立即发兵」冲锋!`
            : `🎺 集结待命 ${ws.ralliedCount}/${ws.batchTarget}`);
        ctx.font = "800 12px 'Microsoft YaHei', sans-serif";
        const tw = ctx.measureText(txt).width + 16;
        ctx.fillStyle = ws.ralliedCount > 0 && !ws.expeditionActive ? "rgba(20, 62, 34, 0.92)" : "rgba(38, 22, 10, 0.88)";
        ctx.fillRect(rallyPos.x - tw / 2, rallyPos.y - 12, tw, 22);
        ctx.strokeStyle = ws.ralliedCount > 0 && !ws.expeditionActive ? "#7ff2a6" : "#ffd659";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(rallyPos.x - tw / 2, rallyPos.y - 12, tw, 22);
        ctx.fillStyle = ws.ralliedCount > 0 && !ws.expeditionActive ? "#d2ffe0" : "#ffe587";
        ctx.textAlign = "center";
        ctx.fillText(txt, rallyPos.x, rallyPos.y + 3);
      }

      // 3. 野战医院当前病床状态
      const hospPos = this.projectToScreen(1.2, 4.4, WORLD.SOUTH_BUILD_Z);
      if (hospPos.visible && ws.healingCount > 0) {
        const txt = `✚ 疗伤中 ${ws.healingCount}/${ws.hospitalCap}`;
        ctx.font = "700 11px 'Microsoft YaHei', sans-serif";
        const tw = ctx.measureText(txt).width + 12;
        ctx.fillStyle = "rgba(18, 52, 28, 0.9)";
        ctx.fillRect(hospPos.x - tw / 2, hospPos.y - 10, tw, 18);
        ctx.strokeStyle = "#6fff9f";
        ctx.strokeRect(hospPos.x - tw / 2, hospPos.y - 10, tw, 18);
        ctx.fillStyle = "#8dffb0";
        ctx.textAlign = "center";
        ctx.fillText(txt, hospPos.x, hospPos.y + 3);
      }

      // 4. 训练木桩进度条 & 微缩单位血条/晋升星标
      for (const a of ws.allies) {
        if (a._retired || a.state === "healing") continue;
        const headY = a.def.scale * 0.47 * (1 + (a.stars || 0) * 0.12) + 0.24;
        const p = this.projectToScreen(a.x, headY, a.z);
        if (!p.visible || p.x < -40 || p.x > this.width + 40) continue;
        if (a.state === "train") {
          const w = 20;
          ctx.fillStyle = "rgba(18, 12, 8, 0.86)";
          ctx.fillRect(p.x - w / 2 - 1, p.y - 2, w + 2, 4);
          ctx.fillStyle = "#52c0ff";
          ctx.fillRect(p.x - w / 2, p.y - 1, Math.round(w * Math.min(1, a.trainProgress)), 2);
        } else if (a.state === "retreat") {
          ctx.font = "bold 11px sans-serif";
          ctx.textAlign = "center";
          ctx.fillText("💫", p.x, p.y);
        } else {
          if (a.hp < a.maxHp) {
            const w = 16;
            ctx.fillStyle = "rgba(18, 12, 8, 0.85)";
            ctx.fillRect(p.x - w / 2 - 1, p.y - 2, w + 2, 4);
            ctx.fillStyle = "#4be37d";
            ctx.fillRect(p.x - w / 2, p.y - 1, Math.round(w * Math.max(0, a.hp / a.maxHp)), 2);
          }
          if (a.stars > 0) {
            ctx.font = "900 9px sans-serif";
            ctx.textAlign = "center";
            ctx.fillStyle = "#ffe054";
            ctx.fillText("★".repeat(a.stars), p.x, p.y - 4);
          }
        }
      }

      for (const e of ws.enemies) {
        if (Math.abs(e.x - this.camCurrentX) > 36) continue;
        const headY = e.def.scale * (e.boss ? 0.58 : 0.47) + 0.24;
        const p = this.projectToScreen(e.x, headY, e.z);
        if (!p.visible || p.x < -60 || p.x > this.width + 60) continue;
        if (!e.boss && !e.isRaider && e.hp >= e.maxHp && !(e.provokedTimer > 0)) continue;
        const w = e.boss ? 48 : 16;
        ctx.fillStyle = "rgba(18, 8, 8, 0.88)";
        ctx.fillRect(p.x - w / 2 - 1, p.y - 2, w + 2, e.boss ? 6 : 4);
        ctx.fillStyle = e.boss ? "#ff2f55" : (e.isRaider ? "#ff6842" : "#ef5746");
        ctx.fillRect(p.x - w / 2, p.y - 1, Math.round(w * Math.max(0, e.hp / e.maxHp)), e.boss ? 4 : 2);
        if (e.boss) {
          ctx.font = "800 11px 'Microsoft YaHei', sans-serif";
          ctx.textAlign = "center";
          ctx.lineWidth = 3;
          ctx.strokeStyle = "rgba(18, 6, 8, 0.9)";
          ctx.strokeText(`💀 ${e.def.name}`, p.x, p.y - 6);
          ctx.fillStyle = e.isRaider ? "#ffb8a6" : "#ffd6c9";
          ctx.fillText(`💀 ${e.def.name}`, p.x, p.y - 6);
        }
      }

      // 4.5 合并后的大金币 / 巨型金堆面额小标签
      for (const d of ws.drops) {
        if (d.collected || (d.tier || 1) < 2) continue;
        if (Math.abs(d.x - this.camCurrentX) > 32) continue;
        const dp = this.projectToScreen(d.x, (d.tier >= 3 ? 1.35 : 0.98) + d.y, d.z);
        if (!dp.visible) continue;
        ctx.font = d.tier >= 3 ? "900 11px 'Microsoft YaHei', sans-serif" : "800 10px 'Microsoft YaHei', sans-serif";
        ctx.textAlign = "center";
        ctx.lineWidth = 3;
        ctx.strokeStyle = "rgba(24, 12, 4, 0.92)";
        const tag = d.type === "gold"
          ? (d.tier >= 3 ? `👑+${d.amount}` : `🪙+${d.amount}`)
          : (d.type === "ruby" ? `💎+${d.amount}` : `🔷+${d.amount}`);
        ctx.strokeText(tag, dp.x, dp.y);
        ctx.fillStyle = d.tier >= 3 ? "#fff27a" : "#ffe170";
        ctx.fillText(tag, dp.x, dp.y);
      }

      // 5. 全图未占领据点旗牌与剩余怪数
      const campRem = ws.campRemaining || [];
      for (let i = ws.capturedCamps; i < CAMPS.length; i++) {
        const camp = CAMPS[i];
        const rem = campRem[i] || 0;
        if (rem <= 0) continue;
        const cp = this.projectToScreen(camp.x, camp.isBoss ? 5.2 : 4.1, -6.15);
        if (!cp.visible || cp.x < -120 || cp.x > this.width + 120) continue;
        const isFront = i === ws.capturedCamps;
        const txt = `${camp.isBoss ? "💀 BOSS" : `🚩 第${i + 1}关`} · ${camp.name} (余${rem}只)`;
        ctx.font = isFront ? "800 12px 'Microsoft YaHei', sans-serif" : "700 11px 'Microsoft YaHei', sans-serif";
        const tw = ctx.measureText(txt).width + 14;
        ctx.fillStyle = isFront ? "rgba(88, 16, 22, 0.92)" : "rgba(42, 16, 20, 0.78)";
        ctx.fillRect(cp.x - tw / 2, cp.y - 11, tw, 20);
        ctx.strokeStyle = isFront ? "#ff9176" : "#a85454";
        ctx.lineWidth = isFront ? 1.6 : 1.0;
        ctx.strokeRect(cp.x - tw / 2, cp.y - 11, tw, 20);
        ctx.fillStyle = isFront ? "#ffe8d6" : "#dfc2ba";
        ctx.textAlign = "center";
        ctx.fillText(txt, cp.x, cp.y + 3);
      }

      // 6. 飞往左上角资源栏的金币/宝石光轨
      for (const fc of ws.flyingCoins) {
        const t = fc.t;
        const inv = 1 - t;
        const x = inv * inv * fc.sx + 2 * inv * t * fc.cx + t * t * fc.ex;
        const y = inv * inv * fc.sy + 2 * inv * t * fc.cy + t * t * fc.ey;
        ctx.save();
        ctx.fillStyle = fc.color;
        ctx.shadowColor = fc.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(x, y, fc.crit ? 8.5 : 6.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(x - 2, y - 2, 2.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      // 7. 飘浮伤害数字与反应特效字
      for (const f of ws.floats) {
        const p = this.projectToScreen(f.x, f.y, f.z);
        if (!p.visible) continue;
        ctx.save();
        ctx.globalAlpha = Math.min(1, (f.life / f.maxLife) * 1.4);
        ctx.font = `900 ${f.size || 13}px 'Microsoft YaHei', sans-serif`;
        ctx.textAlign = "center";
        ctx.lineWidth = 3.5;
        ctx.strokeStyle = "rgba(16, 10, 6, 0.92)";
        ctx.strokeText(f.text, p.x, p.y);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, p.x, p.y);
        ctx.restore();
      }
    }
  }

  window.SquireScene3D = Scene3D;
})();
