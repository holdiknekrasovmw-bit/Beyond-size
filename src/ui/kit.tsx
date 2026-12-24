import { useEffect, useRef, useState, type ReactNode } from "react";
import { audio } from "../game/audio";

export const cx = (...a: (string | false | undefined | null)[]) => a.filter(Boolean).join(" ");

export function Btn({
  children,
  onClick,
  disabled,
  variant = "solid",
  size = "md",
  className,
}: {
  children: ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  variant?: "solid" | "ghost" | "quiet";
  size?: "md" | "lg" | "sm";
  className?: string;
}) {
  return (
    <button
      disabled={disabled}
      onClick={() => {
        if (disabled) return;
        audio.unlock();
        audio.sfx("ui");
        onClick?.();
      }}
      className={cx(
        "select-none rounded-full font-medium tracking-wide transition-all duration-200 ease-out active:scale-[0.97] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#e9c99a]",
        size === "lg" && "px-9 py-3.5 text-[1.05rem]",
        size === "md" && "px-7 py-2.5 text-[0.98rem]",
        size === "sm" && "px-4 py-1.5 text-[0.85rem]",
        variant === "solid" && "bg-[#efe3cc] text-[#3a2d22] shadow-[0_6px_18px_rgba(20,12,6,0.28)] hover:bg-[#f8eedb] hover:-translate-y-px",
        variant === "ghost" && "border border-[#efe3cc]/60 bg-[#1f1812]/35 text-[#f3ead8] backdrop-blur-sm hover:bg-[#efe3cc]/15 hover:border-[#efe3cc]",
        variant === "quiet" && "text-[#f3ead8]/80 hover:text-[#fff6e4] hover:bg-[#efe3cc]/10",
        disabled && "!opacity-35 !cursor-not-allowed hover:!translate-y-0 hover:!bg-inherit",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Toggle({ value, onChange, label }: { value: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <div className="flex items-center justify-between gap-6 py-2.5">
      <span className="text-[0.95rem] text-[#3a2d22]">{label}</span>
      <button
        role="switch"
        aria-checked={value}
        onClick={() => {
          audio.sfx("ui");
          onChange(!value);
        }}
        className={cx("relative h-7 w-12 shrink-0 rounded-full transition-colors duration-200", value ? "bg-[#8aa592]" : "bg-[#cdbfa6]")}
      >
        <span className={cx("absolute top-0.5 h-6 w-6 rounded-full bg-[#fbf5e8] shadow transition-all duration-200", value ? "left-[1.4rem]" : "left-0.5")} />
      </button>
    </div>
  );
}

export function Slider({ value, min, max, step = 0.01, onChange, label, fmt }: { value: number; min: number; max: number; step?: number; onChange: (v: number) => void; label: string; fmt?: (v: number) => string }) {
  const ref = useRef<HTMLDivElement>(null);
  const drag = useRef(false);
  const set = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    const t = Math.min(1, Math.max(0, (clientX - r.left) / r.width));
    const v = min + t * (max - min);
    onChange(Math.round(v / step) * step);
  };
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <div className="py-2.5">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[0.95rem] text-[#3a2d22]">{label}</span>
        <span className="text-[0.85rem] tabular-nums text-[#7a6a58]">{fmt ? fmt(value) : Math.round(pct) + "%"}</span>
      </div>
      <div
        ref={ref}
        className="relative h-7 touch-none cursor-pointer"
        onPointerDown={(e) => {
          drag.current = true;
          (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
          set(e.clientX);
        }}
        onPointerMove={(e) => drag.current && set(e.clientX)}
        onPointerUp={() => {
          drag.current = false;
          audio.sfx("ui");
        }}
      >
        <div className="absolute left-0 right-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#d9ccb3]" />
        <div className="absolute left-0 top-1/2 h-1.5 -translate-y-1/2 rounded-full bg-[#8aa592]" style={{ width: pct + "%" }} />
        <div className="absolute top-1/2 h-5 w-5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[#fbf5e8] shadow-[0_2px_6px_rgba(40,25,10,0.35)]" style={{ left: pct + "%" }} />
      </div>
    </div>
  );
}

export function Choice<T extends string | number>({ value, options, onChange, label }: { value: T; options: { v: T; t: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="py-2.5">
      <div className="mb-2 text-[0.95rem] text-[#3a2d22]">{label}</div>
      <div className="flex flex-wrap gap-1.5 rounded-2xl bg-[#e6dac2] p-1">
        {options.map((o) => (
          <button
            key={String(o.v)}
            onClick={() => {
              audio.sfx("ui");
              onChange(o.v);
            }}
            className={cx(
              "min-w-[3.6rem] flex-1 rounded-xl px-3 py-1.5 text-[0.88rem] transition-all duration-200",
              o.v === value ? "bg-[#fbf5e8] text-[#3a2d22] shadow-[0_2px_8px_rgba(40,25,10,0.2)]" : "text-[#6f5f4c] hover:bg-[#efe5d0]",
            )}
          >
            {o.t}
          </button>
        ))}
      </div>
    </div>
  );
}

export function Modal({ children, onClose }: { children: ReactNode; onClose?: () => void }) {
  const [show, setShow] = useState(false);
  useEffect(() => {
    const t = requestAnimationFrame(() => setShow(true));
    return () => cancelAnimationFrame(t);
  }, []);
  return (
    <div className={cx("absolute inset-0 z-50 flex items-center justify-center bg-[#140e08]/55 p-4 transition-opacity duration-300", show ? "opacity-100" : "opacity-0")} onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className={cx("max-h-full w-full max-w-md overflow-auto rounded-[28px] bg-[#f6eddb] p-7 text-[#3a2d22] shadow-[0_24px_60px_rgba(10,6,2,0.5)] transition-all duration-300", show ? "translate-y-0 scale-100" : "translate-y-3 scale-95")}>
        {children}
      </div>
    </div>
  );
}

export function Confirm({ text, yes, no, onYes, onNo }: { text: string; yes: string; no: string; onYes: () => void; onNo: () => void }) {
  return (
    <Modal>
      <p className="mb-6 text-center font-serif text-[1.25rem] leading-snug">{text}</p>
      <div className="flex flex-col gap-2.5 sm:flex-row sm:justify-center">
        <button onClick={onNo} className="rounded-full bg-[#3a2d22] px-6 py-2.5 text-[#f6eddb] transition hover:bg-[#51402f] active:scale-[0.97]">
          {no}
        </button>
        <button onClick={onYes} className="rounded-full border border-[#3a2d22]/40 px-6 py-2.5 text-[#3a2d22] transition hover:bg-[#3a2d22]/10 active:scale-[0.97]">
          {yes}
        </button>
      </div>
    </Modal>
  );
}
