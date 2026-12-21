import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { pick, rand } from './util.js';
import { facadeSet, fabricNormal, beamTexture } from './textures.js';

/* ---------- environment (sky-driven image based lighting) ---------- */
export let envTex = null;
let pmrem = null, envRT = null;
export function updateEnv(renderer, scene, skyScene) {
  if (!pmrem) pmrem = new THREE.PMREMGenerator(renderer);
  const rt = pmrem.fromScene(skyScene, 0.02, 1, 4000);
  if (envRT) envRT.dispose(); envRT = rt; envTex = rt.texture; scene.environment = envTex;
}
export const fx = { beamMat: null, beamTex: null };

const matCache = new Map();
export function std(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o }));
  return matCache.get(k);
}

/* ---------- Building materials (PBR facades) ---------- */
export function makeBuildingMaterials() {
  const conc = facadeSet('concrete'), glass = facadeSet('glass');
  const mk = (set, tint, extra = {}) => new THREE.MeshStandardMaterial({
    color: tint, map: set.map, normalMap: set.normalMap, normalScale: new THREE.Vector2(1.2, 1.2), roughnessMap: set.orm, metalnessMap: set.orm, roughness: 1, metalness: 1,
    emissiveMap: set.emissiveMap, emissive: new THREE.Color('#ffd9a0'), emissiveIntensity: 0, envMapIntensity: 1.1, ...extra,
  });
  return [mk(conc, '#ddd7ca'), mk(conc, '#c4c0b6'), mk(conc, '#b98a70'), mk(glass, '#bfd6e8'), mk(conc, '#eee8da'), mk(glass, '#8f9aa8')];
}

/* ---------- Cars ---------- */
export const CAR_TYPES = {
  sedan: { name: 'Castor Vero', L: 4.7, W: 1.9, wr: 0.34, accel: 15, max: 34, grip: 5.5, steer: 0.6, hp: 1000, mass: 1.3,
    pts: [[0, .3], [0, .82], [.16, .9], [.30, .93], [.41, 1.44], [.62, 1.44], [.74, .95], [.93, .88], [1, .7], [1, .3]],
    glass: [[.315, .98], [.415, 1.39], [.615, 1.39], [.725, 1.0]], rw: [[.30, .93], [.41, 1.44]], ws: [[.62, 1.44], [.74, .95]],
    colors: ['#8a1f2b', '#1e3d6b', '#d8d8d4', '#2b2e33', '#4f6b52', '#a98f5a'] },
  sports: { name: 'Vanguard GT', L: 4.4, W: 1.95, wr: 0.34, accel: 27, max: 55, grip: 6.5, steer: 0.5, hp: 900, mass: 1.1,
    pts: [[0, .28], [0, .66], [.12, .75], [.30, .78], [.44, 1.14], [.62, 1.16], [.76, .8], [.94, .68], [1, .52], [1, .28]],
    glass: [[.31, .82], [.45, 1.1], [.61, 1.12], [.745, .84]], rw: [[.30, .78], [.44, 1.14]], ws: [[.62, 1.16], [.76, .8]],
    colors: ['#e0a100', '#c1121f', '#0b6bcb', '#f2f2f2', '#18a874'] },
  pickup: { name: 'Bruiser T-150', L: 5.4, W: 2.05, wr: 0.42, accel: 15, max: 36, grip: 4.5, steer: 0.5, hp: 1300, mass: 1.8,
    pts: [[0, .4], [0, 1.12], [.44, 1.12], [.45, 1.82], [.70, 1.82], [.80, 1.3], [.96, 1.18], [1, .95], [1, .4]],
    glass: [[.46, 1.28], [.465, 1.76], [.695, 1.76], [.785, 1.33]], rw: null, ws: [[.70, 1.82], [.80, 1.3]],
    colors: ['#6b4f2a', '#2f3d2f', '#b5b5b0', '#7a1f1f'] },
  suv: { name: 'Titan LX', L: 4.9, W: 2.0, wr: 0.4, accel: 16, max: 36, grip: 5, steer: 0.55, hp: 1200, mass: 1.7,
    pts: [[0, .4], [0, 1.3], [.1, 1.4], [.22, 1.8], [.7, 1.8], [.82, 1.35], [.95, 1.2], [1, .95], [1, .4]],
    glass: [[.23, 1.4], [.24, 1.75], [.69, 1.75], [.8, 1.4]], rw: [[.1, 1.4], [.22, 1.8]], ws: [[.7, 1.8], [.82, 1.35]],
    colors: ['#1c1c1f', '#c9c9c6', '#3b4a63'] },
  muscle: { name: 'Hammer 70', L: 4.9, W: 1.95, wr: 0.36, accel: 24, max: 48, grip: 4.8, steer: 0.5, hp: 1000, mass: 1.5,
    pts: [[0, .3], [0, .85], [.2, .93], [.34, .96], [.46, 1.3], [.62, 1.32], [.74, .99], [.95, .93], [1, .78], [1, .3]],
    glass: [[.35, 1.0], [.465, 1.26], [.615, 1.28], [.73, 1.02]], rw: [[.34, .96], [.46, 1.3]], ws: [[.62, 1.32], [.74, .99]],
    colors: ['#ff6a00', '#111', '#7a0c0c', '#2e5aa8'] },
  van: { name: 'Hauler 350', L: 5.3, W: 2.05, wr: 0.4, accel: 11, max: 28, grip: 4.2, steer: 0.5, hp: 1400, mass: 2.2,
    pts: [[0, .45], [0, 2.2], [.7, 2.2], [.82, 1.6], [.97, 1.35], [1, 1.05], [1, .45]],
    glass: [[.74, 1.7], [.725, 2.1], [.77, 2.1], [.84, 1.7]], rw: null, ws: [[.7, 2.2], [.82, 1.6]],
    colors: ['#f0f0f0', '#d4a017', '#3a6ea5'] },
  taxi: { base: 'sedan', name: 'Downtown Cab', colors: ['#f2b705'] },
  police: { base: 'sedan', name: 'SVPD Cruiser', colors: ['#14171c'], accel: 20, max: 42 },
};
for (const k of Object.keys(CAR_TYPES)) { const t = CAR_TYPES[k]; if (t.base) CAR_TYPES[k] = { ...CAR_TYPES[t.base], ...t }; }

