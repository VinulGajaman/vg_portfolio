/** The journey's copy, chapter by chapter. Every word comes from src/content. */
import { Fragment } from "react";
import Contact from "@/components/sections/Contact";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { TransitionLink } from "@/components/motion/TransitionLink";
import { getMediaMap } from "@/lib/media.server";
import { about, aboutMoon, ctaLabels, dropHint, driveHints, stackHint } from "@/content/site";
import { skillGroups, stack } from "@/content/stack";
import { expertise, expertiseRows } from "@/content/expertise";
import { processSection, processSteps } from "@/content/process";
import { projects, work } from "@/content/projects";
import { experience, roles } from "@/content/experience";
import { CINEMA, CLOSING, ENDING, FILM as STRIP, DRIVE, FLIGHT, LENGTH, named, OPENING, PAPER, PERIODS, ROAD, SEASONS, untale } from "@/three/script";
import { AboutHint } from "./AboutHint";
import { JourneyCanvas } from "./JourneyCanvas";
import { Beat, Stage } from "./Stage";

const List = ({ items }: { items: string[] }) => (
  <ul className="mt-5 flex flex-col gap-2">
    {items.map((b) => (
      <li key={b} className="type-body flex gap-3 text-white/85">
        <span aria-hidden className="mt-[.62em] h-[2px] w-4 shrink-0 bg-accent" />
        {b}
      </li>
    ))}
  </ul>
);

/** What the visitor can do here, for a mouse and for a finger. */
const Hint = ({ hint, className = "" }: { hint: { mouse: string; touch: string }; className?: string }) => (
  <p className={`type-small text-white/80 ${className}`}>
    <span className="pointer-coarse:hidden">{hint.mouse}</span>
    <span className="hidden pointer-coarse:inline">{hint.touch}</span>
  </p>
);

/** When the words of each discipline are there in the long film, in screens. */
const FILM: [number, number][] = [[2.28, 3.1], [3.8, 4.7], [5.06, 5.83], [6.3, 7.12], [7.42, 8.22]];
const film = (a: number, b: number) => [a, b, 0.12].map((s) => (s / (FLIGHT + 1)).toFixed(4)).join(",");
/** The same for the film of paper. */
const SHEETS: [number, number][] = [[4.95, 5.62], [6.62, 7.5], [8.0, 8.66], [9.4, 10.3], [10.95, 11.7]];
const sheet = (a: number, b: number) => [a, b, 0.12].map((s) => (s / (PAPER + 1)).toFixed(4)).join(",");

/** And for the night drive. */
const road = (a: number, b: number) => [a, b, 0.12].map((s) => (s / (DRIVE + 1)).toFixed(4)).join(",");

/** And for the Work: the pier, and the strip of film. */
const reel = (a: number, b: number, c = a, d = b) => ({ from: a / (CINEMA + 1), to: b / (CINEMA + 1), edge: 0.16 / (CINEMA + 1), film: [c, d, 0.16].map((x) => (x / (STRIP + 1)).toFixed(4)).join(",") });

/** One tree, four seasons; by the clock of the year. */
const turn = (a: number, b: number) => [untale(a), untale(b), 0.12].map((s) => (s / (SEASONS + 1)).toFixed(4)).join(",");
/** While its letters come, and while they go. */
const risen = ([a, b]: [number, number]) => [untale(a) + 0.02, untale(a) + 0.6, untale(b) - 0.34, untale(b)].map((s) => (s / (SEASONS + 1)).toFixed(4)).join(",");
/** Every letter on its own: how it comes and goes is the season's business (globals.css). */
const Letters = ({ text }: { text: string }) => {
  let i = 0;
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden className="letters" style={{ ["--n" as string]: text.length }}>
        {text.split(" ").map((w, k) => (
          <Fragment key={k}>
            {k > 0 && " "}
            <span className="whitespace-nowrap">
              {[...w].map((c, j) => (
                <span key={j} className="letter" style={{ ["--i" as string]: i++ }}>
                  {c}
                </span>
              ))}
            </span>
          </Fragment>
        ))}
      </span>
    </>
  );
};

/** What the hand can do there, and while which words are lit one after the other. */
const HINTS: [number, number][] = [[1.75, 3.1], [4.35, 5.75]];
const say = ([a, b]: [number, number]) => [a + 0.2, a + (b - a) * 0.68].map((s) => (s / (DRIVE + 1)).toFixed(4)).join(",");

