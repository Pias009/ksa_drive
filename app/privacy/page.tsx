import { ContactCard } from "@/components/ContactCard";
import { StaticPage } from "@/components/StaticPage";

export const metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <StaticPage title="Privacy">
      <ContactCard />
    </StaticPage>
  );
}