const geoCache = {};
function carGeos(key) {
  const T = CAR_TYPES[key], bk = T.base || key;
  if (geoCache[bk]) return geoCache[bk];
  const { L, W, pts, glass, rw, ws } = CAR_TYPES[bk];
  const sh = new THREE.Shape();
  pts.forEach(([t, h], i) => { const px = (t - 0.5) * L; i ? sh.lineTo(px, h) : sh.moveTo(px, h); });
  const bev = 0.06, depth = W - bev * 2;
  const body = new THREE.ExtrudeGeometry(sh, { depth, bevelEnabled: true, bevelThickness: bev, bevelSize: bev, bevelSegments: 2, curveSegments: 1 });
  body.translate(0, 0, -depth / 2); body.rotateY(-Math.PI / 2);
  const gs = new THREE.Shape();
  glass.forEach(([t, h], i) => { const px = (t - 0.5) * L; i ? gs.lineTo(px, h) : gs.moveTo(px, h); });
  const gl = new THREE.ExtrudeGeometry(gs, { depth: W + 0.04, bevelEnabled: false });
  gl.translate(0, 0, -(W + 0.04) / 2); gl.rotateY(-Math.PI / 2);
  const quad = (a, b) => {
    if (!a) return null;
    const P = [(a[0] - 0.5) * L, a[1]], Q = [(b[0] - 0.5) * L, b[1]];
    let dx = Q[0] - P[0], dy = Q[1] - P[1]; const l = Math.hypot(dx, dy); dx /= l; dy /= l;
    let nz = -dy, ny = dx; if (ny < 0) { nz = -nz; ny = -ny; }
    const hw = W * 0.42, o = 0.025, v = [];
    for (const p of [P, Q]) for (const s of [-1, 1]) v.push(s * hw, p[1] + ny * o, p[0] + nz * o);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.setIndex([0, 1, 2, 1, 3, 2]); g.computeVertexNormals();
    return g;
  };
  return (geoCache[bk] = { body, gl, ws: quad(ws[0], ws[1]), rw: quad(rw && rw[0], rw && rw[1]) });
}


const tireProfile = (r) => { const pts = []; const w = 0.13; const R = r, ri = r * 0.62;
  pts.push(new THREE.Vector2(ri, -w * 0.9), new THREE.Vector2(R * 0.9, -w), new THREE.Vector2(R * 0.985, -w * 0.7), new THREE.Vector2(R, -w * 0.3), new THREE.Vector2(R, w * 0.3), new THREE.Vector2(R * 0.985, w * 0.7), new THREE.Vector2(R * 0.9, w), new THREE.Vector2(ri, w * 0.9));
  return pts; };