/** Titles are kept in capitals; where they are set in small letters these keep theirs. */
const NAMES: Record<string, string> = { i: "I", ai: "AI", devops: "DevOps", web3: "Web3" };
const calm = (t: string) => {
  const s = t.toLowerCase().replace(/[a-z0-9]+/g, (w) => NAMES[w] ?? w);
  const words = (s[0].toUpperCase() + s.slice(1)).split(" ");
  // A word with a hyphen stays on one line.
  return words.map((w, i) => (
    <Fragment key={i}>
      {i > 0 && " "}
      {w.includes("-") ? <span className="whitespace-nowrap">{w}</span> : w}
    </Fragment>
  ));
};

export function Journey() {
  const media = getMediaMap();
  const cv = media["cv-pdf"];
  const words = about.statement.map((s) => s.text).join("").split(" ");
  return (
    <>
      <JourneyCanvas />

      <Stage id="about" labelledBy="about-title" screens={LENGTH.about}>
        <Beat from={0.15} to={0.68} className="moon">
          <div className="moon-say" data-fill="0.17,0.42">
            <h2 id="about-title" className="moon-label">
              {about.eyebrow}
            </h2>
            <p className="moon-line" style={{ ["--n" as string]: words.length }}>
              {words.map((w, i) => (
                <Fragment key={i}>
                  <span style={{ ["--i" as string]: i }}>{w}</span>{" "}
                </Fragment>
              ))}
            </p>
          </div>
          <div className="moon-foot">
            <dl>
              {about.stats.map((s) => (
                <div key={s.label}>
                  <dt>{s.label}</dt>
                  <dd data-n={`${s.value}${s.suffix}`}>
                    {s.value}
                    {s.suffix}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="moon-links">
              <TransitionLink href="/#contact">{aboutMoon.write}</TransitionLink>
              {cv && (
                <a href={cv.src} target="_blank" rel="noreferrer">
                  {aboutMoon.cv}
                </a>
              )}
            </p>
          </div>
          <AboutHint />
        </Beat>
      </Stage>

      <Stage id="stack" labelledBy="stack-title" screens={LENGTH.stack}>
        <Beat from={0.13} to={0.161} edge={0.011} className="journey-beat--bare">
          <Eyebrow>{stack.eyebrow}</Eyebrow>
          <h2 id="stack-title" className="journey-title journey-title--big mt-5">
            {stack.centre}
          </h2>
        </Beat>
        <Beat from={0.166} to={0.72} edge={0.015} className="journey-beat--bare stack-hint">
          {[stackHint, dropHint].map((hint) => (
            <Hint key={hint.mouse} hint={hint} className={hint === dropHint ? "for-drop" : "for-slabs"} />
          ))}
        </Beat>
        {/* The giant breathes these names out as embers; here they are for screen readers, search and the plain page. */}
        <dl className="stack-list">
          {skillGroups.map((g) => (
            <div key={g.label}>
              <dt className="type-small text-accent">{g.label}</dt>
              <dd className="type-small text-white/90">{g.items.join(", ")}</dd>
            </div>
          ))}
        </dl>
      </Stage>

      <Stage id="expertise" labelledBy="expertise-title" screens={LENGTH.expertise}>
        <Beat from={0.09} to={0.27} flight={film(0.75, 1.95)} paper={sheet(3.4, 4.5)} className="skill-open">
          <Eyebrow>{expertise.eyebrow}</Eyebrow>
          <h2 id="expertise-title" className="journey-title journey-title--big mt-5">
            {calm(expertise.title.join(" "))}
          </h2>
          <p className="type-lead mt-4 text-white/85">{expertise.counter}</p>
        </Beat>
        {expertiseRows.map((r, i) => (
          <Beat key={r.number} from={0.27 + i * 0.121} to={0.27 + (i + 1) * 0.121} flight={film(...FILM[i])} paper={sheet(...SHEETS[i])} className={`skill skill--${i + 1}`}>
            <p className="skill-n type-ui text-accent">{r.number}</p>
            <h3 className="journey-title mt-3">{calm(r.title)}</h3>
            <p className="type-body mt-4 text-white/85">{r.description}</p>
            <List items={r.bullets} />
          </Beat>
        ))}
      </Stage>

      <Stage id="process" labelledBy="process-title" screens={LENGTH.process}>
        <Beat from={0.13} to={0.81} drive={road(4.4, 9.9)} className="journey-beat--head">
          <h2 id="process-title" className="type-ui text-white/85">
            <span className="text-accent">{processSection.eyebrow}</span>
            <span aria-hidden> / </span>
            {calm(processSection.title.join(" "))}
          </h2>
        </Beat>
        {processSteps.map((s, i) => (
          <Beat key={s.index} from={i === 0 ? 0.13 : 0.15 + i * 0.1625} to={0.15 + (i + 1) * 0.1625} drive={road(...ROAD[i])}>
            <p className="step-n type-ui text-accent">{s.index}</p>
            <h3 className="journey-title journey-title--big mt-3">{s.title}</h3>
            <p className="step-copy type-body mt-4 text-white/85" data-fill={say(ROAD[i])} style={{ ["--n" as string]: s.copy.split(" ").length }}>
              {s.copy.split(" ").map((w, k) => (
                <Fragment key={k}>
                  <span style={{ ["--i" as string]: k }}>{w}</span>{" "}
                </Fragment>
              ))}
            </p>
          </Beat>
        ))}
        {driveHints.map((h, i) => (
          <Beat key={h.mouse} from={0} to={0} drive={road(...HINTS[i])} className="journey-beat--bare drive-hint">
            <Hint hint={h} />
          </Beat>
        ))}
      </Stage>

      <Stage id="work" labelledBy="work-title" screens={LENGTH.work}>
        <Beat {...reel(...OPENING, ...OPENING)} className="journey-beat--head">
          <h2 id="work-title" className="type-ui text-white/85">
            <span className="text-accent">{work.eyebrow}</span>
            <span className="sr-only">: {calm(work.title.join(" "))}</span>
          </h2>
        </Beat>
        {projects.map((p, i) => (
          <Beat key={p.slug} {...reel(...named(i), ...named(i))} className="reel">
            <div data-picture={(media[`work-${p.slug}-wide`] ?? media[`work-${p.slug}-cover`])?.src ?? ""}>
              <p className="reel-n type-ui">
                <span className="text-ink">{p.index}</span>
                <span className="text-white/75">{p.tags.join(" · ")}</span>
              </p>
              <h3 className="journey-title">{p.title}</h3>
              <p className="type-body">{p.description}</p>
            </div>
            <TransitionLink href={`/work/${p.slug}/`} transitionTitle={p.title} className="reel-link type-ui" data-world="">
              {ctaLabels.project}
            </TransitionLink>
          </Beat>
        ))}
        <Beat {...reel(CLOSING[0] + 0.1, CLOSING[1], ENDING[0] + 0.1, ENDING[1])} className="reel-end">
          <PrimaryButton href="/work/">{work.viewAll}</PrimaryButton>
          <Hint hint={work.hint} className="reel-hint" />
        </Beat>
      </Stage>

      <Stage id="experience" labelledBy="experience-title" screens={LENGTH.experience}>
        <Beat from={0.13} to={0.83} seasons={turn(5.55, 11.25)} className="journey-beat--head">
          <h2 id="experience-title" className="type-ui text-white/85">
            <span className="text-accent">{experience.eyebrow}</span>
            <span aria-hidden> / </span>
            {experience.title.join(" ")}
          </h2>
        </Beat>
        {/* Only on the rock with the tree: under the title in the snow. */}
        <Beat from={0} to={0} seasons={turn(...PERIODS[0])} className="season season--0">
          <p aria-hidden data-fill={risen(PERIODS[0])} className="season-in journey-title">
            <Letters text={experience.title.join(" ").replace(/\S+/g, (w, at) => (at === 0 || w[0] === "I" && w[1] === "'" ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase()))} />
          </p>
        </Beat>
        {roles.map((e, i) => (
          <Beat key={e.dates} from={i === 0 ? 0.13 : 1 / 6 + (i * 2) / 9 - 0.02} to={1 / 6 + ((i + 1) * 2) / 9 - 0.012} seasons={turn(...PERIODS[i + 1])} className={`season season--${i + 1}`}>
            <div className="season-in" data-fill={risen(PERIODS[i + 1])}>
              <h3 className="journey-title">
                <Letters text={e.role} />
              </h3>
              <div className="season-line mt-3">
                <p className="type-lead text-white/90">{e.company}</p>
                <span aria-hidden className="season-rule" />
                <p className="type-lead text-accent">{e.dates}</p>
              </div>
            </div>
          </Beat>
        ))}
      </Stage>

      <Contact overlay />
    </>
  );
}
