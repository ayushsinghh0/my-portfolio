import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { CSSProperties, ReactNode } from "react";
import type { IconType } from "react-icons";
import { FiArrowLeft, FiArrowUpRight, FiExternalLink, FiGithub } from "react-icons/fi";
import {
  SiApachekafka,
  SiDocker,
  SiGooglegemini,
  SiNextdotjs,
  SiNodedotjs,
  SiPostgresql,
  SiRazorpay,
  SiReact,
  SiRedis,
  SiSocketdotio,
  SiTypescript,
} from "react-icons/si";
import { projects, type Project } from "@/data/portfolio";
import { PageTitle } from "@/components/page-title";
import { SiteShell } from "@/components/site-shell";
import { Reveal } from "@/components/projects/reveal";
import { tintFor } from "@/components/projects/palette";
import { JsonLd } from "@/components/json-ld";
import { metaFor, projectData } from "@/lib/site";
import "@/components/projects.css";

type ProjectDetailPageProps = {
  params: Promise<{ slug: string }>;
};

const techIcons: Record<string, IconType> = {
  "Next.js": SiNextdotjs,
  React: SiReact,
  TypeScript: SiTypescript,
  PostgreSQL: SiPostgresql,
  Redis: SiRedis,
  Kafka: SiApachekafka,
  Razorpay: SiRazorpay,
  "Gemini AI": SiGooglegemini,
  "Node.js": SiNodedotjs,
  Docker: SiDocker,
  WebSocket: SiSocketdotio,
};

// any other address is the site's own "not found" page, whole, and not an empty one the browser has to fill in
export const dynamicParams = false;

export function generateStaticParams() {
  return projects.map((project) => ({ slug: project.slug }));
}

export async function generateMetadata({ params }: ProjectDetailPageProps) {
  const { slug } = await params;
  const project = projects.find((item) => item.slug === slug);
  if (!project) return {};
  return metaFor({ path: `/projects/${slug}`, title: project.cardTitle ?? project.title, description: project.stackDescription ?? project.description });
}

const two = (value: number) => String(value).padStart(2, "0");
const isLink = (url?: string) => Boolean(url && url !== "#");

/** A phrase with a pen line that draws itself under it; `hand` also writes the phrase in script. */
function Ink({ children, hand = false, wide = false }: { children: ReactNode; hand?: boolean; wide?: boolean }) {
  return (
    <span className={`pd-ink${hand ? " pd-hand" : ""}`}>
      {children}
      {wide ? (
        <svg className="pd-ink-line" viewBox="0 0 320 14" aria-hidden focusable="false">
          <path d="M3 8.6C41 4.6 93 3 151 4.1c58 1.1 111 2.7 166 1.2" pathLength={1} />
          <path d="M118 11.7c52-1.7 105-2 171-.8" pathLength={1} />
        </svg>
      ) : (
        <svg className="pd-ink-line" viewBox="0 0 120 14" aria-hidden focusable="false">
          <path d="M2.5 8.6C21 5.4 43.5 3.6 66 3.5c17.6-.1 35 .9 51.5 2.2" pathLength={1} />
          <path d="M40 11.8c16.6-1.8 36.6-2.4 60.5-1.5" pathLength={1} />
        </svg>
      )}
    </span>
  );
}

/** A section heading: a few plain words, then one written by hand. */
function Heading({ plain, hand }: { plain: string; hand: string }) {
  return (
    <h2 className="pd-h">
      {plain}{" "}
      <Ink hand>{hand}</Ink>
    </h2>
  );
}

/** The first two words of a line, for the small card that shows beside a row. */
function shortLabel(line: string) {
  return (line.match(/[A-Za-z0-9][\w.-]*/g) ?? []).slice(0, 2).join(" ");
}

/** The small tilted card that appears beside the row under the pointer. */
function Peek({ project, tint, label, note }: { project: Project; tint: string; label: string; note: string }) {
  return (
    <span className="pd-peek" aria-hidden style={{ "--c": tint } as CSSProperties}>
      {project.logoPath ? (
        <span className="pd-peek-logo">
          <Image src={project.logoPath} alt="" fill sizes="48px" unoptimized />
        </span>
      ) : null}
      <span className="pd-peek-label">{label}</span>
      <span className="pd-peek-note">{note}</span>
    </span>
  );
}

