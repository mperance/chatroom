/**
 * Reactor Titan Boss: High-Voxel (240~280 voxels) 16-Joint Batched Rig & 60Hz Cross-Fading Animator.
 * Zero-build UMD module usable in both Browser (`window.Fps3dBossModel`) and Node tests (`require`).
 */
(function (root, factory) {
  const exported = factory();
  if (typeof module === "object" && module.exports) {
    module.exports = exported;
  } else {
    root.Fps3dBossModel = exported;
  }
})(typeof globalThis !== "undefined" ? globalThis : window, function () {
  "use strict";

  const ANIM_STATES = [
    "hidden",
    "spawn_intro",
    "idle",
    "walk",
    "melee_smash",
    "charge_prep",
    "charge_run",
    "stunned",
    "laser_prep",
    "laser_sweep",
    "leap_prep",
    "leap_air",
    "leap_slam",
    "overload_channel",
    "death"
  ];

  function clamp(v, min, max) {
    const n = Number(v);
    if (!Number.isFinite(n)) return min;
    return Math.max(min, Math.min(max, n));
  }

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  // Four nonlinear easing curves required by BossAnimator
  function easeInBack(t) {
    const x = clamp(t, 0, 1);
    const c1 = 1.70158;
    const c3 = c1 + 1;
    return c3 * x * x * x - c1 * x * x;
  }

  function easeOutExpo(t) {
    const x = clamp(t, 0, 1);
    return x >= 1 ? 1 : 1 - Math.pow(2, -10 * x);
  }

  function easeInOutCubic(t) {
    const x = clamp(t, 0, 1);
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  function easeOutElastic(t) {
    const x = clamp(t, 0, 1);
    if (x === 0 || x === 1) return x;
    const c4 = (2 * Math.PI) / 3;
    return Math.pow(2, -10 * x) * Math.sin((x * 10 - 0.75) * c4) + 1;
  }

  // Unit cube face definitions (6 faces * 4 vertices = 24 vertices, 36 indices)
  const BOX_FACES = [
    { n: [1, 0, 0], c: [[0.5, -0.5, 0.5], [0.5, -0.5, -0.5], [0.5, 0.5, -0.5], [0.5, 0.5, 0.5]] },
    { n: [-1, 0, 0], c: [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, 1, 0], c: [[-0.5, 0.5, 0.5], [0.5, 0.5, 0.5], [0.5, 0.5, -0.5], [-0.5, 0.5, -0.5]] },
    { n: [0, -1, 0], c: [[-0.5, -0.5, -0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [-0.5, -0.5, 0.5]] },
    { n: [0, 0, 1], c: [[-0.5, -0.5, 0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5], [-0.5, 0.5, 0.5]] },
    { n: [0, 0, -1], c: [[0.5, -0.5, -0.5], [-0.5, -0.5, -0.5], [-0.5, 0.5, -0.5], [0.5, 0.5, -0.5]] }
  ];

  function rotateVecXYZ(vx, vy, vz, rx, ry, rz) {
    let x = vx;
    let y = vy;
    let z = vz;
    if (rx) {
      const c = Math.cos(rx), s = Math.sin(rx);
      const ny = y * c - z * s;
      const nz = y * s + z * c;
      y = ny;
      z = nz;
    }
    if (ry) {
      const c = Math.cos(ry), s = Math.sin(ry);
      const nx = x * c + z * s;
      const nz = -x * s + z * c;
      x = nx;
      z = nz;
    }
    if (rz) {
      const c = Math.cos(rz), s = Math.sin(rz);
      const nx = x * c - y * s;
      const ny = x * s + y * c;
      x = nx;
      y = ny;
    }
    return [x, y, z];
  }

  /**
   * Merge an array of voxel boxes into static batched BufferGeometry objects (1 solid + 1 optional emissive).
   * Voxel item format: [w, h, d, x, y, z, colorHex, emissive?, rx?, ry?, rz?]
   */
  function buildMergedGeometryFromVoxels(THREE, voxels) {
    const count = voxels.length;
    if (count === 0) return null;
    const positions = new Float32Array(count * 24 * 3);
    const normals = new Float32Array(count * 24 * 3);
    const colors = new Float32Array(count * 24 * 3);
    const indices = new Uint32Array(count * 36);

    for (let i = 0; i < count; i++) {
      const v = voxels[i];
      const w = v[0], h = v[1], d = v[2];
      const ox = v[3], oy = v[4], oz = v[5];
      const hex = v[6] >>> 0;
      const rx = v[8] || 0;
      const ry = v[9] || 0;
      const rz = v[10] || 0;
      const r = ((hex >> 16) & 255) / 255;
      const g = ((hex >> 8) & 255) / 255;
      const b = (hex & 255) / 255;

      const vBase = i * 24;
      const iBase = i * 36;
      for (let f = 0; f < 6; f++) {
        const face = BOX_FACES[f];
        const [nx, ny, nz] = (rx || ry || rz)
          ? rotateVecXYZ(face.n[0], face.n[1], face.n[2], rx, ry, rz)
          : face.n;
        const fvBase = vBase + f * 4;
        for (let k = 0; k < 4; k++) {
          const corner = face.c[k];
          let px = corner[0] * w;
          let py = corner[1] * h;
          let pz = corner[2] * d;
          if (rx || ry || rz) {
            const rp = rotateVecXYZ(px, py, pz, rx, ry, rz);
            px = rp[0];
            py = rp[1];
            pz = rp[2];
          }
          const idx3 = (fvBase + k) * 3;
          positions[idx3] = px + ox;
          positions[idx3 + 1] = py + oy;
          positions[idx3 + 2] = pz + oz;
          normals[idx3] = nx;
          normals[idx3 + 1] = ny;
          normals[idx3 + 2] = nz;
          colors[idx3] = r;
          colors[idx3 + 1] = g;
          colors[idx3 + 2] = b;
        }
        const fi = iBase + f * 6;
        indices[fi] = fvBase;
        indices[fi + 1] = fvBase + 1;
        indices[fi + 2] = fvBase + 2;
        indices[fi + 3] = fvBase;
        indices[fi + 4] = fvBase + 2;
        indices[fi + 5] = fvBase + 3;
      }
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geom.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
    geom.setAttribute("color", new THREE.BufferAttribute(colors, 3));
    if (THREE.Uint32BufferAttribute) {
      geom.setIndex(new THREE.Uint32BufferAttribute(indices, 1));
    } else {
      geom.setIndex(new THREE.BufferAttribute(indices, 1));
    }
    if (typeof geom.computeBoundingSphere === "function") geom.computeBoundingSphere();
    return geom;
  }

  // Palette constants: CF Titan cybernetic-biomechanical high-contrast palette
  const C_ARMOR = 0x1e293b;
  const C_STEEL = 0x334155;
  const C_TRIM = 0x475569;
  const C_DARK = 0x0f172a;
  const C_HAZARD = 0xf59e0b;
  const C_CAUTION = 0xd97706;
  const C_CRIMSON = 0x991b1b;
  const C_FLESH = 0x6b2737;
  const C_SINEW = 0x4c1d2b;
  const C_BONE = 0xcbd5e1;
  const C_PISTON = 0x94a3b8;
  const C_CYAN = 0x22d3ee;
  const C_ICE = 0xe0f2fe;
  const C_RED_GLOW = 0xef4444;
  const C_ORANGE_GLOW = 0xf97316;

  // Define high-voxel blueprints per skeleton segment (total = 262 voxels across 16 joints)
  function buildSkeletonBlueprints() {
    // 1. pelvis (~20 voxels, single solid batch)
    const pelvisVoxels = [
      [1.46, 0.34, 0.96, 0, 0.02, 0, C_ARMOR],
      [1.56, 0.14, 1.04, 0, 0.14, 0, C_STEEL],
      [0.62, 0.24, 1.08, 0, -0.08, -0.02, C_DARK],
      [0.34, 0.30, 0.26, 0, -0.04, -0.52, C_HAZARD],
      [0.24, 0.12, 0.28, 0, 0.14, -0.50, C_CRIMSON],
      [0.22, 0.34, 0.68, -0.78, 0.02, 0, C_STEEL],
      [0.22, 0.34, 0.68, 0.78, 0.02, 0, C_STEEL],
      [0.14, 0.18, 0.82, -0.84, 0.08, 0, C_HAZARD],
      [0.14, 0.18, 0.82, 0.84, 0.08, 0, C_HAZARD],
      [0.54, 0.26, 0.22, -0.44, -0.02, 0.50, C_TRIM],
      [0.54, 0.26, 0.22, 0.44, -0.02, 0.50, C_TRIM],
      [0.30, 0.22, 0.28, -0.56, -0.18, 0, C_SINEW],
      [0.30, 0.22, 0.28, 0.56, -0.18, 0, C_SINEW],
      [0.16, 0.24, 0.24, -0.68, -0.16, -0.26, C_PISTON, false, 0.3, 0, 0],
      [0.16, 0.24, 0.24, 0.68, -0.16, -0.26, C_PISTON, false, 0.3, 0, 0],
      [0.16, 0.24, 0.24, -0.68, -0.16, 0.26, C_PISTON, false, -0.3, 0, 0],
      [0.16, 0.24, 0.24, 0.68, -0.16, 0.26, C_PISTON, false, -0.3, 0, 0],
      [0.32, 0.10, 0.32, -0.42, 0.20, -0.34, C_SINEW],
      [0.32, 0.10, 0.32, 0.42, 0.20, -0.34, C_SINEW],
      [0.26, 0.16, 0.16, 0, 0.04, 0.54, C_CRIMSON]
    ];

    // 2. torso (~56 voxels: asymmetric left cyber-armor / right bio-ribcage + chest furnace + pipes)
    const torsoVoxels = [
      // Core thorax + waist hydraulic column
      [1.22, 0.36, 0.90, 0, 0.22, 0, C_SINEW],
      [1.76, 1.12, 1.18, 0, 0.94, 0, C_ARMOR],
      [1.92, 0.30, 1.24, 0, 1.38, -0.02, C_STEEL],
      [1.36, 0.24, 0.96, 0, 1.56, -0.02, C_DARK],
      // Abdominal armor plates
      [0.92, 0.14, 0.18, 0, 0.38, -0.52, C_STEEL],
      [0.84, 0.14, 0.18, 0, 0.20, -0.50, C_TRIM],
      [0.14, 0.42, 0.16, -0.48, 0.28, -0.46, C_PISTON, false, 0, 0, -0.18],
      [0.14, 0.42, 0.16, 0.48, 0.28, -0.46, C_PISTON, false, 0, 0, 0.18],
      [0.12, 0.42, 0.16, -0.42, 0.28, 0.46, C_PISTON, false, 0, 0, -0.15],
      [0.12, 0.42, 0.16, 0.42, 0.28, 0.46, C_PISTON, false, 0, 0, 0.15],
      // Left heavy bolted cyber-plate breastplate (chamfered)
      [0.90, 0.98, 0.24, -0.48, 0.98, -0.58, C_STEEL],
      [0.74, 0.22, 0.28, -0.50, 1.38, -0.62, C_TRIM, false, -0.22, 0, 0],
      [0.78, 0.20, 0.26, -0.50, 0.62, -0.60, C_DARK, false, 0.18, 0, 0],
      [0.12, 0.72, 0.14, -0.92, 1.00, -0.44, C_HAZARD],
      [0.16, 0.16, 0.14, -0.78, 1.24, -0.70, C_PISTON],
      [0.16, 0.16, 0.14, -0.78, 0.78, -0.68, C_PISTON],
      [0.42, 0.10, 0.10, -0.46, 1.12, -0.72, C_DARK],
      [0.42, 0.10, 0.10, -0.46, 0.96, -0.72, C_DARK],
      [0.42, 0.10, 0.10, -0.46, 0.80, -0.72, C_DARK],
      // Right mutated bio-flesh pectoral strapped with titanium ribs
      [0.86, 0.94, 0.26, 0.48, 0.96, -0.54, C_FLESH],
      [0.70, 0.56, 0.24, 0.52, 1.02, -0.64, C_SINEW],
      [0.80, 0.14, 0.30, 0.50, 1.28, -0.64, C_TRIM, false, 0, 0, -0.14],
      [0.78, 0.14, 0.30, 0.52, 1.02, -0.66, C_CRIMSON, false, 0, 0, -0.08],
      [0.74, 0.14, 0.28, 0.48, 0.76, -0.64, C_TRIM, false, 0, 0, 0.10],
      [0.16, 0.78, 0.24, 0.90, 0.98, -0.38, C_CRIMSON],
      // Central sternum containment cage & reactor furnace glow
      [0.54, 0.58, 0.20, 0, 0.96, -0.62, C_DARK],
      [0.64, 0.10, 0.16, 0, 1.16, -0.70, C_HAZARD],
      [0.64, 0.10, 0.16, 0, 0.78, -0.70, C_HAZARD],
      [0.10, 0.42, 0.16, -0.26, 0.96, -0.70, C_STEEL],
      [0.10, 0.42, 0.16, 0.26, 0.96, -0.70, C_STEEL],
      [0.36, 0.34, 0.14, 0, 0.96, -0.68, C_CYAN, true],
      [0.18, 0.18, 0.16, 0, 0.96, -0.72, C_ICE, true],
      [0.10, 0.38, 0.10, 0.48, 0.98, -0.72, C_CYAN, true],
      [0.24, 0.08, 0.10, -0.46, 0.96, -0.74, C_CYAN, true],
      // Upper collar armor & cooling pipes
      [0.52, 0.24, 0.44, -0.44, 1.62, 0.10, C_STEEL, false, 0, 0, 0.22],
      [0.52, 0.24, 0.44, 0.44, 1.62, 0.10, C_STEEL, false, 0, 0, -0.22],
      [0.18, 0.62, 0.18, -0.62, 1.72, 0.34, C_PISTON, false, 0.28, 0, -0.18],
      [0.18, 0.62, 0.18, 0.62, 1.72, 0.34, C_PISTON, false, 0.28, 0, 0.18],
      [0.22, 0.26, 0.24, -0.66, 1.98, 0.42, C_DARK],
      [0.22, 0.26, 0.24, 0.66, 1.98, 0.42, C_DARK],
      // Dorsal spine frame & coolant cables
      [0.42, 1.24, 0.26, 0, 0.92, 0.56, C_DARK],
      [0.64, 0.18, 0.22, 0, 1.38, 0.58, C_STEEL],
      [0.60, 0.18, 0.22, 0, 0.48, 0.58, C_STEEL],
      [0.14, 0.92, 0.14, -0.42, 0.92, 0.58, C_CRIMSON],
      [0.14, 0.92, 0.14, 0.42, 0.92, 0.58, C_SINEW],
      [0.10, 0.72, 0.10, -0.58, 0.88, 0.50, C_HAZARD],
      [0.10, 0.72, 0.10, 0.58, 0.88, 0.50, C_HAZARD],
      // Lateral radiator grills
      [0.14, 0.48, 0.68, -0.92, 0.94, 0.14, C_DARK],
      [0.14, 0.48, 0.68, 0.92, 0.94, 0.14, C_SINEW],
      [0.16, 0.08, 0.56, -0.95, 1.08, 0.14, C_ORANGE_GLOW, true],
      [0.16, 0.08, 0.56, -0.95, 0.86, 0.14, C_ORANGE_GLOW, true],
      [0.16, 0.08, 0.56, 0.95, 1.08, 0.14, C_CYAN, true],
      [0.16, 0.08, 0.56, 0.95, 0.86, 0.14, C_CYAN, true],
      // Exposed cervical hydraulic mount
      [0.56, 0.22, 0.54, 0, 1.68, -0.06, C_TRIM],
      [0.24, 0.18, 0.24, -0.18, 1.72, -0.16, C_PISTON],
      [0.24, 0.18, 0.24, 0.18, 1.72, -0.16, C_SINEW]
    ];

    // 3. head (~24 voxels: armored cranium, crimson cyclops optic visor, bone mandible, crest/horns -> max y=+0.50 => total 4.50m)
    const headVoxels = [
      [0.84, 0.64, 0.86, 0, 0.08, 0, C_ARMOR],
      [0.44, 0.62, 0.88, 0.20, 0.08, 0.01, C_FLESH],
      [0.44, 0.68, 0.90, -0.22, 0.10, -0.01, C_STEEL],
      [0.74, 0.16, 0.78, 0, 0.42, 0.02, C_TRIM],
      [0.40, 0.14, 0.82, 0, 0.45, 0, C_HAZARD],
      [0.90, 0.24, 0.44, 0, 0.14, -0.26, C_DARK],
      [0.72, 0.18, 0.28, 0, -0.18, -0.34, C_BONE],
      [0.10, 0.14, 0.10, -0.22, -0.14, -0.46, C_BONE],
      [0.10, 0.16, 0.10, 0, -0.13, -0.48, C_BONE],
      [0.10, 0.14, 0.10, 0.22, -0.14, -0.46, C_BONE],
      [0.58, 0.16, 0.34, 0, -0.28, -0.24, C_SINEW],
      // Crimson glowing cyclops visor & organic mutated eye
      [0.52, 0.13, 0.14, -0.04, 0.15, -0.45, C_RED_GLOW, true],
      [0.22, 0.09, 0.16, -0.04, 0.15, -0.47, C_ICE, true],
      [0.14, 0.12, 0.12, 0.24, 0.14, -0.46, C_HAZARD, true],
      // Armored brow / ear comms / containment bolts
      [0.78, 0.10, 0.20, 0, 0.28, -0.44, C_STEEL, false, 0.22, 0, 0],
      [0.14, 0.34, 0.32, -0.46, 0.10, 0.04, C_TRIM],
      [0.14, 0.34, 0.32, 0.46, 0.10, 0.04, C_CRIMSON],
      [0.08, 0.36, 0.08, -0.44, 0.38, 0.18, C_PISTON, false, -0.25, 0, 0.15],
      [0.08, 0.26, 0.08, 0.42, 0.34, 0.16, C_BONE, false, -0.2, 0, -0.2],
      [0.26, 0.24, 0.22, -0.18, 0.04, 0.44, C_DARK],
      [0.26, 0.24, 0.22, 0.18, 0.04, 0.44, C_SINEW],
      [0.14, 0.28, 0.18, 0, 0.12, 0.46, C_HAZARD],
      [0.12, 0.12, 0.18, -0.34, -0.08, -0.34, C_PISTON],
      [0.12, 0.12, 0.18, 0.34, -0.08, -0.34, C_PISTON]
    ];

    // 4. backCore (~34 voxels: 14 crystal/housing + 4x5 = 20 across 4 deployable armor petals!)
    const backCoreHousingVoxels = [
      [0.92, 0.92, 0.22, 0, 0, -0.04, C_DARK],
      [0.74, 0.74, 0.24, 0, 0, 0.04, C_STEEL],
      [0.22, 0.84, 0.18, -0.44, 0, 0.06, C_HAZARD],
      [0.22, 0.84, 0.18, 0.44, 0, 0.06, C_HAZARD],
      [0.84, 0.20, 0.18, 0, 0.42, 0.06, C_TRIM],
      [0.84, 0.20, 0.18, 0, -0.42, 0.06, C_TRIM]
    ];
    const coreCrystalVoxels = [
      [0.44, 0.56, 0.44, 0, 0, 0.22, C_CYAN, true],
      [0.54, 0.34, 0.54, 0, 0, 0.22, C_CYAN, true, 0, Math.PI / 4, 0],
      [0.34, 0.74, 0.34, 0, 0, 0.22, C_ICE, true],
      [0.26, 0.26, 0.26, -0.26, 0.18, 0.18, C_CYAN, true],
      [0.26, 0.26, 0.26, 0.26, -0.18, 0.18, C_CYAN, true],
      [0.18, 0.18, 0.62, 0, 0, 0.22, C_ICE, true],
      [0.70, 0.10, 0.10, 0, 0, 0.22, C_CYAN, true],
      [0.10, 0.70, 0.10, 0, 0, 0.22, C_CYAN, true]
    ];
    // Each of the 4 petals uses 5 voxels = 20 voxels total (14 + 20 = 34 voxels)
    const makePetalVoxels = (dx, dy) => {
      const rotZ = dx !== 0 ? 0 : Math.PI / 2;
      const sx = dx !== 0 ? Math.sign(dx) : 0;
      const sy = dy !== 0 ? Math.sign(dy) : 0;
      return [
        [dx !== 0 ? 0.22 : 0.64, dy !== 0 ? 0.22 : 0.64, 0.22, dx * 0.36, dy * 0.36, 0.14, C_ARMOR],
        [dx !== 0 ? 0.14 : 0.52, dy !== 0 ? 0.14 : 0.52, 0.26, dx * 0.50, dy * 0.50, 0.18, C_STEEL],
        [dx !== 0 ? 0.12 : 0.38, dy !== 0 ? 0.12 : 0.38, 0.18, dx * 0.22, dy * 0.22, 0.24, C_HAZARD],
        [0.12, 0.12, 0.22, sx * 0.42 + (sy ? 0.20 : 0), sy * 0.42 + (sx ? 0.20 : 0), 0.18, C_CRIMSON, false, 0, 0, rotZ],
        [0.12, 0.12, 0.22, sx * 0.42 - (sy ? 0.20 : 0), sy * 0.42 - (sx ? 0.20 : 0), 0.18, C_CRIMSON, false, 0, 0, rotZ]
      ];
    };

    // 5. shoulderL & shoulderR (~14 voxels each)
    function makeShoulderVoxels(side) {
      const s = side;
      const isLeft = s < 0;
      const baseC = isLeft ? C_ARMOR : C_FLESH;
      const plateC = isLeft ? C_STEEL : C_CRIMSON;
      return [
        [0.74, 0.58, 0.94, 0, 0, 0, baseC],
        [0.84, 0.22, 1.04, s * 0.04, 0.22, 0, plateC, false, 0, 0, -s * 0.18],
        [0.68, 0.18, 0.88, s * 0.08, 0.38, 0, C_HAZARD, false, 0, 0, -s * 0.24],
        [0.24, 0.52, 0.82, s * 0.38, -0.06, 0, C_DARK],
        [0.44, 0.18, 0.22, 0, 0.14, -0.48, C_TRIM],
        [0.44, 0.18, 0.22, 0, 0.14, 0.48, C_TRIM],
        // Twin exhaust stacks + bevel struts
        [0.16, 0.44, 0.16, s * 0.16, 0.46, 0.26, C_PISTON, false, 0.25, 0, -s * 0.2],
        [0.16, 0.38, 0.16, s * 0.30, 0.40, -0.18, C_PISTON, false, -0.2, 0, -s * 0.25],
        [0.18, 0.12, 0.18, s * 0.18, 0.68, 0.32, C_DARK],
        [0.18, 0.12, 0.18, s * 0.34, 0.60, -0.22, C_DARK],
        [0.14, 0.30, 0.56, -s * 0.26, 0.12, 0, C_SINEW],
        [0.12, 0.16, 0.62, s * 0.42, 0.12, 0, C_CAUTION]
      ];
    }

    // 6. upperArmL & upperArmR (~12 voxels each)
    function makeUpperArmVoxels(isLeft) {
      const baseC = isLeft ? C_STEEL : C_SINEW;
      const guardC = isLeft ? C_DARK : C_ARMOR;
      return [
        [0.44, 0.72, 0.46, 0, -0.36, 0, baseC],
        [0.52, 0.24, 0.52, 0, -0.18, 0, guardC],
        [0.50, 0.20, 0.52, 0, -0.58, 0, C_TRIM],
        [0.14, 0.64, 0.14, -0.24, -0.38, 0.16, C_PISTON],
        [0.14, 0.64, 0.14, 0.24, -0.38, -0.16, C_PISTON],
        [0.24, 0.36, 0.16, 0, -0.36, -0.24, C_HAZARD],
        [0.24, 0.36, 0.16, 0, -0.36, 0.24, C_ARMOR],
        [0.34, 0.18, 0.36, 0, -0.78, 0, C_DARK],
        [0.16, 0.14, 0.42, 0, -0.78, 0.04, C_CAUTION],
        [0.12, 0.42, 0.12, -0.22, -0.44, -0.18, isLeft ? C_CRIMSON : C_FLESH],
        [0.12, 0.42, 0.12, 0.22, -0.44, 0.18, isLeft ? C_CRIMSON : C_FLESH],
        [0.38, 0.12, 0.40, 0, -0.06, 0, C_STEEL]
      ];
    }

    // 7. forearmL (Giant Spiked Heavy Fist, 22 voxels)
    const forearmLVoxels = [
      [0.64, 0.76, 0.68, 0, -0.34, -0.06, C_ARMOR],
      [0.72, 0.28, 0.76, 0, -0.16, -0.04, C_STEEL],
      [0.74, 0.30, 0.78, 0, -0.52, -0.10, C_CRIMSON],
      [0.78, 0.34, 0.84, 0, -0.82, -0.16, C_DARK], // Heavy gauntlet fist
      [0.84, 0.20, 0.32, 0, -0.88, -0.50, C_STEEL], // Knuckle guard
      [0.22, 0.26, 0.24, -0.30, -0.98, -0.56, C_PISTON],
      [0.22, 0.26, 0.24, 0, -0.98, -0.58, C_PISTON],
      [0.22, 0.26, 0.24, 0.30, -0.98, -0.56, C_PISTON],
      // Spiked knuckle studs & elbow shield
      [0.12, 0.12, 0.28, -0.28, -0.84, -0.68, C_BONE],
      [0.14, 0.14, 0.34, 0, -0.84, -0.72, C_BONE],
      [0.12, 0.12, 0.28, 0.28, -0.84, -0.68, C_BONE],
      [0.18, 0.34, 0.20, 0.40, -0.78, -0.24, C_TRIM], // Mechanical thumb
      [0.18, 0.24, 0.18, 0.36, -0.94, -0.38, C_PISTON],
      [0.54, 0.34, 0.22, 0, -0.16, 0.34, C_HAZARD],
      [0.20, 0.62, 0.20, -0.36, -0.38, 0.12, C_PISTON],
      [0.16, 0.44, 0.16, -0.40, -0.44, -0.20, C_HAZARD],
      [0.14, 0.14, 0.26, -0.44, -0.26, -0.02, C_BONE, false, 0, 0, 0.45],
      [0.14, 0.14, 0.26, -0.46, -0.54, -0.06, C_BONE, false, 0, 0, 0.45],
      [0.64, 0.16, 0.66, 0, -0.36, -0.06, C_CAUTION],
      [0.22, 0.22, 0.24, -0.26, -1.04, -0.22, C_STEEL],
      [0.22, 0.22, 0.24, 0.02, -1.04, -0.22, C_STEEL],
      [0.22, 0.22, 0.24, 0.28, -1.04, -0.22, C_STEEL]
    ];

    // 8. forearmR (Heavy Particle Cannon Arm, 22 voxels: 17 solid + 5 emissive)
    const forearmRVoxels = [
      [0.54, 0.56, 0.64, 0, -0.28, -0.04, C_ARMOR],
      [0.62, 0.58, 1.38, 0, -0.38, -0.42, C_DARK],
      [0.68, 0.24, 1.18, 0, -0.18, -0.48, C_STEEL],
      [0.68, 0.22, 1.08, 0, -0.58, -0.42, C_CRIMSON],
      [0.44, 0.44, 0.96, 0, -0.38, -1.28, C_TRIM],
      [0.14, 0.16, 1.12, -0.24, -0.26, -1.32, C_PISTON],
      [0.14, 0.16, 1.12, 0.24, -0.26, -1.32, C_PISTON],
      [0.14, 0.16, 1.12, 0, -0.54, -1.32, C_PISTON],
      [0.56, 0.56, 0.16, 0, -0.38, -1.04, C_HAZARD],
      [0.54, 0.54, 0.14, 0, -0.38, -1.48, C_HAZARD],
      [0.50, 0.50, 0.14, 0, -0.38, -1.78, C_DARK],
      [0.18, 0.36, 0.66, 0.36, -0.36, -0.36, C_HAZARD],
      [0.18, 0.36, 0.66, -0.36, -0.36, -0.36, C_HAZARD],
      [0.30, 0.24, 0.46, 0, -0.10, 0.26, C_STEEL],
      [0.16, 0.42, 0.16, 0.32, -0.28, 0.18, C_PISTON],
      [0.14, 0.14, 0.72, 0.26, -0.38, -0.76, C_DARK],
      [0.14, 0.14, 0.72, -0.26, -0.38, -0.76, C_DARK],
      // Emissive particle accelerator coils + muzzle emitter core
      [0.24, 0.24, 0.16, 0, -0.38, -1.84, C_ORANGE_GLOW, true],
      [0.36, 0.10, 0.84, 0, -0.18, -1.28, C_CYAN, true],
      [0.10, 0.36, 0.84, -0.26, -0.38, -1.28, C_ORANGE_GLOW, true],
      [0.10, 0.36, 0.84, 0.26, -0.38, -1.28, C_ORANGE_GLOW, true],
      [0.36, 0.10, 0.46, 0, -0.06, -0.56, C_CYAN, true]
    ];

    // 9. thighL & thighR (~13 voxels each)
    function makeThighVoxels(isLeft) {
      const s = isLeft ? -1 : 1;
      const bodyC = isLeft ? C_ARMOR : C_FLESH;
      const plateC = isLeft ? C_STEEL : C_CRIMSON;
      return [
        [0.58, 0.86, 0.68, 0, -0.40, -0.04, bodyC],
        [0.64, 0.26, 0.74, 0, -0.16, -0.02, plateC],
        [0.64, 0.24, 0.76, 0, -0.56, -0.08, C_DARK],
        [0.44, 0.48, 0.26, 0, -0.38, -0.38, C_STEEL, false, -0.16, 0, 0],
        [0.14, 0.74, 0.14, s * 0.32, -0.42, 0.20, C_PISTON, false, 0.15, 0, 0],
        [0.14, 0.74, 0.14, -s * 0.32, -0.42, 0.20, C_PISTON, false, 0.15, 0, 0],
        [0.50, 0.32, 0.34, 0, -0.84, -0.14, C_HAZARD], // Knee joint shield
        [0.34, 0.26, 0.24, 0, -0.82, -0.34, C_DARK],
        [0.24, 0.44, 0.20, 0, -0.44, 0.32, C_SINEW],
        [0.16, 0.18, 0.48, s * 0.28, -0.78, -0.04, C_TRIM],
        [0.16, 0.18, 0.48, -s * 0.28, -0.78, -0.04, C_TRIM]
      ];
    }

    // 10. calfL & calfR (~15 voxels each, bottom of foot exact at y = -0.96 -> world y = 0.00!)
    function makeCalfVoxels(isLeft) {
      const s = isLeft ? -1 : 1;
      const shinC = isLeft ? C_STEEL : C_SINEW;
      return [
        [0.48, 0.76, 0.56, 0, -0.38, 0.12, shinC, false, 0.12, 0, 0],
        [0.52, 0.36, 0.30, 0, -0.26, -0.14, C_ARMOR, false, -0.14, 0, 0],
        [0.14, 0.72, 0.14, s * 0.28, -0.40, 0.34, C_PISTON, false, 0.18, 0, 0],
        [0.14, 0.72, 0.14, -s * 0.28, -0.40, 0.34, C_PISTON, false, 0.18, 0, 0],
        [0.46, 0.20, 0.58, 0, -0.68, 0.08, C_HAZARD], // Ankle actuator clamp
        [0.74, 0.22, 1.04, 0, -0.85, -0.08, C_DARK],  // Wide mech foot: [-0.96 .. -0.74]
        [0.80, 0.10, 0.92, 0, -0.91, -0.08, C_ARMOR], // Sole at -0.96 exact
        // Front armored toes & rear stabilizer heel spur
        [0.20, 0.16, 0.30, -0.24, -0.88, -0.62, C_STEEL],
        [0.22, 0.18, 0.34, 0, -0.87, -0.66, C_HAZARD],
        [0.20, 0.16, 0.30, 0.24, -0.88, -0.62, C_STEEL],
        [0.16, 0.12, 0.16, -0.24, -0.90, -0.78, C_BONE],
        [0.16, 0.12, 0.16, 0.24, -0.90, -0.78, C_BONE],
        [0.42, 0.18, 0.34, 0, -0.87, 0.44, C_STEEL],
        [0.28, 0.16, 0.20, 0, -0.88, 0.62, C_DARK]
      ];
    }

    return {
      pelvisVoxels,
      torsoVoxels,
      headVoxels,
      backCoreHousingVoxels,
      coreCrystalVoxels,
      petals: [
        { dir: [0, 1], voxels: makePetalVoxels(0, 1) },
        { dir: [0, -1], voxels: makePetalVoxels(0, -1) },
        { dir: [-1, 0], voxels: makePetalVoxels(-1, 0) },
        { dir: [1, 0], voxels: makePetalVoxels(1, 0) }
      ],
      shoulderLVoxels: makeShoulderVoxels(-1),
      shoulderRVoxels: makeShoulderVoxels(1),
      upperArmLVoxels: makeUpperArmVoxels(true),
      upperArmRVoxels: makeUpperArmVoxels(false),
      forearmLVoxels,
      forearmRVoxels,
      thighLVoxels: makeThighVoxels(true),
      thighRVoxels: makeThighVoxels(false),
      calfLVoxels: makeCalfVoxels(true),
      calfRVoxels: makeCalfVoxels(false)
    };
  }

  function createPoseTemplate() {
    return {
      pelvisPosY: 1.98,
      pelvisPosZ: 0,
      pelvisRot: [0, 0, 0],
      torsoRot: [0, 0, 0],
      headRot: [0, 0, 0],
      shoulderLRot: [0, 0, 0.08],
      upperArmLRot: [0, 0, 0.06],
      forearmLRot: [-0.25, 0, 0],
      shoulderRRot: [0, 0, -0.08],
      upperArmRRot: [0, 0, -0.06],
      forearmRRot: [-0.30, 0, 0],
      thighLRot: [0, 0, 0],
      calfLRot: [0, 0, 0],
      thighRRot: [0, 0, 0],
      calfRRot: [0, 0, 0],
      petalOpen: 0,
      airOffsetY: 0,
      cannonSpinSpeed: 1.4
    };
  }

  function clonePose(p) {
    return {
      pelvisPosY: p.pelvisPosY,
      pelvisPosZ: p.pelvisPosZ,
      pelvisRot: p.pelvisRot.slice(),
      torsoRot: p.torsoRot.slice(),
      headRot: p.headRot.slice(),
      shoulderLRot: p.shoulderLRot.slice(),
      upperArmLRot: p.upperArmLRot.slice(),
      forearmLRot: p.forearmLRot.slice(),
      shoulderRRot: p.shoulderRRot.slice(),
      upperArmRRot: p.upperArmRRot.slice(),
      forearmRRot: p.forearmRRot.slice(),
      thighLRot: p.thighLRot.slice(),
      calfLRot: p.calfLRot.slice(),
      thighRRot: p.thighRRot.slice(),
      calfRRot: p.calfRRot.slice(),
      petalOpen: p.petalOpen,
      airOffsetY: p.airOffsetY,
      cannonSpinSpeed: p.cannonSpinSpeed
    };
  }

  function lerpPose(a, b, t) {
    const out = clonePose(b);
    out.pelvisPosY = lerp(a.pelvisPosY, b.pelvisPosY, t);
    out.pelvisPosZ = lerp(a.pelvisPosZ, b.pelvisPosZ, t);
    out.petalOpen = lerp(a.petalOpen, b.petalOpen, t);
    out.airOffsetY = lerp(a.airOffsetY, b.airOffsetY, t);
    out.cannonSpinSpeed = lerp(a.cannonSpinSpeed, b.cannonSpinSpeed, t);
    const vecKeys = [
      "pelvisRot", "torsoRot", "headRot",
      "shoulderLRot", "upperArmLRot", "forearmLRot",
      "shoulderRRot", "upperArmRRot", "forearmRRot",
      "thighLRot", "calfLRot", "thighRRot", "calfRRot"
    ];
    for (let k = 0; k < vecKeys.length; k++) {
      const key = vecKeys[k];
      out[key][0] = lerp(a[key][0], b[key][0], t);
      out[key][1] = lerp(a[key][1], b[key][1], t);
      out[key][2] = lerp(a[key][2], b[key][2], t);
    }
    return out;
  }

  function computeKeyframePose(animState, animTimeSec, durSec, walkCycleSec, hpRatio, coreExposed) {
    const pose = createPoseTemplate();
    const tNorm = durSec > 0 ? clamp(animTimeSec / durSec, 0, 1) : clamp(animTimeSec, 0, 1);
    const breath = Math.sin(animTimeSec * 2.1);

    switch (animState) {
      case "spawn_intro": {
        const roar = tNorm > 0.72 ? Math.sin(((tNorm - 0.72) / 0.28) * Math.PI) : 0;
        pose.torsoRot = [-0.26 * roar + 0.04, 0, 0];
        pose.headRot = [-0.32 * roar, 0, 0];
        pose.shoulderLRot = [-0.35 + roar * 0.65, 0, 0.35 + roar * 0.25];
        pose.forearmLRot = [-0.55 - roar * 0.35, 0, 0];
        pose.shoulderRRot = [-0.30 + roar * 0.55, 0, -0.32 - roar * 0.20];
        pose.forearmRRot = [-0.45, 0, 0];
        pose.petalOpen = roar * 0.35;
        pose.cannonSpinSpeed = 2.0 + roar * 6.0;
        break;
      }

      case "walk": {
        // 0.9s per single step -> 1.8s full L/R cycle
        const stepPeriod = 0.9;
        const phase = (walkCycleSec / (stepPeriod * 2)) * Math.PI * 2;
        const sinP = Math.sin(phase);
        const cosP = Math.cos(phase);
        // Heavy footfall pelvis dip (0.15m) twice per full cycle
        const stepFrac = (walkCycleSec % stepPeriod) / stepPeriod;
        const dipCurve = stepFrac < 0.22
          ? easeOutExpo(stepFrac / 0.22)
          : Math.max(0, 1 - (stepFrac - 0.22) / 0.38);
        pose.pelvisPosY = 1.98 - 0.15 * dipCurve;
        pose.pelvisRot = [0.06, -sinP * 0.08, cosP * 0.04];
        pose.torsoRot = [0.08 + Math.abs(sinP) * 0.04, sinP * 0.12, 0];
        pose.thighLRot = [sinP * 0.48, 0, 0];
        pose.calfLRot = [Math.max(0, -sinP) * 0.52, 0, 0];
        pose.thighRRot = [-sinP * 0.48, 0, 0];
        pose.calfRRot = [Math.max(0, sinP) * 0.52, 0, 0];
        pose.shoulderLRot = [-sinP * 0.32, 0, 0.12];
        pose.forearmLRot = [-0.40 - Math.max(0, -sinP) * 0.2, 0, 0];
        pose.shoulderRRot = [sinP * 0.24, 0, -0.10];
        pose.forearmRRot = [-0.35, 0, 0];
        break;
      }

      case "melee_smash": {
        // 0.45s windup -> 0.15s slam -> 0.50s elastic return (1.1s cycle)
        const localT = animTimeSec % 1.1;
        if (localT < 0.45) {
          const k = easeInBack(localT / 0.45);
          pose.pelvisPosY = 1.98 + 0.06 * k;
          pose.torsoRot = [-0.24 * k, -0.48 * k, 0.10 * k];
          pose.shoulderLRot = [1.42 * k, -0.25 * k, 0.36 * k];
          pose.upperArmLRot = [0.32 * k, 0, 0.12];
          pose.forearmLRot = [-0.75 * k - 0.25, 0, 0];
          pose.shoulderRRot = [-0.35 * k, 0, -0.18];
        } else if (localT < 0.60) {
          const k = easeOutExpo((localT - 0.45) / 0.15);
          pose.pelvisPosY = 1.98 - 0.26 * k;
          pose.torsoRot = [lerp(-0.24, 0.46, k), lerp(-0.48, 0.36, k), 0];
          pose.shoulderLRot = [lerp(1.42, -1.28, k), 0, lerp(0.36, 0.08, k)];
          pose.forearmLRot = [lerp(-1.0, -0.18, k), 0, 0];
          pose.thighLRot = [0.22 * k, 0, 0];
          pose.calfLRot = [-0.32 * k, 0, 0];
          pose.shoulderRRot = [-0.35 + 0.15 * k, 0, -0.22];
        } else {
          const k = easeOutElastic((localT - 0.60) / 0.50);
          pose.pelvisPosY = lerp(1.72, 1.98, k);
          pose.torsoRot = [lerp(0.46, 0.04, k), lerp(0.36, 0, k), 0];
          pose.shoulderLRot = [lerp(-1.28, 0, k), 0, 0.10];
          pose.forearmLRot = [lerp(-0.18, -0.25, k), 0, 0];
          pose.thighLRot = [lerp(0.22, 0, k), 0, 0];
          pose.calfLRot = [lerp(-0.32, 0, k), 0, 0];
        }
        break;
      }

      case "charge_prep": {
        // 1.8s squat crouch + ground slam tremor
        const k = easeInOutCubic(Math.min(1, tNorm * 1.4));
        const thump = Math.sin(animTimeSec * 16) * 0.08;
        pose.pelvisPosY = 1.98 - 0.38 * k;
        pose.pelvisRot = [0.24 * k, 0, 0];
        pose.torsoRot = [0.28 * k + Math.abs(thump) * 0.4, thump * 0.5, 0];
        pose.headRot = [-0.24 * k, 0, 0];
        pose.shoulderLRot = [0.65 * k + thump * 2.2, 0, 0.30];
        pose.forearmLRot = [-0.55, 0, 0];
        pose.shoulderRRot = [0.55 * k - thump * 1.6, 0, -0.28];
        pose.forearmRRot = [-0.45, 0, 0];
        pose.thighLRot = [-0.52 * k, 0, 0];
        pose.calfLRot = [0.68 * k, 0, 0];
        pose.thighRRot = [-0.48 * k, 0, 0];
        pose.calfRRot = [0.64 * k, 0, 0];
        pose.cannonSpinSpeed = 3.0;
        break;
      }

      case "charge_run": {
        const bull = Math.sin(animTimeSec * 18);
        pose.pelvisPosY = 1.76 - Math.abs(bull) * 0.10;
        pose.pelvisRot = [0.28, -bull * 0.12, 0];
        pose.torsoRot = [0.30, bull * 0.10, 0];
        pose.headRot = [-0.34, 0, 0];
        pose.shoulderLRot = [0.95, 0, 0.18];
        pose.forearmLRot = [-0.85, 0, 0];
        pose.shoulderRRot = [-0.45, 0, -0.24];
        pose.forearmRRot = [-0.25, 0, 0];
        pose.thighLRot = [bull * 0.65, 0, 0];
        pose.calfLRot = [Math.max(0, -bull) * 0.72, 0, 0];
        pose.thighRRot = [-bull * 0.65, 0, 0];
        pose.calfRRot = [Math.max(0, bull) * 0.72, 0, 0];
        break;
      }

      case "stunned": {
        // Knockback bounce -> single knee kneel wobble 3.5s, 4 petals swing open 60deg
        const settle = easeOutElastic(Math.min(1, animTimeSec / 0.55));
        const wobble = Math.sin(animTimeSec * 4.5) * 0.05;
        pose.pelvisPosY = lerp(1.98, 1.38, settle);
        pose.pelvisRot = [0.16 * settle, 0, wobble * 0.4];
        pose.torsoRot = [0.38 * settle + wobble * 0.6, wobble, 0];
        pose.headRot = [0.42 * settle, wobble * 1.4, 0];
        pose.shoulderLRot = [-0.42 * settle, 0, 0.34];
        pose.forearmLRot = [-0.25, 0, 0];
        pose.shoulderRRot = [-0.36 * settle, 0, -0.30];
        pose.forearmRRot = [-0.22, 0, 0];
        // Kneel L leg forward, R knee down
        pose.thighLRot = [-0.88 * settle, 0, 0];
        pose.calfLRot = [0.92 * settle, 0, 0];
        pose.thighRRot = [0.22 * settle, 0, 0];
        pose.calfRRot = [1.28 * settle, 0, 0];
        pose.petalOpen = 1.0;
        pose.cannonSpinSpeed = 0.2;
        break;
      }

      case "laser_prep": {
        const k = easeInOutCubic(Math.min(1, tNorm * 1.3));
        const vib = Math.sin(animTimeSec * 36) * 0.025 * tNorm;
        pose.pelvisPosY = 1.92;
        pose.torsoRot = [0.04, -0.18 * k + vib, 0];
        pose.shoulderRRot = [1.52 * k, -0.12 * k, -0.12 + vib];
        pose.upperArmRRot = [0.06, 0, 0];
        pose.forearmRRot = [0.02 * k - 0.3 * (1 - k), 0, 0];
        pose.shoulderLRot = [-0.22 * k, 0, 0.20];
        pose.forearmLRot = [-0.45, 0, 0];
        pose.cannonSpinSpeed = 4.0 + 14.0 * tNorm;
        break;
      }

      case "laser_sweep": {
        // Pelvis locked; upper body sweeps smoothly -90deg -> +90deg with high-freq micro-tremor
        const sweepYaw = lerp(-Math.PI * 0.5, Math.PI * 0.5, easeInOutCubic(tNorm));
        const tremor = Math.sin(animTimeSec * 52) * 0.028;
        pose.pelvisPosY = 1.92;
        pose.pelvisRot = [0.02, 0, 0];
        pose.torsoRot = [0.05 + tremor * 0.5, sweepYaw + tremor, 0];
        pose.shoulderRRot = [1.54 + tremor, 0, -0.06];
        pose.upperArmRRot = [0, 0, 0];
        pose.forearmRRot = [0.03, 0, 0];
        pose.shoulderLRot = [-0.28, 0, 0.24];
        pose.forearmLRot = [-0.52, 0, 0];
        pose.cannonSpinSpeed = 20.0;
        break;
      }

      case "leap_prep": {
        const k = easeInOutCubic(tNorm);
        pose.pelvisPosY = lerp(1.98, 1.44, k);
        pose.torsoRot = [0.36 * k, 0, 0];
        pose.shoulderLRot = [-0.55 * k, 0, 0.32];
        pose.shoulderRRot = [-0.45 * k, 0, -0.28];
        pose.thighLRot = [-0.72 * k, 0, 0];
        pose.calfLRot = [0.95 * k, 0, 0];
        pose.thighRRot = [-0.72 * k, 0, 0];
        pose.calfRRot = [0.95 * k, 0, 0];
        break;
      }

      case "leap_air": {
        // Parabolic airborne leap pose (tuck legs & raise smasher arm)
        const arc = Math.sin(tNorm * Math.PI);
        pose.airOffsetY = Math.max(0, arc * 5.2);
        pose.pelvisPosY = 1.88;
        pose.torsoRot = [0.28, 0, 0];
        pose.shoulderLRot = [1.35, 0, 0.26];
        pose.forearmLRot = [-0.65, 0, 0];
        pose.shoulderRRot = [0.75, 0, -0.35];
        pose.thighLRot = [-0.78, 0, 0];
        pose.calfLRot = [1.05, 0, 0];
        pose.thighRRot = [-0.62, 0, 0];
        pose.calfRRot = [0.92, 0, 0];
        break;
      }

      case "leap_slam": {
        const k = easeOutElastic(tNorm);
        pose.pelvisPosY = lerp(1.36, 1.98, k);
        pose.torsoRot = [lerp(0.48, 0.08, k), 0, 0];
        pose.shoulderLRot = [lerp(-1.15, 0, k), 0, 0.16];
        pose.forearmLRot = [-0.30, 0, 0];
        pose.shoulderRRot = [lerp(-0.45, 0, k), 0, -0.18];
        pose.thighLRot = [lerp(-0.78, 0, k), 0, 0];
        pose.calfLRot = [lerp(0.98, 0, k), 0, 0];
        pose.thighRRot = [lerp(0.18, 0, k), 0, 0];
        pose.calfRRot = [lerp(1.12, 0, k), 0, 0];
        break;
      }

      case "overload_channel": {
        const shake = Math.sin(animTimeSec * 28) * 0.04;
        pose.pelvisPosY = 1.90;
        pose.torsoRot = [-0.26 + shake * 0.5, shake, 0];
        pose.headRot = [-0.38, shake * 1.4, 0];
        pose.shoulderLRot = [1.15, 0, 0.58];
        pose.forearmLRot = [-0.42, 0, 0];
        pose.shoulderRRot = [1.10, 0, -0.54];
        pose.forearmRRot = [-0.36, 0, 0];
        pose.petalOpen = 1.0;
        pose.cannonSpinSpeed = 9.0;
        break;
      }

      case "death": {
        // 0..0.30s tremble freeze -> 0.30..0.62s double-knee kneel -> 0.62..1.0s forward topple
        if (tNorm < 0.30) {
          const vibe = Math.sin(animTimeSec * 44) * 0.045;
          pose.pelvisPosY = 1.94;
          pose.torsoRot = [0.06, vibe, vibe * 0.6];
          pose.headRot = [-0.15, vibe * 1.5, 0];
          pose.petalOpen = 1.0;
        } else if (tNorm < 0.62) {
          const k = easeInOutCubic((tNorm - 0.30) / 0.32);
          pose.pelvisPosY = lerp(1.94, 1.18, k);
          pose.torsoRot = [lerp(0.06, 0.36, k), 0, 0];
          pose.headRot = [lerp(-0.15, 0.45, k), 0, 0];
          pose.thighLRot = [-0.45 * k, 0, 0];
          pose.calfLRot = [1.32 * k, 0, 0];
          pose.thighRRot = [-0.45 * k, 0, 0];
          pose.calfRRot = [1.32 * k, 0, 0];
          pose.shoulderLRot = [-0.45 * k, 0, 0.32];
          pose.shoulderRRot = [-0.40 * k, 0, -0.28];
          pose.petalOpen = 1.0;
        } else {
          const k = easeOutExpo((tNorm - 0.62) / 0.38);
          pose.pelvisPosY = lerp(1.18, 0.54, k);
          pose.pelvisRot = [lerp(0, 1.32, k), 0, 0.14 * k];
          pose.torsoRot = [lerp(0.36, 0.22, k), 0, 0.08 * k];
          pose.headRot = [0.32, 0, 0];
          pose.thighLRot = [-0.45, 0, 0];
          pose.calfLRot = [1.32, 0, 0];
          pose.thighRRot = [-0.45, 0, 0];
          pose.calfRRot = [1.32, 0, 0];
          pose.shoulderLRot = [-0.75 * k - 0.45, 0, 0.38];
          pose.shoulderRRot = [-0.65 * k - 0.40, 0, -0.34];
          pose.petalOpen = 1.0;
        }
        pose.cannonSpinSpeed = 0;
        break;
      }

      case "idle":
      default: {
        pose.pelvisPosY = 1.98 + breath * 0.025;
        pose.torsoRot = [0.03 + breath * 0.025, 0, 0];
        pose.shoulderLRot = [breath * 0.03, 0, 0.10 + breath * 0.02];
        pose.shoulderRRot = [-breath * 0.03, 0, -0.10 - breath * 0.02];
        pose.petalOpen = coreExposed ? 1.0 : 0;
        pose.cannonSpinSpeed = hpRatio < 0.35 ? 3.2 : 1.2;
        break;
      }
    }

    if (coreExposed) {
      pose.petalOpen = Math.max(pose.petalOpen, 1.0);
    }
    return pose;
  }

  function applyEulerVec(obj, rot) {
    if (!obj || !obj.rotation) return;
    const x = Number.isFinite(rot[0]) ? rot[0] : 0;
    const y = Number.isFinite(rot[1]) ? rot[1] : 0;
    const z = Number.isFinite(rot[2]) ? rot[2] : 0;
    if (typeof obj.rotation.set === "function") {
      obj.rotation.set(x, y, z);
    } else {
      obj.rotation.x = x;
      obj.rotation.y = y;
      obj.rotation.z = z;
    }
  }

  /**
   * Instantiate the 16-joint voxel Titan Boss rig & attached BossAnimator.
   */
  function createFps3dBossRig(ThreeArg, options = {}) {
    const THREE = ThreeArg || (typeof globalThis !== "undefined" ? globalThis.THREE : null);
    if (!THREE) {
      throw new Error("THREE runtime is required for createFps3dBossRig");
    }

    const blueprints = buildSkeletonBlueprints();
    let totalVoxels = 0;
    let totalMeshes = 0;
    const geometriesToDispose = [];
    const materialsToDispose = [];

    const solidMaterial = new THREE.MeshLambertMaterial({ vertexColors: true });
    const emissiveMaterial = new THREE.MeshBasicMaterial({ vertexColors: true });
    const coreEmissiveMaterial = new THREE.MeshBasicMaterial({ color: C_CYAN });
    const shieldMaterial = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.30,
      wireframe: true
    });
    const shadowMaterial = new THREE.MeshBasicMaterial({
      color: 0x020617,
      transparent: true,
      opacity: 0.36,
      depthWrite: false
    });
    materialsToDispose.push(solidMaterial, emissiveMaterial, coreEmissiveMaterial, shieldMaterial, shadowMaterial);

    function buildVoxelPart(voxels, overrideEmissiveMat = null) {
      const group = new THREE.Group();
      const solidBucket = [];
      const emissiveBucket = [];
      for (let i = 0; i < voxels.length; i++) {
        totalVoxels += 1;
        if (voxels[i][7]) emissiveBucket.push(voxels[i]);
        else solidBucket.push(voxels[i]);
      }
      if (solidBucket.length > 0) {
        const sGeom = buildMergedGeometryFromVoxels(THREE, solidBucket);
        geometriesToDispose.push(sGeom);
        const sMesh = new THREE.Mesh(sGeom, solidMaterial);
        group.add(sMesh);
        totalMeshes += 1;
      }
      if (emissiveBucket.length > 0) {
        const eGeom = buildMergedGeometryFromVoxels(THREE, emissiveBucket);
        geometriesToDispose.push(eGeom);
        const eMesh = new THREE.Mesh(eGeom, overrideEmissiveMat || emissiveMaterial);
        group.add(eMesh);
        totalMeshes += 1;
      }
      return group;
    }

    // Construct 16 hierarchical THREE.Group joints
    const root = new THREE.Group();
    const pelvis = buildVoxelPart(blueprints.pelvisVoxels);
    pelvis.position.set(0, 1.98, 0);
    root.add(pelvis);

    const torso = buildVoxelPart(blueprints.torsoVoxels);
    torso.position.set(0, 0.24, 0);
    pelvis.add(torso);

    const head = buildVoxelPart(blueprints.headVoxels);
    head.position.set(0, 1.78, -0.06);
    torso.add(head);

    const backCore = buildVoxelPart(blueprints.backCoreHousingVoxels);
    backCore.position.set(0, 0.88, 0.72);
    torso.add(backCore);

    const coreCrystal = buildVoxelPart(blueprints.coreCrystalVoxels, coreEmissiveMaterial);
    coreCrystal.position.set(0, 0, 0.04);
    backCore.add(coreCrystal);

    // 4 articulated armor petals welded cleanly as single-mesh hinges on backCore
    const petalMeta = blueprints.petals.map((pDef) => {
      const petalPart = buildVoxelPart(pDef.voxels);
      backCore.add(petalPart);
      return {
        node: petalPart,
        dx: pDef.dir[0],
        dy: pDef.dir[1]
      };
    });

    const shoulderL = buildVoxelPart(blueprints.shoulderLVoxels);
    shoulderL.position.set(-1.26, 1.38, 0);
    torso.add(shoulderL);

    const upperArmL = buildVoxelPart(blueprints.upperArmLVoxels);
    upperArmL.position.set(-0.18, -0.28, 0);
    shoulderL.add(upperArmL);

    const forearmL = buildVoxelPart(blueprints.forearmLVoxels);
    forearmL.position.set(0, -0.84, 0);
    upperArmL.add(forearmL);

    const shoulderR = buildVoxelPart(blueprints.shoulderRVoxels);
    shoulderR.position.set(1.26, 1.38, 0);
    torso.add(shoulderR);

    const upperArmR = buildVoxelPart(blueprints.upperArmRVoxels);
    upperArmR.position.set(0.18, -0.28, 0);
    shoulderR.add(upperArmR);

    const forearmR = buildVoxelPart(blueprints.forearmRVoxels);
    forearmR.position.set(0, -0.84, 0);
    upperArmR.add(forearmR);

    const thighL = buildVoxelPart(blueprints.thighLVoxels);
    thighL.position.set(-0.56, -0.14, 0);
    pelvis.add(thighL);

    const calfL = buildVoxelPart(blueprints.calfLVoxels);
    calfL.position.set(0, -0.88, -0.08);
    thighL.add(calfL);

    const thighR = buildVoxelPart(blueprints.thighRVoxels);
    thighR.position.set(0.56, -0.14, 0);
    pelvis.add(thighR);

    const calfR = buildVoxelPart(blueprints.calfRVoxels);
    calfR.position.set(0, -0.88, -0.08);
    thighR.add(calfR);

    // Shield dome & underfoot dynamic fake blob shadow (only 2 auxiliary meshes)
    const shieldGeom = new THREE.IcosahedronGeometry(2.78, 1);
    geometriesToDispose.push(shieldGeom);
    const shieldMesh = new THREE.Mesh(shieldGeom, shieldMaterial);
    shieldMesh.position.set(0, 2.25, 0);
    shieldMesh.visible = false;
    root.add(shieldMesh);
    totalMeshes += 1;

    const shadowGeom = new THREE.CircleGeometry(2.35, 20);
    geometriesToDispose.push(shadowGeom);
    const shadowMesh = new THREE.Mesh(shadowGeom, shadowMaterial);
    shadowMesh.rotation.x = -Math.PI / 2;
    shadowMesh.position.set(0, 0.03, 0);
    root.add(shadowMesh);
    totalMeshes += 1;

    const joints = {
      root,
      pelvis,
      torso,
      head,
      backCore,
      coreCrystal,
      shoulderL,
      upperArmL,
      forearmL,
      shoulderR,
      upperArmR,
      forearmR,
      thighL,
      calfL,
      thighR,
      calfR
    };

    // Animator internal state
    let currentState = "hidden";
    let crossFadeFrom = createPoseTemplate();
    let crossFadeElapsed = 1.0;
    const crossFadeDuration = 0.18; // 0.15s ~ 0.22s smooth blend
    let currentPose = createPoseTemplate();
    let localAnimTime = 0;
    let walkCycleSec = 0;
    let lastFootIndex = -1;
    let deathBurstFired = false;
    let lastPos = null;
    let lastHpSeen = -1;
    let hitFlashRemaining = 0;
    let hitFlashIsCoreCrit = false;

    function resolveAnimState(snap) {
      if (!snap || typeof snap !== "object") return "idle";
      if (snap.animState && ANIM_STATES.indexOf(snap.animState) !== -1) {
        return snap.animState;
      }
      const pvePhase = snap.phase || "";
      if (pvePhase === "prep" || snap.skill === "hidden") return "hidden";
      if (pvePhase === "spawn_intro" || snap.skill === "spawn_intro") return "spawn_intro";
      if (pvePhase === "ending" || snap.skill === "dying") return "death";
      if (snap.stunned || snap.skill === "stun") return "stunned";
      if (snap.skill === "charge_dash") return "charge_run";
      if (snap.skill === "laser_fire") return "laser_sweep";
      if (snap.skill === "overload_pulse") return "overload_channel";
      if (snap.skill === "leap_hold") return "leap_slam";
      if (snap.skill === "melee_smash" || snap.meleeing) return "melee_smash";
      if (snap.skill && ANIM_STATES.indexOf(snap.skill) !== -1) return snap.skill;
      if (snap.moving) return "walk";
      return "idle";
    }

    function triggerHitFlash(isCoreCrit = false) {
      hitFlashIsCoreCrit = Boolean(isCoreCrit);
      hitFlashRemaining = hitFlashIsCoreCrit ? 0.14 : 0.08;
    }

    function updateHitFlashVisual(dt, hpRatio, coreExposed) {
      if (hitFlashRemaining > 0) {
        hitFlashRemaining = Math.max(0, hitFlashRemaining - dt);
        if (solidMaterial.emissive && typeof solidMaterial.emissive.setHex === "function") {
          solidMaterial.emissive.setHex(hitFlashIsCoreCrit ? 0xfacc15 : 0x64748b);
        }
        if (hitFlashIsCoreCrit && coreEmissiveMaterial.color && typeof coreEmissiveMaterial.color.setHex === "function") {
          coreEmissiveMaterial.color.setHex(0xfef9c3);
        }
        return;
      }
      if (solidMaterial.emissive && typeof solidMaterial.emissive.setHex === "function") {
        solidMaterial.emissive.setHex(0x000000);
      }
      const ratio = clamp(hpRatio, 0, 1);
      const phaseHex = ratio <= 0.35
        ? C_RED_GLOW
        : (ratio <= 0.70 ? C_HAZARD : (coreExposed ? 0x67e8f9 : C_CYAN));
      if (coreEmissiveMaterial.color && typeof coreEmissiveMaterial.color.setHex === "function") {
        coreEmissiveMaterial.color.setHex(phaseHex);
      }
    }

    function update(dtRaw, snapshot) {
      const dt = Number.isFinite(dtRaw) && dtRaw > 0 ? Math.min(0.1, dtRaw) : 0.016;
      const snap = snapshot && typeof snapshot === "object" ? snapshot : {};
      const nextState = resolveAnimState(snap);

      const totalHpNow = (Number(snap.hp) || 0) + (Number(snap.shield) || 0);
      if (lastHpSeen >= 0 && totalHpNow < lastHpSeen) {
        triggerHitFlash(Boolean(snap.lastHitCrit));
      }
      if (Number.isFinite(snap.hp)) {
        lastHpSeen = totalHpNow;
      }

      if (nextState !== currentState) {
        crossFadeFrom = clonePose(currentPose);
        crossFadeElapsed = 0;
        currentState = nextState;
        localAnimTime = Number.isFinite(snap.animElapsedMs) ? Math.max(0, snap.animElapsedMs / 1000) : 0;
        if (nextState !== "death") deathBurstFired = false;
      } else {
        localAnimTime += dt;
        if (Number.isFinite(snap.animElapsedMs) && snap.animElapsedMs >= 0) {
          const srvT = snap.animElapsedMs / 1000;
          if (Math.abs(srvT - localAnimTime) > 0.25) {
            localAnimTime = srvT;
          }
        }
      }

      let durSec = Number.isFinite(snap.animDurationMs) && snap.animDurationMs > 0
        ? snap.animDurationMs / 1000
        : 0;
      if (!durSec) {
        if (currentState === "spawn_intro") durSec = 3.2;
        else if (currentState === "death") durSec = 3.2;
        else if (currentState === "charge_prep") durSec = 1.8;
        else if (currentState === "charge_run") durSec = 1.1;
        else if (currentState === "laser_prep") durSec = 2.5;
        else if (currentState === "laser_sweep") durSec = 2.8;
        else if (currentState === "leap_prep") durSec = 1.3;
        else if (currentState === "leap_air") durSec = 0.7;
        else if (currentState === "leap_slam") durSec = 0.45;
        else if (currentState === "melee_smash") durSec = 1.1;
        else if (currentState === "stunned") durSec = 3.5;
      }

      const bx = Number.isFinite(snap.x) ? snap.x : root.position.x;
      const by = Number.isFinite(snap.y) ? snap.y : root.position.y;
      const bz = Number.isFinite(snap.z) ? snap.z : root.position.z;
      const byaw = Number.isFinite(snap.yaw) ? snap.yaw : root.rotation.y;

      let stepMoved = 0;
      if (lastPos) {
        stepMoved = Math.hypot(bx - lastPos.x, bz - lastPos.z);
      }
      lastPos = { x: bx, z: bz };

      if (currentState === "walk") {
        walkCycleSec += dt * (stepMoved > 0.004 ? clamp(stepMoved / (dt * 4.1), 0.75, 1.35) : 1.0);
        const footIndex = Math.floor(walkCycleSec / 0.9);
        if (footIndex !== lastFootIndex) {
          lastFootIndex = footIndex;
          if (typeof options.onFootstep === "function") {
            options.onFootstep({ x: bx, y: by, z: bz });
          }
        }
      } else {
        lastFootIndex = -1;
      }

      const hpRatio = Number.isFinite(snap.hpRatio)
        ? clamp(snap.hpRatio, 0, 1)
        : (snap.maxHp > 0 ? clamp((snap.hp || 0) / snap.maxHp, 0, 1) : 1);
      const coreExposed = Boolean(
        snap.coreExposed || currentState === "stunned" || currentState === "overload_channel"
      );

      const targetPose = computeKeyframePose(
        currentState,
        localAnimTime,
        durSec,
        walkCycleSec,
        hpRatio,
        coreExposed
      );

      crossFadeElapsed = Math.min(crossFadeDuration, crossFadeElapsed + dt);
      const blendT = crossFadeDuration > 0 ? easeInOutCubic(crossFadeElapsed / crossFadeDuration) : 1;
      currentPose = blendT < 1 ? lerpPose(crossFadeFrom, targetPose, blendT) : targetPose;

      // Apply root transform & airborne/elevator elevation
      root.visible = currentState !== "hidden";
      let posY = by;
      if (currentState === "spawn_intro") {
        const introProg = clamp(localAnimTime / (durSec || 3.2), 0, 1);
        const lift = easeInOutCubic(clamp(introProg / 0.72, 0, 1));
        posY = -4.2 + lift * (0.44 + 4.2);
      } else {
        posY += currentPose.airOffsetY;
      }
      root.position.set(bx, posY, bz);
      root.rotation.set(0, byaw, 0);

      // Apply joint poses cleanly (finite guards ensure no NaN ever leaks)
      pelvis.position.set(0, currentPose.pelvisPosY, currentPose.pelvisPosZ);
      applyEulerVec(pelvis, currentPose.pelvisRot);
      applyEulerVec(torso, currentPose.torsoRot);

      // Secondary head tracking (±35 deg = ±0.6109 rad toward targetYaw)
      let relHeadYaw = 0;
      if (Number.isFinite(snap.targetYaw)) {
        let diff = snap.targetYaw - byaw;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        relHeadYaw = clamp(diff, -0.6109, 0.6109);
      }
      const blendedHeadRot = [
        currentPose.headRot[0],
        currentPose.headRot[1] + (currentState === "stunned" || currentState === "death" ? 0 : relHeadYaw),
        currentPose.headRot[2]
      ];
      applyEulerVec(head, blendedHeadRot);

      applyEulerVec(shoulderL, currentPose.shoulderLRot);
      applyEulerVec(upperArmL, currentPose.upperArmLRot);
      applyEulerVec(forearmL, currentPose.forearmLRot);
      applyEulerVec(shoulderR, currentPose.shoulderRRot);
      applyEulerVec(upperArmR, currentPose.upperArmRRot);
      applyEulerVec(forearmR, currentPose.forearmRRot);
      applyEulerVec(thighL, currentPose.thighLRot);
      applyEulerVec(calfL, currentPose.calfLRot);
      applyEulerVec(thighR, currentPose.thighRRot);
      applyEulerVec(calfR, currentPose.calfRRot);

      // 4 backCore armor petals swing outward 60deg (Math.PI/3) when stunned / core exposed
      const openAngle = currentPose.petalOpen * (Math.PI / 3);
      for (let i = 0; i < petalMeta.length; i++) {
        const pm = petalMeta[i];
        const rx = pm.dy !== 0 ? pm.dy * openAngle : 0;
        const ry = pm.dx !== 0 ? -pm.dx * openAngle : 0;
        applyEulerVec(pm.node, [rx, ry, 0]);
        pm.node.position.set(
          pm.dx * currentPose.petalOpen * 0.24,
          pm.dy * currentPose.petalOpen * 0.24,
          currentPose.petalOpen * 0.14
        );
      }

      // Rotating back crystal core (faster on low HP or exposed weakspot)
      const coreRotSpeed = (coreExposed ? 6.5 : lerp(4.8, 2.0, hpRatio));
      coreCrystal.rotation.z = (coreCrystal.rotation.z || 0) + dt * coreRotSpeed;
      coreCrystal.rotation.y = Math.sin(localAnimTime * 2.5) * 0.18;

      // Underfoot fake shadow scales inversely with air height
      const shadowScale = clamp(1 - currentPose.airOffsetY * 0.09, 0.42, 1.0);
      shadowMesh.scale.set(shadowScale, shadowScale, 1);
      shadowMesh.position.y = Math.max(0.03, 0.03 - currentPose.airOffsetY);

      // Energy shield dome
      shieldMesh.visible = Boolean((Number(snap.shield) || 0) > 0 || (snap.invulnerable && currentState !== "death"));
      if (shieldMesh.visible) {
        shieldMesh.rotation.y = (shieldMesh.rotation.y || 0) + dt * 0.9;
      }

      // Death explosion burst trigger (20 flying voxel shards)
      if (currentState === "death" && !deathBurstFired && durSec > 0 && localAnimTime / durSec >= 0.58) {
        deathBurstFired = true;
        if (typeof options.onDeathBurst === "function") {
          options.onDeathBurst({ x: bx, y: by + 2.2, z: bz }, 20);
        }
      }

      updateHitFlashVisual(dt, hpRatio, coreExposed);
    }

    function dispose() {
      for (let i = 0; i < geometriesToDispose.length; i++) {
        if (geometriesToDispose[i] && typeof geometriesToDispose[i].dispose === "function") {
          geometriesToDispose[i].dispose();
        }
      }
      for (let i = 0; i < materialsToDispose.length; i++) {
        if (materialsToDispose[i] && typeof materialsToDispose[i].dispose === "function") {
          materialsToDispose[i].dispose();
        }
      }
    }

    return {
      root,
      joints,
      voxelCount: totalVoxels,
      meshCount: totalMeshes,
      shieldMesh,
      shadowMesh,
      update,
      triggerHitFlash,
      dispose,
      animator: {
        getState: () => currentState,
        update,
        triggerHitFlash
      }
    };
  }

  return {
    ANIM_STATES,
    easeInBack,
    easeOutExpo,
    easeInOutCubic,
    easeOutElastic,
    createFps3dBossRig,
    createBossRig: createFps3dBossRig
  };
});
