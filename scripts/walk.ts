/* Живая проверка: игрок (настоящий контроллер персонажа) проходит через проём выхода каждой комнаты; тест захвата/масштаба/отпускания. */
import * as THREE from "three";

const P = (): unknown => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : P()), apply: () => P(), set: () => true });
const g0 = globalThis as unknown as Record<string, unknown>;
g0.document = { createElement: () => ({ width: 0, height: 0, getContext: () => P(), style: {} }) };
g0.navigator = { maxTouchPoints: 0 };
g0.window = { matchMedia: () => ({ matches: false }), addEventListener() {}, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, performance };

const { Game } = await import("../src/game/engine");
const { SPECS } = await import("../src/rooms");
const { DEFAULT_SETTINGS } = await import("../src/game/save");
const RAPIER = (await import("@dimforge/rapier3d-compat")).default;
type AnyG = Record<string, any>;

const g = new Game({ addEventListener() {} } as never, { ...DEFAULT_SETTINGS }, new Proxy({}, { get: () => () => undefined }) as never);
await g.initPhysics();
const G = g as unknown as AnyG;
const W = g.world;
const NORM: Record<string, [number, number]> = { N: [0, -1], S: [0, 1], E: [1, 0], W: [-1, 0] };
let bad = 0;

console.log("== Проход через выходы (реальная физика игрока) ==");
for (let i = 0; i < SPECS.length; i++) {
  const room = g.loadRoom(i);
  W.step();
  room.exitOpen = true;
  for (const m of room.movers) {
    m.driver = () => true;
    for (let k = 0; k < 700; k++) m.step(1 / 60);
  }
  W.step();
  W.step();
  const ex = SPECS[i].exit;
  const ez = room.exitZone;
  const c = ez.getCenter(new THREE.Vector3());
  g.mode = "play";
  g.paused = false;
  g.current = room;
  let ok = false;
  let note = "";
  if (ex.kind === "hatch") {
    // подходим к люку с юга и падаем в шахту
    const hx = c.x;
    const hz = c.z;
    G.pc.set(hx, 0.78 + 0.05, hz + 4.2);
    note = "люк";
    G.yaw = 0;
    G.touchMove = { x: 0, y: 1 };
  } else {
    const n = NORM[ex.side];
    const back = 6.2;
    G.pc.set(c.x - n[0] * back, ez.min.y + 0.78 + 0.05, c.z - n[1] * back);
    G.yaw = Math.atan2(-n[0], -n[1]);
    G.touchMove = { x: 0, y: 1 };
  }
  G.pBody.setTranslation(G.pc, true);
  G.vel.set(0, 0, 0);
  G.pitch = 0;
  const free = !W.intersectionWithShape(G.pc, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(0.5, 0.27), undefined, ((8 << 16) | 1) >>> 0);
  if (!free) {
    console.log(`${String(i + 1).padStart(2, "0")} ${SPECS[i].name.padEnd(22)} пропуск (старт занят)`);
    g.unloadRoom(i);
    continue;
  }
  for (let s = 0; s < 600 && !ok; s++) {
    G.stepPlayer(1 / 60);
    W.step();
    if (ez.containsPoint(G.pc)) ok = true;
  }
  G.touchMove = { x: 0, y: 0 };
  if (!ok) {
    bad++;
    console.log(`  ✗ [${String(i + 1).padStart(2, "0")} ${SPECS[i].name}] игрок не дошёл до зоны выхода, остановился в (${G.pc.x.toFixed(2)}, ${G.pc.y.toFixed(2)}, ${G.pc.z.toFixed(2)}) зона`, ez.min.toArray().map((v) => +v.toFixed(1)), ez.max.toArray().map((v) => +v.toFixed(1)));
  } else console.log(`${String(i + 1).padStart(2, "0")} ${SPECS[i].name.padEnd(22)} проход через ${ex.kind ?? "door"} ${note}: ok`);
  g.unloadRoom(i);
}

console.log("\n== Захват / масштаб / отпускание (комната 1) ==");
{
  const room = g.loadRoom(0);
  W.step();
  g.mode = "play";
  g.current = room;
  const box = room.props[0];
  for (let s = 0; s < 120; s++) W.step();
  const bt = box.body.translation();
  const cam = g.camera;
  cam.position.set(bt.x, 1.4, bt.z + 2.5);
  cam.lookAt(bt.x, bt.y + 0.17, bt.z);
  cam.updateMatrixWorld();
  cam.getWorldDirection(g.camDir);
  G.pc.set(bt.x, 0.8, bt.z + 2.5);
  const hit = G.pickRay(18);
  const grabbed = hit && G.tryGrab(hit);
  console.log("захват:", grabbed ? "ok" : "НЕ УДАЛСЯ", "масса до:", box.mass().toFixed(1), "кг");
  if (!grabbed) bad++;
  // смотрим вдаль — предмет должен вырасти
  cam.position.set(bt.x, 1.4, 5);
  cam.lookAt(bt.x, 0.2, -6);
  cam.updateMatrixWorld();
  cam.getWorldDirection(g.camDir);
  G.yaw = 0;
  for (let s = 0; s < 90; s++) {
    G.canControlOverride = true;
    G.updateHeld(1 / 60);
  }
  console.log("масштаб вдали:", box.scale.toFixed(2), "ожидается > 1.5");
  if (!(box.scale > 1.5)) bad++;
  G.releaseHeld(true);
  for (let s = 0; s < 240; s++) W.step();
  const t = box.body.translation();
  console.log("после отпускания: held=", box.held, "позиция", [t.x, t.y, t.z].map((v) => +v.toFixed(2)), "в комнате:", t.y > -0.1 && Math.abs(t.x) < 6 && Math.abs(t.z) < 7);
  if (box.held || t.y < -0.1) bad++;
}
console.log(bad ? `\nПроблем: ${bad}` : "\nВсе проверки пройдены");
process.exit(bad ? 1 : 0);
