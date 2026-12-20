"use client";

import { useSearchParams } from "next/navigation";
import { HomeOverview } from "@/components/home-overview";

/** The chat, opened on the question in ?q= if there is one. Reading it here, in the browser, lets the page itself
    be static: served at once from the network's edge instead of being drawn up on a far server for every visit. */
export function ChatOverview() {
  const q = useSearchParams().get("q") ?? undefined;
  return <HomeOverview key={q ?? "chat-root"} chatMode initialQuestion={q} />;
}
