/** All work: every project, the ones with pictures first. */
import type { Metadata } from "next";
import { RevealText } from "@/components/motion/RevealText";
import { files, Picture } from "@/components/work/Picture";
import { Works } from "@/components/work/Works";
import { projects, work } from "@/content/projects";
import "./work.css";

export const metadata: Metadata = {
  title: "All Work",
  description: "Every project: apps, websites, a browser game, real-time backends, IoT, cloud platforms and AI.",
  alternates: { canonical: "/work" },
};

export default function AllWork() {
  const items = projects.map((p, i) => ({
    slug: p.slug,
    title: p.title,
    kind: p.kind,
    year: p.year,
    description: p.description,
    picture: files(`work-${p.slug}-wide`) ? <Picture name={`work-${p.slug}-wide`} alt={p.alt ?? p.title} first={i === 0} sizes="(min-width: 810px) 60vw, 100vw" /> : null,
  }));
  return (
    <section className="work-page section-layer" aria-labelledby="all-work">
      <Works
        items={items}
        words={work.all}
        title={
          <RevealText as="h1" id="all-work" mode="chars" trigger="intro" className="work-h1">
            {work.all.title}
          </RevealText>
        }
      />
    </section>
  );
}
