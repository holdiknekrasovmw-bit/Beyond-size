import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import type { Quality } from "./save";

/* ------------------------------ профили качества ------------------------------ */
export interface QProfile {
  pixelRatio: number;
  shadows: boolean;
  shadowSize: number;
  texSize: number;
  aniso: number;
  pointLights: number; // активных точечных источников из пула
  detailDist: number; // дальность показа мелкого декора
  softShadows: boolean;
}
export const PROFILES: Record<Quality, QProfile> = {
  low: { pixelRatio: 1, shadows: false, shadowSize: 512, texSize: 256, aniso: 1, pointLights: 1, detailDist: 11, softShadows: false },
  medium: { pixelRatio: 1.25, shadows: true, shadowSize: 1024, texSize: 512, aniso: 2, pointLights: 2, detailDist: 16, softShadows: false },
  high: { pixelRatio: 1.75, shadows: true, shadowSize: 2048, texSize: 512, aniso: 4, pointLights: 3, detailDist: 24, softShadows: true },
  ultra: { pixelRatio: 2.25, shadows: true, shadowSize: 2048, texSize: 1024, aniso: 8, pointLights: 3, detailDist: 40, softShadows: true },
};
export const gfx = { profile: PROFILES.high as QProfile };

/* ------------------------------ процедурные текстуры ------------------------------ */
function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
const g = (v: number) => `rgb(${v | 0},${v | 0},${v | 0})`;

