/** Builds the whole journey. Loaded lazily (own chunk): three.js never touches the first paint. */
import "./sound";
import { Color, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, type Object3D } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { skillGroups } from "@/content/stack";
import { projects } from "@/content/projects";
import { journeyLoad } from "@/lib/journey-load";
import { Engine, type Slot } from "./engine";
import { Sea } from "./chapters/sea";
import { loadWhale } from "./humpback";
import { Shoal } from "./chapters/shoal";
import { Ocean } from "./ocean";
import { aboutScene } from "./about-scene";
import { loadGiant } from "./chapters/giant";
import { Tale } from "./chapters/tale";
import { Liquid } from "./liquid";
import { BlackDrop } from "./chapters/blackdrop";
import { Paper } from "./chapters/paper";
import { expertiseScene } from "./expertise-scene";
import { processScene } from "./process-scene";
import { Cradle } from "./chapters/cradle";
import { Vault } from "./chapters/vault";
import { Shaft } from "./chapters/shaft";
import type { Chapter, Tier } from "./types";
import { YEARS, FEATURED, FLIGHT, PAPER, DRIVE, lengthen } from "./script";

function steel(color: number, roughness: number, metalness = 1) {
  return new MeshStandardMaterial({ color: new Color(color), roughness, metalness });
}

/** A picture unpacked beside the page's own work, already the way up that the graphics card wants it. */
async function unpacked(url: string) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const t = new Texture(await createImageBitmap(await res.blob(), { imageOrientation: "flipY", premultiplyAlpha: "none", colorSpaceConversion: "none" }));
  t.flipY = false;
  t.needsUpdate = true;
  return t;
}

/** Shares of the whole: files, scenes built, shaders made by the graphics driver, first pictures drawn. */
const PARTS = { files: 0.25, built: 0.2, made: 0.4, drawn: 0.15 };

