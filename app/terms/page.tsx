import { StaticPage } from "@/components/StaticPage";

export const metadata = { title: "Terms" };

export default function Terms() {
  return (
    <StaticPage title="Terms of use">
      <p>These terms are a starting template and must be reviewed by a qualified legal advisor in the Kingdom of Saudi Arabia before launch.</p>
      <h2>Accounts</h2>
      <p>You must give accurate information, including a valid Saudi mobile number. Chauffeurs must hold a valid Saudi driving licence, vehicle registration and insurance, and keep their documents up to date.</p>
      <h2>Fares and payment</h2>
      <p>The fare agreed when a passenger accepts an offer is final and is paid in cash to the chauffeur at the end of the trip. Fares include VAT where applicable.</p>
      <h2>Conduct</h2>
      <p>Respect each other and follow all traffic laws. Check the chauffeur&apos;s name and car plate in the app before you get in. Accounts may be suspended for unsafe behaviour, fraud or repeated cancellations.</p>
      <h2>Cancellations</h2>
      <p>Passengers can cancel before the trip starts. If a chauffeur cancels, the request is offered to other chauffeurs.</p>
    </StaticPage>
  );
}
