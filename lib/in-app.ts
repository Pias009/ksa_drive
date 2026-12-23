// The iOS / Android app shows some pages of this website inside itself, already logged in (mobile/lib/widgets/web_page.dart).
// It adds this word to the browser's user agent. The app has its own header, menu and GPS, so the site leaves out its own.
export const APP_AGENT = "GotiApp";

/** Marks <html data-app> before the first paint; globals.css hides `.app-hide` there. Keeps static pages static. */
export const MARK_APP_SCRIPT = `if(navigator.userAgent.includes("${APP_AGENT}"))document.documentElement.dataset.app="1"`;

/** In the browser: is this page open inside the app? */
export const inApp = () => typeof navigator !== "undefined" && navigator.userAgent.includes(APP_AGENT);

/**
 * App screens to take from this website instead of the version built into the app, so a change needs no app update.
 * An exact path ("/driver/earnings") or everything under one ("/ride/book/*"). Works for every installed app as soon
 * as this is deployed. The live GPS keeps running in the app whichever version of a screen is shown.
 */
export const WEB_SCREENS: string[] = [];