/** `quiet` comes back when no animation of the page is running: only then is there time for heavy work. Files are fetched meanwhile. */
export async function createJourney(canvas: HTMLCanvasElement, tier: Tier, quiet: () => Promise<void>): Promise<Engine> {
  const tex = new TextureLoader().setPath("/textures/journey/");
  const glb = new GLTFLoader().setPath("/models/");
  // Safari turns such pictures the wrong way up in some versions: there the usual way.
  const aside = typeof createImageBitmap === "function" && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const load = async (name: string, srgb: boolean, repeat: boolean) => {
    const t = aside ? await unpacked(`/textures/journey/${name}.webp`) : await tex.loadAsync(`${name}.webp`);
    if (srgb) t.colorSpace = SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = tier === "high" ? 8 : 4;
    return t;
  };
  const s = tier === "high" ? "" : "_s";
  const about = aboutScene();
  // Everything that comes over the network, at once.
  const expert = expertiseScene();
  // The night drive goes on from the last picture of the paper film, so it needs that one before it.
  const drive = processScene() === "drive" && expert === "paper" ? fetch(`/models/car${s}.bin`) : null;
  drive?.catch(() => undefined);
  const fall = expert === "meteor" || expert === "flight" ? fetch(`/models/meteor${s}.bin`) : null;
  fall?.catch(() => undefined);
  // Scenes that only the address asks for: their code is fetched only then.
  const extra = {
    moon: about === "moon" ? import("./chapters/moon") : null,
    whale: about === "whale" ? import("./chapters/whale") : null,
    board: expert === "board" ? import("./chapters/board") : null,
    silk: expert === "silk" ? import("./chapters/silk") : null,
    meteor: fall ? import("./chapters/meteor") : null,
    flight: expert === "flight" ? import("./chapters/flight") : null,
    drive: drive ? import("./chapters/drive") : null,
    car: drive ? import("./drive/car") : null,
  };
  Object.values(extra).forEach((e) => e?.catch(() => undefined));
  const bodies = [about !== "moon" ? fetch(`/models/whale${s}.bin`) : null, fetch(`/models/giant${s}.bin`)] as const;
  const files =   Promise.all([
    load("rock_c", true, true),
    load("rock_n", false, true),
    load("rock_r", false, true),
    load(`rock_g${s}`, false, true),
    // Only for the circuit board.
    ...[tier === "high" ? "pcb_mask" : "pcb_mask_s", "pcb_glow", "pcb_ao"].map((n) => (expert === "board" ? load(n, false, false) : null)),
    ...["monolith", "pcb", "cradle", "vault", "shaft"].map((n) => ((n === "pcb" && expert !== "board") || (n === "cradle" && drive) ? null : glb.loadAsync(`${n}.glb`))),
    // The ocean has no moon.
    ...(about === "shoal" ? [] : [load(`moon_c${s}`, true, false), load(`moon_s${s}`, false, false), load("moon_h", false, false)]),
  ] as const);
  // What the splash counts.
  const done = { files: 0, built: 0, made: 0, drawn: 0 };
  const count = (k: keyof typeof done, of: number) => {
    done[k] = Math.min(1, done[k] + 1 / of);
    journeyLoad.reach((Object.keys(PARTS) as (keyof typeof PARTS)[]).reduce((s, n) => s + PARTS[n] * done[n], 0));
  };
  // A failed download is reported where it is waited for.
  files.catch(() => undefined);
  bodies.forEach((b) => b?.catch(() => undefined));
  [files, ...bodies].forEach((b) => b?.then(() => count("files", 1 + bodies.filter(Boolean).length), () => undefined));

  await quiet();
  const engine = new Engine(canvas, { tier, textures: {} });
  const { ctx } = engine;
  const breathe = async () => {
    await quiet();
    await engine.settle();
  };
  // The black drop takes the graphics driver longest by far: it starts first, beside the downloads.
  await breathe();
  const ocean = new Ocean(tier === "low");
  await breathe();
  const liquid = new Liquid(ocean);
  await breathe();
  const drop = new BlackDrop(ctx, ocean, liquid, skillGroups, about !== "shoal");
  await breathe();
  // Every scene goes to the driver as soon as it is built: it makes several at the same time.
  const making: Promise<void>[] = [];
  const make = (c: Chapter) => {
    count("built", 8);
    const p = engine.prepare(c).then(() => count("made", 8));
    // A failure is reported where it is waited for.
    p.catch(() => undefined);
    making.push(p);
  };
  make(drop);
  await breathe();
  const measured = liquid.prepare(breathe);

  const [rock_c, rock_n, rock_r, rock_g, pcb_mask, pcb_glow, pcb_ao, stone, pcb, cradle, vault, shaft, ...moons] = (await files) as unknown as Texture[] & { [k: number]: { scene: Object3D } };
  await document.fonts.ready;
  await document.fonts.load("700 40px " + getComputedStyle(document.documentElement).getPropertyValue("--font-clash")).catch(() => undefined);

  await breathe();
  const textures = { rock_c, rock_n, rock_r, rock_g, pcb_mask, pcb_glow, pcb_ao, moon_c: moons[0], moon_s: moons[1], moon_h: moons[2] } as Record<string, Texture>;
  const materials = {
    epoxy: steel(0x0c0d0e, 0.44, 0),
    steel: steel(0xb9b6b2, 0.24),
    gold: steel(0xd9a45a, 0.28),
    ceramic: steel(0x57432f, 0.5, 0),
    copper: steel(0xc4693a, 0.3),
    dark: steel(0x625d59, 0.38),
    ember: steel(0xff5a10, 0.5, 0),
  };
  Object.assign(ctx.textures, textures);
  // Unpacked and handed to the graphics card one by one, not all in the frame that shows them first.
  for (const t of Object.values(textures)) {
    if (!t) continue;
    engine.renderer.initTexture(t);
    await breathe();
  }
  const root = (g: unknown) => (g as { scene: Object3D }).scene;
  const sea = new Sea(ctx, root(stone));
  await sea.light(breathe);
  await breathe();
  const whale = bodies[0] ? await loadWhale(bodies[0]) : null;
  await breathe();
  const moon = extra.moon ? new (await extra.moon).Moon(ctx) : extra.whale ? new (await extra.whale).Whale(ctx, whale!) : new Shoal(ctx, ocean, whale!, liquid);
  await breathe();
  // Tech Stack. The former scene, glass blocks under water, is in chapters/tank.ts: new Tank(ctx, names), into "flip", shift 1.15,
  // with SCREENS.stack 3 and LENGTH.stack 2.6 in script.ts.
  const model = await loadGiant(bodies[1], breathe);
  await breathe();
  const stack = new Tale(ctx, ocean, drop, model, skillGroups);
  const { giant } = stack;
  make(moon);
  await breathe();
  make(giant);
  for (let i = 0; i < giant.slabs.meshes.length; i++) {
    await breathe();
    giant.slabs.print(engine.renderer, i);
  }
  for (let i = 0; i < 5; i++) {
    await breathe();
    stack.drop.print(i);
  }
  await breathe();
  if (expert === "flight") lengthen(FLIGHT);
  if (expert === "paper") lengthen(PAPER);
  for (const k of ["silk", "meteor", "flight", "paper"]) document.documentElement.classList.toggle(k, expert === k);
  const model2 = fall ? await (await extra.meteor!).loadMeteor(fall, breathe) : null;
  await breathe();
  const board = extra.flight ? new (await extra.flight).Flight(ctx, ocean, model2!)
    : extra.meteor ? new (await extra.meteor).Meteor(ctx, model2!)
    : extra.silk ? new (await extra.silk).Silk(ctx)
    : extra.board ? new (await extra.board).Board(ctx, root(pcb), materials)
    : new Paper(ctx, stack);
  await breathe();
  make(board);
  let newton: Chapter;
  if (extra.drive && board instanceof Paper) {
    const { loadCar } = await extra.car!;
    newton = new (await extra.drive).Drive(ctx, board, ocean, await loadCar(drive!));
    board.sharp = true;
    lengthen(DRIVE, "process");
    document.documentElement.classList.add("drive");
  } else {
    const balls = (newton = new Cradle(ctx, root(cradle), materials));
    if ("next" in board) board.next = balls;
  }
  await breathe();
  make(newton);
  const safe = new Vault(ctx, root(vault), materials, FEATURED.map((s) => projects.find((p) => p.slug === s)!.index));
  await breathe();
  make(safe);
  await breathe();
  const rise = new Shaft(ctx, root(shaft), materials, YEARS);
  await breathe();
  make(rise);
  await breathe();
  make(sea.contact);
  const slot = (id: string, chapter: Slot["chapter"], into: Slot["into"], shift: number): Slot => ({ id, chapter, into, shift, top: 0, height: 0 });
  engine.slots = [
    slot("about", moon, "flood", 0),
    // From the living ocean it is one single shot: same sea, same sun, no transition at all.
    slot("stack", stack, about === "shoal" ? "cut" : "flip", 0),
    slot("expertise", board, expert === "paper" ? "cut" : "fade", expert === "board" ? 1 : 0),
    slot("process", newton, extra.drive ? "cut" : "fade", extra.drive ? 0 : 1.05),
    slot("work", safe, "lens", 1.05),
    slot("experience", rise, "flood", 0.9),
    slot("contact", sea.contact, "drain", -1),
  ];
  engine.measure();
  engine.resize();
  await breathe();
  await Promise.all([...making, measured]);
  await engine.warmup(breathe, () => count("drawn", engine.slots.length));
  (window as unknown as { __journey?: unknown }).__journey = { engine, sea, moon, giant, tale: stack, newton, safe };
  return engine;
}
