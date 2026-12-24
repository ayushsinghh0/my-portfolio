"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FiArrowUpRight, FiRefreshCw } from "react-icons/fi";
import { STROKES } from "@/components/brand-mark";

/*
  The note as a postcard: who it is from and where to write back on the left, a stamp on the right that
  can be shuffled, a few ruled lines for the hello in handwriting, and a strip to sign with a finger or a
  mouse. The card itself is clear glass over the scene. Every stamp is drawn here in SVG; the signature
  goes with the note as a small PNG.
*/

type Status = "idle" | "loading" | "success" | "error";

const W = 60;
const H = 74;

/** the bites a perforated edge takes out of the stamp's paper */
const PERF = (() => {
  const holes: [number, number][] = [];
  const step = 5.4;
  for (let x = step / 2; x < W; x += step) holes.push([x, 0], [x, H]);
  for (let y = step / 2; y < H; y += step) holes.push([0, y], [W, y]);
  return holes;
})();

function Eternal() {
  return (
    <g>
      <rect x="5" y="5" width="50" height="64" fill="#f4ecdd" />
      <g transform="translate(9 14) scale(0.42)" fill="#1b1a1d">
        {STROKES.map((s, i) => (
          <path key={i} d={s.d} />
        ))}
      </g>
      <rect x="38" y="52" width="10" height="10" rx="1.2" fill="#d2402e" transform="rotate(-5 43 57)" />
      <text x="10" y="64" fontSize="5" fill="#8a7f70" fontFamily="var(--font-kalam)">eternal</text>
    </g>
  );
}

function Snowfield() {
  return (
    <g>
      <defs>
        <linearGradient id="pc-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#8fb2e6" />
          <stop offset="1" stopColor="#e4eefb" />
        </linearGradient>
      </defs>
      <rect x="5" y="5" width="50" height="64" fill="url(#pc-sky)" />
      <circle cx="18" cy="20" r="5" fill="#fff6e4" />
      <circle cx="18" cy="20" r="9" fill="#fff6e4" opacity="0.25" />
      <path d="M5 48 17 33l6 6 9-12 11 13 5-4 7 8v25H5z" fill="#f7f9fd" />
      <path d="M17 33l6 6 9-12 4 5-4-1-5 5-4-2-6 4z" fill="#b9c8e3" />
      <path d="M5 58c12-4 30-5 50-2v13H5z" fill="#ffffff" />
      <path d="M14 66v-6M18 66v-7M44 66v-5M47 66v-7" stroke="#9bb0d6" strokeWidth="0.8" />
    </g>
  );
}

function Apricot() {
  const petals = Array.from({ length: 9 }, (_, i) => (i / 9) * 360);
  return (
    <g>
      <rect x="5" y="5" width="50" height="64" fill="#dfe9f7" />
      <path d="M30 40c-1 9 0 17 1 26" stroke="#5e7d6c" strokeWidth="1.4" fill="none" />
      <path d="M31 56c6-5 12-5 15-3-5 4-10 5-15 3z" fill="#6f8f7d" />
      <g transform="translate(30 30)">
        {petals.map((a) => (
          <ellipse key={a} cx="0" cy="-9" rx="5.4" ry="9.5" fill="#f6a56f" opacity="0.92" transform={`rotate(${a})`} />
        ))}
        {petals.map((a) => (
          <ellipse key={`i${a}`} cx="0" cy="-5.5" rx="3.6" ry="6" fill="#e9774a" transform={`rotate(${a + 20})`} />
        ))}
        <circle r="3.6" fill="#f3c34c" />
        <circle r="1.6" fill="#9a6a1e" />
      </g>
    </g>
  );
}

function Butterfly() {
  return (
    <g>
      <rect x="5" y="5" width="50" height="64" fill="#efe7fb" />
      <g transform="translate(30 37)">
        <path d="M0 0C-6-14-20-17-21-8-22 0-10 3 0 0z" fill="#4b7cf0" />
        <path d="M0 0C6-14 20-17 21-8 22 0 10 3 0 0z" fill="#4b7cf0" />
        <path d="M0 1C-5 4-16 6-14 13-12 18-4 12 0 1z" fill="#3459c4" />
        <path d="M0 1C5 4 16 6 14 13 12 18 4 12 0 1z" fill="#3459c4" />
        <path d="M-21-8C-22 0-10 3 0 0M21-8C22 0 10 3 0 0" stroke="#17203f" strokeWidth="1.1" fill="none" />
        <circle cx="-15" cy="-9" r="1.2" fill="#fff" />
        <circle cx="15" cy="-9" r="1.2" fill="#fff" />
        <rect x="-0.9" y="-7" width="1.8" height="17" rx="0.9" fill="#1d1a26" />
        <path d="M0-7c-2-4-4-6-6-6M0-7c2-4 4-6 6-6" stroke="#1d1a26" strokeWidth="0.6" fill="none" />
      </g>
    </g>
  );
}

