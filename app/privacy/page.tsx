import { ContactCard } from "@/components/ContactCard";
import { StaticPage } from "@/components/StaticPage";

export const metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <StaticPage title="Privacy">
      <h2>Chauffeur location</h2>
      <p>While a chauffeur is online or on a trip, their phone sends its position, speed and connection quality to goti. Only the latest reading is kept. The goti team can see it, and so can a passenger the chauffeur is assigned to (position, speed and direction), from 2 hours before pickup, or when the chauffeur sets off if that is earlier, until the trip ends.</p>
      <ContactCard />
    </StaticPage>
  );
}
