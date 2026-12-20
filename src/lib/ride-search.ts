import { neighborhoods, type Trip } from "@/lib/demo-data";
import { sortTrips, type TripSort } from "@/lib/trip-utils";

export type TripDirection = Trip["slot"];
export type Neighborhood = (typeof neighborhoods)[number];
export type RideSearchMode = "demo" | "live";
export type SavedCommute = { from: Neighborhood; slot: TripDirection };
export const savedCommuteKey = "rkeb.saved-commute.v1";

const campusDay = new Intl.DateTimeFormat("en-GB", {
  year: "numeric", month: "2-digit", day: "2-digit", timeZone: "Africa/Casablanca",
});
const campusClock = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "Africa/Casablanca",
});
const frenchDay = new Intl.DateTimeFormat("fr-FR", {
  weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
});

/** Use the campus calendar, including Morocco's clock changes. The trip key is a date, not an instant. */
export function rideSearchToday(now = new Date()): string {
  const part = Object.fromEntries(campusDay.formatToParts(now).map(({ type, value }) => [type, value]));
  return [part["year"], part["month"], part["day"]].join("-");
}

export function rideSearchTime(now = new Date()): string {
  return campusClock.format(now);
}

export function addSearchDays(key: string, days: number): string {
  const date = new Date(key + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function isRideSearchDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + "T12:00:00Z");
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function rideSearchDateLabel(date: string, today: string): string {
  if (date === today) return "Aujourd’hui";
  if (date === addSearchDays(today, 1)) return "Demain";
  return frenchDay.format(new Date(date + "T12:00:00Z"));
}

export function isSearchNeighborhood(from: unknown): from is Neighborhood {
  return typeof from === "string" && neighborhoods.some((value) => value === from);
}

export function readSavedCommute(value: string | null): SavedCommute | null {
  if (!value) return null;
  try {
    const entry = JSON.parse(value);
    if (isSearchNeighborhood(entry?.from) && (entry.slot === "Matin" || entry.slot === "Soir")) {
      return { from: entry.from, slot: entry.slot };
    }
    return null;
  } catch {
    return null;
  }
}

export function tripMatchesSearchDate(
  trip: Pick<Trip, "date" | "dateISO">,
  date: string,
  today: string,
  mode: RideSearchMode,
): boolean {
  if (trip.dateISO) return trip.dateISO === date;
  if (mode === "live") return false;
  if (trip.date === "Aujourd’hui" || trip.date === "Aujourd'hui") return date === today;
  return trip.date === "Demain" && date === addSearchDays(today, 1);
}

type RideSearchCriteria = {
  from: Neighborhood | "";
  slot: TripDirection;
  date: string;
  today: string;
  mode: RideSearchMode;
  nowTime?: string;
};

export type RideSearchFilters = {
  vehicle: Trip["vehicle"] | "";
  availableOnly: boolean;
  favoritesOnly: boolean;
  query: string;
  sort: TripSort;
};

export function matchingTripRoutes(trips: readonly Trip[], criteria: RideSearchCriteria): Trip[] {
  return trips.filter((trip) =>
    trip.slot === criteria.slot && (!criteria.from || trip.from === criteria.from)
    && tripMatchesSearchDate(trip, criteria.date, criteria.today, criteria.mode)
    && !(criteria.mode === "live" && criteria.date === criteria.today && criteria.nowTime && trip.time < criteria.nowTime),
  );
}

function searchable(value: string) {
  return value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLocaleLowerCase("fr");
}

export function filterRideResults(trips: readonly Trip[], filters: RideSearchFilters, favorites: readonly string[]): Trip[] {
  const query = searchable(filters.query.trim());
  return sortTrips(trips.filter((trip) =>
    (!filters.vehicle || trip.vehicle === filters.vehicle)
    && (!filters.availableOnly || trip.seats > 0)
    && (!filters.favoritesOnly || favorites.includes(trip.id))
    && (!query || [trip.driver, trip.from, trip.car, ...trip.pickups].some((value) => searchable(value).includes(query))),
  ), filters.sort);
}

type RideSourceInput = {
  authLoading: boolean;
  hasSession: boolean;
  demoEnabled: boolean;
  liveStatus: "pending" | "error" | "success";
  livePaused?: boolean;
  liveTrips?: readonly Trip[];
  demoTrips: readonly Trip[];
  blocked: readonly string[];
};

type RideSource = { kind: "auth-loading" | "signed-out" | "loading" | "error" | "offline" }
  | { kind: "ready"; mode: RideSearchMode; trips: readonly Trip[] };

export function chooseRideSource(input: RideSourceInput): RideSource {
  if (input.authLoading) return { kind: "auth-loading" };
  if (!input.hasSession) {
    return input.demoEnabled ? { kind: "ready", mode: "demo", trips: input.demoTrips } : { kind: "signed-out" };
  }
  if (input.livePaused && input.liveStatus !== "success") return { kind: "offline" };
  if (input.liveStatus === "pending") return { kind: "loading" };
  if (input.liveStatus === "error") return { kind: "error" };
  return { kind: "ready", mode: "live", trips: (input.liveTrips ?? []).filter((trip) => !input.blocked.includes(trip.driver)) };
}
