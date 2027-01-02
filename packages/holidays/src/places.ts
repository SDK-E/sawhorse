import Calendar from "date-holidays";

/** A country, or a part of one with holidays of its own. */
export interface HolidayPlace {
  /** `"DE"`, `"DE-BY"`. */
  code: string;
  /** What it is called there, or in the language you ask for. */
  name: string;
}

const all = new Calendar();
const listed = (places: Record<string, string> | undefined, before = ""): HolidayPlace[] =>
  Object.entries(places ?? {}).map(([code, name]) => ({ code: before + code, name }));

/** All countries there are, or the parts of one: for a field in which people choose. */
export function holidayPlaces(within?: string, language?: string): HolidayPlace[] {
  if (!within) return listed(all.getCountries(language));
  const [country = "", state] = within.split("-");
  const places = state
    ? all.getRegions(country, state, language)
    : all.getStates(country, language);
  return listed(places, `${within}-`);
}

/** Refuses a place that isn't there, and says which are. */
function check(place: string): void {
  const parts = place.split("-");
  for (let at = 0; at < parts.length; at++) {
    const before = parts.slice(0, at).join("-");
    const known = holidayPlaces(before).map(({ code }) => code);
    if (known.includes(parts.slice(0, at + 1).join("-"))) continue;
    if (at === 0)
      throw new RangeError(`There are no holidays for "${place}". Write a country: "FR", "DE-BY".`);
    const which = known.length > 0 ? `Known: ${known.join(", ")}.` : `Write only "${before}".`;
    throw new RangeError(`"${place}" is no part of ${before}. ${which}`);
  }
}

/** The calendar of a place. */
export function calendarOf(place: string, languages: string[]): Calendar {
  check(place);
  const [country = "", state, region] = place.split("-");
  const where = { country, ...(state && { state }), ...(region && { region }) };
  return new Calendar(where, languages.length > 0 ? { languages } : {});
}
