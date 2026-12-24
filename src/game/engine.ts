import * as THREE from "three";
import RAPIER from "@dimforge/rapier3d-compat";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { audio, type Zone } from "./audio";
import { PROFILES, gfx, repaintTextures, glowClone, setGlowLevel, isGlowable, getTex, type ColDef } from "./gfx";
import { getTemplate, PROPS, type PropTemplate } from "./models";
import { SaveManager, newSave, type SaveData, type Settings } from "./save";
import { RB, type Mech, type Mover, type Socket, type RoomSpec, type ExitKind, type Indicator } from "./build";
import { SPECS } from "../rooms";

/* ------------------------------ типы ------------------------------ */
export interface Interactable {
  pos: THREE.Vector3;
  r: number;
  label: string;
  enabled?: () => boolean;
  use: () => void;
}
export interface Lamp {
  pos: THREE.Vector3;
  color: number;
  intensity: number;
  dist: number;
  main?: boolean;
}
export interface RoomDef {
  idx: number;
  id: string;
  name: string;
  origin: THREE.Vector3;
}
export interface Room {
  def: RoomDef;
  spec: RoomSpec;
  group: THREE.Group;
  root: THREE.Group;
  statics: RAPIER.RigidBody;
  bodies: RAPIER.RigidBody[];
  props: Prop[];
  mechs: Mech[];
  movers: Mover[];
  lamps: Lamp[];
  interact: Interactable[];
  sockets: Socket[];
  disposables: { dispose(): void }[];
  solved: boolean;
  exitOpen: boolean;
  goal?: () => boolean;
  spawn: { x: number; y: number; z: number; yaw: number };
  min: THREE.Vector3;
  max: THREE.Vector3;
  exitZone: THREE.Box3;
  exitInd: Indicator | null;
  exitKind: ExitKind;
  pits: number[][];
  hemi: [number, number, number];
  zone: Zone;
  showMass: boolean;
}
export interface Prop {
  id: number;
  kind: string;
  variant: number;
  room: Room;
  tmpl: PropTemplate;
  mesh: THREE.Group;
  body: RAPIER.RigidBody;
  cols: RAPIER.Collider[];
  scale: number;
  maxS: number;
  minS: number;
  init: { p: THREE.Vector3; q: THREE.Quaternion; s: number };
  held: boolean;
  lock: Socket | null;
  safe: { p: THREE.Vector3; q: THREE.Quaternion };
  mass(): number;
  worldCenter(): THREE.Vector3;
}
export type Ctrl = "touch" | "keyboard" | "mouse";
export type Mode = "boot" | "menu" | "play" | "end";
export interface UICallbacks {
  crosshair(state: "idle" | "hover" | "held" | "blocked" | "use"): void;
  prompt(text: string | null): void;
  mass(text: string | null): void;
  hint(h: { text: string; n: number } | null): void;
  toast(text: string): void;
  pause(): void;
  mode(m: Mode): void;
  room(idx: number, name: string): void;
  fade(v: number): void;
  controls(c: Ctrl): void;
  finale(t: { time: number } | null): void;
}

const G_STATIC = 1;
const G_PROP = 2;
const G_PLAYER = 4;
const G_HELD = 8;
const grp = (m: number, f: number) => ((m << 16) | f) >>> 0;
// Капсула игрока: радиус 0.28, полная высота 1.56 м; глаза на 1.4 м — с запасом проходит в проёмы шириной от 1 м.
const CAP_HH = 0.5;
const CAP_R = 0.28;
const FEET = CAP_HH + CAP_R;
const EYE = 0.62;
const GRAV = 22;
const UP = new THREE.Vector3(0, 1, 0);
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const damp = (cur: number, tgt: number, rate: number, dt: number) => cur + (tgt - cur) * (1 - Math.exp(-rate * dt));
const yawQ = (y: number) => new THREE.Quaternion().setFromAxisAngle(UP, y);
export const ROOM_COUNT = SPECS.length;
export const roomId = (i: number) => "r" + String(i + 1).padStart(2, "0");
export const roomIdx = (id: string) => Math.max(0, parseInt(id.slice(1), 10) - 1 || 0);
const SLOT = 90;
const originOf = (i: number) => new THREE.Vector3((i % 8) * SLOT, 0, Math.floor(i / 8) * SLOT);

interface Held {
  prop: Prop;
  k: number;
  yawOff: number;
  yaw: number;
  curC: THREE.Vector3;
  curS: number;
  tgtC: THREE.Vector3;
  tgtS: number;
  validC: THREE.Vector3;
  validS: number;
  blocked: boolean;
}

export class Game {
  canvas: HTMLCanvasElement;
  renderer!: THREE.WebGLRenderer;
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(74, 1, 0.05, 220);
  camDir = new THREE.Vector3(0, 0, -1);
  world!: RAPIER.World;
  settings: Settings;
  ui: UICallbacks;
  save: SaveData = newSave();
  mode: Mode = "boot";
  paused = false;
  isTouchDevice = false;
  ctrl: Ctrl = "mouse";

  loaded = new Map<number, Room>();
  current: Room | null = null;
  props: Prop[] = [];
  private colProp = new Map<number, Prop>();
  private propId = 1;

  // игрок
  pc = new THREE.Vector3();
  private pcPrev = new THREE.Vector3();
  vel = new THREE.Vector3();
  private pBody!: RAPIER.RigidBody;
  private pCol!: RAPIER.Collider;
  private cc!: RAPIER.KinematicCharacterController;
  grounded = false;
  private coyote = 0;
  private jumpBuf = 0;
  private yaw = 0;
  private pitch = 0;
  private targetYaw = 0;
  private targetPitch = 0;
  private eyeY = 0;
  private dip = 0;
  private stuckT = 0;
  private stuckCount = 0;
  private lastSafe = new THREE.Vector3();
  private lastGroundVel = new THREE.Vector3();

  // ввод
  private keys = new Set<string>();
  touchMove = { x: 0, y: 0 };
  touchSprint = false;
  private locked = false;
  private lockRequestPending = false;
  private lockErrorShown = false;
  private mouseDragging = false;
  private lastMouse = { x: 0, y: 0 };
  suppressPause = false;
  private actionReq = false;
  private rotAdjust = 0;

  // захват
  held: Held | null = null;
  private hoverProp: Prop | null = null;
  private glowProp: Prop | null = null;
  private glowLevel = 0;
  private lastCross = "";
  private lastPrompt: string | null = "";
  private lastMass: string | null = "";

  // свет
  private hemi!: THREE.HemisphereLight;
  private spot!: THREE.SpotLight;
  private spotLamp: Lamp | null = null;
  private pool: { l: THREE.PointLight; lamp: Lamp | null; v: number }[] = [];

  private acc = 0;
  private lastT = 0;
  private lastRender = 0;
  private raf = 0;
  playTime = 0;
  private saveT = 0;
  private safeT = 0;
  private menuT = 0;
  private trans: { t: number; to: number; switched: boolean } | null = null;
  private fadeV = 1;
  private fadeTarget = 0;
  private preloadTimer = 0;

  constructor(canvas: HTMLCanvasElement, settings: Settings, ui: UICallbacks) {
    this.canvas = canvas;
    this.settings = settings;
    this.ui = ui;
    this.isTouchDevice = typeof window !== "undefined" && (window.matchMedia?.("(pointer: coarse)").matches || "ontouchstart" in window || (navigator.maxTouchPoints ?? 0) > 0);
  }

  sfx(n: Parameters<typeof audio.sfx>[0]) {
    audio.sfx(n);
  }

