// 《碧海淘金客》45° 俯视纯像素画风主渲染器 + 航海海图小地图
window.SailGame = window.SailGame || {};

(function (G) {
  class WorldRenderer {
    constructor(canvas, miniCanvas, world) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.miniCanvas = miniCanvas;
      this.mctx = miniCanvas ? miniCanvas.getContext('2d') : null;
      this.world = world;
      this.assets = world.assets;
      this.minimapMode = 'radar'; // 'radar' (近海高清晰雷达) | 'world' (八海全局缩略图)
      this.waterTile = this._buildOceanWavePattern();
      this.rainSeeds = Array.from({ length: 65 }, (_, i) => ({
        x: (i * 97) % 1000, y: (i * 193) % 1000, spd: 520 + (i % 4) * 90,
      }));
    }

    // 预生成复古像素水波纹离屏图案（零开销 60FPS 丝滑滚动！）
    _buildOceanWavePattern() {
      const c = document.createElement('canvas');
      c.width = 256; c.height = 256;
      const g = c.getContext('2d');
      g.clearRect(0, 0, 256, 256);
      const pts = [
        [24, 28], [136, 42], [72, 92], [198, 108], [32, 168],
        [148, 186], [216, 224], [96, 236], [176, 20], [16, 120]
      ];
      for (const [x, y] of pts) {
        g.fillStyle = 'rgba(125, 224, 220, 0.24)';
        g.fillRect(x, y, 22, 3);
        g.fillStyle = 'rgba(223, 252, 248, 0.26)';
        g.fillRect(x + 5, y - 3, 11, 3);
      }
      return c;
    }

    resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = window.innerWidth;
      const h = window.innerHeight;
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
      this.canvas.style.width = w + 'px';
      this.canvas.style.height = h + 'px';
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this.world.cam.halfW = w / 2;
      this.world.cam.halfH = h / 2;
    }

    render() {
      const ctx = this.ctx;
      const W = this.world.cam.halfW * 2;
      const H = this.world.cam.halfH * 2;
      const cam = this.world.cam;
      const world = this.world;

      ctx.imageSmoothingEnabled = false;

      // 专属母港实景大厅模式：呈现 45° 像素港湾停泊实景（随当前战船、火药箱与背包实时变化！）
      if (world.mode === 'harbor') {
        this._renderHarborScene(ctx, W, H);
        return;
      }

      // 相机震动偏移 + 广角视野缩放支持（[C] 1.0x ↔ 0.80x 司令官海战全景！）
      const zoom = cam.zoom || 1.0;
      const sx = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 2 : 0;
      const sy = cam.shake > 0 ? (Math.random() - 0.5) * cam.shake * 2 : 0;
      const ox = Math.round(cam.halfW - cam.x + sx);
      const oy = Math.round(cam.halfH - cam.y + sy);
      const viewCam = { x: cam.x, y: cam.y, halfW: cam.halfW / zoom, halfH: cam.halfH / zoom };

      // ==================== 1. 4 大海域柔和平滑像素海洋背景 ====================
      this._drawOceanBiomes(ctx, W, H, cam, ox, oy, zoom);

      ctx.save();
      ctx.translate(Math.round(cam.halfW + sx), Math.round(cam.halfH + sy));
      if (zoom !== 1.0) ctx.scale(zoom, zoom);
      ctx.translate(Math.round(-cam.x), Math.round(-cam.y));

      // ==================== 2. 港口浅滩碧水光环 & 旋转大漩涡 & 浅海鱼群 ====================
      this._drawWaterFeatures(ctx, viewCam);

      // ==================== 3. 飘动柔和云影 ====================
      for (const a of world.ambients) {
        if (a.type !== 'cloud') continue;
        if (Math.abs(a.x - viewCam.x) > viewCam.halfW + 300 || Math.abs(a.y - viewCam.y) > viewCam.halfH + 220) continue;
        ctx.fillStyle = 'rgba(12, 26, 46, 0.16)';
        ctx.beginPath();
        ctx.ellipse(a.x, a.y, a.rx, a.ry, 0, 0, Math.PI * 2);
        ctx.fill();
      }

      // 底层水花 VFX（尾浪、浪花、水柱）与像素扩散涟漪环
      for (const rp of (world.ripples || [])) {
        const a = Math.max(0, 1 - rp.age / rp.life) * 0.65;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.strokeStyle = rp.color;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(rp.x, rp.y, rp.r, rp.r * 0.56, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      world.vfx.drawLayer(ctx, 'water', viewCam);

      // ==================== 4. 漂浮火药水雷 & 撤离光圈 & 玩家瞄准辅助线 ====================
      this._drawTacticalOverlays(ctx);

      // ==================== 5. 按 Y 轴深度排序绘制所有 45° 立体实体（岛屿/礁石/浮标/浮货/船只/海怪） ====================
      const drawables = [];

      for (const isl of world.islands) {
        if (Math.abs(isl.x - viewCam.x) > viewCam.halfW + 260 || Math.abs(isl.y - viewCam.y) > viewCam.halfH + 260) continue;
        drawables.push({ y: isl.y + 32, fn: () => this._drawIsland(ctx, isl) });
      }
      for (const r of world.reefs) {
        if (Math.abs(r.x - viewCam.x) > viewCam.halfW + 140 || Math.abs(r.y - viewCam.y) > viewCam.halfH + 140) continue;
        drawables.push({ y: r.y + 12, fn: () => this._drawReef(ctx, r) });
      }
      for (const b of world.buoys) {
        if (Math.abs(b.x - viewCam.x) > viewCam.halfW + 180 || Math.abs(b.y - viewCam.y) > viewCam.halfH + 180) continue;
        drawables.push({ y: b.y + 16, fn: () => this._drawBuoy(ctx, b) });
      }
      for (const rf of (world.supplyRafts || (world.supplyRaft ? [world.supplyRaft] : []))) {
        if (Math.abs(rf.x - viewCam.x) > viewCam.halfW + 200 || Math.abs(rf.y - viewCam.y) > viewCam.halfH + 200) continue;
        drawables.push({ y: rf.y + 18, fn: () => this._drawSupplyRaft(ctx, rf) });
      }
      for (const dc of (world.discoveries || [])) {
        if (Math.abs(dc.x - viewCam.x) > viewCam.halfW + 200 || Math.abs(dc.y - viewCam.y) > viewCam.halfH + 200) continue;
        drawables.push({ y: dc.y + 20, fn: () => this._drawDiscovery(ctx, dc) });
      }
      if (world.gauntletBell && Math.abs(world.gauntletBell.x - viewCam.x) < viewCam.halfW + 220 && Math.abs(world.gauntletBell.y - viewCam.y) < viewCam.halfH + 220) {
        drawables.push({ y: world.gauntletBell.y + 18, fn: () => this._drawGauntletBell(ctx, world.gauntletBell) });
      }
      if (world.bazaarShip && Math.abs(world.bazaarShip.x - viewCam.x) < viewCam.halfW + 240 && Math.abs(world.bazaarShip.y - viewCam.y) < viewCam.halfH + 240) {
        drawables.push({ y: world.bazaarShip.y + 20, fn: () => this._drawBazaarShip(ctx, world.bazaarShip) });
      }
      if (world.treasureSpot && Math.abs(world.treasureSpot.x - viewCam.x) < viewCam.halfW + 220 && Math.abs(world.treasureSpot.y - viewCam.y) < viewCam.halfH + 220) {
        drawables.push({ y: world.treasureSpot.y + 12, fn: () => this._drawTreasureSpot(ctx, world.treasureSpot) });
      }
      for (const wm of (world.waymarkers || [])) {
        if (Math.abs(wm.x - viewCam.x) > viewCam.halfW + 160 || Math.abs(wm.y - viewCam.y) > viewCam.halfH + 160) continue;
        drawables.push({ y: wm.y + 14, fn: () => this._drawWaymarker(ctx, wm) });
      }
      for (const wd of (world.wonders || [])) {
        if (Math.abs(wd.x - viewCam.x) > viewCam.halfW + 200 || Math.abs(wd.y - viewCam.y) > viewCam.halfH + 200) continue;
        drawables.push({ y: wd.y + 20, fn: () => this._drawWonder(ctx, wd) });
      }
      for (const ft of (world.forts || [])) {
        if (Math.abs(ft.x - viewCam.x) > viewCam.halfW + 220 || Math.abs(ft.y - viewCam.y) > viewCam.halfH + 220) continue;
        drawables.push({ y: ft.y + 24, fn: () => this._drawFort(ctx, ft) });
      }
      for (const lt of (world.lanterns || [])) {
        if (Math.abs(lt.x - viewCam.x) > viewCam.halfW + 120 || Math.abs(lt.y - viewCam.y) > viewCam.halfH + 120) continue;
        drawables.push({ y: lt.y + 6, fn: () => this._drawLanterns(ctx, lt) });
      }
      for (const tg of (world.tugs || [])) {
        if (Math.abs(tg.x - viewCam.x) > viewCam.halfW + 140 || Math.abs(tg.y - viewCam.y) > viewCam.halfH + 140) continue;
        drawables.push({ y: tg.y + 10, fn: () => this._drawTug(ctx, tg) });
      }
      for (const rg of (world.regattas || [])) {
        if (Math.abs(rg.x - viewCam.x) > viewCam.halfW + 140 || Math.abs(rg.y - viewCam.y) > viewCam.halfH + 140) continue;
        drawables.push({ y: rg.y + 10, fn: () => this._drawRegatta(ctx, rg) });
      }
      for (const lt of world.loots) {
        if (Math.abs(lt.x - viewCam.x) > viewCam.halfW + 120 || Math.abs(lt.y - viewCam.y) > viewCam.halfH + 120) continue;
        drawables.push({ y: lt.y, fn: () => this._drawLoot(ctx, lt) });
      }
      for (const wc of (world.wreckCrates || [])) {
        if (Math.abs(wc.x - viewCam.x) > viewCam.halfW + 160 || Math.abs(wc.y - viewCam.y) > viewCam.halfH + 160) continue;
        drawables.push({ y: wc.y + 4, fn: () => this._drawWreckCrate(ctx, wc) });
      }
      for (const bt of world.bottles) {
        if (Math.abs(bt.x - viewCam.x) > viewCam.halfW + 100 || Math.abs(bt.y - viewCam.y) > viewCam.halfH + 100) continue;
        drawables.push({ y: bt.y, fn: () => this._drawBottle(ctx, bt) });
      }
      for (const m of world.mines) {
        drawables.push({ y: m.y, fn: () => this._drawMine(ctx, m) });
      }
      for (const e of world.enemies) {
        if (Math.abs(e.x - viewCam.x) > viewCam.halfW + 180 || Math.abs(e.y - viewCam.y) > viewCam.halfH + 180) continue;
        drawables.push({ y: e.y + 18, fn: () => this._drawShip(ctx, e, false) });
      }
      for (const esc of (world.escorts || [])) {
        if (esc.dead) continue;
        if (Math.abs(esc.x - viewCam.x) > viewCam.halfW + 180 || Math.abs(esc.y - viewCam.y) > viewCam.halfH + 180) continue;
        drawables.push({ y: esc.y + 18, fn: () => this._drawEscort(ctx, esc) });
      }
      for (const b of world.bosses) {
        if (b.dead) continue;
        if (Math.abs(b.x - viewCam.x) > viewCam.halfW + 220 || Math.abs(b.y - viewCam.y) > viewCam.halfH + 220) continue;
        drawables.push({ y: b.y + 24, fn: () => this._drawBoss(ctx, b) });
      }
      drawables.push({ y: world.player.y + 18, fn: () => this._drawShip(ctx, world.player, true) });

      drawables.sort((a, b) => a.y - b.y);
      for (const item of drawables) item.fn();

      // ==================== 6. 炮弹 / 迫击炮弧线 / 像素碎片粒子 / 烟幕 / 黄金垂钓浮标 / 顶层 PixelFX 特效 / 海鸥 / 跳字 ====================
      this._drawProjectiles(ctx);
      this._drawParticles(ctx);
      this._drawSmokes(ctx);
      this._drawFishingOverlay(ctx);
      world.vfx.drawLayer(ctx, 'top', viewCam);
      this._drawGullsAndWind(ctx, viewCam);
      this._drawFloatTexts(ctx);

      ctx.restore();

      // ==================== 7. 风暴区雨幕、动态视野迷雾（驱雾黄金灯可大幅照亮！）与闪电 ====================
      this._drawStormAtmosphere(ctx, W, H);

      // ==================== 8. 更新右上角航海海图小地图 ====================
      this._drawMinimap();
    }

    // ==================== 专属母港实景画布渲染（停泊旗舰 + 石砌码头 + 灯塔光束 + 堆叠军需箱 + 海鸥水波） ====================
    _renderHarborScene(ctx, W, H) {
      const t = this.world.time;
      const world = this.world;

      // 1. 深邃高对比海湾水色渐变（顶部暖暮蓝，中段翡翠碧海，底部沉稳深海）
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      bg.addColorStop(0, '#0f2744');
      bg.addColorStop(0.32, '#17486b');
      bg.addColorStop(0.72, '#1d5d7e');
      bg.addColorStop(1, '#102d48');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // 柔和缓慢滚动的像素海浪纹理
      const tileW = 256;
      const ox = -((t * 10) % tileW);
      const oy = Math.sin(t * 0.6) * 5;
      ctx.save();
      ctx.globalAlpha = 0.72;
      for (let y = -tileW + oy; y < H + tileW; y += tileW) {
        for (let x = ox - tileW; x < W + tileW; x += tileW) {
          ctx.drawImage(this.waterTile, Math.round(x), Math.round(y));
        }
      }
      ctx.restore();

      // 暖金色海面星碎波光
      ctx.save();
      ctx.fillStyle = '#ffe9a8';
      for (let i = 0; i < 42; i++) {
        const px = ((i * 197 + Math.sin(t * 0.4 + i) * 18) % W + W) % W;
        const py = H * 0.28 + ((i * 131) % Math.max(120, H * 0.68));
        const twk = Math.sin(t * (2.0 + (i % 5) * 0.4) + i * 1.7);
        if (twk > 0.45) {
          ctx.globalAlpha = (twk - 0.45) * 0.75;
          ctx.fillRect(Math.round(px), Math.round(py), 5, 2);
        }
      }
      ctx.restore();

      const anchorX = Math.round(W * 0.50);
      const anchorY = Math.round(H * 0.54);

      // 2. 远处航道引航小汽艇与悠闲帆艇巡游
      const tugImg = this.assets.get('prop_harbor_tug');
      if (tugImg) {
        const tx = ((t * 22 + W * 0.15) % (W + 160)) - 80;
        const ty = Math.round(H * 0.25 + Math.sin(t * 1.6) * 4);
        ctx.drawImage(tugImg, Math.round(tx), ty, Math.round(tugImg.width * 1.5), Math.round(tugImg.height * 1.5));
      }
      const regImg = this.assets.get('prop_regatta_boat');
      if (regImg) {
        const rx = W - (((t * 16 + W * 0.35) % (W + 180)) - 90);
        const ry = Math.round(H * 0.80 + Math.cos(t * 1.9) * 3);
        ctx.save();
        ctx.translate(Math.round(rx), ry);
        ctx.scale(-1, 1);
        ctx.drawImage(regImg, 0, 0, Math.round(regImg.width * 1.45), Math.round(regImg.height * 1.45));
        ctx.restore();
      }

      // 3. 左侧宏伟母港岛屿堡垒 (port_sunhaven) + 旋转灯塔光束
      const harborImg = this.assets.get('port_sunhaven');
      const islX = Math.round(anchorX - Math.min(280, W * 0.24));
      const islY = Math.round(anchorY - 82);
      if (harborImg) {
        const hs = Math.max(1.8, Math.min(2.45, W / 620));
        const hw = Math.round(harborImg.width * hs);
        const hh = Math.round(harborImg.height * hs);
        // 港湾浅海翡翠浅滩光晕
        ctx.save();
        const sg = ctx.createRadialGradient(islX, islY + 24, 30, islX, islY + 24, hw * 0.72);
        sg.addColorStop(0, 'rgba(88, 214, 207, 0.24)');
        sg.addColorStop(1, 'rgba(88, 214, 207, 0)');
        ctx.fillStyle = sg;
        ctx.beginPath(); ctx.ellipse(islX, islY + 24, hw * 0.72, hh * 0.44, 0, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
        ctx.drawImage(harborImg, Math.round(islX - hw / 2), Math.round(islY - hh / 2), hw, hh);
        // 灯塔柔光扫射
        const beamAng = Math.sin(t * 0.55) * 0.45 + 0.15;
        ctx.save();
        ctx.translate(islX + Math.round(14 * hs), islY - Math.round(46 * hs));
        ctx.rotate(beamAng);
        const lg = ctx.createLinearGradient(0, 0, 320, 0);
        lg.addColorStop(0, 'rgba(255, 233, 148, 0.34)');
        lg.addColorStop(1, 'rgba(255, 233, 148, 0)');
        ctx.fillStyle = lg;
        ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(320, -58); ctx.lineTo(320, 58); ctx.lineTo(0, 6); ctx.closePath(); ctx.fill();
        ctx.restore();
      }

      // 4. 像素木石停泊长栈桥（连接母港岛与中央旗舰泊位！）
      const pierX = Math.round(anchorX - 185);
      const pierY = Math.round(anchorY + 34);
      const pierW = 240;
      const pierH = 38;
      // 栈桥水中阴影与木桩
      ctx.fillStyle = 'rgba(8, 18, 34, 0.42)';
      ctx.fillRect(pierX + 6, pierY + pierH - 4, pierW, 14);
      for (let px = pierX + 14; px < pierX + pierW; px += 38) {
        ctx.fillStyle = '#3a2417';
        ctx.fillRect(px, pierY + pierH - 6, 8, 18);
        ctx.fillStyle = '#5c3c26';
        ctx.fillRect(px + 1, pierY + pierH - 6, 4, 15);
      }
      // 栈桥木板甲板
      ctx.fillStyle = '#4a2e1d';
      ctx.fillRect(pierX, pierY, pierW, pierH);
      ctx.fillStyle = '#7c5032';
      ctx.fillRect(pierX + 2, pierY + 2, pierW - 4, pierH - 6);
      ctx.fillStyle = '#9a6842';
      for (let px = pierX + 6; px < pierX + pierW - 8; px += 14) {
        ctx.fillRect(px, pierY + 4, 10, pierH - 12);
      }
      // 系船铁桩
      for (const bx of [pierX + 185, pierX + 224]) {
        ctx.fillStyle = '#20293d';
        ctx.fillRect(bx, pierY - 4, 10, 12);
        ctx.fillStyle = '#d4a652';
        ctx.fillRect(bx + 2, pierY - 3, 6, 4);
      }

      // 码头实景装饰：蒸汽吊机 / 凯旋门 / 随船背包与当前选中火药桶实体摆放在栈桥上！
      const craneImg = this.assets.get('prop_harbor_crane');
      if (craneImg) {
        const cs = 1.85;
        ctx.drawImage(craneImg, Math.round(pierX + 14), Math.round(pierY - craneImg.height * cs + 18), Math.round(craneImg.width * cs), Math.round(craneImg.height * cs));
      }
      const packImg = world.equippedPackId ? this.assets.get(world.equippedPackId) : null;
      if (packImg) {
        ctx.drawImage(packImg, Math.round(pierX + 106), Math.round(pierY - 12), 42, 42);
      }
      const activeAmmo = world.getActiveAmmo ? world.getActiveAmmo() : null;
      const ammoImg = activeAmmo ? this.assets.get(activeAmmo.id) : null;
      if (ammoImg) {
        ctx.drawImage(ammoImg, Math.round(pierX + 150), Math.round(pierY - 2), 32, 32);
      }

      // 5. 右后方灯塔礁与祈愿水灯
      const lhImg = this.assets.get('prop_lighthouse_rock');
      if (lhImg) {
        const lx = Math.round(anchorX + Math.min(310, W * 0.27));
        const ly = Math.round(anchorY - 115);
        const ls = 1.9;
        this._drawGlow(ctx, lx, ly - 32, 54, 'rgba(255, 229, 127, 0.42)', 'rgba(255, 229, 127, 0)');
        ctx.drawImage(lhImg, Math.round(lx - (lhImg.width * ls) / 2), Math.round(ly - (lhImg.height * ls) / 2), Math.round(lhImg.width * ls), Math.round(lhImg.height * ls));
      }
      const lantImg = this.assets.get('prop_floating_lanterns');
      if (lantImg) {
        for (const [dx, dy, ph] of [[-120, 108, 0.4], [190, 96, 2.1], [260, -24, 3.8]]) {
          const lx = anchorX + dx;
          const ly = anchorY + dy + Math.sin(t * 2 + ph) * 2.5;
          this._drawGlow(ctx, lx, ly, 34, 'rgba(255, 224, 130, 0.36)', 'rgba(255, 224, 130, 0)');
          ctx.drawImage(lantImg, Math.round(lx - 20), Math.round(ly - 16), 40, 32);
        }
      }

      // 6. 中央主角：玩家当前座驾旗舰实时停泊在泊位，随海浪轻柔起伏！
      const shipX = Math.round(anchorX + 95);
      const shipY = Math.round(anchorY + 40);
      const bob = Math.sin(t * 2.1) * 4;
      const shipSprite = this.assets.getShipSpriteForAngle(world.shipId, Math.PI * 0.22);

      // 泊位水面波纹光圈与船底柔影
      ctx.save();
      const ripR = 62 + Math.sin(t * 2.2) * 8;
      ctx.strokeStyle = 'rgba(125, 224, 220, 0.32)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(shipX, shipY + 30, ripR, ripR * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = 'rgba(8, 18, 34, 0.42)';
      ctx.beginPath(); ctx.ellipse(shipX, shipY + 26, 68, 26, 0, 0, Math.PI * 2); ctx.fill();

      // 系泊缆绳（从船头连到栈桥系船铁桩）
      ctx.strokeStyle = 'rgba(214, 182, 128, 0.72)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(pierX + 228, pierY + 2);
      ctx.quadraticCurveTo(pierX + 258, pierY + 28, shipX - 36, shipY + 6 + bob);
      ctx.stroke();
      ctx.restore();

      if (shipSprite && shipSprite.img) {
        const sScale = Math.max(2.35, Math.min(3.15, W / 450));
        const dw = Math.round(shipSprite.img.width * sScale);
        const dh = Math.round(shipSprite.img.height * sScale);
        this._drawGlow(ctx, shipX, shipY - 12 + bob, 96, 'rgba(255, 233, 160, 0.16)', 'rgba(0,0,0,0)');
        ctx.drawImage(shipSprite.img, Math.round(shipX - dw / 2), Math.round(shipY - dh / 2 - 14 + bob), dw, dh);
      }

      // 7. 高空滑翔海鸥群（低密度，营造宁静港湾生机）
      ctx.save();
      ctx.strokeStyle = '#f8f4e8';
      ctx.lineWidth = 2;
      for (let i = 0; i < 6; i++) {
        const gx = ((t * (28 + i * 5) + i * 240) % (W + 120)) - 60;
        const gy = H * 0.14 + (i % 3) * 44 + Math.sin(t * 2.2 + i) * 14;
        const wing = Math.sin(t * 6.5 + i * 1.4) * 5;
        ctx.beginPath();
        ctx.moveTo(gx - 8, gy + wing);
        ctx.quadraticCurveTo(gx - 3, gy - 3, gx, gy);
        ctx.quadraticCurveTo(gx + 3, gy - 3, gx + 8, gy + wing);
        ctx.stroke();
      }
      ctx.restore();

      // 8. 轻盈边缘暗角（确保顶部导航栏与底部悬浮卡片极简清晰、文字高对比度！）
      const vig = ctx.createRadialGradient(W * 0.52, H * 0.52, Math.min(W, H) * 0.28, W * 0.5, H * 0.5, Math.max(W, H) * 0.72);
      vig.addColorStop(0, 'rgba(8, 16, 30, 0)');
      vig.addColorStop(1, 'rgba(6, 12, 24, 0.62)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, W, H);
    }

    _drawOceanBiomes(ctx, W, H, cam, ox, oy, zoom = 1.0) {
      // 平滑 3×3 九宫格生态海色渐变（四角暖蓝出生角 → 四正深海险道 → 正中暗红紫核心龙渊！）
      const leftX = cam.x - cam.halfW / zoom;
      const colAt = (wx, wy) => {
        const sec = G.getSectorAt ? G.getSectorAt(wx, wy) : null;
        return (sec && sec.water) || '#1b6482';
      };
      const grad = ctx.createLinearGradient(0, 0, W, 0);
      grad.addColorStop(0, colAt(leftX, cam.y));
      grad.addColorStop(0.5, colAt(cam.x, cam.y));
      grad.addColorStop(1, colAt(leftX + W / zoom, cam.y));
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);

      // 南北纬度柔光过渡层
      const topCol = colAt(cam.x, cam.y - cam.halfH / zoom);
      const botCol = colAt(cam.x, cam.y + cam.halfH / zoom);
      if (topCol !== botCol) {
        const vgrad = ctx.createLinearGradient(0, 0, 0, H);
        vgrad.addColorStop(0, topCol);
        vgrad.addColorStop(1, botCol);
        ctx.save();
        ctx.globalAlpha = 0.42;
        ctx.fillStyle = vgrad;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

      // 绘制正中 [5] 核心禁区四边醒目的「暗红雷暴警戒海域边界」 (x: 3600..7200, y: 2400..4800)
      const cx0 = (3600 - cam.x) * zoom + cam.halfW;
      const cy0 = (2400 - cam.y) * zoom + cam.halfH;
      const cw = 3600 * zoom;
      const ch = 2400 * zoom;
      if (cx0 < W + 120 && cx0 + cw > -120 && cy0 < H + 120 && cy0 + ch > -120) {
        ctx.save();
        ctx.fillStyle = 'rgba(28, 12, 34, 0.24)';
        ctx.fillRect(cx0, cy0, cw, ch);
        ctx.strokeStyle = 'rgba(255, 71, 87, 0.55)';
        ctx.lineWidth = 3;
        ctx.setLineDash([16, 10]);
        ctx.strokeRect(cx0, cy0, cw, ch);
        ctx.restore();
      }
      // 九宫格淡色海图经纬标线
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 229, 127, 0.14)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([12, 12]);
      for (const gx of [3600, 7200]) {
        const sx = (gx - cam.x) * zoom + cam.halfW;
        if (sx >= -10 && sx <= W + 10) { ctx.beginPath(); ctx.moveTo(sx, 0); ctx.lineTo(sx, H); ctx.stroke(); }
      }
      for (const gy of [2400, 4800]) {
        const sy = (gy - cam.y) * zoom + cam.halfH;
        if (sy >= -10 && sy <= H + 10) { ctx.beginPath(); ctx.moveTo(0, sy); ctx.lineTo(W, sy); ctx.stroke(); }
      }
      ctx.restore();

      // 滚动像素海浪纹理（锁定世界坐标系 + 缩放同步，按 [C] 广角缩放零漂移！）+ 昼夜星光碎金闪烁！
      const t = this.world.time;
      const tileW = 256;
      ctx.save();
      ctx.translate(Math.round(cam.halfW), Math.round(cam.halfH));
      if (zoom !== 1.0) ctx.scale(zoom, zoom);
      const vHalfW = cam.halfW / zoom, vHalfH = cam.halfH / zoom;
      const startX = -(((cam.x - vHalfW) - t * 14) % tileW + tileW) % tileW - vHalfW;
      const startY = -(((cam.y - vHalfH) - Math.sin(t * 0.7) * 6) % tileW + tileW) % tileW - vHalfH;
      for (let y = startY - tileW; y < vHalfH + tileW; y += tileW) {
        for (let x = startX - tileW; x < vHalfW + tileW; x += tileW) {
          ctx.drawImage(this.waterTile, Math.round(x), Math.round(y));
        }
      }
      // 柔和故事感海面碎光（白昼日光金点 / 黄昏琥珀闪光 / 夜海星辉银点，零GC 60FPS！）
      const ph = this.world.getTimePhase();
      const glintCol = ph >= 0.72 ? '#dffcf8' : (ph >= 0.45 ? '#ffd480' : '#fff8d6');
      const glintMaxA = ph >= 0.72 ? 0.52 : (ph >= 0.45 ? 0.48 : 0.34);
      const gCell = 140;
      const gx0 = Math.floor((cam.x - vHalfW) / gCell) * gCell;
      const gy0 = Math.floor((cam.y - vHalfH) / gCell) * gCell;
      ctx.fillStyle = glintCol;
      for (let wy = gy0; wy <= cam.y + vHalfH + gCell; wy += gCell) {
        for (let wx = gx0; wx <= cam.x + vHalfW + gCell; wx += gCell) {
          const h = Math.sin(wx * 0.0173 + wy * 0.0317) * 43758.5453;
          const frac = h - Math.floor(h);
          const twk = Math.sin(t * (2.2 + frac * 2.4) + frac * 25.1);
          if (twk > 0.62) {
            const px = Math.round(wx + (frac - 0.5) * 90 - cam.x);
            const py = Math.round(wy + (((frac * 7.3) % 1) - 0.5) * 90 - cam.y);
            ctx.globalAlpha = ((twk - 0.62) / 0.38) * glintMaxA;
            ctx.fillRect(px, py, 4, 2);
            if (twk > 0.86) ctx.fillRect(px + 1, py - 1, 2, 4);
          }
        }
      }
      ctx.restore();

      // 世界边界暗红海图围栏提示
      ctx.save();
      ctx.translate(cam.halfW, cam.halfH);
      if (zoom !== 1.0) ctx.scale(zoom, zoom);
      ctx.translate(-cam.x, -cam.y);
      ctx.strokeStyle = 'rgba(255, 227, 143, 0.22)';
      ctx.lineWidth = 6;
      ctx.strokeRect(40, 40, G.WORLD_W - 80, G.WORLD_H - 80);
      ctx.restore();
    }

    _drawWaterFeatures(ctx, cam) {
      const t = this.world.time;

      // 港口环岛渐进碧透浅滩 + 动态拍岸白浪圈！
      for (const isl of this.world.islands) {
        if (Math.abs(isl.x - cam.x) > cam.halfW + 320 || Math.abs(isl.y - cam.y) > cam.halfH + 320) continue;
        const surf = Math.sin(t * 2.2 + isl.x * 0.01) * 5;
        const isDanger = isl.zone === 'danger';
        ctx.fillStyle = isDanger ? 'rgba(17, 30, 56, 0.55)' : 'rgba(56, 175, 196, 0.36)';
        ctx.beginPath(); ctx.ellipse(isl.x, isl.y + 18, 178, 118, 0, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = isDanger ? 'rgba(75, 242, 216, 0.12)' : 'rgba(125, 224, 220, 0.35)';
        ctx.beginPath(); ctx.ellipse(isl.x, isl.y + 18, 148 + surf, 96 + surf * 0.6, 0, 0, Math.PI * 2); ctx.fill();

        // 可靠港港口显示柔和金光停泊虚线环！
        if (isl.dockRadius > 0) {
          const near = Math.hypot(this.world.player.x - isl.x, this.world.player.y - isl.y) <= isl.dockRadius;
          ctx.save();
          ctx.strokeStyle = near ? '#ffe57f' : 'rgba(255, 227, 143, 0.32)';
          ctx.lineWidth = near ? 3.5 : 2;
          ctx.setLineDash([10, 8]);
          ctx.beginPath();
          ctx.ellipse(isl.x, isl.y + 16, isl.dockRadius, isl.dockRadius * 0.72, 0, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        }
      }

      // 旋转大漩涡（使用我们优化好的 PixelFX sea_whirlpool 精灵表！）
      const wpImg = this.assets.get('vfx:sea_whirlpool');
      const wpMeta = this.assets.manifest.vfx.sea_whirlpool;
      for (const wp of this.world.whirlpools) {
        if (Math.abs(wp.x - cam.x) > cam.halfW + 180 || Math.abs(wp.y - cam.y) > cam.halfH + 180) continue;
        if (wpImg && wpMeta) {
          this.world.vfx.drawOne(ctx, 'sea_whirlpool', wpImg, wpMeta, wp.x, wp.y, Math.floor(wp.phase) % wpMeta.frames, 1.55, 0, 0.85);
        }
      }

      // 浅海鱼群（PixelFX sea_fish_school）& 深海发光水母（sea_jellyfish）！
      const fishImg = this.assets.get('vfx:sea_fish_school');
      const fishMeta = this.assets.manifest.vfx.sea_fish_school;
      const jelImg = this.assets.get('vfx:sea_jellyfish');
      const jelMeta = this.assets.manifest.vfx.sea_jellyfish;
      for (const a of this.world.ambients) {
        if (Math.abs(a.x - cam.x) > cam.halfW + 140 || Math.abs(a.y - cam.y) > cam.halfH + 140) continue;
        if (a.type === 'fish' && fishImg && fishMeta) {
          this.world.vfx.drawOne(ctx, 'sea_fish_school', fishImg, fishMeta, a.x, a.y, Math.floor(a.phase) % fishMeta.frames, 0.55, 0, 0.55);
        } else if (a.type === 'jelly' && jelImg && jelMeta) {
          this.world.vfx.drawOne(ctx, 'sea_jellyfish', jelImg, jelMeta, a.x, a.y, Math.floor(a.phase) % jelMeta.frames, 0.55, 0, 0.65);
        }
      }

      // 极地跃浪白鲸 & 安全/商海跃浪蓝海豚伴航群！
      const whImg = this.assets.get('prop_whale_tail');
      for (const wh of this.world.whales) {
        if (wh.showTime <= 0 || !whImg) continue;
        if (Math.abs(wh.x - cam.x) > cam.halfW + 140 || Math.abs(wh.y - cam.y) > cam.halfH + 140) continue;
        const emerge = Math.sin(Math.min(1, wh.showTime / 3.2) * Math.PI);
        const s = 1.65;
        ctx.save();
        ctx.globalAlpha = Math.min(1, emerge * 1.4);
        ctx.drawImage(whImg, Math.round(wh.x - (whImg.width * s) / 2), Math.round(wh.y - (whImg.height * s) / 2 + (1 - emerge) * 18), Math.round(whImg.width * s), Math.round(whImg.height * s));
        ctx.restore();
      }
      const dpImg = this.assets.get('prop_dolphin_pod');
      for (const dp of (this.world.dolphins || [])) {
        if (dp.showTime <= 0 || !dpImg) continue;
        if (Math.abs(dp.x - cam.x) > cam.halfW + 140 || Math.abs(dp.y - cam.y) > cam.halfH + 140) continue;
        const emerge = Math.sin(Math.min(1, dp.showTime / 2.6) * Math.PI);
        const s = 1.55;
        const dw = Math.round(dpImg.width * s), dh = Math.round(dpImg.height * s);
        ctx.save();
        ctx.globalAlpha = Math.min(1, emerge * 1.5);
        ctx.translate(Math.round(dp.x), Math.round(dp.y + (1 - emerge) * 14));
        if (dp.flip) ctx.scale(-1, 1);
        ctx.drawImage(dpImg, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
        ctx.restore();
      }

      // Boss 技能红/青圈预警与破浪触手！
      const tentImg = this.assets.get('kraken_tentacle');
      for (const tg of this.world.telegraphs) {
        ctx.save();
        if (!tg.erupted) {
          const pct = Math.min(1, tg.age / tg.fuse);
          const isLit = tg.kind === 'lightning' || tg.kind === 'frost_ring' || tg.kind === 'maelstrom';
          ctx.fillStyle = tg.kind === 'maelstrom'
            ? `rgba(138, 91, 214, ${0.18 + pct * 0.28})`
            : (tg.kind === 'frost_ring'
            ? `rgba(158, 247, 240, ${0.15 + pct * 0.25})`
            : (isLit ? `rgba(75, 242, 216, ${0.14 + pct * 0.24})` : `rgba(255, 70, 85, ${0.12 + pct * 0.22})`));
          ctx.beginPath(); ctx.arc(tg.x, tg.y, tg.radius, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = tg.kind === 'maelstrom' ? '#c58cff' : (tg.kind === 'frost_ring' ? '#9ef7f0' : (isLit ? '#4bf2d8' : '#ff5e57')); ctx.lineWidth = 3;
          ctx.beginPath(); ctx.arc(tg.x, tg.y, tg.radius, 0, Math.PI * 2); ctx.stroke();
          ctx.strokeStyle = '#ffe57f'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(tg.x, tg.y, tg.radius * (1 - pct), 0, Math.PI * 2); ctx.stroke();
        } else if (tg.kind !== 'lightning' && tg.kind !== 'frost_ring' && tg.kind !== 'magma_ring' && tg.kind !== 'maelstrom' && tentImg) {
          const lift = Math.sin(Math.min(1, tg.eruptAge / 0.85) * Math.PI);
          const ts = 2.0;
          ctx.drawImage(tentImg, Math.round(tg.x - (tentImg.width * ts) / 2), Math.round(tg.y - (tentImg.height * ts) * 0.78 + (1 - lift) * 24), Math.round(tentImg.width * ts), Math.round(tentImg.height * ts));
        }
        ctx.restore();
      }

      // 翡翠贸易顺风洋流高速带（流动发光海流箭头，驶入直接 +36% 航速！）
      for (const cur of this.world.currents) {
        const dx = cur.x2 - cur.x1, dy = cur.y2 - cur.y1;
        const len = Math.hypot(dx, dy);
        const ang = Math.atan2(dy, dx);
        ctx.save();
        ctx.translate(cur.x1, cur.y1);
        ctx.rotate(ang);
        ctx.fillStyle = 'rgba(125, 224, 220, 0.08)';
        ctx.fillRect(0, -cur.width * 0.42, len, cur.width * 0.84);
        ctx.strokeStyle = 'rgba(125, 224, 220, 0.34)';
        ctx.lineWidth = 3;
        const step = 70;
        const offset = (this.world.time * 95) % step;
        for (let d = offset; d < len - 24; d += step) {
          for (const ly of [-22, 0, 22]) {
            ctx.beginPath();
            ctx.moveTo(d - 10, ly - 8);
            ctx.lineTo(d + 4, ly);
            ctx.lineTo(d - 10, ly + 8);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    _drawTacticalOverlays(ctx) {
      const p = this.world.player;
      const world = this.world;

      // 1. 撤离浮标安全光圈 + 读条脉冲环
      for (const b of world.buoys) {
        const active = world.extraction.active && world.extraction.buoy === b;
        const near = Math.hypot(p.x - b.x, p.y - b.y) <= b.radius + 35;
        ctx.save();
        ctx.fillStyle = active ? 'rgba(75, 242, 216, 0.16)' : 'rgba(255, 227, 143, 0.08)';
        ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = active ? '#4bf2d8' : (near ? '#ffe57f' : 'rgba(255, 227, 143, 0.45)');
        ctx.lineWidth = active ? 4 : 2.5;
        ctx.setLineDash([12, 8]);
        ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.stroke();

        if (active) {
          const pct = Math.min(1, world.extraction.progress / world.extraction.duration);
          ctx.setLineDash([]);
          ctx.strokeStyle = '#ffe57f';
          ctx.lineWidth = 6;
          ctx.beginPath();
          ctx.arc(b.x, b.y, b.radius + 8, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2);
          ctx.stroke();
        }
        ctx.restore();
      }

      // 2. 玩家精致像素瞄准线与迫击炮落点圈
      if (!world.dockedPort && !world.paused) {
        const aimAng = Math.atan2(world.mouse.worldY - p.y, world.mouse.worldX - p.x);
        const aimDist = Math.min(440, Math.hypot(world.mouse.worldX - p.x, world.mouse.worldY - p.y));
        const tx = p.x + Math.cos(aimAng) * aimDist;
        const ty = p.y + Math.sin(aimAng) * aimDist;

        ctx.save();
        ctx.strokeStyle = 'rgba(255, 232, 150, 0.32)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 8]);
        ctx.beginPath();
        ctx.moveTo(p.x + Math.cos(aimAng) * 32, p.y + Math.sin(aimAng) * 32);
        ctx.lineTo(tx, ty);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.strokeStyle = 'rgba(255, 232, 150, 0.65)';
        ctx.beginPath(); ctx.arc(tx, ty, 10, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      }

      // 3. 玩家海图导航航标（若已点击小地图设置） + 环船智能指引箭头！
      let guideTarget = null;
      let guideColor = '#ffe57f';
      let guideLabel = '';
      if (world.waypoint) {
        guideTarget = world.waypoint;
        guideColor = '#ffe57f';
        guideLabel = '📍 航标';
        // 在世界海面绘制跳动的金色目标圈
        const pulse = Math.sin(world.time * 5) * 4;
        ctx.save();
        ctx.strokeStyle = '#ffe57f'; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(guideTarget.x, guideTarget.y, 26 + pulse, 0, Math.PI * 2); ctx.stroke();
        ctx.beginPath(); ctx.arc(guideTarget.x, guideTarget.y, 10, 0, Math.PI * 2); ctx.stroke();
        ctx.restore();
      } else if (world.cargo.items.some((i) => i.id === 'good_chest' || i.id === 'good_relic') && G.getZoneAt(p.x, p.y) === 'core_5') {
        // 携带传奇宝箱处于风暴区：自动指向最近的撤离浮标！
        let near = world.buoys[0];
        for (const b of world.buoys) {
          if (Math.hypot(b.x - p.x, b.y - p.y) < Math.hypot(near.x - p.x, near.y - p.y)) near = b;
        }
        guideTarget = near;
        guideColor = '#4bf2d8';
        guideLabel = '🚨 最近撤离点';
      } else if (world.economy.activeNews) {
        const hotPort = world.islands.find((i) => i.id === world.economy.activeNews.port);
        if (hotPort) {
          guideTarget = hotPort;
          guideColor = '#ff944d';
          guideLabel = `🔥 ${hotPort.name}`;
        }
      }

      if (guideTarget) {
        const gd = Math.hypot(guideTarget.x - p.x, guideTarget.y - p.y);
        if (gd > 260) {
          const ga = Math.atan2(guideTarget.y - p.y, guideTarget.x - p.x);
          const rx = p.x + Math.cos(ga) * 76;
          const ry = p.y + Math.sin(ga) * 62;
          ctx.save();
          ctx.translate(rx, ry);
          ctx.rotate(ga);
          ctx.fillStyle = guideColor;
          ctx.strokeStyle = '#161426';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(12, 0); ctx.lineTo(-6, -7); ctx.lineTo(-2, 0); ctx.lineTo(-6, 7);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.restore();
          ctx.save();
          ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = guideColor;
          ctx.strokeStyle = '#161426'; ctx.lineWidth = 3;
          const txt = `${guideLabel} ${Math.round(gd / 10)}m`;
          ctx.strokeText(txt, rx, ry - 12);
          ctx.fillText(txt, rx, ry - 12);
          ctx.restore();
        }
      }
    }

    _drawGlow(ctx, x, y, r, rgbaCore, rgbaEdge) {
      const g = ctx.createRadialGradient(x, y, 2, x, y, r);
      g.addColorStop(0, rgbaCore);
      g.addColorStop(1, rgbaEdge);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // 随海浪轻盈摇曳的水面像素碎金/幽青倒影（黄昏与星夜光影故事感灵魂！）
    _drawWaterReflection(ctx, x, y, w, rows, color, alphaBase) {
      const t = this.world.time;
      ctx.save();
      ctx.fillStyle = color;
      for (let i = 0; i < rows; i++) {
        const sway = Math.round(Math.sin(t * 2.8 + i * 1.15 + x * 0.02) * (3 + i * 0.8));
        const rw = Math.max(4, Math.round(w * (1 - i / (rows + 1.4))));
        ctx.globalAlpha = Math.max(0.05, alphaBase * (1 - i / (rows + 0.6)));
        ctx.fillRect(Math.round(x - rw / 2 + sway), Math.round(y + i * 6), rw, 3);
      }
      ctx.restore();
    }

    _drawIsland(ctx, isl) {
      const img = this.assets.get(isl.id);
      if (!img) return;
      const scale = 2.25; // 160x124 -> 360x279 雄伟港岛比例！
      const dw = Math.round(img.width * scale);
      const dh = Math.round(img.height * scale);
      ctx.drawImage(img, Math.round(isl.x - dw / 2), Math.round(isl.y - dh / 2 - 14), dw, dh);

      // 标志性港口像素暖灯/幽灵光晕，夜间和黄昏时自动绽放得更璀璨温暖！
      const ph = this.world.getTimePhase();
      const nightGlow = ph >= 0.72 ? 1.55 : (ph >= 0.45 ? 1.28 : 1.0);
      const refAlpha = ph >= 0.72 ? 0.56 : (ph >= 0.45 ? 0.44 : 0.24);
      const pulse = (1 + Math.sin(this.world.time * 2.8 + isl.x) * 0.08) * nightGlow;
      if (isl.id === 'port_sunhaven') {
        this._drawGlow(ctx, isl.x + 20, isl.y - 122, 58 * pulse, 'rgba(255, 233, 148, 0.46)', 'rgba(255, 233, 148, 0)');
        this._drawGlow(ctx, isl.x + 133, isl.y - 18, 34 * pulse, 'rgba(255, 224, 130, 0.38)', 'rgba(255, 224, 130, 0)');
        this._drawWaterReflection(ctx, isl.x + 133, isl.y + 66, 26, 5, '#ffe994', refAlpha);
        this._drawWaterReflection(ctx, isl.x + 20, isl.y + 114, 34, 5, '#ffe994', refAlpha * 0.85);
        // 烟囱缓缓飘起的像素小烟团
        const sm = (this.world.time * 18) % 28;
        ctx.fillStyle = `rgba(255, 250, 238, ${Math.max(0, 0.75 - sm / 34)})`;
        ctx.fillRect(Math.round(isl.x - 102 + sm * 0.4), Math.round(isl.y - 116 - sm), 6, 6);
      } else if (isl.id === 'port_spice') {
        // 实时 60FPS 旋转的翡翠香料岛大风车四翼！
        const blades = this.assets.get('prop_windmill_blades');
        if (blades) {
          ctx.save();
          ctx.translate(Math.round(isl.x + 44), Math.round(isl.y - 95));
          ctx.rotate(this.world.time * 0.85);
          const bs = 2.0;
          ctx.drawImage(blades, Math.round(-blades.width * bs / 2), Math.round(-blades.height * bs / 2), Math.round(blades.width * bs), Math.round(blades.height * bs));
          ctx.restore();
        }
        this._drawGlow(ctx, isl.x + 136, isl.y - 8, 36 * pulse, 'rgba(255, 224, 130, 0.36)', 'rgba(255, 224, 130, 0)');
        this._drawWaterReflection(ctx, isl.x + 136, isl.y + 68, 24, 4, '#ffe994', refAlpha);
      } else if (isl.id === 'port_ironforge') {
        this._drawGlow(ctx, isl.x - 86, isl.y - 16, 52 * pulse, 'rgba(255, 130, 62, 0.46)', 'rgba(255, 130, 62, 0)');
        this._drawWaterReflection(ctx, isl.x - 62, isl.y + 108, 36, 4, '#ff8547', refAlpha);
        const sm = (this.world.time * 22) % 34;
        ctx.fillStyle = `rgba(210, 220, 238, ${Math.max(0, 0.65 - sm / 38)})`;
        ctx.fillRect(Math.round(isl.x - 98 + sm * 0.5), Math.round(isl.y - 134 - sm), 9, 9);
        ctx.fillRect(Math.round(isl.x - 48 + sm * 0.5), Math.round(isl.y - 128 - sm), 8, 8);
      } else if (isl.id === 'port_frost') {
        this._drawGlow(ctx, isl.x + 30, isl.y - 42, 48 * pulse, 'rgba(125, 224, 220, 0.34)', 'rgba(125, 224, 220, 0)');
        this._drawGlow(ctx, isl.x - 102, isl.y - 24, 34 * pulse, 'rgba(255, 185, 92, 0.40)', 'rgba(255, 185, 92, 0)');
        this._drawWaterReflection(ctx, isl.x + 130, isl.y + 68, 22, 4, '#ffe994', refAlpha);
      } else if (isl.id === 'port_blackmarket') {
        this._drawGlow(ctx, isl.x + 62, isl.y - 26, 48 * pulse, 'rgba(75, 242, 216, 0.42)', 'rgba(75, 242, 216, 0)');
        this._drawGlow(ctx, isl.x + 132, isl.y + 8, 36 * pulse, 'rgba(75, 242, 216, 0.38)', 'rgba(75, 242, 216, 0)');
        this._drawWaterReflection(ctx, isl.x + 132, isl.y + 68, 24, 5, '#4bf2d8', refAlpha * 1.1);
      } else if (isl.id === 'landmark_shipwreck') {
        this._drawGlow(ctx, isl.x - 4, isl.y + 18, 56 * pulse, 'rgba(255, 229, 127, 0.42)', 'rgba(255, 229, 127, 0)');
        this._drawGlow(ctx, isl.x + 50, isl.y - 28, 38 * pulse, 'rgba(75, 242, 216, 0.40)', 'rgba(75, 242, 216, 0)');
        this._drawWaterReflection(ctx, isl.x, isl.y + 92, 34, 5, '#ffe57f', refAlpha * 1.05);
      } else if (isl.id === 'port_coralbay') {
        this._drawGlow(ctx, isl.x - 18, isl.y + 18, 46 * pulse, 'rgba(75, 242, 216, 0.36)', 'rgba(75, 242, 216, 0)');
        this._drawGlow(ctx, isl.x + 112, isl.y + 2, 34 * pulse, 'rgba(255, 233, 148, 0.40)', 'rgba(255, 233, 148, 0)');
        this._drawWaterReflection(ctx, isl.x + 112, isl.y + 68, 24, 4, '#ffe994', refAlpha);
      } else if (isl.id === 'port_sakura') {
        this._drawGlow(ctx, isl.x - 28, isl.y - 54, 44 * pulse, 'rgba(255, 196, 214, 0.34)', 'rgba(255, 196, 214, 0)');
        this._drawGlow(ctx, isl.x + 32, isl.y + 8, 34 * pulse, 'rgba(255, 224, 130, 0.42)', 'rgba(255, 224, 130, 0)');
        this._drawWaterReflection(ctx, isl.x + 92, isl.y + 68, 26, 4, '#f489a6', refAlpha);
        // 轻柔飘落的粉白樱花像素花瓣！
        for (let k = 0; k < 5; k++) {
          const pt = (this.world.time * 18 + k * 17) % 52;
          ctx.fillStyle = k % 2 ? '#ffc4d6' : '#f489a6';
          ctx.fillRect(Math.round(isl.x - 95 + k * 42 + Math.sin(this.world.time * 2 + k) * 10), Math.round(isl.y - 46 + pt), 3, 3);
        }
      } else if (isl.id === 'port_oasis') {
        this._drawGlow(ctx, isl.x - 38, isl.y - 68, 52 * pulse, 'rgba(255, 229, 127, 0.42)', 'rgba(255, 229, 127, 0)');
        this._drawGlow(ctx, isl.x + 108, isl.y + 2, 34 * pulse, 'rgba(255, 224, 130, 0.40)', 'rgba(255, 224, 130, 0)');
        this._drawWaterReflection(ctx, isl.x + 108, isl.y + 68, 26, 4, '#ffe57f', refAlpha);
      } else if (isl.id === 'port_mistisle') {
        this._drawGlow(ctx, isl.x - 42, isl.y - 84, 52 * pulse, 'rgba(75, 242, 216, 0.42)', 'rgba(75, 242, 216, 0)');
        this._drawGlow(ctx, isl.x + 108, isl.y + 4, 38 * pulse, 'rgba(75, 242, 216, 0.44)', 'rgba(75, 242, 216, 0)');
        this._drawWaterReflection(ctx, isl.x + 108, isl.y + 68, 24, 5, '#4bf2d8', refAlpha * 1.1);
      } else if (isl.id === 'port_tortuga') {
        this._drawGlow(ctx, isl.x - 48, isl.y - 12, 42 * pulse, 'rgba(255, 168, 76, 0.44)', 'rgba(255, 168, 76, 0)');
        this._drawGlow(ctx, isl.x + 104, isl.y + 4, 36 * pulse, 'rgba(255, 224, 130, 0.40)', 'rgba(255, 224, 130, 0)');
        this._drawWaterReflection(ctx, isl.x + 104, isl.y + 68, 26, 4, '#ff8547', refAlpha);
      } else if (isl.id === 'port_volcano_outpost') {
        this._drawGlow(ctx, isl.x + 2, isl.y - 98, 56 * pulse, 'rgba(255, 122, 59, 0.56)', 'rgba(255, 122, 59, 0)');
        this._drawGlow(ctx, isl.x - 72, isl.y + 22, 42 * pulse, 'rgba(255, 140, 62, 0.46)', 'rgba(255, 140, 62, 0)');
        this._drawWaterReflection(ctx, isl.x + 108, isl.y + 68, 28, 5, '#ff7a3b', refAlpha * 1.15);
      }

      // 晨光港灯塔动态柔和扫射光锥！
      if (isl.id === 'port_sunhaven') {
        const beamAng = Math.sin(this.world.time * 0.65) * 0.65 - 0.15;
        const lx = isl.x + 20, ly = isl.y - 122;
        ctx.save();
        ctx.translate(lx, ly);
        ctx.rotate(beamAng);
        const grad = ctx.createLinearGradient(0, 0, 235, 0);
        grad.addColorStop(0, 'rgba(255, 233, 148, 0.38)');
        grad.addColorStop(1, 'rgba(255, 233, 148, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(0, -6); ctx.lineTo(235, -46); ctx.lineTo(235, 46); ctx.lineTo(0, 6);
        ctx.closePath(); ctx.fill();
        ctx.restore();
      }

      // 战区资源海城铭牌（干净简洁，指示高危资源城坐标）
      ctx.save();
      const labelY = isl.y + dh / 2 - 2;
      ctx.font = 'bold 13.5px "Microsoft YaHei", sans-serif';
      const title = isl.dockRadius > 0 ? `${isl.name} · 资源城` : isl.name;
      const tw = ctx.measureText(title).width + 20;
      ctx.fillStyle = 'rgba(12, 18, 34, 0.86)';
      ctx.strokeStyle = isl.zone === 'danger' ? '#ff6b6b' : '#58d6cf';
      ctx.lineWidth = 1.6;
      this._roundRect(ctx, isl.x - tw / 2, labelY - 12, tw, 24, 6);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#f8fafc';
      ctx.textAlign = 'center';
      ctx.fillText(title, isl.x, labelY + 5);
      ctx.restore();
    }

    _drawReef(ctx, r) {
      const img = this.assets.get(r.kind);
      if (!img) return;
      const scale = 1.8;
      const dw = img.width * scale, dh = img.height * scale;
      ctx.drawImage(img, Math.round(r.x - dw / 2), Math.round(r.y - dh / 2), dw, dh);
    }

    _drawBuoy(ctx, b) {
      const img = this.assets.get('prop_harbor_buoy');
      if (!img) return;
      const bob = Math.sin(this.world.time * 3 + b.x) * 3;
      const scale = 1.85;
      const dw = Math.round(img.width * scale), dh = Math.round(img.height * scale);
      const isExtracting = this.world.extraction.active && this.world.extraction.buoy === b;
      const nearDist = Math.hypot(this.world.player.x - b.x, this.world.player.y - b.y);

      this._drawGlow(ctx, b.x, b.y - 36 + bob, isExtracting ? 76 : 52,
        isExtracting ? 'rgba(34, 197, 94, 0.62)' : 'rgba(74, 222, 128, 0.48)',
        'rgba(34, 197, 94, 0)');
      this._drawWaterReflection(ctx, b.x, b.y + 20, isExtracting ? 38 : 26, 4,
        '#4ade80', isExtracting ? 0.62 : 0.36);
      ctx.drawImage(img, Math.round(b.x - dw / 2), Math.round(b.y - dh / 2 + bob - 14), dw, dh);

      const beamImg = this.assets.get('vfx:fx_extraction_beam');
      const beamMeta = this.assets.manifest.vfx.fx_extraction_beam;
      if (beamImg && beamMeta && (isExtracting || nearDist < 540)) {
        const frameIdx = Math.floor(this.world.time * (isExtracting ? 18 : 12)) % beamMeta.frames;
        this.world.vfx.drawOne(
          ctx, 'fx_extraction_beam', beamImg, beamMeta,
          b.x, b.y + 8, frameIdx,
          isExtracting ? 1.42 : 0.92,
          0,
          isExtracting ? 0.96 : 0.38
        );
      }

      ctx.save();
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      const txt = isExtracting ? `正在撤离回母港 · 坚守光圈中...` : `撤离点 · ${b.name} [按T撤离 8s]`;
      const tw = ctx.measureText(txt).width + 18;
      ctx.fillStyle = isExtracting ? 'rgba(12, 48, 32, 0.94)' : 'rgba(12, 26, 22, 0.88)';
      ctx.strokeStyle = isExtracting ? '#ffe57f' : '#22c55e'; ctx.lineWidth = 1.8;
      this._roundRect(ctx, b.x - tw / 2, b.y + 24, tw, 22, 5);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = isExtracting ? '#ffe57f' : '#4ade80'; ctx.textAlign = 'center';
      ctx.fillText(txt, b.x, b.y + 39);
      ctx.restore();
    }

    _drawSupplyRaft(ctx, raft) {
      const img = this.assets.get('prop_supply_raft');
      if (!img) return;
      const bob = Math.sin(this.world.time * 2.4) * 2.5;
      const near = Math.hypot(this.world.player.x - raft.x, this.world.player.y - raft.y) <= raft.radius;
      ctx.save();
      ctx.strokeStyle = near ? '#ffe57f' : 'rgba(255, 229, 127, 0.34)';
      ctx.lineWidth = near ? 3 : 2;
      ctx.setLineDash([8, 7]);
      ctx.beginPath(); ctx.ellipse(raft.x, raft.y + 8, raft.radius * 0.82, raft.radius * 0.56, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      this._drawGlow(ctx, raft.x + 14, raft.y - 26 + bob, 48, 'rgba(255, 233, 148, 0.42)', 'rgba(255, 233, 148, 0)');
      this._drawWaterReflection(ctx, raft.x + 12, raft.y + 42, 26, 4, '#ffe994', 0.36);
      const s = 1.9;
      ctx.drawImage(img, Math.round(raft.x - (img.width * s) / 2), Math.round(raft.y - (img.height * s) / 2 + bob - 8), Math.round(img.width * s), Math.round(img.height * s));
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      const txt = '🪵 荒海木筏补给驿站 [按G紧急补修]';
      const tw = ctx.measureText(txt).width + 14;
      ctx.fillStyle = 'rgba(20, 26, 46, 0.88)'; ctx.strokeStyle = '#ffe57f'; ctx.lineWidth = 1.5;
      this._roundRect(ctx, raft.x - tw / 2, raft.y + 34, tw, 20, 5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe57f'; ctx.textAlign = 'center';
      ctx.fillText(txt, raft.x, raft.y + 48);
      ctx.restore();
    }

    // 8 处《小小航海士》式藏于八海的世界发现物 / 失落遗迹渲染！
    _drawDiscovery(ctx, dc) {
      const img = this.assets.get(dc.id);
      if (!img) return;
      const found = this.world.foundDiscoveries && this.world.foundDiscoveries.has(dc.id);
      const bob = Math.sin(this.world.time * 2.1 + dc.x * 0.01) * 2;
      const pulse = 1 + Math.sin(this.world.time * 3.6 + dc.y * 0.01) * 0.12;
      const s = 2.05;
      const dw = Math.round(img.width * s), dh = Math.round(img.height * s);
      ctx.save();
      ctx.strokeStyle = found ? '#6fd17e' : '#ffe57f';
      ctx.lineWidth = found ? 2 : 3;
      ctx.setLineDash([9, 7]);
      ctx.beginPath();
      ctx.ellipse(dc.x, dc.y + 12, 84 * (found ? 1 : pulse * 0.96), 54 * (found ? 1 : pulse * 0.96), 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      this._drawGlow(ctx, dc.x, dc.y - 12 + bob, (found ? 52 : 76) * pulse, found ? 'rgba(111, 209, 126, 0.34)' : 'rgba(255, 229, 127, 0.50)', 'rgba(0,0,0,0)');
      this._drawWaterReflection(ctx, dc.x, dc.y + dh / 2 - 4, 34, 4, found ? '#7de0dc' : '#ffe57f', 0.44);
      ctx.drawImage(img, Math.round(dc.x - dw / 2), Math.round(dc.y - dh / 2 + bob - 10), dw, dh);
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      const lbl = found ? `🗿 ${dc.name} ✅` : `❓ 神秘失落遗迹（靠近发现 +${dc.reward}G!）`;
      const tw = ctx.measureText(lbl).width + 16;
      ctx.fillStyle = found ? 'rgba(14, 38, 36, 0.88)' : 'rgba(48, 28, 12, 0.92)';
      ctx.strokeStyle = found ? '#6fd17e' : '#ffe57f'; ctx.lineWidth = 1.8;
      this._roundRect(ctx, dc.x - tw / 2, dc.y + dh / 2 - 4, tw, 22, 6);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = found ? '#9fe0b0' : '#ffe57f'; ctx.textAlign = 'center';
      ctx.fillText(lbl, dc.x, dc.y + dh / 2 + 11);
      ctx.restore();
    }

    _drawGauntletBell(ctx, gb) {
      const img = this.assets.get('prop_gauntlet_bell');
      if (!img) return;
      const active = this.world.gauntlet && this.world.gauntlet.active;
      const near = Math.hypot(this.world.player.x - gb.x, this.world.player.y - gb.y) <= gb.radius;
      ctx.save();
      ctx.strokeStyle = active ? '#ff7a3b' : (near ? '#ffe57f' : 'rgba(75, 242, 216, 0.42)');
      ctx.lineWidth = active ? 3.5 : 2;
      ctx.setLineDash([10, 8]);
      ctx.beginPath();
      ctx.ellipse(gb.x, gb.y + 10, active ? 360 : gb.radius * 0.85, active ? 250 : gb.radius * 0.58, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      const pulse = 1 + Math.sin(this.world.time * 3.4) * 0.12;
      this._drawGlow(ctx, gb.x, gb.y - 16, (active ? 72 : 52) * pulse, active ? 'rgba(255, 122, 59, 0.48)' : 'rgba(255, 229, 127, 0.45)', 'rgba(0,0,0,0)');
      this._drawWaterReflection(ctx, gb.x, gb.y + 44, 34, 5, active ? '#ff8547' : '#ffe994', 0.42);
      const s = 1.95;
      ctx.drawImage(img, Math.round(gb.x - (img.width * s) / 2), Math.round(gb.y - (img.height * s) / 2 - 12), Math.round(img.width * s), Math.round(img.height * s));
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      const txt = active
        ? `⚔️ 海王试炼进行中 · 第 ${this.world.gauntlet.wave}/3 波！`
        : '🔔 海王试炼战钟碑 [靠近按G敲钟迎战!]';
      const tw = ctx.measureText(txt).width + 16;
      ctx.fillStyle = active ? 'rgba(72, 22, 18, 0.92)' : 'rgba(18, 24, 46, 0.88)';
      ctx.strokeStyle = active ? '#ff7a3b' : '#ffe57f'; ctx.lineWidth = 1.8;
      this._roundRect(ctx, gb.x - tw / 2, gb.y + 38, tw, 22, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe57f'; ctx.textAlign = 'center';
      ctx.fillText(txt, gb.x, gb.y + 53);
      ctx.restore();
    }

    _drawBazaarShip(ctx, bs) {
      const img = this.assets.get('prop_wandering_bazaar');
      if (!img) return;
      const bob = Math.sin(this.world.time * 2.6 + 1.1) * 3;
      const near = Math.hypot(this.world.player.x - bs.x, this.world.player.y - bs.y) <= bs.radius;
      const s = 1.85;
      const dw = Math.round(img.width * s), dh = Math.round(img.height * s);
      ctx.save();
      ctx.strokeStyle = near ? '#ffe57f' : 'rgba(240, 166, 212, 0.45)';
      ctx.lineWidth = near ? 3 : 2;
      ctx.setLineDash([8, 7]);
      ctx.beginPath(); ctx.ellipse(bs.x, bs.y + 14, bs.radius * 0.85, bs.radius * 0.56, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.setLineDash([]);
      this._drawGlow(ctx, bs.x, bs.y - 16 + bob, 66, 'rgba(255, 224, 130, 0.44)', 'rgba(240, 166, 212, 0)');
      this._drawWaterReflection(ctx, bs.x, bs.y + 44, 40, 5, '#f0a6d4', 0.40);
      ctx.save();
      ctx.translate(Math.round(bs.x), Math.round(bs.y - 10 + bob));
      if (bs.dir < 0) ctx.scale(-1, 1);
      ctx.drawImage(img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
      ctx.restore();

      const spImg = this.assets.get('vfx:fx_bazaar_sparkle');
      const spMeta = this.assets.manifest.vfx.fx_bazaar_sparkle;
      if (spImg && spMeta) {
        const fi = Math.floor(this.world.time * spMeta.fps) % spMeta.frames;
        this.world.vfx.drawOne(ctx, 'fx_bazaar_sparkle', spImg, spMeta, bs.x, bs.y + 8 + bob, fi, 1.35, 0, 0.95);
      }

      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      const txt = '🏮 月光猫商流动集市 [按G登船逛特惠!]';
      const tw = ctx.measureText(txt).width + 16;
      ctx.fillStyle = 'rgba(34, 18, 52, 0.92)'; ctx.strokeStyle = '#f0a6d4'; ctx.lineWidth = 1.6;
      this._roundRect(ctx, bs.x - tw / 2, bs.y + 42, tw, 22, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe57f'; ctx.textAlign = 'center';
      ctx.fillText(txt, bs.x, bs.y + 57);
      ctx.restore();
    }

    _drawTreasureSpot(ctx, ts) {
      const img = this.assets.get('prop_treasure_x');
      if (!img) return;
      const pulse = 1 + Math.sin(this.world.time * 4.5) * 0.14;
      const s = 1.95;
      const dw = Math.round(img.width * s), dh = Math.round(img.height * s);
      ctx.save();
      ctx.strokeStyle = '#ffe57f';
      ctx.lineWidth = 3;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.ellipse(ts.x, ts.y + 6, 62 * pulse, 40 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      this._drawGlow(ctx, ts.x, ts.y - 2, 58 * pulse, 'rgba(255, 229, 127, 0.48)', 'rgba(255, 94, 87, 0)');
      this._drawWaterReflection(ctx, ts.x, ts.y + 26, 30, 4, '#ffe994', 0.45);
      ctx.drawImage(img, Math.round(ts.x - dw / 2), Math.round(ts.y - dh / 2), dw, dh);
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      const txt = `❌ ${ts.name} [靠近自动掘宝!]`;
      const tw = ctx.measureText(txt).width + 16;
      ctx.fillStyle = 'rgba(54, 18, 22, 0.92)'; ctx.strokeStyle = '#ffe57f'; ctx.lineWidth = 1.8;
      this._roundRect(ctx, ts.x - tw / 2, ts.y + 32, tw, 22, 6); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#ffe57f'; ctx.textAlign = 'center';
      ctx.fillText(txt, ts.x, ts.y + 47);
      ctx.restore();
    }

    _drawWaymarker(ctx, wm) {
      const img = this.assets.get(wm.kind);
      if (!img) return;
      const bob = (wm.kind === 'prop_ghost_buoy' || wm.kind === 'prop_sea_turtle_family' || wm.kind === 'prop_ghost_lantern_boat' || wm.kind === 'prop_spice_bazaar_boat' || wm.kind === 'prop_aurora_jelly_swarm' || wm.kind === 'prop_harbor_arch_banner') ? Math.sin(this.world.time * 3 + wm.y) * 2.5 : 0;
      const tall = ['prop_mermaid_statue', 'prop_sea_shrine', 'prop_sunken_ship_arch', 'prop_octopus_idol', 'prop_polar_beacon', 'prop_royal_archway', 'prop_starlight_bell', 'prop_harbor_crane', 'prop_ice_narwhal_arch', 'prop_skull_totem_flame', 'prop_golden_compass_monument', 'prop_golden_anchor_shrine'].includes(wm.kind);
      const s = wm.kind === 'prop_royal_archway' ? 2.1 : (tall ? 1.85 : 1.75);
      if (wm.kind === 'prop_royal_archway') {
        const pulse = 1 + Math.sin(this.world.time * 3.0) * 0.1;
        this._drawGlow(ctx, wm.x - 32, wm.y - 38, 42 * pulse, 'rgba(255, 229, 127, 0.45)', 'rgba(255, 229, 127, 0)');
        this._drawGlow(ctx, wm.x + 32, wm.y - 38, 42 * pulse, 'rgba(255, 229, 127, 0.45)', 'rgba(255, 229, 127, 0)');
        this._drawWaterReflection(ctx, wm.x, wm.y + 48, 46, 5, '#ffe994', 0.42);
      } else if (wm.kind === 'prop_jelly_lantern_reef') {
        const pulse = 1 + Math.sin(this.world.time * 3.2 + wm.x) * 0.14;
        this._drawGlow(ctx, wm.x, wm.y - 18, 48 * pulse, 'rgba(242, 156, 214, 0.42)', 'rgba(75, 242, 216, 0)');
        this._drawWaterReflection(ctx, wm.x, wm.y + 28, 28, 4, '#f29cd6', 0.36);
      } else if (wm.kind === 'prop_mermaid_statue' || wm.kind === 'prop_sea_shrine') {
        const pulse = 1 + Math.sin(this.world.time * 3.1 + wm.x) * 0.1;
        this._drawGlow(ctx, wm.x + (wm.kind === 'prop_mermaid_statue' ? 12 : 0), wm.y - 36, 56 * pulse, 'rgba(255, 229, 127, 0.48)', 'rgba(255, 229, 127, 0)');
        this._drawWaterReflection(ctx, wm.x, wm.y + 42, 32, 5, '#ffe994', 0.42);
      } else if (wm.kind === 'prop_polar_beacon' || wm.kind === 'prop_sunken_ship_arch' || wm.kind === 'prop_octopus_idol') {
        const pulse = 1 + Math.sin(this.world.time * 2.8 + wm.y) * 0.12;
        this._drawGlow(ctx, wm.x, wm.y - 24, 54 * pulse, 'rgba(75, 242, 216, 0.44)', 'rgba(75, 242, 216, 0)');
        this._drawWaterReflection(ctx, wm.x, wm.y + 40, 32, 4, '#4bf2d8', 0.40);
      } else if (wm.glow === 'warm') this._drawGlow(ctx, wm.x, wm.y - 34, 42, 'rgba(255, 233, 148, 0.36)', 'rgba(255, 233, 148, 0)');
      else this._drawGlow(ctx, wm.x + 8, wm.y - 18 + bob, 36, 'rgba(75, 242, 216, 0.38)', 'rgba(75, 242, 216, 0)');
      ctx.drawImage(img, Math.round(wm.x - (img.width * s) / 2), Math.round(wm.y - (img.height * s) / 2 + bob - 10), Math.round(img.width * s), Math.round(img.height * s));
      ctx.save();
      ctx.font = 'bold 10.5px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = wm.glow === 'cyan' ? '#7de0dc' : '#ffe57f';
      ctx.fillText(wm.label, wm.x, wm.y + (tall ? 48 : 34));
      ctx.restore();
    }

    _drawWonder(ctx, wd) {
      const img = this.assets.get(wd.id);
      if (!img) return;
      const bob = Math.sin(this.world.time * 2.2 + wd.homeX) * (wd.drift ? 3.5 : 1.5);
      const ready = wd.cd <= 0;
      const s = 1.9;
      const dw = Math.round(img.width * s), dh = Math.round(img.height * s);
      const colMap = {
        emerald: ['#6fd17e', 'rgba(111, 209, 126, 0.42)'],
        pink:    ['#f0a6d4', 'rgba(240, 166, 212, 0.42)'],
        gold:    ['#ffe57f', 'rgba(255, 229, 127, 0.48)'],
        cyan:    ['#4bf2d8', 'rgba(75, 242, 216, 0.46)'],
        magma:   ['#ff944d', 'rgba(255, 148, 77, 0.46)'],
      };
      const [hexCol, rgbaCore] = colMap[wd.glow] || ['#ffe57f', 'rgba(255, 229, 127, 0.4)'];
      ctx.save();
      ctx.strokeStyle = ready ? hexCol : 'rgba(160, 185, 215, 0.25)';
      ctx.lineWidth = ready ? 2.5 : 1.5;
      ctx.setLineDash([8, 8]);
      ctx.beginPath();
      ctx.ellipse(wd.x, wd.y + 12, wd.radius * 0.78, wd.radius * 0.52, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      if (ready) {
        const pulse = 1 + Math.sin(this.world.time * 3.2 + wd.homeY) * 0.1;
        this._drawGlow(ctx, wd.x, wd.y - 12 + bob, 64 * pulse, rgbaCore, 'rgba(0,0,0,0)');
        this._drawWaterReflection(ctx, wd.x, wd.y + dh / 2 - 4, 30, 4, hexCol, 0.38);
      }
      ctx.drawImage(img, Math.round(wd.x - dw / 2), Math.round(wd.y - dh / 2 + bob - 8), dw, dh);
      ctx.font = 'bold 11.5px "Microsoft YaHei", sans-serif';
      const lbl = ready ? `${wd.name} [游近触发!]` : `${wd.name} (${Math.ceil(wd.cd)}s)`;
      const tw = ctx.measureText(lbl).width + 14;
      ctx.fillStyle = 'rgba(16, 22, 42, 0.86)';
      ctx.strokeStyle = ready ? hexCol : '#4a5f8a';
      ctx.lineWidth = 1.5;
      this._roundRect(ctx, wd.x - tw / 2, wd.y + dh / 2 - 2, tw, 20, 5);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = ready ? '#fff8e4' : '#9eb3d6';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, wd.x, wd.y + dh / 2 + 12);
      ctx.restore();
    }

    _drawLanterns(ctx, lt) {
      const img = this.assets.get('prop_floating_lanterns');
      if (!img) return;
      const bob = Math.sin(this.world.time * 2.1 + lt.phase) * 2;
      const ph = this.world.getTimePhase();
      const glowMult = ph >= 0.72 ? 1.5 : (ph >= 0.45 ? 1.25 : 0.85);
      const s = 1.45;
      this._drawGlow(ctx, lt.x, lt.y - 4 + bob, 36 * glowMult, 'rgba(255, 224, 130, 0.42)', 'rgba(255, 224, 130, 0)');
      this._drawWaterReflection(ctx, lt.x, lt.y + 18, 22, 4, '#ffe994', 0.28 * glowMult);
      ctx.drawImage(img, Math.round(lt.x - (img.width * s) / 2), Math.round(lt.y - (img.height * s) / 2 + bob), Math.round(img.width * s), Math.round(img.height * s));
    }

    _drawTug(ctx, tg) {
      const img = this.assets.get('prop_harbor_tug');
      if (!img) return;
      const bob = Math.sin(this.world.time * 3.4 + tg.cx) * 2;
      const s = 1.4;
      const dw = Math.round(img.width * s), dh = Math.round(img.height * s);
      this._drawGlow(ctx, tg.x + tg.dir * 12, tg.y - 2 + bob, 26, 'rgba(255, 233, 148, 0.34)', 'rgba(255, 233, 148, 0)');
      ctx.save();
      ctx.translate(Math.round(tg.x), Math.round(tg.y + bob));
      if (tg.dir < 0) ctx.scale(-1, 1);
      ctx.drawImage(img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
      ctx.restore();
    }

    _drawRegatta(ctx, rg) {
      const img = this.assets.get('prop_regatta_boat');
      if (!img) return;
      const bob = Math.sin(this.world.time * 3.8 + rg.cx) * 2;
      const s = 1.45;
      const dw = Math.round(img.width * s), dh = Math.round(img.height * s);
      ctx.save();
      ctx.translate(Math.round(rg.x), Math.round(rg.y + bob));
      if (rg.dir < 0) ctx.scale(-1, 1);
      ctx.drawImage(img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
      ctx.restore();
    }

    _drawFort(ctx, ft) {
      const img = this.assets.get('fort_pirate_bastion');
      if (!img) return;
      const s = 1.95;
      const dw = Math.round(img.width * s), dh = Math.round(img.height * s);
      if (ft.dead) {
        ctx.save();
        ctx.globalAlpha = 0.35;
        ctx.drawImage(img, Math.round(ft.x - dw / 2), Math.round(ft.y - dh / 2 - 8), dw, dh);
        ctx.globalAlpha = 1;
        ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center'; ctx.fillStyle = '#9eb3d6';
        ctx.fillText(`🏚️ 废墟重建中 (${Math.ceil(ft.respawnTimer)}s)`, ft.x, ft.y + 42);
        ctx.restore();
        return;
      }
      this._drawGlow(ctx, ft.x, ft.y - 2, 54, 'rgba(255, 220, 115, 0.35)', 'rgba(255, 220, 115, 0)');
      this._drawWaterReflection(ctx, ft.x, ft.y + dh / 2 - 6, 36, 4, '#ffe57f', 0.36);
      ctx.save();
      if (ft.hitFlash > 0) ctx.filter = 'brightness(2.0)';
      ctx.drawImage(img, Math.round(ft.x - dw / 2), Math.round(ft.y - dh / 2 - 8), dw, dh);
      ctx.restore();

      const bw = 96, bh = 8;
      const bx = Math.round(ft.x - bw / 2), by = Math.round(ft.y - dh / 2 - 14);
      ctx.fillStyle = '#161426'; ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
      ctx.fillStyle = '#ff7066'; ctx.fillRect(bx, by, Math.round(bw * Math.max(0, ft.hp / ft.maxHp)), bh);
      ctx.font = 'bold 12px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center'; ctx.fillStyle = '#ffe57f';
      ctx.fillText(`🏰 ${ft.name} (${Math.ceil(ft.hp)})`, ft.x, by - 5);
    }

    _drawLoot(ctx, lt) {
      const bob = Math.sin(this.world.time * 3.6 + lt.phase) * 3;
      // 传奇宝物自带 PixelFX 光柱信标！
      if (lt.isLegendary) {
        const bImg = this.assets.get('vfx:fx_loot_beacon');
        const bMeta = this.assets.manifest.vfx.fx_loot_beacon;
        if (bImg && bMeta) {
          this.world.vfx.drawOne(ctx, 'fx_loot_beacon', bImg, bMeta, lt.x, lt.y + 8, Math.floor((this.world.time * 14 + lt.phase * 5) % bMeta.frames), 0.72, 0, 0.85);
        }
      }
      const isMythic = ['good_royal_crown', 'good_chalice', 'good_siren_harp', 'good_cat_idol', 'good_whale_crystal', 'good_phoenix_feather', 'good_mermaid_tear'].includes(lt.itemId);
      const useVault = lt.isVault || lt.itemId === 'good_chest';
      const img = this.assets.get(isMythic ? 'prop_cursed_coffer' : (useVault ? 'prop_treasure_vault' : 'prop_loot_cluster'));
      if (img) {
        const scale = useVault ? 1.5 : (lt.isLegendary ? 1.75 : 1.35);
        ctx.drawImage(img, Math.round(lt.x - (img.width * scale) / 2), Math.round(lt.y - (img.height * scale) / 2 + bob), img.width * scale, img.height * scale);
      }
      const meta = this.assets.getItemMeta(lt.itemId);
      if (meta) {
        ctx.save();
        ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = lt.isLegendary ? '#ffe57f' : '#dffcf8';
        ctx.fillText(meta.name, lt.x, lt.y - 22 + bob);
        ctx.restore();
      }
    }

    _drawBottle(ctx, bt) {
      const img = this.assets.get('prop_message_bottle');
      const bob = Math.sin(bt.phase) * 3;
      ctx.save();
      ctx.strokeStyle = 'rgba(75, 242, 216, 0.48)';
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(bt.x, bt.y + 8, 16 + Math.sin(bt.phase) * 3, 7, 0, 0, Math.PI * 2); ctx.stroke();
      if (img) ctx.drawImage(img, Math.round(bt.x - 16), Math.round(bt.y - 16 + bob), 32, 32);
      ctx.font = 'bold 10.5px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center'; ctx.fillStyle = '#7de0dc';
      ctx.fillText('🍾 奇遇漂流瓶', bt.x, bt.y - 20 + bob);
      ctx.restore();
    }

    _drawParticles(ctx) {
      for (const pt of this.world.particles) {
        const a = Math.max(0, 1 - pt.age / pt.life);
        ctx.globalAlpha = a;
        ctx.fillStyle = pt.color;
        ctx.fillRect(Math.round(pt.x), Math.round(pt.y), Math.round(pt.size), Math.round(pt.size));
      }
      ctx.globalAlpha = 1;
    }

    _drawMine(ctx, m) {
      const img = this.assets.get('prop_barrel_mine');
      const bob = Math.sin(this.world.time * 4.5 + m.x) * 2;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 110, 80, 0.45)';
      ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(m.x, m.y, m.radius, 0, Math.PI * 2); ctx.stroke();
      if (img) ctx.drawImage(img, Math.round(m.x - 18), Math.round(m.y - 18 + bob), 36, 36);
      ctx.restore();
    }

    _drawShip(ctx, ent, isPlayer) {
      const shipId = isPlayer ? this.world.shipId : ent.shipId;
      const spd = isPlayer ? ent.speed : Math.hypot(ent.vx || 0, ent.vy || 0);

      // 1. 自研 PixelFX V 形海浪船尾迹（sea_ship_wake）！
      if (spd > 20) {
        const wakeImg = this.assets.get('vfx:sea_ship_wake');
        const wakeMeta = this.assets.manifest.vfx.sea_ship_wake;
        if (wakeImg && wakeMeta) {
          const backX = ent.x - Math.cos(ent.angle) * 26;
          const backY = ent.y - Math.sin(ent.angle) * 22 + 12;
          this.world.vfx.drawOne(ctx, 'sea_ship_wake', wakeImg, wakeMeta, backX, backY, Math.floor(ent.wakePhase) % wakeMeta.frames, 0.85, ent.angle, 0.78);
        }
      }

      // 2. 水面柔和椭圆倒影
      ctx.fillStyle = 'rgba(10, 20, 38, 0.34)';
      ctx.beginPath();
      ctx.ellipse(ent.x, ent.y + 18, 36, 15, 0, 0, Math.PI * 2);
      ctx.fill();

      // 3. 8 方向真像素精灵（自带轻盈海浪起伏！）
      const sp = this.assets.getShipSpriteForAngle(shipId, ent.angle);
      const bob = Math.sin(this.world.time * 3.2 + (isPlayer ? 0 : ent.x * 0.02)) * 2.5;
      if (sp.img) {
        const scale = 1.45;
        const dw = Math.round(sp.img.width * scale);
        const dh = Math.round(sp.img.height * scale);
        const rx = isPlayer ? (ent.recoilX || 0) : 0;
        const ry = isPlayer ? (ent.recoilY || 0) : 0;
        ctx.save();
        ctx.translate(Math.round(ent.x + rx), Math.round(ent.y - 8 + bob + ry));
        if (sp.flipX) ctx.scale(-1, 1);
        if (ent.hitFlash > 0) ctx.filter = 'brightness(2.1)';
        ctx.drawImage(sp.img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
        ctx.restore();

        // 幽灵舰与玩家船尾微弱暖/青灯晕（风暴区氛围拉满！）
        if (shipId === 'ship_ghost') {
          this._drawGlow(ctx, ent.x, ent.y - 10, 48, 'rgba(75, 242, 216, 0.25)', 'rgba(75, 242, 216, 0)');
        } else if (isPlayer && G.getZoneAt(ent.x, ent.y) === 'core_5') {
          this._drawGlow(ctx, ent.x, ent.y - 10, 56, 'rgba(255, 233, 148, 0.22)', 'rgba(255, 233, 148, 0)');
        }

        // 玩家顺风疾驰 (Space) 或顺风洋流疾航时的轻盈动态速度线！（手感爽感倍增！）
        if (isPlayer && (ent.dashTimer > 0 || ent.inCurrent || this.world.turtleBlessTimer > 0)) {
          const isDash = ent.dashTimer > 0;
          const bx = -Math.cos(ent.angle), by = -Math.sin(ent.angle);
          const px = -by, py = bx;
          ctx.save();
          ctx.strokeStyle = isDash ? 'rgba(255, 229, 127, 0.65)' : (this.world.turtleBlessTimer > 0 ? 'rgba(111, 209, 126, 0.58)' : 'rgba(125, 224, 220, 0.5)');
          ctx.lineWidth = isDash ? 2.5 : 2;
          for (const side of [-1, 1]) {
            const len = isDash ? 34 : 22;
            const ox = ent.x + px * side * 24 + bx * 6;
            const oy = ent.y + py * side * 16 + by * 6;
            ctx.beginPath();
            ctx.moveTo(ox, oy);
            ctx.lineTo(ox + bx * len, oy + by * len);
            ctx.stroke();
          }
          ctx.restore();
        }
        // 海神碑雷霆附魔光环 (+35% 炮火伤害)
        if (isPlayer && this.world.obeliskBuffTimer > 0) {
          this._drawGlow(ctx, ent.x, ent.y - 6, 48, 'rgba(75, 242, 216, 0.34)', 'rgba(75, 242, 216, 0)');
        }
        // 玩家船桅实时飘扬的战术像素旗帜徽章 + 伴航宠物伙伴！
        if (isPlayer && this.world.flagId) {
          const flImg = this.assets.get(this.world.flagId);
          if (flImg) {
            const waveY = Math.sin(this.world.time * 7.5) * 1.5;
            const fs = 0.92;
            ctx.drawImage(flImg, Math.round(ent.x - 4 + (ent.recoilX || 0)), Math.round(ent.y - dh * 0.56 - 10 + bob + waveY + (ent.recoilY || 0)), Math.round(flImg.width * fs), Math.round(flImg.height * fs));
          }
        }
        // 玩家船首实时安装的传奇船首像徽章（黄金狮王 / 碧海人鱼 / 深海海妖）！
        if (isPlayer && this.world.figureheadId) {
          const figImg = this.assets.get(this.world.figureheadId);
          if (figImg) {
            const bowX = ent.x + Math.cos(ent.angle) * 28 + (ent.recoilX || 0);
            const bowY = ent.y + Math.sin(ent.angle) * 16 - 5 + bob + (ent.recoilY || 0);
            const fgs = 0.64;
            this._drawGlow(ctx, bowX, bowY, 18, 'rgba(255, 229, 127, 0.36)', 'rgba(255, 229, 127, 0)');
            ctx.drawImage(figImg, Math.round(bowX - (figImg.width * fgs) / 2), Math.round(bowY - (figImg.height * fgs) / 2), Math.round(figImg.width * fgs), Math.round(figImg.height * fgs));
          }
        }
        if (isPlayer && this.world.petId) {
          const petImg = this.assets.get(this.world.petId);
          if (petImg) {
            const t = this.world.time;
            const px = ent.x + Math.cos(t * 2.1) * 44;
            const isDragon = this.world.petId === 'pet_seadragon';
            const py = ent.y + (isDragon ? 22 + Math.sin(t * 3.5) * 6 : -38 + Math.sin(t * 3.2) * 10);
            const ps = 1.25;
            // 飞行/悬浮宠物水面柔影 + 海龙宝宝水花微环，增强 45° 立体层次感！
            if (!isDragon) {
              ctx.fillStyle = 'rgba(8, 18, 36, 0.30)';
              ctx.beginPath(); ctx.ellipse(px, ent.y + 8, 11, 5, 0, 0, Math.PI * 2); ctx.fill();
            } else {
              ctx.strokeStyle = 'rgba(125, 224, 220, 0.45)'; ctx.lineWidth = 1.5;
              ctx.beginPath(); ctx.ellipse(px, py + 11, 14 + Math.sin(t * 5) * 2, 6, 0, 0, Math.PI * 2); ctx.stroke();
            }
            if (this.world.petId === 'pet_ghostcat') this._drawGlow(ctx, px + 10, py, 24, 'rgba(255, 224, 130, 0.42)', 'rgba(255, 224, 130, 0)');
            ctx.drawImage(petImg, Math.round(px - (petImg.width * ps) / 2), Math.round(py - (petImg.height * ps) / 2), Math.round(petImg.width * ps), Math.round(petImg.height * ps));
          }
        }
        // 敌舰即将齐射前 0.35s 炮口金红闪光预警（方便老船长精准按 Space 走位躲炮！）
        if (!isPlayer && ent.alerted && ent.fireCd > 0 && ent.fireCd < 0.35) {
          const gPulse = (0.35 - ent.fireCd) / 0.35;
          ctx.save();
          ctx.fillStyle = '#fffcf0';
          ctx.strokeStyle = '#ff5e57';
          ctx.lineWidth = 2;
          const gx = Math.round(ent.x), gy = Math.round(ent.y - 22 + bob);
          const rr = 3 + gPulse * 5;
          ctx.beginPath();
          ctx.moveTo(gx, gy - rr); ctx.lineTo(gx + rr * 0.4, gy - rr * 0.4); ctx.lineTo(gx + rr, gy);
          ctx.lineTo(gx + rr * 0.4, gy + rr * 0.4); ctx.lineTo(gx, gy + rr); ctx.lineTo(gx - rr * 0.4, gy + rr * 0.4);
          ctx.lineTo(gx - rr, gy); ctx.lineTo(gx - rr * 0.4, gy - rr * 0.4); ctx.closePath();
          ctx.fill(); ctx.stroke();
          ctx.restore();
        }
      }

      // 4. 船体残血或起火（含玩家希腊火灼烧！）时渲染 PixelFX 甲板烈焰！
      if ((ent.burnTimer > 0) || ent.hp < ent.maxHp * 0.35) {
        const fImg = this.assets.get('vfx:fx_ship_fire');
        const fMeta = this.assets.manifest.vfx.fx_ship_fire;
        if (fImg && fMeta) {
          this.world.vfx.drawOne(ctx, 'fx_ship_fire', fImg, fMeta, ent.x, ent.y - 12, Math.floor(this.world.time * 24) % fMeta.frames, 0.65, 0, 0.9);
        }
      }

      // 5. 紧凑像素血条、船只护甲等级徽章 ([1级甲]~[6级甲]) 与实装武器弹药铭牌！
      const tierColors = { 1: '#cbd5e1', 2: '#4ade80', 3: '#38bdf8', 4: '#c084fc', 5: '#facc15', 6: '#ff4757' };
      if (!isPlayer) {
        const bw = 54, bh = 6;
        const bx = Math.round(ent.x - bw / 2), by = Math.round(ent.y - 54);
        ctx.fillStyle = '#161426';
        ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
        const ratio = Math.max(0, ent.hp / ent.maxHp);
        ctx.fillStyle = ent.faction === 'neutral' ? '#5ca1e6' : '#ff5e57';
        ctx.fillRect(bx, by, Math.round(bw * ratio), bh);

        const aTier = ent.armorTier || 2;
        ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = tierColors[aTier] || '#ffd2c9';
        ctx.fillText(`[${aTier}级甲] ${ent.name}`, ent.x, by - 4);

        if (ent.weaponLabel) {
          const ad = G.AMMO_TYPES && G.AMMO_TYPES[ent.ammoId];
          ctx.font = 'bold 9.5px "Microsoft YaHei", sans-serif';
          ctx.fillStyle = (ad && ad.color) || '#cbd5e1';
          ctx.fillText(`[${ent.weaponLabel}]`, ent.x, by - 16);
        }
      } else {
        const bw = 58, bh = 6;
        const bx = Math.round(ent.x - bw / 2), by = Math.round(ent.y - 56);
        const sMeta = this.assets.getShipMeta(this.world.shipId);
        const pTier = (sMeta && sMeta.armorTier) || Math.round((sMeta && sMeta.tier) || 2);
        if (ent.hp < ent.maxHp) {
          ctx.fillStyle = '#161426';
          ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
          ctx.fillStyle = '#5ee389';
          ctx.fillRect(bx, by, Math.round(bw * Math.max(0, ent.hp / ent.maxHp)), bh);
        }
        if ((ent.shield || 0) > 0 && (ent.maxShield || 0) > 0) {
          const sy = by - 8;
          ctx.fillStyle = '#161426';
          ctx.fillRect(bx - 1, sy - 1, bw + 2, 5);
          ctx.fillStyle = '#4bf2d8';
          ctx.fillRect(bx, sy, Math.round(bw * Math.max(0, ent.shield / ent.maxShield)), 3);
        }
        // 玩家战船等级铭牌 + 读条打维修包实时进度条！
        ctx.font = 'bold 10.5px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.fillStyle = tierColors[pTier] || '#4ade80';
        ctx.fillText(`[${pTier}级船]`, ent.x, by - ((ent.shield || 0) > 0 ? 12 : 4));

        const rc = this.world.repairChannel;
        if (rc) {
          const ry = by - 24;
          const pct = Math.max(0, Math.min(1, rc.healedSoFar / Math.max(1, rc.plannedHeal || 1)));
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(bx - 4, ry - 1, bw + 8, 7);
          ctx.fillStyle = rc.kitColor || '#4ade80';
          ctx.fillRect(bx - 3, ry, Math.round((bw + 6) * pct), 5);
          ctx.font = 'bold 9.5px "Microsoft YaHei", sans-serif';
          ctx.fillStyle = rc.kitColor || '#4ade80';
          ctx.fillText(`🔧 ${rc.kitShort} ${rc.healPerSec}/s`, ent.x, ry - 4);
        }
      }
    }

    _drawEscort(ctx, esc) {
      const spd = Math.hypot(esc.vx || 0, esc.vy || 0);
      if (spd > 18) {
        const wakeImg = this.assets.get('vfx:sea_ship_wake');
        const wakeMeta = this.assets.manifest.vfx.sea_ship_wake;
        if (wakeImg && wakeMeta) {
          const backX = esc.x - Math.cos(esc.angle) * 22;
          const backY = esc.y - Math.sin(esc.angle) * 18 + 10;
          this.world.vfx.drawOne(ctx, 'sea_ship_wake', wakeImg, wakeMeta, backX, backY, Math.floor(esc.wakePhase) % wakeMeta.frames, 0.72, esc.angle, 0.72);
        }
      }
      ctx.fillStyle = 'rgba(10, 20, 38, 0.30)';
      ctx.beginPath(); ctx.ellipse(esc.x, esc.y + 15, 29, 12, 0, 0, Math.PI * 2); ctx.fill();

      const sp = this.assets.getShipSpriteForAngle(esc.shipId, esc.angle);
      const bob = Math.sin(this.world.time * 3.4 + esc.side * 1.8) * 2.2;
      if (sp.img) {
        const scale = 1.24;
        const dw = Math.round(sp.img.width * scale), dh = Math.round(sp.img.height * scale);
        ctx.save();
        ctx.translate(Math.round(esc.x), Math.round(esc.y - 6 + bob));
        if (sp.flipX) ctx.scale(-1, 1);
        if (esc.hitFlash > 0) ctx.filter = 'brightness(2.0)';
        ctx.drawImage(sp.img, Math.round(-dw / 2), Math.round(-dh / 2), dw, dh);
        ctx.restore();

        if (this.world.flagId) {
          const flImg = this.assets.get(this.world.flagId);
          if (flImg) {
            const fs = 0.72;
            ctx.drawImage(flImg, Math.round(esc.x - 3), Math.round(esc.y - dh * 0.56 - 8 + bob), Math.round(flImg.width * fs), Math.round(flImg.height * fs));
          }
        }
      }

      const bw = 46, bh = 5;
      const bx = Math.round(esc.x - bw / 2), by = Math.round(esc.y - 46);
      ctx.fillStyle = '#161426'; ctx.fillRect(bx - 1, by - 1, bw + 2, bh + 2);
      ctx.fillStyle = '#4bf2d8'; ctx.fillRect(bx, by, Math.round(bw * Math.max(0, esc.hp / esc.maxHp)), bh);
      ctx.font = 'bold 10.5px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center'; ctx.fillStyle = '#7de0dc';
      ctx.fillText(`⚓ ${esc.name.split(' ')[0]}`, esc.x, by - 4);
    }

    _drawBoss(ctx, b) {
      const img = this.assets.get(b.id);
      if (!img) return;
      const bob = Math.sin(b.phase * 1.4) * 5;
      const scale = 2.0;
      const dw = Math.round(img.width * scale), dh = Math.round(img.height * scale);
      if (b.enraged) {
        const pulse = 1 + Math.sin(this.world.time * 7.5) * 0.14;
        this._drawGlow(ctx, b.x, b.y + bob, 92 * pulse, 'rgba(255, 68, 92, 0.42)', 'rgba(255, 68, 92, 0)');
        this._drawGlow(ctx, b.x, b.y + bob, 56 * pulse, 'rgba(75, 242, 216, 0.32)', 'rgba(75, 242, 216, 0)');
      }
      ctx.save();
      if (b.hitFlash > 0) ctx.filter = 'brightness(2.0)';
      ctx.drawImage(img, Math.round(b.x - dw / 2), Math.round(b.y - dh / 2 + bob), dw, dh);
      ctx.restore();

      if (b.burnTimer > 0) {
        const fImg = this.assets.get('vfx:fx_ship_fire');
        const fMeta = this.assets.manifest.vfx.fx_ship_fire;
        if (fImg && fMeta) {
          this.world.vfx.drawOne(ctx, 'fx_ship_fire', fImg, fMeta, b.x, b.y - 16, Math.floor(this.world.time * 24) % fMeta.frames, 0.9, 0, 0.92);
        }
      }

      // Boss 专属宽血条
      const bw = 110, bh = 9;
      const bx = Math.round(b.x - bw / 2), by = Math.round(b.y - dh / 2 - 14);
      ctx.fillStyle = '#161426'; ctx.fillRect(bx - 2, by - 2, bw + 4, bh + 4);
      ctx.fillStyle = b.enraged ? '#ff2a55' : '#ff4d6d'; ctx.fillRect(bx, by, Math.round(bw * Math.max(0, b.hp / b.maxHp)), bh);
      ctx.font = 'bold 13px "Microsoft YaHei", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = b.enraged ? '#ff8575' : '#ffe57f';
      ctx.fillText(b.enraged ? `🔥 ${b.name} [狂暴!] (${Math.ceil(b.hp)})` : `👑 ${b.name} (${Math.ceil(b.hp)})`, b.x, by - 6);
    }

    _drawProjectiles(ctx) {
      for (const pr of this.world.projectiles) {
        if (pr.kind === 'mortar') {
          // 落点红色警戒圈 + 高抛发光火球！
          ctx.save();
          ctx.strokeStyle = 'rgba(255, 110, 70, 0.72)';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.arc(pr.tx, pr.ty, pr.aoe * 0.45, 0, Math.PI * 2); ctx.stroke();
          const mImg = this.assets.get('vfx:fx_mortar_fireball');
          const mMeta = this.assets.manifest.vfx.fx_mortar_fireball;
          if (mImg && mMeta) {
            this.world.vfx.drawOne(ctx, 'fx_mortar_fireball', mImg, mMeta, pr.x, pr.y - pr.z, Math.floor(this.world.time * 24) % mMeta.frames, 0.65, 0, 1);
          } else {
            ctx.fillStyle = '#ff7a3b'; ctx.beginPath(); ctx.arc(pr.x, pr.y - pr.z, 9, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
          continue;
        }

        // 炮弹/龙炎/冰锥/鬼火丝滑像素拖尾（提升海战弹道可读性与打击爽感！）
        if (pr.trail && pr.trail.length >= 2) {
          ctx.save();
          const tCol = pr.kind === 'soul_bolt' ? '#c58cff'
            : (pr.kind === 'trident_bolt' ? '#4bf2d8'
            : (pr.kind === 'flame_bolt' ? '#ff7a3b'
            : (pr.kind === 'frost_shard' ? '#7de0dc'
            : (pr.kind === 'ghost_orb' ? '#4bf2d8'
            : (pr.from === 'player' ? '#ffe57f' : '#ff6b6b')))));
          for (let ti = 0; ti < pr.trail.length; ti++) {
            const [tx, ty] = pr.trail[ti];
            const frac = (ti + 1) / (pr.trail.length + 1);
            ctx.globalAlpha = frac * 0.48;
            ctx.fillStyle = tCol;
            const sz = Math.max(2, Math.round(pr.radius * frac));
            ctx.fillRect(Math.round(tx - sz / 2), Math.round(ty - sz / 2), sz, sz);
          }
          ctx.restore();
        }

        if (pr.kind === 'ghost_orb') {
          const gImg = this.assets.get('vfx:fx_ghost_fireball');
          const gMeta = this.assets.manifest.vfx.fx_ghost_fireball;
          if (gImg && gMeta) {
            this.world.vfx.drawOne(ctx, 'fx_ghost_fireball', gImg, gMeta, pr.x, pr.y, Math.floor(this.world.time * 24) % gMeta.frames, 0.55, pr.angle, 1);
            continue;
          }
        }

        if (pr.kind === 'soul_bolt') {
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(pr.angle);
          ctx.fillStyle = 'rgba(138, 91, 214, 0.45)';
          ctx.beginPath(); ctx.ellipse(0, 0, 20, 10, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#4bf2d8';
          ctx.strokeStyle = '#161426'; ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(15, 0); ctx.lineTo(-2, -7); ctx.lineTo(-14, 0); ctx.lineTo(-2, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#fffcf0';
          ctx.fillRect(-3, -2, 10, 4);
          ctx.restore();
          continue;
        }

        if (pr.kind === 'trident_bolt') {
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(pr.angle);
          ctx.fillStyle = 'rgba(75, 242, 216, 0.40)';
          ctx.beginPath(); ctx.ellipse(0, 0, 22, 9, 0, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = '#4bf2d8'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(14, 0); ctx.stroke();
          ctx.fillStyle = '#ffe57f';
          ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(5, -7); ctx.lineTo(8, 0); ctx.lineTo(5, 7); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#fffcf0';
          ctx.fillRect(-6, -1.5, 18, 3);
          ctx.restore();
          continue;
        }

        if (pr.kind === 'flame_bolt') {
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(pr.angle);
          ctx.fillStyle = 'rgba(255, 108, 42, 0.42)';
          ctx.beginPath(); ctx.ellipse(0, 0, 22, 11, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#ff6b2b';
          ctx.beginPath(); ctx.moveTo(16, 0); ctx.lineTo(-4, -8); ctx.lineTo(-16, 0); ctx.lineTo(-4, 8); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#ffe57f';
          ctx.beginPath(); ctx.moveTo(11, 0); ctx.lineTo(-3, -4.5); ctx.lineTo(-9, 0); ctx.lineTo(-3, 4.5); ctx.closePath(); ctx.fill();
          ctx.fillStyle = '#fffcf0';
          ctx.fillRect(-1, -2, 8, 4);
          ctx.restore();
          continue;
        }

        if (pr.kind === 'frost_shard') {
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(pr.angle);
          ctx.fillStyle = 'rgba(75, 242, 216, 0.35)';
          ctx.beginPath(); ctx.ellipse(0, 0, 18, 8, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#4bf2d8';
          ctx.strokeStyle = '#161426'; ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(15, 0); ctx.lineTo(-2, -6); ctx.lineTo(-12, 0); ctx.lineTo(-2, 6);
          ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#fffcf0';
          ctx.fillRect(-3, -2, 10, 4);
          ctx.restore();
          continue;
        }

        if (pr.kind === 'harpoon') {
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(pr.angle);
          ctx.strokeStyle = '#dffcf8'; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(10, 0); ctx.stroke();
          ctx.fillStyle = '#7de0dc';
          ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(4, -6); ctx.lineTo(4, 6); ctx.closePath(); ctx.fill();
          ctx.restore();
          continue;
        }

        if (pr.kind === 'chain_shot') {
          // 旋转铁链双球破帆弹！
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(this.world.time * 16 + (pr.angle || 0));
          ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(8, 0); ctx.stroke();
          for (const ox of [-8, 8]) {
            ctx.fillStyle = '#161426';
            ctx.beginPath(); ctx.arc(ox, 0, 5.5, 0, Math.PI * 2); ctx.fill();
            ctx.fillStyle = pr.from === 'player' ? '#4ade80' : '#ff7b72';
            ctx.beginPath(); ctx.arc(ox - 1, -1, 2.8, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
          continue;
        }

        if (pr.kind === 'carronade_shot') {
          // 重型短管臼炮蓝钢巨弹！
          ctx.save();
          ctx.fillStyle = pr.from === 'player' ? 'rgba(56, 189, 248, 0.38)' : 'rgba(255, 92, 70, 0.42)';
          ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.radius + 6, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#161426';
          ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = pr.from === 'player' ? '#38bdf8' : '#ff6b57';
          ctx.beginPath(); ctx.arc(pr.x - 2, pr.y - 2, pr.radius * 0.62, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#fffcf0';
          ctx.fillRect(Math.round(pr.x - 4), Math.round(pr.y - 4), 3, 3);
          ctx.restore();
          continue;
        }

        if (pr.kind === 'culverin_shot') {
          // 长管蛇炮高速长铁弹
          ctx.save();
          ctx.translate(pr.x, pr.y);
          ctx.rotate(pr.angle);
          ctx.fillStyle = pr.from === 'player' ? 'rgba(74, 222, 128, 0.35)' : 'rgba(255, 100, 80, 0.35)';
          ctx.beginPath(); ctx.ellipse(-2, 0, 14, 5, 0, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = '#161426';
          ctx.fillRect(-7, -3.5, 15, 7);
          ctx.fillStyle = pr.from === 'player' ? '#86efac' : '#ff8c7a';
          ctx.fillRect(-5, -2, 11, 4);
          ctx.restore();
          continue;
        }

        if (pr.kind === 'swivel_shot' || pr.kind === 'musket_shot') {
          // 白装回旋小炮 / 燧发齐射轻弹丸
          ctx.save();
          ctx.fillStyle = '#161426';
          ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.radius + 1, 0, Math.PI * 2); ctx.fill();
          ctx.fillStyle = pr.kind === 'musket_shot' ? (pr.from === 'player' ? '#ffe57f' : '#ff9f6b') : (pr.from === 'player' ? '#e2e8f0' : '#ff7b72');
          ctx.beginPath(); ctx.arc(pr.x - 1, pr.y - 1, pr.radius * 0.65, 0, Math.PI * 2); ctx.fill();
          ctx.restore();
          continue;
        }

        // 醒目高对比度大号发光炮弹（手感超清晰！）
        ctx.save();
        ctx.fillStyle = pr.from === 'player' ? 'rgba(255, 215, 90, 0.32)' : 'rgba(255, 80, 70, 0.35)';
        ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.radius + 5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#161426';
        ctx.beginPath(); ctx.arc(pr.x, pr.y, pr.radius, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = pr.from === 'player' ? '#ffe57f' : '#ff6b6b';
        ctx.beginPath(); ctx.arc(pr.x - 2, pr.y - 2, pr.radius * 0.58, 0, Math.PI * 2); ctx.fill();
        ctx.restore();
      }

      // 海神三叉戟连锁电弧瞬时折线绘制！
      for (const arc of (this.world.lightningArcs || [])) {
        const a = Math.max(0, 1 - arc.age / arc.life);
        ctx.save();
        ctx.globalAlpha = a;
        const segs = 5;
        const dx = arc.x2 - arc.x1, dy = arc.y2 - arc.y1;
        const len = Math.max(1, Math.hypot(dx, dy));
        const px = -dy / len, py = dx / len;
        const pts = [[arc.x1, arc.y1]];
        for (let s = 1; s < segs; s++) {
          const f = s / segs;
          const jit = Math.sin(this.world.time * 55 + s * 4.3 + arc.x1) * 14;
          pts.push([arc.x1 + dx * f + px * jit, arc.y1 + dy * f + py * jit]);
        }
        pts.push([arc.x2, arc.y2]);
        ctx.strokeStyle = '#4bf2d8'; ctx.lineWidth = 5;
        ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
        ctx.strokeStyle = '#fffcf0'; ctx.lineWidth = 2;
        ctx.beginPath(); pts.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)); ctx.stroke();
        ctx.restore();
      }
    }

    _drawSmokes(ctx) {
      for (const s of this.world.smokes) {
        const a = Math.max(0, 1 - s.age / s.life) * 0.48;
        ctx.fillStyle = `rgba(210, 224, 240, ${a})`;
        ctx.beginPath(); ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2); ctx.fill();
      }
    }

    // 黄金垂钓台实机渲染：弯曲金丝钓线 + 轻点水面红白浮标 + 像素节奏拉竿条 + 跃浪大鱼展示！
    _drawFishingOverlay(ctx) {
      const f = this.world.fishing;
      const p = this.world.player;
      if (f && f.active) {
        const bob = Math.sin(this.world.time * 7.5) * 3;
        const bx = f.x, by = f.y + bob;
        const sx = p.x + Math.cos(p.angle) * 24;
        const sy = p.y + Math.sin(p.angle) * 16 - 14;
        // 细弧黄金鱼线
        ctx.save();
        ctx.strokeStyle = 'rgba(255, 245, 196, 0.85)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.quadraticCurveTo((sx + bx) / 2, Math.min(sy, by) - 18, bx, by - 10);
        ctx.stroke();

        // 浮标脉动波纹 + 真像素红白浮标
        const rp = (this.world.time * 24) % 18;
        ctx.strokeStyle = `rgba(125, 224, 220, ${Math.max(0, 0.65 - rp / 22)})`;
        ctx.lineWidth = 1.8;
        ctx.beginPath(); ctx.ellipse(f.x, f.y + 8, 12 + rp, 5 + rp * 0.42, 0, 0, Math.PI * 2); ctx.stroke();
        const bImg = this.assets.get('prop_fishing_bobber');
        if (bImg) {
          const bs = 1.45;
          ctx.drawImage(bImg, Math.round(bx - (bImg.width * bs) / 2), Math.round(by - (bImg.height * bs) / 2), Math.round(bImg.width * bs), Math.round(bImg.height * bs));
        }

        // 紧凑高对比像素节奏拉竿条（甜点区青金高亮 + 滑块实时闪光！）
        const gw = 104, gh = 11;
        const gx = Math.round(f.x - gw / 2), gy = Math.round(f.y - 36);
        const inSweet = f.phase >= f.sweetStart && f.phase <= f.sweetEnd;
        ctx.fillStyle = '#12182c';
        ctx.fillRect(gx - 2, gy - 2, gw + 4, gh + 4);
        ctx.strokeStyle = inSweet ? '#ffe57f' : '#4bf2d8';
        ctx.lineWidth = 2;
        ctx.strokeRect(gx - 2, gy - 2, gw + 4, gh + 4);
        // 甜点命中区
        ctx.fillStyle = inSweet ? '#ffe57f' : '#22a699';
        ctx.fillRect(Math.round(gx + gw * f.sweetStart), gy, Math.round(gw * (f.sweetEnd - f.sweetStart)), gh);
        // 滑动黄金指针
        const curX = Math.round(gx + f.phase * gw);
        ctx.fillStyle = '#fffcf0';
        ctx.fillRect(curX - 3, gy - 3, 6, gh + 6);
        ctx.fillStyle = '#ff5e57';
        ctx.fillRect(curX - 1, gy - 2, 2, gh + 4);

        ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#161426'; ctx.lineWidth = 3;
        const tip = inSweet ? '✨ 趁现在按 [R]/左键 拉竿!!' : '🎣 指针入青金区按 [R]/左键';
        ctx.strokeText(tip, f.x, gy - 7);
        ctx.fillStyle = inSweet ? '#ffe57f' : '#dffcf8';
        ctx.fillText(tip, f.x, gy - 7);
        ctx.restore();
      }

      // 刚刚钓起的传说奇鱼凌空跃出展示（自带黄金光环！）
      const lc = this.world.lastCaughtFish;
      if (lc) {
        const fImg = this.assets.get(lc.id);
        if (fImg) {
          const u = Math.min(1, lc.age / lc.life);
          const lift = Math.sin(Math.min(1, u * 1.6) * Math.PI * 0.5) * 34;
          const alpha = u > 0.72 ? Math.max(0, 1 - (u - 0.72) / 0.28) : 1;
          const fs = 1.65;
          ctx.save();
          ctx.globalAlpha = alpha;
          this._drawGlow(ctx, lc.x, lc.y - lift, 42, 'rgba(255, 229, 127, 0.52)', 'rgba(255, 229, 127, 0)');
          ctx.drawImage(fImg, Math.round(lc.x - (fImg.width * fs) / 2), Math.round(lc.y - lift - (fImg.height * fs) / 2), Math.round(fImg.width * fs), Math.round(fImg.height * fs));
          ctx.restore();
        }
      }
    }

    _drawGullsAndWind(ctx, cam) {
      // 飞翔海鸥（PixelFX sea_seagull）& 风暴区乌云（fx_storm_cloud）！
      const gImg = this.assets.get('vfx:sea_seagull');
      const gMeta = this.assets.manifest.vfx.sea_seagull;
      const scImg = this.assets.get('vfx:fx_storm_cloud');
      const scMeta = this.assets.manifest.vfx.fx_storm_cloud;
      for (const a of this.world.ambients) {
        if (Math.abs(a.x - cam.x) > cam.halfW + 180 || Math.abs(a.y - cam.y) > cam.halfH + 180) continue;
        if (a.type === 'gull' && gImg && gMeta) {
          this.world.vfx.drawOne(ctx, 'sea_seagull', gImg, gMeta, a.x, a.y, Math.floor(a.phase) % gMeta.frames, 0.55, 0, 0.9);
        } else if (a.type === 'storm_cloud' && scImg && scMeta) {
          this.world.vfx.drawOne(ctx, 'fx_storm_cloud', scImg, scMeta, a.x, a.y, Math.floor(a.phase * 0.5) % scMeta.frames, 1.15, 0, 0.45);
        }
      }

      // 高空飘过的碧海邮递热气球（含海面投射柔影与浮空铭牌，真高空层次感！）
      const sb = this.world.skyBalloon;
      const sbImg = this.assets.get('prop_sky_balloon');
      if (sb && sbImg && Math.abs(sb.x - cam.x) < cam.halfW + 180 && Math.abs(sb.y - cam.y) < cam.halfH + 180) {
        const hover = Math.sin(this.world.time * 1.8) * 6;
        ctx.fillStyle = 'rgba(10, 18, 36, 0.26)';
        ctx.beginPath(); ctx.ellipse(sb.x, sb.y + 42, 28, 11, 0, 0, Math.PI * 2); ctx.fill();
        const bs = 1.65;
        ctx.drawImage(sbImg, Math.round(sb.x - (sbImg.width * bs) / 2), Math.round(sb.y - 48 + hover - (sbImg.height * bs) / 2), Math.round(sbImg.width * bs), Math.round(sbImg.height * bs));
        ctx.save();
        ctx.font = 'bold 11px "Microsoft YaHei", sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeStyle = '#161426'; ctx.lineWidth = 3;
        ctx.strokeText('🎈 碧海邮递热气球', sb.x, sb.y - 96 + hover);
        ctx.fillStyle = '#ffe57f';
        ctx.fillText('🎈 碧海邮递热气球', sb.x, sb.y - 96 + hover);
        ctx.restore();
      }

      // 屏幕周围柔和像素风丝线（直观显示全局风向！）
      const wa = this.world.windAngle;
      const wx = Math.cos(wa), wy = Math.sin(wa);
      ctx.save();
      ctx.strokeStyle = 'rgba(223, 252, 248, 0.22)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 14; i++) {
        const bx = cam.x - cam.halfW + ((i * 197 + this.world.time * 130 * (wx + 1.5)) % (cam.halfW * 2));
        const by = cam.y - cam.halfH + ((i * 131 + this.world.time * 90 * (wy + 1.5)) % (cam.halfH * 2));
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + wx * 36, by + wy * 36);
        ctx.stroke();
      }
      ctx.restore();
    }

    _drawFloatTexts(ctx) {
      for (const ft of this.world.floatTexts) {
        const alpha = Math.max(0, 1 - ft.age / ft.life);
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = `bold ${Math.round(14 * ft.scale)}px "Microsoft YaHei", sans-serif`;
        ctx.textAlign = 'center';
        ctx.lineWidth = 3;
        ctx.strokeStyle = '#161426';
        ctx.strokeText(ft.text, ft.x, ft.y);
        ctx.fillStyle = ft.color;
        ctx.fillText(ft.text, ft.x, ft.y);
        ctx.restore();
      }
    }

    _drawStormAtmosphere(ctx, W, H) {
      const p = this.world.player;
      // 昼夜黄昏浪漫滤镜层（绝不遮暗细节，反而让灯火与故事感爆棚！）
      const ph = this.world.getTimePhase();
      if (ph >= 0.45 && ph < 0.72) {
        // 浪漫金色晚霞黄昏
        const sStrength = Math.sin(((ph - 0.45) / 0.27) * Math.PI);
        const sg = ctx.createLinearGradient(0, 0, 0, H);
        sg.addColorStop(0, `rgba(245, 118, 72, ${0.18 * sStrength})`);
        sg.addColorStop(0.6, `rgba(255, 178, 92, ${0.10 * sStrength})`);
        sg.addColorStop(1, `rgba(68, 38, 96, ${0.16 * sStrength})`);
        ctx.fillStyle = sg;
        ctx.fillRect(0, 0, W, H);
      } else if (ph >= 0.72) {
        // 星光暖灯夜海（驱雾黄金灯在夜间一样可以扩大船周暖光照亮范围！）
        const nStrength = Math.min(1, Math.sin(((ph - 0.72) / 0.28) * Math.PI) * 1.45 + 0.35);
        const ev = this.world.getCombinedEval();
        const litR = 260 + ev.stats.visionBonus;
        const ng = ctx.createRadialGradient(W / 2, H / 2, litR * 0.45, W / 2, H / 2, Math.max(W, H) * 0.72);
        ng.addColorStop(0, `rgba(18, 26, 56, ${0.14 * nStrength})`);
        ng.addColorStop(1, `rgba(10, 14, 34, ${0.46 * nStrength})`);
        ctx.fillStyle = ng;
        ctx.fillRect(0, 0, W, H);
      }

      // 九宫格专属气候氛围特效（[8] 正北极冰极光雪花 / [5] 中央核心禁区暗红雷雨+炽橙熔岩火星 / [2] 正南迷雾海纱！）
      const curZone = G.getZoneAt(p.x, p.y);
      const frostFactor = curZone === 'n_8' ? 0.92 : 0;
      if (frostFactor > 0.04) {
        ctx.save();
        const ag = ctx.createLinearGradient(0, 0, 0, H * 0.34);
        ag.addColorStop(0, `rgba(75, 242, 216, ${0.22 * frostFactor})`);
        ag.addColorStop(0.5, `rgba(110, 155, 255, ${0.12 * frostFactor})`);
        ag.addColorStop(1, 'rgba(75, 242, 216, 0)');
        ctx.fillStyle = ag;
        ctx.fillRect(0, 0, W, H * 0.34);
        ctx.fillStyle = `rgba(235, 252, 255, ${0.72 * frostFactor})`;
        for (let i = 0; i < 36; i++) {
          const sx = ((i * 173 + Math.sin(this.world.time + i) * 30) % W + W) % W;
          const sy = ((i * 97 + this.world.time * (55 + (i % 4) * 16)) % H);
          ctx.fillRect(Math.round(sx), Math.round(sy), 3, 3);
        }
        ctx.restore();
      }

      // [5] 正中·龙渊核心禁区：暗红警示光晕 + 缓缓飘升的炽橙熔岩火星灰烬！
      if (curZone === 'core_5') {
        ctx.save();
        const vg2 = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.72);
        vg2.addColorStop(0, 'rgba(255, 71, 87, 0)');
        vg2.addColorStop(1, 'rgba(110, 18, 24, 0.36)');
        ctx.fillStyle = vg2;
        ctx.fillRect(0, 0, W, H);
        for (let i = 0; i < 30; i++) {
          const ex = ((i * 199 + Math.sin(this.world.time * 1.4 + i) * 28) % W + W) % W;
          const ey = H - (((i * 131 + this.world.time * (48 + (i % 4) * 14)) % H));
          ctx.fillStyle = i % 3 === 0 ? '#ffe57f' : '#ff7a3b';
          ctx.globalAlpha = 0.72;
          ctx.fillRect(Math.round(ex), Math.round(ey), i % 3 === 0 ? 3 : 2, i % 3 === 0 ? 3 : 2);
        }
        ctx.restore();
      } else if (curZone === 's_2') {
        ctx.save();
        const mg2 = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.22, W / 2, H / 2, Math.max(W, H) * 0.72);
        mg2.addColorStop(0, 'rgba(175, 232, 235, 0)');
        mg2.addColorStop(1, 'rgba(140, 205, 215, 0.26)');
        ctx.fillStyle = mg2;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

      // 中央 [5] 核心禁区雷暴强度平滑过渡（仅在靠近/进入 3600..7200 × 2400..4800 时触发雷雨暗角！）
      const coreDx = Math.max(0, 3600 - p.x, p.x - 7200);
      const coreDy = Math.max(0, 2400 - p.y, p.y - 4800);
      const coreDist = Math.hypot(coreDx, coreDy);
      const stormFactor = curZone === 'core_5' ? 0.90 : Math.max(0, 1 - coreDist / 420) * 0.45;
      // 动态热带阵雨 / 柔雾海潮全海氛围（仅在非风暴区温柔叠加）
      if (stormFactor < 0.35 && this.world.weather === 'shower') {
        ctx.save();
        ctx.strokeStyle = 'rgba(185, 232, 250, 0.22)';
        ctx.lineWidth = 1.2;
        for (let i = 0; i < 36; i++) {
          const r = this.rainSeeds[i];
          const rx = (r.x / 1000 * W - this.world.time * 120) % W;
          const ry = (r.y / 1000 * H + this.world.time * (r.spd * 0.78)) % H;
          const x = rx < 0 ? rx + W : rx;
          ctx.beginPath(); ctx.moveTo(x, ry); ctx.lineTo(x - 5, ry + 13); ctx.stroke();
        }
        ctx.restore();
      } else if (stormFactor < 0.35 && this.world.weather === 'mist') {
        ctx.save();
        const mg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.25, W / 2, H / 2, Math.max(W, H) * 0.7);
        mg.addColorStop(0, 'rgba(185, 226, 235, 0)');
        mg.addColorStop(1, 'rgba(160, 206, 222, 0.24)');
        ctx.fillStyle = mg;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

      if (stormFactor > 0.02) {
        // 像素雨丝
        ctx.save();
        ctx.strokeStyle = `rgba(170, 220, 245, ${0.28 * stormFactor})`;
        ctx.lineWidth = 1.5;
        for (const r of this.rainSeeds) {
          const rx = (r.x / 1000 * W - this.world.time * 180) % W;
          const ry = (r.y / 1000 * H + this.world.time * r.spd) % H;
          const x = rx < 0 ? rx + W : rx;
          ctx.beginPath(); ctx.moveTo(x, ry); ctx.lineTo(x - 8, ry + 18); ctx.stroke();
        }
        // 风暴迷雾暗角（驱雾黄金灯 mod_lantern 可大幅拓宽明亮视野！）
        const ev = this.world.getCombinedEval();
        const clearR = 230 + ev.stats.visionBonus;
        const vg = ctx.createRadialGradient(W / 2, H / 2, clearR * 0.65, W / 2, H / 2, Math.max(W, H) * 0.68);
        vg.addColorStop(0, 'rgba(10, 18, 36, 0)');
        vg.addColorStop(1, `rgba(9, 14, 30, ${0.62 * stormFactor})`);
        ctx.fillStyle = vg;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }

      if (this.world.lightningFlash > 0) {
        ctx.fillStyle = `rgba(215, 245, 255, ${this.world.lightningFlash * 0.35})`;
        ctx.fillRect(0, 0, W, H);
      }

      // 船体低血量 (<32%) 危机边缘呼吸红晕警报！
      if (p.hp > 0 && p.hp / p.maxHp < 0.32 && !this.world.dockedPort) {
        const pulse = 0.22 + 0.16 * Math.sin(this.world.time * 6.5);
        const dg = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.32, W / 2, H / 2, Math.max(W, H) * 0.65);
        dg.addColorStop(0, 'rgba(220, 32, 42, 0)');
        dg.addColorStop(1, `rgba(220, 32, 42, ${pulse})`);
        ctx.fillStyle = dg;
        ctx.fillRect(0, 0, W, H);
      }

      // 跨海域绘本风半透明飘带横幅（不挡操作，仪式感拉满！）
      const bb = this.world.biomeBanner;
      if (bb && !this.world.dockedPort && !this.world.paused) {
        const fadeIn = Math.min(1, bb.age / 0.35);
        const fadeOut = Math.min(1, Math.max(0, (bb.life - bb.age) / 0.55));
        const alpha = Math.min(fadeIn, fadeOut);
        const by = 112 + (1 - fadeIn) * -10;
        ctx.save();
        ctx.globalAlpha = alpha;
        const bw = 340, bh = 52;
        const bx = Math.round(W / 2 - bw / 2);
        ctx.fillStyle = 'rgba(14, 21, 42, 0.84)';
        ctx.strokeStyle = bb.color;
        ctx.lineWidth = 2;
        this._roundRect(ctx, bx, by, bw, bh, 10);
        ctx.fill(); ctx.stroke();
        ctx.textAlign = 'center';
        ctx.font = 'bold 17px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = bb.color;
        ctx.fillText(bb.title, W / 2, by + 23);
        ctx.font = '12px "Microsoft YaHei", sans-serif';
        ctx.fillStyle = '#e5eefc';
        ctx.fillText(bb.sub, W / 2, by + 42);
        ctx.restore();
      }
    }

    _drawMinimap() {
      const mctx = this.mctx;
      if (!mctx) return;
      const mw = this.miniCanvas.width, mh = this.miniCanvas.height;
      const isRadar = this.minimapMode === 'radar';
      // 雷达模式以玩家为中心显示 4400×2900 近海高清视窗；全局模式完整显示 11200×7200 八海疆域！
      const winW = isRadar ? 4400 : G.WORLD_W;
      const winH = isRadar ? 2900 : G.WORLD_H;
      const vx0 = isRadar ? Math.max(0, Math.min(G.WORLD_W - winW, this.world.player.x - winW / 2)) : 0;
      const vy0 = isRadar ? Math.max(0, Math.min(G.WORLD_H - winH, this.world.player.y - winH / 2)) : 0;
      const sx = mw / winW, sy = mh / winH;
      const tx = (wx) => (wx - vx0) * sx;
      const ty = (wy) => (wy - vy0) * sy;

      // 绘制八大海域底色板块
      for (const rg of (G.SEA_REGIONS || [])) {
        mctx.fillStyle = rg.water;
        mctx.fillRect(tx(rg.x0), ty(rg.y0), Math.ceil((rg.x1 - rg.x0) * sx), Math.ceil((rg.y1 - rg.y0) * sy));
      }

      // 未测绘海域柔和墨蓝迷雾层 (28×18 网格)
      const cCols = G.CHART_COLS || 28;
      const cRows = G.CHART_ROWS || 18;
      const cw = G.WORLD_W / cCols, ch = G.WORLD_H / cRows;
      mctx.fillStyle = 'rgba(7, 13, 28, 0.50)';
      for (let r = 0; r < cRows; r++) {
        const y0 = r * ch;
        if (y0 + ch < vy0 || y0 > vy0 + winH) continue;
        for (let c = 0; c < cCols; c++) {
          const x0 = c * cw;
          if (x0 + cw < vx0 || x0 > vx0 + winW) continue;
          if (!this.world.exploredCells.has(r * cCols + c)) {
            mctx.fillRect(tx(x0), ty(y0), Math.ceil(cw * sx) + 0.5, Math.ceil(ch * sy) + 0.5);
          }
        }
      }

      // 九宫格 3×3 经纬分隔线 + 正中 [5] 核心禁区亮红边框 + 数字盘编号水印
      mctx.strokeStyle = 'rgba(255, 229, 127, 0.24)';
      mctx.lineWidth = 1;
      for (const gx of [3600, 7200]) { mctx.beginPath(); mctx.moveTo(tx(gx), 0); mctx.lineTo(tx(gx), mh); mctx.stroke(); }
      for (const gy of [2400, 4800]) { mctx.beginPath(); mctx.moveTo(0, ty(gy)); mctx.lineTo(mw, ty(gy)); mctx.stroke(); }
      mctx.strokeStyle = 'rgba(255, 71, 87, 0.85)';
      mctx.lineWidth = 1.6;
      mctx.strokeRect(tx(3600), ty(2400), (3600) * sx, (2400) * sy);
      mctx.font = 'bold 9px monospace';
      mctx.textAlign = 'center';
      for (const rg of (G.SEA_REGIONS || [])) {
        const cx = tx((rg.x0 + rg.x1) * 0.5), cy = ty(rg.y0 + 360);
        if (cx >= 4 && cx <= mw - 4 && cy >= 8 && cy <= mh - 4) {
          mctx.fillStyle = rg.isCore ? 'rgba(255, 107, 122, 0.85)' : 'rgba(255, 240, 195, 0.48)';
          mctx.fillText(String(rg.num), cx, cy);
        }
      }

      // 10 条远洋顺风洋流高速带
      mctx.strokeStyle = 'rgba(125, 224, 220, 0.42)';
      mctx.lineWidth = isRadar ? 2 : 1.3;
      for (const cur of this.world.currents) {
        mctx.beginPath(); mctx.moveTo(tx(cur.x1), ty(cur.y1)); mctx.lineTo(tx(cur.x2), ty(cur.y2)); mctx.stroke();
      }

      // 奇遇漂流瓶青白微点
      mctx.fillStyle = '#7de0dc';
      for (const bt of this.world.bottles) {
        const bx = tx(bt.x), by = ty(bt.y);
        if (bx >= -2 && bx <= mw + 2 && by >= -2 && by <= mh + 2) mctx.fillRect(bx - 1, by - 1, 2, 2);
      }

      // 玩家海图导航航标（闪烁金环）
      if (this.world.waypoint) {
        mctx.strokeStyle = '#ffe57f'; mctx.lineWidth = 1.6;
        mctx.beginPath(); mctx.arc(tx(this.world.waypoint.x), ty(this.world.waypoint.y), 5, 0, Math.PI * 2); mctx.stroke();
      }

      const ev = this.world.getCombinedEval();
      const news = this.world.economy.activeNews;

      // 12 座岛屿与热销港口脉冲
      for (const isl of this.world.islands) {
        const ix = tx(isl.x), iy = ty(isl.y);
        if (ix < -10 || ix > mw + 10 || iy < -10 || iy > mh + 10) continue;
        mctx.fillStyle = isl.zone === 'danger' ? '#b86bff' : (isl.zone === 'safe' ? '#ffe57f' : '#7de0dc');
        mctx.beginPath(); mctx.arc(ix, iy, isRadar ? 4.8 : 3.4, 0, Math.PI * 2); mctx.fill();
        if (news && news.port === isl.id) {
          mctx.strokeStyle = '#ff7a3b';
          mctx.lineWidth = 2;
          mctx.beginPath();
          mctx.arc(ix, iy, (isRadar ? 8 : 6) + Math.sin(this.world.time * 6) * 2.2, 0, Math.PI * 2);
          mctx.stroke();
        }
      }

      // 8 处世界发现物（未发现显示闪烁金色小棱晶，已发现显示翠绿点！）
      for (const dc of (this.world.discoveries || [])) {
        const dx = tx(dc.x), dy = ty(dc.y);
        if (dx < -6 || dx > mw + 6 || dy < -6 || dy > mh + 6) continue;
        const found = this.world.foundDiscoveries && this.world.foundDiscoveries.has(dc.id);
        mctx.fillStyle = found ? '#6fd17e' : '#ffe57f';
        mctx.fillRect(dx - 2.2, dy - 2.2, 4.4, 4.4);
      }

      // 5 座绿色固定撤离灯塔（高辨识度亮绿脉冲环！）
      for (const b of this.world.buoys) {
        const bx = tx(b.x), by = ty(b.y);
        mctx.fillStyle = '#22c55e';
        mctx.beginPath(); mctx.arc(bx, by, 3.8, 0, Math.PI * 2); mctx.fill();
        mctx.strokeStyle = 'rgba(74, 222, 128, 0.85)';
        mctx.lineWidth = 1.3;
        mctx.beginPath(); mctx.arc(bx, by, 6 + Math.sin(this.world.time * 4 + bx) * 1.6, 0, Math.PI * 2); mctx.stroke();
      }
      for (const rf of (this.world.supplyRafts || [])) {
        mctx.fillStyle = '#ffad54';
        mctx.fillRect(tx(rf.x) - 2.5, ty(rf.y) - 2.5, 5, 5);
      }
      if (this.world.gauntletBell) {
        mctx.fillStyle = '#ffe57f';
        mctx.fillRect(tx(this.world.gauntletBell.x) - 2.5, ty(this.world.gauntletBell.y) - 2.5, 5, 5);
      }
      if (this.world.bazaarShip) {
        mctx.fillStyle = '#f0a6d4';
        mctx.beginPath(); mctx.arc(tx(this.world.bazaarShip.x), ty(this.world.bazaarShip.y), 3.2, 0, Math.PI * 2); mctx.fill();
      }
      if (this.world.skyBalloon) {
        mctx.fillStyle = '#ff944d';
        mctx.strokeStyle = '#fffcf0'; mctx.lineWidth = 1;
        mctx.beginPath(); mctx.arc(tx(this.world.skyBalloon.x), ty(this.world.skyBalloon.y), 2.8, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
      }
      if (this.world.treasureSpot) {
        const tsx = tx(this.world.treasureSpot.x), tsy = ty(this.world.treasureSpot.y);
        mctx.strokeStyle = '#ff5e57'; mctx.lineWidth = 2;
        mctx.beginPath(); mctx.moveTo(tsx - 4, tsy - 4); mctx.lineTo(tsx + 4, tsy + 4); mctx.moveTo(tsx + 4, tsy - 4); mctx.lineTo(tsx - 4, tsy + 4); mctx.stroke();
      }

      // 可搜索战船残骸箱（按品质高亮光环，情报室 Lv.3+ 全图透视红金残骸！）
      const hb = this.world.getHideoutBonuses ? this.world.getHideoutBonuses() : {};
      for (const wc of (this.world.wreckCrates || [])) {
        const d = Math.hypot(wc.x - this.world.player.x, wc.y - this.world.player.y);
        if (hb.crateRadar || ev.stats.marketRadar || d < 1800) {
          mctx.fillStyle = wc.grade === 'boss' ? '#ff4757' : (wc.grade === 'elite' ? '#c084fc' : '#facc15');
          const sz = wc.grade === 'boss' ? 5 : 4;
          mctx.fillRect(tx(wc.x) - sz / 2, ty(wc.y) - sz / 2, sz, sz);
        }
      }

      // 传奇宝货（装备行情金罗盘时全图高亮，或靠近时显示）
      for (const lt of this.world.loots) {
        if (!lt.isLegendary) continue;
        if (ev.stats.marketRadar || Math.hypot(lt.x - this.world.player.x, lt.y - this.world.player.y) < 1500) {
          mctx.fillStyle = '#ffe57f';
          mctx.fillRect(tx(lt.x) - 2, ty(lt.y) - 2, 4, 4);
        }
      }

      // 敌船、Boss 与 4 座骷髅要塞
      for (const e of this.world.enemies) {
        mctx.fillStyle = e.faction === 'neutral' ? '#84c5ff' : '#ff6b6b';
        mctx.fillRect(tx(e.x) - 1.5, ty(e.y) - 1.5, 3, 3);
      }
      for (const b of this.world.bosses) {
        if (b.dead) continue;
        mctx.fillStyle = '#ff3864';
        mctx.beginPath(); mctx.arc(tx(b.x), ty(b.y), isRadar ? 4.0 : 3.0, 0, Math.PI * 2); mctx.fill();
      }
      for (const ft of (this.world.forts || [])) {
        if (ft.dead) continue;
        mctx.fillStyle = '#ff944d';
        mctx.fillRect(tx(ft.x) - 2.5, ty(ft.y) - 2.5, 5, 5);
      }

      // 玩家 AI 护航僚舰与玩家亮白箭标
      for (const esc of (this.world.escorts || [])) {
        if (esc.dead) continue;
        mctx.fillStyle = '#4bf2d8';
        mctx.beginPath(); mctx.arc(tx(esc.x), ty(esc.y), 2.6, 0, Math.PI * 2); mctx.fill();
      }
      const px = tx(this.world.player.x), py = ty(this.world.player.y);
      mctx.fillStyle = '#fffcf0';
      mctx.strokeStyle = '#161426';
      mctx.lineWidth = 1.5;
      mctx.beginPath(); mctx.arc(px, py, 3.8, 0, Math.PI * 2); mctx.fill(); mctx.stroke();
    }

    _drawWreckCrate(ctx, wc) {
      const spriteId = wc.grade === 'boss'
        ? 'prop_wreck_crate_boss'
        : (wc.grade === 'elite' ? 'prop_wreck_crate_elite' : 'prop_wreck_crate_std');
      const img = this.assets.get(spriteId) || this.assets.get('prop_loot_cluster');
      const bob = Math.sin(this.world.time * 2.6 + (wc.phase || 0)) * 3;
      const pulse = 0.6 + 0.4 * Math.sin(this.world.time * 4.2 + (wc.phase || 0));
      const near = Math.hypot(this.world.player.x - wc.x, this.world.player.y - wc.y) <= (wc.radius || 125) + 35;

      const ringColor = wc.grade === 'boss'
        ? `rgba(255, 71, 87, ${0.42 + pulse * 0.38})`
        : (wc.grade === 'elite'
          ? `rgba(192, 132, 252, ${0.34 + pulse * 0.30})`
          : `rgba(250, 204, 21, ${0.28 + pulse * 0.25})`);

      ctx.save();
      ctx.translate(wc.x, wc.y + bob);

      // 搜刮交互脉冲光圈（靠近时外圈高亮提示按 [G] 搜索！）
      ctx.strokeStyle = ringColor;
      ctx.lineWidth = near ? 3 : 2;
      ctx.setLineDash(near ? [] : [6, 5]);
      ctx.beginPath();
      ctx.ellipse(0, 8, (wc.grade === 'boss' ? 46 : 36) + pulse * 6, (wc.grade === 'boss' ? 24 : 18) + pulse * 3, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Boss 红金冲天微光柱
      if (wc.grade === 'boss') {
        const grad = ctx.createLinearGradient(0, -88, 0, 14);
        grad.addColorStop(0, 'rgba(255, 71, 87, 0)');
        grad.addColorStop(0.65, 'rgba(255, 71, 87, 0.20)');
        grad.addColorStop(1, 'rgba(250, 204, 21, 0.36)');
        ctx.fillStyle = grad;
        ctx.fillRect(-16, -88, 32, 102);
      }

      if (img) {
        const scale = wc.grade === 'boss' ? 1.45 : (wc.grade === 'elite' ? 1.38 : 1.32);
        const dw = img.width * scale, dh = img.height * scale;
        ctx.drawImage(img, -dw / 2, -dh / 2 - 4, dw, dh);
      }

      // 漂浮提示标签（统计敌船武器库 + 敌船货舱总件数！）
      const armList = wc.armoryItems || [];
      const total = wc.items.length + armList.length;
      const unrev = wc.items.filter((i) => !i.revealed).length + armList.filter((i) => !i.revealed).length;
      const lbl = near
        ? `按 [G] 搜索武器库与货舱 · ${wc.name} (${total}件)`
        : `${wc.name}${unrev > 0 ? ` (${total}件未搜)` : ` (${total}件)`}`;
      ctx.font = 'bold 11.5px "Microsoft YaHei", sans-serif';
      const tw = ctx.measureText(lbl).width + 14;
      ctx.fillStyle = near ? 'rgba(22, 14, 20, 0.92)' : 'rgba(14, 18, 28, 0.84)';
      ctx.strokeStyle = wc.grade === 'boss' ? '#ff4757' : (wc.grade === 'elite' ? '#c084fc' : '#facc15');
      ctx.lineWidth = near ? 1.8 : 1.1;
      this._roundRect(ctx, -tw / 2, -46, tw, 21, 6);
      ctx.fill(); ctx.stroke();
      ctx.fillStyle = near ? '#ffe494' : '#f6efe0';
      ctx.textAlign = 'center';
      ctx.fillText(lbl, 0, -31);
      ctx.restore();
    }

    _roundRect(ctx, x, y, w, h, r) {
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.lineTo(x + w - r, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + r);
      ctx.lineTo(x + w, y + h - r);
      ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
      ctx.lineTo(x + r, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - r);
      ctx.lineTo(x, y + r);
      ctx.quadraticCurveTo(x, y, x + r, y);
      ctx.closePath();
    }
  }

  G.WorldRenderer = WorldRenderer;
})(window.SailGame);
