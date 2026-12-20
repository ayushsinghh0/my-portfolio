import { AboutGlance } from "@/components/about-glance";
import { AboutSection } from "@/components/about-section";
import { PageTitle } from "@/components/page-title";
import { SiteShell } from "@/components/site-shell";
import { profile } from "@/data/portfolio";
import { getContributions } from "@/lib/github";

export default async function AboutPage() {
  const contributions = await getContributions(profile.githubUser);

  return (
    <SiteShell backdrop="meadow">
      <PageTitle subtitle="Software Engineer" />
      <AboutGlance contributions={contributions} />
      <AboutSection />
    </SiteShell>
  );
}
