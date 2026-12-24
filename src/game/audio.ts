// Процедурный звук (Web Audio): спокойная музыка по зонам + мягкие эффекты.
export type Zone = "home" | "library" | "lab" | "gallery" | "play" | "final" | "house";

interface Theme {
  root: number; // MIDI
  scale: number[];
  chords: number[][]; // ступени аккордов (индексы шкалы)
  period: number; // секунд на аккорд
  wave: OscillatorType;
  cutoff: number;
  pluck: number; // вероятность щипка на аккорд
}
const MAJ = [0, 2, 4, 7, 9];
const MIN = [0, 3, 5, 7, 10];
const THEMES: Record<Zone, Theme> = {
  home: { root: 50, scale: MAJ, chords: [[0, 2, 3], [1, 3, 4], [0, 2, 4], [2, 3, 5]], period: 7, wave: "triangle", cutoff: 900, pluck: 0.8 },
  library: { root: 45, scale: MIN, chords: [[0, 2, 3], [1, 2, 4], [0, 3, 4], [2, 3, 5]], period: 8, wave: "sine", cutoff: 700, pluck: 0.6 },
  lab: { root: 52, scale: [0, 2, 4, 6, 9], chords: [[0, 2, 4], [1, 3, 4], [0, 3, 5]], period: 6.5, wave: "sine", cutoff: 1300, pluck: 0.9 },
  gallery: { root: 48, scale: [0, 2, 5, 7, 9], chords: [[0, 2, 4], [1, 3, 5], [0, 1, 3], [2, 4, 5]], period: 9, wave: "triangle", cutoff: 1100, pluck: 0.5 },
  play: { root: 55, scale: MAJ, chords: [[0, 1, 2], [2, 3, 4], [1, 3, 5], [0, 2, 4]], period: 5.5, wave: "triangle", cutoff: 1500, pluck: 1 },
  final: { root: 43, scale: MAJ, chords: [[0, 2, 4], [0, 3, 5]], period: 10, wave: "sine", cutoff: 800, pluck: 0.3 },
  house: { root: 53, scale: MAJ, chords: [[0, 2, 3], [1, 3, 4], [2, 3, 5], [0, 2, 4]], period: 8, wave: "triangle", cutoff: 1000, pluck: 0.7 },
};
const mtof = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

export class AudioSys {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicGain!: GainNode;
  private sfxGain!: GainNode;
  private verb!: ConvolverNode;
  private noiseBuf!: AudioBuffer;
  private bus: { zone: Zone; g: GainNode } | null = null;
  private nextChord = 0;
  private chordIdx = 0;
  private musicVol = 0.5;
  private sfxVol = 0.7;
  private swell: { stop: () => void } | null = null;

