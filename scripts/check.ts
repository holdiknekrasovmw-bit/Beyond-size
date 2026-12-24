/* Автоматическая проверка всех комнат: сборка, коллизии, проходимость сеткой капсулы игрока. Запуск: npx tsx scripts/check.ts */
import RAPIER from "@dimforge/rapier3d-compat";

const P = (): unknown => new Proxy(function () {}, { get: (_t, k) => (k === Symbol.toPrimitive ? () => 0 : P()), apply: () => P(), set: () => true });
const g0 = globalThis as unknown as Record<string, unknown>;
g0.document = { createElement: () => ({ width: 0, height: 0, getContext: () => P(), style: {} }) };
g0.navigator = { maxTouchPoints: 0 };
g0.window = { matchMedia: () => ({ matches: false }), addEventListener() {}, innerWidth: 1280, innerHeight: 720, devicePixelRatio: 1, performance };

const { Game } = await import("../src/game/engine");
const { SPECS } = await import("../src/rooms");
const { DEFAULT_SETTINGS } = await import("../src/game/save");
const THREE = await import("three");

const ui = new Proxy({}, { get: () => () => undefined }) as never;
const g = new Game({ addEventListener() {} } as never, { ...DEFAULT_SETTINGS }, ui);
await g.initPhysics();
const W = g.world;
const STATIC_Q = ((8 << 16) | 1) >>> 0;
const CAP = new RAPIER.Capsule(0.5, 0.27);
const FEET = 0.78;
const Q = { x: 0, y: 0, z: 0, w: 1 };
const free = (x: number, y: number, z: number) => !W.intersectionWithShape({ x, y, z }, Q, CAP, undefined, STATIC_Q);
const only = process.argv[2] ? parseInt(process.argv[2], 10) - 1 : -1;

let bad = 0;
const rep = (i: number, msg: string) => {
  bad++;
  console.log(`  ✗ [${String(i + 1).padStart(2, "0")} ${SPECS[i].name}] ${msg}`);
};

