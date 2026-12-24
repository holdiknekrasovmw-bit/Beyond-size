import { useEffect, useState, type ReactNode } from "react";
import { Btn, cx } from "./kit";
import { fmtTime } from "../game/save";
import { ROOM_COUNT, roomId } from "../game/engine";
import { SPECS } from "../rooms";

const TIPS = [
  "Чем дальше вы смотрите, держа предмет, тем крупнее он становится.",
  "Сначала посмотрите на комнату целиком — у каждой задачи есть логичное решение.",
  "Вес предмета растёт вместе с размером очень быстро.",
  "Подсказки доступны только по кнопке — по две на комнату.",
  "Узкие проходы достаточно широки: вы в них помещаетесь.",
];
export const SECTORS = ["Калибровка", "Весовая", "Шлюзы", "Перспектива", "Механизмы", "Узлы", "Атриум", "Глубины", "Архив", "Ядро"];

export function Loading({ progress, done, onFinished }: { progress: number; done: boolean; onFinished: () => void }) {
  const [tip, setTip] = useState(0);
  const [out, setOut] = useState(false);
  useEffect(() => {
    const t = setInterval(() => setTip((x) => (x + 1) % TIPS.length), 3200);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (!done) return;
    const a = setTimeout(() => setOut(true), 250);
    const b = setTimeout(onFinished, 900);
    return () => {
      clearTimeout(a);
      clearTimeout(b);
    };
  }, [done, onFinished]);
  return (
    <div className={cx("absolute inset-0 z-[80] flex flex-col items-center justify-center bg-[#14110d] transition-opacity duration-700", out ? "pointer-events-none opacity-0" : "opacity-100")}>
      <h1 className="font-serif text-[clamp(2.2rem,8vw,4rem)] font-semibold leading-none tracking-[0.12em] text-[#f6eddb]">BEYOND SIZE</h1>
      <div className="mt-2 text-[0.8rem] uppercase tracking-[0.4em] text-[#d9c59f]/70">испытательные камеры</div>
      <div className="mt-10 h-[3px] w-[min(22rem,70vw)] overflow-hidden rounded-full bg-[#efe3cc]/15">
        <div className="h-full rounded-full bg-[#efe3cc] transition-[width] duration-300" style={{ width: Math.round(progress * 100) + "%" }} />
      </div>
      <p className="mt-6 h-12 max-w-[min(30rem,80vw)] text-center font-serif text-[1rem] italic leading-snug text-[#efe3cc]/75">{TIPS[tip]}</p>
    </div>
  );
}

export function MainMenu({ canContinue, onPlay, onContinue, onRooms, onSettings, onHow, onFullscreen, onExit, blur, show }: { canContinue: boolean; onPlay: () => void; onContinue: () => void; onRooms: () => void; onSettings: () => void; onHow: () => void; onFullscreen: () => void; onExit: () => void; blur: boolean; show: boolean }) {
  return (
    <div className={cx("absolute inset-0 z-40 flex items-stretch transition-opacity duration-700", show ? "opacity-100" : "pointer-events-none opacity-0")}>
      <div
        className={cx("flex h-full w-full max-w-[28rem] flex-col justify-center overflow-y-auto pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(2rem,env(safe-area-inset-left))] pr-6 pt-[max(1rem,env(safe-area-inset-top))]", blur && "backdrop-blur-[3px]")}
        style={{ background: "linear-gradient(to right, rgba(14,10,6,0.88), rgba(14,10,6,0.6) 75%, rgba(14,10,6,0))" }}
      >
        <div className="mb-1 text-[0.72rem] uppercase tracking-[0.42em] text-[#d9c59f]/80">50 испытательных камер</div>
        <h1 className="font-serif text-[clamp(2.4rem,7vw,4.2rem)] font-semibold leading-[0.95] tracking-[0.04em] text-[#f6eddb]" style={{ textShadow: "0 4px 24px rgba(0,0,0,0.5)" }}>
          BEYOND
          <br />
          SIZE
        </h1>
        <div className="mb-6 mt-4 h-px w-24 bg-[#d9c59f]/60" />
        <div className="flex w-64 flex-col gap-2.5">
          <Btn size="lg" onClick={onPlay}>
            Новая игра
          </Btn>
          <Btn size="lg" variant="ghost" onClick={onContinue} disabled={!canContinue}>
            Продолжить
          </Btn>
          <Btn size="lg" variant="ghost" onClick={onRooms}>
            Комнаты
          </Btn>
          <div className="flex gap-2.5">
            <Btn size="md" variant="ghost" className="flex-1 !px-3" onClick={onSettings}>
              Настройки
            </Btn>
            <Btn size="md" variant="ghost" className="flex-1 !px-3" onClick={onHow}>
              Как играть
            </Btn>
          </div>
          {!(window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.() && (
            <a href="BEYOND-SIZE.apk" download className="rounded-full border border-[#e9c99a]/50 px-4 py-2 text-center text-[0.85rem] text-[#e9c99a] transition hover:bg-[#e9c99a]/10">
              Скачать APK для Android
            </a>
          )}
          <div className="flex gap-2.5">
            <Btn size="md" variant="quiet" className="flex-1 !px-3" onClick={onFullscreen}>
              Полный экран
            </Btn>
            <Btn size="md" variant="quiet" className="flex-1 !px-3" onClick={onExit}>
              Выход
            </Btn>
          </div>
        </div>
      </div>
    </div>
  );
}

function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean }) {
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0e0a06]/65 p-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-[2px]">
      <div className={cx("flex max-h-full w-full flex-col overflow-hidden rounded-[26px] bg-[#f6eddb] text-[#3a2d22] shadow-[0_24px_60px_rgba(10,6,2,0.5)]", wide ? "max-w-4xl" : "max-w-xl")}>
        <div className="flex items-center justify-between px-6 pb-2 pt-5">
          <h2 className="font-serif text-[1.6rem] leading-none tracking-wide">{title}</h2>
          <button onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-full text-[1.3rem] leading-none text-[#6f5f4c] transition hover:bg-[#3a2d22]/10" aria-label="Закрыть">
            ✕
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-6 pb-6">{children}</div>
      </div>
    </div>
  );
}

