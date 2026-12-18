import * as THREE from 'three';

/* Procedural PBR texture toolkit: colour, normal and ORM (G = roughness, B = metalness) maps drawn on canvases. */
const cv = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const rnd = (a, b) => a + Math.random() * (b - a);

/* seamless-ish fbm noise painted into an existing canvas context (grayscale, alpha-blended octaves) */
export function fbm(ctx, w, h, { octaves = 5, base = 8, contrast = 1, bright = 0.5, alpha = 1 } = {}) {
  const out = cv(w, h), o = out.getContext('2d');
  o.fillStyle = `rgb(${bright * 255},${bright * 255},${bright * 255})`; o.fillRect(0, 0, w, h);
  for (let i = 0; i < octaves; i++) {
    const s = base * 2 ** i, n = cv(s, s), nx = n.getContext('2d'), id = nx.createImageData(s, s);
    for (let p = 0; p < s * s; p++) { const v = (Math.random() - 0.5) * 255 * contrast / (i + 1) * 0.9 + 128; id.data[p * 4] = id.data[p * 4 + 1] = id.data[p * 4 + 2] = v; id.data[p * 4 + 3] = 255; }
    nx.putImageData(id, 0, 0);
    o.globalAlpha = 0.5; o.globalCompositeOperation = 'overlay'; o.imageSmoothingEnabled = true; o.drawImage(n, 0, 0, w, h);
  }
  o.globalAlpha = 1; o.globalCompositeOperation = 'source-over';
  ctx.save(); ctx.globalAlpha = alpha; ctx.drawImage(out, 0, 0); ctx.restore();
}

export function normalFromHeight(hc, strength = 2) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = cv(w, h), o = out.getContext('2d'), id = o.createImageData(w, h);
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y - 1) + 2 * H(x + 1, y) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x - 1, y) + H(x - 1, y + 1));
    const dy = (H(x - 1, y + 1) + 2 * H(x, y + 1) + H(x + 1, y + 1)) - (H(x - 1, y - 1) + 2 * H(x, y - 1) + H(x + 1, y - 1));
    let nx = -dx * strength, ny = dy * strength, nz = 1; const l = Math.hypot(nx, ny, nz); nx /= l; ny /= l; nz /= l;
    const i = (y * w + x) * 4; id.data[i] = (nx * 0.5 + 0.5) * 255; id.data[i + 1] = (ny * 0.5 + 0.5) * 255; id.data[i + 2] = (nz * 0.5 + 0.5) * 255; id.data[i + 3] = 255;
  }
  o.putImageData(id, 0, 0); return out;
}

const tex = (c, { srgb = false, repeat, aniso = 8, wrap = true } = {}) => {
  const t = new THREE.CanvasTexture(c); if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (repeat) t.repeat.set(repeat[0], repeat[1]); return t;
};
const set = (map, normal, orm, repeat) => { for (const t of [map, normal, orm]) if (t && repeat) t.repeat.set(repeat[0], repeat[1]); return { map, normalMap: normal, orm }; };

