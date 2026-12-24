import * as THREE from "three";
import type RAPIER from "@dimforge/rapier3d-compat";
import { Asm, mat, boxGeo } from "./gfx";
import type { Game, Room, Prop, Lamp } from "./engine";

/* ============================ типы описания комнаты ============================ */
export type Side = "N" | "S" | "E" | "W";
export type ExitKind = "door" | "gate" | "shutter" | "arch" | "hatch";
export interface Portal {
  side: Side;
  /** положение вдоль стены: x для N/S, z для E/W */
  off?: number;
  /** высота пола проёма */
  y?: number;
  kind?: ExitKind;
  /** для hatch: центр люка в комнате */
  x?: number;
  z?: number;
}
export interface RoomSpec {
  name: string;
  theme: number;
  w: number;
  d: number;
  h: number;
  entry: Portal;
  exit: Portal;
  hints: [string, string];
  pits?: [number, number, number, number][];
  /** утопленные зоны (ниже уровня пола, без падения-респауна) */
  sunk?: [number, number, number, number][];
  showMass?: boolean;
  build(R: RB): void;
}

export interface Mech {
  update(dt: number): void;
  reset(): void;
}

/* ============================ темы оформления ============================ */
interface Theme {
  floor: [string, number];
  wall: [string, number];
  trim: number;
  ceil: [string, number];
  accent: number;
  lamp: number;
  hemi: [number, number, number];
  zone: "home" | "library" | "lab" | "gallery" | "play" | "final";
}
export const THEMES: Theme[] = [
  { floor: ["gridtile", 0xdcd8cc], wall: ["panel", 0xcdd2d4], trim: 0x5f666b, ceil: ["plaster", 0xe9e7e1], accent: 0xe08a3c, lamp: 0xfff1dc, hemi: [0xfff0dc, 0x8a8070, 0.85], zone: "lab" },
  { floor: ["concrete", 0x8d8a85], wall: ["brick", 0xb8744f], trim: 0x3a3532, ceil: ["concrete", 0x77726c], accent: 0xe6a23c, lamp: 0xffcc90, hemi: [0xffe0bc, 0x6a5a4a, 0.75], zone: "home" },
  { floor: ["tile", 0xd2e2e2], wall: ["panel", 0x6f9aa0], trim: 0x2d4a52, ceil: ["plaster", 0xdfeaea], accent: 0x56d0c2, lamp: 0xe2f6ff, hemi: [0xe0f4ff, 0x667a80, 0.85], zone: "lab" },
  { floor: ["marble", 0xe6e0d4], wall: ["plaster", 0xdcd0b8], trim: 0x9a7640, ceil: ["plaster", 0xefe8da], accent: 0xc9a04a, lamp: 0xffe9c4, hemi: [0xfff0dc, 0x8a7a68, 0.9], zone: "library" },
  { floor: ["panel", 0x585d62], wall: ["panel", 0x7a8087], trim: 0x2b2f33, ceil: ["panel", 0x6a7076], accent: 0x5aa0ff, lamp: 0xd2e4ff, hemi: [0xd8e6ff, 0x4a5058, 0.8], zone: "lab" },
  { floor: ["grain", 0xa88458], wall: ["plaster", 0x86a67c], trim: 0x5a4630, ceil: ["plaster", 0xe4ecd8], accent: 0xf0c050, lamp: 0xf6ffdc, hemi: [0xf4ffe0, 0x7a7a58, 0.9], zone: "gallery" },
  { floor: ["checker", 0xdcd2e0], wall: ["plaster", 0x70608e], trim: 0x3a2f4f, ceil: ["plaster", 0xe4dcec], accent: 0xe08cb0, lamp: 0xffe8ff, hemi: [0xf4e8ff, 0x6a5e78, 0.85], zone: "gallery" },
  { floor: ["concrete", 0x707780], wall: ["panel", 0x4c6a92], trim: 0x24344a, ceil: ["concrete", 0x58606a], accent: 0x62cef6, lamp: 0xcde8ff, hemi: [0xcfe4ff, 0x4a5262, 0.8], zone: "play" },
  { floor: ["planks", 0x94704a], wall: ["brick", 0xc9b48a], trim: 0x5a4028, ceil: ["plaster", 0xe8dcc2], accent: 0xd9783c, lamp: 0xffe2b0, hemi: [0xfff0d4, 0x7a6850, 0.85], zone: "library" },
  { floor: ["gridtile", 0x565c64], wall: ["panel", 0x363b42], trim: 0x1c1f23, ceil: ["panel", 0x3a3f46], accent: 0xff7a52, lamp: 0xffeadc, hemi: [0xffe8dc, 0x3c4048, 0.8], zone: "final" },
];

/* ============================ служебные ============================ */
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** n — внешняя нормаль стены; th — поворот локальной системы (+z наружу). */
export const SIDE: Record<Side, { n: [number, number]; th: number }> = {
  S: { n: [0, 1], th: 0 },
  E: { n: [1, 0], th: Math.PI / 2 },
  N: { n: [0, -1], th: Math.PI },
  W: { n: [-1, 0], th: -Math.PI / 2 },
};
export const OPP: Record<Side, Side> = { N: "S", S: "N", E: "W", W: "E" };
const WALL_T = 0.4;
export interface Opening {
  a0: number;
  a1: number;
  y0: number;
  y1: number;
}

/** Индикатор с собственным материалом (красный → зелёный). */
export class Indicator {
  m: THREE.MeshStandardMaterial;
  mesh: THREE.Mesh;
  private v = -1;
  constructor(
    geo: THREE.BufferGeometry,
    private off = 0xc04535,
    private onC = 0x45dc78,
  ) {
    this.m = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: off, emissiveIntensity: 1.1, roughness: 0.4 });
    this.mesh = new THREE.Mesh(geo, this.m);
  }
  set(on: boolean) {
    const v = on ? 1 : 0;
    if (v === this.v) return;
    this.v = v;
    this.m.emissive.setHex(on ? this.onC : this.off);
    this.m.color.setHex(on ? 0x113318 : 0x331512);
  }
  dispose() {
    this.m.dispose();
    this.mesh.geometry.dispose();
  }
}

