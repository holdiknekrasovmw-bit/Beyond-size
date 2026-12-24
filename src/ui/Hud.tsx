import { useRef, useState, type PointerEvent, type ReactNode } from "react";
import { cx } from "./kit";
import type { Ctrl, Game } from "../game/engine";

export interface HudState {
  cross: "idle" | "hover" | "held" | "blocked" | "use";
  prompt: string | null;
  mass: string | null;
  hint: { text: string; n: number } | null;
  toast: { text: string; k: number } | null;
  title: { idx: number; name: string; k: number } | null;
  roomIdx: number;
  hintsUsed: number;
}

function Crosshair({ s }: { s: HudState["cross"] }) {
  const col = s === "blocked" ? "#ff9a8a" : s === "use" ? "#9fe8b0" : s === "held" ? "#ffe3a8" : "#f6eddb";
  const size = s === "idle" ? 6 : s === "held" ? 22 : 16;
  return (
    <div className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
      <div
        className="rounded-full border-[2px] transition-all duration-150"
        style={{ width: size, height: size, borderColor: col, background: s === "idle" ? col : "transparent", opacity: s === "idle" ? 0.75 : 0.95, boxShadow: "0 0 6px rgba(0,0,0,0.5)" }}
      />
    </div>
  );
}

function RoundBtn({ children, onDown, className, label, style }: { children: ReactNode; onDown: () => void; className?: string; label?: string; style?: React.CSSProperties }) {
  const [down, setDown] = useState(false);
  return (
    <button
      type="button"
      aria-label={label}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        setDown(true);
        onDown();
      }}
      onPointerUp={() => setDown(false)}
      onPointerLeave={() => setDown(false)}
      onPointerCancel={() => setDown(false)}
      onContextMenu={(e) => e.preventDefault()}
      className={cx("pointer-events-auto flex select-none items-center justify-center rounded-full border border-[#f6eddb]/30 bg-[#1c1610]/55 text-[#f6eddb] backdrop-blur-md transition-transform duration-100", down && "scale-90 bg-[#f6eddb]/30", className)}
      style={{ touchAction: "none", ...style }}
    >
      {children}
    </button>
  );
}