/* ---------- asphalt road (16 m x 32 m tile at 32 px / m) ---------- */
export function asphaltSet(marked = true, w = 512, h = 1024) {
  const c = cv(w, h), x = c.getContext('2d'), hc = cv(w, h), hx = hc.getContext('2d'), oc = cv(w, h), ox = oc.getContext('2d');
  x.fillStyle = '#3b3d41'; x.fillRect(0, 0, w, h); fbm(x, w, h, { octaves: 6, base: 8, contrast: 1.4, alpha: 0.55 });
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, w, h); fbm(hx, w, h, { octaves: 6, base: 16, contrast: 1.6, alpha: 0.9 });
  ox.fillStyle = 'rgb(255,215,0)'; ox.fillRect(0, 0, w, h);
  // aggregate grain
  for (let i = 0; i < 9000; i++) { const v = (Math.random() * 60) | 0, px = Math.random() * w, py = Math.random() * h; x.fillStyle = `rgba(${90 + v},${90 + v},${95 + v},.35)`; x.fillRect(px, py, 1.5, 1.5); hx.fillStyle = `rgba(255,255,255,.25)`; hx.fillRect(px, py, 1.5, 1.5); }
  // tyre wear: polished darker lanes (lower roughness), oil drips
  const lanes = marked ? [128, 384] : [128, 256, 384];
  for (const lx of lanes) for (const off of [-46, 46]) {
    const g = x.createLinearGradient(lx + off - 26, 0, lx + off + 26, 0); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(.5, 'rgba(10,10,12,.34)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(lx + off - 26, 0, 52, h);
    const g2 = ox.createLinearGradient(lx + off - 26, 0, lx + off + 26, 0); g2.addColorStop(0, 'rgba(0,0,0,0)'); g2.addColorStop(.5, 'rgba(0,150,0,.5)'); g2.addColorStop(1, 'rgba(0,0,0,0)'); ox.fillStyle = g2; ox.fillRect(lx + off - 26, 0, 52, h);
  }
  for (let i = 0; i < 26; i++) { const px = rnd(0, w), py = rnd(0, h), r = rnd(6, 22); const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(8,8,10,.55)'); g.addColorStop(1, 'rgba(8,8,10,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); ox.fillStyle = 'rgba(0,120,0,.45)'; ox.beginPath(); ox.arc(px, py, r * 0.7, 0, 7); ox.fill(); }
  // patches & cracks
  for (let i = 0; i < 9; i++) { const px = rnd(0, w - 80), py = rnd(0, h - 80), pw = rnd(30, 90), ph = rnd(30, 100); x.fillStyle = `rgba(${20 + Math.random() * 14},${20 + Math.random() * 14},${24 + Math.random() * 14},.55)`; x.fillRect(px, py, pw, ph); hx.fillStyle = 'rgba(150,150,150,.4)'; hx.fillRect(px, py, pw, ph); }
  for (let i = 0; i < 24; i++) {
    let px = rnd(0, w), py = rnd(0, h); x.strokeStyle = 'rgba(8,8,10,.8)'; hx.strokeStyle = 'rgba(0,0,0,.9)'; x.lineWidth = hx.lineWidth = rnd(.8, 1.8); x.beginPath(); hx.beginPath(); x.moveTo(px, py); hx.moveTo(px, py);
    for (let k = 0; k < 12; k++) { px += rnd(-14, 14); py += rnd(6, 22); x.lineTo(px, py); hx.lineTo(px, py); } x.stroke(); hx.stroke();
  }
  if (marked) {
    const paint = (px, py, pw, ph, col, wear = 0.8) => {
      x.fillStyle = col; x.fillRect(px, py, pw, ph); hx.fillStyle = 'rgba(190,190,190,1)'; hx.fillRect(px, py, pw, ph); ox.fillStyle = 'rgb(255,130,0)'; ox.fillRect(px, py, pw, ph);
      for (let i = 0; i < pw * ph * 0.05; i++) { const qx = px + Math.random() * pw, qy = py + Math.random() * ph; x.fillStyle = `rgba(55,55,58,${wear * Math.random() * 0.8})`; x.fillRect(qx, qy, 2, 2); }
    };
    paint(246, 0, 6, h, '#d9a824'); paint(260, 0, 6, h, '#d9a824');
    for (const lx of [136, 376]) for (let y = 0; y < h; y += 256) paint(lx - 3, y, 6, 128, '#dedede');
    paint(14, 0, 6, h, '#dcdcdc'); paint(492, 0, 6, h, '#dcdcdc');
  }
  const map = tex(c, { srgb: true }), normal = tex(normalFromHeight(hc, 2.6)), orm = tex(oc);
  return { map, normalMap: normal, orm };
}

