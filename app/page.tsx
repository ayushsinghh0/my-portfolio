import { redirect } from "next/navigation";
import { HomeIntro } from "@/components/home-intro";
import { getContributions } from "@/lib/github";
import { profile } from "@/data/portfolio";
import { HeroSection } from "@/components/hero-section";
import { HomeOverview } from "@/components/home-overview";
import { SiteShell } from "@/components/site-shell";

type HomePageProps = {
  searchParams: Promise<{
    chat?: string;
  }>;
};

export default async function Home({ searchParams }: HomePageProps) {
  const params = await searchParams;
  if (params.chat === "true") {
    redirect("/chat");
  }

  const contributions = await getContributions(profile.githubUser);

  return (
    <SiteShell hideFooter maxWidthClass="max-w-[88rem]" backdrop="pampas">
      <HeroSection />
      <HomeIntro />
      <HomeOverview contributions={contributions} />
    </SiteShell>
  );
}
