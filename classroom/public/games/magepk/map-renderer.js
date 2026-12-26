// 星穹皇宫大露台 (1280×480) 多层视差像素大地图渲染 + 三大动态机关 + 迷你小地图
import { hex, TAU, lerp } from "./pixelfx-core/index.js";

export function createPalaceMapRenderer(SIM) {
  const { WORLD, PLATFORMS, PILLARS, UPDRAFTS, PORTALS, ORB_SPAWN } = SIM;
  const W = WORLD.width, H = WORLD.height, GY = WORLD.groundY;

  // 1) 远景星夜穹顶层（视差 0.25x，预渲染一次）
  const skyCv = document.createElement("canvas");
  skyCv.width = 960; skyCv.height = H;
  const sCtx = skyCv.getContext("2d");
  {
    const bands = ["#070b17", "#0b1024", "#101733", "#152042", "#1b2852", "#223161", "#2a3869"];
    const bh = Math.ceil(H / bands.length);
    bands.forEach((c, i) => { sCtx.fillStyle = c; sCtx.fillRect(0, i * bh, 960, bh + 1); });

    // 星云淡光带
    sCtx.fillStyle = "rgba(105, 82, 196, 0.14)";
    sCtx.fillRect(110, 56, 360, 26);
    sCtx.fillRect(520, 88, 300, 20);
    sCtx.fillStyle = "rgba(88, 178, 255, 0.10)";
    sCtx.fillRect(220, 92, 420, 18);

    // 巨大银弯月与星环
    sCtx.fillStyle = "rgba(255, 240, 188, 0.12)";
    sCtx.beginPath(); sCtx.arc(740, 88, 44, 0, TAU); sCtx.fill();
    sCtx.fillStyle = "#fff4cc";
    sCtx.beginPath(); sCtx.arc(740, 88, 26, 0, TAU); sCtx.fill();
    sCtx.fillStyle = "#0f1630";
    sCtx.beginPath(); sCtx.arc(750, 82, 22, 0, TAU); sCtx.fill();

    // 漫天像素星点
    for (let i = 0; i < 65; i++) {
      const sx = (i * 137 + 41) % 948 + 6;
      const sy = (i * 73 + 19) % 245 + 10;
      sCtx.fillStyle = i % 4 === 0 ? "#ffeaa8" : i % 3 === 0 ? "#9ad8ff" : "#d8e6ff";
      const sz = i % 7 === 0 ? 2 : 1;
      sCtx.fillRect(sx, sy, sz, sz);
    }
  }

  // 2) 中景宏伟哥特皇宫教堂剪影群（视差 0.55x，预渲染一次）
  const midCv = document.createElement("canvas");
  midCv.width = 1120; midCv.height = H;
  const mCtx = midCv.getContext("2d");
  {
    const baseY = GY - 10;
    // 远山与城堡城墙基座
    mCtx.fillStyle = "#0e1428";
    mCtx.fillRect(0, baseY - 70, 1120, 80);

    // 中央星象大教堂穹顶 + 两侧连绵哥特尖塔
    const towers = [
      [30, 185, 48, 34], [105, 225, 36, 26], [170, 160, 56, 42], [260, 210, 42, 30],
      [340, 175, 52, 38], [435, 195, 44, 30], [505, 128, 110, 0], // 中央大穹顶
      [645, 195, 44, 30], [725, 175, 52, 38], [818, 210, 42, 30],
      [892, 160, 56, 42], [978, 225, 36, 26], [1038, 185, 48, 34],
    ];
    for (const [tx, ty, tw, spireH] of towers) {
      mCtx.fillStyle = "#121a33";
      mCtx.fillRect(tx, ty, tw, baseY - ty);
      mCtx.fillStyle = "#192345";
      mCtx.fillRect(tx, ty, 5, baseY - ty); // 左侧月光受光棱边

      if (spireH > 0) {
        mCtx.fillStyle = "#121a33";
        mCtx.beginPath();
        mCtx.moveTo(tx - 5, ty);
        mCtx.lineTo(tx + tw / 2, ty - spireH);
        mCtx.lineTo(tx + tw + 5, ty);
        mCtx.closePath();
        mCtx.fill();
        // 金色塔尖装饰
        mCtx.fillStyle = "#c9942e";
        mCtx.fillRect(tx + Math.floor(tw / 2) - 1, ty - spireH - 7, 2, 8);
      } else {
        // 皇家大穹顶
        mCtx.fillStyle = "#172142";
        mCtx.beginPath();
        mCtx.arc(tx + tw / 2, ty + 8, tw * 0.46, Math.PI, 0);
        mCtx.fill();
        mCtx.fillStyle = "#c9942e";
        mCtx.fillRect(tx + tw / 2 - 2, ty - tw * 0.46 - 8, 4, 18);
        // 彩绘玫瑰大窗
        mCtx.fillStyle = "#f2cb61";
        mCtx.beginPath(); mCtx.arc(tx + tw / 2, ty + 36, 13, 0, TAU); mCtx.fill();
        mCtx.fillStyle = "#4d78d6";
        mCtx.beginPath(); mCtx.arc(tx + tw / 2, ty + 36, 9, 0, TAU); mCtx.fill();
        mCtx.fillStyle = "#ffe8a3";
        mCtx.fillRect(tx + tw / 2 - 1, ty + 24, 2, 24);
        mCtx.fillRect(tx + tw / 2 - 12, ty + 35, 24, 2);
      }

      // 温暖城堡长窗
      mCtx.fillStyle = "#d9a94a";
      const cols = tw > 48 ? 2 : 1;
      for (let c = 0; c < cols; c++) {
        const wx = tx + Math.floor(((c + 1) * tw) / (cols + 1)) - 2;
        for (let wy = ty + 22; wy < baseY - 40; wy += 26) {
          mCtx.fillRect(wx, wy, 4, 10);
        }
      }
    }
  }

  // 3) 前景真实大地图地形层（1280×480，1:1 对齐所有平台/掩体/灯柱/地面！）
  const fgCv = document.createElement("canvas");
  fgCv.width = W; fgCv.height = H;
  const fCtx = fgCv.getContext("2d");

  // 3.1 皇家露台雕花石栏杆 + 6 座魔导火盆石柱
  fCtx.fillStyle = "#1d243b";
  fCtx.fillRect(0, GY - 18, W, 18);
  fCtx.fillStyle = "#313b5e";
  fCtx.fillRect(0, GY - 21, W, 4);
  fCtx.fillStyle = "#485685";
  fCtx.fillRect(0, GY - 21, W, 1);
  for (let x = 14; x < W; x += 26) {
    fCtx.fillStyle = "#262f4d";
    fCtx.fillRect(x, GY - 17, 9, 17);
    fCtx.fillStyle = "#38446b";
    fCtx.fillRect(x, GY - 17, 2, 17);
  }
  const braziers = [46, 398, 640, 882, 1234];
  for (const bx of braziers) {
    const h = bx === 640 ? 48 : 84;
    fCtx.fillStyle = "#232b45";
    fCtx.fillRect(bx - 6, GY - h, 12, h);
    fCtx.fillStyle = "#39466e";
    fCtx.fillRect(bx - 6, GY - h, 3, h);
    fCtx.fillStyle = "#3e4b75";
    fCtx.fillRect(bx - 9, GY - h - 5, 18, 6);
    fCtx.fillStyle = "#c9942e";
    fCtx.fillRect(bx - 6, GY - h - 11, 12, 6);
    fCtx.fillStyle = "#f2cb61";
    fCtx.fillRect(bx - 5, GY - h - 11, 4, 4);
  }

  // 3.2 主石砖决斗大道
  fCtx.fillStyle = "#1e1c30";
  fCtx.fillRect(0, GY, W, H - GY);
  fCtx.fillStyle = "#3f395c";
  fCtx.fillRect(0, GY, W, 4);
  fCtx.fillStyle = "#5c5385";
  fCtx.fillRect(0, GY, W, 1);
  // 中央皇家鎏金决斗纹章线
  fCtx.fillStyle = "#c9942e";
  fCtx.fillRect(W / 2 - 76, GY + 1, 152, 3);
  fCtx.fillStyle = "#ffe89e";
  fCtx.fillRect(W / 2 - 22, GY + 1, 44, 2);
  // 石砖缝隙
  fCtx.fillStyle = "#141222";
  for (let row = 0; row < 5; row++) {
    const ry = GY + 5 + row * 10;
    fCtx.fillRect(0, ry + 9, W, 1);
    const off = (row % 2) * 20;
    for (let x = off; x < W; x += 40) fCtx.fillRect(x, ry, 1, 10);
  }

  // 3.3 精雕多层单向浮空魔法石台（100% 对齐 PLATFORMS 物理坐标！）
  for (const pl of PLATFORMS) {
    const pw = pl.x2 - pl.x1;
    const isRoyal = pl.style === "royal";
    const isCrystal = pl.style === "crystal";
    // 顶部踏面高光 + 石台主体
    fCtx.fillStyle = isRoyal ? "#352f59" : isCrystal ? "#23365e" : "#2b304d";
    fCtx.fillRect(pl.x1, pl.y, pw, 12);
    fCtx.fillStyle = isRoyal ? "#f2cb61" : isCrystal ? "#75d4ff" : "#6c7ab0";
    fCtx.fillRect(pl.x1, pl.y, pw, 2);
    fCtx.fillStyle = isRoyal ? "#9a6c22" : isCrystal ? "#337ab5" : "#444d75";
    fCtx.fillRect(pl.x1, pl.y + 2, pw, 2);
    // 下缘锯齿鎏金收边 + 浮空底托
    fCtx.fillStyle = "#131729";
    fCtx.fillRect(pl.x1 + 6, pl.y + 12, pw - 12, 4);
    fCtx.fillStyle = isRoyal ? "#c9942e" : isCrystal ? "#4eb4eb" : "#566396";
    for (let x = pl.x1 + 14; x < pl.x2 - 14; x += 24) {
      fCtx.fillRect(x, pl.y + 6, 8, 3);
    }
    // 左右雕花端头
    fCtx.fillStyle = "#c9942e";
    fCtx.fillRect(pl.x1 - 2, pl.y - 1, 4, 13);
    fCtx.fillRect(pl.x2 - 2, pl.y - 1, 4, 13);

    // 中路皇家高台：中央宝珠圣坛基座
    if (isRoyal) {
      const cx = Math.round((pl.x1 + pl.x2) / 2);
      fCtx.fillStyle = "#423a6b";
      fCtx.fillRect(cx - 22, pl.y - 5, 44, 5);
      fCtx.fillStyle = "#f2cb61";
      fCtx.fillRect(cx - 18, pl.y - 6, 36, 2);
    }
  }

  // 3.4 两座低矮符文石盾掩体（100% 对齐 PILLARS 物理坐标！）
  for (const pil of PILLARS) {
    const pw = pil.x2 - pil.x1, ph = pil.yBot - pil.yTop;
    fCtx.fillStyle = "#110f1f";
    fCtx.fillRect(pil.x1 - 1, pil.yTop - 1, pw + 2, ph + 1);
    fCtx.fillStyle = "#31395c";
    fCtx.fillRect(pil.x1, pil.yTop, pw, ph);
    fCtx.fillStyle = "#526094";
    fCtx.fillRect(pil.x1, pil.yTop, 4, ph);
    fCtx.fillStyle = "#c9942e";
    fCtx.fillRect(pil.x1 - 2, pil.yTop, pw + 4, 4);
    fCtx.fillRect(pil.x1 - 2, pil.yBot - 5, pw + 4, 5);
    // 盾面发光防护符文
    const cx = Math.round((pil.x1 + pil.x2) / 2);
    fCtx.fillStyle = "#76d7ff";
    fCtx.fillRect(cx - 1, pil.yTop + 12, 2, 22);
    fCtx.fillRect(cx - 5, pil.yTop + 19, 10, 2);
    fCtx.fillRect(cx - 3, pil.yTop + 27, 6, 2);
  }

  // 合成视口大小的静态背景缓冲（供 pixelfx composite 做底图）
  const viewBgCv = document.createElement("canvas");
  let viewBgCtx = null;
  let viewBgU32 = null;

  // 纯 GPU 直接绘制三层视差皇宫大地图到主画布（零 getImageData 管线阻塞，比旧版快 10x+！）
  function drawBackgroundToContext(c, camX, camY, viewW, viewH) {
    c.imageSmoothingEnabled = false;
    const sx = Math.round(camX * 0.25);
    const sy = Math.round(camY * 0.25);
    c.drawImage(skyCv, sx, sy, viewW, viewH, 0, 0, viewW, viewH);
    const mx = Math.round(camX * 0.55);
    const my = Math.round(camY * 0.68);
    c.drawImage(midCv, mx, my, viewW, viewH, 0, 0, viewW, viewH);
    c.drawImage(fgCv, Math.round(camX), Math.round(camY), viewW, viewH, 0, 0, viewW, viewH);
  }

  // 保留兼容旧接口（仅在需要 CPU 缓冲时使用）
  function renderBackgroundForCamera(camX, camY, viewW, viewH) {
    if (viewBgCv.width !== viewW || viewBgCv.height !== viewH) {
      viewBgCv.width = viewW;
      viewBgCv.height = viewH;
      viewBgCtx = viewBgCv.getContext("2d");
    }
    const c = viewBgCtx;
    c.imageSmoothingEnabled = false;
    // 1) 远景星幕（0.25x 视差）
    const sx = Math.round(camX * 0.25);
    const sy = Math.round(camY * 0.25);
    c.drawImage(skyCv, sx, sy, viewW, viewH, 0, 0, viewW, viewH);
    // 2) 中景皇家教堂群（0.55x 视差）
    const mx = Math.round(camX * 0.55);
    const my = Math.round(camY * 0.68);
    c.drawImage(midCv, mx, my, viewW, viewH, 0, 0, viewW, viewH);
    // 3) 前景真实地形（1.0x 精确世界坐标）
    c.drawImage(fgCv, Math.round(camX), Math.round(camY), viewW, viewH, 0, 0, viewW, viewH);

    const raw = c.getImageData(0, 0, viewW, viewH).data;
    if (!viewBgU32 || viewBgU32.length !== viewW * viewH) {
      viewBgU32 = new Uint32Array(viewW * viewH);
    }
    viewBgU32.set(new Uint32Array(raw.buffer));
    return viewBgU32;
  }

  // 实时绘制大地图中的动态魔导机关（直接画在 pixelfx 世界坐标 Painter 上，带加性辉光！）
  function drawDynamicMapElements(p, clock, orb, orbTimer, fighters) {
    // 1) 5 座火盆跳动火焰
    const flameH = 4.2 + Math.sin(clock * 14) * 1.4;
    for (const bx of braziers) {
      const h = bx === 640 ? 48 : 84;
      p.place(bx, GY - h - 12, false);
      p.circle(0, -1, 3.2, hex("#ff7b24"), 0.88);
      p.circle(0, -flameH * 0.55, 1.8, hex("#fff09c"), 0.92);
      p.glow(0, -2, 24, hex("#ff8833"), 0.28);
    }

    // 2) 机关 1：双侧风语上升气流柱（旋转翡翠风丝 + 底部法环）
    for (const u of UPDRAFTS) {
      const cx = (u.x1 + u.x2) / 2;
      const spanH = u.yBot - u.yTop;
      p.place(cx, u.yBot, false);
      p.glow(0, -6, 30, hex("#46d99a"), 0.24);
      p.ellipse(0, 0, 22, 5, hex("#49c48d"), 0.72);
      p.ellipse(0, 0, 14, 3.2, hex("#aefad5"), 0.85);
      // 上升流光风丝
      for (let i = 0; i < 9; i++) {
        const phase = (clock * 1.35 + i / 9) % 1;
        const py = -phase * spanH;
        const sway = Math.sin(clock * 5.2 + i * 1.9 + phase * 6) * 16;
        const al = Math.sin(phase * Math.PI) * 0.85;
        if (al > 0.12) {
          p.line(sway, py, sway * 0.85, py + 14, i % 2 ? hex("#8ef0be") : hex("#d6ffea"), al);
          if (i % 3 === 0) p.dot(sway + 4, py - 4, hex("#ffffff"), al);
        }
      }
    }

    // 3) 机关 2：4 座皇家星界传送阵（底角 ↔ 对角线高台）
    for (const pt of PORTALS) {
      const col = hex(pt.color);
      const near = fighters.some((f) => f && f.state !== "ko" && Math.abs(f.x - pt.x) <= 28 && Math.abs(f.y - pt.y) <= 26);
      p.place(pt.x, pt.y, false);
      p.glow(0, -10, near ? 34 : 22, col, near ? 0.42 : 0.24);
      // 旋转双圈星门底座
      for (let i = 0; i < 16; i++) {
        const a0 = (i / 16) * TAU + clock * 2.2;
        const a1 = ((i + 0.6) / 16) * TAU + clock * 2.2;
        p.line(Math.cos(a0) * 18, Math.sin(a0) * 4.8, Math.cos(a1) * 18, Math.sin(a1) * 4.8, col, 0.9);
      }
      // 轻柔星光竖纹
      for (let k = -1; k <= 1; k++) {
        const ph = (clock * 1.8 + (k + 1) * 0.33) % 1;
        const ly = -ph * 32;
        const al = Math.sin(ph * Math.PI) * (near ? 0.9 : 0.55);
        p.line(k * 7, ly, k * 7, ly + 8, hex("#ffffff"), al);
      }
    }

    // 4) 机关 3：中路高台星辰魔力宝珠
    if (orb) {
      const bob = Math.sin(clock * 4.2) * 4;
      const col = hex(orb.color);
      p.place(orb.x, Math.round(orb.y + bob), false);
      p.glow(0, 0, 34, col, 0.52);
      // 旋转菱形魔导宝珠 + 外星环
      p.arc(0, 0, 12, 1.2, clock * 3, clock * 3 + 2.5, hex("#ffffff"), 0.85);
      p.arc(0, 0, 12, 1.2, clock * 3 + Math.PI, clock * 3 + Math.PI + 2.5, col, 0.85);
      p.tri(0, -8, 7, 0, -7, 0, col, 1);
      p.tri(0, 8, 7, 0, -7, 0, col, 0.9);
      p.circle(0, -1, 3.2, hex("#ffffff"), 0.95);
    } else if (orbTimer > 0 && orbTimer <= 12) {
      // 圣坛充能微光
      const pct = 1 - Math.min(1, orbTimer / 12);
      p.place(ORB_SPAWN.x, ORB_SPAWN.y + 24, false);
      p.ellipse(0, 0, 16 * pct, 3.5 * pct, hex("#f2cb61"), 0.45);
    }
  }

  // 右上角精致半透明迷你小地图（支持 1v1 与最多 8 人多人大战场！）
  function drawMiniMap(ctx, viewW, camX, camY, camViewW, camViewH, fighters, myUserId, orb) {
    const mw = 166, mh = 54;
    const mx = viewW - mw - 10, my = 10;
    const sx = mw / W, sy = mh / H;

    ctx.save();
    ctx.fillStyle = "rgba(9, 13, 24, 0.74)";
    ctx.strokeStyle = "rgba(242, 203, 97, 0.42)";
    ctx.lineWidth = 1;
    ctx.fillRect(mx, my, mw, mh);
    ctx.strokeRect(mx + 0.5, my + 0.5, mw - 1, mh - 1);

    ctx.fillStyle = "rgba(125, 145, 195, 0.55)";
    ctx.fillRect(mx + 2, my + Math.round(GY * sy), mw - 4, 2);
    for (const pl of PLATFORMS) {
      ctx.fillStyle = pl.style === "royal" ? "#f2cb61" : "#7fa4e8";
      ctx.fillRect(mx + Math.round(pl.x1 * sx), my + Math.round(pl.y * sy), Math.max(4, Math.round((pl.x2 - pl.x1) * sx)), 2);
    }
    for (const pt of PORTALS) {
      ctx.fillStyle = pt.color;
      ctx.fillRect(mx + Math.round(pt.x * sx) - 1, my + Math.round(pt.y * sy) - 2, 3, 3);
    }
    if (orb) {
      ctx.fillStyle = orb.color;
      ctx.beginPath(); ctx.arc(mx + orb.x * sx, my + orb.y * sy, 3, 0, TAU); ctx.fill();
    }
    ctx.strokeStyle = "rgba(255, 255, 255, 0.36)";
    ctx.strokeRect(mx + camX * sx, my + camY * sy, camViewW * sx, camViewH * sy);

    for (const f of (fighters || [])) {
      if (!f || f.state === "ko") continue;
      const isMe = myUserId && f.userId === myUserId;
      ctx.fillStyle = isMe ? "#ffe26a" : (f.side === 1 ? "#60a5fa" : "#ff6296");
      ctx.beginPath();
      ctx.arc(mx + f.x * sx, my + (f.y - 20) * sy, isMe ? 3.8 : 3.0, 0, TAU);
      ctx.fill();
    }
    ctx.restore();
  }

  return {
    drawBackgroundToContext,
    renderBackgroundForCamera,
    drawDynamicMapElements,
    drawMiniMap,
    braziers,
  };
}