/* ---------- concrete pavers (sidewalk, 3 m tiles) ---------- */
export function paverSet(repeat) {
  const S = 512, c = cv(S), x = c.getContext('2d'), hc = cv(S), hx = hc.getContext('2d'), oc = cv(S), ox = oc.getContext('2d');
  x.fillStyle = '#a7a49b'; x.fillRect(0, 0, S, S); fbm(x, S, S, { octaves: 6, base: 8, contrast: 1.3, alpha: 0.5 });
  hx.fillStyle = '#9a9a9a'; hx.fillRect(0, 0, S, S); fbm(hx, S, S, { octaves: 5, base: 16, contrast: 1, alpha: 0.5 });
  ox.fillStyle = 'rgb(255,225,0)'; ox.fillRect(0, 0, S, S);
  const n = 4, t = S / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const v = rnd(-14, 14); x.fillStyle = `rgba(${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${v > 0 ? 255 : 0},${Math.abs(v) / 80})`; x.fillRect(i * t, j * t, t, t);
  }
  x.strokeStyle = 'rgba(30,30,28,.75)'; hx.strokeStyle = '#000'; x.lineWidth = hx.lineWidth = 3;
  for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * t, 0); x.lineTo(i * t, S); x.stroke(); x.beginPath(); x.moveTo(0, i * t); x.lineTo(S, i * t); x.stroke(); hx.beginPath(); hx.moveTo(i * t, 0); hx.lineTo(i * t, S); hx.stroke(); hx.beginPath(); hx.moveTo(0, i * t); hx.lineTo(S, i * t); hx.stroke(); }
  for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(40,36,30,.35)'; const px = rnd(0, S), py = rnd(0, S), r = rnd(2, 7); x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); } // gum
  for (let i = 0; i < 6; i++) { const px = rnd(0, S), py = rnd(0, S), r = rnd(20, 50), g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(30,28,24,.28)'); g.addColorStop(1, 'rgba(30,28,24,0)'); x.fillStyle = g; x.beginPath(); x.arc(px, py, r, 0, 7); x.fill(); }
  return set(tex(c, { srgb: true }), tex(normalFromHeight(hc, 2.2)), tex(oc), repeat);
}

/* ---------- grass ---------- */
export function grassSet(repeat) {
  const S = 512, c = cv(S), x = c.getContext('2d'), hc = cv(S), hx = hc.getContext('2d');
  x.fillStyle = '#486f33'; x.fillRect(0, 0, S, S); fbm(x, S, S, { octaves: 6, base: 8, contrast: 1.6, alpha: 0.75 });
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, S, S); fbm(hx, S, S, { octaves: 6, base: 32, contrast: 2, alpha: 1 });
  for (let i = 0; i < 18000; i++) { const px = Math.random() * S, py = Math.random() * S, g = (Math.random() * 60) | 0; x.strokeStyle = `rgba(${50 + g},${95 + g},${35 + g * 0.4},.55)`; x.lineWidth = 1; x.beginPath(); x.moveTo(px, py); x.lineTo(px + rnd(-2, 2), py - rnd(3, 8)); x.stroke(); hx.strokeStyle = 'rgba(255,255,255,.35)'; hx.beginPath(); hx.moveTo(px, py); hx.lineTo(px, py - 5); hx.stroke(); }
  for (let i = 0; i < 300; i++) { x.fillStyle = Math.random() < 0.5 ? 'rgba(235,230,200,.7)' : 'rgba(220,200,70,.7)'; x.fillRect(Math.random() * S, Math.random() * S, 2, 2); }
  return set(tex(c, { srgb: true }), tex(normalFromHeight(hc, 3.4)), null, repeat);
}

