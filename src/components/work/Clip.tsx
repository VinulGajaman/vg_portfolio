"use client";

/** A short silent film. It is loaded and runs only while somebody can see it. */
import { useEffect, useRef } from "react";
import { prefersReducedMotion } from "@/lib/hooks";

export function Clip({ src, poster, label }: { src: string; poster?: string; label: string }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || prefersReducedMotion()) return;
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? void el.play().catch(() => undefined) : el.pause()), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <video ref={ref} src={src} poster={poster} muted loop playsInline preload="none" width={1280} height={720} aria-label={label} className="work-img" />;
}
