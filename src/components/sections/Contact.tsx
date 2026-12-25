"use client";

/**
 * Contact `#contact` (DESIGN.md §3.11, portvio CTA). Photo container enters on a 7° slanted
 * clip-path that straightens (U12) with a scrubbed background zoom (U11); right-aligned glass
 * card with the form. Static export: POST JSON to NEXT_PUBLIC_FORM_ENDPOINT, else mailto.
 */
import { useEffect, useRef, useState } from "react";
import { Reveal } from "@/components/motion/Reveal";
import { RevealText } from "@/components/motion/RevealText";
import { ScrollZoom } from "@/components/motion/ScrollZoom";
import { RollText } from "@/components/motion/RollText";
import { SlotSwap } from "@/components/motion/SlotSwap";
import { Eyebrow } from "@/components/ui/Eyebrow";
import { MediaSlot } from "@/components/ui/MediaSlot";
import { useMediaMap } from "@/components/providers/MediaProvider";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { gsap, onceInView, useMotion } from "@/lib/gsap";
import { isPlus, SCRUB, SPRING_SAMPLES } from "@/lib/motion-tokens";
import { contact, mailto, site } from "@/content/site";
import { useContactForm, type FieldName } from "@/lib/contact-form";
import { cn } from "@/lib/cn";

const inputClass =
  "type-input h-[54px] w-full rounded-sm border border-white/30 bg-white/10 p-4 text-ink placeholder:text-white/65 transition-colors duration-200 focus:border-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent aria-[invalid=true]:border-error";

function Field({
  name,
  error,
  textarea,
  className,
}: {
  name: FieldName;
  error?: string;
  textarea?: boolean;
  className?: string;
}) {
  const f = contact.fields[name];
  const id = `contact-${name}`;
  const errId = `${id}-error`;
  const common = {
    id,
    name,
    placeholder: f.placeholder,
    autoComplete: f.autoComplete,
    required: true,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? errId : undefined,
  } as const;
  return (
    <div data-field="" className={cn("flex flex-col gap-2", className)}>
      <label htmlFor={id} className="text-[16px] font-medium leading-[1.4] text-ink">
        {f.label}
      </label>
      {textarea ? (
        <textarea {...common} rows={4} className={cn(inputClass, "h-auto resize-y")} />
      ) : (
        <input {...common} type={name === "email" ? "email" : "text"} className={inputClass} />
      )}
      {error && (
        <p id={errId} className="type-small text-error">
          {error}
        </p>
      )}
    </div>
  );
}

function CopyEmail() {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const t = window.setTimeout(() => setCopied(false), 2000);
    return () => window.clearTimeout(t);
  }, [copied]);
  return (
    <button
      type="button"
      data-cursor="copy"
      aria-label={copied ? "Email address copied" : `Copy email address ${site.email}`}
      onClick={() => {
        void navigator.clipboard?.writeText(site.email).then(
          () => setCopied(true),
          () => window.open(mailto, "_self"),
        );
      }}
      className="type-body text-ink"
    >
      <SlotSwap a={<RollText>{site.email}</RollText>} b={<span>Copied</span>} active={copied} />
    </button>
  );
}

