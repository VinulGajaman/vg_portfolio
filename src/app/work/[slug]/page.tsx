/** The page of one project: its picture, what it is, what was built, more pictures, and the next one. */
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getNeighbours, getProject, projectSlugs, work, type Shot } from "@/content/projects";
import { Reveal } from "@/components/motion/Reveal";
import { RevealText } from "@/components/motion/RevealText";
import { TransitionLink } from "@/components/motion/TransitionLink";
import { ArrowIcon } from "@/components/ui/ArrowIcon";
import { Clip } from "@/components/work/Clip";
import { files, Picture } from "@/components/work/Picture";
import "../work.css";

export const dynamicParams = false;

export function generateStaticParams() {
  return projectSlugs.map((slug) => ({ slug }));
}

export async function generateMetadata({ params }: PageProps<"/work/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const p = getProject(slug);
  if (!p) return {};
  const picture = files(`work-${slug}-wide`);
  // The root layout's title template appends " | Vinul Gajaman".
  return {
    title: p.title,
    description: p.description,
    alternates: { canonical: `/work/${slug}` },
    openGraph: {
      title: `${p.title} | Vinul Gajaman`,
      description: p.description,
      url: `/work/${slug}`,
      ...(picture ? { images: [{ url: picture.src, alt: p.alt ?? p.title }] } : {}),
    },
  };
}

/** Names of middle length fit on one line of a desktop. */
const size = (title: string) => `work-h1${title.length > 22 ? " work-h1--long" : title.length > 12 ? " work-h1--mid" : ""}`;

export default async function CaseStudy({ params }: PageProps<"/work/[slug]">) {
  const { slug } = await params;
  const p = getProject(slug);
  if (!p) notFound();
  const { next } = getNeighbours(slug);
  const { caseStudy: cs } = p;
  const name = `work-${slug}-`;
  const main = files(`${name}wide`);
  const has = (s: Shot) => files(name + s.file);
  const wide = (p.shots ?? []).filter((s) => !s.tall && has(s));
  const tall = (p.shots ?? []).filter((s) => s.tall && has(s));
  const facts = [
    ["Role", cs.role],
    ["Company", p.company],
    ["Year", p.year],
    ["Built with", p.stack.join(", ")],
  ].filter((f): f is [string, string] => Boolean(f[1]));

  return (
    <article className="work-page case section-layer">
      <header className="case-head">
        <p className="case-back">
          <TransitionLink href="/work/" transitionTitle={work.all.title}>
            <ArrowIcon kind="chevron-left" size={16} />
            {work.all.title}
          </TransitionLink>
        </p>
        <RevealText as="h1" mode="chars" trigger="intro" className={size(p.title)}>
          {p.title}
        </RevealText>
        <Reveal trigger="intro" delay={0.35} className="case-lead">
          <p>{cs.summary}</p>
          {p.links && (
            <ul className="case-links">
              {p.links.map((l) => (
                <li key={l.href}>
                  <a href={l.href} target="_blank" rel="noopener noreferrer">
                    {l.label}
                    <ArrowIcon kind="right" size={16} />
                  </a>
                </li>
              ))}
            </ul>
          )}
        </Reveal>
      </header>

      {main && (
        <div className="case-main" data-picture-of={slug}>
          <Picture name={`${name}wide`} alt={p.alt ?? p.title} first />
        </div>
      )}

      <dl className="case-facts">
        {facts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>

      <div className="case-story">
        <Reveal as="p" className="case-over">
          {cs.overview}
        </Reveal>
        {cs.challenge && (
          <Reveal as="p" className="case-hard">
            {cs.challenge}
          </Reveal>
        )}
      </div>

      {cs.results && (
        <ul className="case-results">
          {cs.results.map((r) => (
            <li key={r.label}>
              <RevealText as="p" mode="chars" className="case-number">
                {r.display}
              </RevealText>
              <p>{r.label}</p>
            </li>
          ))}
          {cs.resultsNote && <li className="case-note">{cs.resultsNote}</li>}
        </ul>
      )}

      {p.film && (
        <div className="case-film">
          <Clip src={`/media/${name}film.mp4`} poster={main?.src} label={p.film} />
        </div>
      )}
      {wide.length > 0 && (
        <div className="case-wide">
          {wide.map((s) => (
            <Picture key={s.file} name={name + s.file} alt={s.alt} sizes="(min-width: 810px) 70vw, 100vw" />
          ))}
        </div>
      )}

      <section aria-labelledby="built" className="case-built">
        <h2 id="built">What I built</h2>
        <ul>
          {cs.built.map((b) => (
            <Reveal as="li" key={b} delay={0}>
              {b}
            </Reveal>
          ))}
        </ul>
      </section>

      {tall.length > 0 && (
        <div className="case-tall" style={{ ["--n" as string]: tall.length }}>
          {tall.map((s) => (
            <Picture key={s.file} name={name + s.file} alt={s.alt} ratio={s.tall} />
          ))}
        </div>
      )}

      <TransitionLink href={`/work/${next.slug}/`} transitionTitle={next.title} className="case-next">
        <span className="case-next-label">Next</span>
        <span className={size(next.title)}>{next.title}</span>
        {files(`work-${next.slug}-wide`) && (
          <span className="work-frame" data-picture-of={next.slug}>
            <Picture name={`work-${next.slug}-wide`} alt="" />
          </span>
        )}
      </TransitionLink>
    </article>
  );
}
