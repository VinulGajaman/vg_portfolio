/**
 * The music of the site, mixed live in the browser.
 *   - "8D": the song walks round the visitor's head. Left and right are two places in space that circle together, heard
 *     as two ears hear them: later and duller at the ear that is turned away, duller from behind. The bass stays in the
 *     middle, so that it keeps its weight; a room is all around. (The browser's own HRTF panner ticks when it moves.)
 *     It keeps its own speed at all times and does not follow the scroll: that spoiled it.
 *   - Bass: fuller than on the record, and with a little of its overtones, so that small speakers have it too.
 *   - The song ends in the middle of its music: its end sinks into the reverb, and the beginning comes out of it.
 * One <audio> streams the file as it is; without Web Audio it simply plays.
 */
const SRC = "/new-bg_music.mp3";
/** The file is mastered up to the very limit: well below it nothing clips. */
const VOLUME = 0.155;
/** Without Web Audio. */
const PLAIN = 0.2;

/** Seconds for one walk round the head. */
const ROUND = 15;
/** Half the angle between left and right. */
const SPREAD = (36 * Math.PI) / 180;
/** Seconds that sound needs from the middle of the head to an ear. */
const HEAD = 0.00032;
/** Below this the song has no direction. */
const BASS = 150;
/** The room around it, always the same. */
const ROOM = 1.35;
const TAIL = 2.4;
/** Last seconds of the song that sink, first ones that rise. */
const SINK = 1.3;
const RISE = 0.5;

type Knob = { param: AudioParam; is: number };
type Graph = {
  ctx: AudioContext;
  volume: GainNode;
  /** The song itself, what goes into the room, what comes out of it. */
  dry: Knob;
  send: Knob;
  wet: Knob;
};

const clamp = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

let audio: HTMLAudioElement | null = null;
let graph: Graph | null = null;
let tail: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] | null = null;
let clock: ReturnType<typeof setInterval> | undefined;
let rest: ReturnType<typeof setTimeout> | undefined;

/* ------------------------------- the room -------------------------------- */

/** A soft room: a few walls near by, then noise that dies away, its highs first; different in each ear. */
function room(rate: number) {
  const n = Math.round(TAIL * rate);
  const side = (ear: number) => {
    const d = new Float32Array(n);
    let a = 0;
    let b = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n;
      const k = 1 - Math.exp((-2 * Math.PI * (1400 + 7600 * (1 - t) ** 2)) / rate);
      a += (Math.random() * 2 - 1 - a) * k;
      b += (a - b) * k;
      // It swells instead of beginning with a crack, and is silent at the end.
      d[i] = b * Math.min(1, i / (0.03 * rate)) * Math.exp(-6 * t) * (1 - t);
    }
    [0.0071, 0.0113, 0.0179, 0.0237, 0.0311, 0.0419].forEach((at, i) => {
      const m = Math.round(at * (ear ? 1.13 : 1) * rate);
      const w = Math.round(rate / 6000);
      for (let j = -w; j <= w; j++) d[m + j] += (((i + ear) % 2 ? -1 : 1) * (0.5 - 0.06 * i) * (1 + Math.cos((Math.PI * j) / w))) / w;
    });
    return d;
  };
  return [side(0), side(1)] as [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>];
}

/** Computers mix twice as finely: that keeps the highs whole while the song moves. */
const fine = () => (window.matchMedia("(pointer: fine)").matches ? 96000 : 48000);

/* ------------------------------- the mix --------------------------------- */