const tireMat = new THREE.MeshStandardMaterial({ color: '#141414', roughness: 0.82, metalness: 0, side: THREE.DoubleSide });
const rimMat = new THREE.MeshPhysicalMaterial({ color: '#c9ccd2', roughness: 0.18, metalness: 1, clearcoat: 0.3 });
const discMat = new THREE.MeshStandardMaterial({ color: '#4a4a4e', roughness: 0.5, metalness: 0.85 });
const brakeMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.7 });
const caliperMat = new THREE.MeshStandardMaterial({ color: '#b00d12', roughness: 0.4, metalness: 0.2 });
const chrome = new THREE.MeshPhysicalMaterial({ color: '#e8eaee', roughness: 0.06, metalness: 1 });
const trim = new THREE.MeshStandardMaterial({ color: '#0b0b0d', roughness: 0.55, metalness: 0.2 });
const wheelGeo = {};
const plateTex = [0, 1, 2, 3].map(() => { const c = document.createElement('canvas'); c.width = 128; c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#e9e9e4'; x.fillRect(0, 0, 128, 64); x.fillStyle = '#244a8a'; x.fillRect(0, 0, 128, 12); x.fillStyle = '#fff'; x.font = 'bold 9px sans-serif'; x.textAlign = 'center'; x.fillText('SANTA VISTA', 64, 10); x.fillStyle = '#16181c'; x.font = 'bold 34px monospace'; x.textAlign = 'center'; const L = 'ABCDEFGHJKLMNPRSTUVWXYZ'; x.fillText(Math.floor(Math.random() * 9 + 1) + L[Math.random() * L.length | 0] + L[Math.random() * L.length | 0] + L[Math.random() * L.length | 0] + (Math.random() * 900 + 100 | 0), 64, 50); x.strokeStyle = '#666'; x.strokeRect(1, 1, 126, 62); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; });
const shadowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); const g = x.createRadialGradient(64, 64, 8, 64, 64, 64); g.addColorStop(0, 'rgba(0,0,0,.7)'); g.addColorStop(0.6, 'rgba(0,0,0,.35)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
const shadowMat = new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
const interiorMat = new THREE.MeshStandardMaterial({ color: '#2a2724', roughness: 0.85 });
const seatMat = new THREE.MeshStandardMaterial({ color: '#3a342e', roughness: 0.7 });

function getWheelGeo(wr) {
  const k = wr.toFixed(2);
  if (wheelGeo[k]) return wheelGeo[k];
  const tire = new THREE.LatheGeometry(tireProfile(wr), 28); tire.rotateZ(Math.PI / 2);
  const parts = [];
  const face = new THREE.CylinderGeometry(wr * 0.64, wr * 0.64, 0.05, 24).rotateZ(Math.PI / 2); face.translate(0.1, 0, 0); parts.push(face);
  const hub = new THREE.CylinderGeometry(wr * 0.14, wr * 0.14, 0.09, 12).rotateZ(Math.PI / 2); hub.translate(0.12, 0, 0); parts.push(hub);
  for (let i = 0; i < 5; i++) { const sp = new THREE.BoxGeometry(0.035, wr * 0.52, wr * 0.11); sp.translate(0.125, wr * 0.3, 0); sp.rotateX(i / 5 * Math.PI * 2); parts.push(sp); }
  const lip = new THREE.TorusGeometry(wr * 0.62, 0.02, 6, 24).rotateY(Math.PI / 2); lip.translate(0.1, 0, 0); parts.push(lip);
  const rim = mergeGeometries(parts.map((p) => p.toNonIndexed()));
  const rimL = rim.clone(); rimL.scale(-1, 1, 1); // inner copy for other side handled by mirroring group
  const disc = new THREE.CylinderGeometry(wr * 0.5, wr * 0.5, 0.03, 20).rotateZ(Math.PI / 2); disc.translate(0.03, 0, 0);
  const caliper = new THREE.BoxGeometry(0.06, wr * 0.3, wr * 0.22); caliper.translate(0.045, wr * 0.35, wr * 0.32);
  const pc = (g, c) => { const q = g.index ? g.toNonIndexed() : g.clone(); q.deleteAttribute('uv'); const col = new THREE.Color(c), n = q.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = col.r; a[i * 3 + 1] = col.g; a[i * 3 + 2] = col.b; } q.setAttribute('color', new THREE.BufferAttribute(a, 3)); return q; };
  const brake = mergeGeometries([pc(disc, '#55555a'), pc(caliper, '#b00d12')]);
  return (wheelGeo[k] = { tire, rim, brake });
}

export function buildCar(key, color) {
  const T = CAR_TYPES[key], bk = T.base || key, B = CAR_TYPES[bk];
  const geos = carGeos(key), { L, W } = B;
  const root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  const bodyMat = new THREE.MeshPhysicalMaterial({ color, metalness: 0.62, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.25 });
  const body = new THREE.Mesh(geos.body, bodyMat); body.castShadow = true; tilt.add(body);
  const gm = new THREE.MeshPhysicalMaterial({ color: '#0b1218', metalness: 0.15, roughness: 0.03, transparent: true, opacity: 0.62, envMapIntensity: 1.8, side: THREE.DoubleSide, depthWrite: false });
  const groups = new Map(), _mm = new THREE.Matrix4(), _qq = new THREE.Quaternion(), _ee = new THREE.Euler(), _ss = new THREE.Vector3(1, 1, 1), _pp = new THREE.Vector3();
  const add = (geo, mat, x, y, z, ro) => { const g = geo.clone(); _mm.compose(_pp.set(x, y, z), _qq.setFromEuler(ro ? _ee.set(...ro) : _ee.set(0, 0, 0)), _ss); g.applyMatrix4(_mm); if (!groups.has(mat)) groups.set(mat, []); groups.get(mat).push(g); };
  const glassParts = [geos.gl, geos.ws, geos.rw].filter(Boolean).map((g) => g.index ? g.toNonIndexed() : g);
  const glassMesh = new THREE.Mesh(mergeGeometries(glassParts.map((g) => { const c = g.clone(); c.deleteAttribute('uv'); return c; })), gm); glassMesh.renderOrder = 2; tilt.add(glassMesh);
  const g0 = B.glass[0], g1 = B.glass[1], g2 = B.glass[2], g3 = B.glass[3];
  const cabinMid = ((g1[0] + g2[0]) / 2 - 0.5) * L, floorY = 0.42;
  // interior: dash, seats, steering wheel
  const wsBase = B.ws[1], dashZ = (wsBase[0] - 0.5) * L - 0.32;
  add(new THREE.BoxGeometry(W * 0.84, 0.14, 0.42), interiorMat, 0, Math.min(wsBase[1] - 0.05, g1[1] - 0.35), dashZ);
  add(new THREE.BoxGeometry(W * 0.84, 0.05, 0.1), trim, 0, Math.min(wsBase[1] - 0.05, g1[1] - 0.35) + 0.09, dashZ - 0.08);
  for (const s of [-1, 1]) { add(new THREE.BoxGeometry(0.46, 0.1, 0.5), seatMat, s * W * 0.22, floorY + 0.18, cabinMid - 0.15); add(new THREE.BoxGeometry(0.44, 0.58, 0.12), seatMat, s * W * 0.22, floorY + 0.5, cabinMid - 0.42, [-0.12, 0, 0]); add(new THREE.BoxGeometry(0.2, 0.18, 0.1), seatMat, s * W * 0.22, floorY + 0.86, cabinMid - 0.46); }
  add(new THREE.BoxGeometry(W * 0.84, 0.06, L * (g2[0] - g1[0]) * 0.96), interiorMat, 0, floorY, cabinMid);
  add(new THREE.TorusGeometry(0.17, 0.02, 6, 16), trim, W * 0.22 * -1 - 0.0, Math.min(wsBase[1] - 0.05, g1[1] - 0.35) + 0.12, dashZ - 0.22, [-0.9, 0, 0]);
  // shut lines, handles, pillars
  const seam = (t, y1, y2) => { for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.012, y2 - y1, 0.014), trim, s * (W / 2 + 0.058), (y1 + y2) / 2, (t - 0.5) * L); };
  const midT = (g1[0] + g2[0]) / 2;
  seam(g1[0] + (midT - g1[0]) * 0.1, 0.38, g1[1] - 0.05); seam(midT, 0.38, g1[1] - 0.02); seam(g2[0] - (g2[0] - midT) * 0.05, 0.38, g2[1] - 0.05);
  for (const s of [-1, 1]) {
    add(new THREE.BoxGeometry(0.012, 0.012, L * 0.05), trim, s * (W / 2 + 0.058), 0.4, cabinMid, null);
    for (const dz of [-0.28, 0.28]) add(new THREE.BoxGeometry(0.02, 0.025, 0.14), chrome, s * (W / 2 + 0.06), g0[1] - 0.04, cabinMid + dz * (L * 0.1));
    // pillars (black out the glass edges)
    // mirrors
    add(new THREE.BoxGeometry(0.06, 0.1, 0.16), bodyMat, s * (W / 2 + 0.14), wsBase[1] + 0.08, (wsBase[0] - 0.5) * L - 0.12);
    add(new THREE.BoxGeometry(0.04, 0.03, 0.08), trim, s * (W / 2 + 0.07), wsBase[1] + 0.03, (wsBase[0] - 0.5) * L - 0.08);
  }
  // grille, bumpers, intakes, plates
  const fz = L / 2, rz = -L / 2, ph = B.pts[B.pts.length - 2][1];
  for (const s of [1, -1]) add(new THREE.BoxGeometry(W * 0.9, 0.2, 0.14), trim, 0, 0.4, s * (L / 2 + 0.01));
  add(new THREE.BoxGeometry(W * 0.5, 0.16, 0.05), trim, 0, Math.min(ph - 0.12, 0.6), fz + 0.025);
  add(new THREE.BoxGeometry(W * 0.5, 0.014, 0.055), chrome, 0, Math.min(ph - 0.12, 0.6) + 0.085, fz + 0.03);
  add(new THREE.BoxGeometry(W * 0.56, 0.09, 0.05), trim, 0, 0.3, fz + 0.04);
  const plateMat = new THREE.MeshStandardMaterial({ map: pick(plateTex), roughness: 0.4 });
  for (const [z, f] of [[fz + 0.082, 1], [rz - 0.082, -1]]) add(new THREE.PlaneGeometry(0.5, 0.25), plateMat, 0, 0.42, z + f * 0.002, [0, f < 0 ? Math.PI : 0, 0]);
  // exhaust
  for (const s of [-1, 1]) add(new THREE.CylinderGeometry(0.045, 0.045, 0.12, 10).rotateX(Math.PI / 2), chrome, s * W * 0.3, 0.27, rz - 0.06);
  // lights
  const headMat = new THREE.MeshStandardMaterial({ color: '#fff7dc', emissive: '#fff2c0', emissiveIntensity: 0.6, roughness: 0.1 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#7a0000', emissive: '#ff1a1a', emissiveIntensity: 0.35, roughness: 0.2 });
  const drlMat = new THREE.MeshBasicMaterial({ color: '#cfe6ff' });
  for (const s of [-1, 1]) {
    const hy = Math.min(ph - 0.05, 0.75);
    add(new THREE.BoxGeometry(0.42, 0.15, 0.05), chrome, s * W * 0.34, hy, fz + 0.012);
    add(new THREE.BoxGeometry(0.36, 0.11, 0.06), headMat, s * W * 0.34, hy, fz + 0.02);
    add(new THREE.BoxGeometry(0.3, 0.018, 0.07), drlMat, s * W * 0.34, hy - 0.095, fz + 0.025);
    add(new THREE.BoxGeometry(0.46, 0.12, 0.06), tailMat, s * W * 0.33, B.pts[1][1] - 0.1, rz - 0.012);
    add(new THREE.BoxGeometry(0.46, 0.02, 0.07), chrome, s * W * 0.33, B.pts[1][1] - 0.18, rz - 0.015);
  }
  add(new THREE.BoxGeometry(W * 0.2, 0.025, 0.05), tailMat, 0, B.pts[1][1] - 0.1, rz - 0.012);
  // headlight beam decals (night)
  if (!fx.beamMat) { fx.beamTex = beamTexture(); fx.beamMat = new THREE.MeshBasicMaterial({ map: fx.beamTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -3, fog: true }); }
  const beamParts = []; for (const s of [-1, 1]) { const bg = new THREE.PlaneGeometry(2.6, 15); bg.rotateX(-Math.PI / 2); bg.rotateY(s * 0.05); bg.translate(s * W * 0.3, 0.07, fz + 7.5); beamParts.push(bg); }
  const beamMesh = new THREE.Mesh(mergeGeometries(beamParts), fx.beamMat); beamMesh.userData.noAO = true; tilt.add(beamMesh);
  // contact shadow
  const cs = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.25, L * 1.18), shadowMat); cs.rotation.x = -Math.PI / 2; cs.position.y = 0.045; cs.userData.noAO = true; root.add(cs);
  // wheels
  const wheels = [], fronts = [], wr = B.wr, WG = getWheelGeo(wr);
  for (const [t, front] of [[0.8, true], [0.2, false]]) for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * (W / 2 - 0.12), wr, (t - 0.5) * L);
    const spin = new THREE.Group(), outer = new THREE.Group(); if (s < 0) outer.scale.x = -1;
    const tire = new THREE.Mesh(WG.tire, tireMat); tire.castShadow = true; const rim = new THREE.Mesh(WG.rim, rimMat);
    outer.add(tire, rim); spin.add(outer); pivot.add(spin);
    const bd = new THREE.Group(); if (s < 0) bd.scale.x = -1; bd.add(new THREE.Mesh(WG.brake, brakeMat)); pivot.add(bd);
    root.add(pivot); wheels.push(spin); if (front) fronts.push(pivot);
  }
  for (const [mat, list] of groups) { const mm = new THREE.Mesh(mergeGeometries(list.map((g) => { if (!mat.map) g.deleteAttribute('uv'); return g; })), mat); mm.castShadow = mat === trim || mat === chrome; tilt.add(mm); }
  const extras = {};
  if (key === 'police') {
    for (const s of [-1, 1]) { const d = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, L * 0.28), std('#f4f4f4', { roughness: 0.4 })); d.position.set(s * (W / 2 + 0.065), 0.7, -0.1); tilt.add(d); }
    const hood = new THREE.Mesh(new THREE.BoxGeometry(W * 0.5, 0.01, L * 0.14), std('#f4f4f4')); hood.position.set(0, B.pts[B.pts.length - 3][1] + 0.01, L * 0.3); tilt.add(hood);
    const bar = new THREE.Group(); bar.position.set(0, 1.5, 0.1);
    extras.red = new THREE.MeshStandardMaterial({ color: '#400', emissive: '#f00', emissiveIntensity: 0, roughness: 0.2 });
    extras.blue = new THREE.MeshStandardMaterial({ color: '#004', emissive: '#14f', emissiveIntensity: 0, roughness: 0.2 });
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.3), extras.red); a.position.x = 0.3;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.3), extras.blue); b.position.x = -0.3;
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.25, 0.05, 0.34), trim); base.position.y = -0.09;
    bar.add(a, b, base); tilt.add(bar);
    extras.lightRed = new THREE.PointLight('#f22', 0, 18); extras.lightRed.position.set(0.5, 1.8, 0); extras.lightBlue = new THREE.PointLight('#28f', 0, 18); extras.lightBlue.position.set(-0.5, 1.8, 0);
    tilt.add(extras.lightRed, extras.lightBlue);
  }
  if (key === 'taxi') {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 0.28), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffe9a0', emissiveIntensity: 0.6 })); s.position.set(0, 1.53, 0.1); tilt.add(s);
    for (const sd of [-1, 1]) { const ck = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.1, L * 0.5), std('#111')); ck.position.set(sd * (W / 2 + 0.062), 0.55, -0.1); tilt.add(ck); }
  }
  if (key === 'van') {
    const st = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.35, L * 0.5), std('#c0392b', { roughness: 0.4 })); st.position.set(0, 1.2, -0.4); tilt.add(st);
  }
  // driver bust
  const driver = new THREE.Group();
  const gy = g1[1] - 0.6, gz = ((g1[0] + g2[0]) / 2 - 0.5) * L - 0.1;
  const tor = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.28, 4, 10), std('#556')); tor.scale.z = 0.6; tor.position.y = 0.25;
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.12, 14, 12), std('#c99a78', { roughness: 0.55 })); hd.scale.y = 1.12; hd.position.y = 0.65;
  driver.add(tor, hd); driver.position.set(0.45, gy, gz); tilt.add(driver);
  // driver-side door on a front hinge so it can swing open
  const door = new THREE.Group(), dlen = L * 0.3, dh1 = Math.max(0.35, g1[1] - floorY - 0.12), dx = W / 2 + 0.045;
  const dp = new THREE.Mesh(new THREE.BoxGeometry(0.05, dh1, dlen), bodyMat); dp.position.set(0, floorY - 0.02 + dh1 / 2, -dlen / 2); dp.castShadow = true;
  const dw = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.4, dlen * 0.88), gm); dw.position.set(0, floorY - 0.02 + dh1 + 0.2, -dlen / 2);
  const dhd = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.03, 0.16), trim); dhd.position.set(0.03, floorY - 0.02 + dh1 * 0.82, -dlen * 0.82);
  door.add(dp, dw, dhd); door.position.set(dx, 0, cabinMid + dlen * 0.5); tilt.add(door);
  root.userData = { door, tilt, wheels, fronts, wr, bodyMat, tailMat, headMat, driver, torso: tor, head: hd, ...extras, L, W };
  root.traverse((o) => { if (o.isMesh && o !== cs && !o.userData.noAO) o.castShadow = true; });
  return root;
}

