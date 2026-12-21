import * as THREE from 'three';
import { TAU, clamp, lerp, rand, pick, angDiff, ease, CELL, NB, HALF, LANE, BOUND, nodePos, blockC, DIRS, ROAD_NAMES_X, ROAD_NAMES_Z, districtAt } from './util.js';
import { updateEnv, fx, buildCar, buildHuman, animHuman, weaponModel, CAR_TYPES, std } from './models.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { createWorld } from './world.js';
import { Sound } from './audio.js';

const $ = (s) => document.querySelector(s);
const V3 = THREE.Vector3;
const sound = new Sound();
const G = { state: 'menu', time: 0, hour: 17.3, ts: 1, tsTarget: 1, paused: false, money: 2500, cur: 0, heat: 0, lastSeen: -99, vehicles: [], peds: [], pickups: [], cops: 0, shake: 0, wheel: null, switching: null, waypoint: null, stats: { kills: 0, distance: 0, cars: 0, cash: 0, wanted: 0 }, set: { fov: 68, zoom: 150, shadow: true, day: 45, fx: true, ao: false }, camYaw: 0.4, camPitch: 0.36, camDist: 6.5, lastMouse: -9, radio: 0, area: '' };
window.__G = G;

/* ---------------- renderer / scene ---------------- */
const renderer = new THREE.WebGLRenderer({ canvas: $('#gl'), antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.25));
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(68, 1, 0.5, 1200);
scene.fog = new THREE.FogExp2('#9bb8d0', 0.0014);
let composer = null;
function resize() { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); if (composer) composer.setSize(innerWidth, innerHeight); }
addEventListener('resize', resize); resize();

