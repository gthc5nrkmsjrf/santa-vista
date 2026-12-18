import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { pick, rand } from './util.js';

export let envTex = null;
export function initEnv(renderer) {
  const pm = new THREE.PMREMGenerator(renderer);
  envTex = pm.fromScene(new RoomEnvironment(), 0.04).texture;
}

const matCache = new Map();
export function std(color, o = {}) {
  const k = color + JSON.stringify(o);
  if (!matCache.has(k)) matCache.set(k, new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0, ...o }));
  return matCache.get(k);
}

/* ---------- Building textures ---------- */
export function makeBuildingMaterials() {
  const S = 512, cols = 8, rows = 4;
  const c = document.createElement('canvas'); c.width = c.height = S;
  const e = document.createElement('canvas'); e.width = e.height = S;
  const x = c.getContext('2d'), y = e.getContext('2d');
  x.fillStyle = '#fff'; x.fillRect(0, 0, S, S);
  y.fillStyle = '#000'; y.fillRect(0, 0, S, S);
  const cw = S / cols, rh = S / rows;
  for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
    const px = q * cw + cw * 0.2, py = r * rh + rh * 0.18, w = cw * 0.6, h = rh * 0.6;
    const g = x.createLinearGradient(0, py, 0, py + h);
    g.addColorStop(0, '#5b7391'); g.addColorStop(1, '#1f2a3a');
    x.fillStyle = g; x.fillRect(px, py, w, h);
    x.fillStyle = 'rgba(0,0,0,.25)'; x.fillRect(px, py + h, w, 3);
    if (Math.random() < 0.42) { y.fillStyle = pick(['#ffd98a', '#fff0c8', '#ffc870', '#bcd8ff']); y.fillRect(px, py, w, h); }
  }
  const map = new THREE.CanvasTexture(c), em = new THREE.CanvasTexture(e);
  for (const t of [map, em]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; }
  const tints = ['#d9d2c4', '#b8b4ac', '#a77b63', '#9cb3c9', '#e6e0d2', '#7f8794'];
  const mats = tints.map((t, i) => new THREE.MeshStandardMaterial({
    color: t, map, emissiveMap: em, emissive: new THREE.Color('#ffcf8a'), emissiveIntensity: 0,
    roughness: i === 3 ? 0.35 : 0.8, metalness: i === 3 ? 0.35 : 0.05, envMap: envTex, envMapIntensity: 0.35,
  }));
  return mats;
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

const glassMat = () => new THREE.MeshStandardMaterial({ color: '#10161d', roughness: 0.08, metalness: 0.9, envMap: envTex, envMapIntensity: 1, side: THREE.DoubleSide });
const tireMat = new THREE.MeshStandardMaterial({ color: '#111', roughness: 0.9 });
const rimMat = new THREE.MeshStandardMaterial({ color: '#b8bcc4', roughness: 0.3, metalness: 0.8 });
const wheelGeo = {};