/* ---------- Humans (merged, vertex-coloured, with fabric normal) ---------- */
const skins = ['#f1c9a5', '#e0b48c', '#c68b5e', '#9a6641', '#6b4430', '#4a2f21'];
export const randomSkin = () => pick(skins);
let humanMat = null;
function hMat() { if (!humanMat) humanMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.68, metalness: 0, normalMap: fabricNormal(), normalScale: new THREE.Vector2(0.6, 0.6), envMapIntensity: 0.6 }); return humanMat; }
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _s = new THREE.Vector3(), _p = new THREE.Vector3();
function part(geo, color, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0) {
  const g = geo.clone(); _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz)); g.applyMatrix4(_m);
  const c = new THREE.Color(color), n = g.attributes.position.count, arr = new Float32Array(n * 3); for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(arr, 3)); return g;
}
const mesh = (parts, cast = true) => { const m = new THREE.Mesh(mergeGeometries(parts.map((g) => { const n = g.index ? g.toNonIndexed() : g; return n; })), hMat()); m.castShadow = cast; m.receiveShadow = true; return m; };
const G_SPH = new THREE.SphereGeometry(1, 16, 12), G_CAP = (r, l) => new THREE.CapsuleGeometry(r, l, 4, 10), G_BOX = new THREE.BoxGeometry(1, 1, 1), G_CYL = new THREE.CylinderGeometry(1, 1, 1, 12);