export function RoomsScreen({ unlocked, solved, hints, current, onPick, onClose }: { unlocked: number; solved: Set<string>; hints: (i: number) => number; current: number; onPick: (i: number) => void; onClose: () => void }) {
  return (
    <Sheet title="Комнаты" onClose={onClose} wide>
      <p className="mb-3 text-[0.9rem] text-[#7a6a58]">Открыты пройденные камеры и следующая. Счётчик подсказок у каждой комнаты свой и сохраняется.</p>
      {SECTORS.map((s, si) => (
        <div key={s} className="mb-4">
          <div className="mb-1.5 text-[0.75rem] font-semibold uppercase tracking-[0.18em] text-[#8a7a64]">
            {si + 1}. {s}
          </div>
          <div className="grid grid-cols-5 gap-2">
            {Array.from({ length: 5 }, (_, k) => si * 5 + k)
              .filter((i) => i < ROOM_COUNT)
              .map((i) => {
                const ok = i < unlocked;
                const done = solved.has(roomId(i));
                const hu = hints(i);
                return (
                  <button
                    key={i}
                    disabled={!ok}
                    onClick={() => onPick(i)}
                    className={cx(
                      "flex min-h-[4.2rem] flex-col items-start justify-between rounded-2xl border p-2.5 text-left transition active:scale-[0.97]",
                      ok ? "border-[#3a2d22]/20 bg-[#fbf5e8] hover:bg-white" : "cursor-not-allowed border-transparent bg-[#e6dac2]/60 opacity-50",
                      i === current && "ring-2 ring-[#8aa592]",
                    )}
                  >
                    <span className="flex w-full items-center justify-between text-[0.95rem] font-semibold">
                      {String(i + 1).padStart(2, "0")}
                      <span className="text-[0.8rem]">{done ? "✓" : ok ? "" : "🔒"}</span>
                    </span>
                    <span className="w-full truncate text-[0.74rem] leading-tight text-[#6f5f4c]">{SPECS[i].name}</span>
                    {ok && <span className="text-[0.68rem] text-[#9a8a74]">подсказки {hu}/2</span>}
                  </button>
                );
              })}
          </div>
        </div>
      ))}
    </Sheet>
  );
}

