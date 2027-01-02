// 《三角舟行动》106 件纯代码真像素精灵 + PixelFX 序列帧调度引擎
window.SailGame = window.SailGame || {};

(function (G) {
  class AssetStore {
    constructor() {
      this.images = new Map();
      this.manifest = window.SAIL_GAME_MANIFEST;
      this.total = 0;
      this.loaded = 0;
      this.ready = false;
    }

    loadAll(onProgress) {
      return new Promise((resolve) => {
        const M = this.manifest;
        const queue = [];

        for (const s of M.ships) {
          for (const dir of ['e', 'se', 's', 'n']) {
            queue.push({ key: `${s.id}_${dir}`, src: s.dirs[dir].file });
          }
        }
        for (const isl of M.islands) queue.push({ key: isl.id, src: isl.file });
        for (const m of M.monsters) queue.push({ key: m.id, src: m.file });
        for (const p of M.props) queue.push({ key: p.id, src: p.file });
        for (const g of M.goods) queue.push({ key: g.id, src: g.file });
        for (const m of M.modules) queue.push({ key: m.id, src: m.file });
        for (const pt of M.portraits) queue.push({ key: pt.id, src: pt.file });
        for (const [k, v] of Object.entries(M.vfx)) queue.push({ key: `vfx:${k}`, src: v.file });

        this.total = queue.length;
        this.loaded = 0;

        const finishOne = () => {
          this.loaded++;
          if (onProgress) onProgress(this.loaded, this.total);
          if (this.loaded >= this.total) {
            this.ready = true;
            resolve(this);
          }
        };

        for (const item of queue) {
          const img = new Image();
          img.onload = () => { this.images.set(item.key, img); finishOne(); };
          img.onerror = () => { this.images.set(item.key, null); finishOne(); };
          img.src = item.src;
        }
      });
    }

    get(key) {
      return this.images.get(key) || null;
    }

    getShipMeta(id) {
      return this.manifest.ships.find((s) => s.id === id) || this.manifest.ships[0];
    }

    getGoodMeta(id) {
      return this.manifest.goods.find((g) => g.id === id);
    }

    getModuleMeta(id) {
      return this.manifest.modules.find((m) => m.id === id);
    }

    getPropMeta(id) {
      return this.manifest.props.find((p) => p.id === id);
    }

    getAmmoMeta(id) {
      const ad = G.AMMO_TYPES && G.AMMO_TYPES[id];
      if (!ad) return null;
      const prop = this.getPropMeta(id);
      return {
        id: ad.id,
        name: ad.name,
        short: ad.short,
        kind: 'ammo',
        size: [1, 1],
        tag: ad.short,
        synergy: ad.desc,
        desc: ad.desc,
        file: prop ? prop.file : `assets/pxl/out/delta_packs_ammo/sprites/${id}.png`,
      };
    }

    getPackMeta(id) {
      const pk = G.CARGO_PACKS && G.CARGO_PACKS.find((p) => p.id === id);
      if (!pk) return null;
      const prop = this.getPropMeta(id);
      return {
        id: pk.id,
        name: pk.name,
        kind: 'pack',
        size: [2, 2],
        tag: `${pk.cols}×${pk.rows}舱`,
        synergy: pk.desc,
        desc: pk.desc,
        file: prop ? prop.file : `assets/pxl/out/delta_packs_ammo/sprites/${id}.png`,
      };
    }

    getRigMeta(id) {
      const rg = G.ARMORY_RIGS && G.ARMORY_RIGS.find((r) => r.id === id);
      if (!rg) return null;
      const prop = this.getPropMeta(id);
      return {
        id: rg.id,
        name: rg.name,
        kind: 'rig',
        size: [2, 2],
        tag: `${rg.cols}×${rg.rows}武装舱`,
        synergy: rg.desc,
        desc: rg.desc,
        file: prop ? prop.file : `assets/pxl/out/delta_rigs_and_skiff/sprites/${id}.png`,
      };
    }

    getRepairKitMeta(id) {
      const kt = G.REPAIR_KITS && G.REPAIR_KITS[id];
      if (!kt) return null;
      const prop = this.getPropMeta(id);
      return {
        id: kt.id,
        name: kt.name,
        short: kt.short,
        kind: 'kit',
        size: kt.size || [1, 1],
        tag: `${kt.maxHp}HP·${kt.healPerSec}/s`,
        synergy: kt.desc,
        desc: kt.desc,
        file: prop ? prop.file : `assets/pxl/out/tactical_kits_and_gear/sprites/${id}.png`,
      };
    }

    getItemMeta(id) {
      return this.getGoodMeta(id) || this.getModuleMeta(id) || this.getAmmoMeta(id) || this.getRepairKitMeta(id) || this.getPackMeta(id) || this.getRigMeta(id);
    }

    getPortraitSrc(id) {
      const p = this.manifest.portraits.find((x) => x.id === id);
      return p ? p.file : '';
    }

    // 8 方向航向角度自动映射至 4 张精绘像素精灵 + 水平镜像！
    getShipSpriteForAngle(shipId, angleRad) {
      let a = ((angleRad % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      // 0 = 东(→), PI/4 = 东南(↘), PI/2 = 南(↓), 3PI/4 = 西南(↙), PI = 西(←), 5PI/4 = 西北(↖), 3PI/2 = 北(↑), 7PI/4 = 东北(↗)
      const sector = Math.round(a / (Math.PI / 4)) % 8;
      let dir = 'e';
      let flipX = false;
      switch (sector) {
        case 0: dir = 'e';  flipX = false; break; // 东 →
        case 1: dir = 'se'; flipX = false; break; // 东南 ↘
        case 2: dir = 's';  flipX = false; break; // 南 ↓
        case 3: dir = 'se'; flipX = true;  break; // 西南 ↙ (SE镜像!)
        case 4: dir = 'e';  flipX = true;  break; // 西 ← (E镜像!)
        case 5: dir = 'e';  flipX = true;  break; // 西北 ↖ (流畅侧偏)
        case 6: dir = 'n';  flipX = false; break; // 北 ↑
        case 7: dir = 'e';  flipX = false; break; // 东北 ↗
      }
      return { img: this.get(`${shipId}_${dir}`), dir, flipX };
    }
  }

  // PixelFX 序列帧动效管理器（零分配友好、支持自动缩放、旋转与锚点对齐！）
  class VfxManager {
    constructor(assets) {
      this.assets = assets;
      this.list = [];
    }

    spawn(id, x, y, opts = {}) {
      const meta = this.assets.manifest.vfx[id];
      if (!meta) return null;
      const fx = {
        id,
        meta,
        img: this.assets.get(`vfx:${id}`),
        x, y,
        vx: opts.vx || 0,
        vy: opts.vy || 0,
        scale: opts.scale != null ? opts.scale : 0.72,
        angle: opts.angle || 0,
        alpha: opts.alpha != null ? opts.alpha : 1,
        fps: opts.fps || meta.fps || 14,
        loop: opts.loop != null ? opts.loop : false,
        life: opts.life || (meta.frames / (opts.fps || meta.fps || 14)),
        age: 0,
        frame: opts.startFrame || 0,
        layer: opts.layer || 'top', // 'water' | 'top'
      };
      if (this.list.length > 140) this.list.shift();
      this.list.push(fx);
      return fx;
    }

    update(dt) {
      for (let i = this.list.length - 1; i >= 0; i--) {
        const fx = this.list[i];
        fx.age += dt;
        fx.x += fx.vx * dt;
        fx.y += fx.vy * dt;
        fx.frame = fx.age * fx.fps;
        if (!fx.loop && fx.frame >= fx.meta.frames) {
          this.list.splice(i, 1);
        } else if (fx.loop && fx.age >= fx.life) {
          this.list.splice(i, 1);
        }
      }
    }

    drawLayer(ctx, layer, cam) {
      for (const fx of this.list) {
        if (fx.layer !== layer || !fx.img) continue;
        if (Math.abs(fx.x - cam.x) > cam.halfW + 240 || Math.abs(fx.y - cam.y) > cam.halfH + 240) continue;
        this.drawOne(ctx, fx.id, fx.img, fx.meta, fx.x, fx.y, Math.floor(fx.frame) % fx.meta.frames, fx.scale, fx.angle, fx.alpha);
      }
    }

    drawOne(ctx, id, img, meta, x, y, frameIdx, scale = 0.72, angle = 0, alpha = 1) {
      if (!img || !meta) return;
      const [fw, fh] = meta.frameSize;
      const [px, py] = meta.pivot || [fw / 2, fh / 2];
      const col = frameIdx % meta.columns;
      const row = Math.floor(frameIdx / meta.columns);
      ctx.save();
      ctx.translate(Math.round(x), Math.round(y));
      if (angle) ctx.rotate(angle);
      if (alpha < 1) ctx.globalAlpha = alpha;
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, col * fw, row * fh, fw, fh, -px * scale, -py * scale, fw * scale, fh * scale);
      ctx.restore();
    }
  }

  G.assets = new AssetStore();
  G.VfxManager = VfxManager;
})(window.SailGame);
