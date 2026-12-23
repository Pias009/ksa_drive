import { ContactCard } from "@/components/ContactCard";
import { StaticPage } from "@/components/StaticPage";

export const metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <StaticPage title="Privacy">
      <h2>Chauffeur location</h2>
      <p>While a chauffeur is online or on a trip, their phone sends its position, speed and connection quality to goti. Only the latest reading is kept, and only the goti team can see it.</p>
      <ContactCard />
    </StaticPage>
  );
}
