import { WEB_SCREENS } from "@/lib/in-app";
import { run } from "@/lib/mobile-api";
import { countryList } from "@/lib/phone";
import { getSettings } from "@/lib/settings";

/** GET /api/v1/public → what the welcome and sign-up screens show before anyone logs in. */
export async function GET(request: Request) {
  return run(request, async () => {
    const s = await getSettings();
    return {
      riyadhMinLeadMin: s.riyadhMinLeadMin,
      hourlyMinLeadMin: s.hourlyMinLeadMin,
      intercityMinLeadMin: s.intercityMinLeadMin,
      countries: countryList(),
      webScreens: WEB_SCREENS,
    };
  });
}
