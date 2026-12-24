// Надёжные сохранения (двойной слот + контрольная сумма) и настройки.
export type Quality = "low" | "medium" | "high" | "ultra";

export interface Settings {
  quality: Quality;
  fps: 30 | 60 | 0; // 0 = без ограничения
  resScale: number; // 0.5..1
  fullscreen: boolean;
  music: number; // 0..1
  sfx: number; // 0..1
  sens: number; // 0.3..2.5
  glow: boolean;
  blur: boolean; // размытие фона интерфейса
  invertY: boolean;
  fov: number; // 60..100
  controls: "touch" | "keyboard";
  hudScale: number; // 0.8..1.4
}

export const DEFAULT_SETTINGS: Settings = {
  quality: "high",
  fps: 60,
  resScale: 1,
  fullscreen: false,
  music: 0.55,
  sfx: 0.7,
  sens: 1,
  glow: true,
  blur: true,
  invertY: false,
  fov: 74,
  controls: "keyboard",
  hudScale: 1,
};

function preferredControls(): Settings["controls"] {
  return typeof window !== "undefined" &&
    (window.matchMedia?.("(pointer: coarse)").matches || (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0))
    ? "touch"
    : "keyboard";
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

const mem: Record<string, string> = {};
const store = {
  get(k: string): string | null {
    try {
      const v = localStorage.getItem(k);
      return v ?? mem[k] ?? null;
    } catch {
      return mem[k] ?? null;
    }
  },
  set(k: string, v: string) {
    mem[k] = v;
    try {
      localStorage.setItem(k, v);
    } catch {
      /* хранилище недоступно — остаётся копия в памяти */
    }
  },
  del(k: string) {
    delete mem[k];
    try {
      localStorage.removeItem(k);
    } catch {
      /* ignore */
    }
  },
};

export function loadSettings(): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS, controls: preferredControls() };
  try {
    const raw = store.get("bs_settings_v1");
    if (raw) {
      const o = JSON.parse(raw) as Partial<Settings>;
      if (o.quality && ["low", "medium", "high", "ultra"].includes(o.quality)) s.quality = o.quality;
      if (o.fps === 30 || o.fps === 60 || o.fps === 0) s.fps = o.fps;
      if (typeof o.resScale === "number") s.resScale = clamp(o.resScale, 0.5, 1);
      if (typeof o.fullscreen === "boolean") s.fullscreen = o.fullscreen;
      if (typeof o.music === "number") s.music = clamp(o.music, 0, 1);
      if (typeof o.sfx === "number") s.sfx = clamp(o.sfx, 0, 1);
      if (typeof o.sens === "number") s.sens = clamp(o.sens, 0.3, 2.5);
      if (typeof o.glow === "boolean") s.glow = o.glow;
      if (typeof o.blur === "boolean") s.blur = o.blur;
      if (typeof o.invertY === "boolean") s.invertY = o.invertY;
      if (typeof o.fov === "number") s.fov = clamp(o.fov, 60, 100);
      if (o.controls === "touch" || o.controls === "keyboard") s.controls = o.controls;
      else if (o.controls === "auto") s.controls = preferredControls();
      else if (o.controls === "mouse") s.controls = "keyboard";
      if (typeof o.hudScale === "number") s.hudScale = clamp(o.hudScale, 0.8, 1.4);
    }
  } catch {
    /* повреждённые настройки — берём умолчания */
  }
  return s;
}

export function saveSettings(s: Settings) {
  store.set("bs_settings_v1", JSON.stringify(s));
}

export interface SaveData {
  v: 1;
  seq: number;
  solved: string[];
  room: string; // комната последнего чекпоинта
  playTime: number; // секунды активной игры
  hintCounts: Record<string, number>;
  tutorialDone: boolean;
  started: boolean;
  finished: boolean;
}

export const newSave = (): SaveData => ({
  v: 1,
  seq: 0,
  solved: [],
  room: "r01",
  playTime: 0,
  hintCounts: {},
  tutorialDone: false,
  started: false,
  finished: false,
});

function hash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

function readSlot(k: string): SaveData | null {
  try {
    const raw = store.get(k);
    if (!raw) return null;
    const i = raw.indexOf("|");
    if (i < 0) return null;
    const sum = raw.slice(0, i);
    const body = raw.slice(i + 1);
    if (hash(body) !== sum) return null;
    const d = JSON.parse(body) as SaveData;
    if (d.v !== 1 || !Array.isArray(d.solved) || typeof d.room !== "string") return null;
    return d;
  } catch {
    return null;
  }
}

export const SaveManager = {
  load(): SaveData | null {
    const a = readSlot("bs_save_a");
    const b = readSlot("bs_save_b");
    if (a && b) return a.seq >= b.seq ? a : b;
    return a ?? b;
  },
  save(d: SaveData) {
    // пишем в слот, который НЕ содержит самое свежее валидное сохранение
    const a = readSlot("bs_save_a");
    const b = readSlot("bs_save_b");
    const next = Math.max(a?.seq ?? 0, b?.seq ?? 0) + 1;
    d.seq = next;
    const body = JSON.stringify(d);
    const target = !a ? "bs_save_a" : !b ? "bs_save_b" : a.seq < b.seq ? "bs_save_a" : "bs_save_b";
    store.set(target, hash(body) + "|" + body);
  },
  clear() {
    store.del("bs_save_a");
    store.del("bs_save_b");
  },
  setFeedback(v: "yes" | "no", time: number) {
    try {
      const raw = store.get("bs_stats_v1");
      const o = raw ? JSON.parse(raw) : { feedback: [] };
      o.feedback.push({ v, time, at: Date.now() });
      store.set("bs_stats_v1", JSON.stringify(o));
    } catch {
      /* ignore */
    }
  },
};

export function fmtTime(sec: number): string {
  sec = Math.max(0, Math.floor(sec));
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  const s = sec % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return h > 0 ? `${h}:${p(m)}:${p(s)}` : `${p(m)}:${p(s)}`;
}
