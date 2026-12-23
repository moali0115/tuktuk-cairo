/* v-veh.js — vehicle models. Four silhouettes (sedan, hatchback, microbus, pickup),
   each merged into three instanced buckets: painted body, dark detail, bright detail.
   Wheels are instanced separately so they can turn. */
(function () {
  const V = (window.TukVeh = {});
  const T3 = window.THREE;

  const C = {
    glass: 0x26333f,
    bumper: 0x3b4048,
    trim: 0x2c3037,
    tyre: 0x1c1e22,
    rim: 0xc4c9ce,
    hub: 0x74797f,
    head: 0xfff4d2,
    tail: 0xd0392c,
    plate: 0xf2f0e7,
    arch: 0x2a2d33
  };

  /* ---------- part collection ---------- */
  function Parts() { this.paint = []; this.detail = []; this.bright = []; }
  function push(P, bucket, color, g, m) { P[bucket].push({ g: g, m: m, c: color }); }

  function addBox(P, bucket, color, w, h, d, x, y, z, ry) {
    const g = new T3.BoxGeometry(w, h, d);
    const m = new T3.Matrix4();
    if (ry) m.makeRotationY(ry);
    m.setPosition(x, y, z);
    push(P, bucket, color, g, m);
  }

  /* a flat quad from four explicit corners */
  function addQuad(P, bucket, color, a, b, c, d, out) {
    /* lift the quad off the body surface along its own normal, or it z-fights */
    out = out || 0;
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    const vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const L = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
    nx /= L; ny /= L; nz /= L;
    const k = 0.90;
    const cx = (a[0] + b[0] + c[0] + d[0]) / 4, cy = (a[1] + b[1] + c[1] + d[1]) / 4, cz = (a[2] + b[2] + c[2] + d[2]) / 4;
    const sh = function (p) {
      return [cx + (p[0] - cx) * k + nx * out, cy + (p[1] - cy) * k + ny * out, cz + (p[2] - cz) * k + nz * out];
    };
    const A = sh(a), B = sh(b), Cc = sh(c), D = sh(d);
    const g = new T3.BufferGeometry();
    g.setAttribute('position', new T3.Float32BufferAttribute([
      A[0], A[1], A[2], B[0], B[1], B[2], Cc[0], Cc[1], Cc[2],
      A[0], A[1], A[2], Cc[0], Cc[1], Cc[2], D[0], D[1], D[2]
    ], 3));
    g.computeVertexNormals();
    push(P, bucket, color, g, new T3.Matrix4());
  }

  /* extruded side profile: pts are [x,y] in length/height, extruded across the width */
  function addProfile(P, bucket, color, pts, width, bevel) {
    const s = new T3.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const depth = Math.max(0.02, width - 2 * bevel);
    const g = new T3.ExtrudeGeometry(s, {
      depth: depth, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel,
      bevelSegments: 2, curveSegments: 2, steps: 1
    });
    g.translate(0, 0, -depth / 2);
    push(P, bucket, color, g, new T3.Matrix4());
  }

  /* thin plate from a 2d outline, for side glass: placed just proud of the side face */
  function addPlate(P, bucket, color, pts, thick, z, flip) {
    const s = new T3.Shape();
    s.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) s.lineTo(pts[i][0], pts[i][1]);
    s.closePath();
    const g = new T3.ExtrudeGeometry(s, { depth: thick, bevelEnabled: false, curveSegments: 2, steps: 1 });
    g.translate(0, 0, z - thick / 2);
    push(P, bucket, color, g, new T3.Matrix4());
  }

  /* ---------- merge ---------- */
  function merge(list) {
    const pos = [], nor = [], col = [];
    const tmpC = new T3.Color();
    for (let i = 0; i < list.length; i++) {
      const p = list[i];
      let g = p.g.index ? p.g.toNonIndexed() : p.g;
      if (g === p.g) g = g.clone();
      g.applyMatrix4(p.m);
      const pa = g.attributes.position.array;
      const na = g.attributes.normal.array;
      tmpC.setHex(p.c);
      for (let k = 0; k < pa.length; k += 3) {
        pos.push(pa[k], pa[k + 1], pa[k + 2]);
        nor.push(na[k], na[k + 1], na[k + 2]);
        col.push(tmpC.r, tmpC.g, tmpC.b);
      }
      g.dispose();
    }
    const out = new T3.BufferGeometry();
    out.setAttribute('position', new T3.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new T3.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new T3.Float32BufferAttribute(col, 3));
    out.computeBoundingSphere();
    return out;
  }

  /* ---------- shared detail helpers ---------- */
  function wheelsAndArches(P, axles, zHalf, R, wz) {
    for (let i = 0; i < axles.length; i++) {
      for (let s = -1; s <= 1; s += 2) {
        /* fender arch: half ring just proud of the side */
        const g = new T3.RingGeometry(R * 0.96, R * 1.09, 16, 1, 0, Math.PI);
        const m = new T3.Matrix4();
        m.setPosition(axles[i], R, s * (zHalf + 0.004));
        push(P, 'detail', C.arch, g, m);
      }
    }
  }

  function bumpersAndLights(P, L, W, noseY, tailY, headZ, tailZ) {
    /* bumpers */
    addBox(P, 'detail', C.bumper, 0.14, 0.20, W - 0.10, L / 2 - 0.04, noseY + 0.10, 0);
    addBox(P, 'detail', C.bumper, 0.14, 0.20, W - 0.10, -L / 2 + 0.04, tailY + 0.10, 0);
    /* headlights */
    for (let s = -1; s <= 1; s += 2) {
      addBox(P, 'bright', C.head, 0.06, 0.17, 0.34, L / 2 + 0.01, noseY + 0.18, s * headZ);
      addBox(P, 'bright', C.tail, 0.06, 0.16, 0.30, -L / 2 - 0.01, tailY + 0.20, s * tailZ);
    }
    /* grille + plates */
    addBox(P, 'detail', C.trim, 0.05, 0.15, 0.48, L / 2 + 0.005, noseY + 0.20, 0);
    addBox(P, 'bright', C.plate, 0.03, 0.11, 0.34, L / 2 + 0.03, noseY - 0.04, 0);
    addBox(P, 'bright', C.plate, 0.03, 0.11, 0.34, -L / 2 - 0.03, tailY - 0.04, 0);
  }

  function mirrors(P, x, y, zHalf) {
    for (let s = -1; s <= 1; s += 2) {
      addBox(P, 'detail', C.trim, 0.035, 0.035, 0.10, x, y, s * (zHalf + 0.06));
      addBox(P, 'paint', 0xffffff, 0.10, 0.085, 0.055, x - 0.02, y + 0.015, s * (zHalf + 0.15));
    }
  }

  function doorSeams(P, xs, y0, y1, zHalf) {
    for (let i = 0; i < xs.length; i++) {
      for (let s = -1; s <= 1; s += 2) {
        addBox(P, 'detail', C.trim, 0.014, y1 - y0, 0.012, xs[i], (y0 + y1) / 2, s * (zHalf + 0.004));
      }
    }
  }

  /* ---------- the four silhouettes ---------- */
  const DEF = {
    sedan: {
      L: 4.4, W: 1.78, R: 0.34, axles: [1.42, -1.42], wz: 0.76,
      body: [[2.12, 0.44], [2.20, 0.62], [2.10, 0.80], [1.30, 0.88], [1.02, 0.96],
             [0.62, 1.46], [-0.80, 1.48], [-1.28, 1.00], [-2.06, 0.94], [-2.18, 0.78], [-2.20, 0.44]],
      glass: [
        [[0.94, 0.98], [0.56, 1.40], [-0.06, 1.40], [-0.06, 0.98]],
        [[-0.18, 0.98], [-0.18, 1.40], [-0.74, 1.40], [-1.16, 1.00]]
      ],
      wind: [[1.00, 0.97, 0.70], [1.00, 0.97, -0.70], [0.62, 1.44, -0.66], [0.62, 1.44, 0.66]],
      rear: [[-1.24, 1.00, 0.70], [-1.24, 1.00, -0.70], [-0.80, 1.46, -0.66], [-0.80, 1.46, 0.66]],
      seamX: [0.54, -0.06], seamY: [0.48, 0.96], mirX: 0.90, mirY: 1.04,
      noseY: 0.42, tailY: 0.42, headZ: 0.56, tailZ: 0.60
    },
    hatch: {
      L: 3.6, W: 1.68, R: 0.32, axles: [1.16, -1.16], wz: 0.71,
      body: [[1.72, 0.42], [1.80, 0.60], [1.70, 0.78], [1.06, 0.86], [0.68, 0.96],
             [0.20, 1.52], [-1.40, 1.54], [-1.60, 1.26], [-1.74, 0.90], [-1.78, 0.42]],
      glass: [
        [[0.64, 1.00], [0.26, 1.46], [-0.28, 1.46], [-0.28, 1.00]],
        [[-0.40, 1.00], [-0.40, 1.46], [-1.24, 1.48], [-1.38, 1.06]],
        [[-1.44, 1.08], [-1.30, 1.46], [-1.62, 1.42], [-1.68, 1.14]]
      ],
      wind: [[0.68, 0.96, 0.66], [0.68, 0.96, -0.66], [0.22, 1.50, -0.62], [0.22, 1.50, 0.62]],
      rear: [[-1.60, 1.22, 0.62], [-1.60, 1.22, -0.62], [-1.42, 1.52, -0.58], [-1.42, 1.52, 0.58]],
      seamX: [0.64, -0.34], seamY: [0.46, 0.98], mirX: 0.58, mirY: 1.06,
      noseY: 0.40, tailY: 0.40, headZ: 0.52, tailZ: 0.54
    },
    van: {
      L: 4.5, W: 1.90, R: 0.36, axles: [1.46, -1.46], wz: 0.82,
      body: [[2.14, 0.40], [2.24, 0.62], [2.20, 0.92], [2.06, 1.06], [2.00, 1.92],
             [-2.18, 1.94], [-2.24, 1.62], [-2.24, 0.40]],
      glass: [
        [[1.94, 1.16], [1.94, 1.76], [0.62, 1.76], [0.62, 1.16]],
        [[0.50, 1.16], [0.50, 1.76], [-0.86, 1.76], [-0.86, 1.16]],
        [[-0.98, 1.16], [-0.98, 1.76], [-2.06, 1.76], [-2.10, 1.16]]
      ],
      wind: [[2.09, 1.08, 0.76], [2.09, 1.08, -0.76], [2.03, 1.88, -0.74], [2.03, 1.88, 0.74]],
      rear: [[-2.22, 1.20, 0.76], [-2.22, 1.20, -0.76], [-2.22, 1.84, -0.74], [-2.22, 1.84, 0.74]],
      seamX: [0.56, -0.92], seamY: [0.46, 1.10], mirX: 1.80, mirY: 1.34,
      noseY: 0.44, tailY: 0.44, headZ: 0.62, tailZ: 0.62
    },
    pickup: {
      L: 4.8, W: 1.85, R: 0.36, axles: [1.55, -1.48], wz: 0.795,
      body: [[2.26, 0.44], [2.36, 0.62], [2.28, 0.82], [1.72, 0.90], [1.26, 0.98],
             [0.88, 1.58], [0.30, 1.60], [0.30, 0.92], [-2.30, 0.92], [-2.38, 0.72], [-2.40, 0.44]],
      glass: [[[1.18, 1.02], [0.92, 1.52], [0.36, 1.52], [0.36, 1.02]]],
      wind: [[1.22, 0.98, 0.72], [1.22, 0.98, -0.72], [0.90, 1.56, -0.68], [0.90, 1.56, 0.68]],
      rear: [[0.32, 1.56, 0.62], [0.32, 1.56, -0.62], [0.32, 1.04, -0.62], [0.32, 1.04, 0.62]],
      seamX: [0.30], seamY: [0.48, 1.00], mirX: 1.18, mirY: 1.10,
      noseY: 0.42, tailY: 0.42, headZ: 0.58, tailZ: 0.60, bed: true
    }
  };

  function build(type) {
    const d = DEF[type];
    const P = new Parts();
    const W = d.W, zh = W / 2;
    addProfile(P, 'paint', 0xffffff, d.body, W, 0.05);
    for (let i = 0; i < d.glass.length; i++) {
      addPlate(P, 'detail', C.glass, d.glass[i], 0.02, zh + 0.006);
      addPlate(P, 'detail', C.glass, d.glass[i], 0.02, -zh - 0.006);
    }
    addQuad(P, 'detail', C.glass, d.wind[0], d.wind[1], d.wind[2], d.wind[3], 0.085);
    addQuad(P, 'detail', C.glass, d.rear[0], d.rear[3], d.rear[2], d.rear[1], 0.085);
    bumpersAndLights(P, d.L, W, d.noseY, d.tailY, d.headZ, d.tailZ);
    mirrors(P, d.mirX, d.mirY, zh);
    doorSeams(P, d.seamX, d.seamY[0], d.seamY[1], zh);
    wheelsAndArches(P, d.axles, zh, d.R, d.wz);
    if (d.roofRack) {
      addBox(P, 'detail', C.trim, 3.2, 0.05, 0.06, -0.2, 2.00, 0.66);
      addBox(P, 'detail', C.trim, 3.2, 0.05, 0.06, -0.2, 2.00, -0.66);
    }
    if (d.bed) {
      /* open bed: floor, two side walls, tailgate */
      addBox(P, 'detail', C.trim, 2.54, 0.05, W - 0.16, -1.07, 0.955, 0);
      addBox(P, 'paint', 0xffffff, 2.54, 0.46, 0.10, -1.07, 1.17, zh - 0.05);
      addBox(P, 'paint', 0xffffff, 2.54, 0.46, 0.10, -1.07, 1.17, -(zh - 0.05));
      addBox(P, 'paint', 0xffffff, 0.10, 0.46, W - 0.06, -2.35, 1.17, 0);
    }
    return {
      paint: merge(P.paint), detail: merge(P.detail), bright: merge(P.bright),
      L: d.L, W: W, R: d.R, axles: d.axles, wz: d.wz
    };
  }

  V.types = ['sedan', 'hatch', 'van', 'pickup'];
  V.def = DEF;
  V.built = {};
  V.build = function (type) {
    if (!V.built[type]) V.built[type] = build(type);
    return V.built[type];
  };

  V.materials = function () {
    /* the street scene builds a sky environment map; without it every metal part
       (rims, bumpers) has nothing to reflect and reads black */
    const env = (window.TUK && window.TUK.envTex) || null;
    const m = function (o) { if (env) o.envMap = env; return new T3.MeshStandardMaterial(o); };
    return {
      paint: m({ roughness: 0.52, metalness: 0.15, envMapIntensity: 0.55 }),
      detail: m({ vertexColors: true, roughness: 0.52, metalness: 0.32, envMapIntensity: 0.5 }),
      bright: m({ vertexColors: true, roughness: 0.28, metalness: 0.12, envMapIntensity: 0.7 })
    };
  };

  /* soft footprint shadow, so a car always sits on its own dark patch */
  function footprintTexture() {
    if (V._footTex) return V._footTex;
    const c = document.createElement('canvas');
    c.width = 128; c.height = 128;
    const g = c.getContext('2d');
    const grd = g.createRadialGradient(64, 64, 6, 64, 64, 62);
    grd.addColorStop(0, 'rgba(0,0,0,0.62)');
    grd.addColorStop(0.50, 'rgba(0,0,0,0.40)');
    grd.addColorStop(0.82, 'rgba(0,0,0,0.12)');
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 128, 128);
    V._footTex = new T3.CanvasTexture(c);
    return V._footTex;
  }

  /* ---------- rig: instanced meshes for all vehicles in a scene ---------- */
  V.Rig = function (counts, opts) {
    opts = opts || {};
    const mats = V.materials();
    const rig = { group: new T3.Group(), buckets: {}, slots: {}, counts: counts, mats: mats };
    const total = V.types.reduce(function (a, t) { return a + (counts[t] || 0); }, 0);
    V.types.forEach(function (t) {
      if (!counts[t]) return;
      const b = V.build(t);
      const set = {};
      ['paint', 'detail', 'bright'].forEach(function (k) {
        const m = new T3.InstancedMesh(b[k], mats[k], counts[t]);
        m.castShadow = k !== 'bright';
        m.receiveShadow = true;
        if (opts.dynamic) m.instanceMatrix.setUsage(T3.DynamicDrawUsage);
        m.count = 0;
        m.frustumCulled = false;
        rig.group.add(m);
        set[k] = m;
      });
      rig.buckets[t] = set;
      rig.slots[t] = 0;
    });
    const tyreG = new T3.CylinderGeometry(1, 1, 1, 16, 1);
    tyreG.rotateX(Math.PI / 2);
    const rimG = new T3.CylinderGeometry(0.54, 0.54, 1.04, 14, 1);
    rimG.rotateX(Math.PI / 2);
    const hubG = new T3.CylinderGeometry(0.21, 0.21, 1.08, 10, 1);
    hubG.rotateX(Math.PI / 2);
    const envT = (window.TUK && window.TUK.envTex) || null;
    const wm = function (o) { if (envT) o.envMap = envT; return new T3.MeshStandardMaterial(o); };
    rig.tyre = new T3.InstancedMesh(tyreG, wm({ color: C.tyre, roughness: 0.85, metalness: 0.0, envMapIntensity: 0.25 }), total * 4);
    rig.rim = new T3.InstancedMesh(rimG, wm({ color: C.rim, roughness: 0.34, metalness: 0.55, envMapIntensity: 1.15 }), total * 4);
    rig.hub = new T3.InstancedMesh(hubG, wm({ color: 0x565b61, roughness: 0.5, metalness: 0.35, envMapIntensity: 0.8 }), total * 4);
    rig.tyre.count = 0; rig.rim.count = 0; rig.hub.count = 0;
    rig.tyre.frustumCulled = false; rig.rim.frustumCulled = false; rig.hub.frustumCulled = false;
    rig.tyre.castShadow = false; rig.rim.castShadow = false; rig.hub.castShadow = false;
    if (opts.dynamic) {
      rig.tyre.instanceMatrix.setUsage(T3.DynamicDrawUsage);
      rig.rim.instanceMatrix.setUsage(T3.DynamicDrawUsage);
      rig.hub.instanceMatrix.setUsage(T3.DynamicDrawUsage);
    }
    rig.group.add(rig.tyre); rig.group.add(rig.rim); rig.group.add(rig.hub);
    const footG = new T3.PlaneGeometry(1, 1);
    footG.rotateX(-Math.PI / 2);
    rig.foot = new T3.InstancedMesh(footG, new T3.MeshBasicMaterial({
      map: footprintTexture(), transparent: true, depthWrite: false, opacity: 0.85
    }), total);
    rig.foot.count = 0;
    rig.foot.frustumCulled = false;
    if (opts.dynamic) rig.foot.instanceMatrix.setUsage(T3.DynamicDrawUsage);
    rig.group.add(rig.foot);
    rig.footSlot = 0;
    rig.wheelSlot = 0;

    const dummy = new T3.Object3D();
    const col = new T3.Color();

    /* write one vehicle's matrices into its slots; length runs along local +X */
    function write(h, x, z, yaw) {
      const set = rig.buckets[h.type], b = V.build(h.type), yy = h.y || 0;
      dummy.position.set(x, yy, z);
      dummy.rotation.set(0, yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      set.paint.setMatrixAt(h.i, dummy.matrix);
      set.detail.setMatrixAt(h.i, dummy.matrix);
      set.bright.setMatrixAt(h.i, dummy.matrix);
      /* footprint shadow under the car, sized to its own length and width */
      dummy.position.set(x, 0.014 + yy, z);
      dummy.scale.set(b.L * 1.12, 1, b.W * 1.34);
      dummy.updateMatrix();
      rig.foot.setMatrixAt(h.foot, dummy.matrix);
      /* exactly four wheels, one per corner */
      for (let k = 0; k < b.axles.length; k++) {
        for (let s = -1, j = 0; s <= 1; s += 2, j++) {
          const lx = b.axles[k], lz = s * b.wz;
          dummy.position.set(
            x + Math.cos(yaw) * lx + Math.sin(yaw) * lz,
            b.R + yy,
            z - Math.sin(yaw) * lx + Math.cos(yaw) * lz);
          dummy.rotation.set(0, yaw, 0);
          dummy.scale.set(b.R, b.R, 0.22);
          dummy.updateMatrix();
          const w = h.wheelBase + k * 2 + j;
          rig.tyre.setMatrixAt(w, dummy.matrix);
          rig.rim.setMatrixAt(w, dummy.matrix);
          rig.hub.setMatrixAt(w, dummy.matrix);
        }
      }
    }

    rig.add = function (type, x, y, z, yaw, colorHex) {
      const set = rig.buckets[type];
      if (!set) return null;
      const h = {
        type: type, y: y || 0, x: x, z: z, yaw: yaw,
        i: rig.slots[type]++, foot: rig.footSlot++, wheelBase: rig.wheelSlot
      };
      rig.wheelSlot += 4;
      col.setHex(colorHex);
      set.paint.setColorAt(h.i, col);
      set.paint.count = h.i + 1;
      set.detail.count = h.i + 1;
      set.bright.count = h.i + 1;
      rig.foot.count = rig.footSlot;
      rig.tyre.count = rig.wheelSlot;
      rig.rim.count = rig.wheelSlot;
      rig.hub.count = rig.wheelSlot;
      write(h, x, z, yaw);
      return h;
    };

    /* move a vehicle added earlier (used for the moving traffic) */
    rig.pose = function (h, x, z, yaw) {
      if (!h) return;
      h.x = x; h.z = z; h.yaw = yaw;
      write(h, x, z, yaw);
    };

    /* push this frame's matrices to the GPU */
    rig.flush = function () {
      V.types.forEach(function (t) {
        const set = rig.buckets[t];
        if (!set) return;
        set.paint.instanceMatrix.needsUpdate = true;
        set.detail.instanceMatrix.needsUpdate = true;
        set.bright.instanceMatrix.needsUpdate = true;
      });
      rig.tyre.instanceMatrix.needsUpdate = true;
      rig.rim.instanceMatrix.needsUpdate = true;
      rig.hub.instanceMatrix.needsUpdate = true;
      rig.foot.instanceMatrix.needsUpdate = true;
    };

    rig.finish = function () {
      V.types.forEach(function (t) {
        const set = rig.buckets[t];
        if (!set) return;
        ['paint', 'detail', 'bright'].forEach(function (k) {
          if (set[k].instanceColor) set[k].instanceColor.needsUpdate = true;
        });
      });
      rig.flush();
    };
    return rig;
  };
})();
