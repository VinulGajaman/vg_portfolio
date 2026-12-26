/** A picture of a project, whole, in the size that is needed. Files: see src/content/projects.ts. */
import { existsSync } from "node:fs";
import path from "node:path";
import { cn } from "@/lib/cn";

/** What there is in /public/media under this name: the picture and, if there is one, the same at half the size. */
export function files(name: string) {
  const at = (n: string) => existsSync(path.join(process.cwd(), "public", "media", n));
  const src = [".avif", ".webp", ".jpg", ".jpeg", ".png"].map((e) => `${name}${e}`).find(at);
  if (!src) return null;
  const small = `${name}-s.webp`;
  return { src: `/media/${src}`, small: at(small) ? `/media/${small}` : undefined };
}

export type PictureProps = {
  name: string;
  alt: string;
  /** Width / height. */
  ratio?: number;
  sizes?: string;
  first?: boolean;
  className?: string;
};

export function Picture({ name, alt, ratio = 16 / 9, sizes = "100vw", first, className }: PictureProps) {
  const f = files(name);
  if (!f) return null;
  const w = ratio > 1 ? 1920 : 780;
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static export, images unoptimized
    <img
      src={f.src}
      srcSet={f.small ? `${f.small} ${w / 2}w, ${f.src} ${w}w` : undefined}
      sizes={f.small ? sizes : undefined}
      width={w}
      height={Math.round(w / ratio)}
      alt={alt}
      loading={first ? "eager" : "lazy"}
      fetchPriority={first ? "high" : undefined}
      decoding="async"
      draggable={false}
      className={cn("work-img", className)}
    />
  );
}
