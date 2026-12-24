import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Game, ROOM_COUNT, roomId, type Ctrl, type Mode } from "./game/engine";
import { audio } from "./game/audio";
import { loadSettings, saveSettings, type Settings } from "./game/save";
import { Hud, type HudState } from "./ui/Hud";
import { EndScreen, HowTo, Loading, MainMenu, PauseMenu, RoomsScreen } from "./ui/Screens";
import { SettingsPanel } from "./ui/Settings";
import { Confirm } from "./ui/kit";

type Screen = null | "pause" | "settings" | "rooms" | "how" | "confirmNew";

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fadeRef = useRef<HTMLDivElement>(null);
  const gameRef = useRef<Game | null>(null);
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [progress, setProgress] = useState(0);
  const [ready, setReady] = useState(false);
  const [loaderGone, setLoaderGone] = useState(false);
  const [mode, setMode] = useState<Mode>("boot");
  const [screen, setScreen] = useState<Screen>(null);
  const [back, setBack] = useState<Screen>(null);
  const [ctrl, setCtrl] = useState<Ctrl>(() => loadSettings().controls);
  const [fs, setFs] = useState(false);
  const [final, setFinal] = useState<{ time: number } | null>(null);
  const [tick, setTick] = useState(0);
  const [hud, setHud] = useState<HudState>({ cross: "idle", prompt: null, mass: null, hint: null, toast: null, title: null, roomIdx: 0, hintsUsed: 0 });
  const kRef = useRef(0);
  const hintTimer = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  /* ---------- создание игры ---------- */
  useEffect(() => {
    const canvas = canvasRef.current!;
    const g = new Game(canvas, settingsRef.current, {
      crosshair: (c) => setHud((h) => ({ ...h, cross: c })),
      prompt: (p) => setHud((h) => ({ ...h, prompt: p })),
      mass: (m) => setHud((h) => ({ ...h, mass: m })),
      hint: (hh) => {
        clearTimeout(hintTimer.current);
        setHud((h) => ({ ...h, hint: hh, hintsUsed: hh ? hh.n : h.hintsUsed }));
        if (hh) hintTimer.current = window.setTimeout(() => setHud((h) => ({ ...h, hint: null })), 16000);
      },
      toast: (t) => setHud((h) => ({ ...h, toast: { text: t, k: ++kRef.current } })),
      pause: () => {
        if (g.mode !== "play" || g.paused) return;
        g.setPaused(true);
        g.releaseLock(true);
        setScreen("pause");
      },
      mode: (m) => {
        setMode(m);
        if (m !== "play") setScreen((s) => (s === "pause" ? null : s));
      },
      room: (idx, name) => {
        setHud((h) => ({ ...h, roomIdx: idx, title: { idx, name, k: ++kRef.current }, hintsUsed: g.hintsUsed(idx) }));
      },
      fade: (v) => {
        if (fadeRef.current) fadeRef.current.style.opacity = String(v);
      },
      controls: (c) => setCtrl(c),
      finale: (t) => setFinal(t),
    });
    gameRef.current = g;
    g.init(setProgress)
      .then(() => {
        audio.setVolumes(settingsRef.current.music, settingsRef.current.sfx);
        audio.setZone("lab");
        setReady(true);
        setTick((x) => x + 1);
      })
      .catch((e) => console.error(e));
    const onFs = () => setFs(!!document.fullscreenElement);
    document.addEventListener("fullscreenchange", onFs);
    return () => {
      document.removeEventListener("fullscreenchange", onFs);
      g.dispose();
    };
  }, []);

  const g = gameRef.current;
  const applySettings = useCallback((s: Settings) => {
    setSettings(s);
    saveSettings(s);
    const game = gameRef.current;
    if (game) {
      Object.assign(game.settings, s);
      game.applySettings();
    }
  }, []);

  const fullscreen = () => gameRef.current?.toggleFullscreen();
  const openFrom = (s: Screen) => {
    setBack(screen);
    setScreen(s);
  };
  const closeSub = () => {
    setScreen(back);
    setBack(null);
  };
  const resume = () => {
    setScreen(null);
    setBack(null);
    g?.setPaused(false);
    g?.requestLock();
  };
  const hasSave = useMemo(() => (g ? g.hasSave() : false), [g, mode, ready, tick]);
  const startNew = () => {
    setScreen(null);
    setFinal(null);
    g?.newGame();
  };
  const exitApp = () => {
    window.close();
    setHud((h) => ({ ...h, toast: { text: "Закройте приложение системной кнопкой «Назад» или «Домой»", k: ++kRef.current } }));
  };
  const solved = new Set(g?.save.solved ?? []);
  const unlocked = g ? g.unlockedCount() : 1;

  return (
    <div className={`fixed inset-0 select-none overflow-hidden bg-[#14110d] font-sans text-[#3a2d22]${mode === "play" && screen === null && ctrl === "keyboard" ? " gameplay-mouse" : ""}`} style={{ touchAction: "none" }}>
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {g && mode === "play" && (
        <Hud
          s={hud}
          ctrl={ctrl}
          hudScale={settings.hudScale}
          game={g}
          onPause={() => g.ui.pause()}
          onHint={() => g.requestHint()}
          onFullscreen={fullscreen}
          onCloseHint={() => setHud((h) => ({ ...h, hint: null }))}
        />
      )}
      <div ref={fadeRef} className="pointer-events-none absolute inset-0 z-30 bg-black" style={{ opacity: 1 }} />
      <MainMenu
        show={ready && mode === "menu" && screen === null}
        blur={settings.blur}
        canContinue={hasSave}
        onPlay={() => (hasSave ? setScreen("confirmNew") : startNew())}
        onContinue={() => g?.continueGame()}
        onRooms={() => openFrom("rooms")}
        onSettings={() => openFrom("settings")}
        onHow={() => openFrom("how")}
        onFullscreen={fullscreen}
        onExit={exitApp}
      />
      {screen === "confirmNew" && <Confirm text="Начать заново? Сохранённый прогресс и счётчики подсказок будут сброшены." yes="Начать заново" no="Отмена" onYes={startNew} onNo={() => setScreen(null)} />}
      {screen === "pause" && mode === "play" && (
        <PauseMenu
          onResume={resume}
          onRestart={() => {
            g?.restartRoom();
            resume();
          }}
          onReturn={() => {
            g?.returnItems();
            resume();
          }}
          onRooms={() => openFrom("rooms")}
          onSettings={() => openFrom("settings")}
          onHow={() => openFrom("how")}
          onMenu={() => {
            setScreen(null);
            g?.exitToMenu();
          }}
        />
      )}
      {screen === "rooms" && g && (
        <RoomsScreen
          unlocked={unlocked}
          solved={solved}
          hints={(i) => g.hintsUsed(i)}
          current={g.current?.def.idx ?? 0}
          onClose={closeSub}
          onPick={(i) => {
            setScreen(null);
            setBack(null);
            g.selectRoom(i);
          }}
        />
      )}
      {screen === "settings" && <SettingsPanel value={settings} onChange={applySettings} onClose={closeSub} ctrl={ctrl} fullscreen={fs} onFullscreen={fullscreen} />}
      {screen === "how" && <HowTo onClose={closeSub} />}
      {mode === "end" && final && (
        <EndScreen
          time={final.time}
          hintsUsed={Object.values(g?.save.hintCounts ?? {}).reduce((a, b) => a + b, 0)}
          onMenu={() => {
            setFinal(null);
            g?.resetAfterFinale();
          }}
        />
      )}
      {!loaderGone && <Loading progress={progress} done={ready} onFinished={() => setLoaderGone(true)} />}
    </div>
  );
}

export { ROOM_COUNT, roomId };
