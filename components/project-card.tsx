import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";
import { FiArrowUpRight, FiGithub, FiPlus } from "react-icons/fi";
import type { Project } from "@/data/portfolio";
import { contactTint, tintFor } from "@/components/projects/palette";

type ProjectCardProps = {
  /** Leave out for the "new project" card that closes the list. */
  project?: Project;
  index: number;
  /** A repeat of a card, there only so the phone carousel can loop: kept out of the tab order. */
  clone?: boolean;
};

const shownTags = 4;

export function ProjectCard({ project, index, clone = false }: ProjectCardProps) {
  const title = project ? project.cardTitle ?? project.title : "New project";
  const pitch = project
    ? project.stackDescription ?? project.description
    : "I'm always exploring new ideas. If you have one, let's build it.";
  const href = project ? `/projects/${project.slug}` : "/contact";
  const tags = project ? project.tech.slice(0, shownTags) : ["Available for work", "Backend systems"];
  const moreTags = project ? project.tech.length - tags.length : 0;
  const tabIndex = clone ? -1 : undefined;

  return (
    <article className="pj-card" style={{ "--c": project ? tintFor(index) : contactTint } as CSSProperties}>
      <span className="pj-shade" aria-hidden />

      <span className="pj-index">{String(index + 1).padStart(2, "0")}</span>

      <h2 className="pj-title">
        <Link prefetch={false} href={href} className="pj-link" tabIndex={tabIndex} draggable={false}>
          {title}
        </Link>
      </h2>

      <span className="pj-year">{project?.launchedYear ?? "Next"}</span>

      {project ? (
        <a
          href={project.githubUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`${title} source on GitHub`}
          className="pj-gh"
          tabIndex={tabIndex}
          draggable={false}
        >
          <FiGithub aria-hidden />
        </a>
      ) : null}

      <span className="pj-open" aria-hidden>
        <span>{project ? "View project" : "Say hello"}</span>
        <FiArrowUpRight />
      </span>

      <div className="pj-logo">
        {project?.logoPath ? (
          <Image src={project.logoPath} alt="" fill sizes="96px" draggable={false} unoptimized />
        ) : (
          <span className="pj-logo-mark" aria-hidden>
            {project ? title.charAt(0) : <FiPlus />}
          </span>
        )}
      </div>

      <div className="pj-copy">
        <p className="pj-pitch">{pitch}</p>
        <ul className="pj-tags">
          {tags.map((tag) => (
            <li key={tag}>{tag}</li>
          ))}
          {moreTags > 0 ? <li className="pj-tags-more">+{moreTags}</li> : null}
        </ul>
      </div>
    </article>
  );
}
