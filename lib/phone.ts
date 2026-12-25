import "server-only";
import { getCountries, getCountryCallingCode, parsePhoneNumberFromString, type CountryCode } from "libphonenumber-js/max";
import { normalizeSaudiPhone } from "@/lib/utils";

export type Country = { code: string; name: string; dial: string; flag: string };

const flag = (code: string) => String.fromCodePoint(...[...code].map((ch) => 0x1f1e6 + ch.charCodeAt(0) - 65));

let cache: Country[] | null = null;
/** Every country with its dial code, Saudi Arabia first, then A–Z. Built on the server so names match on hydration. */
export function countryList(): Country[] {
  if (cache) return cache;
  const names = new Intl.DisplayNames(["en"], { type: "region" });
  const list = getCountries().map((code) => ({ code, name: names.of(code) ?? code, dial: getCountryCallingCode(code), flag: flag(code) }));
  list.sort((a, b) => (a.code === "SA" ? -1 : b.code === "SA" ? 1 : a.name.localeCompare(b.name)));
  return (cache = list);
}

/** "BD" → "Bangladesh". */
export const countryName = (code: string) => countryList().find((c) => c.code === code)?.name ?? code;

export const isCountry = (c: string): c is CountryCode => (getCountries() as string[]).includes(c);

/**
 * A mobile number typed for `country` → E.164 ("+9665…", "+8801…"), or null if it isn't a valid mobile there.
 * Saudi numbers keep the 05X rule used everywhere else.
 */
export function normalizePhone(raw: string, country: string): string | null {
  if (country === "SA") return normalizeSaudiPhone(raw);
  if (!isCountry(country)) return null;
  const p = parsePhoneNumberFromString(raw, country);
  if (!p || !p.isValid() || p.countryCallingCode !== getCountryCallingCode(country)) return null;
  const type = p.getType();
  if (type && type !== "MOBILE" && type !== "FIXED_LINE_OR_MOBILE") return null;
  return p.number;
}

/** Log in / forgot password: "05X…" (Saudi) or a full international number "+880…" / "00880…" → stored form. */
export function phoneFromIdentifier(id: string): string | null {
  const saudi = normalizeSaudiPhone(id);
  if (saudi) return saudi;
  const t = id.trim().replace(/^00/, "+");
  if (!t.startsWith("+")) return null;
  const p = parsePhoneNumberFromString(t);
  return p?.isValid() ? p.number : null;
}

/** A number typed without its country code (and not Saudi): it can't be looked up, so say what to type instead. */
export function missingDialCode(id: string): string | null {
  if (!/^[\d\s()-]+$/.test(id) || phoneFromIdentifier(id)) return null;
  return "Enter a Saudi mobile number like 05X XXX XXXX, or start with + and your country code.";
}