function build(el: HTMLAudioElement): Graph | null {
  const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  try {
    let ctx: AudioContext;
    try {
      ctx = new Ctx({ latencyHint: "playback", sampleRate: fine() });
    } catch {
      ctx = new Ctx({ latencyHint: "playback" });
    }
    const gain = (v: number) => {
      const g = ctx.createGain();
      g.gain.value = v;
      return g;
    };
    const filter = (type: BiquadFilterType, frequency: number, db = 0) => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = frequency;
      if (type === "highshelf" || type === "peaking") f.gain.value = db;
      else f.Q.value = 0.5;
      return f;
    };
    const chain = (...nodes: AudioNode[]) => nodes.reduce((a, b) => a.connect(b));

    const volume = gain(0);
    volume.connect(ctx.destination);
    const song = ctx.createMediaElementSource(el);
    const dry = gain(1);
    song.connect(dry);

    // The bass, in the middle. Turned over: only so do the two halves of the split fit together again.
    const middle = gain(-3.6);
    middle.channelCount = 1;
    middle.channelCountMode = "explicit";
    const deep = filter("lowpass", BASS);
    chain(dry, deep, middle, volume);
    // Its overtones: from them the ear hears a bass that a small speaker cannot play.
    const warm = ctx.createWaveShaper();
    warm.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = i / 1024 - 1;
      return Math.tanh(2 * x) + 0.5 * x * x;
    });
    warm.oversample = "4x";
    chain(middle, gain(-0.3), warm, filter("highpass", 110), filter("lowpass", 420), gain(0.22), volume);

    // Everything else, round the head. Two places near each other swell the low voices: put right here.
    const split = ctx.createChannelSplitter(2);
    chain(dry, filter("highpass", BASS), split);
    const body = filter("peaking", 240, -4);
    const near = filter("highshelf", 1600, 1);
    const air = filter("highshelf", 9000, 2);
    chain(body, near, air, volume);
    const wave = (cos: number, sin: number) => {
      const o = ctx.createOscillator();
      o.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, cos]), new Float32Array([0, sin]), { disableNormalization: true }));
      o.frequency.value = 1 / ROUND;
      o.start();
      return o;
    };
    const walk = [wave(0, 1), wave(1, 0)];
    const merge = ctx.createChannelMerger(2);
    merge.connect(body);
    for (const channel of [0, 1]) {
      const side = channel ? SPREAD : -SPREAD;
      // Where this one is: the walk, turned by its own angle.
      const lead = ([a, b]: [number, number], param: AudioParam) =>
        [a, b].forEach((k, i) => {
          if (Math.abs(k) < 1e-6) return;
          const g = gain(k);
          walk[i].connect(g);
          g.connect(param);
        });
      const [c, d] = [Math.cos(side), Math.sin(side)];
      const across = (k: number): [number, number] => [k * c, k * d];
      const ahead = (k: number): [number, number] => [-k * d, k * c];
      const under = filter("lowpass", 1000);
      const top = filter("highpass", 3500);
      split.connect(under, channel);
      split.connect(top, channel);
      for (const ear of [0, 1]) {
        const to = ear ? 1 : -1;
        const way = ctx.createDelay(0.01);
        way.delayTime.value = 0.001;
        lead(across(-to * HEAD), way.delayTime);
        way.connect(merge, 0, ear);
        // The head throws a shadow in the high voices; the deep ones go round it.
        const all = gain(0.9);
        split.connect(all, channel);
        lead(across(to * 0.67), all.gain);
        const round = gain(0.1);
        lead(across(-to * 0.47), round.gain);
        const back = gain(0);
        lead(ahead(0.2), back.gain);
        all.connect(way);
        under.connect(round).connect(way);
        top.connect(back).connect(way);
      }
    }

    // The room. It goes on sounding by itself when the song is turned down.
    const send = gain(1);
    const late = ctx.createDelay(0.1);
    late.delayTime.value = 0.024;
    const hall = ctx.createConvolver();
    const wet = gain(0);
    if (tail?.[0].length !== Math.round(TAIL * ctx.sampleRate)) tail = room(ctx.sampleRate);
    const echo = ctx.createBuffer(2, tail[0].length, ctx.sampleRate);
    tail.forEach((d, i) => echo.copyToChannel(d, i));
    hall.buffer = echo;
    chain(song, send, filter("highpass", 300), late, hall, wet, volume);

    const knob = (param: AudioParam): Knob => ({ param, is: param.value });
    return { ctx, volume, dry: knob(dry.gain), send: knob(send.gain), wet: knob(wet.gain) };
  } catch {
    return null;
  }
}

/** Turned softly, and only if it makes a difference. */
function turn(k: Knob, to: number, now: number) {
  if (Math.abs(to - k.is) < 0.002 * Math.max(1, Math.abs(k.is))) return;
  k.is = to;
  k.param.setTargetAtTime(to, now, 0.05);
}

/* ----------------------- the end and the beginning ------------------------ */

/** From the sinking end until the beginning is there again. */
let turning = false;

function tick() {
  if (!audio || !graph) return;
  const { ctx, dry, send, wet } = graph;
  const now = ctx.currentTime;
  const at = audio.currentTime;
  const end = Number.isFinite(audio.duration) ? audio.duration : Infinity;
  if (end - at < SINK) turning = true;
  else if (at > RISE + 1 && at < RISE + 5) turning = false;
  turn(dry, Math.min(smooth(0, RISE, at), smooth(0.2, SINK, end - at)), now);
  turn(send, turning ? smooth(0, 0.8, Math.min(end - at, at)) : 1, now);
  turn(wet, ROOM + (turning ? 2.6 : 0), now);
}

function run(on: boolean) {
  clearInterval(clock);
  if (on) clock = setInterval(tick, 60);
}

/* ------------------------------- from outside ----------------------------- */

/** Prepares the file; `found` when it is known to be there. */
export function load(found: () => void, missing: () => void) {
  audio = new Audio();
  audio.loop = true;
  // The whole file would get in the way of the page itself; it streams once it plays.
  audio.preload = "metadata";
  audio.addEventListener("loadedmetadata", found);
  audio.addEventListener("error", missing);
  audio.src = SRC;
  // Not in the click that opens the site: there every millisecond is seen.
  setTimeout(() => (tail ??= room(fine())), 1500);
}

/** Must run inside a gesture of the visitor: only there browsers let sound begin. */
export async function start() {
  if (!audio) throw new Error("no music");
  clearTimeout(rest);
  graph ??= build(audio);
  void graph?.ctx.resume();
  if (!graph) audio.volume = PLAIN;
  await audio.play();
  if (graph) {
    graph.volume.gain.cancelScheduledValues(0);
    graph.volume.gain.setTargetAtTime(VOLUME, graph.ctx.currentTime, 0.5);
  }
  run(true);
}

/** Fades out, then rests. */
export function stop() {
  if (!audio) return;
  if (graph) {
    graph.volume.gain.cancelScheduledValues(0);
    graph.volume.gain.setTargetAtTime(0, graph.ctx.currentTime, 0.14);
  }
  clearTimeout(rest);
  rest = setTimeout(halt, graph ? 700 : 0);
}

/** At once: nobody looks at the page. */
export function halt() {
  clearTimeout(rest);
  audio?.pause();
  void graph?.ctx.suspend();
  run(false);
}
