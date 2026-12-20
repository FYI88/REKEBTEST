import { neighborhoods, type Trip } from "@/lib/demo-data";
import { addSearchDays, isRideSearchDate, rideSearchToday, tripMatchesSearchDate } from "@/lib/ride-search";

type Quarter = typeof neighborhoods[number];
export type RequestPrefill = { from?: Quarter; slot?: Trip["slot"]; date?: string };

export function validateRequestSearch(search: Record<string, unknown>, today = rideSearchToday()): RequestPrefill {
  const { from, slot, date } = search;
  const quarter = typeof from === "string" ? neighborhoods.find((n) => n === from) : undefined;
  return {
    ...(quarter ? { from: quarter } : {}),
    ...(slot === "Matin" || slot === "Soir" ? { slot } : {}),
    ...(isRideSearchDate(date) && date >= today ? { date } : {}),
  };
}

export const requestTime = (slot: Trip["slot"]) => slot === "Soir" ? "17:00" : "07:30";
export const requestDate = (today: string) => addSearchDays(today, 1);

export function matchDemoRide(trips: Trip[], request: { from: string; slot: Trip["slot"]; date: string; time: string }, today: string): Trip | undefined {
  const minutes = (s: string) => {
    const [hours, minutes] = s.split(":").map(Number);
    return (hours ?? 0) * 60 + (minutes ?? 0);
  };
  return trips.filter((trip) =>
    trip.from === request.from && trip.slot === request.slot && trip.seats > 0 &&
    tripMatchesSearchDate(trip, request.date, today, "demo") &&
    Math.abs(minutes(trip.time) - minutes(request.time)) <= 30
  ).sort((a, b) => Math.abs(minutes(a.time) - minutes(request.time)) - Math.abs(minutes(b.time) - minutes(request.time)))[0];
}