export function buildHuman(o = {}) {
  const skin = o.skin || pick(skins), shirt = o.shirt || pick(['#b84040', '#3f6aa3', '#43895a', '#d8d8d4', '#2e2e33', '#d68aa8', '#d9a53a', '#5d6a8c', '#7d4a8a']);
  const pants = o.pants || pick(['#22262f', '#344258', '#51493d', '#1c1c1f', '#6a5d4a', '#3c4a5e']), shoes = o.shoes || pick(['#1a1a1a', '#e9e9e9', '#4a3322']);
  const sleeve = o.sleeve || shirt, hairC = o.hair || pick(['#17110a', '#3b2a1a', '#7a5a2a', '#222', '#b9b2a0', '#8c3a1a']);
  const short = o.shortSleeve ?? Math.random() < 0.4, female = o.female ?? false;
  const g = new THREE.Group();
  const mk = (x, y, ...parts) => { const p = new THREE.Group(); p.position.set(x, y, 0); const m = mesh(parts); p.add(m); return [p, m]; };
  // legs (pivot at hip y .92)
  const legParts = () => [part(G_CAP(0.085, 0.62), pants, 0, -0.46, 0, 1, 1, 1.05), part(G_CAP(0.07, 0.3), pants, 0, -0.74, 0.0), part(G_SPH, shoes, 0, -0.86, 0.05, 0.09, 0.07, 0.17)];
  const [legL] = mk(0.11, 0.92, ...legParts()), [legR] = mk(-0.11, 0.92, ...legParts());
  // torso
  const tp = [
    part(G_CAP(0.2, 0.36), shirt, 0, 1.28, 0, 1, 1, 0.62), part(G_SPH, shirt, 0.23, 1.5, 0, 0.1, 0.1, 0.1), part(G_SPH, shirt, -0.23, 1.5, 0, 0.1, 0.1, 0.1),
    part(G_CYL, pants, 0, 0.98, 0, 0.19, 0.16, 0.12), part(G_CYL, '#2a2420', 0, 1.06, 0, 0.205, 0.025, 0.13),
    part(G_CYL, skin, 0, 1.64, 0.0, 0.055, 0.1, 0.055),
  ];
  if (o.jacket || (!short && Math.random() < 0.3)) tp.push(part(G_BOX, shirt, 0, 1.12, 0.0, 0.47, 0.35, 0.28), part(G_BOX, '#111', 0, 1.46, 0.1, 0.12, 0.12, 0.02, 0.3));
  else tp.push(part(G_SPH, skin, 0, 1.62, 0.08, 0.075, 0.035, 0.03));
  if (female) tp.push(part(G_SPH, shirt, 0.09, 1.38, 0.1, 0.11, 0.09, 0.09), part(G_SPH, shirt, -0.09, 1.38, 0.1, 0.11, 0.09, 0.09));
  const torso = mesh(tp);
  // arms (pivot at shoulder y 1.52)
  const armParts = (s) => { const p = [part(G_CAP(0.055, 0.24), sleeve, 0, -0.17, 0), part(G_CAP(0.045, 0.22), short ? skin : sleeve, 0, -0.45, 0.03, 1, 1, 1, -0.18), part(G_SPH, skin, 0, -0.64, 0.07, 0.05, 0.065, 0.045)]; return p; };
  const [armL] = mk(0.285, 1.52, ...armParts(1)), [armR] = mk(-0.285, 1.52, ...armParts(-1));
  // head
  const hp = [
    part(G_SPH, skin, 0, 0, 0, 0.115, 0.135, 0.125), part(G_SPH, skin, 0, -0.07, 0.025, 0.095, 0.09, 0.095),
    part(G_SPH, skin, 0.115, -0.005, 0, 0.02, 0.04, 0.03), part(G_SPH, skin, -0.115, -0.005, 0, 0.02, 0.04, 0.03),
    part(G_SPH, skin, 0, -0.02, 0.125, 0.02, 0.035, 0.03),
    part(G_SPH, '#f4f4f0', 0.045, 0.02, 0.1, 0.02, 0.014, 0.01), part(G_SPH, '#f4f4f0', -0.045, 0.02, 0.1, 0.02, 0.014, 0.01),
    part(G_SPH, '#2a2018', 0.045, 0.02, 0.108, 0.011, 0.011, 0.006), part(G_SPH, '#2a2018', -0.045, 0.02, 0.108, 0.011, 0.011, 0.006),
    part(G_BOX, hairC, 0.045, 0.058, 0.105, 0.04, 0.008, 0.01), part(G_BOX, hairC, -0.045, 0.058, 0.105, 0.04, 0.008, 0.01),
    part(G_BOX, '#6a2f2f', 0, -0.065, 0.112, 0.036, 0.007, 0.01),
  ];
  if (o.hairStyle !== 'bald') {
    hp.push(part(G_SPH, hairC, 0, 0.03, -0.012, 0.125, 0.125, 0.135));
    if (female || o.hairStyle === 'long') hp.push(part(G_CAP(0.1, 0.22), hairC, 0, -0.12, -0.07, 1, 1, 0.8));
    else if (Math.random() < 0.4) hp.push(part(G_SPH, hairC, 0, 0.1, 0.06, 0.1, 0.05, 0.1));
  }
  if (o.beard) hp.push(part(G_SPH, hairC, 0, -0.085, 0.07, 0.09, 0.06, 0.06));
  if (o.cap) hp.push(part(G_SPH, o.cap, 0, 0.05, 0, 0.13, 0.1, 0.14), part(G_BOX, o.cap, 0, 0.06, 0.15, 0.2, 0.012, 0.12, 0.15));
  if (o.glasses || (o.glasses === undefined && Math.random() < 0.15)) hp.push(part(G_BOX, '#0a0a0a', 0, 0.02, 0.115, 0.16, 0.035, 0.012));
  const head = mesh(hp); head.position.y = 1.8;
  const weaponSlot = new THREE.Group(); weaponSlot.position.set(0, -0.62, 0.05); armR.add(weaponSlot);
  g.add(legL, legR, torso, armL, armR, head);
  g.userData = { legL, legR, armL, armR, torso, head, weaponSlot, phase: Math.random() * 6, armed: false };
  g.traverse((m) => { if (m.isMesh) m.userData.noAO = false; });
  return g;
}