type Painter = (c: CanvasRenderingContext2D, S: number, r: () => number) => void;
const PAINTERS: Record<string, Painter> = {
  planks(c, S, r) {
    const n = 5;
    const h = S / n;
    for (let i = 0; i < n; i++) {
      const b = 205 + r() * 50;
      c.fillStyle = g(b);
      c.fillRect(0, i * h, S, h);
      for (let k = 0; k < 18; k++) {
        c.strokeStyle = `rgba(90,60,30,${0.04 + r() * 0.08})`;
        c.lineWidth = 1 + r() * 1.5;
        const y = i * h + r() * h;
        c.beginPath();
        c.moveTo(0, y);
        c.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 6, S * 0.7, y + (r() - 0.5) * 6, S, y + (r() - 0.5) * 3);
        c.stroke();
      }
      c.fillStyle = "rgba(40,25,10,0.45)";
      c.fillRect(0, i * h, S, Math.max(1, S / 256));
      const jx = r() * S;
      c.fillRect(jx, i * h, Math.max(1, S / 256), h);
    }
  },
  grain(c, S, r) {
    c.fillStyle = g(230);
    c.fillRect(0, 0, S, S);
    for (let k = 0; k < 90; k++) {
      c.strokeStyle = `rgba(70,40,15,${0.04 + r() * 0.1})`;
      c.lineWidth = 0.6 + r() * 2;
      const y = r() * S;
      c.beginPath();
      c.moveTo(0, y);
      c.bezierCurveTo(S * 0.3, y + (r() - 0.5) * 10, S * 0.7, y + (r() - 0.5) * 10, S, y + (r() - 0.5) * 4);
      c.stroke();
    }
  },
  checker(c, S, r) {
    const n = 2;
    const t = S / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        c.fillStyle = (x + y) % 2 ? g(120) : g(250);
        c.fillRect(x * t, y * t, t, t);
        for (let k = 0; k < 7; k++) {
          c.strokeStyle = `rgba(60,60,70,${0.05 + r() * 0.08})`;
          c.lineWidth = 1;
          c.beginPath();
          const sx = x * t + r() * t;
          const sy = y * t + r() * t;
          c.moveTo(sx, sy);
          c.quadraticCurveTo(sx + (r() - 0.5) * t, sy + (r() - 0.5) * t, sx + (r() - 0.5) * t, sy + (r() - 0.5) * t);
          c.stroke();
        }
      }
    c.strokeStyle = "rgba(50,50,55,0.35)";
    c.lineWidth = Math.max(1, S / 256);
    for (let i = 0; i <= n; i++) {
      c.beginPath();
      c.moveTo(i * t, 0);
      c.lineTo(i * t, S);
      c.moveTo(0, i * t);
      c.lineTo(S, i * t);
      c.stroke();
    }
  },
  tile(c, S, r) {
    const n = 4;
    const t = S / n;
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        c.fillStyle = g(238 + r() * 14);
        c.fillRect(x * t, y * t, t, t);
      }
    c.strokeStyle = "rgba(120,125,130,0.7)";
    c.lineWidth = Math.max(1.5, S / 170);
    for (let i = 0; i <= n; i++) {
      c.beginPath();
      c.moveTo(i * t, 0);
      c.lineTo(i * t, S);
      c.moveTo(0, i * t);
      c.lineTo(S, i * t);
      c.stroke();
    }
  },
  plaster(c, S, r) {
    c.fillStyle = g(244);
    c.fillRect(0, 0, S, S);
    const n = S * 5;
    for (let i = 0; i < n; i++) {
      c.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.07)" : "rgba(60,50,40,0.05)";
      const s = 1 + r() * 2.2;
      c.fillRect(r() * S, r() * S, s, s);
    }
  },
  stripes(c, S, r) {
    const n = 5;
    const t = S / n;
    for (let i = 0; i < n; i++) {
      c.fillStyle = g(i % 2 ? 238 : 252);
      c.fillRect(i * t, 0, t, S);
      c.fillStyle = "rgba(120,100,80,0.18)";
      c.fillRect(i * t, 0, Math.max(1, S / 256), S);
    }
    for (let i = 0; i < S * 2; i++) {
      c.fillStyle = "rgba(80,60,40,0.03)";
      c.fillRect(r() * S, r() * S, 1.5, 1.5);
    }
  },
  carpet(c, S, r) {
    c.fillStyle = g(228);
    c.fillRect(0, 0, S, S);
    for (let i = 0; i < S * 14; i++) {
      c.fillStyle = r() > 0.5 ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.08)";
      c.fillRect(r() * S, r() * S, 1.2, 1.2);
    }
  },
  fabric(c, S, r) {
    c.fillStyle = g(236);
    c.fillRect(0, 0, S, S);
    const step = Math.max(2, S / 64);
    for (let i = 0; i < S; i += step) {
      c.fillStyle = `rgba(0,0,0,${0.04 + r() * 0.03})`;
      c.fillRect(i, 0, 1, S);
      c.fillRect(0, i, S, 1);
    }
  },
  concrete(c, S, r) {
    c.fillStyle = g(225);
    c.fillRect(0, 0, S, S);
    for (let i = 0; i < 400; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? "255,255,255" : "60,55,50"},${0.006 + r() * 0.012})`;
      const x = r() * S;
      const y = r() * S;
      const rad = S * (0.03 + r() * 0.09);
      for (const ox of [-S, 0, S])
        for (const oy of [-S, 0, S]) {
          c.beginPath();
          c.arc(x + ox, y + oy, rad, 0, 6.28);
          c.fill();
        }
    }
  },
  brushed(c, S, r) {
    c.fillStyle = g(215);
    c.fillRect(0, 0, S, S);
    for (let i = 0; i < S * 1.5; i++) {
      c.fillStyle = `rgba(${r() > 0.5 ? "255,255,255" : "0,0,0"},0.05)`;
      c.fillRect(0, r() * S, S, 1);
    }
  },
  sky(c, S) {
    const gr = c.createLinearGradient(0, 0, 0, S);
    gr.addColorStop(0, "#9ec5e6");
    gr.addColorStop(0.7, "#d8e8f2");
    gr.addColorStop(1, "#f3ead8");
    c.fillStyle = gr;
    c.fillRect(0, 0, S, S);
    c.fillStyle = "rgba(255,255,255,0.55)";
    for (let i = 0; i < 6; i++) {
      c.beginPath();
      const x = (i * 0.19 + 0.05) * S;
      const y = (0.15 + (i % 3) * 0.17) * S;
      c.ellipse(x, y, S * 0.14, S * 0.04, 0, 0, 6.28);
      c.ellipse(x + S * 0.08, y - S * 0.015, S * 0.09, S * 0.035, 0, 0, 6.28);
      c.fill();
    }
  },
  panels(c, S, r) {
    c.fillStyle = g(232);
    c.fillRect(0, 0, S, S);
    const n = 2;
    const h = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        const v = 218 + r() * 30;
        c.fillStyle = g(v);
        c.fillRect(i * h + 3, j * h + 3, h - 6, h - 6);
        c.strokeStyle = "rgba(0,0,0,0.35)";
        c.lineWidth = Math.max(1, S / 170);
        c.strokeRect(i * h + 3, j * h + 3, h - 6, h - 6);
        c.strokeStyle = "rgba(255,255,255,0.35)";
        c.strokeRect(i * h + 6, j * h + 6, h - 12, h - 12);
        c.fillStyle = "rgba(0,0,0,0.4)";
        for (const [dx, dy] of [[14, 14], [h - 14, 14], [14, h - 14], [h - 14, h - 14]]) {
          c.beginPath();
          c.arc(i * h + dx, j * h + dy, Math.max(1.5, S / 130), 0, 6.28);
          c.fill();
        }
      }
    for (let k = 0; k < S * 2; k++) {
      c.fillStyle = `rgba(${r() < 0.5 ? "0,0,0" : "255,255,255"},${0.02 + r() * 0.04})`;
      c.fillRect(r() * S, r() * S, 1 + r() * 3, 1);
    }
  },
  hazard(c, S) {
    c.fillStyle = g(250);
    c.fillRect(0, 0, S, S);
    c.fillStyle = g(70);
    const w = S / 4;
    for (let k = -S; k < S * 2; k += w * 2) {
      c.beginPath();
      c.moveTo(k, S);
      c.lineTo(k + w, S);
      c.lineTo(k + w + S, 0);
      c.lineTo(k + S, 0);
      c.closePath();
      c.fill();
    }
  },
  gridtile(c, S, r) {
    c.fillStyle = g(240);
    c.fillRect(0, 0, S, S);
    const n = 2;
    const h = S / n;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        c.fillStyle = g(226 + r() * 22);
        c.fillRect(i * h + 2, j * h + 2, h - 4, h - 4);
      }
    c.strokeStyle = "rgba(0,0,0,0.3)";
    c.lineWidth = Math.max(2, S / 90);
    for (let i = 0; i <= n; i++) {
      c.beginPath();
      c.moveTo(i * h, 0);
      c.lineTo(i * h, S);
      c.moveTo(0, i * h);
      c.lineTo(S, i * h);
      c.stroke();
    }
  },
  brick(c, S, r) {
    c.fillStyle = g(120);
    c.fillRect(0, 0, S, S);
    const rows = 8;
    const bh = S / rows;
    const bw = S / 4;
    for (let j = 0; j < rows; j++)
      for (let i = -1; i < 4; i++) {
        const x = i * bw + (j % 2 ? bw / 2 : 0);
        c.fillStyle = g(190 + r() * 60);
        c.fillRect(x + 2, j * bh + 2, bw - 4, bh - 4);
      }
    for (let k = 0; k < S * 3; k++) {
      c.fillStyle = `rgba(0,0,0,${r() * 0.08})`;
      c.fillRect(r() * S, r() * S, 1 + r() * 2, 1 + r() * 2);
    }
  },
  marble(c, S, r) {
    c.fillStyle = g(236);
    c.fillRect(0, 0, S, S);
    for (let k = 0; k < 14; k++) {
      c.strokeStyle = `rgba(90,100,110,${0.05 + r() * 0.12})`;
      c.lineWidth = 1 + r() * 2;
      c.beginPath();
      let x = r() * S;
      let y = 0;
      c.moveTo(x, y);
      for (let t = 0; t < 8; t++) {
        x += (r() - 0.5) * S * 0.25;
        y += S / 8;
        c.lineTo(x, y);
      }
      c.stroke();
    }
  },
};

const texCache = new Map<string, THREE.CanvasTexture>();
export function getTex(kind: string): THREE.CanvasTexture {
  let t = texCache.get(kind);
  if (!t) {
    const cv = document.createElement("canvas");
    t = new THREE.CanvasTexture(cv);
    t.colorSpace = THREE.SRGBColorSpace;
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    texCache.set(kind, t);
    paintTex(kind, t);
  }
  return t;
}
function paintTex(kind: string, t: THREE.CanvasTexture) {
  const S = kind === "sky" ? Math.min(512, gfx.profile.texSize) : gfx.profile.texSize;
  const cv = t.image as HTMLCanvasElement;
  cv.width = cv.height = S;
  const c = cv.getContext("2d")!;
  let seed = 0;
  for (let i = 0; i < kind.length; i++) seed = (seed * 31 + kind.charCodeAt(i)) >>> 0;
  PAINTERS[kind](c, S, rng(seed + 7));
  t.anisotropy = gfx.profile.aniso;
  t.needsUpdate = true;
}
/** Перерисовать текстуры под новый профиль (реальная смена разрешения текстур). */
export function repaintTextures() {
  for (const [k, t] of texCache) paintTex(k, t);
}

/* ------------------------------ материалы ------------------------------ */
interface Preset {
  map?: string;
  rough: number;
  metal?: number;
  opacity?: number;
  side?: THREE.Side;
  emissive?: number;
  em?: number;
}
const PRESET: Record<string, Preset> = {
  plaster: { map: "plaster", rough: 0.95 },
  wallpaper: { map: "stripes", rough: 0.9 },
  planks: { map: "planks", rough: 0.6 },
  grain: { map: "grain", rough: 0.55 },
  checker: { map: "checker", rough: 0.35 },
  tile: { map: "tile", rough: 0.3 },
  carpet: { map: "carpet", rough: 1 },
  fabric: { map: "fabric", rough: 0.95, side: THREE.DoubleSide },
  concrete: { map: "concrete", rough: 0.9 },
  paint: { rough: 0.75 },
  metal: { map: "brushed", rough: 0.38, metal: 0.85 },
  brass: { rough: 0.32, metal: 0.9 },
  ceramic: { rough: 0.22, side: THREE.DoubleSide },
  plastic: { rough: 0.45 },
  rubber: { rough: 0.85 },
  leather: { rough: 0.55 },
  paper: { rough: 0.9 },
  glass: { rough: 0.05, opacity: 0.28, side: THREE.DoubleSide },
  liquid: { rough: 0.1, opacity: 0.7, side: THREE.DoubleSide },
  lamp: { rough: 0.6, em: 1.0 },
  ceiling: { rough: 0.95, em: 0.32 },
  sky: { map: "sky", rough: 1, em: 0.9 },
  panel: { map: "panels", rough: 0.42, metal: 0.55 },
  hazard: { map: "hazard", rough: 0.7 },
  gridtile: { map: "gridtile", rough: 0.4 },
  brick: { map: "brick", rough: 0.9 },
  marble: { map: "marble", rough: 0.25 },
  glowpanel: { rough: 0.5, em: 1.4 },
  screen: { rough: 0.1, metal: 0.2, em: 0.5 },
};
const matCache = new Map<string, THREE.MeshStandardMaterial>();
const GLOWABLE = new Set<THREE.Material>();
/** Общие материалы: один экземпляр на пару (тип, цвет). */
export function mat(kind: string, color: number): THREE.MeshStandardMaterial {
  const key = kind + "|" + color;
  let m = matCache.get(key);
  if (m) return m;
  const p = PRESET[kind];
  if (!p) throw new Error("нет пресета материала " + kind);
  m = new THREE.MeshStandardMaterial({
    color,
    roughness: p.rough,
    metalness: p.metal ?? 0,
    side: p.side ?? THREE.FrontSide,
    map: p.map ? getTex(p.map) : null,
  });
  if (p.opacity !== undefined) {
    m.transparent = true;
    m.opacity = p.opacity;
    m.depthWrite = false;
  }
  if (p.em) {
    m.emissive = new THREE.Color(color);
    m.emissiveIntensity = p.em;
    if (p.map) m.emissiveMap = getTex(p.map);
  } else GLOWABLE.add(m);
  matCache.set(key, m);
  return m;
}
export const isGlowable = (m: THREE.Material) => GLOWABLE.has(m);

/* Мягкое свечение при наведении: клон материала с эмиссией, интенсивность общая. */
const glowClones = new Map<THREE.Material, THREE.MeshStandardMaterial>();
export function glowClone(m: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial {
  let c = glowClones.get(m);
  if (!c) {
    c = m.clone();
    c.emissive = new THREE.Color(0xffe7c2);
    c.emissiveIntensity = 0;
    glowClones.set(m, c);
  }
  return c;
}
export function setGlowLevel(v: number) {
  for (const c of glowClones.values()) c.emissiveIntensity = v;
}

/* ------------------------------ геометрия ------------------------------ */
const boxCache = new Map<string, THREE.BufferGeometry>();
export function boxGeo(w: number, h: number, d: number, tile: number): THREE.BufferGeometry {
  const key = `${w.toFixed(4)}_${h.toFixed(4)}_${d.toFixed(4)}_${tile}`;
  let geo = boxCache.get(key);
  if (geo) return geo;
  geo = new THREE.BoxGeometry(w, h, d);
  const uv = geo.attributes.uv as THREE.BufferAttribute;
  const dims: [number, number][] = [
    [d, h],
    [d, h],
    [w, d],
    [w, d],
    [w, h],
    [w, h],
  ];
  for (let f = 0; f < 6; f++)
    for (let i = 0; i < 4; i++) {
      const idx = f * 4 + i;
      uv.setXY(idx, (uv.getX(idx) * dims[f][0]) / tile, (uv.getY(idx) * dims[f][1]) / tile);
    }
  boxCache.set(key, geo);
  return geo;
}

export type ColDef =
  | { t: "box"; c: THREE.Vector3; q: THREE.Quaternion; h: [number, number, number] }
  | { t: "cyl"; c: THREE.Vector3; q: THREE.Quaternion; hh: number; r: number }
  | { t: "ball"; c: THREE.Vector3; q: THREE.Quaternion; r: number };

const _p = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _s = new THREE.Vector3();
const _e = new THREE.Euler();
const _m = new THREE.Matrix4();

/** Сборщик: визуальные меши (объединяются по материалу) + коллайдеры. */
export class Asm {
  geos = new Map<THREE.Material, THREE.BufferGeometry[]>();
  cols: ColDef[] = [];
  tile = 1;
  private m = new THREE.Matrix4();
  private stack: THREE.Matrix4[] = [];

  push(x = 0, y = 0, z = 0, ry = 0) {
    this.stack.push(this.m.clone());
    _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), _s.set(1, 1, 1));
    this.m.multiply(_m);
  }
  pop() {
    this.m = this.stack.pop()!;
  }
  add(geo: THREE.BufferGeometry, mt: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s.set(sx, sy, sz));
    const mm = this.m.clone().multiply(_m);
    const gg = geo.clone().applyMatrix4(mm);
    if (!gg.index) {
      const n = gg.attributes.position.count;
      const idx = new Uint32Array(n);
      for (let i = 0; i < n; i++) idx[i] = i;
      gg.setIndex(new THREE.BufferAttribute(idx, 1));
    }
    let l = this.geos.get(mt);
    if (!l) this.geos.set(mt, (l = []));
    l.push(gg);
  }
  box(mt: THREE.Material, w: number, h: number, d: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    this.add(boxGeo(w, h, d, this.tile), mt, x, y, z, rx, ry, rz);
  }
  rbox(mt: THREE.Material, w: number, h: number, d: number, rad: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, seg = 3) {
    this.add(new RoundedBoxGeometry(w, h, d, seg, rad), mt, x, y, z, rx, ry, rz);
  }
  cyl(mt: THREE.Material, rt: number, rb: number, h: number, x: number, y: number, z: number, seg = 20, rx = 0, ry = 0, rz = 0) {
    this.add(new THREE.CylinderGeometry(rt, rb, h, seg), mt, x, y, z, rx, ry, rz);
  }
  sph(mt: THREE.Material, r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 20) {
    this.add(new THREE.SphereGeometry(r, seg, Math.max(8, seg >> 1)), mt, x, y, z, 0, 0, 0, sx, sy, sz);
  }
  tor(mt: THREE.Material, R: number, r: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, arc = Math.PI * 2, seg = 20) {
    this.add(new THREE.TorusGeometry(R, r, 8, seg, arc), mt, x, y, z, rx, ry, rz);
  }
  lathe(mt: THREE.Material, pts: [number, number][], x: number, y: number, z: number, seg = 28, rx = 0, ry = 0, rz = 0) {
    this.add(new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg), mt, x, y, z, rx, ry, rz);
  }
  plane(mt: THREE.Material, w: number, h: number, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) {
    this.add(new THREE.PlaneGeometry(w, h), mt, x, y, z, rx, ry, rz);
  }
  geoRaw(geo: THREE.BufferGeometry, mt: THREE.Material, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
    this.add(geo, mt, x, y, z, rx, ry, rz);
  }

  private frame(x: number, y: number, z: number, rx: number, ry: number, rz: number) {
    const c = new THREE.Vector3(x, y, z).applyMatrix4(this.m);
    const qm = new THREE.Quaternion().setFromRotationMatrix(this.m);
    const q = qm.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)));
    return { c, q };
  }
  solid(w: number, h: number, d: number, x: number, y: number, z: number, ry = 0, rx = 0, rz = 0) {
    const { c, q } = this.frame(x, y, z, rx, ry, rz);
    this.cols.push({ t: "box", c, q, h: [w / 2, h / 2, d / 2] });
  }
  solidCyl(hh: number, r: number, x: number, y: number, z: number, rx = 0, rz = 0) {
    const { c, q } = this.frame(x, y, z, rx, 0, rz);
    this.cols.push({ t: "cyl", c, q, hh, r });
  }
  solidBall(r: number, x: number, y: number, z: number) {
    const { c, q } = this.frame(x, y, z, 0, 0, 0);
    this.cols.push({ t: "ball", c, q, r });
  }

  /** Склеить по материалам. */
  build(opts: { shadow?: boolean; receive?: boolean } = {}): THREE.Group {
    const grp = new THREE.Group();
    for (const [mt, list] of this.geos) {
      const geo = list.length === 1 ? list[0] : mergeGeometries(list, false);
      if (!geo) continue;
      geo.computeBoundingSphere();
      geo.computeBoundingBox();
      const mesh = new THREE.Mesh(geo, mt);
      const tr = (mt as THREE.MeshStandardMaterial).transparent;
      mesh.castShadow = (opts.shadow ?? true) && !tr;
      mesh.receiveShadow = opts.receive ?? true;
      if (tr) mesh.renderOrder = 2;
      grp.add(mesh);
    }
    for (const l of this.geos.values()) if (l.length > 1) for (const x of l) x.dispose();
    return grp;
  }
}

/** Габарит коллайдеров в локальных координатах. */
export function colBounds(cols: ColDef[]) {
  const mn = new THREE.Vector3(1e9, 1e9, 1e9);
  const mx = new THREE.Vector3(-1e9, -1e9, -1e9);
  const v = new THREE.Vector3();
  for (const c of cols) {
    let hx: number, hy: number, hz: number;
    if (c.t === "box") [hx, hy, hz] = c.h;
    else if (c.t === "cyl") [hx, hy, hz] = [c.r, c.hh, c.r];
    else [hx, hy, hz] = [c.r, c.r, c.r];
    for (let i = 0; i < 8; i++) {
      v.set(i & 1 ? hx : -hx, i & 2 ? hy : -hy, i & 4 ? hz : -hz).applyQuaternion(c.q).add(c.c);
      mn.min(v);
      mx.max(v);
    }
  }
  return { mn, mx };
}

export const DEG = Math.PI / 180;
