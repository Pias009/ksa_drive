import { NAV_START } from "@/lib/nav-event";

// Next.js calls this when a page change starts: a link, router.push or the back button.
export function onRouterTransitionStart(url: string) {
  window.dispatchEvent(new CustomEvent(NAV_START, { detail: url }));
}
