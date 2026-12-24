import type { Settings as S, Quality } from "../game/save";
import type { Ctrl } from "../game/engine";
import { Btn, Choice, Slider, Toggle } from "./kit";

const CTRL_NAME: Record<Ctrl, string> = { touch: "сенсорное", keyboard: "клавиатура", mouse: "мышь" };

function Section({ children }: { children: string }) {
  return <h3 className="mb-1 mt-4 border-b border-[#3a2d22]/15 pb-1.5 text-[0.78rem] font-semibold uppercase tracking-[0.18em] text-[#8a7a64] first:mt-0">{children}</h3>;
}

export function SettingsPanel({ value, onChange, onClose, ctrl, fullscreen, onFullscreen }: { value: S; onChange: (s: S) => void; onClose: () => void; ctrl: Ctrl; fullscreen: boolean; onFullscreen: () => void }) {
  const set = <K extends keyof S>(k: K, v: S[K]) => onChange({ ...value, [k]: v });
  return (
    <div className="absolute inset-0 z-50 flex items-center justify-center bg-[#0e0a06]/60 p-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur-[2px]">
      <div className="flex max-h-full w-full max-w-3xl flex-col overflow-hidden rounded-[26px] bg-[#f6eddb] text-[#3a2d22] shadow-[0_24px_60px_rgba(10,6,2,0.5)]">
        <div className="flex items-center justify-between px-6 pb-3 pt-5">
          <h2 className="font-serif text-[1.6rem] leading-none tracking-wide">Настройки</h2>
          <button onClick={onClose} className="flex h-11 w-11 items-center justify-center rounded-full text-[1.3rem] leading-none text-[#6f5f4c] transition hover:bg-[#3a2d22]/10" aria-label="Закрыть">
            ✕
          </button>
        </div>
        <div className="grid flex-1 gap-x-10 overflow-y-auto px-6 pb-2 md:grid-cols-2">
          <div>
            <Section>Управление</Section>
            <Choice<S["controls"]>
              label="Способ управления"
              value={value.controls}
              onChange={(v) => set("controls", v)}
              options={[
                { v: "auto", t: "Авто" },
                { v: "touch", t: "Сенсор" },
                { v: "keyboard", t: "Клавиатура" },
                { v: "mouse", t: "Мышь" },
              ]}
            />
            <p className="-mt-1 mb-1 text-[0.8rem] leading-snug text-[#8a7a64]">Сейчас используется: {CTRL_NAME[ctrl]}</p>
            <Slider label="Чувствительность обзора" value={value.sens} min={0.3} max={2.5} step={0.05} onChange={(v) => set("sens", v)} fmt={(v) => v.toFixed(2) + "×"} />
            <Slider label="Размер экранных кнопок" value={value.hudScale} min={0.8} max={1.4} step={0.05} onChange={(v) => set("hudScale", v)} fmt={(v) => Math.round(v * 100) + "%"} />
            <Toggle label="Инвертировать вертикаль" value={value.invertY} onChange={(v) => set("invertY", v)} />
            <Section>Звук</Section>
            <Slider label="Музыка" value={value.music} min={0} max={1} onChange={(v) => set("music", v)} />
            <Slider label="Звуковые эффекты" value={value.sfx} min={0} max={1} onChange={(v) => set("sfx", v)} />
          </div>
          <div>
            <Section>Графика</Section>
            <Choice<Quality>
              label="Качество (тени, текстуры, свет)"
              value={value.quality}
              onChange={(v) => set("quality", v)}
              options={[
                { v: "low", t: "Низкое" },
                { v: "medium", t: "Среднее" },
                { v: "high", t: "Высокое" },
                { v: "ultra", t: "Ультра" },
              ]}
            />
            <Choice<number>
              label="Частота кадров"
              value={value.fps}
              onChange={(v) => set("fps", v as S["fps"])}
              options={[
                { v: 30, t: "30" },
                { v: 60, t: "60" },
                { v: 0, t: "Макс." },
              ]}
            />
            <Choice<number>
              label="Разрешение рендера"
              value={value.resScale}
              onChange={(v) => set("resScale", v)}
              options={[
                { v: 0.5, t: "50%" },
                { v: 0.75, t: "75%" },
                { v: 1, t: "100%" },
              ]}
            />
            <Slider label="Поле зрения" value={value.fov} min={60} max={100} step={1} onChange={(v) => set("fov", v)} fmt={(v) => Math.round(v) + "°"} />
            <Toggle label="Подсветка предмета при наведении" value={value.glow} onChange={(v) => set("glow", v)} />
            <Toggle label="Размытие фона меню" value={value.blur} onChange={(v) => set("blur", v)} />
            <div className="flex items-center justify-between gap-4 py-2.5">
              <span className="text-[0.95rem]">Полноэкранный режим</span>
              <Btn size="sm" variant="solid" className="!bg-[#3a2d22] !text-[#f6eddb] !shadow-none" onClick={onFullscreen}>
                {fullscreen ? "Выключить" : "Включить"}
              </Btn>
            </div>
          </div>
        </div>
        <div className="flex justify-end border-t border-[#3a2d22]/10 px-6 py-4">
          <Btn size="md" className="!bg-[#3a2d22] !text-[#f6eddb] !shadow-none hover:!bg-[#51402f]" onClick={onClose}>
            Готово
          </Btn>
        </div>
      </div>
    </div>
  );
}
