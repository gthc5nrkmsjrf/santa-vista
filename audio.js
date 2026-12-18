// Procedural audio: engine, gunshots, horn, explosions, sirens and three synthesized radio stations.
export class Sound {
  constructor() { this.ctx = null; this.sfxVol = 0.7; this.musicVol = 0.5; this.station = 0; this.step = 0; this.next = 0; }
  init() {
    if (this.ctx) return;
    const C = window.AudioContext || window.webkitAudioContext; if (!C) return;
    const c = (this.ctx = new C());
    this.sfx = c.createGain(); this.sfx.connect(c.destination);
    this.music = c.createGain(); this.music.connect(c.destination);
    this.setVol(this.sfxVol, this.musicVol);
    const buf = c.createBuffer(1, c.sampleRate, c.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.noise = buf;
    // engine
    this.eg = c.createGain(); this.eg.gain.value = 0;
    this.eo1 = c.createOscillator(); this.eo1.type = 'sawtooth';
    this.eo2 = c.createOscillator(); this.eo2.type = 'square';
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500;
    this.elp = lp;
    this.eo1.connect(lp); this.eo2.connect(lp); lp.connect(this.eg); this.eg.connect(this.sfx);
    this.eo1.start(); this.eo2.start();
    // siren
    this.sg = c.createGain(); this.sg.gain.value = 0; this.so = c.createOscillator(); this.so.type = 'triangle'; this.so.connect(this.sg); this.sg.connect(this.sfx); this.so.start();
    setInterval(() => this.schedule(), 40);
  }
  setVol(s, m) { this.sfxVol = s; this.musicVol = m; if (this.ctx) { this.sfx.gain.value = s; this.music.gain.value = m * 0.6; } }
  engine(on, speedRatio, throttle) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.eg.gain.setTargetAtTime(on ? 0.05 + throttle * 0.05 : 0, t, 0.08);
    const f = 38 + speedRatio * 110 + throttle * 20;
    this.eo1.frequency.setTargetAtTime(f, t, 0.05); this.eo2.frequency.setTargetAtTime(f * 0.5, t, 0.05);
    this.elp.frequency.setTargetAtTime(300 + speedRatio * 700 + throttle * 300, t, 0.05);
  }
  siren(level) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.sg.gain.setTargetAtTime(level * 0.04, t, 0.2);
    this.so.frequency.setValueAtTime(700 + 350 * Math.sin(t * 6), t);
  }
  burst(dur, freq, q, vol, type = 'bandpass', delay = 0) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime + delay;
    const s = c.createBufferSource(); s.buffer = this.noise;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f); f.connect(g); g.connect(this.sfx); s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }
  shot(kind) {
    const k = { pistol: [0.18, 1800, 0.8, 0.5], smg: [0.12, 2200, 0.8, 0.4], shotgun: [0.4, 900, 0.6, 0.9], rifle: [0.2, 1400, 0.7, 0.6], sniper: [0.6, 600, 0.5, 1], fists: [0.08, 300, 1, 0.3] }[kind] || [0.15, 1500, 1, 0.5];
    this.burst(k[0], k[1], k[2], k[3]); this.burst(k[0] * 1.6, 200, 0.5, k[3] * 0.6, 'lowpass');
  }
  boom() { this.burst(1.6, 160, 0.4, 1.2, 'lowpass'); this.burst(0.5, 800, 0.5, 0.6); }
  hit() { this.burst(0.08, 500, 1, 0.5, 'lowpass'); }
  crash(v) { this.burst(0.25, 400, 0.7, Math.min(1, v / 20), 'lowpass'); }
  horn() {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime;
    for (const f of [392, 494]) { const o = c.createOscillator(), g = c.createGain(); o.type = 'square'; o.frequency.value = f; g.gain.setValueAtTime(0.06, t); g.gain.setValueAtTime(0.06, t + 0.4); g.gain.linearRampToValueAtTime(0, t + 0.5); o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.55); }
  }
  blip(f = 880, f2 = 1320) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.setValueAtTime(f2, t + 0.07); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    o.connect(g); g.connect(this.sfx); o.start(t); o.stop(t + 0.22);
  }
  /* ---- radio ---- */
  static STATIONS = [
    { name: 'Radio Off' },
    { name: 'Neon Drive FM', bpm: 108, wave: 'sawtooth', root: [45, 41, 43, 40], bass: '1.1.1.1.1.1.1.1.', arp: [0, 7, 12, 7, 15, 12, 7, 3], kick: '1...1...1...1...', snare: '....1.......1...', hat: '..1...1...1...1.', minor: true },
    { name: 'Low Tide FM', bpm: 86, wave: 'triangle', root: [38, 38, 43, 41], bass: '1..1..1...1..1..', arp: [0, 12, 7, 12, 0, 12, 10, 7], kick: '1..1..1...1...1.', snare: '....1.......1..1', hat: '1.1.1.1.1.1.1.11', minor: true },
    { name: 'Sunset Cove FM', bpm: 122, wave: 'square', root: [48, 52, 45, 50], bass: '1.1.1.1.1.1.1.1.', arp: [0, 4, 7, 11, 12, 11, 7, 4], kick: '1...1...1...1...', snare: '....1.......1...', hat: '.1.1.1.1.1.1.1.1', minor: false },
  ];
  setStation(i) { this.station = i; this.step = 0; this.next = this.ctx ? this.ctx.currentTime + 0.1 : 0; }
  midi(n) { return 440 * Math.pow(2, (n - 69) / 12); }
  tone(f, t, dur, type, vol, lp) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), fl = c.createBiquadFilter();
    o.type = type; o.frequency.value = f; fl.type = 'lowpass'; fl.frequency.value = lp;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(fl); fl.connect(g); g.connect(this.music); o.start(t); o.stop(t + dur + 0.05);
  }
  drum(t, kind) {
    const c = this.ctx;
    if (kind === 'kick') { const o = c.createOscillator(), g = c.createGain(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.15); g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.25); o.connect(g); g.connect(this.music); o.start(t); o.stop(t + 0.3); return; }
    const s = c.createBufferSource(); s.buffer = this.noise; const f = c.createBiquadFilter(), g = c.createGain();
    f.type = kind === 'hat' ? 'highpass' : 'bandpass'; f.frequency.value = kind === 'hat' ? 7000 : 1800;
    const d = kind === 'hat' ? 0.05 : 0.16; g.gain.setValueAtTime(kind === 'hat' ? 0.25 : 0.55, t); g.gain.exponentialRampToValueAtTime(0.001, t + d);
    s.connect(f); f.connect(g); g.connect(this.music); s.start(t, Math.random()); s.stop(t + d + 0.05);
  }
  schedule() {
    if (!this.ctx || !this.station || !this.playing) return;
    const S = Sound.STATIONS[this.station], c = this.ctx, spb = 60 / S.bpm / 4;
    if (this.next < c.currentTime - 0.3) this.next = c.currentTime + 0.05;
    while (this.next < c.currentTime + 0.18) {
      const i = this.step % 16, bar = Math.floor(this.step / 16) % 4, t = this.next, root = S.root[bar];
      if (S.kick[i] === '1') this.drum(t, 'kick'); if (S.snare[i] === '1') this.drum(t, 'snare'); if (S.hat[i] === '1') this.drum(t, 'hat');
      if (S.bass[i] === '1') this.tone(this.midi(root - 12), t, spb * 1.7, 'sawtooth', 0.22, 380);
      if (i % 2 === 0) { const iv = S.arp[(i / 2) % 8] - (S.minor ? 0 : 0); this.tone(this.midi(root + 12 + iv), t, spb * 2.2, S.wave, 0.07, 2600); }
      if (i === 0) for (const iv of S.minor ? [0, 3, 7] : [0, 4, 7]) this.tone(this.midi(root + iv), t, spb * 14, 'triangle', 0.05, 1200);
      this.next += spb; this.step++;
    }
  }
}
