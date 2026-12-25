# goti app: UI audit and improvement notes

Date: 26 December 2026. App only (`mobile/`), not the website.

All 48 screens of the app were drawn with sample data and checked on a normal phone, a small phone with large text,
a very tall screen, a tablet and a phone held sideways. The code of each screen was read too. Nothing overflowed on any
size. The admin and web pages shown inside the app were not checked, and neither were real maps (the test draws a blank map).

## Fixed

| Screen | Problem | Now |
|---|---|---|
| Log in, sign up, forgot password | Card stuck at the top with empty space below | Card in the middle of the screen |
| Log in | Two green buttons, "Log in" and "Create account", looked equally important | One green button; "Forgot password?" under the password; "Create account" is white |
| All sign-up and log-in forms | Empty or wrong boxes were only found after sending, with one message at the top | Each box shows its own message in red, and the page moves to the first one |
| Small phones, sign up | The card was drawn over the road picture | The page ends above the road |
| Log in, sign up | Moving blurred background was heavy for slow phones and ignored the "less motion" setting | Light background; stands still when the phone asks for less motion |
| Chauffeur home | A ride with a countdown was hidden below numbers, warnings and status | Rides waiting for an answer come first |
| Chauffeur home | The whole offer card, with its map, was drawn again every second | Only the countdown is |
| Chauffeur, on the way / arrived | "Arrived" and "Start Trip" were far down the page | Fixed at the bottom, always visible |
| Chauffeur, on the way | Directions were in the middle of the page | First thing on the page |
| Chauffeur, arrived | Still offered "Directions to pickup" | Removed at that step |
| Chauffeur trip | "Cancel ride" was the biggest red button | Quiet red text; still asks to confirm |
| Earnings | 14 lines of plain numbers | A bar per day, so good days are easy to see |
| Everywhere | Both "22:21" and "10:46 PM"; both "SAR 1240" and "SAR 1,240" | One clock (10:21 PM) and one money format (SAR 1,240) |
| Everywhere, phone sideways | Header and tabs left almost no room | Phones stay upright; tablets still turn |
| Profile | Passwords could not be shown while typing | Show/hide button |
| Saved places | One tap on the bin deleted a place | Asks first |
| Cancelled ride | Price was called "final" | Called "fare" |
| Trip history | Up to 100 cards built at once | Only the cards on screen |
| Loading | A lone spinner | Grey shapes of the page |
| Small links ("OK", "Pick another time", "Change", phone number, logo) | Hard to hit with a finger | At least 44 high |
| Tablet | Popups, notifications and the bottom button ran the full width | Same width as the page |

## Still open, best first

1. **Arabic.** The app is only in English and reads left to right. For Saudi customers and chauffeurs this is the biggest gap. All texts must first move into a language file.
2. **"Where to?" opens "City to city".** A person going inside Riyadh lands on the wrong tab, while "Book a ride" in empty trips opens Riyadh. Needs a decision: which one should be first?
3. **Two names.** The first screen says "goti" and "Riyadh Chauffeur". Choose one, or explain the second.
4. **"Join as a Customer" opens the log-in page**, not sign-up. New people need one more tap.
5. **Large text setting.** Button labels and the numbers in small boxes shrink instead of growing, so people who need big text get small text there.
6. **Long place names** are cut without "…" in the booking boxes. The full name shows on the next page.
7. **Cancel during a trip.** For the passenger, "Cancel" is as visible as "Extend" and "Trip details" while the car is driving. It could move into "Trip details".
8. **One main button colour.** Booking uses black buttons, the rest of the app teal and green.
9. **Dark mode.** There is none. About 90 colours and 290 text sizes are written inside the screens and must move to the theme first.
10. **Tablet.** Pages are a 640-wide column in the middle; maps could use the full width.

## How to look at the screens again

    cd mobile
    SHOTS_DIR=/tmp/shots flutter test test/layout_test.dart

This saves a picture of every screen and fails if anything does not fit.
