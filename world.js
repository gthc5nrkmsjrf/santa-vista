import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CELL, ROAD, NB, HALF, nodePos, blockC, rand, pick, clamp } from './util.js';
import { makeBuildingMaterials, std } from './models.js';
import { asphaltSet, paverSet, grassSet, roofSet, barkSet, foliageSet, frondTexture, waterNormal, glowTexture, fbm } from './textures.js';

const nextFrame = () => new Promise((r) => requestAnimationFrame(() => r()));
const paint = (geo, color) => { const g = geo.index ? geo.toNonIndexed() : geo.clone(); const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
const at = (g, x, y, z, rx = 0, ry = 0, rz = 0) => { g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(1, 1, 1))); return g; };
const merge = (arr) => mergeGeometries(arr);
const vcMat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2, ...o });

export async function createWorld(scene, progress) {
  const W = { blocks: [], grid: [], mats: null, towerTop: null, ferris: null, lamps: null, noAO: [] };
  const mats = (W.mats = makeBuildingMaterials());
  const roofMat = new THREE.MeshStandardMaterial({ color: '#7a7d82', roughness: 0.55, metalness: 0.6 });
  const concrete = new THREE.MeshStandardMaterial({ color: '#c9c6bd', roughness: 0.85 });
  const dummy = new THREE.Object3D(); const col = new THREE.Color();

  /* ground, sand, sea */
  const sandC = document.createElement('canvas'); sandC.width = sandC.height = 512; const sx = sandC.getContext('2d'); sx.fillStyle = '#d9c796'; sx.fillRect(0, 0, 512, 512); fbm(sx, 512, 512, { octaves: 6, base: 8, contrast: 1.2, alpha: 0.5 });
  for (let i = 0; i < 6000; i++) { sx.fillStyle = `rgba(${150 + Math.random() * 90 | 0},${130 + Math.random() * 80 | 0},${90 + Math.random() * 50 | 0},.5)`; sx.fillRect(Math.random() * 512, Math.random() * 512, 1.5, 1.5); }
  const sandTex = new THREE.CanvasTexture(sandC); sandTex.wrapS = sandTex.wrapT = THREE.RepeatWrapping; sandTex.repeat.set(60, 60); sandTex.colorSpace = THREE.SRGBColorSpace; sandTex.anisotropy = 8;
  const sand = new THREE.Mesh(new THREE.PlaneGeometry(760, 760), new THREE.MeshStandardMaterial({ map: sandTex, roughness: 1 }));
  sand.rotation.x = -Math.PI / 2; sand.position.y = -0.02; sand.receiveShadow = true; scene.add(sand);
  W.waterTex = waterNormal(); W.waterTex.repeat.set(500, 500);
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(8000, 8000), new THREE.MeshPhysicalMaterial({ color: '#0a4f73', roughness: 0.06, metalness: 0.0, normalMap: W.waterTex, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.8, clearcoat: 1, clearcoatRoughness: 0.05, ior: 1.33, specularIntensity: 1 }));
  sea.rotation.x = -Math.PI / 2; sea.position.y = -0.6; scene.add(sea); W.sea = sea; sea.userData.noAO = true;
  W.foam = [];
  const foamTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 32; const x = c.getContext('2d'); const g = x.createLinearGradient(0, 0, 0, 32); g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(0.5, 'rgba(235,248,255,.95)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 256, 32); for (let i = 0; i < 300; i++) { x.fillStyle = 'rgba(0,40,70,.18)'; x.fillRect(Math.random() * 256, Math.random() * 32, 3, 2); } const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t; })();
  for (const [x, z, w, d, rot] of [[0, 372, 780, 16, 0], [0, -372, 780, 16, Math.PI], [372, 0, 780, 16, -Math.PI / 2], [-372, 0, 780, 16, Math.PI / 2]]) {
    const t = foamTex.clone(); t.needsUpdate = true; t.repeat.set(30, 1);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: t, transparent: true, opacity: 0.8, depthWrite: false })); f.rotation.x = -Math.PI / 2; f.rotation.z = rot; f.position.set(x, -0.5, z); f.userData.noAO = true; scene.add(f); W.foam.push(f);
  }
  progress(0.05, 'Pouring concrete');
  await nextFrame();

  /* roads */
  const rs = asphaltSet(true), ps = asphaltSet(false);
  const len = NB * CELL + ROAD;
  for (const t of [rs.map, rs.normalMap, rs.orm]) t.repeat.set(1, len / 32);
  for (const t of [ps.map, ps.normalMap, ps.orm]) t.repeat.set(1, 0.5);
  const asphaltMat = (s) => new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughnessMap: s.orm, roughness: 1, metalness: 0, envMapIntensity: 1.0 });
  const roadMat = asphaltMat(rs);
  const roadGeo = new THREE.PlaneGeometry(ROAD, len); roadGeo.rotateX(-Math.PI / 2);
  for (let k = 0; k <= NB; k++) {
    const a = new THREE.Mesh(roadGeo, roadMat); a.position.set(nodePos(k), 0.02, 0); a.receiveShadow = true; scene.add(a);
    const b = new THREE.Mesh(roadGeo, roadMat); b.rotation.y = Math.PI / 2; b.position.set(0, 0.02, nodePos(k)); b.receiveShadow = true; scene.add(b);
  }
  const interMat = asphaltMat(ps);
  const inter = new THREE.InstancedMesh(new THREE.PlaneGeometry(ROAD, ROAD).rotateX(-Math.PI / 2), interMat, (NB + 1) ** 2);
  const m4 = new THREE.Matrix4(); let n = 0;
  for (let i = 0; i <= NB; i++) for (let j = 0; j <= NB; j++) { m4.makeTranslation(nodePos(i), 0.035, nodePos(j)); inter.setMatrixAt(n++, m4); }
  inter.receiveShadow = true; scene.add(inter);
  // crosswalks
  const cwMat = new THREE.MeshStandardMaterial({ color: '#d6d6d0', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  const cw = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.7, 3).rotateX(-Math.PI / 2), cwMat, (NB + 1) ** 2 * 4 * 8);
  n = 0; const q = new THREE.Matrix4(), r = new THREE.Matrix4();
  for (let i = 0; i <= NB; i++) for (let j = 0; j <= NB; j++) for (let side = 0; side < 4; side++) for (let s = 0; s < 8; s++) {
    const off = -6 + s * 1.7 + 0.35, edge = ROAD / 2 + 2;
    let x = nodePos(i), z = nodePos(j), rot = 0;
    if (side === 0) { x += edge; z += off; rot = Math.PI / 2; } else if (side === 1) { x -= edge; z += off; rot = Math.PI / 2; }
    else if (side === 2) { z += edge; x += off; } else { z -= edge; x += off; }
    q.makeRotationY(rot); r.makeTranslation(x, 0.047, z); r.multiply(q); cw.setMatrixAt(n++, r);
  }
  cw.receiveShadow = true; scene.add(cw);
  progress(0.15, 'Laying roads');
  await nextFrame();

  /* block pads, curbs, grass */
  const pv = paverSet([20, 20]);
  const padMat = new THREE.MeshStandardMaterial({ map: pv.map, normalMap: pv.normalMap, normalScale: new THREE.Vector2(1.1, 1.1), roughnessMap: pv.orm, roughness: 1, envMapIntensity: 0.6 });
  const gs = grassSet([14, 14]);
  const grassMat = new THREE.MeshStandardMaterial({ map: gs.map, normalMap: gs.normalMap, normalScale: new THREE.Vector2(1.5, 1.5), roughness: 0.95 });
  const padGeo = new THREE.BoxGeometry(60, 0.12, 60);
  const trees = [], lamps = [], extraProps = { hyd: [], bench: [], bin: [], bol: [] };
  const boxes = [];
  W.grid = Array.from({ length: NB }, () => Array.from({ length: NB }, () => []));
  const addBox = (bi, bj, cx, cz, w, d, h) => { const b = { x0: cx - w / 2, x1: cx + w / 2, z0: cz - d / 2, z1: cz + d / 2, h }; W.grid[bi][bj].push(b); return b; };
  const curbGeo = new THREE.BoxGeometry(1, 0.2, 0.4), curbMat = new THREE.MeshStandardMaterial({ color: '#bcbab2', roughness: 0.8 });
  const curbs = new THREE.InstancedMesh(curbGeo, curbMat, NB * NB * 4); let ci = 0;
  const shop = { glass: [], awn: [], sign: [] };
  const cap = new THREE.BoxGeometry(1, 1, 1);
  const rooftop = [];
  const facades = [[0, 1], [Math.PI, -1], [Math.PI / 2, 2], [-Math.PI / 2, -2]];
  const addShops = (cx, cz, w, d, h) => {
    for (const [rot, k] of facades) {
      const fw = Math.abs(k) === 1 ? w : d, off = Math.abs(k) === 1 ? d / 2 : w / 2; if (fw < 10) continue;
      const nx = k === 1 ? 0 : k === -1 ? 0 : k === 2 ? 1 : -1, nz = k === 1 ? 1 : k === -1 ? -1 : 0;
      const bays = Math.max(1, Math.floor((fw - 2) / 8));
      for (let b = 0; b < bays; b++) {
        const bw = (fw - 2) / bays, lo = -(fw - 2) / 2 + bw * (b + 0.5);
        const px = cx + nx * (off + 0.12) + (Math.abs(k) === 1 ? lo : 0), pz = cz + nz * (off + 0.12) + (Math.abs(k) === 1 ? 0 : lo);
        shop.glass.push([px, 1.95, pz, bw - 1.4, 3.3, 0.22, rot]);
        const ac = pick(['#b02a2a', '#1f5f8a', '#2a7a4a', '#c27a1a', '#5a2a7a', '#222']);
        shop.awn.push([px + nx * 0.7, 3.9, pz + nz * 0.7, bw - 1.2, 0.14, 1.5, rot, ac]);
        shop.sign.push([px + nx * 0.2, 5.2, pz + nz * 0.2, Math.min(bw - 2, 6), 0.9, 0.18, rot, pick(['#ff3b7a', '#35e0ff', '#ffd23b', '#7dff6a', '#ff7a2a', '#b46bff', '#ffffff'])]);
      }
    }
  };
  const bldMesh = (bi, bj, cx, cz, w, d, h, mi, shops = true) => {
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
    // parapet & roof details
    const par = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.9, d + 0.5), concrete); par.position.set(cx, h + 0.5, cz); par.castShadow = true; scene.add(par);
    const roofTop = new THREE.Mesh(new THREE.BoxGeometry(w - 0.6, 0.12, d - 0.6), std('#4a4b4e', { roughness: 0.95 })); roofTop.position.set(cx, h + 0.92, cz); scene.add(roofTop);
    let topY = h + 1;
    if (h > 52 && w > 20 && d > 20) {
      const sg = new THREE.BoxGeometry(w * 0.62, 12, d * 0.62); const uv2 = sg.attributes.uv; for (let i = 0; i < uv2.count; i++) { const f = i >> 2; if (f < 2) uv2.setXY(i, uv2.getX(i) * 2, uv2.getY(i) * 0.75); else if (f >= 4) uv2.setXY(i, uv2.getX(i) * 2, uv2.getY(i) * 0.75); }
      const sb = new THREE.Mesh(sg, mats[mi]); sb.position.set(cx, h + 6.9, cz); sb.castShadow = true; scene.add(sb); topY = h + 13;
    }
    for (let k = 0; k < 3; k++) rooftop.push([cx + rand(-w * 0.3, w * 0.3), topY + 0.1, cz + rand(-d * 0.3, d * 0.3), rand(1.5, 4), rand(1, 2.2), rand(1.5, 4)]);
    addBox(bi, bj, cx, cz, w, d, h);
    if (shops) addShops(cx, cz, w, d, h);
    return m;
  };
  const houseGlass = new THREE.MeshPhysicalMaterial({ color: '#12202e', metalness: 0.4, roughness: 0.05, emissive: '#ffcf8a', emissiveIntensity: 0, envMapIntensity: 1.8 });
  W.houseGlass = houseGlass;
  const trimMat = new THREE.MeshStandardMaterial({ color: '#f2efe8', roughness: 0.6 });
  const stucco = (c) => { const m = new THREE.MeshStandardMaterial({ color: c, roughness: 0.92, normalMap: ps.normalMap, normalScale: new THREE.Vector2(0.6, 0.6) }); return m; };
  const roofSets = ['#8a3b2a', '#4a4a52', '#6a4a30', '#5a5148'].map((c) => { const s = roofSet(c); const mt = new THREE.MeshStandardMaterial({ map: s.map, normalMap: s.normalMap, roughness: 0.85 }); s.map.repeat.set(6, 3); s.normalMap.repeat.set(6, 3); return mt; });
  const house = (bi, bj, cx, cz, w, d) => {
    const h = rand(4.5, 6.5), col = pick(['#e8d8b8', '#d9a79a', '#a9c4b0', '#c7d3e0', '#efe3a6', '#dcdcd4']);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), stucco(col)); m.position.set(cx, h / 2 + 0.06, cz); m.castShadow = m.receiveShadow = true; scene.add(m);
    const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.78, 2.8, 4), pick(roofSets)); roof.rotation.y = Math.PI / 4; roof.scale.set(w / Math.max(w, d) * 1.06, 1, d / Math.max(w, d) * 1.06); roof.position.set(cx, h + 1.46, cz); roof.castShadow = true; scene.add(roof);
    const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.12), std('#4a3220', { roughness: 0.5 })); door.position.set(cx, 1.2, cz + d / 2 + 0.04); scene.add(door);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.45, 0.1), trimMat); frame.position.set(cx, 1.3, cz + d / 2 + 0.02); scene.add(frame);
    const step = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.2, 1.1), concrete); step.position.set(cx, 0.17, cz + d / 2 + 0.55); scene.add(step);
    for (const s of [-1, 1]) {
      const fr = new THREE.Mesh(new THREE.BoxGeometry(1.7, 1.5, 0.1), trimMat); fr.position.set(cx + s * w * 0.3, 2.9, cz + d / 2 + 0.02); scene.add(fr);
      const wn = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 0.12), houseGlass); wn.position.set(cx + s * w * 0.3, 2.9, cz + d / 2 + 0.05); scene.add(wn);
      const mu = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.2, 0.14), trimMat); mu.position.copy(wn.position); scene.add(mu);
      const sh = new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.3, 0.08), std('#3f5a6a')); sh.position.set(cx + s * (w * 0.3 + 1.0), 2.9, cz + d / 2 + 0.03); scene.add(sh);
      const sh2 = sh.clone(); sh2.position.x = cx + s * (w * 0.3 - 1.0); scene.add(sh2);
    }
    if (Math.random() < 0.7) { const ch = new THREE.Mesh(new THREE.BoxGeometry(1, 3.2, 1), std('#8a5a4a', { roughness: 0.95 })); ch.position.set(cx + w * 0.3, h + 2.1, cz - d * 0.2); ch.castShadow = true; scene.add(ch); }
    if (Math.random() < 0.6) { const gar = new THREE.Mesh(new THREE.BoxGeometry(3.4, 2.4, 0.1), std('#e8e8e4', { roughness: 0.6 })); gar.position.set(cx - w * 0.28, 1.3, cz + d / 2 + 0.03); scene.add(gar); const dw = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 8).rotateX(-Math.PI / 2), concrete); dw.position.set(cx - w * 0.28, 0.14, cz + d / 2 + 4); scene.add(dw); }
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
      const pad = new THREE.Mesh(padGeo, padMat); pad.position.set(cx, 0.03, cz); pad.receiveShadow = true; scene.add(pad);
      for (const [x, z, sw, sz] of [[0, 29.8, 60.4, 1], [0, -29.8, 60.4, 1], [29.8, 0, 1, 60.4], [-29.8, 0, 1, 60.4]]) { dummy.position.set(cx + x, 0.1, cz + z); dummy.scale.set(sw === 1 ? 1 : sw, 1, sz === 1 ? 1 : sz); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); curbs.setMatrixAt(ci++, dummy.matrix); }
      if (type === 'park' || type === 'resi') { const gr = new THREE.Mesh(new THREE.BoxGeometry(50, 0.05, 50), grassMat); gr.position.set(cx, 0.1, cz); gr.receiveShadow = true; scene.add(gr); }
      if (type === 'park') {
        const pond = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 0.1, 40), new THREE.MeshPhysicalMaterial({ color: '#235e78', roughness: 0.04, metalness: 0, normalMap: W.waterTex, normalScale: new THREE.Vector2(0.3, 0.3), envMapIntensity: 1.6, clearcoat: 1 })); pond.position.set(cx, 0.16, cz); scene.add(pond);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(8.1, 0.35, 6, 40).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#8d8a82', roughness: 0.9 })); rim.position.set(cx, 0.2, cz); scene.add(rim);
        for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, rr = rand(11, 24); trees.push([cx + Math.cos(a) * rr, cz + Math.sin(a) * rr, rand(0.9, 1.4), false]); }
        for (let i = 0; i < 4; i++) { const a = i * 1.57 + 0.8; extraProps.bench.push([cx + Math.cos(a) * 11, cz + Math.sin(a) * 11, -a + Math.PI / 2]); }
      } else if (type === 'downtown') {
        const layout = Math.random();
        const tall = (cx0, cz0, w, dd, hmin, hmax) => bldMesh(bi, bj, cx0, cz0, w, dd, rand(hmin, hmax), pick([0, 1, 3, 3, 4, 5, 3, 5]));
        if (bi === 3 && bj === 4) {
          bldMesh(bi, bj, cx, cz, 30, 30, 150, 3);
          const cr1 = new THREE.Mesh(new THREE.BoxGeometry(22, 14, 22), mats[3]); cr1.position.set(cx, 157.1, cz); cr1.castShadow = true; scene.add(cr1);
          const cr2 = new THREE.Mesh(new THREE.BoxGeometry(14, 10, 14), new THREE.MeshPhysicalMaterial({ color: '#dfe3ea', metalness: 1, roughness: 0.12, clearcoat: 1 })); cr2.position.set(cx, 169, cz); cr2.castShadow = true; scene.add(cr2);
          W.towerTop = new THREE.Vector3(cx, 174, cz);
          const sp = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.9, 30, 8), new THREE.MeshStandardMaterial({ color: '#d8d8dc', metalness: 1, roughness: 0.2 })); sp.position.set(cx, 189, cz); scene.add(sp);
          W.beacon = new THREE.Mesh(new THREE.SphereGeometry(1.2, 10, 10), new THREE.MeshBasicMaterial({ color: '#ff2a2a' })); W.beacon.position.set(cx, 205, cz); scene.add(W.beacon);
        } else if (layout < 0.35) tall(cx, cz, rand(34, 44), rand(34, 44), 45, 110);
        else if (layout < 0.7) { tall(cx - 12.5, cz, 20, 44, 30, 85); tall(cx + 12.5, cz, 20, 44, 30, 85); }
        else for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) tall(cx + sx * 12.5, cz + sz * 12.5, 21, 21, 22, 70);
        for (let i = 0; i < 6; i++) extraProps.bol.push([cx + rand(-26, 26), cz + (Math.random() < 0.5 ? 29.2 : -29.2)]);
      } else if (type === 'mid') {
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) if (Math.random() < 0.9) bldMesh(bi, bj, cx + sx * 12.8, cz + sz * 12.8, rand(18, 23), rand(18, 23), rand(9, 32), pick([0, 1, 2, 2, 4, 5]));
      } else if (type === 'resi') {
        for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { house(bi, bj, cx + sx * 12.5 + rand(-2, 2), cz + sz * 12.5 + rand(-2, 2), rand(11, 15), rand(10, 14)); trees.push([cx + sx * 21, cz + sz * 4, 1, Math.random() < 0.5]); }
      }
      // street furniture
      if (type !== 'park') for (let i = 0; i < 2; i++) extraProps.bin.push([cx + rand(-26, 26), cz + (i ? 29 : -29)], [cx + (i ? 29 : -29), cz + rand(-26, 26)]);
      extraProps.hyd.push([cx + (Math.random() < 0.5 ? -1 : 1) * 29, cz + rand(-24, 24)], [cx + rand(-24, 24), cz + (Math.random() < 0.5 ? -1 : 1) * 29]);
      if (type === 'downtown' || type === 'mid') extraProps.bench.push([cx + rand(-20, 20), cz - 29, Math.PI / 2], [cx + rand(-20, 20), cz + 29, -Math.PI / 2]);
      // street trees & lamps
      if (type !== 'park') for (const s of [-1, 1]) { trees.push([cx + s * 28, cz - 14, 0.9, true]); trees.push([cx - 14, cz + s * 28, 0.9, true]); }
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) lamps.push([cx + sx * 28.5, cz + sz * 28.5, sx, sz]);
      if (++done % 8 === 0) { progress(0.15 + 0.6 * done / 64, 'Raising the skyline'); await nextFrame(); }
    }
  }
  curbs.count = ci; curbs.receiveShadow = true; curbs.castShadow = false; scene.add(curbs);
  // beach palms
  for (let i = 0; i < 70; i++) { const side = (Math.random() * 4) | 0, t = rand(-330, 330), o = rand(318, 336); const [x, z] = side === 0 ? [o, t] : side === 1 ? [-o, t] : side === 2 ? [t, o] : [t, -o]; trees.push([x, z, rand(1, 1.3), true]); }

  /* instanced shopfronts */
  const mkInst = (geo, mat, list, withColor) => {
    const im = new THREE.InstancedMesh(geo, mat, list.length);
    list.forEach((a, i) => { dummy.position.set(a[0], a[1], a[2]); dummy.scale.set(a[3], a[4], a[5]); dummy.rotation.set(a[8] || 0, a[6], 0); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); if (withColor) im.setColorAt(i, col.set(a[7])); });
    im.castShadow = true; im.receiveShadow = true; scene.add(im); return im;
  };
  W.shopGlass = new THREE.MeshPhysicalMaterial({ color: '#0e1a24', metalness: 0.5, roughness: 0.04, emissive: '#ffcf8a', emissiveIntensity: 0, envMapIntensity: 1.9 });
  mkInst(cap, W.shopGlass, shop.glass);
  const awnMat = new THREE.MeshStandardMaterial({ roughness: 0.8, side: THREE.DoubleSide });
  mkInst(cap, awnMat, shop.awn.map((a) => [a[0], a[1], a[2], a[3], a[4], a[5], a[6], a[7]]), true);
  W.signMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
  mkInst(cap, W.signMat, shop.sign, true); W.signs = true;
  const roofI = mkInst(cap, roofMat, rooftop.map((a) => [a[0], a[1] + a[4] / 2, a[2], a[3], a[4], a[5], 0]));

  /* street props (instanced, merged geometry) */
  const hydGeo = merge([paint(new THREE.CylinderGeometry(0.13, 0.15, 0.55, 10).translate(0, 0.3, 0), '#b4191c'), paint(new THREE.SphereGeometry(0.14, 10, 8).translate(0, 0.6, 0), '#b4191c'), paint(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8).rotateZ(Math.PI / 2).translate(0, 0.38, 0), '#c8c8c8'), paint(new THREE.CylinderGeometry(0.17, 0.17, 0.06, 10).translate(0, 0.08, 0), '#b4191c')]);
  const benchGeo = merge([paint(new THREE.BoxGeometry(1.8, 0.06, 0.5).translate(0, 0.5, 0), '#8a5a30'), paint(new THREE.BoxGeometry(1.8, 0.4, 0.06).translate(0, 0.78, -0.24).rotateX(0), '#8a5a30'), paint(new THREE.BoxGeometry(0.06, 0.5, 0.5).translate(0.8, 0.25, 0), '#2a2a2e'), paint(new THREE.BoxGeometry(0.06, 0.5, 0.5).translate(-0.8, 0.25, 0), '#2a2a2e')]);
  const binGeo = merge([paint(new THREE.CylinderGeometry(0.28, 0.24, 0.85, 10).translate(0, 0.45, 0), '#2e4a3a'), paint(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 10).translate(0, 0.9, 0), '#1c1c1e')]);
  const bolGeo = merge([paint(new THREE.CylinderGeometry(0.1, 0.1, 0.8, 8).translate(0, 0.4, 0), '#7a7d82'), paint(new THREE.SphereGeometry(0.1, 8, 6).translate(0, 0.8, 0), '#7a7d82')]);
  const propMat = vcMat({ roughness: 0.45, metalness: 0.3 });
  const putProps = (geo, list) => { const im = new THREE.InstancedMesh(geo, propMat, list.length); list.forEach(([x, z, ry], i) => { dummy.position.set(x, 0.09, z); dummy.rotation.set(0, ry || 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); }); im.castShadow = true; scene.add(im); };
  putProps(hydGeo, extraProps.hyd); putProps(benchGeo, extraProps.bench); putProps(binGeo, extraProps.bin); putProps(bolGeo, extraProps.bol);

  /* instanced trees (round canopy) and palms */
  const barkS = barkSet(), folS = foliageSet();
  const barkMat = new THREE.MeshStandardMaterial({ map: barkS.map, normalMap: barkS.normalMap, roughness: 0.95 });
  const folMat = new THREE.MeshStandardMaterial({ map: folS.map, normalMap: folS.normalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.85, vertexColors: true });
  const blob = (r, x, y, z) => { const g = new THREE.IcosahedronGeometry(r, 3); const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const k = 1 + 0.18 * Math.sin(p.getX(i) * 3.1 + x) * Math.cos(p.getZ(i) * 2.7 + z) + (Math.random() - 0.5) * 0.12; p.setXYZ(i, p.getX(i) * k + x, p.getY(i) * k * 0.9 + y, p.getZ(i) * k + z); } g.computeVertexNormals(); const c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const t = clamp((p.getY(i) - (y - r)) / (2 * r), 0, 1), v = 0.45 + t * 0.65; c[i * 3] = v; c[i * 3 + 1] = v; c[i * 3 + 2] = v * 0.9; } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; };
  const crownGeo = merge([blob(1.2, 0, 0, 0), blob(0.9, 0.9, -0.3, 0.2), blob(0.9, -0.8, -0.2, -0.4), blob(0.85, 0.1, 0.5, 0.8), blob(0.8, -0.2, 0.7, -0.8)].map((g) => g.index ? g.toNonIndexed() : g));
  const trunkGeo = new THREE.CylinderGeometry(0.14, 0.26, 1, 8, 4); trunkGeo.translate(0, 0.5, 0);
  const palmTrunk = new THREE.CylinderGeometry(0.16, 0.3, 1, 8, 10); palmTrunk.translate(0, 0.5, 0);
  { const p = palmTrunk.attributes.position; for (let i = 0; i < p.count; i++) { const y = p.getY(i); p.setX(i, p.getX(i) + Math.sin(y * 1.4) * 0.16 * y); } palmTrunk.computeVertexNormals(); }
  const round = trees.filter((t) => !t[3]), palms = trees.filter((t) => t[3]);
  const rt = new THREE.InstancedMesh(trunkGeo, barkMat, round.length), rc = new THREE.InstancedMesh(crownGeo, folMat, round.length);
  round.forEach(([x, z, s], i) => { const h = 3.2 * s; dummy.position.set(x, 0.1, z); dummy.scale.set(s, h, s); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); rt.setMatrixAt(i, dummy.matrix); dummy.position.set(x, h + 1.4 * s, z); dummy.scale.setScalar(s * rand(1.2, 1.7)); dummy.rotation.set(0, rand(0, 6), 0); dummy.updateMatrix(); rc.setMatrixAt(i, dummy.matrix); rc.setColorAt(i, col.set(pick(['#ffffff', '#e8f4d8', '#ffffe0', '#d8ecc8']))); });
  rt.castShadow = rc.castShadow = true; rt.receiveShadow = rc.receiveShadow = true; scene.add(rt, rc);
  const pt = new THREE.InstancedMesh(palmTrunk, barkMat, palms.length);
  const frondTex = frondTexture();
  const frondGeo = (() => { const seg = 8, wd = 1.15, len = 3.6, pos = [], uv = [], idx = []; for (let i = 0; i <= seg; i++) { const t = i / seg, z = t * len * Math.cos(t * 0.5), y = -t * t * 1.5 + t * 0.5, w = wd * Math.sin(Math.PI * Math.min(1, t * 1.15 + 0.15)) ** 0.6; pos.push(-w, y, z, w, y, z); uv.push(0, t, 1, t); if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals(); return g; })();
  const frondMat = new THREE.MeshStandardMaterial({ map: frondTex, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 0.6, color: '#ffffff', emissive: '#1f4a14', emissiveIntensity: 0.55 });
  const FR = 10, fronds = new THREE.InstancedMesh(frondGeo, frondMat, palms.length * FR);
  palms.forEach(([x, z, s], i) => {
    const h = 8 * s, lean = rand(-0.12, 0.12); dummy.position.set(x, 0.1, z); dummy.scale.set(s, h, s); dummy.rotation.set(0, rand(0, 6.28), 0); dummy.updateMatrix(); pt.setMatrixAt(i, dummy.matrix);
    const bend = Math.sin(1.4 * h) * 0.16 * h * s; // approx top offset of bent trunk (in local x)
    for (let k = 0; k < FR; k++) { dummy.position.set(x + bend * Math.cos(0), h + 0.15, z); dummy.rotation.set(rand(-0.25, 0.1), k / FR * Math.PI * 2 + rand(-0.2, 0.2), 0); dummy.scale.setScalar(s * rand(0.9, 1.15)); dummy.updateMatrix(); fronds.setMatrixAt(i * FR + k, dummy.matrix); }
  });
  pt.castShadow = true; fronds.castShadow = true; fronds.receiveShadow = true; fronds.userData.noAO = true; scene.add(pt, fronds); W.noAO.push(fronds);

  /* street lamps with glow pools */
  const poleGeo = merge([paint(new THREE.CylinderGeometry(0.07, 0.11, 7.2, 8).translate(0, 3.6, 0), '#3a3d42'), paint(new THREE.CylinderGeometry(0.16, 0.2, 0.5, 8).translate(0, 0.25, 0), '#2a2c30'), paint(new THREE.BoxGeometry(0.1, 0.1, 1.8).translate(0, 7.1, 0.8), '#3a3d42'), paint(new THREE.BoxGeometry(0.5, 0.12, 0.9).translate(0, 7.0, 1.6), '#4a4d52')]);
  const poles = new THREE.InstancedMesh(poleGeo, vcMat({ roughness: 0.5, metalness: 0.7 }), lamps.length);
  const headGeo = new THREE.BoxGeometry(0.42, 0.06, 0.8).translate(0, 6.93, 1.6);
  const heads = new THREE.InstancedMesh(headGeo, new THREE.MeshStandardMaterial({ color: '#f0f0f0', emissive: '#ffd9a0', emissiveIntensity: 0 }), lamps.length);
  const poolTex = glowTexture('rgba(255,205,130,1)'), poolMat = new THREE.MeshBasicMaterial({ map: poolTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 });
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(16, 16).rotateX(-Math.PI / 2), poolMat, lamps.length); pools.userData.noAO = true; W.noAO.push(pools);
  lamps.forEach(([x, z, sx, sz], i) => { const ry = Math.atan2(sx, sz); dummy.rotation.set(0, ry, 0); dummy.scale.set(1, 1, 1); dummy.position.set(x, 0.1, z); dummy.updateMatrix(); poles.setMatrixAt(i, dummy.matrix); heads.setMatrixAt(i, dummy.matrix); dummy.position.set(x + sx * 2.2, 0.12, z + sz * 2.2); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); pools.setMatrixAt(i, dummy.matrix); });
  poles.castShadow = true; scene.add(poles, heads, pools); W.lampMat = heads.material; W.poolMat = poolMat;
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
