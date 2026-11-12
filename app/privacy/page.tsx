import { StaticPage } from "@/components/StaticPage";

export const metadata = { title: "Privacy" };

export default function Privacy() {
  return (
    <StaticPage title="Privacy policy">
      <p>This policy is a starting template and should be reviewed for compliance with the Saudi Personal Data Protection Law (PDPL) before launch.</p>
      <h2>What we collect</h2>
      <p>Name, email, mobile number, city and gender; for chauffeurs also car details, photos and identity documents; and the trips you make (places, times, fares).</p>
      <h2>Location</h2>
      <p>We do not track your live location. Places you choose are saved by name. A location pin is sent only when you tap “share my spot once”.</p>
      <h2>Who sees your number</h2>
      <p>Your phone number is shared with your chauffeur or passenger only after both of you have accepted the ride.</p>
      <h2>Documents</h2>
      <p>Chauffeur documents are visible only to our verification team and the chauffeur. Passengers see only the chauffeur&apos;s profile photo, name, car and plate.</p>
    </StaticPage>
  );
}