function reach(room: ReturnType<typeof g.loadRoom>, maxUp: number, bridge: boolean) {
  const created: RAPIER.RigidBody[] = [];
  if (bridge) {
    for (const p of room.pits) {
      const b = W.createRigidBody(RAPIER.RigidBodyDesc.fixed());
      W.createCollider(RAPIER.ColliderDesc.cuboid((p[2] - p[0]) / 2, 1.5, (p[3] - p[1]) / 2).setTranslation((p[0] + p[2]) / 2, -1.5, (p[1] + p[3]) / 2).setCollisionGroups(((1 << 16) | 0xffff) >>> 0), b);
      created.push(b);
    }
  }
  const o = room.def.origin;
  const x0 = room.min.x - 6;
  const x1 = room.max.x + 6;
  const z0 = room.min.z - 6;
  const z1 = room.max.z + 6;
  const S = 0.5;
  const topY = room.max.y + 3;
  const visited = new Set<string>();
  const key = (x: number, y: number, z: number) => `${Math.round(x / S)},${Math.round(z / S)},${Math.round(y * 4)}`;
  const parse = (k: string) => k.split(",").map(Number);
  const spawn = room.spawn;
  const movers = room.movers;
  const setState = (t: number) => {
    for (const m of movers) {
      m.driver = () => true;
      if (t === 0) m.driver = () => false;
      for (let i = 0; i < 1200; i++) {
        m.step(1 / 60);
        if (t === 0.5 && m.t >= 0.5) break;
        if (t === 0.25 && m.t >= 0.25) break;
        if (t === 0.75 && m.t >= 0.75) break;
      }
    }
    W.step();
    W.step();
  };
  const exitZone = room.exitZone;
  let found = false;
  for (let round = 0; round < 3; round++) {
    for (const t of [0, 1, 0.5, 0.25, 0.75]) {
      setState(t);
      // узлы стояния
      const nodes = new Map<string, [number, number, number]>();
      for (let x = x0; x <= x1; x += S)
        for (let z = z0; z <= z1; z += S) {
          let y = topY;
          for (let n = 0; n < 40; n++) {
            const hit = W.castRay(new RAPIER.Ray({ x, y, z }, { x: 0, y: -1, z: 0 }), y + 8, true, undefined, STATIC_Q);
            if (!hit) break;
            const sy = y - hit.timeOfImpact;
            if (sy < -4) break;
            if (free(x, sy + FEET + 0.03, z)) nodes.set(key(x, sy, z), [x, sy, z]);
            y = hit.timeOfImpact < 0.01 ? sy - 0.5 : sy - 0.15;
          }
        }
      const queue: string[] = [];
      const sk = key(spawn.x, spawn.y, spawn.z);
      const seeds = new Set<string>([...visited].filter((k) => nodes.has(k)));
      if (nodes.has(sk)) seeds.add(sk);
      else {
        // ближайший узел к точке появления
        let best = "";
        let bd = 1e9;
        for (const [k, v] of nodes) {
          const d = Math.hypot(v[0] - spawn.x, v[2] - spawn.z) + Math.abs(v[1] - spawn.y) * 2;
          if (d < bd) {
            bd = d;
            best = k;
          }
        }
        if (best && bd < 1.2) seeds.add(best);
      }
      for (const s of seeds) {
        visited.add(s);
        queue.push(s);
      }
      const nb = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
      while (queue.length) {
        const k = queue.pop()!;
        const [ix, iz, iy] = parse(k);
        const x = ix * S;
        const z = iz * S;
        const y = iy / 4;
        for (const [dx, dz] of nb) {
          const nx = x + dx * S;
          const nz = z + dz * S;
          for (const [k2, v] of [...nodes].filter(([kk]) => kk.startsWith(`${Math.round(nx / S)},${Math.round(nz / S)},`))) {
            if (visited.has(k2)) continue;
            const ny = v[1];
            if (ny - y > maxUp || y - ny > 6) continue;
            if (ny < -1 && !(room.exitKind === "hatch") && room.pits.some((p) => nx > p[0] && nx < p[2] && nz > p[1] && nz < p[3]) && !bridge) continue;
            const my = Math.max(y, ny) + FEET + 0.05;
            if (!free((x + nx) / 2, my, (z + nz) / 2)) continue;
            visited.add(k2);
            queue.push(k2);
          }
        }
      }
      for (const k of visited) {
        const [ix, iz, iy] = parse(k);
        const x = ix * S;
        const z = iz * S;
        const y = iy / 4;
        if (x > exitZone.min.x && x < exitZone.max.x && z > exitZone.min.z && z < exitZone.max.z && y >= exitZone.min.y - 0.4 && y <= exitZone.max.y) found = true;
      }
    }
    if (found) break;
  }
  if (process.env.DBG) { const m = new Map<number, number>(); for (const k of visited) m.set(parse(k)[2] / 4, (m.get(parse(k)[2] / 4) ?? 0) + 1); console.log('   levels', JSON.stringify([...m]), 'minz@3', Math.min(...[...visited].filter((k) => parse(k)[2] >= 11).map((k) => parse(k)[1] * S)) - room.def.origin.z, 'x-range', Math.min(...[...visited].filter((k) => parse(k)[2] >= 11).map((k) => parse(k)[0] * S)) - room.def.origin.x, Math.max(...[...visited].filter((k) => parse(k)[2] >= 11).map((k) => parse(k)[0] * S)) - room.def.origin.x); }
  for (const b of created) W.removeRigidBody(b);
  void o;
  return { found, count: visited.size };
}

