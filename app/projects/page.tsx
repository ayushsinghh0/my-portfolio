import { ProjectsSection } from "@/components/projects-section";
import { SiteShell } from "@/components/site-shell";
import { metaAt } from "@/lib/site";

export const metadata = metaAt("/projects");

export default function ProjectsPage() {
  return (
    <SiteShell>
      <ProjectsSection />
    </SiteShell>
  );
}
