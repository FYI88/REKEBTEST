import { describe, expect, it } from "vitest";
import { trips, type Trip } from "@/lib/demo-data";
import {
  addSearchDays, chooseRideSource, filterRideResults, isRideSearchDate, matchingTripRoutes,
  readSavedCommute, rideSearchTime, rideSearchToday, tripMatchesSearchDate,
} from "@/lib/ride-search";

const today = "2026-12-20";
const tomorrow = "2026-12-21";
const datedTrip: Trip = { ...trips[0], id: "live", date: "Aujourd'hui", dateISO: tomorrow };
const live = {
  authLoading: false, hasSession: true, demoEnabled: true, liveStatus: "success" as const,
  liveTrips: [] as Trip[], demoTrips: trips, blocked: [] as string[],
};

describe("ride calendar", () => {
  it("uses the campus date even before UTC midnight", () => {
    expect(rideSearchToday(new Date("2025-08-19T23:10:00.000Z"))).toBe("2025-08-20");
    expect(rideSearchTime(new Date("2025-08-19T23:10:00.000Z"))).toBe("00:10");
    expect(addSearchDays("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("rejects invalid or rolled-over day keys", () => {
    expect(isRideSearchDate("2027-02-29")).toBe(false);
    expect(isRideSearchDate("2028-02-29")).toBe(true);
    expect(isRideSearchDate("2026-12-21T00:00:00Z")).toBe(false);
  });

  it("uses exact dates for live and locally published rides, not relative labels", () => {
    expect(tripMatchesSearchDate(datedTrip, today, today, "live")).toBe(false);
    expect(tripMatchesSearchDate(datedTrip, tomorrow, today, "live")).toBe(true);
    expect(tripMatchesSearchDate(trips[0], tomorrow, today, "live")).toBe(false);
    expect(tripMatchesSearchDate({ ...datedTrip, date: "Demain" }, "2026-12-22", tomorrow, "demo")).toBe(false);
  });
});

describe("ride modes", () => {
  it("never substitutes demo rides for live emptiness, errors, pause, or auth loading", () => {
    expect(chooseRideSource(live)).toEqual({ kind: "ready", mode: "live", trips: [] });
    expect(chooseRideSource({ ...live, liveStatus: "error" })).toEqual({ kind: "error" });
    expect(chooseRideSource({ ...live, liveStatus: "pending" })).toEqual({ kind: "loading" });
    expect(chooseRideSource({ ...live, liveStatus: "pending", livePaused: true })).toEqual({ kind: "offline" });
    expect(chooseRideSource({ ...live, authLoading: true })).toEqual({ kind: "auth-loading" });
  });

  it("exposes seed data only for explicit demo and filters blocked drivers in live discovery", () => {
    expect(chooseRideSource({ ...live, hasSession: false })).toEqual({ kind: "ready", mode: "demo", trips });
    expect(chooseRideSource({ ...live, hasSession: false, demoEnabled: false })).toEqual({ kind: "signed-out" });
    expect(chooseRideSource({ ...live, liveTrips: [datedTrip], blocked: [datedTrip.driver] })).toEqual({ kind: "ready", mode: "live", trips: [] });
  });
});

describe("ride filters", () => {
  const criteria = { date: tomorrow, today, mode: "demo", from: "Boukhalef", slot: "Matin" } as const;
  const filters = { vehicle: "", availableOnly: true, favoritesOnly: false, query: "", sort: "heure" } as const;

  it("matches on direction, day, and neighborhood before optional filters", () => {
    expect(matchingTripRoutes(trips, criteria).map((trip) => trip.id)).toEqual(["1"]);
    expect(matchingTripRoutes(trips, { ...criteria, date: today, from: "Malabata", slot: "Soir" }).map((trip) => trip.id)).toEqual(["7"]);
    expect(matchingTripRoutes(trips, { ...criteria, date: tomorrow, from: "Malabata", slot: "Soir" })).toEqual([]);
  });

  it("does not advertise past same-day departures as live availability", () => {
    const morning = { ...datedTrip, dateISO: today };
    const later = { ...morning, id: "later", time: "11:30" };
    expect(matchingTripRoutes([morning, later], { ...criteria, mode: "live", date: today, nowTime: "11:00" })).toEqual([later]);
  });

  it("matches accent-insensitively, keeps favorites, and can hide full trips", () => {
    expect(filterRideResults(trips, { ...filters, query: "Café VenEZIA" }, []).map((trip) => trip.id)).toEqual(["3"]);
    expect(filterRideResults(trips, { ...filters, query: "cafe venezia" }, []).map((trip) => trip.id)).toEqual(["3"]);
    expect(filterRideResults(trips, { ...filters, favoritesOnly: true }, ["4", "5"]).map((trip) => trip.id)).toEqual(["4"]);
    expect(filterRideResults(trips, { ...filters, vehicle: "Moto", sort: "note" }, []).map((trip) => trip.id)).toEqual(["2", "6"]);
  });

  it("restores only validated local commute fields, not dates or booking data", () => {
    expect(readSavedCommute('{"from":"Mesnana","slot":"Soir","date":"2026-12-20","book":true}')).toEqual({ from: "Mesnana", slot: "Soir" });
    expect(readSavedCommute('{"from":"Personal address","slot":"Matin"}')).toBeNull();
    expect(readSavedCommute('{"from":"Mesnana","slot":"Evening"}')).toBeNull();
    expect(readSavedCommute("{")).toBeNull();
  });
});