export function buildCar(key, color) {
  const T = CAR_TYPES[key], bk = T.base || key, B = CAR_TYPES[bk];
  const geos = carGeos(key), { L, W } = B;
  const root = new THREE.Group(), tilt = new THREE.Group(); root.add(tilt);
  const bodyMat = new THREE.MeshStandardMaterial({ color, metalness: 0.55, roughness: 0.32, envMap: envTex, envMapIntensity: 0.9 });
  const body = new THREE.Mesh(geos.body, bodyMat); body.castShadow = true; tilt.add(body);
  const gm = glassMat();
  tilt.add(new THREE.Mesh(geos.gl, gm));
  if (geos.ws) tilt.add(new THREE.Mesh(geos.ws, gm));
  if (geos.rw) tilt.add(new THREE.Mesh(geos.rw, gm));
  const dark = std('#0c0c0e');
  for (const s of [1, -1]) {
    const bump = new THREE.Mesh(new THREE.BoxGeometry(W * 0.86, 0.2, 0.12), dark); bump.position.set(0, 0.42, s * L / 2); tilt.add(bump);
  }
  const headMat = new THREE.MeshStandardMaterial({ color: '#fff7dc', emissive: '#fff2c0', emissiveIntensity: 0.6 });
  const tailMat = new THREE.MeshStandardMaterial({ color: '#7a0000', emissive: '#ff1a1a', emissiveIntensity: 0.35 });
  const fz = L / 2, ph = B.pts[B.pts.length - 2][1];
  for (const s of [-1, 1]) {
    const hl = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.13, 0.08), headMat); hl.position.set(s * W * 0.33, Math.min(ph - 0.05, 0.75), fz); tilt.add(hl);
    const tl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.12, 0.08), tailMat); tl.position.set(s * W * 0.34, B.pts[1][1] - 0.1, -fz); tilt.add(tl);
  }
  const wheels = [], fronts = [];
  const wr = B.wr, key2 = wr.toFixed(2);
  if (!wheelGeo[key2]) {
    wheelGeo[key2] = [new THREE.CylinderGeometry(wr, wr, 0.26, 18).rotateZ(Math.PI / 2), new THREE.CylinderGeometry(wr * 0.62, wr * 0.62, 0.28, 10).rotateZ(Math.PI / 2)];
  }
  for (const [t, front] of [[0.8, true], [0.2, false]]) for (const s of [-1, 1]) {
    const pivot = new THREE.Group(); pivot.position.set(s * (W / 2 - 0.1), wr, (t - 0.5) * L);
    const spin = new THREE.Group();
    const tire = new THREE.Mesh(wheelGeo[key2][0], tireMat); tire.castShadow = true;
    const rim = new THREE.Mesh(wheelGeo[key2][1], rimMat);
    spin.add(tire, rim); pivot.add(spin); root.add(pivot);
    wheels.push(spin); if (front) fronts.push(pivot);
  }
  const extras = {};
  if (key === 'police') {
    for (const s of [-1, 1]) {
      const d = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, L * 0.28), std('#f4f4f4')); d.position.set(s * (W / 2 + 0.01), 0.7, -0.1); tilt.add(d);
    }
    const bar = new THREE.Group(); bar.position.set(0, 1.5, 0.1);
    extras.red = new THREE.MeshStandardMaterial({ color: '#400', emissive: '#f00', emissiveIntensity: 0 });
    extras.blue = new THREE.MeshStandardMaterial({ color: '#004', emissive: '#14f', emissiveIntensity: 0 });
    const a = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.3), extras.red); a.position.x = 0.3;
    const b = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.14, 0.3), extras.blue); b.position.x = -0.3;
    bar.add(a, b); tilt.add(bar);
    extras.lightRed = new THREE.PointLight('#f22', 0, 18); extras.lightRed.position.set(0.5, 1.8, 0); extras.lightBlue = new THREE.PointLight('#28f', 0, 18); extras.lightBlue.position.set(-0.5, 1.8, 0);
    tilt.add(extras.lightRed, extras.lightBlue);
  }
  if (key === 'taxi') {
    const s = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.18, 0.28), new THREE.MeshStandardMaterial({ color: '#fff', emissive: '#ffe9a0', emissiveIntensity: 0.6 })); s.position.set(0, 1.53, 0.1); tilt.add(s);
  }
  if (key === 'van') {
    const st = new THREE.Mesh(new THREE.BoxGeometry(W + 0.02, 0.35, L * 0.5), std('#c0392b')); st.position.set(0, 1.2, -0.4); tilt.add(st);
  }
  // driver bust
  const driver = new THREE.Group();
  const gy = B.glass[1][1] - 0.55, gz = ((B.glass[1][0] + B.glass[2][0]) / 2 - 0.5) * L - 0.1;
  const tor = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.45, 0.26), std('#556')); tor.position.y = 0.2;
  const hd = new THREE.Mesh(new THREE.SphereGeometry(0.13, 10, 8), std('#c99a78')); hd.position.y = 0.55;
  driver.add(tor, hd); driver.position.set(0.45, gy, gz); tilt.add(driver);
  root.userData = { tilt, wheels, fronts, wr, bodyMat, tailMat, headMat, driver, torso: tor, head: hd, ...extras, L, W };
  return root;
}