export class Mover implements Mech {
  t = 0;
  delta = V();
  private cur = V();
  constructor(
    public group: THREE.Group,
    public body: RAPIER.RigidBody,
    public closed: THREE.Vector3,
    public open: THREE.Vector3,
    public speed: number,
    public driver: () => boolean,
  ) {
    this.cur.copy(closed);
  }
  step(dt: number) {
    const tgt = this.driver() ? 1 : 0;
    const len = this.closed.distanceTo(this.open) || 1;
    const dp = Math.min(Math.abs(tgt - this.t), (this.speed * dt) / len);
    this.t += Math.sign(tgt - this.t) * dp;
    this.apply();
  }
  private apply() {
    const prev = this.cur.clone();
    this.cur.lerpVectors(this.closed, this.open, this.t);
    this.delta.copy(this.cur).sub(prev);
    this.group.position.copy(this.cur);
    this.body.setNextKinematicTranslation(this.cur);
  }
  update() {}
  reset() {
    this.t = 0;
    this.apply();
    this.body.setTranslation(this.cur, true);
    this.delta.set(0, 0, 0);
  }
}

export class Plate implements Mech {
  on = false;
  mass = 0;
  constructor(
    private g: Game,
    public center: THREE.Vector3, // мир: центр верхней грани
    public w: number,
    public d: number,
    public min: number,
    public max: number,
    public player: boolean,
    private inds: Indicator[],
  ) {}
  update() {
    const c = this.center.clone();
    c.y += 0.3;
    let m = 0;
    for (const p of this.g.propsInBox(c, V(this.w / 2 - 0.03, 0.28, this.d / 2 - 0.03))) {
      if (p.lock) continue;
      m += p.mass();
    }
    if (this.player) {
      const pc = this.g.pc;
      if (Math.abs(pc.x - this.center.x) < this.w / 2 && Math.abs(pc.z - this.center.z) < this.d / 2 && this.g.feetY < this.center.y + 0.3 && this.g.feetY > this.center.y - 0.3) m += 70;
    }
    this.mass = m;
    this.on = m >= this.min && m <= this.max && m > 0;
    for (const i of this.inds) i.set(this.on);
  }
  reset() {
    this.on = false;
  }
}

export class Lever implements Mech {
  on = false;
  constructor(
    public handle: THREE.Object3D,
    private ind: Indicator,
  ) {}
  toggle() {
    this.on = !this.on;
  }
  update(dt: number) {
    const tgt = this.on ? 0.7 : -0.7;
    this.handle.rotation.x += (tgt - this.handle.rotation.x) * (1 - Math.exp(-12 * dt));
    this.ind.set(this.on);
  }
  reset() {
    this.on = false;
    this.handle.rotation.x = -0.7;
  }
}

export class Button implements Mech {
  timer = 0;
  latched = false;
  pressedAt = -1e9;
  constructor(
    public cap: THREE.Object3D,
    private ind: Indicator,
    public hold: number,
    private depth: THREE.Vector3,
  ) {}
  get on() {
    return this.latched || this.timer > 0;
  }
  press() {
    if (this.hold > 0) this.timer = this.hold;
    else this.latched = !this.latched;
    this.pressedAt = performance.now();
  }
  update(dt: number) {
    if (this.timer > 0) this.timer -= dt;
    const down = this.on || performance.now() - this.pressedAt < 160;
    const k = down ? 1 : 0;
    const a = 1 - Math.exp(-20 * dt);
    this.cap.position.x += (this.depth.x * k - this.cap.position.x) * a;
    this.cap.position.y += (this.depth.y * k - this.cap.position.y) * a;
    this.cap.position.z += (this.depth.z * k - this.cap.position.z) * a;
    this.ind.set(this.on);
  }
  reset() {
    this.timer = 0;
    this.latched = false;
  }
}

export class Socket implements Mech {
  prop: Prop | null = null;
  constructor(
    private g: Game,
    public pos: THREE.Vector3,
    public size: number,
    public kinds: string[] | null,
    private ind: Indicator,
    public tol = 0.32,
    public yaw = 0,
  ) {}
  get filled() {
    return !!this.prop;
  }
  private dim(p: Prop) {
    const h = p.tmpl.half;
    return Math.max(h.x, h.y, h.z) * 2 * p.scale;
  }
  accepts(p: Prop) {
    if (this.prop) return false;
    if (this.kinds && !this.kinds.includes(p.kind)) return false;
    const dm = this.dim(p);
    if (dm < this.size * (1 - this.tol) || dm > this.size * (1 + this.tol * 1.4)) return false;
    return p.worldCenter().distanceTo(this.pos) < Math.max(0.7, this.size * 0.9);
  }
  accept(p: Prop) {
    const h = p.tmpl.half;
    this.g.setPropScale(p, this.size / (Math.max(h.x, h.y, h.z) * 2));
    this.g.lockProp(p, this.pos, this.yaw, this);
    this.prop = p;
    this.g.sfx("snap");
  }
  release() {
    this.prop = null;
  }
  update() {
    this.ind.set(!!this.prop);
  }
  reset() {
    this.prop = null;
  }
}

/* ============================ метки на стенах ============================ */
export function makeLabel(text: string, w: number, h: number, color = "#e8e0d0", bg = "rgba(0,0,0,0)", font = 96): THREE.Mesh {
  const cv = document.createElement("canvas");
  cv.width = 512;
  cv.height = Math.max(64, Math.round((512 * h) / w));
  const c = cv.getContext("2d")!;
  c.fillStyle = bg;
  c.fillRect(0, 0, cv.width, cv.height);
  c.fillStyle = color;
  c.font = `700 ${font}px "Segoe UI", Arial, sans-serif`;
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillText(text, cv.width / 2, cv.height / 2 + 4);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
  mesh.renderOrder = 3;
  return mesh;
}

/* ============================ RB: конструктор комнаты ============================ */
/* Все координаты — локальные (центр комнаты в 0,0; пол на y=0). Параметр face у предметов на стене —
   куда смотрит их лицевая сторона (для рычага на стене S, смотрящего в комнату, это "N"). */
export class RB {
  a = new Asm();
  T: Theme;
  mats: Record<string, THREE.MeshStandardMaterial>;
  O: THREE.Vector3;
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  h: number;
  w: number;
  d: number;
  openings: Record<Side, Opening[]> = { N: [], S: [], E: [], W: [] };
  extraHoles: number[][] = [];
  cuts: number[][] = [];
  exitInd: Indicator | null = null;
  exitZone = new THREE.Box3();
  mainLamp: { x: number; z: number; y: number } | null = null;
  noCeilLamps = false;
  private inds: Indicator[] = [];
  private portalPlans: (() => void)[] = [];

