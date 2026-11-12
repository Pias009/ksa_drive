import { StaticPage } from "@/components/StaticPage";
import { BRAND } from "@/lib/constants";

export const metadata = { title: "Support" };

export default function Support() {
  return (
    <StaticPage title="Help & support">
      <p>In an emergency, call <b>911</b>.</p>
      <h2>Contact us</h2>
      <p>Email: {BRAND.supportEmail}<br />Phone: {BRAND.supportPhone}</p>
      <p>You can also report a problem from any completed trip in the app.</p>
      <h2>Common questions</h2>
      <p><b>Why can&apos;t I set any price?</b> To keep fares fair for passengers and chauffeurs, offers must stay inside the range shown on the booking screen.</p>
      <p><b>Where is my pickup code?</b> When your chauffeur taps “Pickup”, the code appears on your trip screen and in your notifications.</p>
      <p><b>How long does chauffeur verification take?</b> Usually within 24 hours. You&apos;ll get a notification.</p>
    </StaticPage>
  );
}
