import type { Trip } from "@/lib/demo-data";
import { isRideSearchDate, rideSearchToday } from "@/lib/ride-search";
import { addMinutes } from "@/lib/trip-utils";

type TicketTrip = Pick<Trip, "from" | "slot" | "time" | "pickups" | "vehicle" | "dateISO">;
export const OFFLINE_TICKETS_KEY = "rkeb-offline-tickets-v1";
const maxTickets = 20;
const maxAge = 7 * 24 * 60 * 60 * 1000;

export function routeLabel(t: Pick<Trip, "slot" | "from">): string {
  return t.slot === "Matin" ? `${t.from} → ENSA` : `ENSA → ${t.from}`;
}

function isClock(value: unknown): value is string {
  return typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value);
}

/** The live model stores the departure time and an ordered list of stop names, not stop times. */
export function pickupTime(t: Pick<Trip, "pickups" | "time">, stop: string, demo: boolean): string | null {
  const index = t.pickups.indexOf(stop);
  if (!demo || !stop || index < 0 || !isClock(t.time)) return null;
  return addMinutes(t.time, index * 5);
}

export function ticketDateLabel(date: string): string {
  const d = new Date(`${date}T12:00:00Z`);
  return Number.isFinite(d.getTime())
    ? d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "long", year: "numeric", timeZone: "UTC" })
    : date;
}

export const pickupTimeLabel = (time: string | null): string => time ?? "Horaire non renseigné";

export type OfflineTicket = {
  route: string;
  date: string;
  pickup: string;
  departure: string | null;
  vehicle: "Voiture" | "Moto";
};

type StorageLike = Pick<Storage, "getItem" | "setItem" | "removeItem">;
type Snapshot = { owner: string; savedAt: number; tickets: OfflineTicket[] };

function ticketFromValue(value: unknown): OfflineTicket | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Partial<OfflineTicket>;
  if (
    typeof row.route !== "string" || !row.route.trim() || row.route.length > 160 ||
    !isRideSearchDate(row.date) ||
    typeof row.pickup !== "string" || !row.pickup.trim() || row.pickup.length > 160 ||
    !(row.departure === null || isClock(row.departure)) ||
    !(row.vehicle === "Voiture" || row.vehicle === "Moto")
  ) return null;
  return { route: row.route, date: row.date, pickup: row.pickup, departure: row.departure, vehicle: row.vehicle };
}

export function makeOfflineTicket(t: TicketTrip, pickup: string): OfflineTicket | null {
  return ticketFromValue({
    route: routeLabel(t), date: t.dateISO, pickup, departure: isClock(t.time) ? t.time : null, vehicle: t.vehicle,
  });
}

function tryParse(storage: StorageLike): Partial<Snapshot> | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(OFFLINE_TICKETS_KEY) ?? "null");
    return value && typeof value === "object" ? value as Partial<Snapshot> : null;
  } catch {
    return null;
  }
}

/** Only a currently authenticated owner can use this read-only boarding summary. */
export function readOfflineTickets(storage: StorageLike, owner: string | null, now = new Date()): OfflineTicket[] {
  if (!owner) return [];
  const snapshot = tryParse(storage);
  if (snapshot?.owner !== owner || typeof snapshot.savedAt !== "number" ||
    !Number.isFinite(snapshot.savedAt) || now.getTime() < snapshot.savedAt ||
    now.getTime() - snapshot.savedAt > maxAge || !Array.isArray(snapshot.tickets)) return [];
  const today = rideSearchToday(now);
  return snapshot.tickets.slice(0, maxTickets).flatMap((item) => {
    const ticket = ticketFromValue(item);
    return ticket && ticket.date >= today ? [ticket] : [];
  });
}

/** Keep one account's current confirmed tickets, never identities, credentials, or whole trip rows. */
export function writeOfflineTickets(storage: StorageLike, owner: string, tickets: OfflineTicket[], now = new Date()): void {
  if (!owner) return;
  const today = rideSearchToday(now);
  const minimal = tickets.flatMap((item) => {
    const ticket = ticketFromValue(item);
    return ticket && ticket.date >= today ? [ticket] : [];
  }).sort((a, b) => a.date.localeCompare(b.date) || (a.departure ?? "").localeCompare(b.departure ?? "")).slice(0, maxTickets);
  try {
    if (minimal.length) storage.setItem(OFFLINE_TICKETS_KEY, JSON.stringify({ owner, savedAt: now.getTime(), tickets: minimal }));
    else storage.removeItem(OFFLINE_TICKETS_KEY);
  } catch {
    // Browser storage may be unavailable; online tickets still render normally.
  }
}

export function bindOfflineTicketsToUser(storage: StorageLike, owner: string): void {
  if (tryParse(storage)?.owner !== owner) clearOfflineTickets(storage);
}

export function clearOfflineTickets(storage: StorageLike, owner?: string): void {
  try {
    if (!owner || tryParse(storage)?.owner === owner) storage.removeItem(OFFLINE_TICKETS_KEY);
  } catch {
    // Browser storage may be unavailable.
  }
}

/** Accessing localStorage itself can throw in a disabled or sandboxed browser. */
export function ticketStorage(): StorageLike | null {
  try { return typeof window === "undefined" ? null : window.localStorage; }
  catch { return null; }
}
