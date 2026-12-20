import { describe, expect, it } from "vitest";
import { trips } from "@/lib/demo-data";
import {
  OFFLINE_TICKETS_KEY, bindOfflineTicketsToUser, clearOfflineTickets,
  makeOfflineTicket, pickupTime, readOfflineTickets, writeOfflineTickets,
} from "@/lib/pickup-ticket";
import { matchDemoRide, requestDate, requestTime, validateRequestSearch } from "@/lib/ride-requests";

const today = "2026-12-20";
const now = new Date(`${today}T12:30:00Z`);
const trip = { ...trips[0], dateISO: today };
const stop = "Résidence Al Andalous";

function fakeStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
    removeItem: (key: string) => { values.delete(key); },
  };
}

describe("pickup times and offline tickets", () => {
  it("uses the selected demo stop's time, and never guesses a live stop's time", () => {
    expect(pickupTime(trip, trip.pickups[0]!, false)).toBeNull();
    expect(pickupTime(trip, stop, true)).toBe("07:30");
    expect(pickupTime(trip, stop, false)).toBeNull();
    expect(pickupTime(trip, "Unlisted stop", true)).toBeNull();
    expect(pickupTime({ ...trip, time: "inconnue" }, stop, true)).toBeNull();
  });

  it("persists only the boarding summary, with no live plate or driver data", () => {
    const storage = fakeStorage();
    const ticket = makeOfflineTicket(trip, stop)!;
    expect(ticket).toEqual({ route: "Boukhalef → ENSA", date: today, pickup: stop, departure: "07:25", vehicle: "Voiture" });
    writeOfflineTickets(storage, "own-id", [{ ...ticket, plate: "private", driver: "student" } as typeof ticket], now);
    const raw = storage.getItem(OFFLINE_TICKETS_KEY)!;
    expect(raw).not.toMatch(/private|student|plate|driver|bookingId|wallet/);
    expect(readOfflineTickets(storage, "own-id", now)).toEqual([ticket]);
    expect(readOfflineTickets(storage, "other-id", now)).toEqual([]);
    expect(readOfflineTickets(storage, null, now)).toEqual([]);
  });

  it("drops expired, historical, signed-out, and previous-account snapshots", () => {
    const storage = fakeStorage();
    const ticket = makeOfflineTicket({ ...trip, dateISO: "2026-12-31" }, stop)!;
    writeOfflineTickets(storage, "owner", [ticket], now);
    expect(readOfflineTickets(storage, "owner", new Date("2026-12-28T12:30:00Z"))).toEqual([]);
    expect(readOfflineTickets(storage, "owner", now)).toEqual([ticket]);
    bindOfflineTicketsToUser(storage, "owner");
    expect(readOfflineTickets(storage, "owner", now)).toEqual([ticket]);
    bindOfflineTicketsToUser(storage, "someone-else");
    expect(storage.getItem(OFFLINE_TICKETS_KEY)).toBeNull();
    writeOfflineTickets(storage, "owner", [ticket], now);
    clearOfflineTickets(storage, "owner");
    expect(storage.getItem(OFFLINE_TICKETS_KEY)).toBeNull();
    writeOfflineTickets(storage, "owner", [{ ...ticket, date: "2026-12-19" }], now);
    expect(storage.getItem(OFFLINE_TICKETS_KEY)).toBeNull();
  });

  it("handles corrupt and disabled storage without disrupting tickets", () => {
    const storage = fakeStorage();
    storage.setItem(OFFLINE_TICKETS_KEY, "corrupt");
    expect(readOfflineTickets(storage, "owner", now)).toEqual([]);
    const disabled = {
      getItem() { throw new Error("unavailable"); },
      setItem() { throw new Error("unavailable"); },
      removeItem() { throw new Error("unavailable"); },
    };
    const ticket = makeOfflineTicket(trip, stop)!;
    expect(() => writeOfflineTickets(disabled, "owner", [ticket], now)).not.toThrow();
    expect(readOfflineTickets(disabled, "owner", now)).toEqual([]);
  });
});

describe("request handoff", () => {
  it("keeps valid neighborhood, direction and exact date; rejects unknown and past values", () => {
    expect(validateRequestSearch({ from: "Iberia", slot: "Soir", date: today }, today)).toEqual({ from: "Iberia", slot: "Soir", date: today });
    expect(validateRequestSearch({ from: "Other", slot: "Weekend", date: "2026-12-19" }, today)).toEqual({});
    expect(validateRequestSearch({ date: "2027-02-30" }, today)).toEqual({});
    expect(requestDate("2026-12-31")).toBe("2027-01-01");
    expect(requestTime("Soir")).toBe("17:00");
  });

  it("suggests a genuinely compatible demo ride, not a fabricated response or a different neighborhood/date", () => {
    const request = { from: "Boukhalef", slot: "Matin" as const, date: "2026-12-21", time: "07:30" };
    expect(matchDemoRide(trips, request, today)?.id).toBe("1");
    expect(matchDemoRide([ ...trips.slice(1) ], request, today)).toBeUndefined();
    expect(matchDemoRide(trips, { ...request, date: today }, today)).toBeUndefined();
    expect(matchDemoRide(trips, { ...request, time: "09:30" }, today)).toBeUndefined();
    expect(matchDemoRide([{ ...trips[0], seats: 0 }], request, today)).toBeUndefined();
  });
});
