/**
 * The neighbourhood around the court, in 3D. Each house is a project, each person in front of it a session or a task.
 * `show` gets the truth. Whatever differs from it is played, one scene after the other, until the picture is right again.
 * The page stays complete without this file: everything here is in the lists too.
 */
import * as THREE from "three";
import { samePerson, type Person, type Street } from "../../core/street.ts";
import type { Message } from "../../core/types.ts";
import { makeBalls, type Ball } from "./balls.ts";
import { COACH, houseX, makeBag, makeBarbell, makeBlock, makeStool, REST, RIM, TEA, motorbike } from "./block.ts";
import { makeCamera, type Turn } from "./camera.ts";
import { Actor, type Place, type PoseName } from "./cast.ts";
import { photograph } from "./faces.ts";
import { at, box, dispose, fuse, group, mesh, nth, size, tube, turn } from "./kit.ts";
import { makeCoach, makePerson, makeReferee, makeWorker, type Rig } from "./people.ts";
import { makeSparks } from "./sparks.ts";

type Spot = readonly [x: number, z: number];
export interface StreetOptions {
  t: (code: string, params?: Message["params"]) => string;
  /** The colour of a project, by its place in the config. */
  colour: (look: number) => string;
  moving: boolean;
  onOpen: (person: Person) => void;
  /** The mouse is over this person, or over nobody. */
  onPoint: (person: Person | null) => void;
  onAway: (away: boolean) => void;
  /** This machine is too slow for motion, so the picture stands still from now on. */
  onSlow: () => void;
  onLost: () => void;
}
export interface StreetScene {
  show: (street: Street) => void;
  light: (id: string | null) => void;
  steer: (turn: Turn | "home") => void;
  setMoving: (on: boolean) => void;
  faces: (looks: readonly number[]) => Map<number, string>;
  dispose: () => void;
}

const HOUSES = 6;
const SIZE = 0.92;
const COURT: readonly Spot[] = [[3.2, 3.3], [5.6, 5.3], [7.6, 2.5], [2.9, 6.6]];
/** More news than this at once is not played. The picture just becomes right. */
const TOO_MUCH = 4;
/** What a slow machine gives up, step by step. */
const QUALITY = [{ pixels: 2, shadow: 2048 }, { pixels: 1, shadow: 1024 }, { pixels: 0.75, shadow: 0 }] as const;
const SLOW_MS = 40;
const HOPELESS_MS = 150;
const WARM_UP_MS = 800;
const WATCH_MS = 1500;
const CALM_FRAME_MS = 30;

/** Is one of the ids of this person the given one? */
export const isPerson = (p: Person, id: string): boolean => p.id === id || p.session === id || p.task === id || p.pull === id;