export default async function ProjectDetailPage({ params }: ProjectDetailPageProps) {
  const { slug } = await params;
  const index = projects.findIndex((item) => item.slug === slug);
  const project = projects[index];

  if (!project) {
    notFound();
  }

  const tint = tintFor(index);
  const [titleHead, ...titleRest] = project.title.split(" - ");
  const tagline = titleRest.join(" - ");
  const name = tagline ? titleHead : project.cardTitle ?? project.title;

  // the pitch is one line; what comes before its "with" is the phrase that gets the pen line
  const pitch = project.stackDescription ?? project.description;
  const cut = pitch.indexOf(" with ");
  const pitchKey = cut > 0 ? pitch.slice(0, cut) : "";
  const pitchRest = cut > 0 ? pitch.slice(cut) : pitch;

  const why = project.caseStudySections[0]?.points[0];
  const steps = project.keyFeatures ?? [];
  const others = projects
    .map((item, itemIndex) => ({ item, itemIndex }))
    .filter(({ item }) => item.slug !== project.slug);

  const facts: { label: string; value: ReactNode }[] = [];
  if (project.launchedYear) facts.push({ label: "Year", value: project.launchedYear });
  if (project.traction) facts.push({ label: "In short", value: project.traction });
  facts.push({ label: "Core stack", value: project.tech.slice(0, 3).join(", ") });
  facts.push({
    label: "Source",
    value: (
      <a href={project.githubUrl} target="_blank" rel="noopener noreferrer" className="pd-fact-link">
        GitHub
        <FiArrowUpRight aria-hidden />
      </a>
    ),
  });

  const rise = (delay: number, distance = 16) =>
    ({ "--rise": `${distance}px`, "--rise-delay": `${delay}s` }) as CSSProperties;

  return (
    <SiteShell>
      <PageTitle subtitle="Software Engineer" />

      <article key={project.slug} className="pd" style={{ "--c": tint } as CSSProperties}>
        <Reveal />
        <JsonLd data={projectData(project.slug)} />

        <nav className="pd-nav rise" style={rise(0.1, 10)} aria-label="Projects">
          <Link prefetch={false} href="/projects" className="pd-back">
            <span className="pd-back-arrow" aria-hidden>
              <FiArrowLeft />
            </span>
            <span>All projects</span>
          </Link>
          <span className="pd-count">
            {two(index + 1)} <i>/</i> {two(projects.length)}
          </span>
        </nav>

        <header className="pd-hero">
          <div className="pd-id rise" style={rise(0.16)}>
            {project.logoPath ? (
              <span className="pd-logo">
                <Image src={project.logoPath} alt="" fill sizes="64px" priority unoptimized />
              </span>
            ) : null}
            <span className="pd-eyebrow">
              Project {two(index + 1)}
              {project.launchedYear ? ` · ${project.launchedYear}` : ""}
            </span>
          </div>

          <h1 className="pd-title rise" style={rise(0.22)}>
            {name}
            {tagline ? <span className="pd-tagline">{tagline}</span> : null}
          </h1>

          <p className="pd-pitch rise" style={rise(0.3)}>
            {pitchKey ? <Ink wide>{pitchKey}</Ink> : null}
            {pitchRest}
          </p>

          <div className="pd-actions rise" style={rise(0.38)}>
            <a href={project.githubUrl} target="_blank" rel="noopener noreferrer" className="pd-btn pd-btn-main">
              <FiGithub aria-hidden />
              <span>Read the code</span>
              <FiArrowUpRight aria-hidden className="pd-btn-go" />
            </a>
            {isLink(project.liveUrl) ? (
              <a href={project.liveUrl} target="_blank" rel="noopener noreferrer" className="pd-btn">
                <FiExternalLink aria-hidden />
                <span>Live demo</span>
              </a>
            ) : null}
            {isLink(project.websiteUrl) && project.websiteUrl !== project.liveUrl ? (
              <a href={project.websiteUrl} target="_blank" rel="noopener noreferrer" className="pd-btn">
                <FiExternalLink aria-hidden />
                <span>Website</span>
              </a>
            ) : null}
          </div>
        </header>

        <dl className="pd-facts rise" style={rise(0.46)} data-reveal="">
          {facts.map((fact) => (
            <div key={fact.label} className="pd-fact">
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>

        {why ? (
          <section className="pd-sec rise" style={rise(0.52)} data-reveal="">
            <Heading plain="Why it" hand="exists" />
            <p className="pd-why">{why}</p>
          </section>
        ) : null}

        {steps.length ? (
          <section className="pd-sec rise" style={rise(0.58)} data-reveal="">
            <Heading plain="How it" hand="works" />
            <ol className="pd-rows">
              {steps.map((step, stepIndex) => (
                <li key={step} className="pd-row">
                  <span className="pd-row-n">{two(stepIndex + 1)}</span>
                  <span className="pd-row-t">{step}</span>
                  <Peek
                    project={project}
                    tint={tint}
                    label={shortLabel(step)}
                    note={`${two(stepIndex + 1)} of ${two(steps.length)}`}
                  />
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        <section className="pd-sec rise" style={rise(0.64)} data-reveal="">
          <Heading plain="Built" hand="with" />
          <ul className="pd-chips">
            {project.tech.map((tech) => {
              const Icon = techIcons[tech];
              return (
                <li key={tech}>
                  {Icon ? <Icon aria-hidden /> : null}
                  {tech}
                </li>
              );
            })}
          </ul>
        </section>

        <section className="pd-sec rise" style={rise(0.7)} data-reveal="">
          <Heading plain="More" hand="projects" />
          <ul className="pd-rows pd-more">
            {others.map(({ item, itemIndex }) => (
              <li key={item.slug} className="pd-row">
                <span className="pd-row-n">{two(itemIndex + 1)}</span>
                <span className="pd-row-t">
                  <Link prefetch={false} href={`/projects/${item.slug}`} className="pd-row-link">
                    {item.cardTitle ?? item.title}
                  </Link>
                  <span className="pd-row-sub">{item.stackDescription ?? item.description}</span>
                </span>
                <FiArrowUpRight aria-hidden className="pd-row-go" />
                <Peek
                  project={item}
                  tint={tintFor(itemIndex)}
                  label={item.cardTitle ?? item.title}
                  note="open the project"
                />
              </li>
            ))}
          </ul>

          <Link prefetch={false} href="/projects" className="pd-back pd-back-end">
            <span className="pd-back-arrow" aria-hidden>
              <FiArrowLeft />
            </span>
            <span>Back to all projects</span>
          </Link>
        </section>
      </article>
    </SiteShell>
  );
}