export function HowTo({ onClose }: { onClose: () => void }) {
  const Row = ({ k, t }: { k: string; t: string }) => (
    <div className="flex items-baseline gap-3 border-b border-[#3a2d22]/10 py-1.5 text-[0.92rem]">
      <span className="w-40 shrink-0 font-semibold text-[#3a2d22]">{k}</span>
      <span className="text-[#6f5f4c]">{t}</span>
    </div>
  );
  return (
    <Sheet title="Как играть" onClose={onClose}>
      <p className="mb-3 text-[0.95rem] leading-snug text-[#5a4a38]">Выйдите из каждой камеры. Предмет, который вы держите, становится крупнее при взгляде вдаль и мельче вблизи — воспользуйтесь этим.</p>
      <h3 className="mt-2 text-[0.75rem] font-semibold uppercase tracking-[0.18em] text-[#8a7a64]">Мышь</h3>
      <Row k="WASD / Shift" t="ходьба / бег" />
      <Row k="Мышь" t="обзор" />
      <Row k="ЛКМ" t="взять, отпустить, нажать" />
      <Row k="ПКМ" t="подсказка (до двух на комнату)" />
      <Row k="Пробел / колесо" t="прыжок / поворот предмета" />
      <h3 className="mt-4 text-[0.75rem] font-semibold uppercase tracking-[0.18em] text-[#8a7a64]">Клавиатура</h3>
      <Row k="WASD" t="ходьба" />
      <Row k="Стрелки" t="обзор" />
      <Row k="E / Enter" t="взять, отпустить, нажать" />
      <Row k="H" t="подсказка" />
      <Row k="Q / R, Пробел" t="поворот предмета, прыжок" />
      <h3 className="mt-4 text-[0.75rem] font-semibold uppercase tracking-[0.18em] text-[#8a7a64]">Сенсорный экран</h3>
      <Row k="Левый стик" t="ходьба" />
      <Row k="Правая часть экрана" t="обзор" />
      <Row k="Большая кнопка" t="взять / отпустить / нажать" />
      <Row k="Кнопка «Подсказка»" t="подсказка в текущей комнате" />
    </Sheet>
  );
}

export function PauseMenu({ onResume, onRestart, onReturn, onRooms, onSettings, onHow, onMenu }: { onResume: () => void; onRestart: () => void; onReturn: () => void; onRooms: () => void; onSettings: () => void; onHow: () => void; onMenu: () => void }) {
  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-[#0e0a06]/60 p-4 backdrop-blur-[3px]">
      <div className="w-[min(21rem,92vw)] rounded-[26px] bg-[#f6eddb] p-6 text-[#3a2d22] shadow-[0_24px_60px_rgba(10,6,2,0.5)]">
        <h2 className="mb-4 text-center font-serif text-[1.6rem] tracking-wide">Пауза</h2>
        <div className="flex flex-col gap-2">
          <Btn size="md" className="!bg-[#3a2d22] !text-[#f6eddb] !shadow-none" onClick={onResume}>
            Продолжить
          </Btn>
          <Btn size="md" variant="ghost" className="!border-[#3a2d22]/30 !bg-transparent !text-[#3a2d22]" onClick={onRestart}>
            Перезапустить комнату
          </Btn>
          <Btn size="md" variant="ghost" className="!border-[#3a2d22]/30 !bg-transparent !text-[#3a2d22]" onClick={onReturn}>
            Вернуть предметы на места
          </Btn>
          <Btn size="md" variant="ghost" className="!border-[#3a2d22]/30 !bg-transparent !text-[#3a2d22]" onClick={onRooms}>
            Комнаты
          </Btn>
          <div className="flex gap-2">
            <Btn size="md" variant="ghost" className="flex-1 !border-[#3a2d22]/30 !bg-transparent !px-3 !text-[#3a2d22]" onClick={onSettings}>
              Настройки
            </Btn>
            <Btn size="md" variant="ghost" className="flex-1 !border-[#3a2d22]/30 !bg-transparent !px-3 !text-[#3a2d22]" onClick={onHow}>
              Помощь
            </Btn>
          </div>
          <Btn size="md" variant="quiet" className="!text-[#3a2d22]/75 hover:!bg-[#3a2d22]/10" onClick={onMenu}>
            В главное меню
          </Btn>
        </div>
      </div>
    </div>
  );
}

export function EndScreen({ time, hintsUsed, onMenu }: { time: number; hintsUsed: number; onMenu: () => void }) {
  return (
    <div className="absolute inset-0 z-50 flex flex-col items-center justify-center bg-[#0e0a06]/70 p-6 text-center backdrop-blur-[3px]">
      <div className="text-[0.75rem] uppercase tracking-[0.4em] text-[#d9c59f]/80">испытание завершено</div>
      <h2 className="mt-2 font-serif text-[clamp(2rem,6vw,3.4rem)] font-semibold text-[#f6eddb]">Вы вышли за пределы размера</h2>
      <p className="mt-4 max-w-md text-[1rem] leading-relaxed text-[#efe3cc]/85">Все {ROOM_COUNT} камер пройдены.</p>
      <div className="mt-5 flex gap-8 text-[#f6eddb]">
        <div>
          <div className="text-[0.7rem] uppercase tracking-[0.2em] text-[#d9c59f]/70">время</div>
          <div className="font-serif text-[1.6rem]">{fmtTime(time)}</div>
        </div>
        <div>
          <div className="text-[0.7rem] uppercase tracking-[0.2em] text-[#d9c59f]/70">подсказок</div>
          <div className="font-serif text-[1.6rem]">{hintsUsed}</div>
        </div>
      </div>
      <div className="mt-8">
        <Btn size="lg" onClick={onMenu}>
          В главное меню
        </Btn>
      </div>
    </div>
  );
}
