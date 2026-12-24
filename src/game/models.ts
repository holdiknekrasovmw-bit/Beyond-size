import * as THREE from "three";
import { Asm, mat, colBounds } from "./gfx";

/** Описание перемещаемого предмета: геометрия и коллайдеры строятся из ОДНОГО описания,
 * поэтому визуал и физика всегда совпадают при любом масштабе. */
export interface PropDef {
  name: string;
  density: number; // кг/м³
  build: (a: Asm, variant: number) => void;
  maxWorld?: number; // максимум габарита в метрах
  minWorld?: number;
}

const HP = Math.PI / 2;
const wood = (c = 0x9a6a3e) => mat("grain", c);

export const PROPS: Record<string, PropDef> = {
  box: {
    name: "Картонная коробка",
    density: 140,
    build(a) {
      const card = mat("paper", 0xc49a63);
      a.box(card, 0.5, 0.34, 0.5, 0, 0.17, 0);
      a.box(mat("paper", 0xb8895a), 0.52, 0.012, 0.2, 0, 0.346, 0);
      a.box(mat("paper", 0xd9c7a0), 0.07, 0.014, 0.5, 0, 0.347, 0);
      a.box(mat("paper", 0xb07f4f), 0.5, 0.006, 0.012, 0, 0.343, 0.18);
      a.box(mat("paper", 0xb07f4f), 0.5, 0.006, 0.012, 0, 0.343, -0.18);
      a.box(mat("paper", 0xf1ead8), 0.14, 0.1, 0.004, 0.12, 0.2, 0.252);
      a.box(mat("paint", 0x555a60), 0.09, 0.012, 0.005, 0.12, 0.22, 0.254);
      a.box(mat("paint", 0x555a60), 0.07, 0.012, 0.005, 0.12, 0.19, 0.254);
      a.solid(0.5, 0.35, 0.5, 0, 0.175, 0);
    },
  },
  crate: {
    name: "Деревянный ящик",
    density: 280,
    build(a) {
      const w = wood(0xb48552);
      const d = wood(0x8c6137);
      a.box(d, 0.48, 0.48, 0.48, 0, 0.275, 0);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) a.box(d, 0.06, 0.55, 0.06, sx * 0.245, 0.275, sz * 0.245);
      for (const y of [0.1, 0.275, 0.45])
        for (let s = 0; s < 4; s++) {
          const ry = (s * Math.PI) / 2;
          a.push(0, 0, 0, ry);
          a.box(w, 0.4, 0.09, 0.018, 0, y, 0.262);
          a.pop();
        }
      a.box(w, 0.5, 0.02, 0.12, 0, 0.55, -0.17);
      a.box(w, 0.5, 0.02, 0.12, 0, 0.55, 0);
      a.box(w, 0.5, 0.02, 0.12, 0, 0.55, 0.17);
      a.solid(0.55, 0.55, 0.55, 0, 0.275, 0);
    },
  },
  block: {
    name: "Игрушечный кубик",
    density: 380,
    build(a, v) {
      const cols = [0xd9795f, 0x5f9ed9, 0xe3bb55];
      const body = mat("plastic", cols[v % 3]);
      const em = mat("plastic", 0xf3ecdc);
      const S = 0.24;
      a.rbox(body, S, S, S, 0.016, 0, S / 2, 0);
      for (let s = 0; s < 4; s++) {
        a.push(0, S / 2, 0, (s * Math.PI) / 2);
        const z = S / 2 + 0.002;
        if ((s + v) % 4 === 0) a.cyl(em, 0.055, 0.055, 0.006, 0, 0, z, 20, HP);
        else if ((s + v) % 4 === 1) a.cyl(em, 0.065, 0.065, 0.006, 0, -0.005, z, 3, HP);
        else if ((s + v) % 4 === 2) a.box(em, 0.09, 0.09, 0.006, 0, 0, z);
        else {
          a.box(em, 0.1, 0.022, 0.006, 0, 0, z);
          a.box(em, 0.022, 0.1, 0.006, 0, 0, z);
        }
        a.pop();
      }
      a.box(em, 0.1, 0.006, 0.1, 0, S + 0.001, 0);
      a.solid(S, S, S, 0, S / 2, 0);
    },
  },
  ball: {
    name: "Мяч",
    density: 90,
    build(a, v) {
      const c = [0xd9604a, 0x4f8fcf][v % 2];
      a.sph(mat("rubber", c), 0.11, 0, 0.11, 0);
      a.tor(mat("rubber", 0xf1ead8), 0.11, 0.008, 0, 0.11, 0, HP);
      a.tor(mat("rubber", 0xf1ead8), 0.11, 0.008, 0, 0.11, 0, 0, HP);
      a.solidBall(0.11, 0, 0.11, 0);
    },
  },
  book: {
    name: "Книга",
    density: 650,
    build(a, v) {
      const cols = [0x7a2e35, 0x2f5a52, 0x2f3f6b, 0xa9823a, 0x4b3a2c];
      const cv = mat("leather", cols[v % cols.length]);
      const pg = mat("paper", 0xf0e6cf);
      a.box(cv, 0.17, 0.004, 0.24, 0, 0.002, 0);
      a.box(cv, 0.17, 0.004, 0.24, 0, 0.034, 0);
      a.box(cv, 0.008, 0.038, 0.24, -0.081, 0.019, 0);
      a.box(pg, 0.158, 0.028, 0.228, 0.004, 0.019, 0);
      a.box(mat("brass", 0xc9a45a), 0.1, 0.0015, 0.014, 0.005, 0.0355, -0.06);
      a.box(mat("brass", 0xc9a45a), 0.07, 0.0015, 0.008, 0.005, 0.0355, -0.04);
      a.solid(0.17, 0.038, 0.24, 0, 0.019, 0);
    },
  },
  mug: {
    name: "Кружка",
    density: 700,
    build(a, v) {
      const c = mat("ceramic", [0xe8e0cf, 0x6d9fb5, 0xc96f5c][v % 3]);
      a.lathe(c, [[0, 0], [0.036, 0], [0.04, 0.004], [0.042, 0.012], [0.042, 0.09], [0.04, 0.094], [0.036, 0.09], [0.035, 0.012], [0, 0.01]], 0, 0, 0, 28);
      a.tor(c, 0.026, 0.0065, 0.043, 0.05, 0, 0, 0, -HP, Math.PI, 18);
      a.cyl(mat("liquid", 0x5a3a24), 0.035, 0.035, 0.002, 0, 0.07, 0, 20);
      a.solidCyl(0.046, 0.042, 0, 0.046, 0);
    },
  },
  glass: {
    name: "Стакан",
    density: 500,
    build(a) {
      const gl = mat("glass", 0xcfe6ef);
      a.lathe(gl, [[0, 0.004], [0.033, 0.004], [0.036, 0.1], [0.034, 0.1], [0.031, 0.009], [0, 0.009]], 0, 0, 0, 28);
      a.cyl(mat("liquid", 0x8fc3de), 0.0335, 0.032, 0.06, 0, 0.04, 0, 24);
      a.solidCyl(0.05, 0.036, 0, 0.05, 0);
    },
  },
  bottle: {
    name: "Бутылка",
    density: 450,
    build(a, v) {
      const col = [0x3d7a55, 0x8a5a2c][v % 2];
      const gl = mat("glass", col);
      a.lathe(gl, [[0, 0.003], [0.036, 0.003], [0.038, 0.01], [0.038, 0.15], [0.03, 0.19], [0.012, 0.22], [0.0125, 0.27], [0.015, 0.275], [0.011, 0.275], [0.0105, 0.22], [0.026, 0.185], [0.0335, 0.15], [0.0335, 0.012], [0, 0.009]], 0, 0, 0, 24);
      a.cyl(mat("liquid", col), 0.034, 0.034, 0.12, 0, 0.075, 0, 20);
      a.cyl(mat("paper", 0xf0e6cf), 0.0395, 0.0395, 0.07, 0, 0.09, 0, 24);
      a.cyl(mat("metal", 0xb89a4a), 0.015, 0.015, 0.014, 0, 0.275, 0, 14);
      a.solidCyl(0.136, 0.038, 0, 0.136, 0);
    },
  },
  plate: {
    name: "Тарелка",
    density: 800,
    build(a) {
      const c = mat("ceramic", 0xece6d8);
      a.lathe(c, [[0, 0], [0.07, 0], [0.075, 0.004], [0.12, 0.02], [0.122, 0.022], [0.118, 0.022], [0.073, 0.009], [0, 0.007]], 0, 0, 0, 36);
      a.tor(mat("ceramic", 0x4d78a8), 0.108, 0.002, 0, 0.0185, 0, HP, 0, 0, Math.PI * 2, 36);
      a.solidCyl(0.011, 0.122, 0, 0.011, 0);
    },
  },
  vase: {
    name: "Ваза",
    density: 650,
    build(a) {
      const c = mat("ceramic", 0x4c7a8c);
      a.lathe(c, [[0, 0], [0.05, 0], [0.075, 0.05], [0.085, 0.1], [0.07, 0.17], [0.04, 0.22], [0.045, 0.255], [0.052, 0.265], [0.048, 0.265], [0.04, 0.25], [0.036, 0.22], [0, 0.1]], 0, 0, 0, 32);
      a.tor(mat("brass", 0xc9a45a), 0.08, 0.004, 0, 0.1, 0, HP);
      const st = mat("paint", 0x4d7a3c);
      for (let i = 0; i < 3; i++) {
        const ang = (i * Math.PI * 2) / 3;
        const dx = Math.cos(ang) * 0.03;
        const dz = Math.sin(ang) * 0.03;
        a.cyl(st, 0.003, 0.003, 0.3, dx * 0.5, 0.4, dz * 0.5, 6, dz * 1.3, 0, -dx * 1.3);
        a.sph(mat("paint", [0xd9795f, 0xe3bb55, 0xdad3c4][i]), 0.03, dx * 1.2, 0.545, dz * 1.2, 1, 0.8, 1, 12);
      }
      a.solidCyl(0.13, 0.085, 0, 0.13, 0);
    },
  },
  chair: {
    name: "Стул",
    density: 220,
    build(a) {
      const w = wood(0xa8744a);
      for (const sx of [-1, 1])
        for (const sz of [-1, 1]) {
          a.box(w, 0.04, 0.44, 0.04, sx * 0.19, 0.22, sz * 0.19);
          a.solid(0.04, 0.44, 0.04, sx * 0.19, 0.22, sz * 0.19);
        }
      a.box(mat("fabric", 0x8fa3a0), 0.42, 0.04, 0.42, 0, 0.46, 0);
      a.box(w, 0.44, 0.03, 0.44, 0, 0.435, 0);
      a.solid(0.44, 0.07, 0.44, 0, 0.45, 0);
      for (const sx of [-1, 1]) a.box(w, 0.04, 0.4, 0.04, sx * 0.19, 0.68, -0.19);
      for (const y of [0.62, 0.72, 0.82]) a.box(w, 0.34, 0.07, 0.02, 0, y, -0.19);
      a.solid(0.42, 0.4, 0.05, 0, 0.7, -0.19);
    },
  },
  lamp: {
    name: "Настольная лампа",
    density: 260,
    build(a) {
      a.cyl(mat("brass", 0xb8934a), 0.085, 0.095, 0.03, 0, 0.015, 0, 28);
      a.cyl(mat("brass", 0xb8934a), 0.014, 0.014, 0.25, 0, 0.155, 0, 12);
      a.sph(mat("brass", 0xb8934a), 0.026, 0, 0.17, 0, 1, 1, 1, 12);
      a.lathe(mat("fabric", 0xf0e2c4), [[0.07, 0], [0.145, 0], [0.145, 0.0], [0.082, 0.2], [0.08, 0.2]], 0, 0.22, 0, 32);
      a.sph(mat("lamp", 0xffe2b0), 0.03, 0, 0.3, 0, 1, 1.2, 1, 12);
      a.solidCyl(0.015, 0.095, 0, 0.015, 0);
      a.solidCyl(0.1, 0.02, 0, 0.14, 0);
      a.solidCyl(0.1, 0.13, 0, 0.32, 0);
    },
  },
  clock: {
    name: "Будильник",
    density: 450,
    build(a) {
      const body = mat("metal", 0xc9b178);
      a.cyl(body, 0.075, 0.075, 0.045, 0, 0.09, 0, 32, HP);
      a.cyl(mat("paper", 0xf4efe0), 0.062, 0.062, 0.004, 0, 0.09, 0.0235, 32, HP);
      for (let i = 0; i < 12; i++) {
        const an = (i * Math.PI * 2) / 12;
        a.box(mat("paint", 0x2b2b30), 0.003, i % 3 ? 0.007 : 0.012, 0.002, Math.sin(an) * 0.052, 0.09 + Math.cos(an) * 0.052, 0.027, 0, 0, -an);
      }
      a.box(mat("paint", 0x2b2b30), 0.004, 0.036, 0.002, 0.008, 0.103, 0.0285, 0, 0, -0.4);
      a.box(mat("paint", 0x2b2b30), 0.003, 0.05, 0.002, -0.016, 0.1, 0.0295, 0, 0, 0.9);
      a.sph(mat("brass", 0xb08a3a), 0.026, -0.035, 0.172, 0, 1, 0.8, 1, 12);
      a.sph(mat("brass", 0xb08a3a), 0.026, 0.035, 0.172, 0, 1, 0.8, 1, 12);
      a.box(body, 0.012, 0.03, 0.012, -0.05, 0.015, 0);
      a.box(body, 0.012, 0.03, 0.012, 0.05, 0.015, 0);
      a.solidCyl(0.0225, 0.075, 0, 0.09, 0, HP);
    },
  },
  phone: {
    name: "Телефон",
    density: 1100,
    build(a) {
      a.rbox(mat("metal", 0x3a3d42), 0.072, 0.009, 0.148, 0.008, 0, 0.0045, 0);
      a.box(mat("screen", 0x10151c), 0.064, 0.0012, 0.138, 0, 0.0095, 0);
      a.box(mat("screen", 0x3d5f80), 0.05, 0.0006, 0.04, 0, 0.0102, -0.03);
      a.box(mat("screen", 0x7a9a6b), 0.03, 0.0006, 0.03, 0.01, 0.0102, 0.03);
      a.cyl(mat("paint", 0x0b0b0e), 0.007, 0.007, 0.002, -0.02, -0.001, -0.06, 14);
      a.cyl(mat("paint", 0x0b0b0e), 0.007, 0.007, 0.002, 0.0, -0.001, -0.06, 14);
      a.solid(0.072, 0.009, 0.148, 0, 0.0045, 0);
    },
  },
  key: {
    name: "Латунный ключ",
    density: 1200,
    build(a) {
      const br = mat("brass", 0xc9a04a);
      a.tor(br, 0.03, 0.0085, -0.085, 0.01, 0, HP);
      a.box(br, 0.13, 0.016, 0.016, 0.02, 0.01, 0);
      a.box(br, 0.02, 0.016, 0.03, 0.075, 0.01, 0.019);
      a.box(br, 0.014, 0.016, 0.022, 0.05, 0.01, 0.017);
      a.box(br, 0.022, 0.016, 0.012, 0.088, 0.01, 0.004);
      a.cyl(br, 0.012, 0.012, 0.016, -0.045, 0.01, 0, 12);
      a.solid(0.21, 0.02, 0.06, -0.01, 0.01, 0.008);
    },
  },
  frame: {
    name: "Рамка с картиной",
    density: 420,
    build(a) {
      const w = wood(0x6f4a2d);
      a.box(w, 0.3, 0.025, 0.04, 0, 0.0125, 0);
      a.push(0, 0.2, 0, 0);
      a.box(w, 0.3, 0.04, 0.025, 0, 0.18, 0);
      a.box(w, 0.04, 0.34, 0.025, -0.13, 0, 0);
      a.box(w, 0.04, 0.34, 0.025, 0.13, 0, 0);
      a.box(w, 0.3, 0.04, 0.025, 0, -0.18, 0);
      a.box(mat("paper", 0xdde6e8), 0.22, 0.3, 0.012, 0, 0, -0.002);
      a.box(mat("paint", 0x7ba05b), 0.22, 0.12, 0.014, 0, -0.09, -0.001);
      a.cyl(mat("paint", 0xe3bb55), 0.035, 0.035, 0.016, 0.05, 0.06, 0, 20, HP);
      a.pop();
      a.box(w, 0.04, 0.3, 0.012, 0, 0.18, -0.03, -0.3, 0, 0);
      a.solid(0.3, 0.4, 0.05, 0, 0.2, 0);
    },
  },
  flask: {
    name: "Колба",
    density: 480,
    build(a) {
      const gl = mat("glass", 0xcde9ee);
      a.lathe(gl, [[0, 0.003], [0.07, 0.003], [0.074, 0.012], [0.03, 0.12], [0.018, 0.15], [0.02, 0.185], [0.024, 0.19], [0.02, 0.19], [0.0165, 0.185], [0.0155, 0.15], [0.027, 0.12], [0.067, 0.014], [0, 0.01]], 0, 0, 0, 28);
      a.lathe(mat("liquid", 0x58b6a6), [[0, 0.011], [0.065, 0.014], [0.05, 0.06], [0.044, 0.065], [0, 0.065]], 0, 0, 0, 24);
      a.cyl(mat("rubber", 0x7a5a3a), 0.019, 0.015, 0.03, 0, 0.2, 0, 14);
      a.solidCyl(0.07, 0.07, 0, 0.07, 0);
      a.solidCyl(0.05, 0.02, 0, 0.19, 0);
    },
  },
  beaker: {
    name: "Мензурка",
    density: 500,
    build(a) {
      a.lathe(mat("glass", 0xd6ecf2), [[0, 0.004], [0.046, 0.004], [0.047, 0.115], [0.052, 0.122], [0.049, 0.119], [0.0435, 0.012], [0, 0.009]], 0, 0, 0, 28);
      a.cyl(mat("liquid", 0xd99a4a), 0.0445, 0.0445, 0.07, 0, 0.045, 0, 24);
      for (let i = 0; i < 4; i++) a.box(mat("paint", 0x333a40), 0.012, 0.0016, 0.001, 0, 0.03 + i * 0.022, 0.0475);
      a.solidCyl(0.06, 0.05, 0, 0.06, 0);
    },
  },
  weight: {
    name: "Латунная гиря",
    density: 3200,
    build(a) {
      const br = mat("brass", 0xc09a48);
      a.lathe(br, [[0, 0], [0.05, 0], [0.056, 0.01], [0.044, 0.07], [0.03, 0.078], [0.012, 0.085], [0.016, 0.1], [0.026, 0.108], [0.02, 0.114], [0, 0.114]], 0, 0, 0, 28);
      a.solidCyl(0.058, 0.052, 0, 0.058, 0);
    },
  },
  plank: {
    name: "Доска",
    density: 260,
    build(a) {
      const w = wood(0xb98c58);
      a.box(w, 1, 0.04, 0.2, 0, 0.04, 0);
      a.box(wood(0x8c6137), 0.05, 0.04, 0.2, -0.4, 0.0, 0);
      a.box(wood(0x8c6137), 0.05, 0.04, 0.2, 0.4, 0.0, 0);
      for (const x of [-0.4, 0.4]) for (const z of [-0.06, 0.06]) a.cyl(mat("metal", 0x6a6e72), 0.008, 0.008, 0.003, x, 0.0615, z, 8);
      a.solid(1, 0.04, 0.2, 0, 0.04, 0);
      a.solid(0.05, 0.04, 0.2, -0.4, 0.0, 0);
      a.solid(0.05, 0.04, 0.2, 0.4, 0.0, 0);
    },
  },
  hammer: {
    name: "Молоток",
    density: 900,
    build(a) {
      a.cyl(wood(0xa8774a), 0.014, 0.017, 0.26, 0, 0.0145, 0, 10, 0, 0, HP);
      a.box(mat("metal", 0x70757b), 0.04, 0.032, 0.032, 0.12, 0.0145, 0);
      a.box(mat("metal", 0x70757b), 0.05, 0.02, 0.026, 0.155, 0.0145, 0);
      a.solid(0.3, 0.034, 0.034, 0.02, 0.0145, 0);
    },
  },
  wrench: {
    name: "Гаечный ключ",
    density: 1400,
    build(a) {
      const m = mat("metal", 0x8a9096);
      a.box(m, 0.2, 0.012, 0.024, 0, 0.006, 0);
      a.box(m, 0.045, 0.012, 0.05, -0.115, 0.006, 0);
      a.box(mat("paint", 0x1d1e21), 0.02, 0.014, 0.022, -0.125, 0.006, 0);
      a.tor(m, 0.028, 0.008, 0.125, 0.006, 0, HP, 0, 0, Math.PI * 1.6, 16);
      a.solid(0.3, 0.012, 0.055, 0.01, 0.006, 0);
    },
  },
  pillow: {
    name: "Подушка",
    density: 60,
    build(a) {
      a.rbox(mat("fabric", 0xe8e1d3), 0.5, 0.13, 0.34, 0.05, 0, 0.065, 0, 0, 0, 0, 4);
      a.box(mat("fabric", 0xcbd5d8), 0.46, 0.002, 0.012, 0, 0.133, 0.1);
      a.solid(0.5, 0.13, 0.34, 0, 0.065, 0);
    },
  },
  train: {
    name: "Игрушечный паровозик",
    density: 400,
    build(a) {
      const red = mat("plastic", 0xc4553f);
      a.rbox(red, 0.26, 0.07, 0.1, 0.01, -0.0, 0.065, 0);
      a.cyl(mat("plastic", 0x39414a), 0.035, 0.035, 0.15, 0.04, 0.12, 0, 20, 0, 0, HP);
      a.rbox(mat("plastic", 0xe3bb55), 0.09, 0.1, 0.1, 0.01, -0.09, 0.14, 0);
      a.cyl(mat("plastic", 0x39414a), 0.018, 0.024, 0.04, 0.1, 0.18, 0, 14);
      for (const x of [-0.07, 0.05, 0.1]) for (const z of [-0.055, 0.055]) a.cyl(mat("rubber", 0x2d3036), 0.024, 0.024, 0.014, x, 0.024, z, 16, HP);
      a.solid(0.28, 0.1, 0.1, 0, 0.075, 0);
      a.solid(0.1, 0.16, 0.1, -0.09, 0.15, 0);
    },
  },
  slab: {
    name: "Каменная плита",
    density: 500,
    maxWorld: 8.6,
    build(a) {
      const st = mat("concrete", 0xbdb5a6);
      a.box(st, 1, 0.03, 0.4, 0, 0.015, 0);
      a.box(mat("paint", 0xd99a2b), 1.002, 0.031, 0.035, 0, 0.0155, 0.15);
      a.box(mat("paint", 0xd99a2b), 1.002, 0.031, 0.035, 0, 0.0155, -0.15);
      a.solid(1, 0.03, 0.4, 0, 0.015, 0);
    },
  },
  cube: {
    name: "Металлический куб",
    density: 700,
    build(a) {
      const S = 0.3;
      a.rbox(mat("metal", 0x8e979e), S, S, S, 0.012, 0, S / 2, 0);
      for (let s = 0; s < 4; s++) {
        a.push(0, S / 2, 0, (s * Math.PI) / 2);
        a.box(mat("paint", 0xe08a3c), 0.12, 0.12, 0.006, 0, 0, S / 2 + 0.001);
        a.pop();
      }
      a.solid(S, S, S, 0, S / 2, 0);
    },
  },
  barrel: {
    name: "Бочка",
    density: 220,
    build(a) {
      const b = mat("paint", 0x4f7f9a);
      a.cyl(b, 0.25, 0.25, 0.6, 0, 0.3, 0, 28);
      for (const y of [0.1, 0.5]) a.cyl(mat("metal", 0x9aa1a8), 0.256, 0.256, 0.035, 0, y, 0, 28);
      a.cyl(mat("metal", 0x9aa1a8), 0.2, 0.2, 0.012, 0, 0.603, 0, 28);
      a.solidCyl(0.3, 0.25, 0, 0.3, 0);
    },
  },
};