/* ---------- facades (one tile = 16 m, 8 columns x 4 floors) ---------- */
export function facadeSet(style = 'concrete') {
  const S = 1024, cols = 8, rows = 4, cw = S / cols, rh = S / rows;
  const c = cv(S), x = c.getContext('2d'), hc = cv(S), hx = hc.getContext('2d'), oc = cv(S), ox = oc.getContext('2d'), ec = cv(S), ex = ec.getContext('2d');
  ex.fillStyle = '#000'; ex.fillRect(0, 0, S, S);
  const skyG = (px, py, w, h, dark = 0) => { const g = x.createLinearGradient(px, py, px + w * 0.6, py + h); g.addColorStop(0, `rgb(${185 - dark},${215 - dark},${240 - dark})`); g.addColorStop(0.45, `rgb(${110 - dark / 2},${145 - dark / 2},${180 - dark / 2})`); g.addColorStop(1, `rgb(${46},${62},${84})`); return g; };
  if (style === 'concrete') {
    x.fillStyle = '#ece8df'; x.fillRect(0, 0, S, S); fbm(x, S, S, { octaves: 6, base: 8, contrast: 1.2, alpha: 0.5 });
    hx.fillStyle = '#9a9a9a'; hx.fillRect(0, 0, S, S); fbm(hx, S, S, { octaves: 6, base: 16, contrast: 1, alpha: 0.5 });
    ox.fillStyle = 'rgb(255,235,0)'; ox.fillRect(0, 0, S, S);
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) {
      const px = q * cw + cw * 0.16, py = r * rh + rh * 0.2, w = cw * 0.68, h = rh * 0.58;
      // stains running down from sill
      const sg = x.createLinearGradient(0, py + h, 0, py + h + rh * 0.4); sg.addColorStop(0, 'rgba(60,55,48,.28)'); sg.addColorStop(1, 'rgba(60,55,48,0)'); x.fillStyle = sg; x.fillRect(px - 2, py + h, w + 4, rh * 0.4);
      // recess + frame
      hx.fillStyle = '#d0d0d0'; hx.fillRect(px - 6, py - 6, w + 12, h + 12); hx.fillStyle = '#1c1c1c'; hx.fillRect(px, py, w, h);
      x.fillStyle = '#d8d4cb'; x.fillRect(px - 6, py - 6, w + 12, h + 12);
      x.fillStyle = '#26282c'; x.fillRect(px - 2, py - 2, w + 4, h + 4);
      x.fillStyle = skyG(px, py, w, h, Math.random() * 25); x.fillRect(px, py, w, h);
      const k = Math.random();
      if (k < 0.3) { x.fillStyle = 'rgba(210,205,190,.55)'; for (let b = 0; b < h; b += 6) x.fillRect(px, py + b, w, 3); } // blinds
      else if (k < 0.42) { x.fillStyle = 'rgba(180,70,60,.5)'; x.fillRect(px, py, w * 0.35, h); x.fillRect(px + w * 0.65, py, w * 0.35, h); } // curtains
      x.fillStyle = 'rgba(255,255,255,.14)'; x.beginPath(); x.moveTo(px, py + h * 0.8); x.lineTo(px + w * 0.5, py); x.lineTo(px + w * 0.75, py); x.lineTo(px, py + h); x.fill();
      x.fillStyle = '#202226'; x.fillRect(px + w / 2 - 2, py, 4, h); x.fillRect(px, py + h * 0.38, w, 3);
      hx.fillStyle = '#e8e8e8'; hx.fillRect(px + w / 2 - 2, py, 4, h);
      // sill
      x.fillStyle = '#bdb9af'; x.fillRect(px - 10, py + h + 6, w + 20, 7); hx.fillStyle = '#fff'; hx.fillRect(px - 10, py + h + 6, w + 20, 7);
      // roughness: glass smooth + metallic
      ox.fillStyle = 'rgb(255,22,150)'; ox.fillRect(px, py, w, h); ox.fillStyle = 'rgb(255,120,200)'; ox.fillRect(px + w / 2 - 2, py, 4, h);
      if (Math.random() < 0.3) { const gg = ex.createLinearGradient(px, py, px, py + h); const tv = Math.random() < 0.18; gg.addColorStop(0, tv ? '#7fb3ff' : '#ffe2a0'); gg.addColorStop(1, tv ? '#3a5fd0' : '#ff9d40'); ex.fillStyle = gg; ex.fillRect(px, py, w, h); }
    }
    // floor slabs
    for (let r = 0; r < rows; r++) { x.fillStyle = 'rgba(70,66,58,.4)'; x.fillRect(0, r * rh, S, 4); hx.fillStyle = '#fff'; hx.fillRect(0, r * rh + 4, S, 8); }
  } else {
    x.fillStyle = '#2c3541'; x.fillRect(0, 0, S, S);
    hx.fillStyle = '#808080'; hx.fillRect(0, 0, S, S);
    ox.fillStyle = 'rgb(255,12,235)'; ox.fillRect(0, 0, S, S);
    const gr = 2, gh = rh / gr;
    for (let r = 0; r < rows; r++) for (let q = 0; q < cols; q++) for (let k = 0; k < gr; k++) {
      const px = q * cw, py = r * rh + k * gh, spandrel = k === gr - 1;
      if (spandrel) { x.fillStyle = '#2b3036'; x.fillRect(px, py + gh * 0.35, cw, gh * 0.65); ox.fillStyle = 'rgb(255,70,255)'; ox.fillRect(px, py + gh * 0.35, cw, gh * 0.65); }
      const gy = py, gH = spandrel ? gh * 0.35 : gh;
      x.fillStyle = skyG(px, gy, cw, gH, Math.random() * 40); x.fillRect(px + 3, gy + 3, cw - 6, gH - 6);
      if (Math.random() < 0.18) { x.fillStyle = 'rgba(240,240,240,.18)'; x.fillRect(px + 3, gy + 3, cw - 6, gH * 0.4); }
      x.fillStyle = 'rgba(255,255,255,.12)'; x.beginPath(); x.moveTo(px + 3, gy + gH); x.lineTo(px + cw * 0.5, gy); x.lineTo(px + cw * 0.78, gy); x.lineTo(px + 3, gy + gH * 1.3); x.fill();
      hx.fillStyle = '#505050'; hx.fillRect(px + 3, gy + 3, cw - 6, gH - 6);
      if (Math.random() < 0.28) { const gg = ex.createLinearGradient(px, py, px, py + gh); gg.addColorStop(0, '#fff0c8'); gg.addColorStop(1, '#ffc060'); ex.fillStyle = gg; ex.fillRect(px + 3, gy + 3, cw - 6, gH - 6); }
    }
    x.fillStyle = '#3a4350'; for (let q = 0; q <= cols; q++) x.fillRect(q * cw - 3, 0, 6, S); for (let r = 0; r <= rows * gr; r++) x.fillRect(0, r * gh - 2, S, 4);
    ox.fillStyle = 'rgb(255,60,255)'; for (let q = 0; q <= cols; q++) ox.fillRect(q * cw - 3, 0, 6, S);
    hx.fillStyle = '#fff'; for (let q = 0; q <= cols; q++) hx.fillRect(q * cw - 3, 0, 6, S);
  }
  const map = tex(c, { srgb: true }), emi = tex(ec, { srgb: true }), orm = tex(oc), nrm = tex(normalFromHeight(hc, 3));
  return { map, normalMap: nrm, orm, emissiveMap: emi };
}