/* ---------- Humans ---------- */
const skins = ['#f1c9a5', '#d9a577', '#b27a53', '#8a5a3b', '#5c3b27'];
export const randomSkin = () => pick(skins);
export function buildHuman(o = {}) {
  const skin = o.skin || pick(skins), shirt = o.shirt || pick(['#c44', '#47a', '#4a6', '#ddd', '#333', '#e9b', '#da4', '#668']);
  const pants = o.pants || pick(['#223', '#345', '#554', '#222', '#6a5d4a']), shoes = o.shoes || '#1a1a1a';
  const g = new THREE.Group(), box = (w, h, d, c) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), std(c)); m.castShadow = true; return m; };
  const mk = (x, y, w, h, d, c, c2) => {
    const p = new THREE.Group(); p.position.set(x, y, 0);
    const m = box(w, h, d, c); m.position.y = -h / 2; p.add(m); return p;
  };
  const legL = mk(0.12, 0.92, 0.18, 0.88, 0.2, pants), legR = mk(-0.12, 0.92, 0.18, 0.88, 0.2, pants);
  for (const l of [legL, legR]) { const s = box(0.2, 0.1, 0.3, shoes); s.position.set(0, -0.86, 0.04); l.add(s); }
  const torso = box(0.52, 0.62, 0.3, shirt); torso.position.y = 1.25;
  const armL = mk(0.34, 1.52, 0.13, 0.62, 0.15, o.sleeve || shirt), armR = mk(-0.34, 1.52, 0.13, 0.62, 0.15, o.sleeve || shirt);
  for (const a of [armL, armR]) { const h = box(0.11, 0.12, 0.13, skin); h.position.y = -0.66; a.add(h); }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.16, 14, 12), std(skin)); head.scale.set(1, 1.12, 1); head.position.y = 1.8; head.castShadow = true;
  const hairC = o.hair || pick(['#1a1209', '#3b2a1a', '#7a5a2a', '#222', '#b9b2a0']);
  if (o.hairStyle !== 'bald') {
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.17, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.55), std(hairC)); hair.position.y = 1.82; hair.rotation.x = -0.15; g.add(hair);
  }
  if (o.beard) { const b = box(0.24, 0.1, 0.1, hairC); b.position.set(0, 1.72, 0.1); g.add(b); }
  if (o.cap) { const c = new THREE.Mesh(new THREE.SphereGeometry(0.175, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5), std(o.cap)); c.position.y = 1.84; g.add(c); const br = box(0.22, 0.02, 0.14, o.cap); br.position.set(0, 1.85, 0.2); g.add(br); }
  const neck = box(0.1, 0.1, 0.1, skin); neck.position.y = 1.62;
  const weaponSlot = new THREE.Group(); weaponSlot.position.set(0, -0.62, 0.05); armR.add(weaponSlot);
  g.add(legL, legR, torso, armL, armR, head, neck);
  g.userData = { legL, legR, armL, armR, torso, head, weaponSlot, phase: Math.random() * 6, armed: false };
  return g;
}

export function animHuman(h, t, speed, armed, dead) {
  const u = h.userData;
  if (dead) return;
  const sw = Math.sin(t * (4 + speed * 1.2)) * Math.min(1, speed / 3) * 0.9;
  u.legL.rotation.x = sw; u.legR.rotation.x = -sw;
  u.armL.rotation.x = -sw * 0.8;
  u.armR.rotation.x = armed ? -1.45 : sw * 0.8;
  u.torso.position.y = 1.25 + Math.abs(Math.sin(t * (4 + speed * 1.2))) * 0.02 * speed;
}

const WEAPON_MODELS = {};
export function weaponModel(id) {
  const g = new THREE.Group(), m = std('#222', { metalness: 0.6, roughness: 0.4 });
  const add = (w, h, d, z, y = 0, c = m) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), c); b.position.set(0, y, z); g.add(b); };
  if (id === 'pistol') { add(0.05, 0.1, 0.22, 0.1); add(0.05, 0.14, 0.07, 0.02, -0.08); }
  else if (id === 'smg') { add(0.06, 0.12, 0.36, 0.14); add(0.04, 0.2, 0.06, 0.08, -0.14); }
  else if (id === 'shotgun') { add(0.06, 0.09, 0.8, 0.28); add(0.07, 0.1, 0.25, -0.02, 0, std('#6b4a2a')); }
  else if (id === 'rifle') { add(0.06, 0.11, 0.9, 0.3); add(0.04, 0.18, 0.06, 0.12, -0.12); add(0.07, 0.1, 0.25, -0.05, 0, std('#3a3a2a')); }
  else if (id === 'sniper') { add(0.06, 0.1, 1.1, 0.4); add(0.05, 0.07, 0.3, 0.3, 0.1); add(0.07, 0.1, 0.28, -0.05, 0, std('#2a2a2a')); }
  g.rotation.x = Math.PI / 2 * 0; return g;
}
