import { Suspense } from "react";
import { ChatOverview } from "@/components/chat-overview";
import { HeroSection } from "@/components/hero-section";
import { HomeOverview } from "@/components/home-overview";
import { SiteShell } from "@/components/site-shell";
import { metaAt } from "@/lib/site";

export const metadata = metaAt("/chat");

export default function ChatPage() {
  return (
    <SiteShell hideFooter>
      <HeroSection chatMode />
      <Suspense fallback={<HomeOverview key="chat-root" chatMode />}>
        <ChatOverview />
      </Suspense>
    </SiteShell>
  );
}