export interface PropTemplate {
  def: PropDef;
  group: THREE.Group;
  cols: Asm["cols"];
  center: THREE.Vector3;
  half: THREE.Vector3;
  maxScale: number;
  minScale: number;
  volume: number; // м³ коллайдеров при масштабе 1
}
const tmpl = new Map<string, PropTemplate>();
export function getTemplate(kind: string, variant = 0): PropTemplate {
  const key = kind + ":" + variant;
  let t = tmpl.get(key);
  if (t) return t;
  const def = PROPS[kind];
  if (!def) throw new Error("неизвестный предмет " + kind);
  const a = new Asm();
  def.build(a, variant);
  const group = a.build();
  const { mn, mx } = colBounds(a.cols);
  const center = mn.clone().add(mx).multiplyScalar(0.5);
  const half = mx.clone().sub(mn).multiplyScalar(0.5);
  const maxDim = Math.max(half.x, half.y, half.z) * 2;
  let volume = 0;
  for (const c of a.cols) {
    if (c.t === "box") volume += 8 * c.h[0] * c.h[1] * c.h[2];
    else if (c.t === "cyl") volume += Math.PI * c.r * c.r * c.hh * 2;
    else volume += (4 / 3) * Math.PI * c.r ** 3;
  }
  t = {
    def,
    group,
    cols: a.cols,
    center,
    half,
    maxScale: Math.min(14, (def.maxWorld ?? 3.4) / maxDim),
    minScale: Math.max(0.18, (def.minWorld ?? 0.03) / maxDim),
    volume,
  };
  tmpl.set(key, t);
  return t;
}
