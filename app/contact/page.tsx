import { PageTitle } from "@/components/page-title";
import { ContactSection } from "@/components/contact-section";
import { SiteShell } from "@/components/site-shell";
import { metaAt } from "@/lib/site";

export const metadata = metaAt("/contact");

export default function ContactPage() {
  return (
    <SiteShell>
      <PageTitle subtitle="Software Engineer" />
      <ContactSection />
    </SiteShell>
  );
}