function Night() {
  return (
    <g>
      <rect x="5" y="5" width="50" height="64" fill="#1d2142" />
      <path d="M38 16a9 9 0 1 0 6 15 7 7 0 1 1-6-15z" fill="#f6e7b8" />
      {[
        [13, 14, 0.9],
        [22, 24, 0.6],
        [16, 36, 0.7],
        [46, 44, 0.6],
        [28, 12, 0.5],
        [40, 52, 0.8],
      ].map(([x, y, r]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff" />
      ))}
      <path d="M5 60c10-5 18-6 27-2 8 3 15 2 23-2v13H5z" fill="#2c3462" />
    </g>
  );
}

const STAMPS = [
  { name: "Eternal", Art: Eternal },
  { name: "Snowfield", Art: Snowfield },
  { name: "Apricot", Art: Apricot },
  { name: "Butterfly", Art: Butterfly },
  { name: "Night", Art: Night },
];

function Stamp({ index }: { index: number }) {
  const id = "pc" + useId().replace(/[^a-zA-Z0-9]/g, "");
  const { Art, name } = STAMPS[index];
  return (
    <svg className="pc-stamp-art" viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`Stamp: ${name}`}>
      <defs>
        <mask id={id} maskUnits="userSpaceOnUse" x="0" y="0" width={W} height={H}>
          <rect width={W} height={H} fill="#fff" />
          {PERF.map(([x, y]) => (
            <circle key={`${x}-${y}`} cx={x} cy={y} r="1.75" fill="#000" />
          ))}
        </mask>
      </defs>
      <g mask={`url(#${id})`}>
        <rect width={W} height={H} fill="#fbf8f2" />
        <Art />
      </g>
    </svg>
  );
}

/** a strip to sign on: smooth strokes that follow the pointer, in the ink of the page */
function SignaturePad({ onChange, resetKey }: { onChange: (data: string | null) => void; resetKey: number }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const drawn = useRef(false);
  const last = useRef<{ x: number; y: number; mx: number; my: number } | null>(null);

  const fit = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const r = c.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = Math.max(1, Math.round(r.width * dpr));
    c.height = Math.max(1, Math.round(r.height * dpr));
    // drawn by the processor: a few pen strokes do not need the graphics chip, and asking for it makes the page
    // wait for whatever that is busy with
    const g = c.getContext("2d", { willReadFrequently: true });
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.lineCap = "round";
    g.lineJoin = "round";
    drawn.current = false;
    onChange(null);
  }, [onChange]);

  useEffect(() => {
    fit();
    const c = canvas.current;
    if (!c) return;
    const ro = new ResizeObserver(() => fit());
    ro.observe(c);
    return () => ro.disconnect();
  }, [fit, resetKey]);

  // where the strip is and the colour of the ink: looked up as the pen comes down, for the whole stroke
  const pen = useRef({ left: 0, top: 0, ink: "" });
  const at = (e: { clientX: number; clientY: number }) => ({ x: e.clientX - pen.current.left, y: e.clientY - pen.current.top });

  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const box = e.currentTarget.getBoundingClientRect();
    pen.current = { left: box.left, top: box.top, ink: getComputedStyle(e.currentTarget).color };
    const p = at(e);
    last.current = { ...p, mx: p.x, my: p.y };
    const g = e.currentTarget.getContext("2d");
    if (!g) return;
    g.fillStyle = pen.current.ink;
    g.beginPath();
    g.arc(p.x, p.y, 0.9, 0, Math.PI * 2);
    g.fill();
  };
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!last.current) return;
    const g = e.currentTarget.getContext("2d");
    if (!g) return;
    // a pen or a quick mouse reports more points than there are frames: all of them, so a fast curve stays round
    const points = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const point of points.length ? points : [e]) line(g, at(point));
  };
  const line = (g: CanvasRenderingContext2D, p: { x: number; y: number }) => {
    const l = last.current;
    if (!l || (p.x === l.x && p.y === l.y)) return;
    const mx = (l.x + p.x) / 2;
    const my = (l.y + p.y) / 2;
    const speed = Math.hypot(p.x - l.x, p.y - l.y);
    g.strokeStyle = pen.current.ink;
    // a little thinner the faster the pen moves, as ink does
    g.lineWidth = Math.max(1.1, 2.4 - speed * 0.06);
    g.beginPath();
    g.moveTo(l.mx, l.my);
    g.quadraticCurveTo(l.x, l.y, mx, my);
    g.stroke();
    last.current = { x: p.x, y: p.y, mx, my };
    drawn.current = true;
  };
  const up = () => {
    if (!last.current) return;
    last.current = null;
    if (drawn.current && canvas.current) onChange(canvas.current.toDataURL("image/png"));
  };

  return (
    <canvas
      ref={canvas}
      className="pc-sign-pad"
      data-own-touch
      aria-label="Signature: draw here"
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      onPointerLeave={up}
    />
  );
}

