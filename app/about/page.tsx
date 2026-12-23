import { StaticPage } from "@/components/StaticPage";

export const metadata = { title: "About" };

export default function About() {
  return (
    <StaticPage title="About goti">
      <p>goti is a ride-sharing service made for Saudi Arabia. Passengers post a trip with up to five destinations and break stops, offer a fare at or above our minimum, and pick from verified chauffeurs who offer to take them.</p>
      <h2>Fair prices for both sides</h2>
      <p>Every trip gets a recommended fare based on distance, extra stops, break time, car type and traffic. Offers have a minimum, so chauffeurs are not under-paid.</p>
      <h2>Chauffeurs on your route</h2>
      <p>Chauffeurs tell us the routes they usually drive. Your request goes first to chauffeurs already heading your way and those nearby, then widens across the city.</p>
      <h2>Safety first</h2>
      <p>Every chauffeur&apos;s photo, National ID or Iqama, driving licence, vehicle registration and car photos are checked by our team before they can drive. When your chauffeur arrives, the app tells you and shows their name and car plate, so you know it&apos;s the right car.</p>
    </StaticPage>
  );
}
