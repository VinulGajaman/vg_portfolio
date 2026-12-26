/** Builds the whole journey. Loaded lazily (own chunk): three.js never touches the first paint. */
import "./sound";
import { Color, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, type Object3D } from "three";
import { skillGroups } from "@/content/stack";
import { featured, work } from "@/content/projects";
import { journeyLoad } from "@/lib/journey-load";
import { Engine, type Slot } from "./engine";
import { loadWhale } from "./humpback";
import { Shoal } from "./chapters/shoal";
import { Ocean } from "./ocean";
import { aboutScene } from "./about-scene";
import { loadGiant } from "./chapters/giant";
import { Tale } from "./chapters/tale";
import { Liquid } from "./liquid";
import { BlackDrop } from "./chapters/blackdrop";
import { Drive } from "./chapters/drive";
import { Paper } from "./chapters/paper";
import { loadCar } from "./drive/car";
import { contactScene } from "./contact-scene";
import { experienceScene } from "./experience-scene";
import { expertiseScene } from "./expertise-scene";
import { loadPictures } from "./cinema/pictures";
import { again, get } from "./net";
import type { Chapter, Tier } from "./types";
import { workScene } from "./work-scene";
import { YEARS } from "./script";

function steel(color: number, roughness: number, metalness = 1) {
  return new MeshStandardMaterial({ color: new Color(color), roughness, metalness });
}