  constructor(
    public g: Game,
    public room: Room,
    public spec: RoomSpec,
    public prevKind: ExitKind,
  ) {
    this.T = THEMES[spec.theme % THEMES.length];
    this.O = room.def.origin.clone();
    this.w = spec.w;
    this.d = spec.d;
    this.h = spec.h;
    this.x0 = -spec.w / 2;
    this.x1 = spec.w / 2;
    this.z0 = -spec.d / 2;
    this.z1 = spec.d / 2;
    const T = this.T;
    this.mats = {
      floor: mat(T.floor[0], T.floor[1]),
      wall: mat(T.wall[0], T.wall[1]),
      ceil: mat(T.ceil[0], T.ceil[1]),
      trim: mat("paint", T.trim),
      accent: mat("paint", T.accent),
      metal: mat("metal", 0x9aa1a8),
      dark: mat("paint", 0x2a2d31),
      darkmetal: mat("metal", 0x50565c),
      glow: mat("glowpanel", T.lamp),
      accentGlow: mat("glowpanel", T.accent),
      hazard: mat("hazard", 0xe0b030),
      stone: mat("concrete", 0x9a958c),
      wood: mat("grain", 0xa8814f),
      white: mat("plastic", 0xe8e6e0),
    };
    this.a.tile = 2;
  }

  /* ---------- координаты ---------- */
  W(x: number, y: number, z: number) {
    return V(x + this.O.x, y + this.O.y, z + this.O.z);
  }
  private place(px: number, pz: number, th: number, lx: number, ly: number, lz: number) {
    return V(px + lx * Math.cos(th) + lz * Math.sin(th), ly, pz - lx * Math.sin(th) + lz * Math.cos(th));
  }

