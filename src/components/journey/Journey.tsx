/** The journey's copy, chapter by chapter. Every word comes from src/content. */
import { Fragment } from "react";
import Contact from "@/components/sections/Contact";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { PrimaryButton } from "@/components/ui/PrimaryButton";
import { TransitionLink } from "@/components/motion/TransitionLink";
import { getMediaMap } from "@/lib/media.server";
import { about, aboutMoon, ctaLabels, dropHint, stackHint } from "@/content/site";
import { skillGroups, stack } from "@/content/stack";
import { expertise, expertiseRows } from "@/content/expertise";
import { processSection, processSteps } from "@/content/process";
import { projects } from "@/content/projects";
import { education, experience, roles } from "@/content/experience";
import { FEATURED, LENGTH } from "@/three/script";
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

export function Journey() {
  const cv = getMediaMap()["cv-pdf"];
  const words = about.statement.map((s) => s.text).join("").split(" ");
  const work = FEATURED.map((s) => projects.find((p) => p.slug === s)!);
  const [dms, legends] = roles;
  const [msc, bsc] = education;
  const periods = [
    { key: "bsc", when: bsc.years, title: bsc.degree, where: bsc.institution, note: bsc.awardedBy, bullets: [] as string[] },
    { key: "dms", when: dms.dates, title: dms.role, where: dms.company, note: "", bullets: dms.bullets.slice(0, 4) },
    { key: "msc", when: msc.years, title: msc.degree, where: msc.institution, note: [msc.awardedBy, msc.note].filter(Boolean).join(" · "), bullets: [] },
    { key: "cl", when: legends.dates, title: legends.role, where: legends.company, note: "", bullets: legends.bullets.slice(0, 4) },
  ];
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
            <p key={hint.mouse} className={`type-small text-white/80 ${hint === dropHint ? "for-drop" : "for-slabs"}`}>
              <span className="pointer-coarse:hidden">{hint.mouse}</span>
              <span className="hidden pointer-coarse:inline">{hint.touch}</span>
            </p>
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
        <Beat from={0.09} to={0.27}>
          <Eyebrow>{expertise.eyebrow}</Eyebrow>
          <h2 id="expertise-title" className="journey-title journey-title--big mt-5">
            {expertise.title.join(" ")}
          </h2>
          <p className="type-lead mt-4 text-white/85">{expertise.counter}</p>
        </Beat>
        {expertiseRows.map((r, i) => (
          <Beat key={r.number} from={0.27 + i * 0.121} to={0.27 + (i + 1) * 0.121}>
            <p className="type-ui text-accent">{r.number}</p>
            <h3 className="journey-title mt-3">{r.title}</h3>
            <p className="type-body mt-4 text-white/85">{r.description}</p>
            <List items={r.bullets} />
          </Beat>
        ))}
      </Stage>

      <Stage id="process" labelledBy="process-title" screens={LENGTH.process}>
        <Beat from={0.13} to={0.81} className="journey-beat--head">
          <h2 id="process-title" className="type-ui text-white/85">
            <span className="text-accent">{processSection.eyebrow}</span>
            <span aria-hidden> / </span>
            {processSection.title.join(" ")}
          </h2>
        </Beat>
        {processSteps.map((s, i) => (
          <Beat key={s.index} from={i === 0 ? 0.13 : 0.15 + i * 0.1625} to={0.15 + (i + 1) * 0.1625}>
            <p className="type-ui text-accent">{s.index}</p>
            <h3 className="journey-title journey-title--big mt-3">{s.title}</h3>
            <p className="type-body mt-4 text-white/85">{s.copy}</p>
          </Beat>
        ))}
      </Stage>

      <Stage id="work" labelledBy="work-title" screens={LENGTH.work}>
        <Beat from={0.09} to={0.34}>
          <Eyebrow>Work</Eyebrow>
          <h2 id="work-title" className="journey-title journey-title--big mt-5">
            Selected Work
          </h2>
          <TransitionLink href="/work/" className="type-ui mt-6 inline-block border-b border-accent pb-1 text-ink">
            All projects
          </TransitionLink>
        </Beat>
        {work.map((p, i) => (
          <Beat key={p.slug} from={0.36 + 0.1717 * (i + 0.24)} to={0.36 + 0.1717 * (i + 1.04)}>
            <p className="type-ui text-accent">
              {p.index} <span className="text-white/70">{p.tags.join(" · ")}</span>
            </p>
            <h3 className="journey-title mt-3">{p.title}</h3>
            <p className="type-body mt-4 text-white/85">{p.description}</p>
            <p className="type-small mt-4 text-white/70">{p.stack.join(", ")}</p>
            <div className="mt-6">
              <PrimaryButton href={`/work/${p.slug}/`} transitionTitle={p.title}>
                {ctaLabels.project}
              </PrimaryButton>
            </div>
          </Beat>
        ))}
      </Stage>

      <Stage id="experience" labelledBy="experience-title" screens={LENGTH.experience}>
        <Beat from={0.13} to={0.83} className="journey-beat--head">
          <h2 id="experience-title" className="type-ui text-white/85">
            <span className="text-accent">{experience.eyebrow}</span>
            <span aria-hidden> / </span>
            {experience.title.join(" ")}
          </h2>
        </Beat>
        {periods.map((e, i) => (
          <Beat key={e.key} from={i === 0 ? 0.13 : (i + 1) / 6 - 0.02} to={(i + 2) / 6 - 0.012}>
            <p className="type-ui text-accent">{e.when}</p>
            <h3 className="journey-title mt-3">{e.title}</h3>
            <p className="type-lead mt-3 text-white/90">{e.where}</p>
            {e.note && <p className="type-body mt-2 text-white/70">{e.note}</p>}
            {e.bullets.length > 0 && <List items={e.bullets} />}
          </Beat>
        ))}
      </Stage>

      <Contact overlay />
    </>
  );
}