export function animHuman(h, t, speed, armed, dead) {
  const u = h.userData;
  if (dead) return;
  const mv = Math.min(1, speed / 2.2), run = Math.min(1, Math.max(0, (speed - 3.2) / 3));
  const f = 5.2 + speed * 1.15, ph = t * f, s = Math.sin(ph), c = Math.cos(ph);
  const amp = (0.55 + run * 0.65) * mv, idle = 1 - mv, br = Math.sin(t * 1.9 + u.phase);
  // legs: stride with eased foot plant and lift
  u.legL.rotation.x = s * amp; u.legR.rotation.x = -s * amp;
  u.legL.rotation.z = 0.02 + idle * 0.02 * br; u.legR.rotation.z = -0.02 - idle * 0.02 * br;
  // arms counter-swing, tighter and bent-looking when running
  const aS = (0.5 + run * 0.7) * mv;
  u.armL.rotation.x = -s * aS + idle * 0.04 * br; u.armL.rotation.z = -0.06 - run * 0.1;
  u.armR.rotation.x = armed ? -1.45 + br * 0.015 : s * aS + idle * 0.04 * br; u.armR.rotation.z = 0.06 + (armed ? 0 : run * 0.1);
  // torso: lean into the run, counter-rotate against hips, bob twice per stride
  u.torso.position.y = -Math.abs(c) * 0.035 * mv * (1 + run) + br * 0.004 * idle;
  u.torso.rotation.x = 0.04 + run * 0.2 + mv * 0.03 + br * 0.004 * idle;
  u.torso.rotation.y = s * 0.16 * mv * (1 + run * 0.6);
  u.torso.rotation.z = c * 0.035 * mv;
  // head stays level, with idle look-around
  u.head.rotation.x = -u.torso.rotation.x * 0.7;
  u.head.rotation.y = -u.torso.rotation.y * 0.6 + Math.sin(t * 0.6 + u.phase) * 0.25 * idle;
  u.head.rotation.z = -u.torso.rotation.z;
  u.head.position.y = 1.8 + u.torso.position.y;
  // armed stance: square up to target, support hand on the weapon, recoil kick
  if (armed) {
    u.torso.rotation.y += 0.28; u.head.rotation.y -= 0.28;
    u.armL.rotation.x = -1.3 + Math.sin(t * 1.9) * 0.01; u.armL.rotation.z = 0.42;
    const r = u.recoil || 0; u.recoil = r > 0.01 ? r * 0.82 : 0;
    u.armR.rotation.x -= r * 0.28; u.armL.rotation.x -= r * 0.22; u.torso.rotation.x -= r * 0.07; u.head.rotation.x += r * 0.05;
  }
}