  /** Создаётся только после жеста пользователя. */
  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      const ctx = new AC();
      this.ctx = ctx;
      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 4;
      this.master.connect(comp).connect(ctx.destination);
      this.musicGain = ctx.createGain();
      this.sfxGain = ctx.createGain();
      this.musicGain.gain.value = this.musicVol * 0.5;
      this.sfxGain.gain.value = this.sfxVol;
      this.musicGain.connect(this.master);
      this.sfxGain.connect(this.master);
      // реверберация из затухающего шума
      const len = ctx.sampleRate * 2.6;
      const ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let c = 0; c < 2; c++) {
        const d = ir.getChannelData(c);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      this.verb = ctx.createConvolver();
      this.verb.buffer = ir;
      const vg = ctx.createGain();
      vg.gain.value = 0.55;
      this.verb.connect(vg).connect(this.musicGain);
      const nb = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const nd = nb.getChannelData(0);
      for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
      this.noiseBuf = nb;
      window.setInterval(() => this.tick(), 400);
    }
    if (this.ctx.state === "suspended") void this.ctx.resume();
  }

  setVolumes(music: number, sfx: number) {
    this.musicVol = music;
    this.sfxVol = sfx;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicGain.gain.setTargetAtTime(music * 0.5, t, 0.15);
    this.sfxGain.gain.setTargetAtTime(sfx, t, 0.1);
  }

  setZone(zone: Zone | null) {
    if (!this.ctx) {
      this.pendingZone = zone;
      return;
    }
    const ctx = this.ctx;
    const t = ctx.currentTime;
    if (this.bus && (zone === null || this.bus.zone !== zone)) {
      const old = this.bus.g;
      old.gain.cancelScheduledValues(t);
      old.gain.setValueAtTime(old.gain.value, t);
      old.gain.linearRampToValueAtTime(0, t + 4);
      setTimeout(() => old.disconnect(), 8000);
      this.bus = null;
    }
    if (zone && !this.bus) {
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(1, t + 4);
      g.connect(this.musicGain);
      g.connect(this.verb);
      this.bus = { zone, g };
      this.nextChord = 0;
      this.chordIdx = 0;
    }
  }
  private pendingZone: Zone | null = null;

  private tick() {
    const ctx = this.ctx;
    if (!ctx || !this.bus || ctx.state !== "running") return;
    if (this.pendingZone) {
      const z = this.pendingZone;
      this.pendingZone = null;
      this.setZone(z);
    }
    const th = THEMES[this.bus.zone];
    if (ctx.currentTime + 1 < this.nextChord) return;
    const start = Math.max(ctx.currentTime + 0.1, this.nextChord);
    this.nextChord = start + th.period;
    const chord = th.chords[this.chordIdx++ % th.chords.length];
    const bus = this.bus.g;
    const note = (deg: number, oct: number) => th.root + th.scale[deg % th.scale.length] + 12 * (oct + Math.floor(deg / th.scale.length));
    // мягкий пэд
    for (const deg of chord) {
      for (const det of [-5, 5]) {
        const o = ctx.createOscillator();
        o.type = th.wave;
        o.frequency.value = mtof(note(deg, 0) + 12);
        o.detune.value = det;
        const f = ctx.createBiquadFilter();
        f.type = "lowpass";
        f.frequency.value = th.cutoff;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0, start);
        g.gain.linearRampToValueAtTime(0.028, start + th.period * 0.35);
        g.gain.linearRampToValueAtTime(0, start + th.period * 1.15);
        o.connect(f).connect(g).connect(bus);
        o.start(start);
        o.stop(start + th.period * 1.2);
      }
    }
    // тихий бас
    {
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = mtof(note(chord[0], -1));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, start);
      g.gain.linearRampToValueAtTime(0.05, start + 1.5);
      g.gain.linearRampToValueAtTime(0, start + th.period * 1.1);
      o.connect(g).connect(bus);
      o.start(start);
      o.stop(start + th.period * 1.2);
    }
    // редкие щипки пентатоники
    const n = Math.random() < th.pluck ? 1 + Math.floor(Math.random() * 3) : 0;
    for (let i = 0; i < n; i++) {
      const at = start + 0.8 + Math.random() * (th.period - 1.5);
      const o = ctx.createOscillator();
      o.type = "sine";
      o.frequency.value = mtof(note(Math.floor(Math.random() * 7), 1));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(0.05, at + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0005, at + 2.2);
      o.connect(g).connect(bus);
      o.start(at);
      o.stop(at + 2.4);
    }
  }

  /* ---------------- эффекты ---------------- */
  private env(g: GainNode, t: number, peak: number, att: number, dec: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + att);
    g.gain.exponentialRampToValueAtTime(0.0001, t + att + dec);
  }
  private tone(type: OscillatorType, f0: number, f1: number, dur: number, peak: number, lp = 2400, delay = 0) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const f = ctx.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = lp;
    const g = ctx.createGain();
    this.env(g, t, peak, 0.01, dur);
    o.connect(f).connect(g).connect(this.sfxGain);
    o.start(t);
    o.stop(t + dur + 0.05);
  }
  private noise(dur: number, peak: number, type: BiquadFilterType, f0: number, f1: number, delay = 0, q = 1) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime + delay;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + Math.min(0.08, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.sfxGain);
    s.start(t);
    s.stop(t + dur + 0.05);
  }

  sfx(name: "pickup" | "release" | "door" | "lever" | "button" | "hint" | "solve" | "land" | "snap" | "ui" | "deny" | "light") {
    if (!this.ctx) return;
    switch (name) {
      case "pickup": // короткий мягкий подъём
        this.tone("sine", 300, 520, 0.11, 0.11, 1800);
        this.tone("triangle", 600, 900, 0.07, 0.03, 2200, 0.02);
        break;
      case "release":
        this.tone("sine", 260, 170, 0.13, 0.12, 900);
        this.noise(0.06, 0.03, "lowpass", 700, 300);
        break;
      case "door":
        this.noise(1.3, 0.07, "bandpass", 260, 140, 0, 0.8);
        this.tone("sine", 90, 60, 0.3, 0.06, 300);
        this.tone("sine", 110, 80, 0.25, 0.05, 300, 1.15);
        break;
      case "lever":
        this.noise(0.04, 0.12, "highpass", 1800, 1800, 0, 1);
        this.tone("square", 190, 120, 0.06, 0.025, 800);
        this.noise(0.05, 0.1, "highpass", 1500, 1500, 0.14, 1);
        break;
      case "button":
        this.noise(0.03, 0.1, "highpass", 2200, 2200, 0, 1);
        this.tone("sine", 240, 200, 0.07, 0.05, 700);
        break;
      case "hint":
        this.tone("sine", 660, 660, 0.5, 0.045, 1800);
        this.tone("sine", 880, 880, 0.6, 0.035, 1800, 0.12);
        break;
      case "solve":
        [523, 659, 784].forEach((f, i) => this.tone("sine", f, f, 0.9, 0.05, 2400, i * 0.11));
        break;
      case "land":
        this.noise(0.08, 0.05, "lowpass", 500, 200);
        break;
      case "snap":
        this.noise(0.03, 0.1, "bandpass", 1600, 1000, 0, 2);
        this.tone("triangle", 420, 380, 0.08, 0.05, 1500);
        break;
      case "ui":
        this.tone("sine", 520, 480, 0.05, 0.04, 1500);
        break;
      case "deny":
        this.tone("sine", 200, 160, 0.12, 0.05, 600);
        break;
      case "light":
        this.noise(0.025, 0.08, "highpass", 2500, 2500);
        break;
    }
  }

  /** Нарастающее «падение»: свист ветра и мягкий гул. */
  startFall(dur: number) {
    const ctx = this.ctx;
    if (!ctx) return;
    this.stopFall();
    const t = ctx.currentTime;
    const s = ctx.createBufferSource();
    s.buffer = this.noiseBuf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.Q.value = 0.7;
    f.frequency.setValueAtTime(300, t);
    f.frequency.exponentialRampToValueAtTime(1800, t + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.11, t + dur * 0.9);
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(110, t);
    o.frequency.exponentialRampToValueAtTime(330, t + dur);
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t);
    og.gain.linearRampToValueAtTime(0.05, t + dur);
    s.connect(f).connect(g).connect(this.sfxGain);
    o.connect(og).connect(this.sfxGain);
    s.start(t);
    o.start(t);
    this.swell = {
      stop: () => {
        const n = ctx.currentTime;
        g.gain.cancelScheduledValues(n);
        g.gain.setTargetAtTime(0, n, 0.25);
        og.gain.cancelScheduledValues(n);
        og.gain.setTargetAtTime(0, n, 0.25);
        s.stop(n + 1.5);
        o.stop(n + 1.5);
      },
    };
  }
  stopFall() {
    this.swell?.stop();
    this.swell = null;
  }
}
export const audio = new AudioSys();
