"use client";

/** The contact form without its looks: checks, sends (POST to NEXT_PUBLIC_FORM_ENDPOINT, else the visitor's mail program) and says how it went. */
import { useState, type FormEvent } from "react";
import type { SubmitState } from "@/components/ui/SubmitButton";
import { contact, mailto, site } from "@/content/site";

export type FieldName = keyof typeof contact.fields;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** `onSent`: the message is on its way; `values` as they were written. */
export function useContactForm(onSent?: (form: HTMLFormElement) => void) {
  const [state, setState] = useState<SubmitState>("idle");
  const [status, setStatus] = useState("");
  const [errors, setErrors] = useState<Partial<Record<FieldName, string>>>({});

  const onSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    const data = new FormData(form);
    if (String(data.get("company_website") ?? "")) return; // honeypot
    const values = {
      firstName: String(data.get("firstName") ?? "").trim(),
      lastName: String(data.get("lastName") ?? "").trim(),
      email: String(data.get("email") ?? "").trim(),
      message: String(data.get("message") ?? "").trim(),
    };
    const next: Partial<Record<FieldName, string>> = {};
    if (!values.firstName) next.firstName = "Please enter your first name.";
    if (!values.lastName) next.lastName = "Please enter your last name.";
    if (!EMAIL_RE.test(values.email)) next.email = "Please enter a valid email address.";
    if (!values.message) next.message = "Please write a short message.";
    setErrors(next);
    const firstInvalid = Object.keys(next)[0];
    if (firstInvalid) {
      setStatus("Please check the highlighted fields.");
      form.querySelector<HTMLElement>(`[name="${firstInvalid}"]`)?.focus();
      return;
    }

    const name = `${values.firstName} ${values.lastName}`;
    if (!contact.endpoint) {
      const subject = encodeURIComponent(`Portfolio enquiry from ${name}`);
      const body = encodeURIComponent(`${values.message}\n\n${name}\n${values.email}`);
      window.open(`${mailto}?subject=${subject}&body=${body}`, "_self");
      setState("success");
      setStatus("Your email app should open with the message ready to send.");
      onSent?.(form);
      return;
    }
    setState("loading");
    setStatus("Sending…");
    try {
      const res = await fetch(contact.endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json", Accept: "application/json" },
        body: JSON.stringify({ name, ...values }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setState("success");
      setStatus("Thanks, your message was sent. I'll reply by email.");
      onSent?.(form);
      form.reset();
    } catch {
      setState("error");
      setStatus(`Something went wrong. Please try again or email ${site.email}.`);
    }
  };

  /** Something is written: what was wrong there is no longer said, and after a message there may be another. */
  const onInput = (e: FormEvent<HTMLFormElement>) => {
    const { name } = e.target as HTMLInputElement;
    if (!(name in errors) && state !== "success") return;
    const rest = { ...errors };
    delete rest[name as FieldName];
    setErrors(rest);
    if (state === "success") setState("idle");
    if (!Object.keys(rest).length) setStatus("");
  };

  return { state, status, errors, onSubmit, onInput };
}
