import { HomeIntro } from "@/components/home-intro";
import { getContributions } from "@/lib/github";
import { profile } from "@/data/portfolio";
import { HeroSection } from "@/components/hero-section";
import { HomeOverview } from "@/components/home-overview";
import { SiteShell } from "@/components/site-shell";

// A static page, rebuilt in the background every six hours for the contribution graph. (?chat=true is sent to
// the chat by next.config.ts.)
export const revalidate = 21600;

export default async function Home() {
  const contributions = await getContributions(profile.githubUser);

  return (
    <SiteShell hideFooter maxWidthClass="max-w-[88rem]" backdrop="snow">
      <HeroSection />
      <HomeIntro />
      <HomeOverview contributions={contributions} />
    </SiteShell>
  );
}