  /* ============================ инициализация и предзагрузка ============================ */
  async initPhysics() {
    await RAPIER.init();
    this.world = new RAPIER.World({ x: 0, y: -GRAV, z: 0 });
    this.world.timestep = 1 / 60;
    this.pBody = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
    this.pCol = this.world.createCollider(RAPIER.ColliderDesc.capsule(CAP_HH, CAP_R).setCollisionGroups(grp(G_PLAYER, 0xffff)).setFriction(0), this.pBody);
    this.cc = this.world.createCharacterController(0.02);
    this.cc.setUp({ x: 0, y: 1, z: 0 });
    this.cc.setSlideEnabled(true);
    this.cc.enableAutostep(0.32, 0.1, true);
    this.cc.enableSnapToGround(0.22);
    this.cc.setMaxSlopeClimbAngle((52 * Math.PI) / 180);
    this.cc.setMinSlopeSlideAngle((58 * Math.PI) / 180);
    this.cc.setApplyImpulsesToDynamicBodies(true);
    this.cc.setCharacterMass(55);
  }

  async init(progress: (v: number) => void) {
    gfx.profile = PROFILES[this.settings.quality];
    await this.initPhysics();
    progress(0.08);

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: gfx.profile.pixelRatio <= 1.3 ? false : true, powerPreference: "high-performance" });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.scene.background = new THREE.Color(0x14161a);
    const pm = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.3;
    pm.dispose();

    this.hemi = new THREE.HemisphereLight(0xfff1dc, 0x8a7a68, 0.8);
    this.scene.add(this.hemi);
    this.spot = new THREE.SpotLight(0xffe6c4, 80, 40, 1.2, 0.9, 2);
    this.spot.shadow.bias = -0.0004;
    this.spot.shadow.normalBias = 0.04;
    this.scene.add(this.spot, this.spot.target);
    this.applyQuality();

    // предзагрузка: все текстуры и шаблоны предметов готовятся здесь, а не при старте игры
    const texKinds = ["planks", "grain", "checker", "tile", "plaster", "stripes", "carpet", "fabric", "concrete", "brushed", "panels", "hazard", "gridtile", "brick", "marble"];
    for (let i = 0; i < texKinds.length; i++) {
      getTex(texKinds[i]);
      progress(0.1 + (i / texKinds.length) * 0.25);
      if (i % 3 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    const kinds = Object.keys(PROPS);
    for (let i = 0; i < kinds.length; i++) {
      getTemplate(kinds[i], 0);
      progress(0.35 + (i / kinds.length) * 0.25);
      if (i % 4 === 0) await new Promise((r) => setTimeout(r, 0));
    }
    this.bindInput();
    this.resize();
    window.addEventListener("resize", () => this.resize());
    document.addEventListener("fullscreenchange", () => setTimeout(() => this.resize(), 60));
    document.addEventListener("visibilitychange", () => {
      if (document.hidden) {
        this.saveNow();
        if (this.mode === "play" && !this.paused) this.ui.pause();
      }
    });
    const ex = SaveManager.load();
    if (ex) this.save = ex;
    this.resolveControls();
    progress(0.7);
    await new Promise((r) => setTimeout(r, 0));
    // фон меню — первая комната
    const r0 = this.loadRoom(0);
    this.current = r0;
    progress(0.85);
    await new Promise((r) => setTimeout(r, 0));
    this.preloadShaders();
    progress(1);
    this.setMode("menu");
    this.lastT = performance.now();
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop);
      this.tickFrame(t);
    };
    this.raf = requestAnimationFrame(loop);
  }
  private preloadShaders() {
    try {
      this.camera.position.set(0, 2, 0);
      this.renderer.compile(this.scene, this.camera);
    } catch {
      /* не критично */
    }
  }

  applyQuality() {
    const p = PROFILES[this.settings.quality];
    const texChanged = gfx.profile.texSize !== p.texSize;
    gfx.profile = p;
    if (texChanged) repaintTextures();
    const r = this.renderer;
    r.shadowMap.enabled = p.shadows;
    r.shadowMap.type = p.softShadows ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    this.spot.castShadow = p.shadows;
    this.spot.shadow.mapSize.set(p.shadowSize, p.shadowSize);
    this.spot.shadow.map?.dispose();
    (this.spot.shadow as unknown as { map: unknown }).map = null;
    this.spot.shadow.camera.near = 0.4;
    this.spot.shadow.camera.far = 60;
    this.spot.shadow.radius = p.softShadows ? 3 : 1.5;
    while (this.pool.length > p.pointLights) {
      const e = this.pool.pop()!;
      this.scene.remove(e.l);
      e.l.dispose();
    }
    while (this.pool.length < p.pointLights) {
      const l = new THREE.PointLight(0xffe6c4, 0, 9, 2);
      this.scene.add(l);
      this.pool.push({ l, lamp: null, v: 0 });
    }
    this.scene.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (m) (Array.isArray(m) ? m : [m]).forEach((x) => (x.needsUpdate = true));
    });
    this.resize();
  }
  applySettings() {
    audio.setVolumes(this.settings.music, this.settings.sfx);
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
    this.applyQuality();
    this.resolveControls();
  }
  resize() {
    if (!this.renderer) return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const pr = Math.min(window.devicePixelRatio || 1, gfx.profile.pixelRatio) * this.settings.resScale;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = this.settings.fov;
    this.camera.updateProjectionMatrix();
  }

  /* ============================ режимы управления ============================ */
  resolveControls() {
    const c = this.settings.controls;
    const prev = this.ctrl;
    this.ctrl = c === "auto" ? (this.isTouchDevice ? "touch" : "mouse") : c;
    if (this.ctrl !== "mouse" && document.pointerLockElement === this.canvas) this.releaseLock(true);
    this.touchMove = { x: 0, y: 0 };
    if (prev !== this.ctrl || this.mode === "boot") this.ui.controls(this.ctrl);
    else this.ui.controls(this.ctrl);
    if (this.mode === "play" && !this.paused && this.ctrl === "mouse") this.requestLock();
  }
  /** В автоматическом режиме подстраиваемся под реально используемое устройство ввода. */
  private autoSwitch(to: Ctrl) {
    if (this.settings.controls !== "auto" || this.ctrl === to) return;
    this.ctrl = to;
    if (to !== "mouse" && document.pointerLockElement === this.canvas) this.releaseLock(true);
    this.touchMove = { x: 0, y: 0 };
    this.ui.controls(to);
  }

  /* ============================ физика: сборка ============================ */
  descFor(c: ColDef, s = 1): RAPIER.ColliderDesc {
    let d: RAPIER.ColliderDesc;
    if (c.t === "box") d = RAPIER.ColliderDesc.cuboid(c.h[0] * s, c.h[1] * s, c.h[2] * s);
    else if (c.t === "cyl") d = RAPIER.ColliderDesc.cylinder(c.hh * s, c.r * s);
    else d = RAPIER.ColliderDesc.ball(c.r * s);
    d.setTranslation(c.c.x * s, c.c.y * s, c.c.z * s).setRotation({ x: c.q.x, y: c.q.y, z: c.q.z, w: c.q.w });
    return d;
  }
  addStaticCols(room: Room, cols: ColDef[]) {
    for (const c of cols) this.world.createCollider(this.descFor(c).setCollisionGroups(grp(G_STATIC, 0xffff)).setFriction(0.8), room.statics);
  }
  makeKinematic(room: Room, cols: ColDef[], pos: THREE.Vector3, yaw: number): RAPIER.RigidBody {
    const q = yawQ(yaw);
    const b = this.world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(pos.x, pos.y, pos.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }));
    for (const c of cols) this.world.createCollider(this.descFor(c).setCollisionGroups(grp(G_STATIC, 0xffff)).setFriction(0.9), b);
    room.bodies.push(b);
    return b;
  }

  makeProp(room: Room, kind: string, variant: number, pos: THREE.Vector3, ry = 0, scale = 1): Prop {
    const tmpl = getTemplate(kind, variant);
    const mesh = tmpl.group.clone(true);
    mesh.userData.noDispose = true;
    mesh.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.userData.orig = m.material;
    });
    room.root.add(mesh);
    const q = yawQ(ry);
    const body = this.world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setTranslation(pos.x, pos.y, pos.z).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }).setCcdEnabled(true).setLinearDamping(0.25).setAngularDamping(0.9),
    );
    const prop: Prop = {
      id: this.propId++,
      kind,
      variant,
      room,
      tmpl,
      mesh,
      body,
      cols: [],
      scale,
      maxS: tmpl.maxScale,
      minS: tmpl.minScale,
      init: { p: pos.clone(), q: q.clone(), s: scale },
      held: false,
      lock: null,
      safe: { p: pos.clone(), q: q.clone() },
      mass() {
        return this.tmpl.volume * this.tmpl.def.density * this.scale ** 3;
      },
      worldCenter() {
        const t = this.body.translation();
        const r = this.body.rotation();
        return new THREE.Vector3().copy(this.tmpl.center).multiplyScalar(this.scale).applyQuaternion(new THREE.Quaternion(r.x, r.y, r.z, r.w)).add(new THREE.Vector3(t.x, t.y, t.z));
      },
    };
    this.buildPropCols(prop);
    mesh.scale.setScalar(scale);
    mesh.position.copy(pos);
    mesh.quaternion.copy(q);
    room.props.push(prop);
    this.props.push(prop);
    return prop;
  }
  private buildPropCols(p: Prop) {
    for (const c of p.cols) {
      this.colProp.delete(c.handle);
      this.world.removeCollider(c, false);
    }
    p.cols = [];
    for (const c of p.tmpl.cols) {
      const col = this.world.createCollider(this.descFor(c, p.scale).setDensity(p.tmpl.def.density).setFriction(0.9).setRestitution(0.02).setCollisionGroups(grp(G_PROP, 0xffff)), p.body);
      p.cols.push(col);
      this.colProp.set(col.handle, p);
    }
  }
  private clearPropCols(p: Prop) {
    for (const c of p.cols) {
      this.colProp.delete(c.handle);
      this.world.removeCollider(c, true);
    }
    p.cols = [];
  }
  lockProp(p: Prop, center: THREE.Vector3, yaw: number, socket: Socket) {
    const q = yawQ(yaw);
    const b = center.clone().sub(p.tmpl.center.clone().multiplyScalar(p.scale).applyQuaternion(q));
    p.body.setBodyType(RAPIER.RigidBodyType.Fixed, true);
    p.body.setTranslation(b, true);
    p.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    p.mesh.position.copy(b);
    p.mesh.quaternion.copy(q);
    p.lock = socket;
  }
  unlockProp(p: Prop) {
    if (!p.lock) return;
    p.lock.release();
    p.lock = null;
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
  }
  propsInBox(c: THREE.Vector3, half: THREE.Vector3): Prop[] {
    const out = new Set<Prop>();
    this.world.intersectionsWithShape(
      c,
      { x: 0, y: 0, z: 0, w: 1 },
      new RAPIER.Cuboid(half.x, half.y, half.z),
      (col) => {
        const p = this.colProp.get(col.handle);
        if (p && !p.held) out.add(p);
        return true;
      },
      undefined,
      grp(G_HELD, G_PROP),
    );
    return [...out];
  }
  canControl() {
    return this.mode === "play" && !this.paused && !this.trans;
  }
  get feetY() {
    return this.pc.y - FEET;
  }

  /* ============================ комнаты: загрузка / выгрузка ============================ */
  loadRoom(idx: number): Room {
    const ex = this.loaded.get(idx);
    if (ex) return ex;
    const spec = SPECS[idx];
    const def: RoomDef = { idx, id: roomId(idx), name: spec.name, origin: originOf(idx) };
    const room: Room = {
      def,
      spec,
      group: new THREE.Group(),
      root: new THREE.Group(),
      statics: this.world.createRigidBody(RAPIER.RigidBodyDesc.fixed()),
      bodies: [],
      props: [],
      mechs: [],
      movers: [],
      lamps: [],
      interact: [],
      sockets: [],
      disposables: [],
      solved: false,
      exitOpen: false,
      spawn: { x: 0, y: 0, z: 0, yaw: 0 },
      min: new THREE.Vector3(),
      max: new THREE.Vector3(),
      exitZone: new THREE.Box3(),
      exitInd: null,
      exitKind: spec.exit.kind ?? "door",
      pits: [],
      hemi: [0xffffff, 0x888888, 0.8],
      zone: "lab",
      showMass: false,
    };
    const prevKind: ExitKind = idx > 0 ? (SPECS[idx - 1].exit.kind ?? "door") : "door";
    this.scene.add(room.group, room.root);
    const rb = new RB(this, room, spec, prevKind);
    rb.build();
    room.group.traverse((o) => {
      o.matrixAutoUpdate = false;
      o.updateMatrix();
    });
    // начальное положение механизмов
    for (const m of room.movers) m.reset();
    this.loaded.set(idx, room);
    return room;
  }
  unloadRoom(idx: number) {
    const r = this.loaded.get(idx);
    if (!r) return;
    if (this.held && this.held.prop.room === r) this.held = null;
    if (this.glowProp && this.glowProp.room === r) this.glowProp = null;
    for (const p of r.props) {
      for (const c of p.cols) this.colProp.delete(c.handle);
      this.world.removeRigidBody(p.body);
    }
    this.props = this.props.filter((p) => p.room !== r);
    for (const b of r.bodies) this.world.removeRigidBody(b);
    this.world.removeRigidBody(r.statics);
    this.scene.remove(r.group, r.root);
    const disp = (o: THREE.Object3D) => {
      if (o.userData.noDispose) return;
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        const mt = m.material as THREE.Material;
        if ((mt as THREE.MeshBasicMaterial).map && mt instanceof THREE.MeshBasicMaterial) {
          mt.map?.dispose();
          mt.dispose();
        }
      }
      o.children.forEach(disp);
    };
    disp(r.group);
    disp(r.root);
    for (const d of r.disposables) d.dispose();
    this.loaded.delete(idx);
  }
  private keepOnly(...idxs: number[]) {
    for (const k of [...this.loaded.keys()]) if (!idxs.includes(k)) this.unloadRoom(k);
  }
  private schedulePreload(idx: number) {
    clearTimeout(this.preloadTimer);
    if (idx >= ROOM_COUNT) return;
    this.preloadTimer = window.setTimeout(() => {
      if (this.mode === "play" && !this.loaded.has(idx)) this.loadRoom(idx);
    }, 1500);
  }

  /** Начать (или перезапустить) комнату idx и поставить игрока на вход. */
  startRoom(idx: number, announce = true) {
    idx = clamp(idx, 0, ROOM_COUNT - 1);
    this.cancelHeld();
    this.keepOnly(idx);
    const r = this.loadRoom(idx);
    this.current = r;
    this.trans = null;
    this.respawn(r);
    this.spotLamp = null;
    audio.setZone(r.zone);
    this.save.room = r.def.id;
    this.ui.hint(null);
    if (announce) this.ui.room(idx, r.def.name);
    this.fadeV = 1;
    this.fadeTarget = 0;
    this.ui.fade(1);
    this.saveNow();
    this.schedulePreload(idx + 1);
  }
  respawn(room: Room) {
    const s = room.spawn;
    this.pc.set(s.x, s.y + FEET + 0.04, s.z);
    this.pcPrev.copy(this.pc);
    this.vel.set(0, 0, 0);
    this.lastGroundVel.set(0, 0, 0);
    this.yaw = s.yaw;
    this.pitch = 0;
    this.targetYaw = this.yaw;
    this.targetPitch = this.pitch;
    this.pBody.setTranslation(this.pc, true);
    this.pBody.setNextKinematicTranslation(this.pc);
    this.eyeY = this.pc.y + EYE;
    this.lastSafe.copy(this.pc);
    this.grounded = false;
  }
  private respawnSafe() {
    this.pc.copy(this.lastSafe);
    this.pcPrev.copy(this.pc);
    this.vel.set(0, 0, 0);
    this.pBody.setTranslation(this.pc, true);
    this.pBody.setNextKinematicTranslation(this.pc);
    this.eyeY = this.pc.y + EYE;
  }
  /** Перезапуск комнаты: чистая пересборка — предметы, механизмы и двери в исходном состоянии. */
  restartRoom() {
    const r = this.current;
    if (!r) return;
    const idx = r.def.idx;
    this.cancelHeld();
    this.unloadRoom(idx);
    this.startRoom(idx, false);
    this.fadeV = 0;
    this.ui.fade(0);
    this.ui.toast("Комната перезапущена");
    audio.sfx("snap");
  }
  /** Вернуть все предметы текущей комнаты на безопасные места (кнопка в паузе). */
  returnItems() {
    if (this.held) this.releaseHeld(true);
    if (!this.current) return;
    for (const p of this.current.props) if (!p.lock) this.recoverProp(p);
    this.ui.toast("Предметы возвращены на безопасные места");
  }
  private cancelHeld() {
    const h = this.held;
    if (!h) return;
    this.held = null;
    h.prop.held = false;
    h.prop.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    this.buildPropCols(h.prop);
    this.recoverProp(h.prop);
  }

  /* ============================ ввод ============================ */
  private bindInput() {
    window.addEventListener("keydown", (e) => {
      if (e.repeat) return;
      if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
      this.keys.add(e.code);
      audio.unlock();
      if (this.mode !== "play") return;
      if (e.code === "Space") this.jumpBuf = 0.14;
      if (e.code === "KeyE" || e.code === "Enter") this.actionReq = true;
      if (e.code === "KeyR") this.rotAdjust += Math.PI / 12;
      if (e.code === "KeyQ") this.rotAdjust -= Math.PI / 12;
      if (e.code === "KeyH" || e.code === "KeyF1") this.requestHint();
      if (e.code === "KeyP" || e.code === "Escape") if (!this.paused && !this.locked) this.ui.pause();
      if (e.code === "KeyF") this.toggleFullscreen();
      if (this.ctrl === "touch" && this.settings.controls === "auto") this.autoSwitch(this.isTouchDevice ? "keyboard" : "mouse");
    });
    window.addEventListener("keyup", (e) => this.keys.delete(e.code));
    window.addEventListener("blur", () => this.keys.clear());
    document.addEventListener("mousemove", (e) => {
      if (!this.canControl() || this.ctrl !== "mouse") return;
      if (this.locked) {
        this.look(e.movementX * 0.0022, e.movementY * 0.0022);
      } else if (this.mouseDragging && e.buttons & 1) {
        this.look((e.clientX - this.lastMouse.x) * 0.0022, (e.clientY - this.lastMouse.y) * 0.0022);
        this.lastMouse = { x: e.clientX, y: e.clientY };
      }
    });
    this.canvas.addEventListener("pointerdown", (e) => {
      audio.unlock();
      if (e.pointerType === "touch") {
        if (this.settings.controls === "auto") this.autoSwitch("touch");
        return;
      }
      if (this.settings.controls === "auto" && this.ctrl === "touch" && e.pointerType === "mouse") this.autoSwitch("mouse");
      if (this.ctrl !== "mouse" || this.mode !== "play") return;
      this.mouseDragging = e.button === 0;
      this.lastMouse = { x: e.clientX, y: e.clientY };
      if (!this.locked && !this.paused && !this.suppressPause) {
        this.requestLock();
        return;
      }
      if (!this.locked) return;
      if (e.button === 0) this.actionReq = true;
      if (e.button === 2) this.requestHint();
    });
    document.addEventListener("pointerup", (e) => {
      if (e.pointerType === "mouse" && e.button === 0) this.mouseDragging = false;
    });
    document.addEventListener("pointercancel", () => {
      this.mouseDragging = false;
    });
    this.canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    this.canvas.addEventListener(
      "wheel",
      (e) => {
        if (this.held) this.rotAdjust += Math.sign(e.deltaY) * (Math.PI / 12);
      },
      { passive: true },
    );
    document.addEventListener("pointerlockchange", () => {
      const wasLocked = this.locked;
      this.locked = document.pointerLockElement === this.canvas;
      if (this.locked) {
        this.lockRequestPending = false;
        this.lockErrorShown = false;
        this.suppressPause = false;
      } else {
        this.mouseDragging = false;
      }
      if (this.locked && (this.mode !== "play" || this.paused || this.ctrl !== "mouse")) {
        this.releaseLock(true);
        return;
      }
      if (wasLocked && !this.locked && this.mode === "play" && !this.paused && !this.suppressPause && this.ctrl === "mouse") this.ui.pause();
    });
    document.addEventListener("pointerlockerror", () => {
      this.locked = false;
      this.pointerLockFailure();
    });
  }
  requestLock() {
    if (this.ctrl !== "mouse" || this.mode !== "play" || this.paused || this.locked || this.lockRequestPending) return;
    this.suppressPause = false;
    const request = this.canvas.requestPointerLock;
    if (!request) {
      this.pointerLockFailure();
      return;
    }
    this.lockRequestPending = true;
    this.lockErrorShown = false;
    try {
      const result = request.call(this.canvas);
      if (result && typeof result.then === "function") {
        void result.then(
          () => {
            this.lockRequestPending = false;
          },
          () => this.pointerLockFailure(),
        );
      }
    } catch {
      this.pointerLockFailure();
    }
  }
  private pointerLockFailure() {
    this.lockRequestPending = false;
    if (this.lockErrorShown) return;
    this.lockErrorShown = true;
    if (this.mode === "play" && !this.paused && this.ctrl === "mouse") this.ui.toast("Захват мыши недоступен — удерживайте левую кнопку мыши для обзора");
  }
  releaseLock(suppress = false) {
    this.suppressPause = suppress;
    this.lockRequestPending = false;
    this.mouseDragging = false;
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }
  look(dx: number, dy: number) {
    const sensitivity = this.settings.sens;
    this.rotateView(-dx * sensitivity, -dy * sensitivity * (this.settings.invertY ? -1 : 1));
  }
  private rotateView(yawDelta: number, pitchDelta: number) {
    this.targetYaw += yawDelta;
    this.targetPitch = clamp(this.targetPitch + pitchDelta, -1.5, 1.5);
  }
  touchLook(dx: number, dy: number) {
    if (this.canControl()) this.look(dx * 1.7, dy * 1.7);
  }
  touchJump() {
    if (this.canControl()) this.jumpBuf = 0.14;
  }
  touchAction() {
    this.actionReq = true;
  }
  touchRotate() {
    this.rotAdjust += Math.PI / 12;
  }
  touchHint() {
    this.requestHint();
  }
  setPaused(v: boolean) {
    this.paused = v;
    if (v) {
      this.saveNow();
      this.keys.clear();
      this.touchMove = { x: 0, y: 0 };
    }
  }
  toggleFullscreen() {
    const d = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => Promise<void> };
    if (document.fullscreenElement || d.webkitFullscreenElement) {
      void (document.exitFullscreen?.() ?? d.webkitExitFullscreen?.());
    } else {
      void (el.requestFullscreen?.({ navigationUI: "hide" } as FullscreenOptions) ?? el.webkitRequestFullscreen?.())?.catch?.(() => undefined);
    }
  }

  /* ============================ подсказки (только по кнопке) ============================ */
  requestHint() {
    if (!this.canControl() || !this.current) return;
    const r = this.current;
    const id = r.def.id;
    const n = this.save.hintCounts[id] ?? 0;
    if (n >= 2) {
      this.ui.toast("Подсказки для этой комнаты закончились (2/2)");
      audio.sfx("deny");
      return;
    }
    this.save.hintCounts[id] = n + 1;
    audio.sfx("hint");
    this.ui.hint({ text: r.spec.hints[n], n: n + 1 });
    this.saveNow();
  }
  hintsUsed(idx: number) {
    return this.save.hintCounts[roomId(idx)] ?? 0;
  }

  /* ============================ главный цикл ============================ */
  private tickFrame(t: number) {
    const lim = this.settings.fps;
    if (lim > 0 && t - this.lastRender < 1000 / lim - 2) return;
    this.lastRender = t;
    const dt = Math.min(0.05, (t - this.lastT) / 1000);
    this.lastT = t;
    this.update(dt);
    this.renderer.render(this.scene, this.camera);
  }

  private update(dt: number) {
    if (this.mode === "boot") return;
    if (!this.paused) {
      if (this.mode === "play" && this.ctrl === "keyboard") this.keyLook(dt);
      this.acc += dt;
      let steps = 0;
      while (this.acc >= 1 / 60 && steps < 4) {
        this.acc -= 1 / 60;
        steps++;
        this.pcPrev.copy(this.pc);
        if (this.current) for (const m of this.current.movers) m.step(1 / 60);
        if (this.mode === "play") this.stepPlayer(1 / 60);
        this.world.step();
      }
      if (steps === 4) this.acc = 0;
      this.syncProps();
      if (this.mode === "play") this.playTime += dt;
    }
    const alpha = clamp(this.acc * 60, 0, 1);
    if (this.mode === "menu" || this.mode === "end") this.updateMenuCam(dt);
    else if (this.mode === "play") this.updatePlayCamera(dt, alpha);
    this.camera.getWorldDirection(this.camDir);
    if (!this.paused) {
      this.updateHeld(dt);
      this.updateMechs(dt);
      this.updateTransition(dt);
      this.updateInteraction();
      this.safetyNet(dt);
      this.saveT += dt;
      if (this.saveT > 20 && this.mode === "play") {
        this.saveT = 0;
        this.saveNow();
      }
    }
    // плавное затемнение
    if (Math.abs(this.fadeV - this.fadeTarget) > 0.001) {
      const sp = this.fadeTarget > this.fadeV ? 2.4 : 1.7;
      this.fadeV = this.fadeTarget > this.fadeV ? Math.min(this.fadeTarget, this.fadeV + sp * dt) : Math.max(this.fadeTarget, this.fadeV - sp * dt);
      this.ui.fade(this.fadeV);
    }
    this.updateLights(dt);
    this.updateGlow(dt);
  }

  private keyLook(dt: number) {
    const k = this.keys;
    const sp = 1.9 * this.settings.sens * dt;
    let dx = 0;
    let dy = 0;
    if (k.has("ArrowLeft")) dx -= sp;
    if (k.has("ArrowRight")) dx += sp;
    if (k.has("ArrowUp")) dy -= sp;
    if (k.has("ArrowDown")) dy += sp;
    if (dx || dy) {
      this.rotateView(-dx, -dy * (this.settings.invertY ? -1 : 1));
    }
  }

  private syncProps() {
    for (const p of this.props) {
      if (p.held) continue;
      const t = p.body.translation();
      const r = p.body.rotation();
      p.mesh.position.set(t.x, t.y, t.z);
      p.mesh.quaternion.set(r.x, r.y, r.z, r.w);
    }
  }

  /* ============================ игрок ============================ */
  private stepPlayer(dt: number) {
    const k = this.keys;
    let mx = this.touchMove.x;
    let my = this.touchMove.y;
    const ctl = this.canControl();
    if (ctl) {
      if (k.has("KeyD") || (this.ctrl !== "keyboard" && k.has("ArrowRight"))) mx += 1;
      if (k.has("KeyA") || (this.ctrl !== "keyboard" && k.has("ArrowLeft"))) mx -= 1;
      if (k.has("KeyW") || (this.ctrl !== "keyboard" && k.has("ArrowUp"))) my += 1;
      if (k.has("KeyS") || (this.ctrl !== "keyboard" && k.has("ArrowDown"))) my -= 1;
    } else mx = my = 0;
    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }
    const speed = k.has("ShiftLeft") || k.has("ShiftRight") || this.touchSprint ? 5.4 : 3.9;
    const sy = Math.sin(this.yaw);
    const cy = Math.cos(this.yaw);
    const wx = (-sy * my + cy * mx) * speed;
    const wz = (-cy * my - sy * mx) * speed;
    const acc = (this.grounded ? 46 : 11) * dt;
    const mv = (cur: number, tgt: number, a: number) => (Math.abs(tgt - cur) <= a ? tgt : cur + Math.sign(tgt - cur) * a);
    const brake = this.grounded && len < 0.05 ? 70 * dt : acc;
    this.vel.x = mv(this.vel.x, wx, len < 0.05 ? brake : acc);
    this.vel.z = mv(this.vel.z, wz, len < 0.05 ? brake : acc);

    this.coyote = this.grounded ? 0.1 : Math.max(0, this.coyote - dt);
    this.jumpBuf = Math.max(0, this.jumpBuf - dt);
    this.vel.y = Math.max(-32, this.vel.y - GRAV * dt);
    if (ctl && this.jumpBuf > 0 && (this.grounded || this.coyote > 0)) {
      this.vel.y = 7.6;
      this.jumpBuf = 0;
      this.coyote = 0;
      this.grounded = false;
    }
    if (this.vel.y > 0) this.cc.disableSnapToGround();
    else this.cc.enableSnapToGround(0.22);

    const want = { x: this.vel.x * dt + this.lastGroundVel.x * dt, y: this.vel.y * dt, z: this.vel.z * dt + this.lastGroundVel.z * dt };
    this.cc.computeColliderMovement(this.pCol, want, undefined, grp(G_PLAYER, G_STATIC | G_PROP));
    const m = this.cc.computedMovement();
    const wasGrounded = this.grounded;
    this.grounded = this.cc.computedGrounded();
    this.lastGroundVel.set(0, 0, 0);
    let carryX = 0;
    let carryZ = 0;
    if (this.grounded) {
      const n = this.cc.numComputedCollisions();
      for (let i = 0; i < n; i++) {
        const c = this.cc.computedCollision(i);
        const par = c?.collider?.parent();
        if (!par || c!.normal2.y < 0.5) continue;
        if (par.isDynamic()) {
          const v = par.linvel();
          if (Math.hypot(v.x, v.z) > 0.02) this.lastGroundVel.set(v.x, 0, v.z);
        } else if (par.isKinematic() && this.current) {
          for (const mvr of this.current.movers) if (mvr.body.handle === par.handle) {
            carryX = mvr.delta.x;
            carryZ = mvr.delta.z;
          }
        }
      }
    }
    if (this.grounded && this.vel.y <= 0) {
      if (!wasGrounded && this.vel.y < -5) {
        this.dip = Math.min(0.14, -this.vel.y * 0.006);
        audio.sfx("land");
      }
      this.vel.y = 0;
    }
    if (m.y < want.y - 1e-4 && this.vel.y > 0) this.vel.y = 0;
    this.pc.set(this.pc.x + m.x + carryX, this.pc.y + m.y, this.pc.z + m.z + carryZ);
    if (dt > 0) {
      this.vel.x = m.x / dt - this.lastGroundVel.x;
      this.vel.z = m.z / dt - this.lastGroundVel.z;
    }
    this.pBody.setNextKinematicTranslation(this.pc);
    this.stuckCheck(dt);
  }

  private nearPit(x: number, z: number, margin: number) {
    const r = this.current;
    if (!r) return false;
    return r.pits.some((p) => x > p[0] - margin && x < p[2] + margin && z > p[1] - margin && z < p[3] + margin);
  }

  /** Страховка: застревание в геометрии и падение в яму. */
  private stuckCheck(dt: number) {
    const r = this.current;
    if (!r) return;
    this.stuckT += dt;
    if (this.stuckT < 0.3) return;
    this.stuckT = 0;
    const hit = this.world.intersectionWithShape(this.pc, { x: 0, y: 0, z: 0, w: 1 }, new RAPIER.Capsule(CAP_HH - 0.05, CAP_R - 0.06), undefined, grp(G_HELD, G_STATIC | G_PROP));
    if (hit) {
      if (++this.stuckCount >= 3) {
        this.stuckCount = 0;
        this.freePlayer();
      }
    } else {
      this.stuckCount = 0;
      if (this.grounded && !this.nearPit(this.pc.x, this.pc.z, 1.0) && this.pc.y > r.def.origin.y) this.lastSafe.copy(this.pc);
    }
    // упал в яму (если это не люк-выход) — возвращаем на последнюю твёрдую землю
    const inExit = r.exitOpen && r.exitZone.containsPoint(this.pc);
    if (!inExit && ((this.pc.y < r.def.origin.y - 1.3 && this.nearPit(this.pc.x, this.pc.z, 0)) || this.pc.y < r.def.origin.y - 9)) {
      this.respawnSafe();
      this.ui.toast("Вы упали — возвращаем на край");
    }
  }
  private freePlayer() {
    const cap = new RAPIER.Capsule(CAP_HH - 0.05, CAP_R - 0.06);
    for (let r = 0.3; r <= 3; r += 0.3)
      for (let a = 0; a < 8; a++)
        for (const dy of [0, 0.4, 0.9]) {
          const p = new THREE.Vector3(this.pc.x + Math.cos(a * 0.785) * r, this.pc.y + dy, this.pc.z + Math.sin(a * 0.785) * r);
          if (!this.world.intersectionWithShape(p, { x: 0, y: 0, z: 0, w: 1 }, cap, undefined, grp(G_HELD, G_STATIC | G_PROP))) {
            this.pc.copy(p);
            this.pBody.setNextKinematicTranslation(p);
            this.vel.set(0, 0, 0);
            return;
          }
        }
    this.respawnSafe();
  }

  private updatePlayCamera(dt: number, alpha: number) {
    const yawDelta = Math.atan2(Math.sin(this.targetYaw - this.yaw), Math.cos(this.targetYaw - this.yaw));
    const lookBlend = 1 - Math.exp(-28 * dt);
    this.yaw += yawDelta * lookBlend;
    this.pitch += (this.targetPitch - this.pitch) * lookBlend;
    const px = this.pcPrev.x + (this.pc.x - this.pcPrev.x) * alpha;
    const pz = this.pcPrev.z + (this.pc.z - this.pcPrev.z) * alpha;
    const py = this.pcPrev.y + (this.pc.y - this.pcPrev.y) * alpha + EYE;
    const diff = py - this.eyeY;
    this.eyeY = Math.abs(diff) > 0.6 ? py : damp(this.eyeY, py, 26, dt);
    this.dip = damp(this.dip, 0, 9, dt);
    this.camera.position.set(px, this.eyeY - this.dip, pz);
    this.camera.rotation.set(this.pitch, this.yaw, 0, "YXZ");
  }
  private updateMenuCam(dt: number) {
    this.menuT += dt;
    const r = this.current ?? this.loaded.get(0);
    if (!r) return;
    const t = this.menuT * 0.12;
    const o = r.def.origin;
    const rr = Math.min(r.spec.w, r.spec.d) * 0.28;
    this.camera.position.set(o.x + Math.cos(t) * rr, Math.min(2.6, r.spec.h - 1.2), o.z + Math.sin(t) * rr);
    this.camera.lookAt(o.x + Math.cos(t + 2.4) * rr * 1.4, 1.0, o.z + Math.sin(t + 2.4) * rr * 1.4);
    this.camera.updateMatrixWorld();
  }

  /* ============================ захват и масштаб ============================ */
  private pickRay(maxT: number) {
    return this.world.castRay(new RAPIER.Ray(this.camera.position, this.camDir), maxT, true, undefined, grp(0xffff, G_STATIC | G_PROP), this.pCol);
  }

  /** Свободно ли место для предмета (статика, предметы, игрок). */
  isFree(p: Prop, center: THREE.Vector3, s: number, yaw: number): boolean {
    const q = yawQ(yaw);
    const base = p.tmpl.center.clone().multiplyScalar(s).applyQuaternion(q);
    const bodyPos = center.clone().sub(base);
    const rot = { x: 0, y: 0, z: 0, w: 1 };
    for (const c of p.tmpl.cols) {
      const cp = c.c.clone().multiplyScalar(s).applyQuaternion(q).add(bodyPos);
      const qq = q.clone().multiply(c.q);
      rot.x = qq.x;
      rot.y = qq.y;
      rot.z = qq.z;
      rot.w = qq.w;
      const sh = (v: number) => Math.max(v * s * 0.5, v * s * 0.96 - 0.004);
      let shape: RAPIER.Shape;
      if (c.t === "box") shape = new RAPIER.Cuboid(sh(c.h[0]), sh(c.h[1]), sh(c.h[2]));
      else if (c.t === "cyl") shape = new RAPIER.Cylinder(sh(c.hh), sh(c.r));
      else shape = new RAPIER.Ball(sh(c.r));
      if (this.world.intersectionWithShape(cp, rot, shape, undefined, grp(G_HELD, G_STATIC | G_PROP | G_PLAYER))) return false;
    }
    return true;
  }

  private tryGrab(hit: RAPIER.RayColliderHit) {
    const p = this.colProp.get(hit.collider.handle);
    if (!p || p.held) return false;
    if (p.lock) this.unlockProp(p);
    const c = p.worldCenter();
    const d0 = Math.max(0.3, c.distanceTo(this.camera.position));
    const q = p.body.rotation();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion(q.x, q.y, q.z, q.w), "YXZ");
    this.clearPropCols(p);
    p.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    p.held = true;
    this.held = { prop: p, k: p.scale / d0, yawOff: e.y - this.yaw, yaw: e.y, curC: c.clone(), curS: p.scale, tgtC: c.clone(), tgtS: p.scale, validC: c.clone(), validS: p.scale, blocked: false };
    audio.sfx("pickup");
    return true;
  }

  private updateHeld(dt: number) {
    const h = this.held;
    if (!h || !this.canControl()) return;
    const p = h.prop;
    const tm = p.tmpl;
    h.yawOff += this.rotAdjust;
    this.rotAdjust = 0;
    h.yaw = this.yaw + h.yawOff;
    const dv = this.camDir;
    const cam = this.camera.position;
    const hit = this.pickRay(60);
    const D = hit ? hit.timeOfImpact : 40;
    const cx = Math.cos(h.yaw);
    const sx = Math.sin(h.yaw);
    const h1 = Math.abs(dv.x * cx - dv.z * sx) * tm.half.x + Math.abs(dv.y) * tm.half.y + Math.abs(dv.x * sx + dv.z * cx) * tm.half.z;
    const smin = p.minS;
    const smax = p.maxS;
    const solve = (Dd: number) => {
      let d = Dd / (1 + h.k * h1);
      let s = h.k * d;
      if (s > smax) {
        s = smax;
        d = Dd - s * h1;
      } else if (s < smin) {
        s = smin;
        d = Dd - s * h1;
      }
      return { d: Math.max(d, 0.25), s };
    };
    const t0 = solve(D);
    const at = (d: number) => ({ c: cam.clone().addScaledVector(dv, d), s: clamp(h.k * d, smin, smax) });
    let best = { c: cam.clone().addScaledVector(dv, t0.d), s: t0.s };
    let ok = this.isFree(p, best.c, best.s, h.yaw);
    h.blocked = false;
    if (!ok) {
      let hi = t0.d;
      let lo = -1;
      const N = 18;
      for (let i = 1; i <= N; i++) {
        const dd = t0.d + (0.3 - t0.d) * (i / N);
        const m = at(dd);
        if (this.isFree(p, m.c, m.s, h.yaw)) {
          lo = dd;
          break;
        }
        hi = dd;
      }
      if (lo > 0) {
        for (let i = 0; i < 6; i++) {
          const mid = (lo + hi) / 2;
          const m = at(mid);
          if (this.isFree(p, m.c, m.s, h.yaw)) lo = mid;
          else hi = mid;
        }
        best = at(lo);
        ok = true;
      } else {
        h.blocked = true;
        best = { c: h.validC.clone(), s: h.validS };
        if (!this.isFree(p, best.c, best.s, h.yaw)) {
          const t = at(0.5);
          best = { c: t.c, s: Math.max(smin, Math.min(t.s, 0.6)) };
        }
      }
    }
    h.tgtC.copy(best.c);
    h.tgtS = best.s;
    if (!h.blocked) {
      h.validC.copy(best.c);
      h.validS = best.s;
    }
    const a = 1 - Math.exp(-20 * dt);
    h.curC.lerp(h.tgtC, a);
    h.curS += (h.tgtS - h.curS) * a;
    p.scale = h.curS;
    const q = yawQ(h.yaw);
    const bp = tm.center.clone().multiplyScalar(h.curS).applyQuaternion(q).negate().add(h.curC);
    p.mesh.position.copy(bp);
    p.mesh.quaternion.copy(q);
    p.mesh.scale.setScalar(h.curS);
    p.body.setTranslation(bp, true);
    p.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
  }

  private releaseHeld(force = false) {
    const h = this.held;
    if (!h) return;
    const p = h.prop;
    if (h.blocked && !force) {
      audio.sfx("deny");
      this.ui.toast("Здесь нет места");
      return;
    }
    let c = h.curC;
    let s = h.curS;
    if (!this.isFree(p, c, s, h.yaw)) {
      c = h.validC;
      s = h.validS;
      if (!this.isFree(p, c, s, h.yaw)) {
        if (!force) {
          audio.sfx("deny");
          this.ui.toast("Здесь нет места");
          return;
        }
        this.cancelHeld();
        return;
      }
    }
    const q = yawQ(h.yaw);
    const bp = p.tmpl.center.clone().multiplyScalar(s).applyQuaternion(q).negate().add(c);
    p.scale = s;
    p.mesh.scale.setScalar(s);
    p.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    p.body.setTranslation(bp, true);
    p.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.buildPropCols(p);
    p.body.wakeUp();
    p.held = false;
    p.safe.p.copy(bp);
    p.safe.q.copy(q);
    this.held = null;
    audio.sfx("release");
    for (const so of p.room.sockets) {
      if (so.accepts(p)) {
        so.accept(p);
        break;
      }
    }
  }

  /* ---- аварийное восстановление предметов: предмет никогда не пропадает ---- */
  private safetyNet(dt: number) {
    this.safeT += dt;
    if (this.safeT < 0.25) return;
    this.safeT = 0;
    for (const p of this.props) {
      if (p.held || p.lock) continue;
      const t = p.body.translation();
      const r = p.room;
      const bad = !Number.isFinite(t.x + t.y + t.z) || t.y < r.min.y || t.y > r.max.y + 6 || t.x < r.min.x - 1 || t.x > r.max.x + 1 || t.z < r.min.z - 1 || t.z > r.max.z + 1;
      if (bad) {
        this.recoverProp(p);
        continue;
      }
      const v = p.body.linvel();
      if (Math.hypot(v.x, v.y, v.z) < 0.15) {
        if (this.propStuck(p)) this.recoverProp(p);
        else {
          p.safe.p.set(t.x, t.y, t.z);
          const q = p.body.rotation();
          p.safe.q.set(q.x, q.y, q.z, q.w);
        }
      }
    }
  }
  private propStuck(p: Prop) {
    const t = p.body.translation();
    const r = p.body.rotation();
    const bq = new THREE.Quaternion(r.x, r.y, r.z, r.w);
    const s = p.scale;
    for (const c of p.tmpl.cols) {
      const cp = c.c.clone().multiplyScalar(s).applyQuaternion(bq).add(new THREE.Vector3(t.x, t.y, t.z));
      const qq = bq.clone().multiply(c.q);
      const sh = (v: number) => Math.max(v * s * 0.4, v * s * 0.8 - 0.01);
      let shape: RAPIER.Shape;
      if (c.t === "box") shape = new RAPIER.Cuboid(sh(c.h[0]), sh(c.h[1]), sh(c.h[2]));
      else if (c.t === "cyl") shape = new RAPIER.Cylinder(sh(c.hh), sh(c.r));
      else shape = new RAPIER.Ball(sh(c.r));
      if (this.world.intersectionWithShape(cp, { x: qq.x, y: qq.y, z: qq.z, w: qq.w }, shape, undefined, grp(G_HELD, G_STATIC), p.cols[0])) return true;
    }
    return false;
  }
  recoverProp(p: Prop) {
    const tryAt = (pos: THREE.Vector3, q: THREE.Quaternion) => {
      const e = new THREE.Euler().setFromQuaternion(q, "YXZ");
      const c = p.tmpl.center.clone().multiplyScalar(p.scale).applyQuaternion(q).add(pos);
      return this.isFree(p, c, p.scale, e.y);
    };
    let pos = p.safe.p.clone();
    let q = p.safe.q.clone();
    let found = false;
    for (let dy = 0; dy <= 4 && !found; dy += 0.25) {
      const test = pos.clone().add(new THREE.Vector3(0, dy, 0));
      if (tryAt(test, q)) {
        pos = test;
        found = true;
      }
    }
    if (!found) {
      pos = p.init.p.clone();
      q = p.init.q.clone();
      if (p.scale !== p.init.s) this.setPropScale(p, p.init.s);
      for (let dy = 0; dy <= 6 && !found; dy += 0.25) {
        const test = pos.clone().add(new THREE.Vector3(0, dy, 0));
        if (tryAt(test, q)) {
          pos = test;
          found = true;
        }
      }
    }
    p.body.setTranslation(pos, true);
    p.body.setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }, true);
    p.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    p.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    p.body.wakeUp();
  }
  setPropScale(p: Prop, s: number) {
    p.scale = s;
    p.mesh.scale.setScalar(s);
    this.buildPropCols(p);
  }

  /* ============================ взаимодействие ============================ */
  private updateInteraction() {
    if (!this.canControl()) {
      this.hoverProp = null;
      this.setCross("idle");
      this.setPrompt(null);
      this.setMass(null);
      this.actionReq = false;
      return;
    }
    const r = this.current;
    if (!r) return;
    const cam = this.camera.position;
    let hp: Prop | null = null;
    let hitT = Infinity;
    let hit: RAPIER.RayColliderHit | null = null;
    if (!this.held) {
      hit = this.pickRay(18);
      if (hit) {
        hp = this.colProp.get(hit.collider.handle) ?? null;
        hitT = hit.timeOfImpact;
      }
    }
    this.hoverProp = hp;
    let best: Interactable | null = null;
    let bestT = 3.4;
    for (const it of r.interact) {
      if (it.enabled && !it.enabled()) continue;
      const v = it.pos.clone().sub(cam);
      const t = v.dot(this.camDir);
      if (t < 0.2 || t > bestT) continue;
      if (v.addScaledVector(this.camDir, -t).length() > it.r) continue;
      const wall = this.world.castRay(new RAPIER.Ray(cam, this.camDir), t - 0.12, true, undefined, grp(0xffff, G_STATIC | G_PROP), this.pCol);
      if (wall) continue;
      best = it;
      bestT = t;
    }
    const useIt = best && !this.held && (!hp || bestT <= hitT);
    if (this.actionReq) {
      this.actionReq = false;
      if (this.held) this.releaseHeld();
      else if (useIt && best) best.use();
      else if (hit && hp) this.tryGrab(hit);
    }
    if (this.held) this.setCross(this.held.blocked ? "blocked" : "held");
    else if (useIt) this.setCross("use");
    else if (hp) this.setCross("hover");
    else this.setCross("idle");
    let prompt: string | null = null;
    if (this.held) prompt = this.held.blocked ? "Нет места" : "Отпустить";
    else if (useIt && best) prompt = best.label;
    else if (hp) prompt = "Взять";
    this.setPrompt(prompt);
    const mp = this.held?.prop ?? hp;
    if (mp && mp.room.showMass) this.setMass("≈ " + (mp.mass() < 10 ? mp.mass().toFixed(1) : Math.round(mp.mass())) + " кг");
    else this.setMass(null);
  }
  private setCross(s: "idle" | "hover" | "held" | "blocked" | "use") {
    if (this.lastCross !== s) {
      this.lastCross = s;
      this.ui.crosshair(s);
    }
  }
  private setPrompt(s: string | null) {
    if (this.lastPrompt !== s) {
      this.lastPrompt = s;
      this.ui.prompt(s);
    }
  }
  private setMass(s: string | null) {
    if (this.lastMass !== s) {
      this.lastMass = s;
      this.ui.mass(s);
    }
  }
  private setPropGlow(p: Prop | null, on: boolean) {
    if (!p) return;
    p.mesh.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const orig = m.userData.orig as THREE.MeshStandardMaterial;
      m.material = on && isGlowable(orig) ? glowClone(orig) : orig;
    });
  }
  private updateGlow(dt: number) {
    const want = this.settings.glow && !this.held && this.canControl() ? this.hoverProp : null;
    if (this.glowProp && this.glowProp !== want) {
      this.glowLevel = Math.max(0, this.glowLevel - dt * 6);
      if (this.glowLevel <= 0) {
        this.setPropGlow(this.glowProp, false);
        this.glowProp = null;
      }
    }
    if (!this.glowProp && want) {
      this.glowProp = want;
      this.setPropGlow(want, true);
    }
    if (this.glowProp && this.glowProp === want) this.glowLevel = Math.min(0.2, this.glowLevel + dt * 0.9);
    setGlowLevel(this.glowLevel);
  }

  /* ============================ механизмы, цели, переходы ============================ */
  private updateMechs(dt: number) {
    const r = this.current;
    if (!r) return;
    for (const m of r.mechs) m.update(dt);
    if (!r.solved && this.mode === "play" && r.goal && r.goal()) this.markSolved(r);
    r.exitInd?.set(r.exitOpen);
  }
  markSolved(r: Room) {
    r.solved = true;
    r.exitOpen = true;
    audio.sfx("solve");
    audio.sfx("door");
    if (!this.save.solved.includes(r.def.id)) this.save.solved.push(r.def.id);
    this.ui.toast("Путь открыт");
    this.saveNow();
  }
  private updateTransition(dt: number) {
    const r = this.current;
    if (this.mode !== "play" || !r) return;
    if (!this.trans) {
      if (r.exitOpen && r.exitZone.containsPoint(this.pc)) {
        if (this.held) this.cancelHeld();
        this.trans = { t: 0, to: r.def.idx + 1, switched: false };
        this.fadeTarget = 1;
        this.ui.hint(null);
        audio.sfx("snap");
      }
      return;
    }
    const T = this.trans;
    T.t += dt;
    if (T.to >= ROOM_COUNT) {
      if (this.fadeV >= 0.99 && !T.switched) {
        T.switched = true;
        this.finishGame();
      }
      return;
    }
    if (this.fadeV >= 0.99 && !T.switched) {
      T.switched = true;
      const idx = T.to;
      this.keepOnly(idx);
      this.trans = null;
      this.startRoom(idx);
      this.fadeV = 1;
      this.fadeTarget = 0;
    }
  }
  private finishGame() {
    this.mode = "end";
    this.save.finished = true;
    this.releaseLock(true);
    SaveManager.save({ ...this.save, solved: [...this.save.solved], hintCounts: { ...this.save.hintCounts }, playTime: this.playTime, finished: true });
    this.ui.mode("end");
    this.ui.finale({ time: this.playTime });
    this.fadeTarget = 0;
    this.trans = null;
    const r = this.current;
    if (r) this.menuT = 0;
  }

  /* ============================ свет ============================ */
  private updateLights(dt: number) {
    const cur = this.current;
    if (!cur) return;
    const hc = new THREE.Color(cur.hemi[0]);
    this.hemi.color.lerp(hc, 1 - Math.exp(-3 * dt));
    this.hemi.groundColor.lerp(new THREE.Color(cur.hemi[1]), 1 - Math.exp(-3 * dt));
    this.hemi.intensity = damp(this.hemi.intensity, cur.hemi[2], 3, dt);
    const main = cur.lamps.find((l) => l.main) ?? cur.lamps[0] ?? null;
    if (main !== this.spotLamp) {
      this.spot.intensity = damp(this.spot.intensity, 0, 14, dt);
      if (this.spot.intensity < 1 || !this.spotLamp) {
        this.spotLamp = main;
        if (main) {
          this.spot.position.copy(main.pos);
          this.spot.target.position.set(main.pos.x, cur.def.origin.y, main.pos.z);
          this.spot.color.setHex(main.color);
          this.spot.distance = main.dist;
          this.spot.angle = 1.18;
          this.spot.shadow.camera.far = Math.max(20, main.dist);
          this.spot.shadow.camera.updateProjectionMatrix();
        }
      }
    } else if (main) this.spot.intensity = damp(this.spot.intensity, main.intensity, 6, dt);
    const cands = cur.lamps.filter((l) => l !== main);
    cands.sort((a, b) => a.pos.distanceToSquared(this.camera.position) - b.pos.distanceToSquared(this.camera.position));
    const want = new Set(cands.slice(0, this.pool.length));
    for (const e of this.pool) {
      if (e.lamp && !want.has(e.lamp)) {
        e.v = damp(e.v, 0, 8, dt);
        if (e.v < 0.02) e.lamp = null;
      }
    }
    for (const l of want) {
      if (this.pool.some((e) => e.lamp === l)) continue;
      const free = this.pool.find((e) => !e.lamp);
      if (free) {
        free.lamp = l;
        free.l.position.copy(l.pos);
        free.l.color.setHex(l.color);
        free.l.distance = l.dist;
        free.v = 0;
      }
    }
    for (const e of this.pool) {
      if (e.lamp) {
        e.v = damp(e.v, 1, 4, dt);
        e.l.intensity = e.lamp.intensity * e.v;
      } else e.l.intensity = 0;
    }
  }

  /* ============================ сохранения и жизненный цикл ============================ */
  saveNow() {
    if (this.mode !== "play") return;
    this.save.playTime = this.playTime;
    this.save.started = true;
    SaveManager.save({ ...this.save, solved: [...this.save.solved], hintCounts: { ...this.save.hintCounts } });
  }
  hasSave() {
    const s = SaveManager.load();
    return !!s && s.started && !s.finished;
  }
  /** Номер комнаты, доступной для выбора: все пройденные + следующая. */
  unlockedCount() {
    let m = -1;
    for (const id of this.save.solved) m = Math.max(m, roomIdx(id));
    return Math.min(ROOM_COUNT, m + 2);
  }
  continueGame() {
    const s = SaveManager.load();
    if (!s) return this.newGame();
    this.save = s;
    this.playTime = s.playTime;
    this.beginPlay(roomIdx(s.room));
  }
  newGame() {
    SaveManager.clear();
    this.save = newSave();
    this.save.started = true;
    this.playTime = 0;
    this.beginPlay(0);
  }
  /** Перейти к комнате из списка (счётчики подсказок и прогресс сохраняются). */
  selectRoom(idx: number) {
    if (idx >= this.unlockedCount() && idx > 0) return;
    this.save.started = true;
    this.save.finished = false;
    this.beginPlay(idx);
  }
  private beginPlay(idx: number) {
    this.paused = false;
    this.mode = "play";
    this.ui.mode("play");
    this.resolveControls();
    this.startRoom(idx);
    this.fadeV = 1;
    this.fadeTarget = 0;
    this.requestLock();
  }
  setMode(m: Mode) {
    this.mode = m;
    this.ui.mode(m);
  }
  exitToMenu() {
    this.cancelHeld();
    this.saveNow();
    this.paused = false;
    this.ui.hint(null);
    this.releaseLock(true);
    this.trans = null;
    this.fadeV = 0;
    this.fadeTarget = 0;
    this.ui.fade(0);
    this.menuT = 0;
    this.keepOnly(0);
    this.current = this.loadRoom(0);
    this.setMode("menu");
    audio.setZone("lab");
  }
  resetAfterFinale() {
    this.ui.finale(null);
    this.save = newSave();
    this.exitToMenu();
  }
  dispose() {
    cancelAnimationFrame(this.raf);
    this.renderer.dispose();
  }
}
