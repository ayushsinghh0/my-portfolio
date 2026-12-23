import { FlowerPicker } from "@/components/flower-picker";
import { HomeIntro } from "@/components/home-intro";
import { getContributions } from "@/lib/github";
import { profile } from "@/data/portfolio";
import { HeroSection } from "@/components/hero-section";
import { HomeOverview } from "@/components/home-overview";
import { SiteShell } from "@/components/site-shell";
import { JsonLd } from "@/components/json-ld";
import { homeData, metaAt } from "@/lib/site";

// A static page, rebuilt in the background every half hour for the contribution graph. (?chat=true is sent to
// the chat by next.config.ts.)
export const revalidate = 1800;

export const metadata = metaAt("/");

export default async function Home() {
  const contributions = await getContributions(profile.githubUser);

  return (
    <>
      <SiteShell hideFooter maxWidthClass="max-w-[88rem]">
        <HeroSection />
        <HomeIntro />
        <HomeOverview contributions={contributions} />
      </SiteShell>
      <FlowerPicker />
      <JsonLd data={homeData} />
    </>
  );
}
