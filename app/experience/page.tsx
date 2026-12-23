import { ExperienceSection } from "@/components/experience-section";
import { PageTitle } from "@/components/page-title";
import { ResumeSection } from "@/components/resume-section";
import { SiteShell } from "@/components/site-shell";
import { metaAt } from "@/lib/site";

export const metadata = metaAt("/experience");

export default function ExperiencePage() {
  return (
    <SiteShell>
      <PageTitle subtitle="Software Engineer" />
      <ExperienceSection />
      <ResumeSection />
    </SiteShell>
  );
}