const hemi = new THREE.HemisphereLight('#bcd4ff', '#6b5a48', 0.9); scene.add(hemi);
const sun = new THREE.DirectionalLight('#fff', 2.5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.radius = 3;
Object.assign(sun.shadow.camera, { left: -70, right: 70, top: 70, bottom: -70, near: 1, far: 520 }); sun.shadow.bias = -0.00025; sun.shadow.normalBias = 0.04;
scene.add(sun, sun.target);
const flash = new THREE.PointLight('#ffb060', 0, 40); scene.add(flash);

const skyMat = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false,
  uniforms: { top: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sunDir: { value: new V3(0, 1, 0) }, sunCol: { value: new THREE.Color() }, night: { value: 0 }, time: { value: 0 } },
  vertexShader: 'varying vec3 vP; void main(){ vP=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec3 vP; uniform vec3 top,hor,sunDir,sunCol; uniform float night,time;
  float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
  void main(){ vec3 d=normalize(vP); float y=max(d.y,0.); vec3 c=mix(hor,top,pow(y,.55));
   float s=max(dot(d,sunDir),0.); c=mix(c,hor*1.05,pow(1.-y,6.)*.55); c+=sunCol*(pow(s,900.)*14.+pow(s,200.)*.8+pow(s,14.)*.32+pow(s,3.)*.10*(1.-night));
   if(d.y>0.02){ vec2 uv=d.xz/(d.y+.25)*1.6+time*.01; float cl=smoothstep(.5,.8,n(uv*2.)*.6+n(uv*5.)*.3+n(uv*11.)*.1); vec3 cc=mix(vec3(1.),hor*1.1,.35)*(1.-night*.8); cc+=sunCol*pow(s,5.)*.7*(1.-night); cc*=mix(.78,1.,smoothstep(.5,.8,n(uv*2.+3.)+.1)); c=mix(c,cc,cl*.7*smoothstep(.02,.25,d.y)); }
   if(night>0.3&&d.y>0.){ vec2 q=floor(d.xz/(d.y+.1)*140.); float st=step(.9965,h(q)); c+=st*night*vec3(1.); }
   if(d.y<0.) c=mix(hor,hor*.6,clamp(-d.y*4.,0.,1.));
   gl_FragColor=vec4(c,1.); }`,
});
const sky = new THREE.Mesh(new THREE.SphereGeometry(1500, 32, 20), skyMat); sky.renderOrder = -1; sky.userData.noAO = true; scene.add(sky);
const skyScene = new THREE.Scene(); skyScene.add(new THREE.Mesh(sky.geometry, skyMat));
let envHour = -99;

const KEYS = [
  [0, '#04060d', '#0b1226', '#7a8cff', 0.35, 0.35, 1], [5, '#0f1a38', '#3a3558', '#ff9a6a', 0.3, 0.4, 0.9], [6.6, '#4a6fa5', '#ffb27a', '#ffb070', 1.4, 0.7, 0.35],
  [9, '#3b82d6', '#bcd8f0', '#fff3e0', 2.8, 1.0, 0], [13, '#2f78d4', '#b5d6f2', '#ffffff', 3.2, 1.05, 0], [17, '#3f78c0', '#f0c490', '#ffc58a', 2.6, 0.95, 0.05],
  [19, '#2b3f7a', '#ff7a50', '#ff7040', 1.1, 0.6, 0.5], [20.6, '#0e1630', '#3a2a4a', '#6a7cff', 0.35, 0.4, 0.9], [24, '#04060d', '#0b1226', '#7a8cff', 0.35, 0.35, 1],
];
const cA = new THREE.Color(), cB = new THREE.Color(), tmpC = new THREE.Color();
let night = 0, world;
function applyTime() {
  const h = G.hour; let i = 0; while (i < KEYS.length - 2 && h >= KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = clamp((h - a[0]) / (b[0] - a[0]), 0, 1);
  const mixc = (ia) => { cA.set(a[ia]); cB.set(b[ia]); return tmpC.copy(cA).lerp(cB, t); };
  skyMat.uniforms.top.value.copy(mixc(1)); skyMat.uniforms.hor.value.copy(mixc(2)); scene.fog.color.copy(skyMat.uniforms.hor.value);
  skyMat.uniforms.sunCol.value.copy(mixc(3)); sun.color.copy(skyMat.uniforms.sunCol.value);
  const si = lerp(a[4], b[4], t); hemi.intensity = lerp(a[5], b[5], t) * 0.8; night = lerp(a[6], b[6], t);
  hemi.color.copy(skyMat.uniforms.top.value).lerp(new THREE.Color('#fff'), 0.5);
  const ang = (h - 6) / 12 * Math.PI, el = Math.sin(ang), dir = new V3(Math.cos(ang) * 0.8, el, 0.45).normalize();
  const day = el > 0.02; const L = day ? dir : new V3(-dir.x, Math.abs(dir.y) + 0.35, -dir.z).normalize();
  skyMat.uniforms.sunDir.value.copy(day ? dir : new V3(0, -1, 0)); skyMat.uniforms.night.value = night; sun.intensity = day ? si : 0.35;
  sun.position.copy(focus).addScaledVector(L, 220); sun.target.position.copy(focus);
  const e = clamp(night * 1.2, 0, 1);
  if (world) { for (const m of world.mats) m.emissiveIntensity = e * 0.8; world.lampMat.emissiveIntensity = e * 4; world.houseGlass.emissiveIntensity = e * 1.6; world.shopGlass.emissiveIntensity = e * 1.2; world.poolMat.opacity = e * 0.85; world.signMat.color.setScalar(0.3 + 0.9 * e); }
  if (fx.beamMat) fx.beamMat.opacity = e * 0.5;
  if (Math.abs(h - envHour) > 0.2 && !(G.state === 'menu')) { envHour = h; updateEnv(renderer, scene, skyScene); }
  renderer.toneMappingExposure = lerp(0.95, 1.3, night);
}
const focus = new V3();

/* ---------------- input ---------------- */
const keys = new Set(), mouse = { x: innerWidth / 2, y: innerHeight / 2, down: false, drag: false };
const raycaster = new THREE.Raycaster(), plane = new THREE.Plane(new V3(0, 1, 0), -1.1), aimPoint = new V3();
addEventListener('keydown', (e) => {
  if (G.state !== 'play') { if (e.code === 'Enter' && G.state === 'loading' && G.ready) finishLoading(); return; }
  if (e.target.tagName === 'INPUT') return;
  keys.add(e.code); if (['Space', 'Tab', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  if (e.code === 'Escape' || e.code === 'KeyP') return togglePause();
  if (G.paused || G.switching || G.dead) return;
  if (e.code === 'KeyF') toggleVehicle();
  if (e.code === 'KeyH') sound.horn();
  if (e.code === 'KeyR') cycleRadio();
  if (e.code === 'KeyZ') toggleSpecial();
  if (e.code === 'KeyQ') openWheel('char');
  if (e.code === 'Tab') openWheel('weapon');
  if (e.code.startsWith('Digit')) { const n = +e.code.slice(5) - 1; if (G.wheel) { wheelPick(n); } else if (n >= 0 && n < WEAPONS.length && !G.player.car) setWeapon(n); }
});
addEventListener('keyup', (e) => { keys.delete(e.code); if (G.state !== 'play') return; if ((e.code === 'KeyQ' && G.wheel === 'char') || (e.code === 'Tab' && G.wheel === 'weapon')) closeWheel(true); });
addEventListener('blur', () => keys.clear());
const cv = $('#gl');
addEventListener('mousemove', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (mouse.drag) { G.camYaw -= e.movementX * 0.005; G.camPitch = clamp(G.camPitch + e.movementY * 0.004, -0.1, 1.2); G.lastMouse = G.time; }
});
cv.addEventListener('mousedown', (e) => { if (e.button === 0) mouse.down = true; if (e.button === 2) mouse.drag = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; if (e.button === 2) mouse.drag = false; });
cv.addEventListener('contextmenu', (e) => e.preventDefault());
cv.addEventListener('wheel', (e) => { G.camDist = clamp(G.camDist + e.deltaY * 0.005, 3, 16); }, { passive: true });

/* ---------------- data ---------------- */
const WEAPONS = [
  { id: 'fists', name: 'Fists', dmg: 16, rate: 0.42, range: 2.2 },
  { id: 'pistol', name: 'Pistol', dmg: 26, rate: 0.3, range: 80, spread: 0.008, pellets: 1, ammo: 120, max: 250 },
  { id: 'smg', name: 'Micro SMG', dmg: 15, rate: 0.075, range: 60, spread: 0.035, pellets: 1, auto: true, ammo: 200, max: 500 },
  { id: 'shotgun', name: 'Pump Shotgun', dmg: 11, rate: 0.85, range: 32, spread: 0.075, pellets: 8, ammo: 30, max: 80 },
  { id: 'rifle', name: 'Assault Rifle', dmg: 23, rate: 0.1, range: 100, spread: 0.02, pellets: 1, auto: true, ammo: 180, max: 500 },
  { id: 'sniper', name: 'Sniper Rifle', dmg: 130, rate: 1.1, range: 260, spread: 0.002, pellets: 1, ammo: 20, max: 50 },
];
const CHARS = [
  { name: 'Marcus Hale', role: 'The Wheelman', shirt: '#3a5a8a', pants: '#3a3d4a', hair: '#1a1209', ability: 'Focus', desc: 'Slows time on foot', color: '#4aa3ff', home: [4, 3, 'e', 'sedan', '#1e3d6b'] },
  { name: 'Dante Cruz', role: 'The Hustler', shirt: '#d9731a', pants: '#33303a', hair: '#2a1a10', cap: '#1b1b1b', ability: 'Drive', desc: 'Faster, grippier cars', color: '#f2b705', home: [1, 5, 'n', 'sports', '#e0a100'] },
  { name: 'Rex Kowalski', role: 'The Brawler', shirt: '#3f6b3a', pants: '#4a4636', hairStyle: 'bald', beard: true, hair: '#444', ability: 'Rage', desc: 'Take less, hit harder', color: '#e5484d', home: [6, 1, 's', 'pickup', '#6b4f2a'] },
];

/* ---------------- particles ---------------- */
const PMAX = 700, pl = { n: PMAX, pos: new Float32Array(PMAX * 3), vel: new Float32Array(PMAX * 3), life: new Float32Array(PMAX), max: new Float32Array(PMAX), size: new Float32Array(PMAX), grow: new Float32Array(PMAX), grav: new Float32Array(PMAX), drag: new Float32Array(PMAX), next: 0 };
const pInst = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.5, 0), new THREE.MeshBasicMaterial({ fog: true }), PMAX);
pInst.frustumCulled = false; pInst.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(pInst);
const zeroM = new THREE.Matrix4().makeScale(0, 0, 0); const col0 = new THREE.Color();
for (let i = 0; i < PMAX; i++) { pInst.setMatrixAt(i, zeroM); pInst.setColorAt(i, col0.set('#fff')); }
function emit(x, y, z, vx, vy, vz, life, size, color, grav = 0, grow = 0, drag = 0) {
  const i = pl.next; pl.next = (pl.next + 1) % PMAX;
  pl.pos.set([x, y, z], i * 3); pl.vel.set([vx, vy, vz], i * 3); pl.life[i] = pl.max[i] = life; pl.size[i] = size; pl.grow[i] = grow; pl.grav[i] = grav; pl.drag[i] = drag;
  pInst.setColorAt(i, col0.set(color));
}
const dm = new THREE.Matrix4(), dq = new THREE.Quaternion(), ds = new V3(), dp = new V3();
function updateParticles(dt) {
  for (let i = 0; i < PMAX; i++) {
    if (pl.life[i] <= 0) continue;
    pl.life[i] -= dt;
    if (pl.life[i] <= 0) { pInst.setMatrixAt(i, zeroM); continue; }
    const k = i * 3, d = Math.max(0, 1 - pl.drag[i] * dt);
    pl.vel[k] *= d; pl.vel[k + 1] = pl.vel[k + 1] * d - pl.grav[i] * dt; pl.vel[k + 2] *= d;
    pl.pos[k] += pl.vel[k] * dt; pl.pos[k + 1] = Math.max(0.05, pl.pos[k + 1] + pl.vel[k + 1] * dt); pl.pos[k + 2] += pl.vel[k + 2] * dt;
    const t = 1 - pl.life[i] / pl.max[i], s = pl.size[i] * (1 + pl.grow[i] * t) * Math.min(1, pl.life[i] / pl.max[i] * 3);
    dp.set(pl.pos[k], pl.pos[k + 1], pl.pos[k + 2]); ds.set(s, s, s); dm.compose(dp, dq, ds); pInst.setMatrixAt(i, dm);
  }
  pInst.instanceMatrix.needsUpdate = true; if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
}
const burst = (p, n, color, spd, life, size, grav = 9) => { for (let i = 0; i < n; i++) emit(p.x, p.y, p.z, rand(-spd, spd), rand(0, spd), rand(-spd, spd), rand(life * 0.5, life), size, color, grav); };

/* tracers */
const tracers = []; for (let i = 0; i < 10; i++) { const l = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new V3(), new V3()]), new THREE.LineBasicMaterial({ color: '#ffe9a0', transparent: true })); l.visible = false; l.frustumCulled = false; scene.add(l); tracers.push({ l, life: 0 }); }
let tIdx = 0;
function tracer(a, b, color = '#ffe9a0') { const t = tracers[tIdx++ % tracers.length]; const p = t.l.geometry.attributes.position; p.setXYZ(0, a.x, a.y, a.z); p.setXYZ(1, b.x, b.y, b.z); p.needsUpdate = true; t.l.material.color.set(color); t.l.visible = true; t.life = 0.07; }

/* ---------------- collision helpers ---------------- */
const tp = { x: 0, z: 0 };
function pushCircleVsVehicles(p, r, self) {
  for (const v of G.vehicles) {
    if (v === self || v.removed) continue;
    const dx = p.x - v.pos.x, dz = p.z - v.pos.z; if (dx * dx + dz * dz > 30) continue;
    const f0 = Math.sin(v.heading), f1 = Math.cos(v.heading);
    for (const o of [-v.T.L * 0.28, 0, v.T.L * 0.28]) {
      const cx = v.pos.x + f0 * o, cz = v.pos.z + f1 * o, rr = r + v.T.W * 0.5, ex = p.x - cx, ez = p.z - cz, d2 = ex * ex + ez * ez;
      if (d2 < rr * rr && d2 > 1e-6) { const d = Math.sqrt(d2); p.x = cx + ex / d * rr; p.z = cz + ez / d * rr; }
    }
  }
}

/* ---------------- humans & weapons on characters ---------------- */
function makeChar(def, i) {
  const human = buildHuman(def); scene.add(human);
  const ammo = {}; for (const w of WEAPONS) if (w.ammo) ammo[w.id] = w.ammo;
  return { def, i, human, pos: new V3(), heading: 0, health: 200, armor: 0, ammo, wsel: 1, vy: 0, car: null, nextFire: 0, special: 1, specialOn: false, speed: 0, wmodel: null, dead: false, grounded: true };
}
function setWeapon(n) {
  const p = G.player; p.wsel = n; const w = WEAPONS[n];
  const slot = p.human.userData.weaponSlot; if (p.wmodel) slot.remove(p.wmodel);
  p.wmodel = w.id === 'fists' ? null : weaponModel(w.id); if (p.wmodel) slot.add(p.wmodel);
  p.human.userData.armed = w.id !== 'fists'; updateWeaponHUD(); sound.blip(600, 700);
}
function updateWeaponHUD() {
  const p = G.player, w = WEAPONS[p.wsel]; $('#wname').textContent = w.name; $('#ammo').textContent = w.ammo ? p.ammo[w.id] : '∞';
  drawWeaponIcon($('#wicon'), w.id, '#fff');
}
function drawWeaponIcon(c, id, color) {
  const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); x.fillStyle = color; x.strokeStyle = color; x.lineWidth = 3;
  const W = c.width, H = c.height, cx = W / 2, cy = H / 2, r = (a, b, w, h) => x.fillRect(cx + a * W / 120, cy + b * H / 56, w * W / 120, h * H / 56);
  if (id === 'fists') { x.beginPath(); x.roundRect(cx - 18 * W / 120, cy - 12 * H / 56, 36 * W / 120, 24 * H / 56, 8); x.fill(); x.clearRect(cx - 4, cy - 12, 2, 18); x.clearRect(cx + 6, cy - 12, 2, 18); }
  else if (id === 'pistol') { r(-22, -10, 44, 12); r(-18, 0, 14, 22); r(14, -6, 10, 4); }
  else if (id === 'smg') { r(-30, -8, 56, 12); r(-12, 4, 10, 24); r(-30, -2, 10, 8); r(22, -5, 14, 4); }
  else if (id === 'shotgun') { r(-52, -4, 100, 6); r(-52, -2, 30, 12); r(-10, 2, 40, 5); }
  else if (id === 'rifle') { r(-50, -6, 100, 8); r(-14, 2, 8, 20); r(-50, -4, 22, 14); r(0, -12, 26, 5); }
  else if (id === 'sniper') { r(-54, -3, 108, 6); r(-54, -2, 26, 14); r(-14, -14, 30, 6); r(-8, 3, 8, 14); }
}

/* ---------------- vehicles ---------------- */
class Vehicle {
  constructor(key, color, x, z, h) {
    this.T = CAR_TYPES[key]; this.key = key; this.model = buildCar(key, color); scene.add(this.model);
    this.pos = new V3(x, 0, z); this.vx = 0; this.vz = 0; this.heading = h; this.steerA = 0; this.hp = this.T.hp; this.dead = false; this.burn = 0;
    this.driver = null; this.mode = 'parked'; this.input = { t: 0, s: 0, hb: false }; this.ai = null; this.isCop = key === 'police';
    this.stuck = 0; this.blocked = 0; this.rev = 0; this.roll = 0; this.pitch = 0; this.lastVf = 0; this.boost = 1; this.removed = false; this.shootT = rand(0, 1); this.bump = 0; this.smokeT = 0; this.life = 0;
  }
  get speed() { return this.vx * Math.sin(this.heading) + this.vz * Math.cos(this.heading); }
  setDriverVisible(v, shirt) { const d = this.model.userData; d.driver.visible = v; if (v && shirt) d.torso.material = std(shirt); }
  update(dt) {
    const T = this.T, h = this.heading, f0 = Math.sin(h), f1 = Math.cos(h), r0 = -f1, r1 = f0;
    let vf = this.vx * f0 + this.vz * f1, vl = this.vx * r0 + this.vz * r1; const inp = this.input; this.life += dt;
    if (this.dead) { vf *= Math.exp(-1.2 * dt); vl *= Math.exp(-2 * dt); }
    else {
      const mx = T.max * this.boost, ac = T.accel * (this.boost > 1 ? 1.3 : 1), lat = Math.abs(vl), asp = Math.abs(vf);
      // traction: slipping rear tyres lose drive force
      const trac = clamp(1.15 - lat * 0.06, 0.45, 1);
      // gearbox-like power band: strong launch, falling pull toward top speed
      const ratio = clamp(vf / mx, 0, 1), gearPos = (ratio * 5) % 1, pull = (1 - Math.pow(ratio, 2.2)) * (0.82 + 0.18 * Math.sin(gearPos * Math.PI));
      if (inp.t > 0) vf += ac * inp.t * pull * trac * dt;
      else if (inp.t < 0) { if (vf > 0.6) vf -= ac * 1.6 * -inp.t * dt * (this.abs = clamp(1 - lat * 0.05, 0.5, 1)); else vf += ac * 0.6 * inp.t * dt * (1 - Math.pow(clamp(-vf / (mx * 0.3), 0, 1), 2)); }
      else vf -= Math.sign(vf) * Math.min(asp, 1.2 * dt + asp * 0.12 * dt);
      // aero drag and rolling resistance
      vf -= Math.sign(vf) * (0.0009 * vf * vf + 0.12) * dt * (asp > 0.05 ? 1 : 0);
      if (inp.hb) vf *= Math.exp(-0.9 * dt);
      // tyre grip: saturates, then slides (lower grip when sliding); handbrake unloads the rear
      const baseGrip = T.grip * (this.boost > 1 ? 1.25 : 1) * (1 + asp * 0.004);
      const slide = lat > 3.2 ? clamp(1 - (lat - 3.2) * 0.07, 0.3, 1) : 1;
      const gripNow = inp.hb ? 0.55 : baseGrip * slide;
      vl *= Math.exp(-gripNow * dt);
      // steering: speed sensitive, self-centering, counter-steer assist while sliding
      const maxS = T.steer / (1 + asp * 0.055);
      let sIn = inp.s; if (lat > 2.5 && asp > 5) sIn += clamp(-vl * Math.sign(vf) * 0.03, -0.35, 0.35);
      this.steerA = lerp(this.steerA, clamp(sIn, -1, 1) * maxS, 1 - Math.exp(-(inp.s === 0 ? 11 : 7) * dt));
      let yawT = asp > 0.3 ? vf / 2.8 * Math.tan(this.steerA) : 0;
      // lateral acceleration limit -> understeer; handbrake kicks the tail out
      const yMax = (7 + baseGrip * 2.4) / Math.max(asp, 3); const over = Math.abs(yawT) > yMax; if (over) yawT = Math.sign(yawT) * yMax;
      if (inp.hb && asp > 6) yawT *= 1.6;
      this.yaw = lerp(this.yaw || 0, yawT, 1 - Math.exp(-(over ? 5 : 12) * dt));
      this.heading -= this.yaw * dt;
      // oversteer: when yawing faster than velocity direction follows, rear steps out
      if (asp > 6) vl += -this.yaw * vf * 0.012 * (inp.hb ? 2.2 : 0.6) * dt * 60 * 0.05;
    }
    const nh = this.heading, g0 = Math.sin(nh), g1 = Math.cos(nh);
    this.vx = g0 * vf - g1 * vl; this.vz = g1 * vf + g0 * vl;
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    // buildings
    const rr = this.T.W * 0.48;
    for (const o of [-this.T.L * 0.3, 0, this.T.L * 0.3]) {
      tp.x = this.pos.x + g0 * o; tp.z = this.pos.z + g1 * o; const ox = tp.x, oz = tp.z;
      const hit = world.push(tp, rr);
      if (hit) {
        this.pos.x += tp.x - ox; this.pos.z += tp.z - oz;
        const vn = this.vx * hit.nx + this.vz * hit.nz;
        if (vn < 0) { this.yaw = (this.yaw || 0) + clamp((hit.nx * f1 - hit.nz * f0) * vn * 0.06, -1.2, 1.2); this.vx -= 1.3 * vn * hit.nx; this.vz -= 1.3 * vn * hit.nz; if (-vn > 4) this.damage(-vn * -vn * 3.2, true); if (-vn > 7) { sound.crash(-vn); if (this === G.player.car) G.shake = Math.min(1, G.shake + -vn * 0.05); } }
      }
    }
    for (const ax of ['x', 'z']) { if (Math.abs(this.pos[ax]) > BOUND) { this.pos[ax] = Math.sign(this.pos[ax]) * BOUND; this[ax === 'x' ? 'vx' : 'vz'] *= -0.3; } }
    // visuals
    if (this.doorHold > 0) { this.doorHold -= dt; if (this.doorHold <= 0) this.doorTarget = 0; }
    { const du = this.model.userData; if (du.door) { du.doorA = lerp(du.doorA || 0, this.doorTarget || 0, 1 - Math.exp(-8 * dt)); du.door.rotation.y = -du.doorA * 1.15; } }
    const m = this.model, u = m.userData, acc = (vf - this.lastVf) / Math.max(dt, 1e-3); this.lastVf = vf;
    this.pitch = lerp(this.pitch, clamp(-acc * 0.0025, -0.05, 0.05), 1 - Math.exp(-6 * dt));
    this.roll = lerp(this.roll, clamp(-this.steerA * vf * 0.012 + vl * -0.004, -0.09, 0.09), 1 - Math.exp(-6 * dt));
    m.position.set(this.pos.x, 0.04, this.pos.z); m.rotation.y = this.heading; u.tilt.rotation.set(this.pitch, 0, this.roll);
    for (const w of u.wheels) w.rotation.x += vf * dt / u.wr; for (const f of u.fronts) f.rotation.y = -this.steerA;
    u.tailMat.emissiveIntensity = (inp.t < 0 || inp.hb) && !this.dead ? 2.5 : 0.35;
    if (this.isCop && u.red) { const on = this.mode === 'chase' && !this.dead, ph = Math.floor(this.life * 8) % 2; u.red.emissiveIntensity = on && ph ? 3 : 0; u.blue.emissiveIntensity = on && !ph ? 3 : 0; u.lightRed.intensity = on && ph ? 25 : 0; u.lightBlue.intensity = on && !ph ? 25 : 0; }
    u.headMat.emissiveIntensity = 0.5 + night * 4;
    // damage fx
    if (this.dead) { this.burn -= dt; this.smokeT -= dt; if (this.smokeT < 0 && this.burn > 0) { this.smokeT = 0.06; emit(this.pos.x + rand(-1, 1), 1.2, this.pos.z + rand(-1, 1), rand(-.5, .5), rand(2, 4), rand(-.5, .5), rand(1, 2), rand(1, 2), pick(['#ff8a1a', '#ff5a00', '#222', '#333']), -1.5, 1.5); } if (this.burn < -20) this.removed = true; }
    else if (this.hp < 350) { this.smokeT -= dt; if (this.smokeT < 0) { this.smokeT = 0.1; emit(this.pos.x + f0 * 1.8, 1, this.pos.z + f1 * 1.8, rand(-.3, .3), rand(1, 2), rand(-.3, .3), 1.4, 0.8, '#555', -1, 2); } }
    if (!this.dead && Math.abs(vl) > 4.5 && Math.abs(vf) > 5) { for (const s of [-1, 1]) emit(this.pos.x - f0 * 1.4 + r0 * s * 0.9, 0.2, this.pos.z - f1 * 1.4 + r1 * s * 0.9, 0, 0.4, 0, 0.8, 0.6, '#ccc', -0.5, 2.5); }
  }
  damage(n, crash) {
    if (this.dead) return; this.hp -= n * (this === G.player.car ? 0.7 : 1);
    if (this.hp <= 0) explodeVehicle(this);
  }
}
function explodeVehicle(v) {
  v.dead = true; v.hp = 0; v.burn = 18; v.input = { t: 0, s: 0, hb: false };
  v.model.userData.bodyMat.color.set('#171717'); v.model.userData.bodyMat.metalness = 0.1; v.setDriverVisible(false);
  v.vy = 0; explode(v.pos.x, v.pos.z, 9, 160, v);
  if (v.isCop) { addHeat(25); notify('Police unit destroyed'); }
  if (v.driver === 'player') { const p = G.player; exitVehicle(true); dmgPlayer(60); }
  v.driver = null; v.mode = 'wreck';
}
function explode(x, z, r, dmg, src) {
  sound.boom(); G.shake = Math.min(1.2, G.shake + 0.7); flash.position.set(x, 3, z); flash.intensity = 800; flash.userData.t = 0.25;
  for (let i = 0; i < 40; i++) emit(x, 1, z, rand(-8, 8), rand(2, 12), rand(-8, 8), rand(0.6, 1.4), rand(0.8, 2.2), pick(['#ffd060', '#ff8a1a', '#ff4a00', '#ff9a30']), 8, 1.2, 1);
  for (let i = 0; i < 20; i++) emit(x, 2, z, rand(-4, 4), rand(2, 6), rand(-4, 4), rand(1.5, 3), rand(1.5, 3), '#2a2a2a', -1, 2, 0.5);
  for (const p of G.peds) { if (p.dead) continue; const d = Math.hypot(p.pos.x - x, p.pos.z - z); if (d < r) p.hurt(dmg * (1 - d / r) + 30, null, true); }
  for (const v of G.vehicles) { if (v === src || v.dead) continue; const d = Math.hypot(v.pos.x - x, v.pos.z - z); if (d < r + 3) { v.damage(dmg * 2 * (1 - d / (r + 3))); const k = (r + 3 - d) * 1.5 / Math.max(d, 1); v.vx += (v.pos.x - x) / Math.max(d, 1) * k; v.vz += (v.pos.z - z) / Math.max(d, 1) * k; } }
  const P = G.player; if (!P.car) { const d = Math.hypot(P.pos.x - x, P.pos.z - z); if (d < r) dmgPlayer(dmg * (1 - d / r) * 0.7); }
  addHeat(8);
}

/* ---- AI ---- */
function nearestNode(x, z) { return [clamp(Math.round(x / CELL + NB / 2), 0, NB), clamp(Math.round(z / CELL + NB / 2), 0, NB)]; }
function pickNext(v, chase) {
  const ai = v.ai, opts = [];
  for (let k = 0; k < 4; k++) {
    if (k === (ai.d + 2) % 4) continue; const ni = ai.i + DIRS[k][0], nj = ai.j + DIRS[k][1];
    if (ni < 0 || nj < 0 || ni > NB || nj > NB) continue; opts.push(k);
  }
  if (!opts.length) { ai.nd = (ai.d + 2) % 4; return; }
  if (chase) {
    const [ti, tj] = nearestNode(G.player.car ? G.player.car.pos.x : G.player.pos.x, G.player.car ? G.player.car.pos.z : G.player.pos.z);
    opts.sort((a, b) => (Math.abs(ai.i + DIRS[a][0] - ti) + Math.abs(ai.j + DIRS[a][1] - tj)) - (Math.abs(ai.i + DIRS[b][0] - ti) + Math.abs(ai.j + DIRS[b][1] - tj)));
    ai.nd = Math.random() < 0.85 ? opts[0] : pick(opts);
  } else { const w = opts.map((k) => (k === ai.d ? 3 : 1)); let s = Math.random() * w.reduce((a, b) => a + b, 0), idx = 0; while (s > w[idx]) { s -= w[idx]; idx++; if (idx >= w.length - 1) break; } ai.nd = opts[idx]; }
}
function setupAI(v, i, j, d) { v.ai = { i, j, d, nd: d }; pickNext(v, v.mode === 'chase'); }
function aiDrive(v, dt) {
  const ai = v.ai, inp = v.input, T = v.T, chase = v.mode === 'chase', P = G.player, tgt = P.car ? P.car.pos : P.pos;
  const sp = v.speed; let tx, tz, desired = chase ? 36 : rand(0, 0) + 12.5 * (v.cruise || (v.cruise = rand(0.85, 1.2)));
  const dist = Math.hypot(tgt.x - v.pos.x, tgt.z - v.pos.z);
  if (chase && dist < 55) { tx = tgt.x + (P.car ? P.car.vx * 0.4 : 0); tz = tgt.z + (P.car ? P.car.vz * 0.4 : 0); if (dist < 14) desired = Math.max(14, (P.car ? P.car.speed : 0) + 6); }
  else {
    const d = DIRS[ai.d], rt = [-d[1], d[0]], nx = nodePos(ai.i), nz = nodePos(ai.j);
    const rem = d[0] ? (nx - v.pos.x) * d[0] : (nz - v.pos.z) * d[1];
    const turn = (ai.nd - ai.d + 4) % 4, th = turn === 0 ? 8 : turn === 1 ? 3 : 0;
    if (rem < th) { // arrive
      ai.d = ai.nd; ai.i += DIRS[ai.d][0]; ai.j += DIRS[ai.d][1]; pickNext(v, chase);
      if (ai.i <= 0 && DIRS[ai.d][0] < 0 || ai.j <= 0 && DIRS[ai.d][1] < 0 || ai.i >= NB && DIRS[ai.d][0] > 0 || ai.j >= NB && DIRS[ai.d][1] > 0) pickNext(v, chase);
    }
    const dd = DIRS[ai.d], rr = [-dd[1], dd[0]], look = clamp((dd[0] ? (nodePos(ai.i) - v.pos.x) * dd[0] : (nodePos(ai.j) - v.pos.z) * dd[1]), 6, 16);
    if (dd[0]) { tx = v.pos.x + dd[0] * look; tz = nodePos(ai.j) + rr[1] * LANE; } else { tz = v.pos.z + dd[1] * look; tx = nodePos(ai.i) + rr[0] * LANE; }
    if (!chase && rem < 26 && turn !== 0) desired = 6.5;
  }
  const want = Math.atan2(tx - v.pos.x, tz - v.pos.z), err = angDiff(v.heading, want);
  inp.s = clamp(-err * 2.2, -1, 1); if (Math.abs(err) > 0.6) desired = Math.min(desired, 7);
  // obstacles
  const f0 = Math.sin(v.heading), f1 = Math.cos(v.heading); let block = false;
  const chk = (ox, oz, rad) => { const rx = ox - v.pos.x, rz = oz - v.pos.z, fw = rx * f0 + rz * f1, lt = rx * -f1 + rz * f0; return fw > 1 && fw < 7 + Math.max(sp, 0) * 0.9 && Math.abs(lt) < rad; };
  for (const o of G.vehicles) { if (o === v || o.removed || (chase && o.driver === 'player')) continue; if (chk(o.pos.x, o.pos.z, 2.3)) { block = true; break; } }
  if (!block && !chase) for (const p of G.peds) { if (!p.dead && chk(p.pos.x, p.pos.z, 1.8)) { block = true; break; } }
  if (!chase && P.car !== v && !P.car && chk(P.pos.x, P.pos.z, 1.8)) block = true;
  v.blocked = block ? v.blocked + dt : 0;
  if (v.rev > 0) { v.rev -= dt; inp.t = -1; inp.s = -inp.s; return; }
  if (block && v.blocked < 6) { inp.t = sp > 1 ? -1 : 0; if (sp < 0.5 && v.blocked > 2 && Math.random() < 0.01) sound.horn(); }
  else inp.t = sp < desired - 1 ? 1 : sp > desired + 2 ? -0.4 : 0.35;
  if (inp.t > 0 && Math.abs(sp) < 1) v.stuck += dt; else v.stuck = 0;
  if (v.stuck > 1.6) { v.rev = 1.1; v.stuck = 0; }
}

function spawnTraffic(initial, cop) {
  const P = G.player.car ? G.player.car.pos : G.player.pos;
  for (let tries = 0; tries < 20; tries++) {
    const [pi, pj] = nearestNode(P.x, P.z), R = initial ? NB : 3;
    const i = clamp(initial ? (Math.random() * (NB + 1)) | 0 : pi + ((Math.random() * (2 * R + 1)) | 0) - R, 0, NB), j = clamp(initial ? (Math.random() * (NB + 1)) | 0 : pj + ((Math.random() * (2 * R + 1)) | 0) - R, 0, NB);
    const d = (Math.random() * 4) | 0, ni = i + DIRS[d][0], nj = j + DIRS[d][1]; if (ni < 0 || nj < 0 || ni > NB || nj > NB) continue;
    const rt = [-DIRS[d][1], DIRS[d][0]], off = rand(14, CELL - 14);
    const x = nodePos(i) + DIRS[d][0] * off + rt[0] * LANE, z = nodePos(j) + DIRS[d][1] * off + rt[1] * LANE;
    const dist = Math.hypot(x - P.x, z - P.z); if (dist < (initial ? 25 : (cop ? 110 : 80)) || dist > (cop ? 230 : 260)) continue;
    if (G.vehicles.some((o) => Math.hypot(o.pos.x - x, o.pos.z - z) < 8)) continue;
    const key = cop ? 'police' : pick(['sedan', 'sedan', 'sedan', 'sports', 'pickup', 'suv', 'muscle', 'van', 'taxi', 'taxi']);
    const v = new Vehicle(key, pick(CAR_TYPES[key].colors), x, z, Math.atan2(DIRS[d][0], DIRS[d][1]));
    v.mode = cop ? 'chase' : 'traffic'; v.driver = 'ai'; v.setDriverVisible(true, pick(['#774', '#468', '#a55', '#555'])); v.vx = Math.sin(v.heading) * 6; v.vz = Math.cos(v.heading) * 6;
    v.ai = { i: ni, j: nj, d, nd: d }; pickNext(v, cop); G.vehicles.push(v); return v;
  }
}

/* ---------------- peds ---------------- */
const pedNodePos = (n) => [blockC(n.bi) + n.sx * 27.5, blockC(n.bj) + n.sz * 27.5];
function pedNeighbors(n) {
  const r = [{ bi: n.bi, bj: n.bj, sx: -n.sx, sz: n.sz }, { bi: n.bi, bj: n.bj, sx: n.sx, sz: -n.sz }];
  if (n.bi + n.sx >= 0 && n.bi + n.sx < NB) r.push({ bi: n.bi + n.sx, bj: n.bj, sx: -n.sx, sz: n.sz });
  if (n.bj + n.sz >= 0 && n.bj + n.sz < NB) r.push({ bi: n.bi, bj: n.bj + n.sz, sx: n.sx, sz: -n.sz });
  return r;
}
class Ped {
  constructor(n) {
    this.human = buildHuman(); scene.add(this.human); this.node = n; this.prev = null; const [x, z] = pedNodePos(n);
    this.pos = new V3(x + rand(-4, 4), 0.1, z + rand(-4, 4)); this.heading = rand(0, TAU); this.health = 40; this.dead = false; this.fleeT = 0; this.deadT = 0; this.speed = rand(1.3, 1.9); this.target = null; this.removed = false; this.threat = null; this.curSp = 0; this.pickTarget();
  }
  pickTarget() { const nb = pedNeighbors(this.node).filter((n) => !this.prev || n.bi !== this.prev.bi || n.bj !== this.prev.bj || n.sx !== this.prev.sx || n.sz !== this.prev.sz); const nx = pick(nb.length ? nb : pedNeighbors(this.node)); this.prev = this.node; this.target = nx; const [x, z] = pedNodePos(nx); this.tx = x + rand(-3, 3); this.tz = z + rand(-3, 3); this.node = nx; }
  hurt(n, by, silent) {
    if (this.dead) return; this.health -= n; burst(new V3(this.pos.x, 1.2, this.pos.z), 6, '#a01018', 3, 0.6, 0.12);
    if (this.health <= 0) { this.dead = true; this.deadT = 0; G.stats.kills++; if (!silent || by) addHeat(10); if (Math.random() < 0.7) dropCash(this.pos.x, this.pos.z, Math.round(rand(8, 90))); if (by === 'player') chargeSpecial(0.08); }
    else { this.fleeT = 8; this.threat = new V3(by === 'player' ? G.player.pos.x : this.pos.x + rand(-3, 3), 0, by === 'player' ? G.player.pos.z : this.pos.z + rand(-3, 3)); }
  }
  update(dt) {
    const h = this.human;
    if (this.dead) { this.deadT += dt; h.rotation.x = lerp(h.rotation.x, Math.PI / 2, 1 - Math.exp(-8 * dt)); h.position.set(this.pos.x, 0.18, this.pos.z); if (this.deadT > 14) this.removed = true; return; }
    let sx, sz, sp;
    if (this.fleeT > 0) { this.fleeT -= dt; const t = this.threat || G.player.pos; let dx = this.pos.x - t.x, dz = this.pos.z - t.z; const d = Math.hypot(dx, dz) || 1; sx = dx / d; sz = dz / d; sp = 5.4; }
    else { const dx = this.tx - this.pos.x, dz = this.tz - this.pos.z, d = Math.hypot(dx, dz); if (d < 1.2) this.pickTarget(); sx = dx / (d || 1); sz = dz / (d || 1); sp = this.speed; }
    this.curSp = lerp(this.curSp, sp, 1 - Math.exp(-6 * dt));
    this.pos.x += sx * this.curSp * dt; this.pos.z += sz * this.curSp * dt; tp.x = this.pos.x; tp.z = this.pos.z; world.push(tp, 0.4); this.pos.x = tp.x; this.pos.z = tp.z;
    this.pos.x = clamp(this.pos.x, -BOUND, BOUND); this.pos.z = clamp(this.pos.z, -BOUND, BOUND);
    this.heading += angDiff(this.heading, Math.atan2(sx, sz)) * Math.min(1, 10 * dt);
    h.position.copy(this.pos); h.rotation.y = this.heading; animHuman(h, G.time + h.userData.phase, this.curSp, false, false);
    // panic from gunfire handled elsewhere; vehicle hits
    for (const v of G.vehicles) { if (v.removed) continue; const dx = v.pos.x - this.pos.x, dz = v.pos.z - this.pos.z; if (dx * dx + dz * dz > 12) continue; const sv = Math.hypot(v.vx, v.vz); if (sv > 3.5) { const fx = v.vx / sv, fz = v.vz / sv; const fw = -dx * fx - dz * fz; if (Math.abs(dx * fz - dz * fx) < v.T.W * 0.6 + 0.3 && fw > -v.T.L * 0.6 && fw < v.T.L * 0.6 + 0.6) { this.hurt(sv * 8, v.driver === 'player' ? 'player' : null, v.driver !== 'player'); if (v.driver === 'player') { addHeat(8); v.vx *= 0.97; v.vz *= 0.97; } burst(new V3(this.pos.x, 1, this.pos.z), 8, '#8a0a12', 4, 0.7, 0.14); } } }
  }
}
function spawnPed(initial) {
  const P = G.player.car ? G.player.car.pos : G.player.pos;
  for (let k = 0; k < 15; k++) {
    const bi = (Math.random() * NB) | 0, bj = (Math.random() * NB) | 0, n = { bi, bj, sx: Math.random() < 0.5 ? -1 : 1, sz: Math.random() < 0.5 ? -1 : 1 }, [x, z] = pedNodePos(n), d = Math.hypot(x - P.x, z - P.z);
    if (d < (initial ? 12 : 60) || d > 170) continue; const p = new Ped(n); G.peds.push(p); return p;
  }
}

/* ---------------- pickups ---------------- */
const pkTypes = { cash: ['#41d36a', '$'], health: ['#e5484d', '+'], armor: ['#4aa3ff', '▲'], ammo: ['#f2b705', '•'] };
function addPickup(type, x, z, amt, ttl) {
  const m = new THREE.Mesh(new THREE.OctahedronGeometry(type === 'cash' && amt < 100 ? 0.28 : 0.4), new THREE.MeshStandardMaterial({ color: pkTypes[type][0], emissive: pkTypes[type][0], emissiveIntensity: 0.7, roughness: 0.3 }));
  m.position.set(x, 1, z); scene.add(m); G.pickups.push({ type, mesh: m, x, z, amt: amt || (type === 'cash' ? Math.round(rand(100, 450)) : 0), ttl: ttl || 0, respawn: 0, home: !ttl });
}
const dropCash = (x, z, a) => addPickup('cash', x, z, a, 45);

/* ---------------- wanted / cops ---------------- */
const STAR_T = [0, 8, 25, 55, 100, 160];
const starsOf = (h) => { let s = 0; STAR_T.forEach((t, i) => { if (h >= t && i > 0) s = i; }); return s; };
function addHeat(n) { const was = starsOf(G.heat); G.heat = Math.min(220, G.heat + n); G.lastSeen = G.time; if (starsOf(G.heat) > was && was === 0) notify('Wanted level rising'); G.stats.wanted = Math.max(G.stats.wanted, starsOf(G.heat)); }
function updateWanted(dt) {
  const stars = starsOf(G.heat), P = G.player.car ? G.player.car.pos : G.player.pos; let near = 99999, count = 0, nearChase = 9999;
  for (const v of G.vehicles) { if (!v.isCop || v.dead) continue; const d = Math.hypot(v.pos.x - P.x, v.pos.z - P.z); if (d < near) near = d; count++; if (v.mode === 'chase') nearChase = Math.min(nearChase, d); }
  if (stars > 0) {
    if (near < 70) G.lastSeen = G.time;
    if (G.time - G.lastSeen > 6) G.heat = Math.max(0, G.heat - 5 * dt);
    const want = Math.min(7, stars * 2 + 1); G.spawnCop = (G.spawnCop || 0) - dt;
    if (count < want && G.spawnCop < 0) { G.spawnCop = 1.8; spawnTraffic(false, true); }
    for (const v of G.vehicles) if (v.isCop && !v.dead && v.mode === 'traffic') { v.mode = 'chase'; pickNext(v, true); }
  } else for (const v of G.vehicles) if (v.isCop && v.mode === 'chase') { v.mode = 'traffic'; pickNext(v, false); }
  sound.siren(stars > 0 && nearChase < 160 ? clamp(1 - nearChase / 160, 0, 1) : 0);
  // police gunfire
  if (stars > 0) for (const v of G.vehicles) {
    if (!v.isCop || v.dead || v.mode !== 'chase') continue; v.shootT -= dt; const d = Math.hypot(v.pos.x - P.x, v.pos.z - P.z);
    if (v.shootT < 0 && d < 38) {
      v.shootT = rand(0.5, 1.0); const o = new V3(v.pos.x, 1.4, v.pos.z), t = new V3(P.x, 1.2, P.z), dir = t.clone().sub(o), dist = dir.length(); dir.normalize();
      if (world.rayBox(o.x, o.y, o.z, dir.x, dir.y, dir.z, dist) < dist) continue;
      tracer(o, t.clone().add(new V3(rand(-1, 1), 0, rand(-1, 1))), '#ffd6a0'); sound.burst(0.08, 1800, 1, 0.12);
      if (Math.random() < 0.4) { if (G.player.car) { G.player.car.damage(8); dmgPlayer(2); } else dmgPlayer(rand(3, 6)); }
    }
  }
}

/* ---------------- player ---------------- */
function dmgPlayer(n) {
  const p = G.player; if (p.dead) return; if (p.specialOn && p.def.ability === 'Rage') n *= 0.3;
  if (p.armor > 0) { const a = Math.min(p.armor, n * 0.8); p.armor -= a; n -= a; }
  p.health -= n; G.hurtT = 0.3;
  if (p.health <= 0) { p.dead = true; wasted(); }
}
function chargeSpecial(n) { const p = G.player; if (!p.specialOn) p.special = Math.min(1, p.special + n); }
function toggleSpecial() { const p = G.player; if (p.specialOn) p.specialOn = false; else if (p.special > 0.25) { p.specialOn = true; notify(p.def.ability + ' activated'); sound.blip(500, 900); } }
function wasted() {
  G.dead = true; $('#wasted').classList.remove('hidden'); G.tsTarget = 0.3; sound.blip(200, 100);
  setTimeout(() => {
    const p = G.player; if (p.car) exitVehicle(true); G.money = Math.max(0, G.money - 500); G.heat = 0; p.health = 200; p.armor = 0; p.dead = false; p.specialOn = false;
    const [x, z] = hospitalFor(p.pos); p.pos.set(x, 0.1, z); G.dead = false; G.tsTarget = 1; $('#wasted').classList.add('hidden'); notify('Treated at Santa Vista General · -$500');
  }, 3600);
}
const hospitalFor = (pos) => { const c = [[-266 + 27, -266 + 27], [266 - 27, -266 + 27], [-266 + 27, 266 - 27], [266 - 27, 266 - 27]]; c.sort((a, b) => Math.hypot(a[0] - pos.x, a[1] - pos.z) - Math.hypot(b[0] - pos.x, b[1] - pos.z)); return c[0]; };
function nearestVehicle(max) { let b = null, bd = max; const P = G.player.pos; for (const v of G.vehicles) { if (v.dead || v.removed) continue; const d = Math.hypot(v.pos.x - P.x, v.pos.z - P.z) - v.T.W * 0.5; if (d < bd) { bd = d; b = v; } } return b; }
function toggleVehicle() { if (G.player.enter) return; G.player.car ? exitVehicle() : enterVehicle(); }
function enterVehicle() {
  const p = G.player, v = nearestVehicle(4.2); if (!v || p.enter) return;
  if (v.driver === 'ai') {
    const n = { bi: clamp(Math.floor((v.pos.x + HALF) / CELL), 0, NB - 1), bj: clamp(Math.floor((v.pos.z + HALF) / CELL), 0, NB - 1), sx: 1, sz: 1 };
    const ped = new Ped(n); ped.pos.set(v.pos.x + Math.cos(v.heading) * 2.4, 0.1, v.pos.z - Math.sin(v.heading) * 2.4); ped.fleeT = 10; ped.threat = p.pos.clone(); ped.stun = 0.7; G.peds.push(ped);
    addHeat(v.isCop ? 30 : 6); G.stats.cars++; notify(v.isCop ? 'Police cruiser stolen' : 'Vehicle taken'); if (v.isCop) v.mode = 'player';
    v.setDriverVisible(false); sound.crash(4);
  }
  v.driver = 'player'; v.mode = 'player'; v.ai = null; v.input = { t: 0, s: 0, hb: true }; v.doorTarget = 1; v.doorHold = 0;
  p.enter = { v, t: 0, jack: v.stolen !== false };
}
function completeEnter() {
  const p = G.player, v = p.enter.v; p.enter = null;
  p.car = v; v.setDriverVisible(true, p.def.shirt); p.human.visible = false; p.vy = 0; v.doorHold = 0.5;
  v.model.userData.head.material = std('#c99a78'); G.camDist = 9.5; showVehicleName(v.T.name); sound.setStation(G.radio); sound.playing = true; $('#radio').textContent = ''; flashRadio();
}
function updateEnter(dt) {
  const p = G.player, e = p.enter, v = e.v; e.t += dt;
  const sx = Math.cos(v.heading), sz = -Math.sin(v.heading), fx = Math.sin(v.heading), fz = Math.cos(v.heading), W2 = v.T.W / 2 + 0.75;
  const tx = v.pos.x + sx * W2 + fx * 0.15, tz = v.pos.z + sz * W2 + fz * 0.15, k = 1 - Math.exp(-9 * dt);
  p.pos.x += (tx - p.pos.x) * k; p.pos.z += (tz - p.pos.z) * k; p.pos.y = 0.1;
  p.heading = Math.atan2(-sx, -sz); p.speed = e.t < 0.25 ? 2.2 : 0; p.vy = 0;
  if (e.t >= 0.55) completeEnter();
}
function exitVehicle(force) {
  const p = G.player, v = p.car; if (!v) return;
  const sp = Math.hypot(v.vx, v.vz); if (sp > 14 && !force) return;
  p.car = null; v.driver = null; v.mode = 'parked'; v.input = { t: 0, s: 0, hb: true }; v.setDriverVisible(false); v.boost = 1; v.doorTarget = force ? 0 : 1; v.doorHold = force ? 0 : 0.95; if (!force) p.exitT = 0.5;
  p.pos.set(v.pos.x + Math.cos(v.heading) * 2.3, 0.1, v.pos.z - Math.sin(v.heading) * 2.3); p.human.visible = true; p.heading = v.heading; G.camDist = 6.5; sound.playing = false; sound.engine(false, 0, 0);
  tp.x = p.pos.x; tp.z = p.pos.z; world.push(tp, 0.4); p.pos.x = tp.x; p.pos.z = tp.z; $('#speedo').style.display = 'none';
}
function updatePlayer(dt) {
  if (G.player.enter) { updateEnter(dt); return; }
  const p = G.player, ax = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0), az = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0);
  const locked = G.switching || G.wheel === 'char' || G.dead;
  if (keys.has('ArrowLeft')) G.camYaw += 1.8 * dt; if (keys.has('ArrowRight')) G.camYaw -= 1.8 * dt;
  // special
  if (p.specialOn) { p.special -= 0.07 * dt; if (p.special <= 0) { p.special = 0; p.specialOn = false; } } else p.special = Math.min(1, p.special + 0.012 * dt);
  G.tsTarget = G.dead ? 0.3 : G.wheel ? 0.12 : p.specialOn && ((p.def.ability === 'Focus' && !p.car) || (p.def.ability === 'Drive' && p.car)) ? 0.4 : 1;
  document.body.classList.toggle('rage', p.specialOn && p.def.ability === 'Rage');
  if (p.car) {
    const v = p.car, inp = v.input; v.boost = p.specialOn && p.def.ability === 'Drive' ? 1.28 : 1;
    if (locked) { inp.t = 0; inp.s = 0; inp.hb = true; } else { inp.t = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0); inp.s = ax; inp.hb = keys.has('Space'); }
    p.pos.set(v.pos.x, 0.1, v.pos.z); p.heading = v.heading; focus.copy(v.pos);
    const sp = v.speed; sound.engine(true, clamp(Math.abs(sp) / v.T.max, 0, 1), Math.max(0, inp.t)); G.stats.distance += Math.abs(sp) * dt;
    if (G.time - G.lastMouse > 1.5 && Math.abs(sp) > 3) G.camYaw += angDiff(G.camYaw, v.heading + (sp < -2 ? Math.PI : 0)) * Math.min(1, 2.2 * dt);
    $('#speedo').style.display = 'block'; $('#speedo').innerHTML = Math.round(Math.abs(sp) * 3.6) + '<small>KM/H</small>';
    return;
  }
  // on foot
  const cy = G.camYaw, fx = Math.sin(cy), fz = Math.cos(cy), rx = -Math.cos(cy), rz = Math.sin(cy);
  let dx = fx * az + rx * ax, dz = fz * az + rz * ax; const m = Math.hypot(dx, dz); if (m > 0) { dx /= m; dz /= m; }
  const run = keys.has('ShiftLeft') || keys.has('ShiftRight'), w = WEAPONS[p.wsel], aiming = (mouse.down || G.aimHold > 0) && !G.wheel;
  let sp = locked ? 0 : m > 0 ? (run ? 8.2 : 4.6) : 0; if (p.specialOn && p.def.ability === 'Rage') sp *= 1.15; if (G.ts < 0.6) sp /= Math.sqrt(G.ts / 1) * 1.1;
  p.speed = lerp(p.speed, sp, 1 - Math.exp(-10 * dt));
  const mx = dx * p.speed, mz = dz * p.speed;
  p.pos.x += mx * dt; p.pos.z += mz * dt; G.stats.distance += p.speed * dt;
  if (!locked && keys.has('Space') && p.pos.y <= 0.11) p.vy = 6.5; p.vy -= 20 * dt; p.pos.y = Math.max(0.1, p.pos.y + p.vy * dt); if (p.pos.y <= 0.1) p.vy = 0;
  let face = m > 0 ? Math.atan2(dx, dz) : p.heading;
  if (aiming) face = Math.atan2(aimPoint.x - p.pos.x, aimPoint.z - p.pos.z);
  p.heading += angDiff(p.heading, face) * Math.min(1, 14 * dt);
  world.push(p.pos, 0.4); pushCircleVsVehicles(p.pos, 0.4, null); p.pos.x = clamp(p.pos.x, -BOUND, BOUND); p.pos.z = clamp(p.pos.z, -BOUND, BOUND);
  focus.copy(p.pos);
  if (mouse.down && !locked) { if (w.id === 'fists' || w.auto || G.time - (G.lastShotClick || 0) > 0.001) { if (w.auto || w.id === 'fists' || !G.fireLatch) { fire(p); } } G.fireLatch = true; } else G.fireLatch = false;
  p.regenT = (p.regenT || 0) + dt; if (p.health < 100 && p.regenT > 1) p.health += 4 * dt;
}

/* ---------------- shooting ---------------- */
const rs = (o, d, c, r) => { const ox = o.x - c.x, oy = o.y - c.y, oz = o.z - c.z, b = ox * d.x + oy * d.y + oz * d.z, cc = ox * ox + oy * oy + oz * oz - r * r, disc = b * b - cc; if (disc < 0) return null; const t = -b - Math.sqrt(disc); return t > 0 ? t : null; };
function fire(p) {
  const w = WEAPONS[p.wsel]; if (G.time < p.nextFire) return; p.nextFire = G.time + w.rate;
  const rage = p.specialOn && p.def.ability === 'Rage' ? 2 : 1;
  if (w.id === 'fists') {
    sound.shot('fists'); p.punch = 0.25; const fx = Math.sin(p.heading), fz = Math.cos(p.heading);
    for (const q of G.peds) { if (q.dead) continue; const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, f = dx * fx + dz * fz; if (f > 0 && f < 2.2 && Math.abs(dx * fz - dz * fx) < 1) { q.hurt(w.dmg * rage, 'player'); q.pos.x += fx * 0.8; q.pos.z += fz * 0.8; sound.hit(); addHeat(2); break; } }
    return;
  }
  if (p.ammo[w.id] <= 0) { if (!G.noAmmoT || G.time - G.noAmmoT > 1) { notify('Out of ammo'); G.noAmmoT = G.time; } return; }
  p.ammo[w.id]--; updateWeaponHUD(); sound.shot(w.id); p.human.userData.recoil = w.id === 'sniper' || w.id === 'shotgun' ? 1.6 : 1;
  const o = new V3(p.pos.x + Math.sin(p.heading) * 0.7, p.pos.y + 1.35, p.pos.z + Math.cos(p.heading) * 0.7);
  let tgt = aimPoint.clone();
  let bestD = 3; for (const q of G.peds) { if (q.dead) continue; const d = Math.hypot(q.pos.x - aimPoint.x, q.pos.z - aimPoint.z); if (d < bestD) { bestD = d; tgt.set(q.pos.x, 1.2, q.pos.z); } }
  for (const v of G.vehicles) if (v.isCop && !v.dead && Math.hypot(v.pos.x - aimPoint.x, v.pos.z - aimPoint.z) < 3.5) tgt.set(v.pos.x, 0.9, v.pos.z);
  const dir = tgt.sub(o); dir.y = clamp(dir.y / (dir.length() || 1), -0.25, 0.25) * dir.length(); dir.normalize();
  flash.position.copy(o); flash.intensity = 120; flash.userData.t = 0.05; emit(o.x + dir.x, o.y, o.z + dir.z, 0, 0, 0, 0.05, 0.5, '#ffe9a0');
  G.shake = Math.min(1, G.shake + (w.id === 'sniper' ? 0.3 : w.id === 'shotgun' ? 0.2 : 0.04));
  for (let i = 0; i < (w.pellets || 1); i++) {
    const d = new V3(dir.x + rand(-w.spread, w.spread), dir.y + rand(-w.spread, w.spread), dir.z + rand(-w.spread, w.spread)).normalize();
    hitscan(o, d, w.range, w.dmg * rage, 'player', w.id === 'sniper');
  }
  for (const q of G.peds) if (!q.dead && q.fleeT <= 0 && Math.hypot(q.pos.x - p.pos.x, q.pos.z - p.pos.z) < 35) { q.fleeT = 8; q.threat = p.pos.clone(); }
  if (w.id !== 'fists') addHeat(0.3);
  if (p.ammo[w.id] === 0) notify(w.name + ' empty');
}
function hitscan(o, d, range, dmg, owner, pierce) {
  let best = range, hit = null;
  const tw = world.rayBox(o.x, o.y, o.z, d.x, d.y, d.z, best); if (tw < best) { best = tw; hit = { t: 'wall' }; }
  if (d.y < 0) { const tg = -o.y / d.y; if (tg < best) { best = tg; hit = { t: 'ground' }; } }
  for (const q of G.peds) { if (q.dead) continue; for (const [y, r] of [[0.5, 0.35], [1.1, 0.38], [1.7, 0.2]]) { const t = rs(o, d, new V3(q.pos.x, q.pos.y + y, q.pos.z), r); if (t !== null && t < best) { best = t; hit = { t: 'ped', q, head: y > 1.5 }; } } }
  for (const v of G.vehicles) { if (v.dead && v.burn < -5) continue; if (v === G.player.car) continue; for (const o2 of [-v.T.L * 0.3, 0, v.T.L * 0.3]) { const t = rs(o, d, new V3(v.pos.x + Math.sin(v.heading) * o2, 0.85, v.pos.z + Math.cos(v.heading) * o2), 1.05); if (t !== null && t < best) { best = t; hit = { t: 'car', v }; } } }
  const end = o.clone().addScaledVector(d, best); tracer(o, end);
  if (!hit) return;
  if (hit.t === 'ped') { hit.q.hurt(dmg * (hit.head ? 3 : 1), owner); sound.hit(); chargeSpecial(0.01); }
  else if (hit.t === 'car') { hit.v.damage(dmg * 1.2); burst(end, 5, '#ffd27a', 5, 0.3, 0.07); if (hit.v.isCop) addHeat(6); else if (hit.v.driver === 'ai') { addHeat(2); hit.v.cruise = 2; } }
  else burst(end, 5, hit.t === 'ground' ? '#8a7a5a' : '#cfcfcf', 3, 0.4, 0.07);
}

/* ---------------- UI helpers ---------------- */
function notify(text) { const d = document.createElement('div'); d.textContent = text; $('#notify').appendChild(d); setTimeout(() => d.remove(), 4200); while ($('#notify').children.length > 4) $('#notify').firstChild.remove(); }
let vnT, arT;
function showVehicleName(n) { const e = $('#vname'); e.textContent = n; e.classList.add('on'); clearTimeout(vnT); vnT = setTimeout(() => e.classList.remove('on'), 2800); }
function showArea(n) { const e = $('#area'); e.textContent = n; e.classList.add('on'); clearTimeout(arT); arT = setTimeout(() => e.classList.remove('on'), 3200); }
function flashRadio() { const e = $('#radio'), S = Sound.STATIONS[G.radio]; e.textContent = (G.radio ? '♪ ' : '') + S.name; e.style.opacity = 1; clearTimeout(flashRadio.t); flashRadio.t = setTimeout(() => (e.style.opacity = 0), 2400); }
function cycleRadio() { if (!G.player.car) return; G.radio = (G.radio + 1) % Sound.STATIONS.length; sound.setStation(G.radio); flashRadio(); sound.blip(400, 500); }

function drawPortrait(c, def) {
  const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height); const w = c.width, h = c.height;
  x.fillStyle = def.shirt; x.beginPath(); x.roundRect(w * 0.2, h * 0.62, w * 0.6, h * 0.5, 10); x.fill();
  x.fillStyle = '#c99a78'; x.beginPath(); x.ellipse(w / 2, h * 0.38, w * 0.17, h * 0.26, 0, 0, 7); x.fill();
  if (def.hairStyle !== 'bald') { x.fillStyle = def.hair; x.beginPath(); x.ellipse(w / 2, h * 0.24, w * 0.18, h * 0.14, 0, Math.PI, 0); x.fill(); }
  if (def.cap) { x.fillStyle = def.cap; x.beginPath(); x.ellipse(w / 2, h * 0.24, w * 0.19, h * 0.15, 0, Math.PI, 0); x.fill(); x.fillRect(w * 0.44, h * 0.23, w * 0.3, 4); }
  if (def.beard) { x.fillStyle = '#4a4a4a'; x.beginPath(); x.ellipse(w / 2, h * 0.52, w * 0.13, h * 0.1, 0, 0, Math.PI); x.fill(); }
  x.fillStyle = '#111'; x.fillRect(w * 0.42, h * 0.36, 3, 3); x.fillRect(w * 0.55, h * 0.36, 3, 3);
}
function buildWheel(kind) {
  const el = $(kind === 'char' ? '#wheel-char' : '#wheel-weapon'); el.innerHTML = ''; const ring = document.createElement('div'); ring.className = 'ring'; el.appendChild(ring);
  const items = kind === 'char' ? CHARS.map((c, i) => ({ name: c.name.split(' ')[0], sub: c.ability, cur: i === G.cur, def: c, ang: [Math.PI, 0, -Math.PI / 2][i] })) : WEAPONS.map((w, i) => ({ name: w.name, sub: w.ammo ? G.player.ammo[w.id] : '∞', cur: i === G.player.wsel, id: w.id, ang: -Math.PI / 2 + i / WEAPONS.length * TAU }));
  const R = Math.min(520, innerWidth * 0.86) * 0.36;
  items.forEach((it, i) => {
    const s = document.createElement('div'); s.className = 'slot' + (it.cur ? ' cur' : ''); s.style.left = 50 + Math.cos(it.ang) * R / (Math.min(520, innerWidth * 0.86)) * 100 + '%'; s.style.top = 50 + Math.sin(it.ang) * R / (Math.min(520, innerWidth * 0.86)) * 100 + '%';
    const c = document.createElement('canvas'); c.width = 168; c.height = 124; s.appendChild(c); if (kind === 'char') drawPortrait(c, it.def); else drawWeaponIcon(c, it.id, '#fff');
    s.insertAdjacentHTML('beforeend', `<div class="nm">${it.name}</div><div class="sub">${it.sub}</div>`); s.dataset.i = i; s.dataset.ang = it.ang; ring.appendChild(s);
  });
  const lab = document.createElement('div'); lab.className = 'wheel-label'; ring.appendChild(lab); el._items = items; return el;
}
function openWheel(kind) { if (G.wheel || G.switching) return; if (kind === 'weapon' && G.player.car) return; G.wheel = kind; const el = buildWheel(kind); el.classList.remove('hidden'); G.wheelSel = kind === 'char' ? G.cur : G.player.wsel; wheelHighlight(); mouse.dx0 = mouse.x; mouse.dy0 = mouse.y; }
function wheelHighlight() { const el = $(G.wheel === 'char' ? '#wheel-char' : '#wheel-weapon'); el.querySelectorAll('.slot').forEach((s) => s.classList.toggle('sel', +s.dataset.i === G.wheelSel)); const it = el._items[G.wheelSel], lab = el.querySelector('.wheel-label'); lab.innerHTML = G.wheel === 'char' ? `${CHARS[G.wheelSel].name}<small>${CHARS[G.wheelSel].role} · ${CHARS[G.wheelSel].desc}</small>` : `${it.name}<small>${it.sub} rounds</small>`; }
function wheelUpdate() {
  if (!G.wheel) return; const el = $(G.wheel === 'char' ? '#wheel-char' : '#wheel-weapon'), dx = mouse.x - innerWidth / 2, dy = mouse.y - innerHeight / 2;
  if (Math.hypot(dx, dy) < 40) return; let best = 0, bd = -2; el._items.forEach((it, i) => { const d = (Math.cos(it.ang) * dx + Math.sin(it.ang) * dy) / Math.hypot(dx, dy); if (d > bd) { bd = d; best = i; } });
  if (best !== G.wheelSel) { G.wheelSel = best; wheelHighlight(); sound.blip(700, 700); }
}
function wheelPick(n) { const el = $(G.wheel === 'char' ? '#wheel-char' : '#wheel-weapon'); if (n < el._items.length) { G.wheelSel = n; wheelHighlight(); } }
function closeWheel(apply) {
  const kind = G.wheel; if (!kind) return; G.wheel = null; $('#wheel-char').classList.add('hidden'); $('#wheel-weapon').classList.add('hidden');
  if (apply) { if (kind === 'char' && G.wheelSel !== G.cur) startSwitch(G.wheelSel); else if (kind === 'weapon') setWeapon(G.wheelSel); }
}
function startSwitch(to) { if (G.player.car) exitVehicle(true); G.switching = { to, t: 0, phase: 0 }; G.player.specialOn = false; sound.blip(300, 1200); }

/* ---------------- pause / map ---------------- */
let mapBase;
function togglePause() {
  if (G.dead || G.switching) return; G.paused = !G.paused; $('#pause').classList.toggle('hidden', !G.paused); if (G.wheel) closeWheel(false);
  if (G.paused) { drawBigMap(); updateStats(); sound.ctx && sound.ctx.suspend(); } else sound.ctx && sound.ctx.resume();
}
function drawBigMap() {
  const c = $('#bigmap'), x = c.getContext('2d'), S = c.width / 800; x.drawImage(mapBase, 0, 0, c.width, c.height);
  x.font = '600 14px Barlow Condensed'; x.fillStyle = 'rgba(255,255,255,.75)'; x.textAlign = 'center';
  for (const [n, px, pz] of [['DOWNTOWN VISTA', 0, 0], ['HIGHLAND PARK', -190, -190], ['EASTGATE', 190, -190], ['DOCKSIDE', -190, 190], ['PALM HEIGHTS', 190, 190]]) x.fillText(n, (px + 400) * S, (pz + 400) * S);
  CHARS.forEach((d, i) => { const pos = G.chars[i].car ? G.chars[i].car.pos : G.chars[i].pos; x.fillStyle = d.color; x.beginPath(); x.arc((pos.x + 400) * S, (pos.z + 400) * S, i === G.cur ? 7 : 5, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.lineWidth = 2; x.stroke(); });
  if (G.waypoint) { x.fillStyle = '#ff3df0'; x.beginPath(); x.arc((G.waypoint.x + 400) * S, (G.waypoint.z + 400) * S, 8, 0, 7); x.fill(); x.strokeStyle = '#fff'; x.stroke(); }
}
function updateStats() { $('#tab-stats').innerHTML = [['Character', CHARS[G.cur].name], ['Money', '$' + G.money.toLocaleString()], ['Pedestrians harmed', G.stats.kills], ['Vehicles taken', G.stats.cars], ['Distance travelled', (G.stats.distance / 1000).toFixed(2) + ' km'], ['Highest wanted level', G.stats.wanted + ' ★'], ['Game time', fmtClock()]].map(([a, b]) => `<div class="statrow"><span>${a}</span><b>${b}</b></div>`).join(''); }
const fmtClock = () => { const h = Math.floor(G.hour), m = Math.floor((G.hour % 1) * 60); return String(h).padStart(2, '0') + ':' + String(m).padStart(2, '0'); };

/* ---------------- minimap ---------------- */
const mm = $('#minimap'), mx = mm.getContext('2d');
function drawMinimap() {
  const W = mm.width, H = mm.height, P = G.player, pos = P.car ? P.car.pos : P.pos, ppm = W / G.set.zoom, cy = G.camYaw;
  mx.clearRect(0, 0, W, H); mx.save(); mx.translate(W / 2, H * 0.58); mx.rotate(cy + Math.PI); mx.scale(ppm, ppm); mx.translate(-pos.x, -pos.z);
  mx.drawImage(mapBase, -400, -400, 800, 800); const u = 1 / ppm;
  if (G.waypoint) {
    const [pi, pj] = nearestNode(pos.x, pos.z), [ti, tj] = nearestNode(G.waypoint.x, G.waypoint.z);
    mx.strokeStyle = '#ff3df0'; mx.lineWidth = 5 * u; mx.lineJoin = 'round'; mx.beginPath(); mx.moveTo(pos.x, pos.z); mx.lineTo(nodePos(pi), nodePos(pj)); mx.lineTo(nodePos(ti), nodePos(pj)); mx.lineTo(nodePos(ti), nodePos(tj)); mx.lineTo(G.waypoint.x, G.waypoint.z); mx.stroke();
    mx.fillStyle = '#ff3df0'; mx.beginPath(); mx.arc(G.waypoint.x, G.waypoint.z, 9 * u, 0, 7); mx.fill();
  }
  const flashOn = Math.floor(G.time * 4) % 2;
  for (const v of G.vehicles) if (v.isCop && !v.dead && v.mode === 'chase') { mx.fillStyle = flashOn ? '#ff3b3b' : '#3b7bff'; mx.beginPath(); mx.arc(v.pos.x, v.pos.z, 6 * u, 0, 7); mx.fill(); }
  for (const k of G.pickups) if (k.type === 'cash' && k.amt >= 100 && Math.hypot(k.x - pos.x, k.z - pos.z) < G.set.zoom) { mx.fillStyle = '#41d36a'; mx.beginPath(); mx.arc(k.x, k.z, 3 * u, 0, 7); mx.fill(); }
  G.chars.forEach((c, i) => { if (i === G.cur) return; const q = c.car ? c.car.pos : c.pos; mx.fillStyle = c.def.color; mx.beginPath(); mx.arc(q.x, q.z, 5 * u, 0, 7); mx.fill(); mx.strokeStyle = '#000'; mx.lineWidth = u; mx.stroke(); });
  mx.restore();
  mx.save(); mx.translate(W / 2, H * 0.58); mx.rotate(cy - (P.car ? P.car.heading : P.heading)); mx.fillStyle = '#fff'; mx.strokeStyle = '#000'; mx.lineWidth = 2; mx.beginPath(); mx.moveTo(0, -13); mx.lineTo(9, 10); mx.lineTo(0, 5); mx.lineTo(-9, 10); mx.closePath(); mx.fill(); mx.stroke(); mx.restore();
  if (G.waypoint) { const dx = G.waypoint.x - pos.x, dz = G.waypoint.z - pos.z; $('#subtitle').textContent = Math.hypot(dx, dz) < 12 ? (G.waypoint = null, 'You have arrived') : ''; }
}

/* ---------------- main update ---------------- */
function streetName(x, z) {
  let bx = 0, bz = 0, dxm = 1e9, dzm = 1e9;
  for (let k = 0; k <= NB; k++) { const a = Math.abs(x - nodePos(k)); if (a < dxm) { dxm = a; bx = k; } const b = Math.abs(z - nodePos(k)); if (b < dzm) { dzm = b; bz = k; } }
  return dxm < dzm ? ROAD_NAMES_Z[bx] : ROAD_NAMES_X[bz];
}
let frameN = 0;
const camPos = new V3(), camLook = new V3(); let camInit = false;
function updateCamera(dt) {
  const P = G.player, car = P.car, sw = G.switching;
  let base = car ? car.pos : P.pos; const hgt = car ? 1.4 : 1.65;
  let dist = G.camDist + (car ? Math.abs(car.speed) * 0.05 : 0), pitch = G.camPitch, fov = G.set.fov + (car ? clamp(Math.abs(car.speed) * 0.25, 0, 14) : 0);
  let lift = 0;
  if (sw) { const t = sw.phase === 0 ? ease(clamp(sw.t / 1.2, 0, 1)) : 1 - ease(clamp(sw.t / 1.3, 0, 1)); lift = t * 520; pitch = lerp(G.camPitch, 1.45, t); fov = lerp(fov, 55, t); $('#clouds').style.opacity = clamp((t - 0.55) * 2.2, 0, 1); }
  else $('#clouds').style.opacity = 0;
  const cp = Math.cos(pitch), want = new V3(base.x - Math.sin(G.camYaw) * cp * dist, base.y + hgt + Math.sin(pitch) * dist + lift, base.z - Math.cos(G.camYaw) * cp * dist);
  const tgt = new V3(base.x, base.y + hgt, base.z);
  if (!sw) { const dir = want.clone().sub(tgt), len = dir.length(); dir.normalize(); const t = world.rayBox(tgt.x, tgt.y, tgt.z, dir.x, dir.y, dir.z, len); if (t < len) want.copy(tgt).addScaledVector(dir, Math.max(1.2, t - 0.6)); want.y = Math.max(want.y, 0.6); }
  if (!camInit || sw) { camPos.copy(want); camInit = true; } else camPos.lerp(want, 1 - Math.exp(-14 * dt));
  camLook.lerp(tgt, camInit ? 1 - Math.exp(-20 * dt) : 1);
  camera.position.copy(camPos); if (G.shake > 0) { camera.position.x += rand(-1, 1) * G.shake * 0.4; camera.position.y += rand(-1, 1) * G.shake * 0.4; G.shake = Math.max(0, G.shake - dt * 2); }
  camera.lookAt(sw ? tgt : camLook); camera.fov = lerp(camera.fov, fov, 1 - Math.exp(-5 * dt)); camera.updateProjectionMatrix();
}
function updateSwitch(dt) {
  const s = G.switching; if (!s) return; s.t += dt;
  if (s.phase === 0 && s.t >= 1.4) {
    G.player.human.visible = true; G.cur = s.to; G.player = G.chars[s.to]; const p = G.player; p.human.visible = !p.car; focus.copy(p.pos); setWeapon(p.wsel); camInit = false; s.phase = 1; s.t = 0; G.camYaw = p.heading + Math.PI; sound.blip(900, 400); showArea(districtAt(p.pos.x, p.pos.z));
    if (p.car) { p.car = null; }
  } else if (s.phase === 1 && s.t >= 1.5) { G.switching = null; notify('Now playing as ' + G.player.def.name); }
  if (s.phase === 0) focus.copy(G.player.pos);
}
function updateHUD() {
  const p = G.player;
  $('#money').textContent = '$' + Math.floor(G.money).toLocaleString(); $('#clock').textContent = fmtClock();
  $('#hp').style.width = clamp(p.health / 200, 0, 1) * 100 + '%'; $('#ar').style.width = clamp(p.armor / 100, 0, 1) * 100 + '%'; $('#sp').style.width = p.special * 100 + '%';
  $('#sp').style.background = p.specialOn ? '#fff' : p.def.color;
  const st = starsOf(G.heat); const sp = $('#wanted').children; for (let i = 0; i < 5; i++) sp[i].classList.toggle('on', i < st); $('#wanted').classList.toggle('flash', st > 0 && G.time - G.lastSeen < 6);
  const pos = p.car ? p.car.pos : p.pos; $('#street').textContent = streetName(pos.x, pos.z);
  const a = districtAt(pos.x, pos.z); if (a !== G.area) { G.area = a; showArea(a); }
  // prompt
  const pr = $('#prompt'); let txt = '';
  if (!G.switching && !G.dead) { if (p.car) txt = Math.hypot(p.car.vx, p.car.vz) < 10 ? '<b>F</b> Exit vehicle' : ''; else { const v = nearestVehicle(4.2); if (v) txt = `<b>F</b> ${v.driver === 'ai' ? 'Hijack' : 'Enter'} ${v.T.name}`; } }
  pr.style.display = txt ? 'block' : 'none'; if (txt && pr.dataset.t !== txt) { pr.innerHTML = txt; pr.dataset.t = txt; }
  const cr = $('#cross'); const show = !p.car && !G.wheel && WEAPONS[p.wsel].id !== 'fists' && !G.switching; cr.style.display = show ? 'block' : 'none'; if (show) { cr.style.left = mouse.x + 'px'; cr.style.top = mouse.y + 'px'; }
  $('#hud').style.setProperty('--hurt', G.hurtT > 0 ? 1 : 0);
}

function frame() {
  requestAnimationFrame(frame);
  if (G.state !== 'play') return;
  const raw = Math.min(G.clock.getDelta(), 0.05); G.ts = lerp(G.ts, G.tsTarget, 1 - Math.exp(-6 * raw)); const dt = G.paused ? 0 : raw * G.ts, rdt = G.paused ? 0 : raw;
  if (!G.paused) {
    G.time += dt; G.hour = (G.hour + rdt / G.set.day) % 24; frameN++;
    // aim point
    raycaster.setFromCamera(new THREE.Vector2(mouse.x / innerWidth * 2 - 1, -(mouse.y / innerHeight) * 2 + 1), camera); if (!raycaster.ray.intersectPlane(plane, aimPoint)) aimPoint.copy(G.player.pos);
    wheelUpdate(); updatePlayer(dt); updateSwitch(rdt);
    for (const v of G.vehicles) { if (v.removed) continue; if (v.driver === 'ai' && v.ai && !v.dead) aiDrive(v, dt); else if (v.mode === 'parked' || v.mode === 'wreck') { v.input.t = 0; v.input.hb = true; } if (v.mode === 'chase' && v.driver === 'ai' && !v.ai) { v.ai = { i: 4, j: 4, d: 0, nd: 0 }; } v.update(dt); }
    // vehicle-vehicle collisions
    const vs = G.vehicles; for (let i = 0; i < vs.length; i++) for (let j = i + 1; j < vs.length; j++) {
      const a = vs[i], b = vs[j]; if (a.removed || b.removed) continue; const dx = b.pos.x - a.pos.x, dz = b.pos.z - a.pos.z, d2 = dx * dx + dz * dz; if (d2 > 36) continue;
      const d = Math.sqrt(d2) || 0.01, minD = (a.T.W + b.T.W) * 0.5 + 1.6 + (a.T.L + b.T.L) * 0.1; if (d < minD) {
        const nx = dx / d, nz = dz / d, pen = minD - d, ma = a.T.mass, mb = b.T.mass, rel = (b.vx - a.vx) * nx + (b.vz - a.vz) * nz;
        a.pos.x -= nx * pen * mb / (ma + mb); a.pos.z -= nz * pen * mb / (ma + mb); b.pos.x += nx * pen * ma / (ma + mb); b.pos.z += nz * pen * ma / (ma + mb);
        if (rel < 0) { const j2 = -(1.35) * rel / (1 / ma + 1 / mb); a.vx -= j2 * nx / ma; a.vz -= j2 * nz / ma; b.vx += j2 * nx / mb; b.vz += j2 * nz / mb; if (-rel > 5) { a.damage(-rel * -rel * 2.4 * mb / (ma + mb)); b.damage(-rel * -rel * 2.4 * ma / (ma + mb)); sound.crash(-rel); if (a.driver === 'player' || b.driver === 'player') { G.shake = Math.min(1, G.shake + -rel * 0.05); dmgPlayer(-rel * 0.4); } if (a.isCop || b.isCop) { if (a.driver === 'player' || b.driver === 'player') addHeat(3); } burst(new V3(a.pos.x + nx * pen, 1, a.pos.z + nz * pen), 4, '#ffd27a', 4, 0.3, 0.06); } }
      }
    }
    G.vehicles = G.vehicles.filter((v) => { if (v.removed) { scene.remove(v.model); return false; } return true; });
    for (const p of G.peds) p.update(dt); G.peds = G.peds.filter((p) => { if (p.removed || (!p.dead && Math.hypot(p.pos.x - focus.x, p.pos.z - focus.z) > 200)) { scene.remove(p.human); return false; } return true; });
    // respawns
    G.spawnT = (G.spawnT || 0) - rdt;
    if (G.spawnT < 0) { G.spawnT = 0.4; let tr = 0; for (const v of G.vehicles) { if (v.mode === 'traffic' && Math.hypot(v.pos.x - focus.x, v.pos.z - focus.z) > 280) { v.removed = true; } if (v.mode === 'traffic') tr++; if (v.mode === 'wreck') { } } if (tr < 34) spawnTraffic(false, false); if (G.peds.length < 70) spawnPed(false); }
    // other characters idle
    for (const c of G.chars) if (c !== G.player && !c.car) { c.human.position.copy(c.pos); c.human.rotation.y = c.heading; animHuman(c.human, G.time, 0, false, false); }
    // player model
    const P = G.player; if (!P.car) { P.human.position.copy(P.pos); P.human.rotation.y = P.heading; animHuman(P.human, G.time, P.speed, P.human.userData.armed, false); if (P.punch > 0) { P.punch = Math.max(0, P.punch - dt); const hu = P.human.userData, k = Math.sin((1 - P.punch / 0.25) * Math.PI); hu.armR.rotation.x = -0.3 - 1.5 * k; hu.armR.rotation.z = 0.05 - k * 0.25; hu.torso.rotation.y -= k * 0.7; hu.legL.rotation.x += k * 0.25; }
      if (P.enter) { const hu = P.human.userData; hu.armR.rotation.x = -1.3; hu.torso.rotation.x = 0.25; } }
    for (const k of G.pickups) {
      if (k.ttl && (k.ttl -= dt) < 0) { scene.remove(k.mesh); k.dead = true; continue; }
      if (k.respawn > 0) { k.respawn -= dt; if (k.respawn <= 0) k.mesh.visible = true; continue; }
      k.mesh.rotation.y += dt * 2; k.mesh.position.y = 1 + Math.sin(G.time * 2 + k.x) * 0.15;
      const q = P.car ? P.car.pos : P.pos, d = Math.hypot(q.x - k.x, q.z - k.z); if (d < (P.car ? 3 : 1.6)) {
        if (k.type === 'cash') { G.money += k.amt; G.stats.cash += k.amt; notify('+$' + k.amt); } else if (k.type === 'health') { if (P.health >= 200) continue; P.health = 200; notify('Health restored'); } else if (k.type === 'armor') { if (P.armor >= 100) continue; P.armor = 100; notify('Body armor'); } else { for (const w of WEAPONS) if (w.ammo) P.ammo[w.id] = Math.min(w.max, P.ammo[w.id] + Math.ceil(w.ammo * 0.5)); updateWeaponHUD(); notify('Ammo collected'); }
        sound.blip(); if (k.home) { k.mesh.visible = false; k.respawn = 60; } else { scene.remove(k.mesh); k.dead = true; }
      }
    }
    G.pickups = G.pickups.filter((k) => !k.dead);
    updateWanted(dt); updateParticles(dt);
    if (G.hurtT > 0) G.hurtT -= dt;
    if (flash.userData.t > 0) { flash.userData.t -= dt; if (flash.userData.t <= 0) flash.intensity = 0; }
    for (const t of tracers) if (t.life > 0 && (t.life -= dt) <= 0) t.l.visible = false;
    world.ferris.rotation.z += dt * 0.08; world.ferris.children.forEach((c) => { if (c.userData.g) c.rotation.z = -world.ferris.rotation.z; });
    if (world.beacon) world.beacon.visible = Math.floor(G.time * 1.2) % 2 === 0;
    world.sea.position.y = -0.6 + Math.sin(G.time * 0.6) * 0.08; world.waterTex.offset.x += rdt * 0.0035; world.waterTex.offset.y += rdt * 0.0022; world.foam.forEach((f, i) => { f.material.opacity = 0.6 + Math.sin(G.time * 0.8 + i) * 0.2; f.material.map.offset.x += rdt * 0.002; }); skyMat.uniforms.time.value += rdt;
    // waypoint beam
    if (G.waypoint) { world.beam.visible = true; world.beam.position.x = G.waypoint.x; world.beam.position.z = G.waypoint.z; } else world.beam.visible = false;
    applyTime(); sky.position.copy(camera.position);
    if (frameN % 2 === 0) { updateHUD(); drawMinimap(); }
  }
  updateCamera(rdt || 0.016);
  renderFrame(rdt || 0.016);
}

/* ---------------- post processing ---------------- */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, speed: { value: 0 }, night: { value: 0 }, aspect: { value: 1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }',
  fragmentShader: `varying vec2 vUv; uniform sampler2D tDiffuse; uniform float time,speed,night,aspect;
  float hash(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233))+time)*43758.5453); }
  void main(){
    vec2 c=vUv-.5; float r2=dot(c*vec2(aspect,1.),c*vec2(aspect,1.));
    vec2 ca=c*(.0009+r2*.0042); vec2 dir=normalize(c+1e-4);
    vec3 col=vec3(0.);
    // radial speed blur
    float sb=speed*.06; int N=6; vec3 acc=vec3(0.);
    for(int i=0;i<6;i++){ float k=float(i)/5.; vec2 o=-c*sb*k; acc+=vec3(texture2D(tDiffuse,vUv+o+ca).r,texture2D(tDiffuse,vUv+o).g,texture2D(tDiffuse,vUv+o-ca).b); }
    col=acc/6.;
    // filmic contrast + gentle teal/orange grade
    float l=dot(col,vec3(.299,.587,.114));
    col=mix(vec3(l),col,1.08);
    col=col*col*(3.-2.*col)*.22+col*.78;
    col=mix(col,col*vec3(1.05,1.0,.93),smoothstep(.45,1.,l)*.6);
    col=mix(col,col*vec3(.92,1.0,1.08),(1.-smoothstep(0.,.45,l))*.6);
    col+=vec3(-.004,.002,.008)*night;
    // vignette + grain
    col*=1.-smoothstep(.18,.95,r2*1.5)*.5;
    col+=(hash(vUv*vec2(1920.,1080.))-.5)*.028;
    gl_FragColor=vec4(col,1.);
  }`,
};
let gtao = null, bloom = null, grade = null;
function initPost() {
  const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 2 });
  composer = new EffectComposer(renderer, rt);
  composer.addPass(new RenderPass(scene, camera));
  gtao = new GTAOPass(scene, camera, innerWidth, innerHeight);
  gtao.output = GTAOPass.OUTPUT.Default;
  gtao.updateGtaoMaterial({ radius: 1.4, distanceExponent: 1.6, thickness: 1.6, scale: 1.25, samples: 12, distanceFallOff: 1, screenSpaceRadius: false });
  gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 5, radiusExponent: 1, rings: 2, samples: 8 });
  const baseRender = gtao.render.bind(gtao);
  const hidden = [];
  gtao.render = (...a) => {
    hidden.length = 0;
    scene.traverse((o) => { if (o.visible && (o.userData.noAO || o.isSprite || o.isPoints || o.isLine || (o.material && o.material.transparent && o.material.blending === THREE.AdditiveBlending))) { hidden.push(o); o.visible = false; } });
    baseRender(...a); for (const o of hidden) o.visible = true;
  };
  composer.addPass(gtao);
  bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.32, 0.7, 0.88); composer.addPass(bloom);
  composer.addPass(new OutputPass());
  grade = new ShaderPass(GradeShader); composer.addPass(grade);
  composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(innerWidth, innerHeight);
}
let adT = 0, adN = 0, adPR = null;
function adapt(dt) {
  if (dt <= 0.0161 && adN === 0) { /* warm-up frame */ }
  adT += dt; adN++;
  if (adT < 1.2) return;
  const avg = adT / adN; adT = 0; adN = 0;
  if (adPR === null) adPR = renderer.getPixelRatio();
  const cap = Math.min(devicePixelRatio, 1.25);
  let n = adPR;
  if (avg > 0.028) n = Math.max(0.5, adPR - 0.15); else if (avg < 0.018) n = Math.min(cap, adPR + 0.1);
  if (Math.abs(n - adPR) > 0.01) { adPR = n; renderer.setPixelRatio(n); if (composer) composer.setPixelRatio(n); resize(); }
}
function renderFrame(dt) {
  renderer.shadowMap.autoUpdate = (frameN & 1) === 0 || (G.player && G.player.car && Math.abs(G.player.car.speed) < 3);
  if (dt > 0) adapt(dt);
  if (gtao) gtao.enabled = !!G.set.ao;
  if (!composer || !G.set.fx) { renderer.render(scene, camera); return; }
  const u = grade.uniforms; u.time.value = (u.time.value + dt) % 100; u.night.value = night; u.aspect.value = camera.aspect;
  const car = G.player && G.player.car; u.speed.value += ((car ? clamp((Math.abs(car.speed || 0) - 22) / 34, 0, 1) : 0) - u.speed.value) * Math.min(1, dt * 4);
  bloom.strength = 0.28 + night * 0.4;
  composer.render(dt);
}

/* ---------------- boot ---------------- */
function placeStart() {
  CHARS.forEach((def, i) => {
    const c = G.chars[i], [bi, bj, side, key, color] = def.home, cx = blockC(bi), cz = blockC(bj);
    let px, pz, vx, vz, vh;
    if (side === 'e') { px = cx + 31.5; pz = cz + 6; vx = cx + 38 + 2; vz = cz + 12; vh = Math.PI; }
    else if (side === 'n') { px = cx + 6; pz = cz - 31.5; vx = cx + 12; vz = cz - 38 - 2; vh = Math.PI / 2; }
    else { px = cx - 6; pz = cz + 31.5; vx = cx - 12; vz = cz + 38 + 2; vh = -Math.PI / 2; }
    c.pos.set(px, 0.1, pz); c.heading = vh; c.human.position.copy(c.pos);
    const v = new Vehicle(key, color, side === 'e' ? cx + 38 - 4 : vx, side === 'e' ? cz + 12 : side === 'n' ? cz - 38 - 4 : cz + 38 + 4, side === 'e' ? 0 : side === 'n' ? Math.PI / 2 : -Math.PI / 2);
    if (side === 'e') { v.pos.set(nodePos(5) - 4.2, 0, cz + 14); v.heading = 0; }
    else if (side === 'n') { v.pos.set(cx + 14, 0, nodePos(1) + 4.2 - 76 + 76 - 0); v.pos.z = blockC(bj) - 38 + 4.2; v.heading = Math.PI / 2; v.pos.x = cx + 14; }
    else { v.pos.set(cx - 14, 0, blockC(bj) + 38 - 4.2); v.heading = -Math.PI / 2; }
    v.model.position.copy(v.pos); G.vehicles.push(v);
  });
}
async function boot() {
  const setP = () => {};
  world = await createWorld(scene, (f, t) => setP(f * 0.85, t));
  mapBase = document.createElement('canvas'); mapBase.width = mapBase.height = 2048; world.drawMapBase(mapBase, 2048);
  G.chars = CHARS.map(makeChar); G.cur = 0; G.player = G.chars[0]; setP(0.88, 'Casting characters');
  placeStart(); setWeapon(1);
  for (let i = 0; i < 30; i++) spawnTraffic(true, false); for (let i = 0; i < 6; i++) { const v = spawnTraffic(true, true); if (v) { v.mode = 'traffic'; } }
  for (let i = 0; i < 60; i++) spawnPed(true);
  setP(0.95, 'Scattering cash');
  for (let i = 0; i < 50; i++) { const bi = (Math.random() * NB) | 0, bj = (Math.random() * NB) | 0, n = { bi, bj, sx: pick([-1, 1]), sz: pick([-1, 1]) }, [x, z] = pedNodePos(n); addPickup(pick(['cash', 'cash', 'cash', 'health', 'armor', 'ammo']), x + rand(-3, 3), z + rand(-3, 3)); }
  focus.copy(G.player.pos); camera.position.set(G.player.pos.x, 5, G.player.pos.z - 8); applyTime();
  for (const v of G.vehicles) v.update(0.016);
  envHour = -99; applyTime(); initPost(); renderer.compile(scene, camera); renderFrame(0.016);
  setP(1, 'Ready');
  G.ready = true; G.clock = new THREE.Clock();
  if (G.vidDone || G.devSkip) finishLoading();
}
function finishLoading() {
  if (G.state !== 'loading') return; const L = $('#loading'); L.classList.add('fade'); const v = $('#loadvid'); try { v.pause(); } catch (e) {}
  G.state = 'play'; $('#hud').classList.remove('hidden'); G.clock.getDelta(); setWeapon(1);
  setTimeout(() => { L.classList.add('hidden'); }, 950); notify('Welcome to Santa Vista'); showArea(districtAt(G.player.pos.x, G.player.pos.z)); sound.blip(600, 1000);
  setTimeout(() => notify('Hold Q to switch character · F to enter a car'), 1200);
  G.camYaw = G.player.heading; camInit = false;
}
{
  // the loading video plays immediately with nothing else on screen; the game starts when it ends
  G.state = 'loading';
  const vid = $('#loadvid'); vid.currentTime = 0; vid.volume = 0.9;
  const done = () => { G.vidDone = true; if (G.ready) finishLoading(); };
  vid.addEventListener('ended', done); vid.addEventListener('error', done);
  const unlock = () => { try { sound.init(); if (sound.ctx && sound.ctx.state === 'suspended') sound.ctx.resume(); } catch (e) {} if (vid.muted && !vid.ended) { vid.muted = false; vid.volume = 0.9; } if (G.state === 'play' || vid.ended) { removeEventListener('pointerdown', unlock); removeEventListener('keydown', unlock); } };
  addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);
  const pr = vid.play(); const go = () => { G.devSkip = location.hash === '#dev'; setTimeout(boot, 250); };
  if (pr) pr.then(go).catch(() => { vid.muted = true; vid.play().then(go).catch(() => { done(); go(); }); }); else go();
}
requestAnimationFrame(frame);

/* settings + pause UI */
document.querySelectorAll('#pause nav [data-tab]').forEach((b) => b.addEventListener('click', () => { document.querySelectorAll('#pause nav [data-tab]').forEach((x) => x.classList.toggle('on', x === b)); document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('hidden', t.id !== 'tab-' + b.dataset.tab)); if (b.dataset.tab === 'map') drawBigMap(); if (b.dataset.tab === 'stats') updateStats(); }));
$('#resume').addEventListener('click', togglePause);
$('#bigmap').addEventListener('click', (e) => { const r = e.target.getBoundingClientRect(), x = (e.clientX - r.left) / r.width * 800 - 400, z = (e.clientY - r.top) / r.height * 800 - 400; if (G.waypoint && Math.hypot(G.waypoint.x - x, G.waypoint.z - z) < 14) { G.waypoint = null; } else { G.waypoint = { x: clamp(x, -BOUND, BOUND), z: clamp(z, -BOUND, BOUND) }; notify('Waypoint set'); } drawBigMap(); });
const bind = (id, fn) => $(id).addEventListener('input', (e) => fn(e.target.type === 'checkbox' ? e.target.checked : +e.target.value));
bind('#s-sfx', (v) => sound.setVol(v, sound.musicVol)); bind('#s-music', (v) => sound.setVol(sound.sfxVol, v));
bind('#s-fov', (v) => (G.set.fov = v)); bind('#s-zoom', (v) => (G.set.zoom = v)); bind('#s-day', (v) => (G.set.day = v));
bind('#s-ao', (v) => { G.set.ao = v; });
bind('#s-fx', (v) => { G.set.fx = v; });
bind('#s-shadow', (v) => { G.set.shadow = v; sun.castShadow = v; renderer.shadowMap.needsUpdate = true; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); });