export function Postcard() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState("");
  const [stamp, setStamp] = useState(0);
  const [turn, setTurn] = useState(0);
  const [signature, setSignature] = useState<string | null>(null);
  const [signKey, setSignKey] = useState(0);
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState("");
  const note = useRef<HTMLTextAreaElement | null>(null);

  // the hello grows with what is written, so the card never shows a scrollbar
  useEffect(() => {
    const t = note.current;
    if (!t) return;
    t.style.height = "auto";
    t.style.height = `${t.scrollHeight}px`;
  }, [message]);

  const shuffle = () => {
    setStamp((s) => (s + 1 + Math.floor(Math.random() * (STAMPS.length - 1))) % STAMPS.length);
    setTurn((t) => t + 1);
  };

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("loading");
    setError("");
    try {
      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, email, company: "", message, signature, stamp: STAMPS[stamp].name }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to send message");
      setStatus("success");
      setName("");
      setEmail("");
      setMessage("");
      setSignature(null);
      setSignKey((k) => k + 1);
    } catch (err: unknown) {
      setStatus("error");
      setError(err instanceof Error ? err.message : "Something went wrong. Please try again.");
    }
  };

  const busy = status === "loading";

  return (
    <form className="pc jt-reveal" onSubmit={send} data-sent={status === "success" ? "" : undefined}>
      <div className="pc-top">
        <div className="pc-from">
          <label className="pc-line">
            <span className="pc-label">From</span>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="your name" required autoComplete="off" disabled={busy} />
          </label>
          <label className="pc-line">
            <span className="pc-label">Reply to</span>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required autoComplete="email" disabled={busy} />
          </label>
        </div>
        <div className="pc-stamp">
          <div className="pc-stamp-frame" key={turn} data-turn={turn % 2 ? "a" : "b"}>
            <Stamp index={stamp} />
          </div>
          <svg className="pc-postmark" viewBox="0 0 84 52" aria-hidden>
            <circle cx="26" cy="26" r="19" />
            <circle cx="26" cy="26" r="14.5" />
            <text x="26" y="24" textAnchor="middle">NOIDA</text>
            <text x="26" y="32" textAnchor="middle">2026</text>
            <path d="M48 16c6-3 10 3 16 0s10 3 16 0M48 26c6-3 10 3 16 0s10 3 16 0M48 36c6-3 10 3 16 0s10 3 16 0" />
          </svg>
          <button type="button" className="pc-shuffle" onClick={shuffle}>
            <FiRefreshCw aria-hidden />
            Shuffle
          </button>
        </div>
      </div>

      <label className="pc-note">
        <span className="sr-only">Your message</span>
        <textarea
          ref={note}
          rows={4}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Write a little hello…"
          required
          disabled={busy}
        />
      </label>

      <div className="pc-foot">
        <div className="pc-sign">
          <span className="pc-label">Signature</span>
          <SignaturePad key={signKey} resetKey={signKey} onChange={setSignature} />
          {signature ? (
            <button type="button" className="pc-clear" onClick={() => setSignKey((k) => k + 1)}>
              clear
            </button>
          ) : (
            <span className="pc-sign-hint" aria-hidden>
              sign here
            </span>
          )}
        </div>
        <button type="submit" className="pc-send" disabled={busy}>
          {busy ? <span className="ct-spin" aria-hidden /> : <FiArrowUpRight aria-hidden />}
          {busy ? "Sending…" : "Send"}
        </button>
      </div>

      {status === "success" ? (
        <p className="pc-status" data-ok="" role="status">
          Posted. I will write back soon.
        </p>
      ) : null}
      {status === "error" ? (
        <p className="pc-status" role="alert">
          {error}
        </p>
      ) : null}
      {status === "success" ? (
        <span className="pc-sent" aria-hidden>
          sent
        </span>
      ) : null}
    </form>
  );
}