  /* ---------- примитивы архитектуры ---------- */
  /** Сплошной блок: углы (x0,y0,z0)-(x1,y1,z1) — и визуал, и коллайдер. */
  solid(m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 2) {
    const t = this.a.tile;
    this.a.tile = tile;
    this.a.box(m, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.a.tile = t;
    this.a.solid(x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
  }
  deco(m: THREE.Material, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, tile = 2) {
    const t = this.a.tile;
    this.a.tile = tile;
    this.a.box(m, x1 - x0, y1 - y0, z1 - z0, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    this.a.tile = t;
  }
  /** Площадка от пола до верхней отметки. */
  plat(x0: number, z0: number, x1: number, z1: number, top: number, m?: THREE.Material) {
    this.solid(m ?? this.mats.stone, x0, -0.5, z0, x1, top, z1, 1.5);
    this.deco(this.mats.accent, x0 - 0.01, top - 0.07, z0 - 0.01, x1 + 0.01, top - 0.02, z1 + 0.01, 1);
  }
  /** Ступени: идут от (x,z) в сторону dir, каждая выше предыдущей на rise. */
  stairs(x: number, z: number, dir: Side, n: number, rise: number, tread: number, width: number, base = 0, m?: THREE.Material) {
    const [dx, dz] = SIDE[dir].n;
    const mm = m ?? this.mats.stone;
    for (let i = 0; i < n; i++) {
      const s0 = i * tread;
      const s1 = (i + 1) * tread;
      const top = base + (i + 1) * rise;
      if (dx !== 0) {
        this.solid(mm, x + Math.min(s0 * dx, s1 * dx), (top < 0 ? -3.4 : Math.min(0, base) - 0.5), z - width / 2, x + Math.max(s0 * dx, s1 * dx), top, z + width / 2, 1.2);
      } else {
        this.solid(mm, x - width / 2, (top < 0 ? -3.4 : Math.min(0, base) - 0.5), z + Math.min(s0 * dz, s1 * dz), x + width / 2, top, z + Math.max(s0 * dz, s1 * dz), 1.2);
      }
    }
  }
  /** Пандус вдоль оси от a0 (высота y0) до a1 (высота y1). */
  ramp(axis: "x" | "z", c: number, width: number, a0: number, a1: number, y0: number, y1: number, m?: THREE.Material) {
    const run = a1 - a0;
    const rise = y1 - y0;
    const L = Math.hypot(run, rise);
    const ang = Math.atan2(rise, Math.abs(run));
    const dir = Math.sign(run);
    const mm = m ?? this.mats.stone;
    const th = 0.5;
    const ma = (a0 + a1) / 2 + dir * Math.sin(ang) * (th / 2);
    const my = (y0 + y1) / 2 - Math.cos(ang) * (th / 2);
    if (axis === "z") {
      const rx = dir < 0 ? ang : -ang;
      this.a.add(boxGeo(width, th, L, 1.5), mm, c, my, ma, rx, 0, 0);
      this.a.solid(width, th, L, c, my, ma, 0, rx, 0);
    } else {
      const rz = dir > 0 ? ang : -ang;
      this.a.add(boxGeo(L, th, width, 1.5), mm, ma, my, c, 0, 0, rz);
      this.a.solid(L, th, width, ma, my, c, 0, 0, rz);
    }
  }
  pillar(x: number, z: number, r: number, y0 = 0, y1?: number, m?: THREE.Material) {
    const top = y1 ?? this.h;
    const hh = (top - y0) / 2;
    this.a.cyl(m ?? this.mats.trim, r, r, top - y0, x, y0 + hh, z, 24);
    this.a.cyl(this.mats.dark, r * 1.2, r * 1.2, 0.14, x, y0 + 0.07, z, 24);
    this.a.cyl(this.mats.dark, r * 1.2, r * 1.2, 0.14, x, top - 0.07, z, 24);
    this.a.solidCyl(hh, r, x, y0 + hh, z);
  }
  /** Стена по линии: axis 'x' — вдоль x при z=c; 'z' — вдоль z при x=c; с проёмами. */
  wall(axis: "x" | "z", c: number, a0: number, a1: number, y0: number, y1: number, openings: Opening[] = [], m?: THREE.Material, thick = WALL_T, solidCol = true, tile = 2) {
    const mm = m ?? this.mats.wall;
    const ops = [...openings].sort((p, q) => p.a0 - q.a0);
    const seg = (s0: number, s1: number, ya: number, yb: number) => {
      if (s1 - s0 < 0.01 || yb - ya < 0.01) return;
      const [xa, xb, za, zb] = axis === "x" ? [s0, s1, c - thick / 2, c + thick / 2] : [c - thick / 2, c + thick / 2, s0, s1];
      if (solidCol) this.solid(mm, xa, ya, za, xb, yb, zb, tile);
      else this.deco(mm, xa, ya, za, xb, yb, zb, tile);
    };
    let cur = a0;
    for (const o of ops) {
      seg(cur, o.a0, y0, y1);
      seg(o.a0, o.a1, y0, Math.min(o.y0, y1));
      seg(o.a0, o.a1, Math.max(o.y1, y0), y1);
      cur = o.a1;
    }
    seg(cur, a1, y0, y1);
  }
  /** Внутренняя перегородка с проёмами (толщина 0.3, с плинтусом). */
  partition(axis: "x" | "z", c: number, a0: number, a1: number, openings: Opening[] = [], y1?: number, m?: THREE.Material) {
    const top = y1 ?? this.h;
    this.wall(axis, c, a0, a1, 0, top, openings, m ?? this.mats.wall, 0.3);
    for (const sgn of [-1, 1]) this.wall(axis, c + sgn * 0.16, a0, a1, 0, 0.14, openings, this.mats.trim, 0.04, false);
  }
  /** Проём в стене: от a0 до a1 вдоль стены, снизу y0 (подоконник), сверху y1. */
  op(a0: number, a1: number, y0 = 0, y1 = 2.6): Opening {
    return { a0, a1, y0, y1 };
  }
  private floorCells(x0: number, z0: number, x1: number, z1: number, holes: number[][]) {
    const xs = [x0, x1];
    const zs = [z0, z1];
    for (const h of holes) {
      xs.push(Math.max(x0, Math.min(x1, h[0])), Math.max(x0, Math.min(x1, h[2])));
      zs.push(Math.max(z0, Math.min(z1, h[1])), Math.max(z0, Math.min(z1, h[3])));
    }
    const ux = [...new Set(xs)].sort((p, q) => p - q);
    const uz = [...new Set(zs)].sort((p, q) => p - q);
    for (let i = 0; i < ux.length - 1; i++)
      for (let j = 0; j < uz.length - 1; j++) {
        const cx = (ux[i] + ux[i + 1]) / 2;
        const cz = (uz[j] + uz[j + 1]) / 2;
        if (holes.some((h) => cx > h[0] && cx < h[2] && cz > h[1] && cz < h[3])) continue;
        this.solid(this.mats.floor, ux[i], -3.4, uz[j], ux[i + 1], 0, uz[j + 1], 2);
      }
  }

  /* ---------- свет ---------- */
  lamp(x: number, y: number, z: number, color = this.T.lamp, intensity = 14, dist = 9, main = false) {
    const lp: Lamp = { pos: this.W(x, y, z), color, intensity, dist, main };
    this.room.lamps.push(lp);
    return lp;
  }
  setMain(x: number, z: number, y?: number) {
    this.mainLamp = { x, z, y: y ?? this.h - 0.5 };
  }

  /* ---------- предметы и механизмы ---------- */
  prop(kind: string, x: number, z: number, o: { y?: number; v?: number; ry?: number; s?: number; max?: number; min?: number } = {}): Prop {
    const p = this.g.makeProp(this.room, kind, o.v ?? 0, this.W(x, (o.y ?? 0) + 0.03, z), o.ry ?? 0, o.s ?? 1);
    if (o.max !== undefined) p.maxS = o.max;
    if (o.min !== undefined) p.minS = o.min;
    return p;
  }
  addMech<T extends Mech>(m: T): T {
    this.room.mechs.push(m);
    return m;
  }
  /** Подвижная часть (дверь, ворота, платформа). Локальные координаты, open — смещение при открытии. */
  mover(o: { pos: [number, number, number]; yaw?: number; open: [number, number, number]; speed?: number; driver: () => boolean; build: (a: Asm) => void }): Mover {
    const a = new Asm();
    a.tile = 1.5;
    o.build(a);
    const group = a.build();
    const pos = this.W(o.pos[0], o.pos[1], o.pos[2]);
    group.position.copy(pos);
    group.rotation.y = o.yaw ?? 0;
    this.room.root.add(group);
    const body = this.g.makeKinematic(this.room, a.cols, pos, o.yaw ?? 0);
    const mv = new Mover(group, body, pos.clone(), pos.clone().add(V(...o.open)), o.speed ?? 2, o.driver);
    this.room.movers.push(mv);
    return mv;
  }
  /** Скользящая створка в проёме внутренней стены (axis — направление стены). */
  slider(axis: "x" | "z", c: number, a0: number, a1: number, y0: number, y1: number, driver: () => boolean, kind: ExitKind = "gate", dir: "up" | "side" | "down" = "up") {
    const len = a1 - a0;
    const hh = y1 - y0;
    const mid = (a0 + a1) / 2;
    const pos: [number, number, number] = axis === "x" ? [mid, y0 + hh / 2, c] : [c, y0 + hh / 2, mid];
    const open: [number, number, number] = dir === "up" ? [0, hh + 0.2, 0] : dir === "down" ? [0, -(hh + 0.2), 0] : axis === "x" ? [len + 0.1, 0, 0] : [0, 0, len + 0.1];
    return this.mover({ pos, yaw: axis === "x" ? 0 : Math.PI / 2, open, driver, speed: 2.4, build: (a) => this.leaf(a, kind, len, hh) });
  }
  /** Внешний вид створки (локально: ширина по x, толщина по z). */
  leaf(a: Asm, kind: ExitKind, w: number, h: number) {
    const M = this.mats;
    const t = 0.18;
    if (kind === "door") {
      a.box(M.metal, w, h, t, 0, 0, 0);
      a.box(M.trim, w - 0.2, h - 0.2, t + 0.02, 0, 0, 0);
      a.box(M.accent, w - 0.34, 0.08, t + 0.04, 0, h * 0.18, 0);
      a.box(M.glow, 0.1, 0.5, t + 0.06, w / 2 - 0.2, 0, 0);
      a.solid(w, h, t, 0, 0, 0);
    } else if (kind === "gate") {
      a.box(M.darkmetal, w, h, t, 0, 0, 0);
      const bands = Math.max(2, Math.round(h / 0.7));
      for (let i = 0; i < bands; i++) a.box(M.hazard, w - 0.1, 0.22, t + 0.03, 0, -h / 2 + (i + 0.5) * (h / bands), 0);
      a.box(M.metal, 0.12, h, t + 0.05, -w / 2 + 0.06, 0, 0);
      a.box(M.metal, 0.12, h, t + 0.05, w / 2 - 0.06, 0, 0);
      a.solid(w, h, t, 0, 0, 0);
    } else if (kind === "shutter") {
      const n = Math.max(4, Math.round(h / 0.16));
      for (let i = 0; i < n; i++) a.box(i % 2 ? M.metal : M.darkmetal, w, h / n - 0.01, t, 0, -h / 2 + (i + 0.5) * (h / n), 0);
      a.box(M.accent, w, 0.14, t + 0.06, 0, -h / 2 + 0.07, 0);
      a.solid(w, h, t, 0, 0, 0);
    } else {
      a.box(M.stone, w, h, t + 0.04, 0, 0, 0);
      a.box(M.trim, w - 0.3, h - 0.3, t + 0.08, 0, 0, 0);
      a.box(M.accentGlow, 0.12, h * 0.6, t + 0.1, 0, 0, 0);
      a.solid(w, h, t + 0.04, 0, 0, 0);
    }
  }
  private mkInd(geo: THREE.BufferGeometry) {
    const ind = new Indicator(geo);
    this.room.root.add(ind.mesh);
    this.inds.push(ind);
    return ind;
  }
  /** Нажимная пластина: срабатывает, когда суммарная масса на ней в диапазоне [min,max]. */
  plate(x: number, z: number, o: { w?: number; d?: number; min?: number; max?: number; player?: boolean; y?: number } = {}): Plate {
    const w = o.w ?? 1.4;
    const d = o.d ?? 1.4;
    const y = o.y ?? 0;
    const M = this.mats;
    this.solid(M.darkmetal, x - w / 2, y - 0.3, z - d / 2, x + w / 2, y + 0.06, z + d / 2, 1);
    this.deco(M.trim, x - w / 2 - 0.1, y, z - d / 2 - 0.1, x + w / 2 + 0.1, y + 0.03, z + d / 2 + 0.1, 1);
    const i1 = this.mkInd(new THREE.BoxGeometry(w - 0.3, 0.012, 0.1));
    i1.mesh.position.copy(this.W(x, y + 0.066, z + d / 2 - 0.16));
    const i2 = this.mkInd(new THREE.BoxGeometry(w - 0.3, 0.012, 0.1));
    i2.mesh.position.copy(this.W(x, y + 0.066, z - d / 2 + 0.16));
    this.deco(M.accent, x - w / 2 + 0.12, y + 0.06, z - 0.04, x + w / 2 - 0.12, y + 0.064, z + 0.04, 1);
    return this.addMech(new Plate(this.g, this.W(x, y + 0.06, z), w, d, o.min ?? 1, o.max ?? 1e9, !!o.player, [i1, i2]));
  }
  /** Настенный рычаг. */
  lever(x: number, y: number, z: number, face: Side, label = "Рычаг"): Lever {
    const M = this.mats;
    const grp = new THREE.Group();
    grp.position.copy(this.W(x, y, z));
    grp.rotation.y = SIDE[face].th;
    const a = new Asm();
    a.box(M.darkmetal, 0.4, 0.62, 0.08, 0, 0, 0.04);
    a.box(M.metal, 0.3, 0.52, 0.04, 0, 0, 0.09);
    a.box(M.dark, 0.06, 0.34, 0.03, 0, 0, 0.12);
    grp.add(a.build());
    const pivot = new THREE.Group();
    pivot.position.set(0, 0, 0.14);
    const hm = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.3, 10), M.metal);
    hm.position.y = 0.15;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 14, 10), mat("plastic", this.T.accent));
    knob.position.y = 0.31;
    hm.castShadow = knob.castShadow = true;
    pivot.add(hm, knob);
    pivot.rotation.x = -0.7;
    grp.add(pivot);
    const ind = this.mkInd(new THREE.BoxGeometry(0.14, 0.05, 0.02));
    ind.mesh.position.set(0, 0.24, 0.1);
    grp.add(ind.mesh);
    this.room.root.add(grp);
    const lv = new Lever(pivot, ind);
    const n = SIDE[face].n;
    this.room.interact.push({ pos: this.W(x, y, z).add(V(n[0] * 0.25, 0, n[1] * 0.25)), r: 0.6, label, use: () => (lv.toggle(), this.g.sfx("lever")) });
    return this.addMech(lv);
  }
  /** Настенная кнопка. hold > 0 — активна hold секунд; 0 — переключатель. */
  button(x: number, y: number, z: number, face: Side, hold = 0, label = "Кнопка"): Button {
    const M = this.mats;
    const grp = new THREE.Group();
    grp.position.copy(this.W(x, y, z));
    grp.rotation.y = SIDE[face].th;
    const a = new Asm();
    a.box(M.darkmetal, 0.34, 0.34, 0.08, 0, 0, 0.04);
    a.cyl(M.metal, 0.12, 0.12, 0.04, 0, 0, 0.1, 24, Math.PI / 2);
    grp.add(a.build());
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.09, 0.05, 22), mat("plastic", this.T.accent));
    cap.rotation.x = Math.PI / 2;
    cap.castShadow = true;
    const capG = new THREE.Group();
    capG.position.set(0, 0, 0.14);
    capG.add(cap);
    grp.add(capG);
    const ind = this.mkInd(new THREE.BoxGeometry(0.22, 0.03, 0.02));
    ind.mesh.position.set(0, 0.2, 0.1);
    grp.add(ind.mesh);
    this.room.root.add(grp);
    const b = new Button(capG, ind, hold, V(0, 0, -0.04));
    const n = SIDE[face].n;
    this.room.interact.push({ pos: this.W(x, y, z).add(V(n[0] * 0.25, 0, n[1] * 0.25)), r: 0.55, label, use: () => (b.press(), this.g.sfx("button")) });
    return this.addMech(b);
  }
  /** Напольная кнопка-грибок. */
  floorButton(x: number, z: number, hold = 0, y = 0): Button {
    const M = this.mats;
    this.solid(M.darkmetal, x - 0.3, y - 0.3, z - 0.3, x + 0.3, y + 0.06, z + 0.3, 1);
    const grp = new THREE.Group();
    grp.position.copy(this.W(x, y + 0.06, z));
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.1, 24), mat("plastic", this.T.accent));
    cap.position.y = 0.05;
    cap.castShadow = true;
    const ind = this.mkInd(new THREE.TorusGeometry(0.26, 0.018, 8, 28));
    ind.mesh.rotation.x = Math.PI / 2;
    ind.mesh.position.y = 0.005;
    const capG = new THREE.Group();
    capG.add(cap);
    grp.add(capG, ind.mesh);
    this.room.root.add(grp);
    const b = new Button(capG, ind, hold, V(0, -0.05, 0));
    this.room.interact.push({ pos: this.W(x, y + 0.35, z), r: 0.55, label: "Нажать", use: () => (b.press(), this.g.sfx("button")) });
    return this.addMech(b);
  }
  /** Гнездо-колыбель: предмет нужного размера (по большему габариту) фиксируется в нём. y — центр предмета. */
  socket(x: number, y: number, z: number, size: number, kinds: string[] | null = null, tol = 0.3): Socket {
    const M = this.mats;
    const r = size * 0.62 + 0.08;
    const ind = this.mkInd(new THREE.TorusGeometry(r, 0.03, 10, 36));
    ind.mesh.rotation.x = Math.PI / 2;
    const bot = y - size / 2;
    ind.mesh.position.copy(this.W(x, bot - 0.02, z));
    this.solid(M.darkmetal, x - r - 0.1, -0.5, z - r - 0.1, x + r + 0.1, bot - 0.04, z + r + 0.1, 1);
    this.deco(M.accent, x - r - 0.12, bot - 0.08, z - r - 0.12, x + r + 0.12, bot - 0.04, z + r + 0.12, 1);
    const so = new Socket(this.g, this.W(x, y, z), size, kinds, ind, tol);
    this.room.sockets.push(so);
    this.addMech(so);
    return so;
  }
  /** Подъёмная платформа от yLow до yHigh; едет вверх, пока driver() истинно. */
  lift(x0: number, z0: number, x1: number, z1: number, yLow: number, yHigh: number, driver: () => boolean, speed = 1.2) {
    const w = x1 - x0;
    const d = z1 - z0;
    const M = this.mats;
    const mv = this.mover({
      pos: [(x0 + x1) / 2, yLow, (z0 + z1) / 2],
      open: [0, yHigh - yLow, 0],
      speed,
      driver,
      build: (a) => {
        a.box(M.darkmetal, w, 0.3, d, 0, -0.15, 0);
        a.box(M.accent, w + 0.04, 0.05, d + 0.04, 0, -0.04, 0);
        a.box(M.hazard, w - 0.3, 0.012, 0.16, 0, 0.003, d / 2 - 0.16);
        a.box(M.hazard, w - 0.3, 0.012, 0.16, 0, 0.003, -d / 2 + 0.16);
        a.solid(w, 0.3, d, 0, -0.15, 0);
      },
    });
    const cx = (x0 + x1) / 2;
    const cz = (z0 + z1) / 2;
    for (const sx of [-1, 1]) this.deco(M.dark, cx + sx * (w / 2 + 0.1) - 0.05, Math.min(yLow, yHigh) - 0.4, cz - 0.05, cx + sx * (w / 2 + 0.1) + 0.05, Math.max(yLow, yHigh) + 0.1, cz + 0.05, 1);
    return mv;
  }
  /** Надпись (face — куда смотрит лицевая сторона). */
  label(text: string, x: number, y: number, z: number, face: Side, w = 1.6, h = 0.4, color = "#e8e0d0", bg = "rgba(0,0,0,0)", font = 96) {
    const m = makeLabel(text, w, h, color, bg, font);
    m.position.copy(this.W(x, y, z));
    m.rotation.y = SIDE[face].th;
    this.room.root.add(m);
    return m;
  }
  /** Ряд светящихся точек (счётчик/код) на стене. */
  dots(n: number, x: number, y: number, z: number, face: Side, color = this.T.accent, gap = 0.2) {
    const [nx, nz] = SIDE[face].n;
    const tx = nz;
    const tz = -nx;
    for (let i = 0; i < n; i++) {
      const k = (i - (n - 1) / 2) * gap;
      this.a.push(x + tx * k, y, z + tz * k, SIDE[face].th);
      this.a.cyl(mat("glowpanel", color), 0.045, 0.045, 0.03, 0, 0, 0.015, 14, Math.PI / 2);
      this.a.pop();
    }
  }
  /** Труба-декор. */
  pipe(x0: number, z0: number, x1: number, z1: number, y: number, r = 0.09) {
    const L = Math.hypot(x1 - x0, z1 - z0);
    this.a.push((x0 + x1) / 2, y, (z0 + z1) / 2, Math.atan2(x1 - x0, z1 - z0));
    this.a.cyl(this.mats.metal, r, r, L, 0, 0, 0, 14, Math.PI / 2);
    this.a.pop();
  }

  /** Условие «игрок стоит в прямоугольнике на высоте не ниже minY». */
  inZone(x0: number, z0: number, x1: number, z1: number, minY = 0): () => boolean {
    const a = this.W(x0, 0, z0);
    const b = this.W(x1, minY, z1);
    return () => {
      const p = this.g.pc;
      return p.x > a.x && p.x < b.x && p.z > a.z && p.z < b.z && this.g.feetY >= b.y - 0.2 && this.g.grounded;
    };
  }

  /* ---------- цель комнаты ---------- */
  goal(fn: () => boolean) {
    this.room.goal = fn;
  }
  /** Запоминающее условие: однажды став истинным, остаётся истинным. */
  latch(fn: () => boolean): () => boolean {
    let v = false;
    this.room.mechs.push({ update: () => void (v = v || fn()), reset: () => void (v = false) });
    return () => v;
  }

  /* ---------- порталы ---------- */
  private baseOf(p: Portal) {
    const off = p.off ?? 0;
    if (p.side === "S") return { px: off, pz: this.z1, th: SIDE.S.th };
    if (p.side === "N") return { px: off, pz: this.z0, th: SIDE.N.th };
    if (p.side === "E") return { px: this.x1, pz: off, th: SIDE.E.th };
    return { px: this.x0, pz: off, th: SIDE.W.th };
  }
  private dims(kind: ExitKind): [number, number] {
    return kind === "arch" ? [2.4, 2.9] : kind === "shutter" || kind === "gate" ? [2.6, 2.8] : [2.2, 2.6];
  }
  private planPortals() {
    const ex = this.spec.exit;
    const kind: ExitKind = ex.kind ?? "door";
    const [ow, oh] = this.dims(kind);
    const oy = ex.y ?? 0;
    if (kind !== "hatch") {
      const off = ex.off ?? 0;
      this.openings[ex.side].push({ a0: off - ow / 2, a1: off + ow / 2, y0: oy, y1: oy + oh });
      if (oy < 0) {
        // проём ниже уровня пола: прорезаем плиту пола в толще стены
        const t = WALL_T;
        if (ex.side === "N") this.cuts.push([off - ow / 2, this.z0 - t, off + ow / 2, this.z0]);
        else if (ex.side === "S") this.cuts.push([off - ow / 2, this.z1, off + ow / 2, this.z1 + t]);
        else if (ex.side === "E") this.cuts.push([this.x1, off - ow / 2, this.x1 + t, off + ow / 2]);
        else this.cuts.push([this.x0 - t, off - ow / 2, this.x0, off + ow / 2]);
      }
    } else {
      const hx = ex.x ?? 0;
      const hz = ex.z ?? 0;
      this.extraHoles.push([hx - 1.3, hz - 1.3, hx + 1.3, hz + 1.3]);
    }
    this.portalPlans.push(() => this.buildExit(kind, ow, oh, oy));
    this.portalPlans.push(() => this.buildEntry());
  }
  private frameDeco(ow: number, oh: number, oy: number, hazard: boolean) {
    const M = this.mats;
    const a = this.a;
    for (const sx of [-1, 1]) {
      a.box(hazard ? M.hazard : M.trim, 0.24, oh + 0.3, 0.14, sx * (ow / 2 + 0.12), oy + (oh + 0.3) / 2 - 0.05, -0.02);
      a.box(M.metal, 0.08, oh + 0.3, 0.16, sx * (ow / 2 + 0.02), oy + (oh + 0.3) / 2 - 0.05, -0.02);
    }
    a.box(M.trim, ow + 0.56, 0.3, 0.16, 0, oy + oh + 0.15, -0.03);
    a.box(M.metal, ow + 0.1, 0.06, 0.18, 0, oy + oh - 0.01, -0.03);
  }
  private buildEntry() {
    const e = this.spec.entry;
    const { px, pz, th } = this.baseOf(e);
    const a = this.a;
    const oy = e.y ?? 0;
    const kind = this.prevKind;
    const n = SIDE[e.side].n;
    if (kind !== "hatch") {
      const [ow, oh] = this.dims(kind);
      a.push(px, 0, pz, th);
      this.frameDeco(ow, oh, oy, kind === "gate");
      if (kind === "door") {
        for (const s of [-1, 1]) {
          a.push((s * ow) / 4, oy + oh / 2, 0.1, 0);
          this.leaf(a, "door", ow / 2 + 0.01, oh);
          a.pop();
        }
      } else {
        a.push(0, oy + oh / 2, 0.1, 0);
        this.leaf(a, kind, ow, oh);
        a.pop();
      }
      a.pop();
    }
    const sx = px - n[0] * 1.6;
    const sz = pz - n[1] * 1.6;
    if (kind === "hatch") {
      // открытый люк в потолке, откуда игрок «спустился»
      this.deco(this.mats.trim, sx - 1.4, this.h - 0.06, sz - 1.4, sx + 1.4, this.h, sz + 1.4, 1);
      this.deco(this.mats.glow, sx - 1.0, this.h - 0.08, sz - 1.0, sx + 1.0, this.h - 0.06, sz + 1.0, 1);
    }
    const yaw = Math.atan2(n[0], n[1]);
    this.room.spawn = { x: sx + this.O.x, y: oy + this.O.y, z: sz + this.O.z, yaw };
    // номер камеры над входом
    this.label(String(this.room.def.idx + 1).padStart(2, "0"), px - n[0] * 0.06, Math.min(this.h - 0.5, oy + 3.3), pz - n[1] * 0.06, OPP[e.side], 1.1, 0.44, "#f2e7cf", "rgba(0,0,0,0)", 110);
  }
  private buildExit(kind: ExitKind, ow: number, oh: number, oy: number) {
    const e = this.spec.exit;
    const M = this.mats;
    const a = this.a;
    const driver = () => this.room.exitOpen;
    const ind = new Indicator(new THREE.BoxGeometry(0.5, 0.1, 0.05));
    this.exitInd = ind;
    this.inds.push(ind);
    this.room.root.add(ind.mesh);
    if (kind === "hatch") {
      const hx = e.x ?? 0;
      const hz = e.z ?? 0;
      const y0 = -3;
      this.deco(M.accentGlow, hx - 1.0, y0 + 0.01, hz - 1.0, hx + 1.0, y0 + 0.03, hz + 1.0);
      this.solid(M.trim, hx - 1.6, y0, hz - 1.6, hx - 1.3, 0, hz + 1.6);
      this.solid(M.trim, hx + 1.3, y0, hz - 1.6, hx + 1.6, 0, hz + 1.6);
      this.solid(M.trim, hx - 1.3, y0, hz - 1.6, hx + 1.3, 0, hz - 1.3);
      this.solid(M.trim, hx - 1.3, y0, hz + 1.3, hx + 1.3, 0, hz + 1.6);
      this.lamp(hx, -1.4, hz, this.T.accent, 16, 7);
      ind.mesh.position.copy(this.W(hx, 0.07, hz + 1.2));
      ind.mesh.scale.set(1.6, 0.3, 1.2);
      for (const s of [-1, 1]) {
        this.mover({
          pos: [hx + s * 0.65, -0.1, hz],
          open: [s * 1.35, 0, 0],
          speed: 2,
          driver,
          build: (b) => {
            b.box(M.darkmetal, 1.3, 0.2, 2.6, 0, 0, 0);
            b.box(M.hazard, 1.2, 0.02, 0.3, 0, 0.1, 1.0);
            b.box(M.hazard, 1.2, 0.02, 0.3, 0, 0.1, -1.0);
            b.solid(1.3, 0.2, 2.6, 0, 0, 0);
          },
        });
      }
      this.exitZone.set(this.W(hx - 1.0, -2.8, hz - 1.0), this.W(hx + 1.0, -0.9, hz + 1.0));
      return;
    }
    const { px, pz, th } = this.baseOf(e);
    a.push(px, 0, pz, th);
    this.frameDeco(ow, oh, oy, kind === "gate");
    const TL = 3.6;
    const z0 = WALL_T;
    const z1 = WALL_T + TL;
    this.solid(M.floor, -ow / 2 - 0.4, oy - 0.5, z0, ow / 2 + 0.4, oy, z1, 2);
    this.solid(M.trim, -ow / 2 - 0.4, oy + oh, z0, ow / 2 + 0.4, oy + oh + 0.4, z1, 2);
    this.solid(M.wall, -ow / 2 - 0.4, oy - 0.5, z0, -ow / 2, oy + oh + 0.4, z1, 2);
    this.solid(M.wall, ow / 2, oy - 0.5, z0, ow / 2 + 0.4, oy + oh + 0.4, z1, 2);
    this.solid(M.dark, -ow / 2 - 0.4, oy - 0.5, z1, ow / 2 + 0.4, oy + oh + 0.4, z1 + 0.3, 2);
    a.box(M.glow, ow - 0.3, oh - 0.5, 0.02, 0, oy + oh / 2, z1 - 0.01);
    a.box(M.accentGlow, ow, 0.08, 0.02, 0, oy + 0.06, z1 - 0.012);
    a.box(M.glow, 0.5, 0.04, TL - 0.6, 0, oy + oh - 0.02, z0 + TL / 2);
    a.pop();
    const lp = this.place(px, pz, th, 0, oy + oh - 0.4, WALL_T + 2.2);
    this.lamp(lp.x, lp.y, lp.z, this.T.lamp, 16, 7);
    const ip = this.place(px, pz, th, 0, oy + oh + 0.15, -0.12);
    ind.mesh.position.copy(this.W(ip.x, ip.y, ip.z));
    ind.mesh.rotation.y = th;
    const tan = V(Math.cos(th), 0, -Math.sin(th));
    if (kind === "door") {
      for (const s of [-1, 1]) {
        const c = this.place(px, pz, th, (s * ow) / 4, oy + oh / 2, 0.22);
        const o = tan.clone().multiplyScalar(s * (ow / 2 + 0.1));
        this.mover({ pos: [c.x, c.y, c.z], yaw: th, open: [o.x, 0, o.z], speed: 2.2, driver, build: (b) => this.leaf(b, "door", ow / 2 + 0.01, oh) });
      }
    } else {
      const c = this.place(px, pz, th, 0, oy + oh / 2, 0.22);
      this.mover({
        pos: [c.x, c.y, c.z],
        yaw: th,
        open: kind === "arch" ? [0, -(oh + 0.2), 0] : [0, oh + 0.25, 0],
        speed: kind === "arch" ? 1.6 : 2.4,
        driver,
        build: (b) => this.leaf(b, kind, ow, oh),
      });
    }
    const zc0 = this.place(px, pz, th, -ow / 2 + 0.15, oy, WALL_T + 1.9);
    const zc1 = this.place(px, pz, th, ow / 2 - 0.15, oy + oh, WALL_T + 3.3);
    this.exitZone.set(this.W(Math.min(zc0.x, zc1.x), zc0.y, Math.min(zc0.z, zc1.z)), this.W(Math.max(zc0.x, zc1.x), zc1.y, Math.max(zc0.z, zc1.z)));
  }

  /* ---------- сборка ---------- */
  build() {
    const sp = this.spec;
    const M = this.mats;
    const a = this.a;
    a.push(this.O.x, this.O.y, this.O.z, 0);
    this.planPortals();
    const holes = [...(sp.pits ?? []), ...(sp.sunk ?? []), ...this.extraHoles];
    const pad = WALL_T;
    this.floorCells(this.x0 - pad, this.z0 - pad, this.x1 + pad, this.z1 + pad, [...holes, ...this.cuts]);
    for (const h of holes) {
      this.solid(M.dark, h[0], -3.5, h[1], h[2], -3, h[3], 2);
      this.deco(M.accentGlow, h[0] + 0.3, -2.99, h[1] + 0.3, h[2] - 0.3, -2.97, h[3] - 0.3);
    }
    this.room.pits = (sp.pits ?? []).map((r) => [r[0] + this.O.x, r[1] + this.O.z, r[2] + this.O.x, r[3] + this.O.z]);
    this.solid(M.ceil, this.x0 - pad, this.h, this.z0 - pad, this.x1 + pad, this.h + 0.4, this.z1 + pad, 2);
    const th = WALL_T;
    this.wall("x", this.z1 + th / 2, this.x0 - th, this.x1 + th, -0.4, this.h + 0.4, this.openings.S);
    this.wall("x", this.z0 - th / 2, this.x0 - th, this.x1 + th, -0.4, this.h + 0.4, this.openings.N);
    this.wall("z", this.x1 + th / 2, this.z0, this.z1, -0.4, this.h + 0.4, this.openings.E);
    this.wall("z", this.x0 - th / 2, this.z0, this.z1, -0.4, this.h + 0.4, this.openings.W);
    const trimW = (axis: "x" | "z", c: number, a0: number, a1: number, side: Side, sgn: number) => {
      this.wall(axis, c + sgn * 0.03, a0, a1, 0, 0.16, this.openings[side], M.trim, 0.06, false);
      this.wall(axis, c + sgn * 0.02, a0, a1, 1.0, 1.08, this.openings[side], M.accent, 0.04, false);
      this.wall(axis, c + sgn * 0.03, a0, a1, this.h - 0.18, this.h, this.openings[side], M.trim, 0.06, false);
    };
    trimW("x", this.z1, this.x0, this.x1, "S", -1);
    trimW("x", this.z0, this.x0, this.x1, "N", 1);
    trimW("z", this.x1, this.z0, this.z1, "E", -1);
    trimW("z", this.x0, this.z0, this.z1, "W", 1);
    if (!this.noCeilLamps) {
      const nx = Math.max(1, Math.round(sp.w / 5));
      const nz = Math.max(1, Math.round(sp.d / 5));
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < nz; j++) {
          const x = this.x0 + ((i + 0.5) * sp.w) / nx;
          const z = this.z0 + ((j + 0.5) * sp.d) / nz;
          a.box(M.trim, 1.5, 0.06, 0.7, x, this.h - 0.03, z);
          a.box(M.glow, 1.3, 0.03, 0.5, x, this.h - 0.075, z);
        }
    }
    for (const f of this.portalPlans) f();
    sp.build(this);
    const ml = this.mainLamp ?? { x: 0, z: 0, y: this.h - 0.5 };
    this.lamp(ml.x, ml.y, ml.z, this.T.lamp, 3.0 * this.h * this.h, Math.max(sp.w, sp.d) * 1.6 + this.h, true);
    if (sp.w * sp.d > 150) {
      this.lamp(this.x0 + 3, this.h - 0.6, this.z0 + 3, this.T.accent, 10, 10);
      this.lamp(this.x1 - 3, this.h - 0.6, this.z1 - 3, this.T.lamp, 10, 10);
    }
    a.pop();
    this.room.group.add(a.build({ shadow: true, receive: true }));
    this.g.addStaticCols(this.room, a.cols);
    this.room.min.set(this.x0 + this.O.x - 1, this.O.y - 2.4, this.z0 + this.O.z - 1);
    this.room.max.set(this.x1 + this.O.x + 1, this.O.y + this.h, this.z1 + this.O.z + 1);
    this.room.exitZone.copy(this.exitZone);
    this.room.exitInd = this.exitInd;
    this.room.disposables.push(...this.inds);
    this.room.hemi = this.T.hemi;
    this.room.zone = this.T.zone;
    this.room.showMass = !!sp.showMass;
  }
}