export function weaponModel(id) {
  const g = new THREE.Group(), m = new THREE.MeshStandardMaterial({ color: '#1b1c1f', metalness: 0.8, roughness: 0.32 }), steel = new THREE.MeshStandardMaterial({ color: '#8d9096', metalness: 1, roughness: 0.25 });
  const add = (w, h, d, z, y = 0, c = m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), c); b.position.set(0, y, z); b.castShadow = true; g.add(b); return b; };
  const barrel = (r, l, z, y = 0, c = steel) => { const b = new THREE.Mesh(new THREE.CylinderGeometry(r, r, l, 10).rotateX(Math.PI / 2), c); b.position.set(0, y, z); g.add(b); };
  const wood = new THREE.MeshStandardMaterial({ color: '#5a3a20', roughness: 0.55 }), poly = new THREE.MeshStandardMaterial({ color: '#2a2a28', roughness: 0.6 });
  if (id === 'pistol') { add(0.05, 0.09, 0.22, 0.1); add(0.045, 0.14, 0.07, 0.02, -0.08, poly); barrel(0.012, 0.05, 0.22, 0.02); add(0.052, 0.012, 0.2, 0.1, 0.05, steel); }
  else if (id === 'smg') { add(0.06, 0.1, 0.34, 0.14); add(0.04, 0.2, 0.06, 0.08, -0.14, poly); barrel(0.014, 0.12, 0.36, 0.01); add(0.05, 0.05, 0.14, -0.06, 0, poly); }
  else if (id === 'shotgun') { barrel(0.022, 0.8, 0.34, 0.02); barrel(0.03, 0.4, 0.2, -0.03, m); add(0.06, 0.09, 0.25, -0.02, 0, wood); add(0.075, 0.07, 0.2, 0.2, -0.04, wood); }
  else if (id === 'rifle') { add(0.06, 0.1, 0.5, 0.2); barrel(0.014, 0.35, 0.58, 0.02); add(0.04, 0.2, 0.07, 0.14, -0.14, poly); add(0.05, 0.12, 0.2, -0.1, -0.02, poly); add(0.03, 0.04, 0.2, 0.2, 0.08, steel); }
  else if (id === 'sniper') { add(0.055, 0.09, 0.8, 0.3); barrel(0.012, 0.4, 0.82, 0.02); add(0.06, 0.12, 0.28, -0.08, -0.02, wood); const sc = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.32, 12).rotateX(Math.PI / 2), m); sc.position.set(0, 0.11, 0.25); g.add(sc); }
  return g;
}