/* ---------- roof shingles / tar ---------- */
export function roofSet(col, shingle = true) {
  const S = 256, c = cv(S), x = c.getContext('2d'), hc = cv(S), hx = hc.getContext('2d');
  x.fillStyle = col; x.fillRect(0, 0, S, S); fbm(x, S, S, { octaves: 5, base: 8, contrast: 1.4, alpha: 0.5 });
  hx.fillStyle = '#707070'; hx.fillRect(0, 0, S, S);
  if (shingle) for (let r = 0; r < 16; r++) for (let q = -1; q < 8; q++) {
    const px = q * 32 + (r % 2) * 16, py = r * 16; x.fillStyle = `rgba(0,0,0,${Math.random() * 0.2})`; x.fillRect(px, py, 32, 16); x.strokeStyle = 'rgba(0,0,0,.45)'; x.strokeRect(px, py, 32, 16); hx.fillStyle = `rgba(255,255,255,${0.35 + Math.random() * 0.3})`; hx.fillRect(px + 1, py + 1, 30, 12);
  }
  return { map: tex(c, { srgb: true }), normalMap: tex(normalFromHeight(hc, 3)) };
}

/* ---------- bark / generic noise normal ---------- */
export function barkSet() {
  const w = 128, h = 256, c = cv(w, h), x = c.getContext('2d'), hc = cv(w, h), hx = hc.getContext('2d');
  x.fillStyle = '#6a5640'; x.fillRect(0, 0, w, h); fbm(x, w, h, { octaves: 5, base: 4, contrast: 1.6, alpha: 0.6 });
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, w, h);
  for (let i = 0; i < 18; i++) { const py = i * (h / 18); hx.fillStyle = 'rgba(0,0,0,.7)'; hx.fillRect(0, py, w, 3); x.fillStyle = 'rgba(30,22,14,.55)'; x.fillRect(0, py, w, 3); for (let k = 0; k < 10; k++) { hx.fillStyle = 'rgba(0,0,0,.35)'; hx.fillRect(Math.random() * w, py, 2, h / 18); } }
  return { map: tex(c, { srgb: true }), normalMap: tex(normalFromHeight(hc, 3)) };
}
export function foliageSet() {
  const S = 256, c = cv(S), x = c.getContext('2d'), hc = cv(S), hx = hc.getContext('2d');
  x.fillStyle = '#4d7f38'; x.fillRect(0, 0, S, S); fbm(x, S, S, { octaves: 5, base: 8, contrast: 1.8, alpha: 0.8 });
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, S, S);
  for (let i = 0; i < 2600; i++) { const px = Math.random() * S, py = Math.random() * S, a = Math.random() * 6.28, l = rnd(5, 11); const g = (Math.random() * 60) | 0; x.strokeStyle = `rgba(${40 + g},${95 + g},${30 + g / 2},.8)`; x.lineWidth = 3; x.beginPath(); x.moveTo(px, py); x.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); x.stroke(); hx.strokeStyle = `rgba(${Math.random() * 255 | 0},${200},${200},.7)`; hx.lineWidth = 3; hx.beginPath(); hx.moveTo(px, py); hx.lineTo(px + Math.cos(a) * l, py + Math.sin(a) * l); hx.stroke(); }
  return { map: tex(c, { srgb: true }), normalMap: tex(normalFromHeight(hc, 4)) };
}
export function frondTexture() {
  const w = 128, h = 256, c = cv(w, h), x = c.getContext('2d');
  x.clearRect(0, 0, w, h);
  x.strokeStyle = '#6d8a3a'; x.lineWidth = 5; x.beginPath(); x.moveTo(w / 2, h); x.lineTo(w / 2, 0); x.stroke();
  for (let i = 0; i < 46; i++) {
    const y = h - 6 - i * (h - 12) / 46, len = (w / 2 - 3) * Math.sin(Math.PI * Math.min(1, (i + 3) / 48)) ** 0.7;
    for (const s of [-1, 1]) {
      const g = (Math.random() * 40) | 0; x.strokeStyle = `rgb(${52 + g},${112 + g},${36 + g / 2})`; x.lineWidth = 4;
      x.beginPath(); x.moveTo(w / 2, y); x.quadraticCurveTo(w / 2 + s * len * 0.6, y - 6, w / 2 + s * len, y + 12 + len * 0.25); x.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

/* ---------- water ---------- */
export function waterNormal() {
  const S = 512, hc = cv(S), hx = hc.getContext('2d');
  hx.fillStyle = '#808080'; hx.fillRect(0, 0, S, S); fbm(hx, S, S, { octaves: 6, base: 4, contrast: 2.2, alpha: 1 });
  const t = tex(normalFromHeight(hc, 5), { aniso: 8 }); return t;
}

/* ---------- soft light pool (additive) ---------- */
export function glowTexture(inner = 'rgba(255,214,150,1)', size = 128) {
  const c = cv(size), x = c.getContext('2d'), g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner); g.addColorStop(0.35, inner.replace(/[\d.]+\)$/, '0.35)')); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function beamTexture() {
  const w = 128, h = 256, c = cv(w, h), x = c.getContext('2d'), g = x.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0, 'rgba(255,245,215,.95)'); g.addColorStop(0.5, 'rgba(255,240,200,.35)'); g.addColorStop(1, 'rgba(255,240,200,0)'); x.fillStyle = g;
  x.beginPath(); x.moveTo(w * 0.42, h); x.lineTo(w * 0.04, 0); x.lineTo(w * 0.96, 0); x.lineTo(w * 0.58, h); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export function fabricNormal() {
  const S = 128, hc = cv(S), hx = hc.getContext('2d'); hx.fillStyle = '#808080'; hx.fillRect(0, 0, S, S);
  for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) { hx.fillStyle = ((x + y) / 2) % 2 ? '#9a9a9a' : '#6a6a6a'; hx.fillRect(x, y, 2, 2); }
  fbm(hx, S, S, { octaves: 3, base: 8, contrast: 1, alpha: 0.4 });
  const t = tex(normalFromHeight(hc, 1.5), { aniso: 4 }); t.repeat.set(3, 3); return t;
}
