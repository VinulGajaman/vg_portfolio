/** Builds the whole journey. Loaded lazily (own chunk): three.js and Rapier never touch the first paint. */
import RAPIER from "@dimforge/rapier3d-compat";
import { Color, MeshStandardMaterial, RepeatWrapping, SRGBColorSpace, TextureLoader, type Object3D, type Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { skillGroups } from "@/content/stack";
import { projects } from "@/content/projects";
import { Engine, type Slot } from "./engine";
import { Sea } from "./chapters/sea";
import { Moon } from "./chapters/moon";
import { Whale, loadWhale } from "./chapters/whale";
import { Shoal } from "./chapters/shoal";
import { Ocean } from "./ocean";
import { aboutScene } from "./about-scene";
import { loadGiant } from "./chapters/giant";
import { Tale } from "./chapters/tale";
import { Liquid } from "./liquid";
import { Board } from "./chapters/board";
import { Cradle } from "./chapters/cradle";
import { Vault } from "./chapters/vault";
import { Shaft } from "./chapters/shaft";
import type { Tier } from "./types";
import { YEARS, FEATURED } from "./script";

function steel(color: number, roughness: number, metalness = 1) {
  return new MeshStandardMaterial({ color: new Color(color), roughness, metalness });
}

/** Lets the browser paint between heavy steps, so loading never blocks the hero. */
const breathe = () => new Promise<void>((r) => setTimeout(r, 0));

export async function createJourney(canvas: HTMLCanvasElement, tier: Tier): Promise<Engine> {
  const tex = new TextureLoader().setPath("/textures/journey/");
  const glb = new GLTFLoader().setPath("/models/");
  const load = async (name: string, srgb: boolean, repeat: boolean) => {
    const t = await tex.loadAsync(`${name}.webp`);
    if (srgb) t.colorSpace = SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = RepeatWrapping;
    t.anisotropy = tier === "high" ? 8 : 4;
    return t;
  };
  const s = tier === "high" ? "" : "_s";
  const [, rock_c, rock_n, rock_r, pcb_mask, pcb_glow, pcb_ao, stone, pcb, cradle, vault, shaft, moon_c, moon_s, moon_h] = await Promise.all([
    RAPIER.init(),
    load("rock_c", true, true),
    load("rock_n", false, true),
    load("rock_r", false, true),
    load(tier === "high" ? "pcb_mask" : "pcb_mask_s", false, false),
    load("pcb_glow", false, false),
    load("pcb_ao", false, false),
    ...["monolith", "pcb", "cradle", "vault", "shaft"].map((n) => glb.loadAsync(`${n}.glb`)),
    load(`moon_c${s}`, true, false),
    load(`moon_s${s}`, false, false),
    load("moon_h", false, false),
    document.fonts.ready,
  ] as const) as unknown as [void, ...Texture[]] & { [k: number]: { scene: Object3D } };
  await document.fonts.load("700 40px " + getComputedStyle(document.documentElement).getPropertyValue("--font-clash")).catch(() => undefined);

  const textures = { rock_c, rock_n, rock_r, pcb_mask, pcb_glow, pcb_ao, moon_c, moon_s, moon_h } as Record<string, Texture>;
  const materials = {
    epoxy: steel(0x0c0d0e, 0.44, 0),
    steel: steel(0xb9b6b2, 0.24),
    gold: steel(0xd9a45a, 0.28),
    ceramic: steel(0x57432f, 0.5, 0),
    copper: steel(0xc4693a, 0.3),
    dark: steel(0x625d59, 0.38),
    ember: steel(0xff5a10, 0.5, 0),
  };
  const engine = new Engine(canvas, { tier, rapier: RAPIER, textures });
  const { ctx } = engine;
  const root = (g: unknown) => (g as { scene: Object3D }).scene;
  const sea = new Sea(ctx, root(stone));
  await breathe();
  const ocean = new Ocean(tier === "low");
  const about = aboutScene();
  const liquid = new Liquid(ocean);
  const whale = about !== "moon" ? await loadWhale(tier) : null;
  const moon = about === "moon" ? new Moon(ctx) : about === "shoal" ? new Shoal(ctx, ocean, whale!, liquid) : new Whale(ctx, whale!);
  await breathe();
  // Tech Stack. The former scene, glass blocks under water, is in chapters/tank.ts: new Tank(ctx, names), into "flip", shift 1.15,
  // with SCREENS.stack 3 and LENGTH.stack 2.6 in script.ts.
  const model = await loadGiant(tier);
  const stack = new Tale(ctx, ocean, liquid, model, skillGroups, about !== "shoal");
  const { giant } = stack;
  for (let i = 0; i < giant.slabs.meshes.length; i++) {
    await breathe();
    giant.slabs.print(engine.renderer, i);
  }
  for (let i = 0; i < 5; i++) {
    await breathe();
    stack.drop.print(i);
  }
  await breathe();
  const board = new Board(ctx, root(pcb), materials);
  await breathe();
  const newton = new Cradle(ctx, root(cradle), materials);
  const safe = new Vault(ctx, root(vault), materials, FEATURED.map((s) => projects.find((p) => p.slug === s)!.index));
  await breathe();
  const rise = new Shaft(ctx, root(shaft), materials, YEARS);
  const slot = (id: string, chapter: Slot["chapter"], into: Slot["into"], shift: number): Slot => ({ id, chapter, into, shift, top: 0, height: 0 });
  engine.slots = [
    slot("about", moon, "flood", 0),
    // From the living ocean it is one single shot: same sea, same sun, no transition at all.
    slot("stack", stack, about === "shoal" ? "cut" : "flip", 0),
    slot("expertise", board, "fade", 1),
    slot("process", newton, "fade", 1.05),
    slot("work", safe, "lens", 1.05),
    slot("experience", rise, "flood", 0.9),
    slot("contact", sea.contact, "drain", -1),
  ];
  engine.measure();
  engine.resize();
  await engine.warmup();
  (window as unknown as { __journey?: unknown }).__journey = { engine, sea, moon, giant, tale: stack, newton, safe };
  return engine;
}
