import * as THREE from 'three';
import { CELL, ROAD, NB, HALF, nodePos, blockC, rand, pick, clamp } from './util.js';
import { makeBuildingMaterials, std, envTex } from './models.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));

export async function createWorld(scene, progress) {
  const W = { blocks: [], grid: [], mats: null, towerTop: null, ferris: null, lamps: null };
  const mats = (W.mats = makeBuildingMaterials());
  const roofMat = std('#6b6b6b');

  /* ground, sand, sea */
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), std('#d8c493', { roughness: 1 }));
  sand.rotation.x = -Math.PI / 2; sand.position.y = -0.02; sand.receiveShadow = true; scene.add(sand);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshStandardMaterial({ color: '#0d4a73', roughness: 0.15, metalness: 0.4, envMap: envTex, envMapIntensity: 0.8 }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.6; scene.add(sea); W.sea = sea;
  const foam = new THREE.Mesh(new THREE.RingGeometry(1, 1, 4), std('#fff'));
  for (const [x, z, w, d] of [[0, 380, 780, 6], [0, -380, 780, 6], [380, 0, 6, 780], [-380, 0, 6, 780]]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(w, 0.1, d), new THREE.MeshBasicMaterial({ color: '#dff4ff', transparent: true, opacity: 0.55 })); f.position.set(x, -0.5, z); scene.add(f);
  }
  progress(0.05, 'Pouring concrete');
  await nextFrame();

  /* roads */
  const rc = document.createElement('canvas'); rc.width = 128; rc.height = 256;
  const rx = rc.getContext('2d'); rx.fillStyle = '#3a3c40'; rx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 2500; i++) { const v = 50 + Math.random() * 25; rx.fillStyle = `rgb(${v},${v},${v + 3})`; rx.fillRect(Math.random() * 128, Math.random() * 256, 2, 2); }
  rx.fillStyle = '#e2b92a'; rx.fillRect(61, 0, 2, 256); rx.fillRect(65, 0, 2, 256);
  rx.fillStyle = '#ddd'; for (const x of [34, 94]) for (let y = 0; y < 256; y += 64) rx.fillRect(x, y, 2, 32);
  rx.fillRect(4, 0, 2, 256); rx.fillRect(122, 0, 2, 256);
  const roadTex = new THREE.CanvasTexture(rc); roadTex.wrapS = roadTex.wrapT = THREE.RepeatWrapping; roadTex.colorSpace = THREE.SRGBColorSpace; roadTex.anisotropy = 8;
  const len = NB * CELL + ROAD;
  roadTex.repeat.set(1, len / 32);
  const roadMat = new THREE.MeshStandardMaterial({ map: roadTex, roughness: 0.85, envMap: envTex, envMapIntensity: 0.15 });
  const roadGeo = new THREE.PlaneGeometry(ROAD, len); roadGeo.rotateX(-Math.PI / 2);
  for (let k = 0; k <= NB; k++) {
    const a = new THREE.Mesh(roadGeo, roadMat); a.position.set(nodePos(k), 0.02, 0); a.receiveShadow = true; scene.add(a);
    const b = new THREE.Mesh(roadGeo, roadMat); b.rotation.y = Math.PI / 2; b.position.set(0, 0.02, nodePos(k)); b.receiveShadow = true; scene.add(b);
  }
  const interMat = new THREE.MeshStandardMaterial({ color: '#3b3d41', roughness: 0.85 });
  const inter = new THREE.InstancedMesh(new THREE.PlaneGeometry(ROAD, ROAD).rotateX(-Math.PI / 2), interMat, (NB + 1) ** 2);
  const m4 = new THREE.Matrix4(); let n = 0;
  for (let i = 0; i <= NB; i++) for (let j = 0; j <= NB; j++) { m4.makeTranslation(nodePos(i), 0.035, nodePos(j)); inter.setMatrixAt(n++, m4); }
  inter.receiveShadow = true; scene.add(inter);
  // crosswalks
  const cwMat = new THREE.MeshBasicMaterial({ color: '#e8e8e8' });
  const cw = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 3).rotateX(-Math.PI / 2), cwMat, (NB + 1) ** 2 * 4 * 8);
  n = 0; const q = new THREE.Matrix4(), r = new THREE.Matrix4();
  for (let i = 0; i <= NB; i++) for (let j = 0; j <= NB; j++) for (let side = 0; side < 4; side++) for (let s = 0; s < 8; s++) {
    const off = -6 + s * 1.7 + 0.35, edge = ROAD / 2 + 2;
    let x = nodePos(i), z = nodePos(j), rot = 0;
    if (side === 0) { x += edge; z += off; rot = Math.PI / 2; } else if (side === 1) { x -= edge; z += off; rot = Math.PI / 2; }
    else if (side === 2) { z += edge; x += off; } else { z -= edge; x += off; }
    q.makeRotationY(rot); r.makeTranslation(x, 0.045, z); r.multiply(q); cw.setMatrixAt(n++, r);
  }
  scene.add(cw);
  progress(0.15, 'Laying roads');
  await nextFrame();

  /* block pads */
  const padTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#b4b1a8'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#9a978f'; x.lineWidth = 2; x.strokeRect(0, 0, 128, 128); for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(0,0,0,${Math.random() * 0.06})`; x.fillRect(Math.random() * 128, Math.random() * 128, 2, 2); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(20, 20); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const padMat = new THREE.MeshStandardMaterial({ map: padTex, roughness: 0.95 });
  const grassMat = std('#4f7d3a', { roughness: 1 });
  const padGeo = new THREE.BoxGeometry(60, 0.12, 60);

  const trees = [], lamps = [];
  const boxes = []; // collider list
  W.grid = Array.from({ length: NB }, () => Array.from({ length: NB }, () => []));
  const addBox = (bi, bj, cx, cz, w, d, h) => { const b = { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, h }; W.grid[bi][bj].push(b); return b; };

  const bldMesh = (bi, bj, cx, cz, w, d, h, mi) => {
    const g = new THREE.BoxGeometry(w, h, d);
    const uv = g.attributes.uv;
    const ur = (s) => Math.max(1, Math.round(s / 16)), vr = Math.max(1, Math.round(h / 16));
    for (let i = 0; i < uv.count; i++) {
      const face = i >> 2;
      if (face < 2) uv.setXY(i, uv.getX(i) * ur(d), uv.getY(i) * vr);
      else if (face >= 4) uv.setXY(i, uv.getX(i) * ur(w), uv.getY(i) * vr);
      else uv.setXY(i, 0.02, 0.02);
    }
    const m = new THREE.Mesh(g, mats[mi]); m.position.set(cx, h / 2 + 0.06, cz); m.castShadow = m.receiveShadow = true; scene.add(m);
    const ac = new THREE.Mesh(new THREE.BoxGeometry(w * 0.3, 1.2, d * 0.3), roofMat); ac.position.set(cx + w * 0.15, h + 0.66, cz - d * 0.1); scene.add(ac);
    addBox(bi, bj, cx, cz, w, d, h);
    return m;
  };
  const house = (bi, bj, cx, cz, w, d) => {
    const h = rand(4.5, 6.5), col = pick(['#e8d8b8', '#d9a79a', '#a9c4b0', '#c7d3e0', '#efe3a6']);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(col)); m.position.set(cx, h / 2 + 0.06, cz); m.castShadow = m.receiveShadow = true; scene.add(m);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.6, 4), std(pick(['#8a3b2a', '#4a4a52', '#6a4a30']))); roof.rotation.y = Math.PI / 4; roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d)); roof.position.set(cx, h + 1.36, cz); roof.castShadow = true; scene.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.1), std('#4a3220')); door.position.set(cx, 1.2, cz + d / 2 + 0.03); scene.add(door);
    for (const s of [-1, 1]) { const wn = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 0.1), std('#243447', { emissive: '#ffcf8a', emissiveIntensity: 0 })); wn.position.set(cx + s * w * 0.3, 2.8, cz + d / 2 + 0.03); scene.add(wn); (W.houseWindows ||= []).push(wn); }
    addBox(bi, bj, cx, cz, w, d, h + 2.5);
  };

  let done = 0;
  for (let bi = 0; bi < NB; bi++) {
    for (let bj = 0; bj < NB; bj++) {
      const cx = blockC(bi), cz = blockC(bj);
      const d = Math.max(Math.abs(bi - 3.5), Math.abs(bj - 3.5));
      let type = d <= 1.5 ? 'downtown' : d <= 2.5 ? 'mid' : 'resi';
      if ((bi === 1 && bj === 5) || (bi === 6 && bj === 2)) type = 'park';
      W.blocks.push({ bi, bj, cx, cz, type });
      const pad = new THREE.Mesh(padGeo, type === 'park' || type === 'resi' ? padMat : padMat); pad.position.set(cx, 0.03, cz); pad.receiveShadow = true; scene.add(pad);
      if (type === 'park' || type === 'resi') { const gr = new THREE.Mesh(new THREE.BoxGeometry(50, 0.05, 50), grassMat); gr.position.set(cx, 0.1, cz); gr.receiveShadow = true; scene.add(gr); }
      if (type === 'park') {
        const pond = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.1, 24), new THREE.MeshStandardMaterial({ color: '#2d6e8e', roughness: 0.1, metalness: 0.5 })); pond.position.set(cx, 0.16, cz); scene.add(pond);
        for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, rr = rand(11, 24); trees.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, rand(0.9, 1.4), false]); }
      } else if (type === 'downtown') {
        const layout = Math.random();
        const tall = (cx0, cz0, w, dd, hmin, hmax) => bldMesh(bi, bj, cx0, cz0, w, dd, rand(hmin, hmax), pick([0, 1, 3, 3, 4, 5]));
        if (bi === 3 && bj === 4) {
          const t = bldMesh(bi, bj, cx, cz, 30, 30, 150, 3); W.towerTop = new THREE.Vector3(cx, 152, cz);
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.8, 30, 6), std('#ccc')); sp.position.set(cx, 165, cz); scene.add(sp);
          W.beacon = new THREE.Mesh(new THREE.SphereGeometry(1.2, 8, 8), new THREE.MeshBasicMaterial({ color: '#ff2a2a' })); W.beacon.position.set(cx, 181, cz); scene.add(W.beacon);
        } else if (layout < 0.35) tall(cx, cz, rand(34, 44), rand(34, 44), 45, 110);
        else if (layout < 0.7) { tall(cx - 12.5, cz, 20, 44, 30, 85); tall(cx + 12.5, cz, 20, 44, 30, 85); }
        else for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tall(cx + sx * 12.5, cz + sz * 12.5, 21, 21, 22, 70);
      } else if (type === 'mid') {
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (Math.random() < 0.9) bldMesh(bi, bj, cx + sx * 12.8, cz + sz * 12.8, rand(18, 23), rand(18, 23), rand(9, 32), pick([0, 1, 2, 2, 4, 5]));
      } else if (type === 'resi') {
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { house(bi, bj, cx + sx * 12.5 + rand(-2, 2), cz + sz * 12.5 + rand(-2, 2), rand(11, 15), rand(10, 14)); trees.push([cx + sx * 21, cz + sz * 4, 1, Math.random() < 0.5]); }
      }
      // street trees & lamps
      if (type !== 'park') for (const s of [-1, 1]) { trees.push([cx + s * 28, cz - 14, 0.9, true]); trees.push([cx - 14, cz + s * 28, 0.9, true]); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) lamps.push([cx + sx * 28.5, cz + sz * 28.5]);
      if (++done % 8 === 0) { progress(0.15 + 0.6 * done / 64, 'Raising the skyline'); await nextFrame(); }
    }
  }
  // beach palms
  for (let i = 0; i < 70; i++) { const side = (Math.random() * 4) | 0, t = rand(-330, 330), o = rand(318, 336); const [x, z] = side === 0 ? [o, t] : side === 1 ? [-o, t] : side === 2 ? [t, o] : [t, -o]; trees.push([x, z, rand(1, 1.3), true]); }

  /* instanced trees & lamps */
  const trunkGeo = new THREE.CylinderGeometry(0.18, 0.28, 1, 6); trunkGeo.translate(0, 0.5, 0);
  const crownGeo = new THREE.IcosahedronGeometry(1, 0);
  const palmGeo = new THREE.ConeGeometry(2.4, 1.2, 7);
  const tr = new THREE.InstancedMesh(trunkGeo, std('#6b4a2c'), trees.length), cr = new THREE.InstancedMesh(crownGeo, std('#3f7a34', { roughness: 0.9, flatShading: true }), trees.length);
  const dummy = new THREE.Object3D(); const col = new THREE.Color();
  trees.forEach(([x, z, s, palm], i) => {
    const h = palm ? 8 * s : 4 * s;
    dummy.position.set(x, 0.1, z); dummy.scale.set(s, h, s); dummy.rotation.set(0, 0, palm ? rand(-0.12, 0.12) : 0); dummy.updateMatrix(); tr.setMatrixAt(i, dummy.matrix);
    dummy.position.set(x, h + (palm ? 0.2 : 1.2), z); dummy.scale.set(palm ? 2.6 * s : 2.4 * s, palm ? 0.7 * s : 2 * s, palm ? 2.6 * s : 2.4 * s); dummy.rotation.set(0, rand(0, 6), 0); dummy.updateMatrix(); cr.setMatrixAt(i, dummy.matrix);
    cr.setColorAt(i, col.set(palm ? '#4c9a3c' : pick(['#3f7a34', '#4a8a3a', '#2f6a30'])));
  });
  tr.castShadow = cr.castShadow = true; scene.add(tr, cr);
  const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 7, 5); poleGeo.translate(0, 3.5, 0);
  const poles = new THREE.InstancedMesh(poleGeo, std('#444'), lamps.length);
  const heads = new THREE.InstancedMesh(new THREE.BoxGeometry(0.9, 0.15, 0.4), new THREE.MeshStandardMaterial({ color: '#ddd', emissive: '#ffd9a0', emissiveIntensity: 0 }), lamps.length);
  lamps.forEach(([x, z], i) => { dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.position.set(x, 0.06, z); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix); dummy.position.set(x, 7, z); dummy.updateMatrix(); heads.setMatrixAt(i, dummy.matrix); });
  scene.add(poles, heads); W.lampMat = heads.material;
  progress(0.85, 'Planting palms');
  await nextFrame();

  /* ferris wheel landmark */
  const fw = new THREE.Group(); fw.position.set(-120, 19, -330);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(16, 0.35, 6, 40), std('#e8e8f0')); fw.add(rim);
  const rim2 = rim.clone(); rim2.scale.set(0.5, 0.5, 1); fw.add(rim2);
  for (let i = 0; i < 12; i++) {
    const a = i / 12 * Math.PI * 2;
    const sp = new THREE.Mesh(new THREE.BoxGeometry(0.15, 32, 0.15), std('#cfcfd8')); sp.rotation.z = a; sp.position.z = 0; fw.add(sp);
    const g = new THREE.Mesh(new THREE.BoxGeometry(2, 1.6, 1.6), std(pick(['#d94', '#4ad', '#d4a', '#4d7']))); g.position.set(Math.cos(a + Math.PI / 2) * 16, Math.sin(a + Math.PI / 2) * 16, 0); g.userData.g = true; fw.add(g);
  }
  scene.add(fw); W.ferris = fw;
  for (const s of [-1, 1]) { const leg = new THREE.Mesh(new THREE.BoxGeometry(0.6, 30, 0.6), std('#bbb')); leg.position.set(-120 + s * 7, 12, -330); leg.rotation.z = -s * 0.3; scene.add(leg); }

  /* waypoint beam */
  W.beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 400, 12, 1, true), new THREE.MeshBasicMaterial({ color: '#ff3df0', transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false }));
  W.beam.visible = false; W.beam.position.y = 200; scene.add(W.beam);

  /* collision helpers */
  W.boxesNear = (x, z) => {
    const bi = clamp(Math.floor((x + HALF) / CELL), 0, NB - 1), bj = clamp(Math.floor((z + HALF) / CELL), 0, NB - 1);
    return W.grid[bi][bj];
  };
  W.push = (p, r) => {
    let hit = null;
    const list = W.boxesNear(p.x, p.z);
    for (const b of list) {
      const cx = clamp(p.x, b.x0, b.x1), cz = clamp(p.z, b.z0, b.z1);
      let dx = p.x - cx, dz = p.z - cz; const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      let nx, nz, pen;
      if (d2 > 1e-8) { const d = Math.sqrt(d2); nx = dx / d; nz = dz / d; pen = r - d; }
      else { const l = p.x - b.x0, rr = b.x1 - p.x, t = p.z - b.z0, bt = b.z1 - p.z, m = Math.min(l, rr, t, bt); if (m === l) { nx = -1; nz = 0; } else if (m === rr) { nx = 1; nz = 0; } else if (m === t) { nx = 0; nz = -1; } else { nx = 0; nz = 1; } pen = m + r; }
      p.x += nx * pen; p.z += nz * pen; hit = { nx, nz, pen };
    }
    return hit;
  };
  W.rayBox = (ox, oy, oz, dx, dy, dz, maxT) => {
    let best = maxT;
    const bi = clamp(Math.floor((ox + HALF) / CELL), 0, NB - 1), bj = clamp(Math.floor((oz + HALF) / CELL), 0, NB - 1);
    for (let a = -1; a <= 1; a++) for (let c = -1; c <= 1; c++) {
      const gi = bi + a, gj = bj + c; if (gi < 0 || gj < 0 || gi >= NB || gj >= NB) continue;
      for (const b of W.grid[gi][gj]) {
        let t0 = 0, t1 = best;
        for (const [o, d, lo, hi] of [[ox, dx, b.x0, b.x1], [oy, dy, 0, b.h], [oz, dz, b.z0, b.z1]]) {
          if (Math.abs(d) < 1e-6) { if (o < lo || o > hi) { t0 = 1e9; break; } }
          else { let ta = (lo - o) / d, tb = (hi - o) / d; if (ta > tb) [ta, tb] = [tb, ta]; t0 = Math.max(t0, ta); t1 = Math.min(t1, tb); if (t0 > t1) { t0 = 1e9; break; } }
        }
        if (t0 < best) best = t0;
      }
    }
    return best;
  };

  /* map base canvas */
  W.drawMapBase = (c, size) => {
    const x = c.getContext('2d'), S = size / 800, o = size / 2;
    x.fillStyle = '#2f6f96'; x.fillRect(0, 0, size, size);
    x.fillStyle = '#d8c493'; x.fillRect(o - 345 * S, o - 345 * S, 690 * S, 690 * S);
    x.fillStyle = '#7f8186'; x.fillRect(o - (HALF + 8) * S, o - (HALF + 8) * S, (HALF * 2 + 16) * S, (HALF * 2 + 16) * S);
    x.fillStyle = '#3d3f44';
    for (let k = 0; k <= NB; k++) { x.fillRect(o + (nodePos(k) - 8) * S, o - (HALF + 8) * S, 16 * S, (HALF * 2 + 16) * S); x.fillRect(o - (HALF + 8) * S, o + (nodePos(k) - 8) * S, (HALF * 2 + 16) * S, 16 * S); }
    for (const b of W.blocks) {
      x.fillStyle = b.type === 'park' || b.type === 'resi' ? '#6a9a58' : '#a9a69d';
      x.fillRect(o + (b.cx - 30) * S, o + (b.cz - 30) * S, 60 * S, 60 * S);
      x.fillStyle = b.type === 'downtown' ? '#7c8089' : '#8d8a84';
      for (const bx of W.grid[b.bi][b.bj]) x.fillRect(o + bx.x0 * S, o + bx.z0 * S, (bx.x1 - bx.x0) * S, (bx.z1 - bx.z0) * S);
      if (b.type === 'park') { x.fillStyle = '#3d86a8'; x.beginPath(); x.arc(o + b.cx * S, o + b.cz * S, 8 * S, 0, 7); x.fill(); }
    }
  };
  progress(0.95, 'Spawning city life');
  return W;
}
