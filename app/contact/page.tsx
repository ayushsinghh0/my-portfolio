import { PageTitle } from "@/components/page-title";
import { ContactSection } from "@/components/contact-section";
import { SiteShell } from "@/components/site-shell";

export default function ContactPage() {
  return (
    <SiteShell backdrop="road">
      <PageTitle subtitle="Software Engineer" />
      <ContactSection />
    </SiteShell>
  );
}
