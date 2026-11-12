import { ContactCard } from "@/components/ContactCard";
import { StaticPage } from "@/components/StaticPage";

export const metadata = { title: "Support" };

export default function Support() {
  return (
    <StaticPage title="Contact us">
      <ContactCard />
    </StaticPage>
  );
}
