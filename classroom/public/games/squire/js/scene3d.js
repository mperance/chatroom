/* 《再派见习骑士来！》2.5D HD-2D 立体世界渲染器（Three.js + 像素纸片立绘 + 2D 屏幕投影特效层） */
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

  // 生成带像素纹理颗粒的平铺地表贴图
  function makePixelGroundTexture(baseHex, accentHex, darkHex, speckDensity = 0.22) {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = baseHex;
    g.fillRect(0, 0, 64, 64);
    for (let y = 0; y < 64; y += 4) {
      for (let x = 0; x < 64; x += 4) {
        const r = Math.random();
        if (r < speckDensity * 0.52) {
          g.fillStyle = accentHex;
          g.fillRect(x, y, 4, 4);
        } else if (r < speckDensity) {
          g.fillStyle = darkHex;
          g.fillRect(x, y, 4, 4);
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return applyColorSpace(tex);
  }

  // 生成像素风木头码头栈道贴图（海盗海岸专属！）
  function makeWoodPlankTexture() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    g.fillStyle = "#8a5a30";
    g.fillRect(0, 0, 64, 64);
    for (let x = 0; x < 64; x += 16) {
      g.fillStyle = (x / 16) % 2 === 0 ? "#966336" : "#82532b";
      g.fillRect(x + 2, 0, 14, 64);
      g.fillStyle = "#523218";
      g.fillRect(x, 0, 2, 64);
      // 木板铆钉
      g.fillStyle = "#422713";
      g.fillRect(x + 6, 8, 3, 3);
      g.fillRect(x + 6, 52, 3, 3);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return applyColorSpace(tex);
  }

  // 程序化脚底圆形软影贴图
  function makeShadowTexture() {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 64;
    const g = c.getContext("2d");
    const grad = g.createRadialGradient(32, 32, 4, 32, 32, 30);
    grad.addColorStop(0, "rgba(18, 12, 8, 0.55)");
    grad.addColorStop(0.65, "rgba(18, 12, 8, 0.26)");
    grad.addColorStop(1, "rgba(18, 12, 8, 0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 64);
    const tex = new THREE.CanvasTexture(c);
    tex.needsUpdate = true;
    return tex;
  }

  // 精灵图集加载与独立切片材质工厂
  class PixelAtlas {
    constructor() {
      this.images = {};
      this.cellCache = new Map();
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

    rebuildCachedTextures() {
      if (!this._entries) return;
      for (const e of this._entries) this.paintEntry(e);
    }
  }

  // 创建 2.5D 立体建筑模型（上排职业建筑 + 下排后勤建筑）
  function createBuildingMesh(slot, atlas) {
    const group = new THREE.Group();
    group.position.set(slot.x, 0, slot.z);
    group.userData.buildingId = slot.id;

    // 石砖基座（始终存在，可点击射线命中！）
    const baseGeo = new THREE.BoxGeometry(3.35, 0.34, 3.05);
    const baseMat = new THREE.MeshLambertMaterial({ color: 0x9b9182 });
    const base = new THREE.Mesh(baseGeo, baseMat);
    base.position.y = 0.17;
    base.userData.buildingId = slot.id;
    group.add(base);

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
    plusH.position.y = 0.42;
    const plusV = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.12, 1.1), plusMat);
    plusV.position.y = 0.42;
    emptyGroup.add(plusH, plusV);
    group.add(emptyGroup);

    // 已建造立体屋舍组（等级 >= 1 时显示）
    const builtGroup = new THREE.Group();
    builtGroup.visible = false;

    if (slot.style === "tent") {
      // 野战医院：直接使用精致像素帐篷立绘 + 3D 帐篷台座
      const tentTex = atlas.getCellTexture("logistics", 1, 3, 0, 1, "#efe7d2", "医");
      const tentMat = new THREE.MeshBasicMaterial({ map: tentTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide });
      const tentPlane = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 3.6), tentMat);
      tentPlane.position.set(0, 1.85, 0);
      tentPlane.rotation.x = -0.22;
      tentPlane.userData.buildingId = slot.id;
      builtGroup.add(tentPlane);
    } else if (slot.style === "farm") {
      // 黄金农田：棕色耕地 + 矮木篱笆 + 16 束随风摇曳的金黄麦穗 + 小稻草人！
      const soil = new THREE.Mesh(
        new THREE.BoxGeometry(2.9, 0.24, 2.55),
        new THREE.MeshLambertMaterial({ color: 0x6f4725 })
      );
      soil.position.y = 0.42;
      builtGroup.add(soil);
      const wheatMat1 = new THREE.MeshLambertMaterial({ color: 0xeab935 });
      const wheatMat2 = new THREE.MeshLambertMaterial({ color: 0xd99e22 });
      const wheatGroup = new THREE.Group();
      for (let gx = -1.05; gx <= 1.06; gx += 0.7) {
        for (let gz = -0.85; gz <= 0.86; gz += 0.56) {
          const stalk = new THREE.Mesh(
            new THREE.BoxGeometry(0.32, 0.72, 0.28),
            ((Math.round(gx * 10) + Math.round(gz * 10)) % 2 === 0) ? wheatMat1 : wheatMat2
          );
          stalk.position.set(gx, 0.88, gz);
          wheatGroup.add(stalk);
        }
      }
      builtGroup.add(wheatGroup);
      // 小稻草人木架 + 草帽
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.45, 0.14), new THREE.MeshLambertMaterial({ color: 0x5d391c }));
      pole.position.set(0, 1.15, 0);
      const arms = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.12, 0.12), new THREE.MeshLambertMaterial({ color: 0x5d391c }));
      arms.position.set(0, 1.38, 0);
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.45, 0.36, 5), new THREE.MeshLambertMaterial({ color: 0xd4a238 }));
      hat.position.set(0, 1.98, 0);
      builtGroup.add(pole, arms, hat);
      builtGroup.userData.wheatGroup = wheatGroup;
    } else if (slot.style === "catapult") {
      // 守城投石机：重木底盘 + 车轮 + A 字支架 + 可动抛石长臂与巨石斗！
      const woodDark = new THREE.MeshLambertMaterial({ color: 0x5c361a });
      const woodMid = new THREE.MeshLambertMaterial({ color: 0x8a562d });
      const frame = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.36, 1.7), woodMid);
      frame.position.y = 0.64;
      builtGroup.add(frame);
      [[-0.9, -0.92], [0.9, -0.92], [-0.9, 0.92], [0.9, 0.92]].forEach(([wx, wz]) => {
        const wheel = new THREE.Mesh(new THREE.CylinderGeometry(0.38, 0.38, 0.18, 10), woodDark);
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(wx, 0.45, wz);
        builtGroup.add(wheel);
      });
      [-0.62, 0.62].forEach((uz) => {
        const up = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.45, 0.22), woodDark);
        up.position.set(0.15, 1.45, uz);
        builtGroup.add(up);
      });
      const crossbar = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.22, 1.5), woodDark);
      crossbar.position.set(0.15, 2.0, 0);
      builtGroup.add(crossbar);

      const armGroup = new THREE.Group();
      armGroup.position.set(0.15, 1.35, 0);
      const beam = new THREE.Mesh(new THREE.BoxGeometry(2.4, 0.2, 0.22), woodMid);
      beam.position.set(-0.65, 0.45, 0);
      beam.rotation.z = -0.45;
      const cup = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.28, 0.65), woodDark);
      cup.position.set(-1.6, 0.92, 0);
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32, 0), new THREE.MeshLambertMaterial({ color: 0x8d887f }));
      rock.position.set(-1.6, 1.18, 0);
      armGroup.add(beam, cup, rock);
      builtGroup.add(armGroup);
      builtGroup.userData.catapultArm = armGroup;
    } else {
      // 3D 中世纪屋体 + 屋顶 + 木门 + 像素职业图标挂牌
      const bodyH = slot.style === "tower" ? 2.5 : 1.7;
      const bodyW = slot.style === "tower" ? 2.0 : 2.6;
      const bodyD = slot.style === "tower" ? 2.0 : 2.3;
      const body = new THREE.Mesh(
        new THREE.BoxGeometry(bodyW, bodyH, bodyD),
        new THREE.MeshLambertMaterial({ color: slot.wallColor })
      );
      body.position.y = 0.34 + bodyH / 2;
      body.userData.buildingId = slot.id;
      builtGroup.add(body);

      // 立体屋顶
      let roof;
      if (slot.style === "tower" || slot.style === "chapel") {
        roof = new THREE.Mesh(
          new THREE.ConeGeometry(slot.style === "tower" ? 1.55 : 1.85, 1.65, 4),
          new THREE.MeshLambertMaterial({ color: slot.roofColor })
        );
        roof.rotation.y = Math.PI / 4;
        roof.position.y = 0.34 + bodyH + 0.82;
      } else {
        roof = new THREE.Mesh(
          new THREE.ConeGeometry(2.05, 1.25, 4),
          new THREE.MeshLambertMaterial({ color: slot.roofColor })
        );
        roof.rotation.y = Math.PI / 4;
        roof.scale.set(1.08, 1, 0.96);
        roof.position.y = 0.34 + bodyH + 0.62;
      }
      roof.userData.buildingId = slot.id;
      builtGroup.add(roof);

      // 木门
      const door = new THREE.Mesh(
        new THREE.BoxGeometry(0.68, 1.02, 0.16),
        new THREE.MeshLambertMaterial({ color: 0x5c361a })
      );
      door.position.set(0, 0.85, bodyD / 2 + 0.04);
      builtGroup.add(door);

      // 暖光小窗
      const winMat = new THREE.MeshBasicMaterial({ color: 0xffdf7a });
      [-0.75, 0.75].forEach((wx) => {
        const w = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.38, 0.12), winMat);
        w.position.set(wx, 1.35, bodyD / 2 + 0.04);
        builtGroup.add(w);
      });

      // 顶部悬浮像素招牌（一眼认出是什么职业/功能建筑！）
      const ic = slot.icon;
      const rows = ic.sheet === "heroes" ? 2 : (ic.sheet === "icons" ? 3 : 1);
      const cols = 3;
      const signTex = atlas.getCellTexture(ic.sheet, rows, cols, ic.row, ic.col, "#ffd566", slot.name[0]);
      const sign = new THREE.Mesh(
        new THREE.PlaneGeometry(1.45, 1.45),
        new THREE.MeshBasicMaterial({ map: signTex, transparent: true, alphaTest: 0.12, side: THREE.DoubleSide })
      );
      sign.position.set(0, 0.34 + bodyH + 1.55, 0.35);
      sign.rotation.x = -0.35;
      sign.userData.buildingId = slot.id;
      builtGroup.add(sign);
    }

    group.add(builtGroup);

    // 透明碰撞点击盒，让玩家点屋顶/图标/底座都灵敏触发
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

      this.renderer = new THREE.WebGLRenderer({ canvas: canvas3d, antialias: true, powerPreference: "high-performance" });
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      if (THREE.ACESFilmicToneMapping !== undefined) {
        this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
        this.renderer.toneMappingExposure = 0.94;
      }

      this.scene = new THREE.Scene();
      this.scene.background = new THREE.Color(0x78b9e6);
      this.scene.fog = new THREE.FogExp2(0x88c3e8, 0.0052);

      // 2.5D HD-2D 倾斜透视相机
      this.camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.5, 220);
      this.camTargetX = 8.5;
      this.camCurrentX = 8.5;
      this.camZoom = 1.0;
      this.camTargetZoom = 1.0;
      this.followFrontline = false;
      this.screenShake = 0;

      // 灯光：电影级暖阳主方向光 + 温润天地柔光（绝不过曝发白）
      const hemi = new THREE.HemisphereLight(0xfff5e0, 0x405439, 0.68);
      this.scene.add(hemi);
      const sun = new THREE.DirectionalLight(0xffecc6, 0.66);
      sun.position.set(28, 46, 30);
      this.scene.add(sun);

      // 共用几何体与材质
      this.planeGeo = new THREE.PlaneGeometry(1, 1);
      this.shadowGeo = new THREE.PlaneGeometry(1, 1);
      this.shadowMat = new THREE.MeshBasicMaterial({ map: this.shadowTex, transparent: true, depthWrite: false });
      this.boxGeo = new THREE.BoxGeometry(1, 1, 1);
      this.ringGeo = new THREE.RingGeometry(0.84, 1.0, 28);

      // 地面点击射线辅助平面 y = 0
      this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
      this.raycaster = new THREE.Raycaster();
      this.pointerNdc = new THREE.Vector2(-99, -99);
      this.cursorWorld = new THREE.Vector3(0, 0, 0);
      this.cursorOnGround = false;

      // 动态对象存储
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
      this.seaMesh = null;
      this.pirateShip = null;

      // 地面磁吸指示光圈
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
      // 1. 村庄草坪区 (X: -22 .. 24)
      const villageGrass = makePixelGroundTexture("#4e8e41", "#5da34d", "#3f7834", 0.24);
      villageGrass.repeat.set(16, 14);
      const villagePlane = new THREE.Mesh(
        new THREE.PlaneGeometry(46, 44),
        new THREE.MeshLambertMaterial({ map: villageGrass })
      );
      villagePlane.rotation.x = -Math.PI / 2;
      villagePlane.position.set(1, -0.02, 0);
      this.scene.add(villagePlane);

      // 5 排夯土训练场（夹在上下两排建筑正中间！）
      const dirtTex = makePixelGroundTexture("#b08a56", "#bf9963", "#9b7644", 0.24);
      dirtTex.repeat.set(10, 5);
      const yard = new THREE.Mesh(
        new THREE.PlaneGeometry(21.5, 11.4),
        new THREE.MeshLambertMaterial({ map: dirtTex })
      );
      yard.rotation.x = -Math.PI / 2;
      yard.position.set(8.6, 0.01, 0);
      this.scene.add(yard);

      // 5 排清晰木桩分道线与右侧金色整备集结带
      const lineMat = new THREE.MeshBasicMaterial({ color: 0xe6cfa0, transparent: true, opacity: 0.45 });
      [-5.25, -3.15, -1.05, 1.05, 3.15, 5.25].forEach((lz) => {
        const line = new THREE.Mesh(new THREE.PlaneGeometry(20.6, 0.09), lineMat);
        line.rotation.x = -Math.PI / 2;
        line.position.set(8.8, 0.025, lz);
        this.scene.add(line);
      });
      const rallyStrip = new THREE.Mesh(
        new THREE.PlaneGeometry(1.5, 10.6),
        new THREE.MeshBasicMaterial({ color: 0xe8b438, transparent: true, opacity: 0.42 })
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

      // 2. 4 大连续区域地貌拼接（温润浓郁 HD-2D 像素色调 + 海岸真实木栈道！）
      const regionConfigs = [
        { start: 24, end: 48, base: "#458439", acc: "#549845", dark: "#376d2d", road: "#9f7b4c", roadAcc: "#b08b59", roadDark: "#8a673c" },
        { start: 48, end: 72, base: "#797e38", acc: "#8e9243", dark: "#63682c", road: "#8d6d46", roadAcc: "#9e7c52", roadDark: "#775a38" },
        { start: 72, end: 95, base: "#cfa96a", acc: "#ddb979", dark: "#b89254", isPier: true },
        { start: 95, end: 128, base: "#3e323c", acc: "#4d3e4a", dark: "#2e242d", road: "#53444b", roadAcc: "#63515a", roadDark: "#41343a" }
      ];
      for (const rc of regionConfigs) {
        const len = rc.end - rc.start;
        const cx = (rc.start + rc.end) / 2;
        const gTex = makePixelGroundTexture(rc.base, rc.acc, rc.dark, 0.24);
        gTex.repeat.set(Math.ceil(len / 3), 14);
        const ground = new THREE.Mesh(
          new THREE.PlaneGeometry(len, 44),
          new THREE.MeshLambertMaterial({ map: gTex })
        );
        ground.rotation.x = -Math.PI / 2;
        ground.position.set(cx, -0.02, 0);
        this.scene.add(ground);

        // 战道主路（海盗海岸段使用真实像素木头栈道！）
        const rTex = rc.isPier
          ? makeWoodPlankTexture()
          : makePixelGroundTexture(rc.road, rc.roadAcc, rc.roadDark, 0.22);
        rTex.repeat.set(rc.isPier ? Math.ceil(len / 2.2) : Math.ceil(len / 2.5), rc.isPier ? 2 : 4);
        const road = new THREE.Mesh(
          new THREE.PlaneGeometry(len, 10.6),
          new THREE.MeshLambertMaterial({ map: rTex })
        );
        road.rotation.x = -Math.PI / 2;
        road.position.set(cx, 0.015, 0);
        this.scene.add(road);
      }

      // 3. 海盗海岸段（X: 72..95）上方碧蓝波浪大海 + 远海海盗帆船 + 码头木柱
      const seaTex = makePixelGroundTexture("#1f74b0", "#2f8bc9", "#175e91", 0.28);
      seaTex.repeat.set(10, 6);
      this.seaMesh = new THREE.Mesh(
        new THREE.PlaneGeometry(25, 16),
        new THREE.MeshLambertMaterial({ map: seaTex, transparent: true, opacity: 0.92 })
      );
      this.seaMesh.rotation.x = -Math.PI / 2;
      this.seaMesh.position.set(83.5, 0.04, -14.2);
      this.scene.add(this.seaMesh);

      // 3D 海盗船剪影
      this.pirateShip = new THREE.Group();
      const hull = new THREE.Mesh(new THREE.BoxGeometry(4.2, 1.1, 1.6), new THREE.MeshLambertMaterial({ color: 0x5c3720 }));
      hull.position.y = 0.5;
      const mast = new THREE.Mesh(new THREE.BoxGeometry(0.22, 3.6, 0.22), new THREE.MeshLambertMaterial({ color: 0x472814 }));
      mast.position.y = 2.2;
      const sail = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.0, 0.12), new THREE.MeshLambertMaterial({ color: 0xf4ecd8 }));
      sail.position.set(0, 2.5, 0.16);
      const redFlag = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 0.08), new THREE.MeshBasicMaterial({ color: 0xd93636 }));
      redFlag.position.set(0.45, 3.85, 0);
      this.pirateShip.add(hull, mast, sail, redFlag);
      this.pirateShip.position.set(84.5, 0.05, -15.5);
      this.scene.add(this.pirateShip);

      // 码头木栈道桩柱
      const pierMat = new THREE.MeshLambertMaterial({ color: 0x6b4523 });
      for (let px = 73.5; px <= 94; px += 3.2) {
        [-5.6, 5.6].forEach((pz) => {
          const post = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.9, 0.35), pierMat);
          post.position.set(px, 0.35, pz);
          this.scene.add(post);
        });
      }

      // 4. 最左侧：我方蓝色石砌主城堡（立体 3D 石台 + 高清像素城堡立牌）
      const allyTex = this.atlas.getSingleTexture("allyCastle", "#3b74c7", "蓝堡");
      const allyPlinth = new THREE.Mesh(
        new THREE.BoxGeometry(10.5, 0.45, 11.2),
        new THREE.MeshLambertMaterial({ color: 0x898c94 })
      );
      allyPlinth.position.set(WORLD.CASTLE_X - 0.8, 0.22, 0);
      this.scene.add(allyPlinth);
      const allySprite = new THREE.Mesh(
        new THREE.PlaneGeometry(11.4, 8.2),
        new THREE.MeshBasicMaterial({ map: allyTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
      );
      allySprite.position.set(WORLD.CASTLE_X - 0.8, 4.15, -0.5);
      allySprite.rotation.x = -0.22;
      this.scene.add(allySprite);

      // 蓝城堡可点击招募碰撞盒 + 悬停金圈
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

      // 5. 最右侧：敌方红顶暗黑城堡（立体 3D 黑曜高台 + 高清魔王城堡立牌）
      const enemyTex = this.atlas.getSingleTexture("enemyCastle", "#8a2626", "红堡");
      const enemyPlinth = new THREE.Mesh(
        new THREE.BoxGeometry(11.5, 0.7, 12.2),
        new THREE.MeshLambertMaterial({ color: 0x3b313a })
      );
      enemyPlinth.position.set(WORLD.ENEMY_CASTLE_X + 2.5, 0.35, 0);
      this.scene.add(enemyPlinth);
      const enemySprite = new THREE.Mesh(
        new THREE.PlaneGeometry(11.2, 10.4),
        new THREE.MeshBasicMaterial({ map: enemyTex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide })
      );
      enemySprite.position.set(WORLD.ENEMY_CASTLE_X + 2.5, 5.5, -0.5);
      enemySprite.rotation.x = -0.22;
      this.scene.add(enemySprite);

      // 6. 沿途 3D 装饰景物（松树、秋枫、椰子树、火把石柱、石块）
      this.decorateScenery();
    }

    decorateScenery() {
      const trunkMat = new THREE.MeshLambertMaterial({ color: 0x6b4426 });
      const pineMat1 = new THREE.MeshLambertMaterial({ color: 0x2f7d3a });
      const pineMat2 = new THREE.MeshLambertMaterial({ color: 0x3e9648 });
      const autumnMat1 = new THREE.MeshLambertMaterial({ color: 0xc97b28 });
      const autumnMat2 = new THREE.MeshLambertMaterial({ color: 0xb84a2a });
      const palmMat = new THREE.MeshLambertMaterial({ color: 0x4fa842 });
      const rockMat = new THREE.MeshLambertMaterial({ color: 0x7a7d84 });
      const darkPillarMat = new THREE.MeshLambertMaterial({ color: 0x362b34 });

      const addPine = (x, z, sc = 1, autumn = false) => {
        const g = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.25, 1.1, 6), trunkMat);
        trunk.position.y = 0.55;
        const c1 = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.8, 7), autumn ? autumnMat1 : pineMat1);
        c1.position.y = 1.75;
        const c2 = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.5, 7), autumn ? autumnMat2 : pineMat2);
        c2.position.y = 2.7;
        const sh = new THREE.Mesh(this.shadowGeo, this.shadowMat);
        sh.rotation.x = -Math.PI / 2;
        sh.scale.set(2.3, 2.3, 1);
        sh.position.y = 0.03;
        g.add(sh, trunk, c1, c2);
        g.position.set(x, 0, z);
        g.scale.setScalar(sc);
        this.scene.add(g);
        this.swayTrees.push({ mesh: g, phase: Math.random() * Math.PI * 2 });
      };

      const addPalm = (x, z, sc = 1) => {
        const g = new THREE.Group();
        const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, 2.5, 6), trunkMat);
        trunk.position.y = 1.25;
        trunk.rotation.z = 0.14;
        g.add(trunk);
        for (let i = 0; i < 5; i++) {
          const leaf = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.14, 0.45), palmMat);
          const ang = (i / 5) * Math.PI * 2;
          leaf.position.set(Math.cos(ang) * 0.65 - 0.15, 2.5, Math.sin(ang) * 0.65);
          leaf.rotation.y = -ang;
          leaf.rotation.z = -0.35;
          g.add(leaf);
        }
        g.position.set(x, 0, z);
        g.scale.setScalar(sc);
        this.scene.add(g);
        this.swayTrees.push({ mesh: g, phase: Math.random() * Math.PI * 2 });
      };

      const addTorchPillar = (x, z) => {
        const g = new THREE.Group();
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.2, 0.8), darkPillarMat);
        col.position.y = 1.1;
        const flame = new THREE.Mesh(
          new THREE.OctahedronGeometry(0.42, 0),
          new THREE.MeshBasicMaterial({ color: 0xff6b26 })
        );
        flame.position.y = 2.55;
        g.add(col, flame);
        g.position.set(x, 0, z);
        this.scene.add(g);
        this.fireFlames.push({ mesh: flame, phase: Math.random() * 6 });
      };

      // 村庄周围翠绿松树
      for (let x = -14; x <= 22; x += 5.5) {
        addPine(x + (Math.random() - 0.5) * 2, -13.2 - Math.random() * 3.5, 0.95 + Math.random() * 0.35);
        addPine(x + (Math.random() - 0.5) * 2, 12.8 + Math.random() * 3.5, 0.95 + Math.random() * 0.35);
      }
      // 迷雾森林密林（为图一两侧 z = ±8.0 的 6 块农田/投石机前线地皮留出整洁林间空地！）
      for (let x = 25; x <= 47; x += 3.8) {
        addPine(x, -11.8 - Math.random() * 4.5, 1.0 + Math.random() * 0.42, false);
        addPine(x + 1.2, 11.8 + Math.random() * 4.5, 1.0 + Math.random() * 0.42, false);
      }
      // 秘境古道秋枫林与石块
      for (let x = 49; x <= 71; x += 4.2) {
        addPine(x, -8.4 - Math.random() * 4.5, 1.0 + Math.random() * 0.4, true);
        addPine(x + 1.4, 8.4 + Math.random() * 4.5, 1.0 + Math.random() * 0.4, true);
        const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55, 0), rockMat);
        rock.position.set(x, 0.3, (Math.random() > 0.5 ? 1 : -1) * (6.6 + Math.random() * 1.4));
        this.scene.add(rock);
      }
      // 海盗海岸椰子树
      for (let x = 73; x <= 93; x += 5.2) {
        addPalm(x, 8.4 + Math.random() * 4.2, 0.95 + Math.random() * 0.3);
        if (x < 77 || x > 90) addPalm(x, -7.2, 0.9);
      }
      // 红城堡要塞燃烧火把石柱
      for (let x = 96; x <= 112; x += 4.5) {
        addTorchPillar(x, -7.2);
        addTorchPillar(x, 7.2);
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

    // 边界主城墙（通关图一后在 X = 48.0 交界处拔地而起，含拱门、南北箭楼、垛口与 3 名驻守士兵！）
    buildBorderWall() {
      const group = new THREE.Group();
      group.position.set(WORLD.WALL_X, 0, 0);
      group.visible = false;

      const stoneMain = new THREE.MeshLambertMaterial({ color: 0x9aa0a8 });
      const stoneDark = new THREE.MeshLambertMaterial({ color: 0x6f747d });
      const roofBlue = new THREE.MeshLambertMaterial({ color: 0x2f68bd });

      const intact = new THREE.Group();
      // 左右城墙翼段（中间留拱门让己方大军畅行出征）
      [-3.85, 3.85].forEach((wz) => {
        const seg = new THREE.Mesh(new THREE.BoxGeometry(1.75, 2.55, 3.8), stoneMain);
        seg.position.set(0, 1.275, wz);
        intact.add(seg);
      });
      // 中央城门过道顶拱梁
      const lintel = new THREE.Mesh(new THREE.BoxGeometry(1.85, 1.05, 4.1), stoneDark);
      lintel.position.set(0, 2.08, 0);
      intact.add(lintel);

      // 城顶女墙垛口
      for (let cz = -5.4; cz <= 5.5; cz += 1.2) {
        const merlon = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.52, 0.62), stoneDark);
        merlon.position.set(0.68, 2.82, cz);
        intact.add(merlon);
      }

      // 南北双端瞭望石塔 + 蓝色王国战旗
      [-6.0, 6.0].forEach((tz) => {
        const tower = new THREE.Mesh(new THREE.BoxGeometry(2.2, 3.4, 2.1), stoneDark);
        tower.position.set(0, 1.7, tz);
        const cap = new THREE.Mesh(new THREE.ConeGeometry(1.7, 1.35, 4), roofBlue);
        cap.rotation.y = Math.PI / 4;
        cap.position.set(0, 4.08, tz);
        intact.add(tower, cap);
      });

      // 城墙顶 3 名驻守士兵纸片立绘（根据 wallGarrison 实时切换职业贴图！）
      const garrisonMeshes = [];
      [-3.1, 0, 3.1].forEach((gz) => {
        const mat = new THREE.MeshBasicMaterial({ transparent: true, alphaTest: 0.15, side: THREE.DoubleSide });
        const sp = new THREE.Mesh(this.planeGeo, mat);
        sp.position.set(0.1, 3.15, gz);
        sp.scale.set(1.05, 1.05, 1);
        sp.rotation.x = -0.25;
        sp.visible = false;
        intact.add(sp);
        garrisonMeshes.push({ mesh: sp, mat, lastJob: null });
      });

      // 城墙被反攻攻破后的废墟状态
      const rubble = new THREE.Group();
      rubble.visible = false;
      for (let rz = -5.0; rz <= 5.0; rz += 1.4) {
        const blk = new THREE.Mesh(new THREE.DodecahedronGeometry(0.55 + (Math.abs(rz) % 0.3), 0), stoneDark);
        blk.position.set((Math.random() - 0.5) * 0.8, 0.35, rz);
        rubble.add(blk);
      }

      // 悬停高亮光圈 + 透明射线点击盒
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
          slot.mat.map = this.atlas.getCellTexture("heroes", 2, 3, def.row, def.col, def.color, def.name[0]);
          slot.mat.needsUpdate = true;
        }
        slot.mesh.position.y = 3.1 + Math.sin(ws.time * 4 + i * 1.7) * 0.05;
      }
    }

    buildCamps() {
      const poleMat = new THREE.MeshLambertMaterial({ color: 0x5c3b20 });
      for (const camp of CAMPS) {
        const group = new THREE.Group();
        group.position.set(camp.x, 0, -6.1);

        // 地面据点边界光圈
        const zone = new THREE.Mesh(
          new THREE.RingGeometry(1.1, 1.45, 24),
          new THREE.MeshBasicMaterial({ color: 0xe64949, transparent: true, opacity: 0.55, side: THREE.DoubleSide })
        );
        zone.rotation.x = -Math.PI / 2;
        zone.position.set(0, 0.04, 6.1);
        group.add(zone);

        // 战旗杆 + 飘动旗帜
        const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, camp.isBoss ? 4.4 : 3.3, 6), poleMat);
        pole.position.y = camp.isBoss ? 2.2 : 1.65;
        const flagMat = new THREE.MeshLambertMaterial({ color: 0xd93232, side: THREE.DoubleSide });
        const flag = new THREE.Mesh(new THREE.PlaneGeometry(camp.isBoss ? 2.0 : 1.45, camp.isBoss ? 1.15 : 0.85), flagMat);
        flag.position.set(camp.isBoss ? 1.0 : 0.72, camp.isBoss ? 3.8 : 2.85, 0);
        group.add(pole, flag);

        // 敌方小营帐 / 瞭望木塔
        const tent = new THREE.Mesh(
          new THREE.ConeGeometry(camp.isBoss ? 1.55 : 1.1, camp.isBoss ? 2.1 : 1.45, 4),
          new THREE.MeshLambertMaterial({ color: camp.isBoss ? 0x6b1d26 : 0x8c3a32 })
        );
        tent.rotation.y = Math.PI / 4;
        tent.position.set(-1.3, camp.isBoss ? 1.05 : 0.72, -0.6);
        group.add(tent);

        this.scene.add(group);
        this.campObjs.push({ camp, group, zone, flag, flagMat, tent, captured: false });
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
          c.flagMat.color.setHex(isCap ? 0x2f8cff : 0xd93232);
          c.zone.material.color.setHex(isCap ? 0x4cc2ff : 0xe64949);
          c.tent.visible = !isCap;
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
      const tex = this.atlas.getCellTexture(
        isAlly ? "heroes" : "enemies", 2, 3, def.row, def.col, def.color, def.name[0]
      );
      const mat = new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        alphaTest: 0.15,
        side: THREE.DoubleSide
      });
      const sprite = new THREE.Mesh(this.planeGeo, mat);
      sprite.rotation.x = -0.28;

      // Boss 脚底红圈 / 晋升金圈
      const aura = new THREE.Mesh(
        this.ringGeo,
        new THREE.MeshBasicMaterial({ color: u.boss ? 0xff3b54 : 0xffd754, transparent: true, opacity: 0.72, side: THREE.DoubleSide })
      );
      aura.rotation.x = -Math.PI / 2;
      aura.position.y = 0.045;
      aura.visible = !!u.boss;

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
      return { group: g, sh, sprite, mat, aura, elemMesh, lastJob: u.jobId || u.enemyId, lastElem: null };
    }

    syncUnits(allies, enemies, time) {
      const alive = new Set();
      const all = allies.concat(enemies);
      for (const u of all) {
        if (u.state === "healing") continue;
        // 超出当前镜头可视范围两侧 36 格的远端单位暂不占用 WebGL 渲染开销（282+ 密怪流畅 60 帧！）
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
          v.mat.map = this.atlas.getCellTexture(
            u.side === "ally" ? "heroes" : "enemies", 2, 3, u.def.row, u.def.col, u.def.color, u.def.name[0]
          );
          v.mat.needsUpdate = true;
        }

        // 面积缩小至原版 1/4（宽高各约 0.53 倍：0.86 -> 0.46，Boss 0.56），轻松容纳近三百微缩大军！
        const promoScale = 1 + (u.stars || 0) * 0.12;
        const baseUnitMult = u.boss ? 0.56 : 0.46;
        const sc = u.def.scale * baseUnitMult * promoScale;
        v.sh.scale.set(sc * 0.68, sc * 0.48, 1);
        const bounce = (u.state === "march" || u.state === "walk_to_dummy" || u.state === "walk_to_rally" || u.state === "retreat" || u.side === "enemy")
          ? Math.abs(Math.sin(u.walkPhase || 0)) * 0.10
          : 0;
        const lunge = u.atkAnim > 0 ? Math.sin((u.atkAnim / 0.22) * Math.PI) * 0.18 * (u.side === "ally" ? 1 : -1) : 0;

        v.group.position.set(u.x + lunge, 0, u.z);
        const flipX = u.side === "ally" && u.state === "retreat" ? -1 : 1;
        v.sprite.scale.set(sc * flipX, sc, 1);
        v.sprite.position.y = sc * 0.48 + bounce;
        v.sprite.rotation.z = u.state === "train"
          ? Math.sin(time * 16 + u.id) * 0.14
          : (bounce > 0.02 ? Math.sin(u.walkPhase || 0) * 0.07 : 0);

        v.mat.opacity = u.state === "retreat" ? 0.72 : 1.0;
        if (u.hitFlash > 0) {
          v.mat.color.setHex(0xffffff);
          v.sprite.scale.multiplyScalar(1.08);
        } else if (u.slowTimer > 0) {
          v.mat.color.setHex(0x9ceeff);
        } else if (u.inspiredTimer > 0) {
          v.mat.color.setHex(0xfff0aa);
        } else if (u.isRaider) {
          v.mat.color.setHex(0xffd0d0);
        } else {
          v.mat.color.setHex(0xffffff);
        }

        if (u.boss || u.elite || u.isRaider || (u.stars && u.stars > 0)) {
          v.aura.visible = true;
          v.aura.scale.setScalar(u.boss ? 0.88 : (u.isRaider ? 0.46 : (u.elite ? 0.56 : 0.42 + (u.stars || 0) * 0.07)));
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
          v.elemMesh.position.y = sc + 0.22 + Math.sin(time * 5 + u.id) * 0.04;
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
        const flip = c.state === "out" ? -1 : 1; // 素材车把朝左，出车向右翻转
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
        // 迷你小金币 (0.56) -> 合并大金币 (0.88) -> 巨型金堆 (1.22)！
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
      // 投射物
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

      // 元素反应/升级扩散光环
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

      // 3D 像素粒子方块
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

      // 镜头平滑移动与缩放
      this.camTargetX = Math.max(-8, Math.min(112, this.camTargetX));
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

      // 树木微风摇曳、篝火跳动、海面波动、海盗船轻摇
      for (const t of this.swayTrees) {
        t.mesh.rotation.z = Math.sin(time * 1.8 + t.phase) * 0.035;
      }
      for (const f of this.fireFlames) {
        f.mesh.scale.setScalar(0.85 + Math.sin(time * 11 + f.phase) * 0.2);
        f.mesh.rotation.y += dt * 4;
      }
      if (this.seaMesh) {
        this.seaMesh.material.map.offset.x = (time * 0.04) % 1;
      }
      if (this.pirateShip) {
        this.pirateShip.rotation.z = Math.sin(time * 1.7) * 0.06;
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

      // 地面磁吸圈更新
      if (this.cursorOnGround && worldState.magnetRadius > 0) {
        this.magnetRing.visible = true;
        this.magnetRing.position.set(this.cursorWorld.x, 0.08, this.cursorWorld.z);
        this.magnetRing.scale.setScalar(worldState.magnetRadius);
        this.magnetRing.material.opacity = worldState.cursorNearDrop ? 0.85 : 0.24;
      } else {
        this.magnetRing.visible = false;
      }

      // 同步所有 3D 实体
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

      // 1. 建筑浮标（仅显示已解锁地皮：村庄 10 块 + 图一通关后 6 块农田/投石机）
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

      // 1.2 边界主城墙浮标与血条（置于北箭楼上方，绝不遮挡城顶 3 名驻守士兵！）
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

          // 城墙耐久血条
          const bw = 96;
          const ratio = ws.wallMaxHp > 0 ? Math.max(0, ws.wallHp / ws.wallMaxHp) : 0;
          ctx.fillStyle = "rgba(12, 10, 12, 0.88)";
          ctx.fillRect(wp.x - bw / 2 - 1, wp.y + 11, bw + 2, 7);
          ctx.fillStyle = ratio > 0.4 ? "#4ec8ff" : "#ff5252";
          ctx.fillRect(wp.x - bw / 2, wp.y + 12, Math.round(bw * ratio), 5);
        }
      }

      // 1.3 蓝城堡血条（反攻期间或城堡受损时醒目展示！）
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

      // 1.5 蓝城堡训兵引导标牌（未点亮自动训兵时显眼提示点击城堡/木桩训兵！）
      const castlePos = this.projectToScreen(WORLD.CASTLE_X - 0.5, 7.6, 0);
      if (castlePos.visible && castlePos.x > -140 && castlePos.x < this.width + 140) {
        const pulse = Math.sin(ws.time * 5.2) * 3;
        const cTxt = ws.autoTrainUnlocked
          ? `⚙️ 自动训兵已开启 (${ws.preparingCount}/${ws.batchTarget})`
          : (ws.preparingCount < ws.batchTarget
            ? `👆 点此城堡或木桩训兵 (${ws.preparingCount}/${ws.batchTarget})`
            : `✅ 队列整备中 (${ws.ralliedCount}/${ws.batchTarget} 已就绪)`);
        ctx.font = "800 12px 'Microsoft YaHei', sans-serif";
        const tw = ctx.measureText(cTxt).width + 16;
        const cy = castlePos.y + (!ws.autoTrainUnlocked && ws.preparingCount < ws.batchTarget ? pulse : 0);
        ctx.fillStyle = ws.autoTrainUnlocked ? "rgba(18, 46, 36, 0.88)" : "rgba(22, 42, 74, 0.92)";
        ctx.fillRect(castlePos.x - tw / 2, cy - 12, tw, 22);
        ctx.strokeStyle = ws.autoTrainUnlocked ? "#6ef2a8" : "#7ed8ff";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(castlePos.x - tw / 2, cy - 12, tw, 22);
        ctx.fillStyle = ws.autoTrainUnlocked ? "#b8ffd4" : "#fff1a8";
        ctx.textAlign = "center";
        ctx.fillText(cTxt, castlePos.x, cy + 3);
      }

      // 2. 满编集结进度浮标（位于训练场右侧集结线木栅栏处，不遮挡北排圣光教堂标牌）
      const rallyPos = this.projectToScreen(WORLD.RALLY_X, 0.85, -5.35);
      if (rallyPos.visible && rallyPos.x > -140 && rallyPos.x < this.width + 140) {
        const txt = ws.activeBattleCount > 0
          ? `⚔️ 前线作战中 (${ws.activeBattleCount}/${ws.batchTarget}) · 候补 ${ws.ralliedCount}/${ws.batchTarget}`
          : (ws.ralliedCount > 0
            ? `🎺 已集结 ${ws.ralliedCount}/${ws.batchTarget} · 点「立即发兵」冲锋!`
            : `🎺 集结待命 ${ws.ralliedCount}/${ws.batchTarget}`);
        ctx.font = "800 12px 'Microsoft YaHei', sans-serif";
        const tw = ctx.measureText(txt).width + 16;
        ctx.fillStyle = ws.ralliedCount > 0 && ws.activeBattleCount === 0 ? "rgba(20, 62, 34, 0.92)" : "rgba(38, 22, 10, 0.88)";
        ctx.fillRect(rallyPos.x - tw / 2, rallyPos.y - 12, tw, 22);
        ctx.strokeStyle = ws.ralliedCount > 0 && ws.activeBattleCount === 0 ? "#7ff2a6" : "#ffd659";
        ctx.lineWidth = 1.6;
        ctx.strokeRect(rallyPos.x - tw / 2, rallyPos.y - 12, tw, 22);
        ctx.fillStyle = ws.ralliedCount > 0 && ws.activeBattleCount === 0 ? "#d2ffe0" : "#ffe587";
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
        if (a.state === "healing") continue;
        const headY = a.def.scale * 0.46 * (1 + (a.stars || 0) * 0.12) + 0.24;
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
        const headY = e.def.scale * (e.boss ? 0.56 : 0.46) + 0.22;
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

      // 4.5 合并后的大金币 / 巨型金堆面额小标签（一眼看出点它爆赚！）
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

      // 5. 全图所有未占领据点旗牌与剩余怪数（直观呈现 12 关平铺压迫感！）
      const campRem = ws.campRemaining || [];
      for (let i = ws.capturedCamps; i < CAMPS.length; i++) {
        const camp = CAMPS[i];
        const rem = campRem[i] || 0;
        if (rem <= 0) continue;
        const cp = this.projectToScreen(camp.x, camp.isBoss ? 5.2 : 4.1, -6.1);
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

      // 6. 飞往左上角资源栏的金币/宝石光轨（极致捡金币爽感！）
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

      // 7. 飘浮伤害数字、元素反应特效字、捡币暴击提示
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
