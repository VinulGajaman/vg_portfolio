"use client";

/**
 * The end of the page, a circle (three/studio/studio.ts): the form on the clapperboard of a film studio, the footer as the credits of a film, and then the picture
 * the page begins with, so that it goes on from the top. Or as it was (`?contact=sea`): the form over the evening sea.
 */
import { useEffect, useSyncExternalStore } from "react";
import Contact from "@/components/sections/Contact";
import { TransitionLink } from "@/components/motion/TransitionLink";
import { RollText } from "@/components/motion/RollText";
import { LiveClock } from "@/components/ui/LiveClock";
import { circle, LETTER } from "@/lib/circle";
import { useContactForm, type FieldName } from "@/lib/contact-form";
import { useReducedMotion } from "@/lib/hooks";
import { carCredit } from "@/content/process";
import { contact, footer, mailto, navLinks, site } from "@/content/site";
import { contactScene } from "@/three/contact-scene";
import { Letters } from "./Stage";

const still = () => () => undefined;

export function Ending() {
  const scene = useSyncExternalStore(still, contactScene, () => "studio" as const);
  const reduce = useReducedMotion();
  return scene === "sea" || reduce ? <Contact overlay /> : <Evening />;
}

/** How many screens there are before the credits; while which of them the form stands there, and while which its title is written; where a link to it lands. */
const PLAN = { form: 8.8, beat: "6.75,8.78,0.08", fill: "6.98,7.4", land: 6.75 };
/** How long the way back to the beginning is. */
const BACK = 2.9;

function Line({ name, error, area }: { name: FieldName; error?: string; area?: boolean }) {
  const f = contact.fields[name];
  const id = `contact-${name}`;
  const common = {
    id,
    name,
    placeholder: f.placeholder,
    autoComplete: f.autoComplete,
    required: true,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : undefined,
  } as const;
  return (
    <div className={`dusk-line dusk-line--${name}`}>
      <label htmlFor={id}>{f.label}</label>
      {area ? <textarea {...common} rows={2} data-lenis-prevent="" /> : <input {...common} type={name === "email" ? "email" : "text"} />}
      <span aria-hidden className="dusk-rule" />
      {error && (
        <p id={`${id}-error`} className="dusk-error">
          {error}
        </p>
      )}
    </div>
  );
}

const TITLE = contact.title.replace(/\S+/g, (w, at) => (at === 0 ? w[0] + w.slice(1).toLowerCase() : w.toLowerCase()));

function Evening() {
  useEffect(() => {
    circle.on = true;
    document.documentElement.classList.add("circle");
    return () => {
      circle.on = false;
      document.documentElement.classList.remove("circle");
    };
  }, []);
  // The board is shut the moment the message goes.
  const { state, status, errors, onSubmit, onInput } = useContactForm((form) => {
    const r = form.querySelector("button")!.getBoundingClientRect();
    window.dispatchEvent(new CustomEvent(LETTER, { detail: { x: (r.left + Math.min(r.width / 2, 40)) / window.innerWidth, y: (r.top + r.height / 2) / window.innerHeight } }));
  });
  const done = state === "success";
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: footer.emailLabel, value: <a href={mailto}><RollText>{site.email}</RollText></a> },
    { label: footer.phoneLabel, value: <a href={site.phoneHref}><RollText>{site.phone}</RollText></a> },
    {
      label: footer.columns.social.label,
      value: Object.values(site.socials).map((s) => (
        <a key={s.href} href={s.href} target="_blank" rel="noopener noreferrer">
          <RollText>{s.label}</RollText>
        </a>
      )),
    },
    {
      label: footer.columns.location.label,
      value: (
        <>
          <span>{site.location}</span>
          <LiveClock tz={site.timeZone} />
        </>
      ),
    },
    {
      label: footer.columns.menu.label,
      value: navLinks.filter((l) => l.anchor !== "contact").map((l) => (
        <TransitionLink key={l.anchor} href={`/#${l.anchor}`}>
          <RollText>{l.label}</RollText>
        </TransitionLink>
      )),
    },
  ];

  return (
    <section id="contact" aria-labelledby="contact-title" className="journey-section dusk slate">
      {/* Where a link to this section lands: when the form stands there. */}
      <span data-land="" aria-hidden className="absolute left-0" style={{ top: `calc(${PLAN.land * 100}svh + 96px)` }} />
      <div style={{ height: `${PLAN.form * 100}svh` }}>
        <div className="journey-stage">
          <div data-beat="" data-screens={PLAN.beat} data-still="" className="journey-beat dusk-form">
            <div className="dusk-in" data-sheet="" data-fill={PLAN.fill} data-state={done ? "sent" : "open"}>
              <h2 id="contact-title" className="journey-title">
                <Letters text={TITLE} />
              </h2>
              <p className="dusk-sub">{contact.subline}</p>
              <form noValidate onSubmit={onSubmit} onInput={onInput}>
                <Line name="firstName" error={errors.firstName} />
                <Line name="lastName" error={errors.lastName} />
                <Line name="email" error={errors.email} />
                <Line name="message" error={errors.message} area />
                <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
                  <label htmlFor="contact-company">Company website</label>
                  <input id="contact-company" name="company_website" type="text" tabIndex={-1} autoComplete="off" />
                </div>
                <div className="dusk-send">
                  <button type="submit" disabled={state === "loading"} aria-busy={state === "loading" || undefined}>
                    <span aria-hidden className="slate-clap" />
                    <span>{done ? contact.success : contact.submit}</span>
                  </button>
                  <p role="status" aria-live="polite">
                    {status}
                  </p>
                </div>
              </form>
            </div>
          </div>
        </div>
      </div>
      <footer data-credits="" className="credits">
        <p className="credits-line">{footer.line}</p>
        <dl>
          {rows.map((r) => (
            <div key={r.label}>
              <dt>{r.label}</dt>
              <dd>{r.value}</dd>
            </div>
          ))}
        </dl>
        <p className="credits-small">
          <a href={carCredit.href} target="_blank" rel="noopener noreferrer">
            {carCredit.text}
          </a>
          <span>{footer.copyright}</span>
        </p>
      </footer>
      <div data-tail="" aria-hidden style={{ height: `${BACK * 100}svh` }} />
    </section>
  );
}