console.log("Проверка", SPECS.length, "комнат\n");
for (let i = 0; i < SPECS.length; i++) {
  if (only >= 0 && i !== only) continue;
  let room;
  try {
    room = g.loadRoom(i);
  } catch (e) {
    rep(i, "ошибка сборки: " + (e as Error).stack);
    continue;
  }
  W.step();
  const sp = room.spawn;
  if (!free(sp.x, sp.y + FEET + 0.04, sp.z)) rep(i, "точка появления занята геометрией");
  // начальные предметы не должны быть внутри статики
  for (const p of room.props) {
    const t = p.body.translation();
    const r = p.body.rotation();
    const bq = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    for (const c of p.tmpl.cols) {
      const cp = c.c.clone().multiplyScalar(p.scale).applyQuaternion(bq).add(new THREE.Vector3(t.x, t.y, t.z));
      const qq = bq.clone().multiply(c.q);
      const sh = (v: number) => v * p.scale * 0.85;
      const shape = c.t === "box" ? new RAPIER.Cuboid(sh(c.h[0]), sh(c.h[1]), sh(c.h[2])) : c.t === "cyl" ? new RAPIER.Cylinder(sh(c.hh), sh(c.r)) : new RAPIER.Ball(sh(c.r));
      if (W.intersectionWithShape(cp, { x: qq.x, y: qq.y, z: qq.z, w: qq.w }, shape, undefined, STATIC_Q)) {
        rep(i, `предмет «${p.kind}» внутри геометрии на старте`);
        break;
      }
    }
  }
  // физика: 4 секунды — предметы не должны проваливаться/улетать
  for (let s = 0; s < 240; s++) W.step();
  for (const p of room.props) {
    const t = p.body.translation();
    const inPit = room.pits.some((q) => t.x > q[0] && t.x < q[2] && t.z > q[1] && t.z < q[3]);
    if (t.y < room.def.origin.y - 0.3 || t.y > room.max.y || inPit || t.x < room.min.x || t.x > room.max.x || t.z < room.min.z || t.z > room.max.z) rep(i, `предмет «${p.kind}» ушёл за пределы (${t.x.toFixed(1)},${t.y.toFixed(1)},${t.z.toFixed(1)})`);
  }
  // выход
  room.exitOpen = true;
  const ez = room.exitZone;
  const c = ez.getCenter(new THREE.Vector3());
  for (const m of room.movers) {
    m.driver = () => true;
    for (let k = 0; k < 600; k++) m.step(1 / 60);
  }
  W.step();
  W.step();
  const baseY = room.exitKind === "hatch" ? ez.min.y + 0.9 : ez.min.y + FEET + 0.05;
  if (!free(c.x, baseY, c.z)) rep(i, "зона выхода занята геометрией");
  let res = reach(room, 1.15, false);
  let note = "";
  if (!res.found) {
    res = reach(room, 1.15, true);
    note = "с мостом";
  }
  if (!res.found) {
    res = reach(room, 3.7, true);
    note = "с гигантской опорой";
  }
  if (!res.found && process.env.DBG) {
    for (let z = -6.5; z >= -10.5; z -= 0.5) {
      const hit = W.intersectionWithShape({ x: 0, y: FEET + 0.03, z }, Q, CAP, undefined, STATIC_Q);
      if (hit) console.log("   blocked at z", z, "by", JSON.stringify(hit.translation()), hit.shape.type, JSON.stringify((hit.shape as any).halfExtents ?? null));
    }
  }
  if (!res.found) {
    const zc = room.exitZone;
    console.log("   zone", zc.min.toArray().map((v) => +v.toFixed(2)), zc.max.toArray().map((v) => +v.toFixed(2)), "spawn", [sp.x, sp.y, sp.z].map((v) => +v.toFixed(2)), "origin", room.def.origin.toArray());
    for (const zz of [zc.max.z + 1, (zc.min.z + zc.max.z) / 2, zc.min.z - 0.5, zc.min.z - 2, zc.min.z - 3.5]) console.log("   free at z", +zz.toFixed(2), free((zc.min.x + zc.max.x) / 2, zc.min.y + FEET + 0.05, zz));
  }
  if (!res.found) rep(i, `выход недостижим даже с мостом/опорой (узлов ${res.count})`);
  console.log(`${String(i + 1).padStart(2, "0")} ${SPECS[i].name.padEnd(22)} предметов:${room.props.length} узлов:${res.count} путь:${res.found ? "ok " + note : "НЕТ"}`);
  g.unloadRoom(i);
}
console.log(bad ? `\nНайдено проблем: ${bad}` : "\nВсе комнаты прошли проверку");
process.exit(bad ? 1 : 0);