export async function openStreet(stage: HTMLElement, { t, colour, moving, onOpen, onPoint, onAway, onSlow, onLost }: StreetOptions): Promise<StreetScene> {
  await Promise.all(["700 40px 'Barlow Condensed'", "600 16px Barlow"].map((f) => document.fonts.load(f, "Cần bạn")));
  const canvas = document.createElement("canvas");
  const labels = document.createElement("div");
  labels.className = "labels";
  const caption = document.createElement("p");
  caption.className = "call";
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: "low-power" });
  stage.prepend(canvas, caption, labels);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.localClippingEnabled = true;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color("#cfe6ea");
  scene.fog = new THREE.Fog("#d9e6e0", 52, 96);
  const sun = new THREE.DirectionalLight("#fff0d2", 2.55);
  sun.position.set(-13, 21, 17);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -21, right: 21, top: 16, bottom: -14, near: 1, far: 75 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.03;
  scene.add(new THREE.HemisphereLight("#ffffff", "#cdb188", 1.75), sun);

  // ---- Time, and the small steps of a scene ----

  let disposed = false;
  let visible = true;
  let clock = 0;
  let timers: { at: number; done: () => void }[] = [];
  let tempo = 1;
  let wantTempo = 1;
  let playing = false;
  let lastPlay = 0;
  /** Frames that still have to be drawn when nothing moves. */
  let wanted = 2;
  const repaint = (): void => void (wanted = 2);
  /** Nobody watches a street that is out of view, so nothing waits for it. */
  const still = (): boolean => disposed || !moving || !visible || document.hidden;
  const wait = (seconds: number): Promise<void> => (still() ? Promise.resolve() : new Promise((done) => timers.push({ at: clock + seconds, done })));
  function go(a: Actor, [x, z]: Spot, pace = 4.4, style: PoseName | null = null): Promise<void> {
    if (still() || a.gone) {
      Object.assign(a, { x, z });
      return Promise.resolve();
    }
    a.goal?.done();
    a.pace = pace;
    return new Promise((done) => (a.goal = { x, z, done, style: style ?? (a.ball ? "carry" : "run") }));
  }
  async function walk(a: Actor, points: readonly Spot[], pace: number, style: PoseName | null = null): Promise<void> {
    for (const p of points) await go(a, p, pace, style);
  }
  function jump(a: Actor, { x, y = 0, z }: Place, time: number, high: number): Promise<void> {
    if (still() || a.gone) {
      Object.assign(a, { x, y, z });
      return Promise.resolve();
    }
    a.leap?.done();
    return new Promise((done) => (a.leap = { from: { x: a.x, y: a.y, z: a.z }, to: { x, y, z }, high, time, t: 0, done }));
  }

  const balls = makeBalls(scene, still);
  const sparks = makeSparks(scene, still);
  const eye = makeCamera(stage, canvas, { still, repaint, onAway });
  const { film } = eye;

  /** Ends every step at once, so the picture always reaches the truth, also without motion. */
  function finishSteps(): void {
    timers.splice(0).forEach(({ done }) => done());
    for (const a of everyone()) a.arrive();
    balls.finish();
    eye.endShot();
    wantTempo = tempo = 1;
  }

  // ---- People ----

  const people = new Map<string, Actor>();
  const leaving = new Set<Actor>();
  const extra = (rig: Rig, [x, z]: Spot, base: PoseName, facing: number | null): Actor => enter(new Actor(scaled(rig), x, z, base, facing));
  const scaled = (rig: Rig): Rig => (rig.root.scale.setScalar(SIZE), rig);
  const enter = (a: Actor): Actor => (scene.add(a.rig.root), a);

  const you = extra(makeCoach(), COACH, "idle", 0.75);
  const referee = extra(makeReferee(), [5.3, 1.95], "idle", 0.1);
  const lady = extra(makePerson({ head: "lady", color: "#8a5fa8", limb: "#f0c49c" }), [TEA[0], TEA[1] - 0.35], "tend", 0.05);
  const courierRig = makePerson({ head: "rider", color: "#cf5a2a", limb: "#e9b88c" });
  const bike = fuse(group(motorbike("#cf5a2a"), at(box(0.72, 0.66, 0.72, "#f0a63a", 0.05), -0.86, 1.32, 0), at(box(0.74, 0.12, 0.74, "#fff6e6", 0.03), -0.86, 1.5, 0)));
  courierRig.root.add(at(turn(size(bike, 1.3), 0, -Math.PI / 2), 0, -0.56, 0.32));
  const courier = extra(courierRig, [24, -1.5], "ride", null);
  courier.rig.root.visible = false;
  const crew = [you, referee, lady];
  const everyone = (): Actor[] => [...crew, courier, ...people.values(), ...leaving];
  const watchers = (): Actor[] => [...crew, ...people.values()].filter((a) => !a.claimed);
  const at_ = (place: Person["place"]): Actor[] => [...people.values()].filter((a) => a.person?.place === place);

  function say(a: Actor, text: string, seconds = 1.9): void {
    if (!still() && !a.gone) a.words = { text, until: clock + seconds };
  }
  function facing(a: Actor, b: Actor): void {
    a.turn = b.turn = null;
    a.face = b;
    b.face = a;
  }

  // ---- Houses. A small street keeps to the middle ----

  let shown: Street = { houses: [], people: [], hidden: 0 };
  let truth: Street = shown;
  let block = makeBlock([], { gym: "", tea: "" });
  const first = (): number => Math.floor((HOUSES - shown.houses.length) / 2);
  const homeX = (p: Person): number => houseX(first() + Math.max(0, shown.houses.findIndex((h) => h.id === p.projectId)));
  const lookOf = (p: Person): number => shown.houses.find((h) => h.id === p.projectId)?.look ?? -1;
  const nameOf = (h: Street["houses"][number]): string => h.name || t("street.outside");
  const plan = (s: Street): string => JSON.stringify(s.houses.map((h) => [h.id, h.name, h.look]));

  function build(street: Street): void {
    for (const a of [...people.values()]) drop(a);
    for (const p of parcels.values()) removeParcel(p);
    parcels.clear();
    scene.remove(block.root);
    dispose(block.root);
    shown = street;
    const tenants = Array.from({ length: HOUSES }, (_, i) => {
      const h = street.houses[i - first()];
      return h ? { name: nameOf(h), color: colour(h.look) } : null;
    });
    block = makeBlock(tenants, { gym: t("street.gym"), tea: t("street.tea") });
    scene.add(block.root);
    for (const p of street.people) stand(newcomer(p), p);
    refreshHouses();
  }
  /** Shutters, lanterns, parcels: everything about a house that needs no actor. */
  function refreshHouses(): void {
    block.doors.forEach((d, i) => {
      const h = shown.houses[i - first()];
      const own = h ? [...people.values()].filter((a) => a.person?.projectId === h.id) : [];
      d.want = own.some((a) => a.person?.place === "nap") ? 1 : 0;
      d.call = own.some((a) => a.person?.place === "kerb");
      if (still()) d.shut = d.want;
    });
    layParcels();
    repaint();
  }

  const doorOf = (p: Person): Spot => [homeX(p), -6.7];
  function placesFor(p: Person): readonly Spot[] {
    const x = homeX(p);
    if (p.place === "court") return COURT;
    if (p.place === "rest") return REST.map((r) => r.at);
    return p.place === "kerb" ? [[x + 0.95, -3.35], [x - 0.75, -3.05]] : [[x - 1.35, -4.35], [x + 1.35, -4.35]];
  }
  function take(a: Actor, p: Person): Spot {
    a.spot = null;
    const spots = placesFor(p);
    const taken = (s: Spot): boolean => [...people.values()].some((o) => o.spot && Math.hypot(o.spot[0] - s[0], o.spot[1] - s[1]) < 0.3);
    return (a.spot = spots.find((s) => !taken(s)) ?? nth(spots, 0));
  }

  function newcomer(p: Person): Actor {
    const [x, z] = doorOf(p);
    const a = enter(new Actor(scaled(makeWorker(lookOf(p), colour(lookOf(p)), p.number)), x, z));
    a.person = p;
    people.set(p.id, a);
    return a;
  }
  /** The same person with newer facts. A new number needs a new shirt. */
  function update(a: Actor, p: Person): void {
    const was = a.person;
    if (was && was.id !== p.id) {
      // A session took over a task that somebody else stood for.
      const other = people.get(p.id);
      if (other) drop(other);
      people.delete(was.id);
      people.set(p.id, a);
    }
    if (was && was.number !== p.number) {
      scene.remove(a.rig.root);
      dispose(a.rig.root);
      a.rig = scaled(makeWorker(lookOf(p), colour(lookOf(p)), p.number));
      scene.add(a.rig.root);
    }
    a.person = p;
  }
  function undress(a: Actor): void {
    for (const thing of [a.desk, a.cup]) {
      if (!thing) continue;
      scene.remove(thing);
      dispose(thing);
    }
    a.desk = a.cup = null;
    if (a.ball) balls.remove(a.ball);
  }
  function drop(a: Actor): void {
    a.gone = true;
    a.arrive();
    undress(a);
    scene.remove(a.rig.root);
    dispose(a.rig.root);
    tags.get(a)?.element.remove();
    tags.delete(a);
    if (a.person && people.get(a.person.id) === a) people.delete(a.person.id);
    leaving.delete(a);
  }
  /** Goes home and is gone. Nobody waits for it. */
  function leave(a: Actor): void {
    const p = a.person;
    if (!p) return;
    people.delete(p.id);
    leaving.add(a);
    undress(a);
    Object.assign(a, { claimed: true, spot: null, turn: null, act: "idle", y: 0 });
    void walk(a, [[homeX(p), -2.6], doorOf(p)], 5).then(() => drop(a));
  }

  const screens = { on: new THREE.MeshBasicMaterial({ color: "#dff4ee" }), off: new THREE.MeshBasicMaterial({ color: "#22302c" }) };
  for (const m of Object.values(screens)) m.userData["own"] = true;
  function setDesk(a: Actor, p: Person, on: boolean): void {
    const screen = at(turn(mesh(new THREE.PlaneGeometry(0.64, 0.4), on ? screens.on : screens.off), 0, Math.PI), 0, 0, -0.02);
    const lid = at(turn(group(box(0.72, 0.48, 0.035, "#c9d2d4", 0.015), screen), 0.32), 0, 1.24, 1.14);
    const desk = group(
      size(makeStool("#d8372b"), 1, 1.18, 1), at(tube(0.56, 0.56, 0.06, "#c08a54", 26), 0, 0.96, 0.98), at(tube(0.05, 0.05, 0.92, "#7a5637", 8), 0, 0.48, 0.98),
      at(tube(0.3, 0.34, 0.05, "#7a5637", 18), 0, 0.03, 0.98), at(box(0.72, 0.035, 0.46, "#b8c2c6", 0.012), 0, 1.01, 0.88), lid, at(tube(0.06, 0.05, 0.16, colour(lookOf(p)), 10), 0.42, 1.07, 0.92),
    );
    a.desk = at(turn(fuse(desk), 0, a.turn ?? 0), a.x, 0, a.z);
    scene.add(a.desk);
  }

  /** What a person does for as long as nothing changes. */
  function settle(a: Actor): void {
    const p = a.person;
    if (!p || a.gone) return;
    const { ball } = a;
    if (ball && p.place !== "court") balls.remove(ball);
    a.ball = p.place === "court" ? ball : null;
    const keep = a.ball;
    a.ball = null;
    undress(a);
    a.ball = keep;
    Object.assign(a, { face: null, watch: null, claimed: false, y: 0, turn: null });
    if (p.place === "desk" || p.place === "nap") {
      a.turn = a.x < homeX(p) ? 0.72 : -0.72;
      a.base = p.place === "nap" ? "nap" : p.live ? "type" : "read";
      setDesk(a, p, p.place === "desk" && p.live);
    } else if (p.place === "kerb") a.base = "call";
    else if (p.place === "court") {
      a.base = "dribble";
      if (!a.ball) balls.add(a);
    } else {
      const r = REST.find((x) => x.at === a.spot) ?? nth(REST, 0);
      a.base = r.act;
      a.turn = r.turn;
      if (r.act === "tea") scene.add((a.cup = tube(0.075, 0.06, 0.2, "#d9a04a", 10)));
    }
    a.act = a.base;
    refreshHouses();
  }
  /** Without a scene: just there. */
  function stand(a: Actor, p: Person): void {
    a.arrive();
    update(a, p);
    [a.x, a.z] = take(a, p);
    settle(a);
  }

  // ---- Tasks nobody works on yet wait as parcels at the door ----

  interface Parcel {
    box: THREE.Object3D;
    house: string | null;
    toss: { from: THREE.Vector3; t: number; done: () => void } | null;
    place: THREE.Vector3;
  }
  const parcels = new Map<string, Parcel>();
  function removeParcel(p: Parcel): void {
    p.toss?.done();
    scene.remove(p.box);
    dispose(p.box);
  }
  function layParcels(): void {
    const now = new Map(shown.houses.flatMap((h, i) => h.parcels.map((key, k) => [key, { h, i, k }] as const)));
    for (const [key, p] of parcels) {
      if (now.has(key)) continue;
      removeParcel(p);
      parcels.delete(key);
    }
    for (const [key, { h, i, k }] of now) {
      const known = parcels.get(key);
      const place = new THREE.Vector3(houseX(first() + i) + 2.15 - (k % 2) * 0.06, 0.38 + k * 0.57, -2.95);
      const p = known ?? { box: fuse(group(box(0.78, 0.56, 0.62, "#c99a62", 0.02), box(0.13, 0.575, 0.635, colour(h.look), 0.01))), house: h.id, toss: null, place };
      if (!known) scene.add(p.box);
      p.place = place;
      if (!p.toss) p.box.position.copy(place);
      p.box.rotation.y = 0.15 - k * 0.32;
      parcels.set(key, p);
    }
  }
  const setHouses = (street: Street): void => {
    shown = { ...shown, houses: shown.houses.map((h) => street.houses.find((x) => x.id === h.id) ?? h) };
    refreshHouses();
  };

  // ---- What can happen ----

  function call(main: string, sub: string): void {
    if (still()) return;
    const [b, span] = [document.createElement("b"), document.createElement("span")];
    b.textContent = main;
    span.textContent = sub;
    caption.replaceChildren(b, span);
    caption.classList.remove("on");
    void caption.offsetWidth;
    caption.classList.add("on");
  }
  const code = (p: Person): string => [shown.houses.find((h) => h.id === p.projectId)?.name, p.number !== null && `#${p.number}`].filter(Boolean).join(" ");

  /** The others leave the lane and watch from the far sideline. */
  function clearLane(a: Actor): Actor[] {
    const others = at_("court").filter((o) => o !== a);
    others.forEach((o, i) => {
      o.claimed = true;
      void go(o, [7.5 + i * 1.7, 1.75], 6, "bring").then(() => {
        if (o.claimed) Object.assign(o, { act: "hold", turn: 0.1 });
      });
    });
    return others;
  }
  function scored(a: Actor, force: number, words: string): void {
    block.hit(force);
    block.cheer();
    sparks.party();
    for (const o of watchers()) {
      if (o === lady || o.base === "idle") o.act = "cheer";
      else o.watch = RIM;
    }
    for (const o of at_("court")) if (o !== a) o.act = "flex";
    referee.act = "score";
    you.act = "cheer";
    if (a.person) call(words, t("street.merged", { name: code(a.person) }));
  }
  /** You merge, so you give the pass. */
  async function assist(a: Actor, b: Ball, to: Spot): Promise<void> {
    facing(a, you);
    a.act = "toss";
    say(you, t("street.say.merge"), 1.4);
    await wait(0.1);
    you.act = "ready";
    await balls.pass(b, you, 0.5, 0.7);
    a.act = "idle";
    await go(a, to, 6.6);
    a.act = "ready";
    you.act = "toss";
    await balls.pass(b, a, 0.4, 0.45);
    you.act = "idle";
    you.face = a;
    for (const o of watchers()) o.watch = a;
  }
  async function dunk(a: Actor, b: Ball): Promise<void> {
    film([3.4, 4.2, 23], [5.6, 2.2, 4.2], 3.2);
    await assist(a, b, [2.5, 4.4]);
    film([5.2, 3, 20.5], [7.6, 2.5, 4.4], 3.4);
    await go(a, [6.95, 4.4], 7.6, "drive");
    a.turn = 1.25;
    a.act = "gather";
    sparks.puff(a.x, 0.2, a.z, { wide: 1.2 });
    await wait(0.13);
    // Up, a long moment in the air, and down through the ring.
    a.act = "windup";
    const up = jump(a, { x: RIM.x - 1.02, y: 2.42, z: RIM.z + 0.06 }, 0.66, 0.6);
    film([5.6, 2.3, 16.2], [8.7, 3.35, 4.4], 6);
    await wait(0.2);
    wantTempo = 0.42;
    await wait(0.26);
    wantTempo = 0.27;
    await up;
    wantTempo = 0.5;
    a.act = "slam";
    await wait(0.055);
    balls.drop(b, new THREE.Vector3(RIM.x, RIM.y + 0.3, RIM.z), new THREE.Vector3(0, -11, 0));
    eye.shake(1);
    wantTempo = 0.22;
    scored(a, 9.5, t("street.goal"));
    a.act = "hang";
    await jump(a, { x: RIM.x - 0.86, y: 2, z: RIM.z + 0.06 }, 0.09, 0);
    wantTempo = 1;
    await wait(0.85);
    a.act = "fall";
    await jump(a, { x: RIM.x - 1.5, z: RIM.z + 0.7 }, 0.42, 0.12);
    a.act = "land";
    sparks.puff(a.x, 0.18, a.z, { n: 9, wide: 2.1, up: 0.5, r: 0.17 });
    eye.shake(0.45);
    await wait(0.2);
  }
  async function three(a: Actor, b: Ball): Promise<void> {
    film([1.2, 4.4, 22], [5.4, 2.6, 4.6], 3.2);
    await assist(a, b, [4.35, 5]);
    film([0.6, 3.9, 21.2], [6.3, 3.75, 4.6], 4.2);
    a.turn = 1.35;
    a.act = "dip";
    await wait(0.3);
    a.act = "rise";
    const land = jump(a, { x: a.x + 0.25, z: a.z - 0.02 }, 0.74, 0.92);
    sparks.puff(a.x, 0.18, a.z, { n: 4, r: 0.1 });
    wantTempo = 0.55;
    await wait(0.29);
    a.act = "follow";
    const time = 1.28;
    const swish = new Promise<void>((done) => (b.onScore = done));
    balls.shoot(b, RIM, time);
    // Without motion no ball ever arrives by itself.
    if (still()) balls.finish();
    wantTempo = 0.8;
    await land;
    await wait(time * 0.5 - 0.42);
    film([6.3, 5, 14.8], [9, 4, 4.4], 4.6);
    await wait(0.36);
    wantTempo = 0.3;
    await swish;
    wantTempo = 0.26;
    scored(a, 1.7, t("street.three"));
    eye.shake(0.25);
    await wait(0.3);
    wantTempo = 1;
    film([4.6, 3.6, 21], [6.6, 2.6, 4.6], 3.4);
  }
  const REST_WORDS: Partial<Record<PoseName, string>> = { pullup: "street.say.pullup", press: "street.say.press", punch: "street.say.punch", tea: "street.say.tea", hop: "street.say.hop" };
  async function toRest(a: Actor, p: Person): Promise<void> {
    for (const o of people.values()) if (o !== a && !truth.people.some((x) => o.person && samePerson(o.person, x))) leave(o);
    update(a, p);
    const spot = take(a, p);
    const r = REST.find((x) => x.at === spot);
    a.turn = a.face = null;
    if (r) say(a, t(REST_WORDS[r.act] ?? ""), 2.2);
    await walk(a, [...(spot[0] < -5.5 ? ([[-0.6, 1.6], [spot[0] + 0.6, 1.45]] as const) : []), spot], 4.6);
    settle(a);
    if (r?.act === "tea") say(lady, t("street.say.served"), 1.6);
  }
  let shots = 0;
  /** The pull request is merged: a dunk or a three-pointer, and then time off. */
  async function merge(a: Actor, p: Person): Promise<void> {
    a.claimed = you.claimed = referee.claimed = true;
    a.spot = null;
    a.act = "idle";
    const others = clearLane(a);
    const keep = a.ball;
    a.ball = null;
    undress(a);
    a.ball = keep;
    const b = a.ball ?? balls.add(a);
    await (shots++ % 2 ? three : dunk)(a, b);
    a.turn = 0.1;
    a.act = "flex";
    say(a, t("street.say.scored"), 1.6);
    await wait(1.15);
    eye.endShot();
    await wait(0.9);
    for (const o of others) {
      if (o.gone || !o.spot) continue;
      o.turn = null;
      void go(o, o.spot, 4, "bring").then(() => settle(o));
    }
    for (const o of watchers()) Object.assign(o, { act: o.base, watch: null });
    a.act = you.act = "idle";
    a.turn = null;
    await go(a, [you.x + 1.5, you.z - 0.1], 5.2);
    facing(a, you);
    a.act = you.act = "five";
    say(you, t("street.say.nice"), 1.3);
    await wait(0.5);
    a.act = you.act = referee.act = "idle";
    await wait(0.25);
    Object.assign(you, { face: null, turn: 0.75, claimed: false });
    referee.claimed = false;
    await toRest(a, p);
    if (balls.all.has(b) && !b.owner) balls.remove(b);
  }
  /** Any other change of place. */
  async function move(a: Actor, p: Person, was: Person | null): Promise<void> {
    a.claimed = true;
    undress(a);
    Object.assign(a, { act: "idle", turn: null, face: null, y: 0 });
    if (p.place === "rest") {
      if (p.merged) {
        a.act = "cheer";
        say(a, t("street.say.done"));
        await wait(1.1);
        a.act = "idle";
      }
      return toRest(a, p);
    }
    update(a, p);
    if (p.place === "kerb") say(a, t("street.say.ask"), 1.3);
    else if (p.place === "court") {
      a.act = "cheer";
      say(a, t("street.say.done"));
      await wait(1.1);
      balls.add(a);
    } else if (p.place === "desk" && was && was.place !== "rest") {
      const napped = was.place === "nap";
      you.act = "call";
      say(you, t(napped ? "street.say.wake" : "street.say.go"), 1.4);
      a.act = "cheer";
      say(a, t(napped ? "street.say.awake" : "street.say.understood"));
      await wait(1.2);
      you.act = "idle";
    } else if (p.place === "desk") say(a, t("street.say.start"));
    a.act = "idle";
    const spot = take(a, p);
    if (p.place === "court") await walk(a, [[a.x, -3], [Math.min(Math.max(a.x, 1.5), 6), 1], spot], 5.2, "bring");
    else await go(a, spot, 4.2);
    settle(a);
  }
  async function deliver(street: Street, key: string): Promise<void> {
    const i = shown.houses.findIndex((h) => h.parcels.includes(key) || street.houses.find((x) => x.id === h.id)?.parcels.includes(key));
    const x = houseX(first() + i);
    courier.claimed = true;
    courier.rig.root.visible = true;
    Object.assign(courier, { x: 19, z: -1.6, act: "ride" });
    await go(courier, [x + 1.9, -1.9], 9, "ride");
    courier.turn = -0.7;
    say(courier, t("street.say.parcel"), 1.8);
    await wait(0.5);
    setHouses(street);
    const p = parcels.get(key);
    if (p && !still()) {
      const from = new THREE.Vector3(courier.x, 1.9, courier.z);
      await new Promise<void>((done) => (p.toss = { from, t: 0, done }));
      sparks.puff(p.place.x, 0.1, p.place.z, { wide: 0.9, up: 0.3, r: 0.1 });
    }
    await wait(0.6);
    courier.turn = null;
    await go(courier, [-22, -1.7], 9.5, "ride");
    courier.rig.root.visible = false;
  }

  // ---- From the picture to the truth ----

  interface Change {
    /** Merges first, then what needs the person. */
    rank: number;
    now: () => void;
    play: () => Promise<void> | void;
  }
  const RANKS: Record<Person["place"], number> = { kerb: 1, nap: 1, court: 2, desk: 3, rest: 5 };
  function changes(): Change[] {
    const list: Change[] = [];
    const known = new Set<Actor>();
    const lives = (p: Person): boolean => shown.houses.some((h) => h.id === p.projectId);
    for (const p of truth.people.filter(lives)) {
      const same = [...people.values()].filter((x) => x.person && samePerson(x.person, p));
      const a = same.find((x) => p.session !== null && x.person?.session === p.session) ?? same[0];
      const was = a?.person;
      if (a) known.add(a);
      if (!a || !was) {
        list.push({ rank: 4, now: () => stand(newcomer(p), p), play: () => move(newcomer(p), p, null) });
      } else if (was.projectId !== p.projectId) {
        list.push({ rank: 6, now: () => drop(a), play: () => leave(a) });
      } else if (p.merged && !was.merged) {
        list.push({ rank: 0, now: () => stand(a, p), play: () => ((was.step ?? 0) > 0 ? merge(a, p) : move(a, p, was)) });
      } else if (was.place !== p.place) {
        list.push({ rank: RANKS[p.place], now: () => stand(a, p), play: () => move(a, p, was) });
      } else {
        update(a, p);
        if (was.live !== p.live) settle(a);
      }
    }
    for (const a of people.values()) if (!known.has(a)) list.push({ rank: 6, now: () => drop(a), play: () => leave(a) });
    const old = new Set(shown.houses.flatMap((h) => h.parcels));
    const fresh = truth.houses.filter((h) => shown.houses.some((x) => x.id === h.id)).flatMap((h) => h.parcels).filter((key) => !old.has(key));
    const street = truth;
    if (fresh[0] !== undefined) {
      const key = fresh[0];
      list.push({ rank: 7, now: () => setHouses(street), play: () => (fresh.length > 1 ? setHouses(street) : deliver(street, key)) });
    }
    list.sort((a, b) => a.rank - b.rank);
    return list;
  }
  async function pump(): Promise<void> {
    if (playing) return;
    playing = true;
    try {
      while (!disposed) {
        const list = changes();
        const next = list[0];
        if (!next) {
          if (plan(shown) === plan(truth)) break;
          build(truth);
          continue;
        }
        if (still()) list.forEach((c) => c.now());
        else if (list.length > TOO_MUCH && list.some((c) => c.rank > 0)) list.filter((c) => c.rank > 0).forEach((c) => c.now());
        else await next.play();
      }
    } finally {
      if (!disposed) {
        playing = false;
        lastPlay = clock;
        wantTempo = 1;
        eye.endShot(true);
        setHouses(truth);
        lookAround();
      }
    }
  }
  /** On a phone the street turns to who needs the person, else to who works. */
  function lookAround(): void {
    const a = at_("kerb")[0] ?? at_("court")[0] ?? at_("desk")[0];
    if (a) eye.look(a.x);
    stage.dataset["people"] = String(people.size);
    repaint();
  }

  // ---- Small talk while nothing happens. It never says anything about the work ----

  const resting = (act: PoseName): Actor | undefined => at_("rest").find((a) => a.base === act && !a.claimed);
  const either = (...codes: readonly string[]): string => t(nth(codes, Math.floor(Math.random() * codes.length)));
  const talks: (() => Promise<void>)[] = [
    async () => {
      const a = resting("tea");
      if (!a) return;
      a.watch = lady;
      lady.watch = a;
      say(lady, either("street.say.ice", "street.say.how_many"), 2);
      await wait(1.9);
      say(a, either("street.say.refill", "street.say.some"), 1.9);
      await wait(1.8);
      a.watch = lady.watch = null;
    },
    async () => {
      const [a, c] = at_("court");
      const [b, d] = [a?.ball, c?.ball];
      if (!a || !c || !b || !d) return;
      a.claimed = c.claimed = true;
      facing(a, c);
      a.act = c.act = "ready";
      say(a, t("street.say.swap"), 1.2);
      await wait(0.5);
      for (const [m, n] of [[b, d], [d, b]] as const) {
        const [ha, hc] = [a.hands(new THREE.Vector3()), c.hands(new THREE.Vector3())];
        await Promise.all([balls.fly(m, hc, 0.7, 1.1), balls.fly(n, ha, 0.7, 0.2)]);
        balls.give(m, c);
        balls.give(n, a);
        await wait(0.35);
      }
      settle(a);
      settle(c);
    },
    async () => {
      const a = resting("press") ?? resting("pullup");
      if (!a) return;
      say(a, either("street.say.count", "street.say.one_more"), 2);
      await wait(2);
    },
    async () => {
      const a = at_("court").find((x) => x.person?.step === 3);
      if (!a) return;
      referee.claimed = true;
      Object.assign(referee, { turn: null, face: a, act: "point" });
      say(referee, t("street.say.waits"), 1.9);
      await wait(1.9);
      Object.assign(referee, { act: "idle", face: null, turn: 0.1, claimed: false });
    },
  ];
  let talk = 0;
  async function chat(): Promise<void> {
    if (still() || playing || clock - lastPlay < 6) return;
    playing = true;
    const part = nth(talks, talk);
    try {
      await part();
    } finally {
      playing = false;
      lastPlay = clock;
      talk += 1;
    }
    // News may have come in the meantime.
    void pump();
  }
  /** Players on the court do not stand in one place. */
  function stroll(a: Actor): void {
    if (a.claimed || a.goal || a.base !== "dribble" || !a.spot || clock < a.nextStroll) return;
    if (a.nextStroll) void go(a, [a.spot[0] + (Math.random() - 0.5) * 1.3, a.spot[1] + (Math.random() - 0.5) * 0.8], 2.4, "bring");
    a.nextStroll = clock + 2.4 + Math.random() * 3;
  }

  // ---- Words above heads ----

  interface Tag {
    element: HTMLElement;
    key: string;
    size: readonly [number, number];
  }
  const tags = new Map<Actor | string, Tag>();
  const v = new THREE.Vector3();
  let lit: Actor | null = null;
  let pointed: Actor | null = null;
  function wordsFor(a: Actor): { kind: string; text: string } | null {
    if (a.words && a.words.until < clock) a.words = null;
    if (a.words) return { kind: "say", text: a.words.text };
    if (eye.closeUp()) return null;
    if (a === you) return { kind: "tag", text: t("street.you") };
    const p = a.person;
    if (!p || leaving.has(a)) return null;
    if (a === pointed || a === lit) return { kind: "tag", text: [p.number !== null && `#${p.number}`, p.title || t("session.unnamed")].filter(Boolean).join(" ") };
    if (!p.label || a.claimed) return null;
    return { kind: p.place === "court" ? "ready" : p.place === "desk" ? "tag" : "need", text: t(p.label.code, p.label.params) };
  }
  function tag(owner: Actor | string, kind: string, text: string, background = ""): Tag {
    const key = `${kind} ${text}`;
    const known = tags.get(owner);
    if (known?.key === key) return known;
    known?.element.remove();
    const element = document.createElement("span");
    element.className = `label ${kind}`;
    element.textContent = text;
    element.style.background = background;
    if (owner instanceof Actor) element.addEventListener("click", () => owner.person && onOpen(owner.person));
    labels.append(element);
    const made: Tag = { element, key, size: [element.offsetWidth, element.offsetHeight] };
    tags.set(owner, made);
    return made;
  }
  function placeLabels(): void {
    const [w, h] = [stage.clientWidth, stage.clientHeight];
    const found: { tag: Tag; x: number; y: number }[] = [];
    const used = new Set<Actor | string>();
    const put = (owner: Actor | string, x: number, y: number, z: number, kind: string, text: string, background?: string): void => {
      const mark = tag(owner, kind, text, background);
      used.add(owner);
      v.set(x, y, z).project(eye.camera);
      const px = ((v.x + 1) / 2) * w;
      const seen = v.z < 1 && px >= 0 && px <= w;
      mark.element.style.visibility = seen ? "" : "hidden";
      if (seen) found.push({ tag: mark, x: px, y: ((1 - v.y) / 2) * h });
    };
    for (const a of everyone()) {
      const words = wordsFor(a);
      if (!words) continue;
      const tall = a.person && [3, 7].includes(lookOf(a.person) % 8) ? 3.1 : a === lady ? 2.95 : a.act === "press" ? 1.5 : 2.75;
      put(a, a.x, a.y + a.now.y + tall * SIZE, a.z, words.kind, words.text);
    }
    shown.houses.forEach((house, i) => {
      const x = houseX(first() + i);
      if (house.clash && !eye.closeUp()) put(`clash ${i}`, x, 3.1, -3.6, "need", t("street.clash"));
      // From behind the houses are low, so their names stand on the ground plan.
      if (block.namesHidden()) put(`house ${i}`, x, 0.6, -8, "house", nameOf(house), `color-mix(in oklab, ${colour(house.look)} 82%, #000)`);
    });
    for (const [owner, { element }] of tags) {
      if (used.has(owner)) continue;
      element.remove();
      tags.delete(owner);
    }
    found.sort((a, b) => a.x - b.x);
    const taken: { x: number; y: number; w: number; h: number }[] = [];
    for (const s of found) {
      const [bw, bh] = s.tag.size;
      const x = Math.max(6, Math.min(w - bw - 6, s.x - bw / 2));
      let y = Math.max(6, s.y - bh - 8);
      for (const o of taken) if (x < o.x + o.w + 4 && x + bw > o.x - 4 && y < o.y + o.h + 8 && y + bh + 8 > o.y) y = Math.max(6, o.y - bh - 9);
      taken.push({ x, y, w: bw, h: bh });
      s.tag.element.style.transform = `translate(${x}px, ${y}px)`;
    }
  }

  // ---- The mouse finds people ----

  const off = new AbortController();
  function under(e: MouseEvent): Actor | null {
    const r = canvas.getBoundingClientRect();
    const unit = eye.scale();
    let best: Actor | null = null;
    let near = 1;
    for (const a of people.values()) {
      v.set(a.x, a.y + 1.25, a.z).project(eye.camera);
      const d = Math.hypot((e.clientX - r.left - ((v.x + 1) / 2) * r.width) / unit, (e.clientY - r.top - ((1 - v.y) / 2) * r.height) / (unit * 1.6));
      if (v.z < 1 && d < near) {
        near = d;
        best = a;
      }
    }
    return best;
  }
  function point(a: Actor | null): void {
    if (a === pointed) return;
    pointed = a;
    canvas.classList.toggle("over", a !== null);
    onPoint(a?.person ?? null);
    repaint();
  }
  canvas.addEventListener("pointermove", (e) => !e.buttons && point(under(e)), { signal: off.signal });
  canvas.addEventListener("pointerleave", () => point(null), { signal: off.signal });
  canvas.addEventListener("click", (e) => {
    const person = eye.dragged() ? null : under(e)?.person;
    if (person) onOpen(person);
  }, { signal: off.signal });
  canvas.addEventListener("webglcontextlost", () => !disposed && onLost(), { signal: off.signal });

  // ---- Loop ----

  const bar = makeBarbell();
  const bag = at(makeBag(), -7.45, 3.6, 1.95);
  const halo = turn(mesh(new THREE.RingGeometry(0.72, 0.92, 48), new THREE.MeshBasicMaterial({ color: "#fff6e6", transparent: true, opacity: 0.95 })), -Math.PI / 2);
  halo.castShadow = false;
  scene.add(bar, bag, halo);

  /** People who walk do not walk through each other. */
  function makeWay(list: readonly Actor[], dt: number): void {
    for (const a of list) {
      if (!a.goal || a === courier) continue;
      for (const o of list) {
        if (a === o || o.leap || o === courier) continue;
        const [dx, dz] = [a.x - o.x, a.z - o.z];
        const d = Math.hypot(dx, dz);
        if (d < 0.95 && d > 0.01) {
          a.x += (dx / d) * dt * 2;
          a.z += (dz / d) * dt * 2;
        }
      }
    }
  }
  function moveGym(list: readonly Actor[], dt: number): void {
    const lifter = list.find((a) => a.act === "press" && !a.goal);
    if (lifter) {
      lifter.rig.root.updateWorldMatrix(true, true);
      const [l, r] = lifter.rig.arms;
      bar.position.copy(l.localToWorld(new THREE.Vector3(0, -0.6, 0))).add(r.localToWorld(new THREE.Vector3(0, -0.6, 0))).multiplyScalar(0.5);
      bar.rotation.y = lifter.yaw;
    } else {
      bar.position.set(-7.75 - Math.sin(1.05) * 1.75, 1.42, 5.45 - Math.cos(1.05) * 1.75);
      bar.rotation.y = 1.05;
    }
    const boxer = list.find((a) => a.act === "punch" && !a.goal);
    bag.rotation.z = boxer ? Math.abs(Math.sin(boxer.clock * 7)) * 0.1 - 0.02 : bag.rotation.z * Math.exp(-dt);
    bag.rotation.x = boxer ? Math.sin(boxer.clock * 3.5) * 0.05 : 0;
  }
  function step(dt: number): void {
    clock += dt;
    const due = timers.filter((x) => x.at <= clock);
    timers = timers.filter((x) => x.at > clock);
    due.forEach(({ done }) => done());
    const list = everyone();
    makeWay(list, dt);
    for (const a of list) {
      stroll(a);
      if (a.act === "hop" && !a.goal) {
        const leg = (a.clock * 1.592) % 12;
        a.x = -5.4 + (leg < 6 ? leg : 12 - leg) * 0.78;
        a.z = 7.35;
        a.turn = leg < 6 ? 1.05 : -1.05;
      }
      a.update(dt);
      if (a.cup) {
        a.rig.root.updateWorldMatrix(true, true);
        a.rig.arms[1].localToWorld(a.cup.position.set(0, -0.62, 0.16));
      }
    }
    balls.move(dt);
    for (const p of parcels.values()) {
      if (!p.toss) continue;
      const flight = p.toss;
      flight.t = Math.min(1, flight.t + dt / 0.75);
      p.box.position.lerpVectors(flight.from, p.place, flight.t);
      p.box.position.y += 4.4 * flight.t * (1 - flight.t);
      p.box.rotation.x = flight.t === 1 ? 0 : flight.t * Math.PI * 2;
      if (flight.t === 1) {
        p.toss = null;
        flight.done();
      }
    }
    moveGym(list, dt);
    // A house where something heavy runs smokes a little.
    if (Math.floor(clock * 2.2) !== Math.floor((clock - dt) * 2.2)) {
      shown.houses.forEach((h, i) => h.heavy && sparks.puff(houseX(first() + i) - 1.2, 6.1, -7, { n: 1, wide: 0.12, up: 0.8, r: 0.3, slow: 0.42 }));
    }
    const inNet = balls.inNet();
    block.update(dt, inNet ? v.copy(inNet.at).sub(RIM).clone() : null);
    halo.visible = lit !== null && !lit.gone && !eye.closeUp();
    if (lit && halo.visible) {
      halo.position.set(lit.x, 0.13, lit.z);
      halo.scale.setScalar(1 + Math.sin(clock * 5) * 0.05);
    }
    sparks.move(dt);
  }

  let quality = 0;
  function setQuality(): void {
    const { pixels, shadow } = nth(QUALITY, quality);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, pixels));
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    sun.castShadow = shadow > 0;
    if (shadow) sun.shadow.mapSize.set(shadow, shadow);
    sun.shadow.map?.dispose();
    sun.shadow.map = null;
    stage.dataset["quality"] = String(quality);
  }
  let times: number[] = [];
  let warm = 0;
  let badWindows = 0;
  let gaveUp = false;
  /** Watches how long pictures really take, and gives up beauty before it gives up speed. A single hiccup does not count. */
  function measure(ms: number): void {
    // The first pictures take longer, and a long gap is a sleeping tab.
    if (gaveUp || ms > 1500 || (warm += ms) < WARM_UP_MS) return;
    times.push(ms);
    if (times.length < 4 || times.reduce((a, b) => a + b, 0) < WATCH_MS) return;
    const usual = times.sort((a, b) => a - b)[times.length >> 1] ?? 0;
    times = [];
    badWindows = usual > SLOW_MS ? badWindows + 1 : 0;
    if (badWindows < 2) return;
    badWindows = 0;
    if (quality < QUALITY.length - 1 && usual < HOPELESS_MS) {
      quality += 1;
      setQuality();
    } else {
      // Whoever starts it again wants it that way.
      gaveUp = true;
      setMoving(false);
      onSlow();
    }
  }

  const observer = new IntersectionObserver(([entry]) => {
    visible = entry?.isIntersecting ?? true;
    if (!visible) finishSteps();
    else repaint();
  });
  observer.observe(stage);
  const resizer = new ResizeObserver(() => {
    if (!stage.clientWidth || !stage.clientHeight) return;
    eye.resize();
    renderer.setSize(stage.clientWidth, stage.clientHeight, false);
    repaint();
  });
  resizer.observe(stage);
  document.addEventListener("visibilitychange", () => document.hidden && finishSteps(), { signal: off.signal });

  let [last, lastFrame, sinceTalk] = [0, 0, 0];
  function frame(now: number): void {
    if (!visible || document.hidden) {
      last = lastFrame = now;
      return;
    }
    if (moving) {
      measure(now - lastFrame);
      lastFrame = now;
      if (!moving) return;
      // Everyday life needs fewer pictures than a dunk, and leaves the machine to the agents.
      if (!playing && !eye.moving() && now - last < CALM_FRAME_MS) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      tempo += (wantTempo - tempo) * (1 - Math.exp(-26 * dt));
      step(dt * tempo);
      eye.aim(dt);
      block.clearView(eye.camera.position, dt);
      sinceTalk += dt;
      if (sinceTalk > 1) {
        sinceTalk = 0;
        void chat();
      }
    } else {
      last = now;
      if (wanted <= 0) return;
      wanted -= 1;
      for (let i = 0; i < 8; i += 1) step(0.15);
      eye.aim(0);
      block.clearView(eye.camera.position, 0);
    }
    renderer.render(scene, eye.camera);
    placeLabels();
  }

  function setMoving(on: boolean): void {
    moving = on;
    times = [];
    warm = 0;
    if (!on) finishSteps();
    repaint();
  }
  scene.add(block.root);
  eye.resize();
  setQuality();
  renderer.setAnimationLoop(frame);

  let opened = false;
  return {
    show(street) {
      truth = street;
      if (opened) {
        void pump();
        return;
      }
      opened = true;
      build(street);
      lookAround();
      stage.dataset["scene"] = "ready";
    },
    light(id) {
      lit = id === null ? null : ([...people.values()].find((a) => a.person && isPerson(a.person, id)) ?? null);
      repaint();
    },
    steer: (way) => (way === "home" ? eye.goHome() : eye.turnTo(way)),
    setMoving,
    faces: (looks) => photograph(looks.map((look) => ({ look, colour: colour(look) }))),
    dispose() {
      disposed = true;
      finishSteps();
      renderer.setAnimationLoop(null);
      off.abort();
      eye.dispose();
      observer.disconnect();
      resizer.disconnect();
      dispose(scene);
      renderer.dispose();
      renderer.forceContextLoss();
      for (const e of [canvas, labels, caption]) e.remove();
      delete stage.dataset["scene"];
    },
  };
}