/** A picture unpacked beside the page's own work, already the way up that the graphics card wants it. */
async function unpacked(url: string) {
  const res = await get(url);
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
  // Safari turns such pictures the wrong way up in some versions: there the usual way.
  const aside = typeof createImageBitmap === "function" && !/^((?!chrome|android).)*safari/i.test(navigator.userAgent);
  const load = async (name: string, srgb: boolean, repeat: boolean) => {
    const t = aside ? await unpacked(`/textures/journey/${name}.webp`) : await again(() => tex.loadAsync(`${name}.webp`));
    if (srgb) t.colorSpace = SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = tier === "high" ? 8 : 4;
    return t;
  };
  const s = tier === "high" ? "" : "_s";
  // Asked for now: the visitor may have opened another page by the time they are needed.
  const files2 = [...document.querySelectorAll<HTMLElement>("[data-picture]")].map((e) => e.dataset.picture || undefined);
  const about = aboutScene();
  // Everything that comes over the network, at once.
  const expert = expertiseScene();
  const job = workScene();
  const last = experienceScene();
  const tree = last === "tree" ? get(`/models/tree${s}.bin`) : null;
  tree?.catch(() => undefined);
  const car = get(`/models/car${s}.bin`);
  car.catch(() => undefined);
  const fall = expert === "meteor" || expert === "flight" ? get(`/models/meteor${s}.bin`) : null;
  fall?.catch(() => undefined);
  // The film studio in which the page ends.
  const stage = tree && contactScene() === "studio" ? get(`/models/studio${s}.bin`) : null;
  stage?.catch(() => undefined);
  const floors = stage ? Promise.all(["a", "b"].map((n) => load(`studio_${n}${s}`, false, false))) : null;
  floors?.catch(() => undefined);
  // Scenes that only the address asks for: their code and their files are fetched only then.
  const oldEnd = !(stage && job === "cinema");
  const oldYears = !(tree && job === "cinema");
  const glb = (name: string) => import("three/examples/jsm/loaders/GLTFLoader.js").then(async (m) => (await new m.GLTFLoader().loadAsync(`/models/${name}.glb`)).scene as Object3D);
  const extra = {
    sea: oldEnd ? import("./chapters/sea") : null,
    shaft: oldYears ? import("./chapters/shaft") : null,
    models: Promise.all([oldEnd ? glb("monolith") : null, oldYears ? glb("shaft") : null, expert === "board" ? glb("pcb") : null]),
    moon: about === "moon" ? import("./chapters/moon") : null,
    whale: about === "whale" ? import("./chapters/whale") : null,
    board: expert === "board" ? import("./chapters/board") : null,
    silk: expert === "silk" ? import("./chapters/silk") : null,
    meteor: fall ? import("./chapters/meteor") : null,
    flight: expert === "flight" ? import("./chapters/flight") : null,
    film: job === "film" ? import("./chapters/film") : null,
    cinema: job === "cinema" ? import("./chapters/cinema") : null,
    tree: tree ? Promise.all([import("./chapters/seasons"), import("./seasons/tree"), import("./seasons/year")]) : null,
    studio: stage ? Promise.all([import("./studio/studio"), import("./studio/hall")]) : null,
    // Its words are drawn before they are seen on the page.
    letters: tree ? document.fonts.load(`500 64px ${getComputedStyle(document.documentElement).getPropertyValue("--font-inter") || "Arial"}`) : null,
  };
  Object.values(extra).forEach((e) => e?.catch(() => undefined));
  // The scenes before the Work, as small pictures.
  const past = job === "film" ? tex.loadAsync(`film_past${s}.webp`) : null;
  past?.catch(() => undefined);
  const bodies = [about !== "moon" ? get(`/models/whale${s}.bin`) : null, get(`/models/giant${s}.bin`)] as const;
  const files = Promise.all([
    load("rock_c", true, true),
    load("rock_n", false, true),
    oldEnd ? load("rock_r", false, true) : null,
    load(`rock_g${s}`, false, true),
    // Only for the circuit board.
    ...[tier === "high" ? "pcb_mask" : "pcb_mask_s", "pcb_glow", "pcb_ao"].map((n) => (expert === "board" ? load(n, false, false) : null)),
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

  const [rock_c, rock_n, rock_r, rock_g, pcb_mask, pcb_glow, pcb_ao, ...moons] = (await files) as Texture[];
  const [stone, shaft, pcb] = await extra.models;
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
  const sea = extra.sea ? new (await extra.sea).Sea(ctx, stone!) : null;
  if (contactScene() === "sea") await sea?.light(breathe);
  await breathe();
  const whale = bodies[0] ? await loadWhale(bodies[0]) : null;
  await breathe();
  const moon = extra.moon ? new (await extra.moon).Moon(ctx) : extra.whale ? new (await extra.whale).Whale(ctx, whale!) : new Shoal(ctx, ocean, whale!, liquid);
  await breathe();
  // Tech Stack.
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
  const model2 = fall ? await (await extra.meteor!).loadMeteor(fall, breathe) : null;
  await breathe();
  const board = extra.flight ? new (await extra.flight).Flight(ctx, ocean, model2!)
    : extra.meteor ? new (await extra.meteor).Meteor(ctx, model2!)
    : extra.silk ? new (await extra.silk).Silk(ctx)
    : extra.board ? new (await extra.board).Board(ctx, pcb!, materials)
    : new Paper(ctx, stack);
  await breathe();
  make(board);
  // The night drive goes on from the last picture of the paper film; after another Expertise that picture fades in.
  const sheet = board instanceof Paper ? board : new Paper(ctx, stack);
  await breathe();
  const drive = new Drive(ctx, sheet, ocean, await loadCar(car), job === "cinema");
  await breathe();
  make(drive);
  // Work.
  const pictures = await loadPictures(engine.renderer, files2, tier === "low", breathe);
  await breathe();
  const small = (w: readonly string[]) => w.map((t, i) => (i ? t.toLowerCase() : t[0] + t.slice(1).toLowerCase()));
  const titles = [small(work.title), ...featured.map((p) => p.lines), [work.eyebrow]];
  const four = await extra.tree;
  await extra.letters?.catch(() => undefined);
  // The air of the pier already knows the sun of the four seasons.
  if (four) Object.assign(drive.u, four[2].year());
  const studio = await extra.studio;
  if (studio) Object.assign(drive.u, studio[1].airOf());
  const film = extra.film ? new (await extra.film).Film(ctx, drive, pictures, (await past)!, titles) : null;
  const pier = film ? null : new (await extra.cinema!).Cinema(ctx, drive, ocean, pictures, titles, four ? four[0].airy(tier === "low") : "", studio ? studio[1].stage(tier === "low") : "");
  const cinema: Chapter = (film ?? pier)!;
  await breathe();
  let seasons: Chapter | null = null;
  let evening: Chapter | null = null;
  if (four && pier) {
    const grown = await four[1].loadTree(tree!, tier === "low", breathe);
    await breathe();
    const s4 = new four[0].Seasons(ctx, pier, drive, grown);
    pier.invite(s4);
    seasons = s4;
    if (studio) {
      const hall = await studio[1].loadHall(stage!, breathe);
      await breathe();
      drive.u.tShot = { value: drive.shot.texture };
      const end = new studio[0].Studio(drive.u, ctx, drive.place, hall, (await floors!) as [Texture, Texture]);
      end.ctxCam = drive.camera;
      // The very last picture of the page is a photograph: it has to be there too.
      await end.person.ready;
      await breathe();
      evening = new four[0].Evening(pier, s4, end, [0.09, 0.17, 0.24, 0.31, 0.37, 0.43, 0.48, 0.57, 0.66, 0.78, 0.95]);
    }
  }
  await breathe();
  make(cinema);
  await breathe();
  const rise = seasons ?? new (await extra.shaft!).Shaft(ctx, shaft!, materials, YEARS);
  await breathe();
  make(rise);
  await breathe();
  const last2 = evening ?? sea!.contact;
  make(last2);
  const slot = (id: string, chapter: Slot["chapter"], into: Slot["into"], shift: number): Slot => ({ id, chapter, into, shift, top: 0, height: 0 });
  engine.slots = [
    slot("about", moon, "flood", 0),
    // From the living ocean it is one single shot: same sea, same sun, no transition at all.
    slot("stack", stack, about === "shoal" ? "cut" : "flip", 0),
    slot("expertise", board, expert === "paper" ? "cut" : "fade", expert === "board" ? 1 : 0),
    slot("process", drive, expert === "paper" ? "cut" : "fade", 0),
    slot("work", cinema, "cut", 0),
    // The sea closes over the lens at the end of the pier's film.
    slot("experience", rise, seasons ? "cut" : job === "film" ? "lens" : "flood", seasons ? 0 : 0.9),
    slot("contact", last2, evening ? "cut" : seasons ? "fade" : "drain", evening ? 0 : -1),
  ];
  engine.measure();
  engine.resize();
  await breathe();
  const [ofDrop, ofMoon, ofGiant, ofBoard, ofDrive, ofCinema, ofRise, ofLast] = making;
  const [about2, stack2, expertise2, process2, work2, experience2, contact2] = engine.slots;
  // The black drop takes the longest: its chapter comes last.
  await engine.warmup(breathe, () => count("drawn", engine.slots.length + 1), [
    { slot: about2, made: ofMoon },
    { slot: expertise2, made: Promise.all([ofGiant, ofBoard]) },
    { slot: process2, made: ofDrive },
    { slot: work2, made: ofCinema },
    { slot: experience2, made: ofRise },
    { slot: contact2, made: ofLast },
    { slot: stack2, made: Promise.all([ofDrop, ofGiant]) },
  ]);
  (window as unknown as { __journey?: unknown }).__journey = { engine, sea, moon, giant, tale: stack, drive, cinema, rise };
  return engine;
}
