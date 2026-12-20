import { getUser, isAdmin } from "@/lib/auth";
import { run } from "@/lib/mobile-api";

/**
 * GET /api/v1/me → who is logged in and which screen they belong on (the same checks as the website's layouts):
 *   passenger: no phone → /onboarding, else /ride
 *   chauffeur: no phone → /onboarding, not submitted → /driver/onboarding, waiting / rejected → /driver/pending, else /driver
 *   admin: /admin (the admin panel stays on the website)
 */
export async function GET(request: Request) {
  return run(request, async () => {
    const user = await getUser();
    if (!user) return { user: null, home: "/welcome" };
    const d = user.driver;
    let home = "/ride";
    if (isAdmin(user.role)) home = "/admin";
    else if (!user.phone) home = "/onboarding";
    else if (user.role === "DRIVER") {
      const v = d?.verification ?? "DRAFT";
      home = v === "DRAFT" ? "/driver/onboarding" : v !== "APPROVED" ? "/driver/pending" : "/driver";
    }
    return {
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        phone: user.phone,
        role: user.role,
        photo: user.photo,
        gender: user.gender,
        country: user.country,
        cityId: user.cityId,
        avgRating: user.avgRating,
        ratingCount: user.ratingCount,
        hasPassword: Boolean(user.passwordHash),
      },
      driver: d ? { verification: d.verification, availability: d.availability } : null,
      home,
    };
  });
}
