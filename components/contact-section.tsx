"use client";

import { useEffect, useRef, useState } from "react";
import { FiArrowUp, FiCheck, FiCopy, FiMail } from "react-icons/fi";
import { profile, socialLinks } from "@/data/portfolio";
import { Heading } from "@/components/ui/jt-type";
import { useReveal } from "@/components/ui/use-reveal";

/*
  Contact, in the site's quiet type. The address sits on one tile with a copy button (and with a keyboard,
  "E" copies it, a note in handwriting says so); the profiles are small rounded squares beside an "available"
  pill; the form is plain fields with their labels above them, 16px so a phone does not zoom into them.
*/

const fields = [
  { id: "name", label: "Name", type: "text", placeholder: "Your name", required: true, auto: "name" },
  { id: "email", label: "Email", type: "email", placeholder: "you@example.com", required: true, auto: "email" },
  { id: "company", label: "Company", type: "text", placeholder: "Optional", required: false, auto: "organization" },
] as const;

export function ContactSection() {
  const ref = useRef<HTMLElement | null>(null);
  useReveal(ref);

  const [formData, setFormData] = useState({ name: "", email: "", company: "", message: "" });
  const [status, setStatus] = useState<"idle" | "loading" | "success" | "error">("idle");
  const [errorMessage, setErrorMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(0);

  const copyEmail = async () => {
    try {
      await navigator.clipboard.writeText(profile.email);
    } catch {
      return;
    }
    setCopied(true);
    window.clearTimeout(copyTimer.current);
    copyTimer.current = window.setTimeout(() => setCopied(false), 1800);
  };

  // with a keyboard, E copies the address (never while typing in a field)
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key.toLowerCase() !== "e" || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
      const el = event.target as HTMLElement | null;
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return;
      void copyEmail();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.clearTimeout(copyTimer.current);
    };
  }, []);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setFormData((prev) => ({ ...prev, [e.target.id]: e.target.value }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("loading");
    setErrorMessage("");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send message");
      setStatus("success");
      setFormData({ name: "", email: "", company: "", message: "" });
    } catch (err: unknown) {
      console.error(err);
      setStatus("error");
      setErrorMessage(err instanceof Error ? err.message : "An unexpected error occurred.");
    }
  };

  return (
    <section id="contact" ref={ref} className="ct jt-sheet mx-auto w-full max-w-[36rem]">
      <Heading as="h2" muted="Get in" hand="touch" />
      <p className="jt-body jt-reveal">
        Open to <b>backend and full-stack roles</b>. Write to me directly, or leave a note below and I will get back
        to you.
      </p>

      <div className="ct-mail jt-reveal">
        <span className="ct-mail-ico" aria-hidden>
          <FiMail />
        </span>
        <a href={`mailto:${profile.email}`} className="ct-mail-addr">
          <small>Email</small>
          <b>{profile.email}</b>
        </a>
        <button type="button" className="ct-copy" onClick={copyEmail} aria-label={copied ? "Email copied" : "Copy email address"}>
          {copied ? <FiCheck aria-hidden /> : <FiCopy aria-hidden />}
          <span>{copied ? "Copied" : "Copy"}</span>
        </button>
        <span className="ct-hint" aria-hidden>
          <svg viewBox="0 0 40 28" fill="none">
            <path d="M36 4C28 3 15 6 9 18" />
            <path d="M5.5 12.5 8.6 19.4l6.8-2.6" />
          </svg>
          {copied ? "copied!" : "press E to copy"}
        </span>
      </div>

      <div className="ct-social jt-reveal">
        {socialLinks.map((link) => (
          <a key={link.label} href={link.href} target="_blank" rel="noopener noreferrer" className="ct-icon" aria-label={link.label} title={link.label}>
            <link.icon aria-hidden />
          </a>
        ))}
        <span className="ct-avail">
          <span className="exp-dot" aria-hidden />
          Available for work
        </span>
      </div>

      <Heading muted="Leave a" hand="note" />
      <form onSubmit={handleSubmit} className="ct-form jt-reveal">
        {fields.map((field) => (
          <label key={field.id} className={`ct-field ct-field-${field.id}`} htmlFor={field.id}>
            <span>{field.label}</span>
            <input
              id={field.id}
              type={field.type}
              placeholder={field.placeholder}
              required={field.required}
              autoComplete={field.auto}
              value={formData[field.id]}
              onChange={handleChange}
              disabled={status === "loading"}
            />
          </label>
        ))}
        <label className="ct-field ct-field-message" htmlFor="message">
          <span>Message</span>
          <textarea
            id="message"
            rows={4}
            placeholder="Tell me about the role or the project…"
            required
            value={formData.message}
            onChange={handleChange}
            disabled={status === "loading"}
          />
        </label>

        <div className="ct-submit-row">
          <button type="submit" disabled={status === "loading"} className="ct-submit">
            {status === "loading" ? <span className="ct-spin" aria-hidden /> : <FiArrowUp aria-hidden />}
            {status === "loading" ? "Sending…" : "Send message"}
          </button>
          {status === "success" ? (
            <p className="ct-status" data-ok="" role="status">
              Sent. I will write back soon.
            </p>
          ) : null}
          {status === "error" ? (
            <p className="ct-status" role="alert">
              {errorMessage}
            </p>
          ) : null}
        </div>
      </form>
    </section>
  );
}