export function Hud({ s, ctrl, hudScale, onPause, onHint, onFullscreen, onCloseHint, game }: { s: HudState; ctrl: Ctrl; hudScale: number; onPause: () => void; onHint: () => void; onFullscreen: () => void; onCloseHint: () => void; game: Game }) {
  const touch = ctrl === "touch";
  const hs = hudScale;
  const btn = (touch ? 3.2 : 2.7) * hs;
  const hintKey = ctrl === "keyboard" ? "ПКМ / H" : "";
  return (
    <div className="pointer-events-none absolute inset-0 z-20 overflow-hidden" style={{ ["--hs" as string]: String(hs) }}>
      <Crosshair s={s.cross} />
      {s.prompt && !touch && (
        <div className="absolute left-1/2 top-1/2 mt-7 -translate-x-1/2 rounded-full bg-[#14100b]/60 px-4 py-1.5 text-[0.92rem] text-[#f6eddb] backdrop-blur-sm">
          {s.prompt}
          {ctrl === "keyboard" ? " · E" : ""}
        </div>
      )}
      {s.mass && <div className="absolute left-1/2 top-1/2 -ml-0 mt-[4.2rem] -translate-x-1/2 rounded-full bg-[#14100b]/60 px-3 py-1 text-[0.85rem] tabular-nums text-[#ffe3a8] backdrop-blur-sm">{s.mass}</div>}
      {/* верхняя панель: номер комнаты слева, кнопки справа */}
      <div className="absolute left-0 right-0 top-0 flex items-start justify-between gap-3 px-[max(1.1rem,env(safe-area-inset-left))] pr-[max(1.1rem,env(safe-area-inset-right))] pt-[max(0.9rem,env(safe-area-inset-top))]">
        <div className="rounded-full bg-[#14100b]/50 px-3.5 py-1.5 text-[0.85rem] tracking-wide text-[#f6eddb]/90 backdrop-blur-sm">
          {String(s.roomIdx + 1).padStart(2, "0")} / 50
        </div>
        <div className="flex items-center gap-2.5">
          <RoundBtn onDown={onHint} label="Подсказка" className="!rounded-full gap-1.5 px-4" style={{ height: btn + "rem" }}>
            <span className="text-[1.05rem] leading-none">💡</span>
            <span className="text-[0.88rem] font-medium">{touch ? "Подсказка" : "Подсказка " + hintKey}</span>
            <span className="rounded-full bg-[#f6eddb]/20 px-1.5 text-[0.75rem] tabular-nums">{s.hintsUsed}/2</span>
          </RoundBtn>
          <RoundBtn onDown={onFullscreen} label="Полный экран" style={{ width: btn + "rem", height: btn + "rem" }}>
            <span className="text-[1.15rem] leading-none">⛶</span>
          </RoundBtn>
          <RoundBtn onDown={onPause} label="Пауза" style={{ width: btn + "rem", height: btn + "rem" }}>
            <span className="text-[1rem] font-bold leading-none">❚❚</span>
          </RoundBtn>
        </div>
      </div>
      {s.title && (
        <div key={s.title.k} className="absolute left-1/2 top-[22%] -translate-x-1/2 animate-[titlein_3.6s_ease-out_forwards] text-center">
          <div className="text-[0.72rem] uppercase tracking-[0.4em] text-[#d9c59f]/90">камера {String(s.title.idx + 1).padStart(2, "0")}</div>
          <div className="font-serif text-[clamp(1.6rem,4.5vw,2.6rem)] text-[#f6eddb]" style={{ textShadow: "0 3px 18px rgba(0,0,0,0.7)" }}>
            {s.title.name}
          </div>
        </div>
      )}
      {s.hint && (
        <div className="absolute left-1/2 top-[max(4.8rem,calc(env(safe-area-inset-top)+4.2rem))] w-[min(34rem,88vw)] -translate-x-1/2">
          <div className="pointer-events-auto rounded-2xl border border-[#e9c99a]/40 bg-[#1c1610]/85 p-4 pr-11 text-[#f6eddb] shadow-xl backdrop-blur-md">
            <div className="mb-1 text-[0.72rem] uppercase tracking-[0.22em] text-[#e9c99a]">Подсказка {s.hint.n} из 2</div>
            <p className="text-[1rem] leading-snug">{s.hint.text}</p>
            <button onClick={onCloseHint} className="absolute right-2 top-2 flex h-9 w-9 items-center justify-center rounded-full text-[1.05rem] text-[#f6eddb]/70 hover:bg-[#f6eddb]/10" aria-label="Скрыть подсказку">
              ✕
            </button>
          </div>
        </div>
      )}
      {s.toast && (
        <div key={s.toast.k} className="absolute left-1/2 bottom-[max(2rem,15%)] -translate-x-1/2 animate-[toast_2.4s_ease-out_forwards] rounded-full bg-[#14100b]/75 px-5 py-2 text-[0.95rem] text-[#f6eddb] backdrop-blur-sm">
          {s.toast.text}
        </div>
      )}
      {touch && <TouchControls g={game} hs={hs} prompt={s.prompt} held={s.cross === "held" || s.cross === "blocked"} />}
    </div>
  );
}