/** `overlay`: transparent, over the 3D journey, with the form on the right. */
export default function Contact({ overlay = false }: { overlay?: boolean }) {
  const sectionRef = useRef<HTMLElement>(null);
  // The photo background (and its slanted entry) only while the photo exists; until then the
  // section sits on the same plain canvas as every other section, with the card centred.
  const media = useMediaMap();
  const hasBg = Boolean(media["contact-bg"]);
  const hasBgMobile = Boolean(media["contact-bg-mobile"]);
  const photo = !overlay && (hasBg || hasBgMobile);
  const clipRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const { state, status, errors, onSubmit, onInput } = useContactForm();

  useMotion(
    ({ reduce }) => {
      const section = sectionRef.current;
      const clip = clipRef.current;
      const card = cardRef.current;
      if (!section || !clip || !card || reduce) return;
      // U12: slanted entry (left high, right low) that straightens.
      if (isPlus && photo) {
        gsap.fromTo(
          clip,
          { clipPath: "polygon(0% 0%, 100% 12.28vw, 100% 100%, 0% 100%)" },
          {
            clipPath: "polygon(0% 0%, 100% 0vw, 100% 100%, 0% 100%)",
            ease: "none",
            scrollTrigger: { trigger: section, start: "top bottom", end: "top 30%", scrub: SCRUB, invalidateOnRefresh: true },
          },
        );
      }
      // Fields stagger in after the card reveal.
      const fields = card.querySelectorAll<HTMLElement>("[data-field]");
      const t = gsap.fromTo(
        fields,
        { y: 16, autoAlpha: 0 },
        {
          y: 0,
          autoAlpha: 1,
          duration: SPRING_SAMPLES.springUI.duration,
          ease: "springUI",
          stagger: 0.06,
          delay: 0.5,
          paused: true,
          clearProps: "transform",
        },
      );
      onceInView(card, () => t.play(), { settle: () => t.progress(1), reset: () => t.pause(0) });
    },
    { scope: sectionRef, dependencies: [photo] },
  );

  return (
    <section
      ref={sectionRef}
      id="contact"
      aria-labelledby="contact-title"
      className={overlay ? "journey-section journey-contact" : "section-layer pb-20 md:pb-[100px] lg:pb-[140px]"}
    >
      <div
        ref={clipRef}
        className={cn(
          "relative mx-auto max-w-[1440px] overflow-hidden px-[var(--gutter)] pb-[50px]",
          photo ? "pt-[300px] lg:min-h-[100svh] lg:pt-[380px]" : overlay ? "pt-[46svh] md:pt-[90px]" : "pt-[60px] md:pt-[100px]",
        )}
      >
        {/* Background: full-bleed on tablet / desktop; 4:5 on top on phone */}
        {photo && hasBg && (
          <ScrollZoom from={1.18} parallax className="absolute inset-0 hidden md:block">
            <MediaSlot id="contact-bg" fill sizes="100vw" />
          </ScrollZoom>
        )}
        {photo && hasBgMobile && (
          <ScrollZoom from={1.18} parallax className="absolute inset-x-0 top-0 aspect-[4/5] md:hidden">
            <MediaSlot id="contact-bg-mobile" fill sizes="100vw" />
          </ScrollZoom>
        )}

        <Reveal
          variant="card"
          delay={0.2}
          data-land=""
          className={cn("relative w-full md:w-[70%] lg:w-[600px]", photo || overlay ? "ml-auto" : "mx-auto")}
        >
          <div
            ref={cardRef}
            className="border-overlay-glass edge-light flex flex-col gap-[30px] rounded-[20px] p-6 md:p-10"
            style={{
              background: "rgba(18,16,16,.38)",
              backdropFilter: "blur(20px) saturate(140%)",
              WebkitBackdropFilter: "blur(20px) saturate(140%)",
            }}
          >
            <div className="flex flex-col gap-4">
              <Eyebrow>{contact.eyebrow}</Eyebrow>
              <RevealText as="h2" id="contact-title" mode="chars" stagger={0.02} className="type-statement text-ink">
                {contact.title}
              </RevealText>
              <p className="type-body text-white/80">{contact.subline}</p>
            </div>

            <form noValidate onSubmit={onSubmit} onInput={onInput} className="flex flex-col gap-5">
              <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
                <Field name="firstName" error={errors.firstName} />
                <Field name="lastName" error={errors.lastName} />
              </div>
              <Field name="email" error={errors.email} />
              <Field name="message" error={errors.message} textarea />
              {/* Honeypot: hidden from people and assistive tech */}
              <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                <label htmlFor="contact-company">Company website</label>
                <input id="contact-company" name="company_website" type="text" tabIndex={-1} autoComplete="off" />
              </div>
              <div data-field="">
                <SubmitButton state={state} successLabel={contact.success}>
                  {contact.submit}
                </SubmitButton>
              </div>
              <p role="status" aria-live="polite" className="type-small min-h-[1.4em] text-white/80">
                {status}
              </p>
            </form>

            <ul className="flex flex-wrap gap-x-6 gap-y-3">
              <li>
                <CopyEmail />
              </li>
              <li>
                <a href={site.phoneHref} className="type-body text-ink">
                  <RollText>{site.phone}</RollText>
                </a>
              </li>
              {[site.socials.linkedin, site.socials.github].map((s) => (
                <li key={s.label}>
                  <a href={s.href} target="_blank" rel="noopener noreferrer" className="type-body text-ink">
                    <RollText>{s.label}</RollText>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </Reveal>
      </div>
    </section>
  );
}