function TouchControls({ g, hs, prompt, held }: { g: Game; hs: number; prompt: string | null; held: boolean }) {
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const stick = useRef<{ id: number; cx: number; cy: number } | null>(null);
  const look = useRef<{ id: number; x: number; y: number } | null>(null);
  const R = 58 * hs;
  const sDown = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    stick.current = { id: e.pointerId, cx: r.left + r.width / 2, cy: r.top + r.height / 2 };
    e.currentTarget.setPointerCapture(e.pointerId);
    sMove(e);
  };
  const sMove = (e: PointerEvent<HTMLDivElement>) => {
    const s = stick.current;
    if (!s || s.id !== e.pointerId) return;
    let dx = e.clientX - s.cx;
    let dy = e.clientY - s.cy;
    const l = Math.hypot(dx, dy);
    if (l > R) {
      dx = (dx / l) * R;
      dy = (dy / l) * R;
    }
    setKnob({ x: dx, y: dy });
    g.touchMove = { x: dx / R, y: -dy / R };
    g.touchSprint = l > R * 1.05;
  };
  const sUp = (e: PointerEvent<HTMLDivElement>) => {
    if (stick.current?.id !== e.pointerId) return;
    stick.current = null;
    setKnob({ x: 0, y: 0 });
    g.touchMove = { x: 0, y: 0 };
    g.touchSprint = false;
  };
  const base = `max(1.6rem, 5vw)`;
  const bottom = `max(1.8rem, 11vh)`;
  return (
    <div className="pointer-events-none absolute inset-0">
      <div
        className="pointer-events-auto absolute bottom-0 right-0 top-[5.5rem] w-[60%]"
        style={{ touchAction: "none" }}
        onPointerDown={(e) => {
          if (e.pointerType !== "touch") return;
          look.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (e.pointerType !== "touch") return;
          const l = look.current;
          if (!l || l.id !== e.pointerId) return;
          g.touchLook(e.clientX - l.x, e.clientY - l.y);
          l.x = e.clientX;
          l.y = e.clientY;
        }}
        onPointerUp={(e) => {
          if (look.current?.id === e.pointerId) look.current = null;
        }}
        onPointerCancel={(e) => {
          if (look.current?.id === e.pointerId) look.current = null;
        }}
      />
      <div
        className="pointer-events-auto absolute flex items-center justify-center rounded-full border border-[#f6eddb]/25 bg-[#1c1610]/40 backdrop-blur-md"
        style={{ left: base, bottom, width: R * 2 + 28, height: R * 2 + 28, touchAction: "none" }}
        onPointerDown={sDown}
        onPointerMove={sMove}
        onPointerUp={sUp}
        onPointerCancel={sUp}
      >
        <div className="rounded-full bg-[#f6eddb]/55 shadow-lg" style={{ width: R * 0.95, height: R * 0.95, transform: `translate(${knob.x}px, ${knob.y}px)` }} />
      </div>
      {/* кнопки действий — справа по центру высоты, не у самого края */}
      <RoundBtn onDown={() => g.touchAction()} label="Действие" className={cx("flex-col text-center", held ? "!bg-[#e9c99a]/45" : prompt ? "!bg-[#9fe8b0]/30" : "")} style={{ position: "absolute", right: base, bottom, width: 5.6 * hs + "rem", height: 5.6 * hs + "rem" }}>
        <span className="text-[1.5rem] leading-none">✋</span>
        <span className="mt-0.5 max-w-[4.8rem] truncate text-[0.7rem] leading-none">{prompt ?? "Взять"}</span>
      </RoundBtn>
      <RoundBtn onDown={() => g.touchJump()} label="Прыжок" style={{ position: "absolute", right: `calc(${base} + ${6.3 * hs}rem)`, bottom: `calc(${bottom} + ${0.2 * hs}rem)`, width: 4.2 * hs + "rem", height: 4.2 * hs + "rem" }}>
        <span className="text-[1.4rem] leading-none">⤒</span>
      </RoundBtn>
      <RoundBtn onDown={() => g.touchRotate()} label="Повернуть предмет" style={{ position: "absolute", right: `calc(${base} + ${0.7 * hs}rem)`, bottom: `calc(${bottom} + ${6.2 * hs}rem)`, width: 3.6 * hs + "rem", height: 3.6 * hs + "rem" }}>
        <span className="text-[1.3rem] leading-none">⟳</span>
      </RoundBtn>
    </div>
  );
}
