import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";
import { trips as demoTrips, type Review, type Trip } from "@/lib/demo-data";
import type { Pay } from "@/lib/store";

export type DbProfile = {
  filiere: string | null;
  role: string | null;
} | null;

export type DbTripRow = {
  id: string;
  driver_id: string | null;
  driver_name: string;
  from_quarter: string;
  pickups: unknown;
  departure_date: string;
  departure_time: string;
  arrival_time: string | null;
  slot: "Matin" | "Soir";
  vehicle: "Voiture" | "Moto";
  car: string | null;
  plate: string | null;
  ambiance: Trip["preference"] | null;
  seats_total: number;
  seats_left: number;
  recurring: boolean;
  last_minute: boolean;
  profiles: DbProfile;
  ratings: { stars: number }[];
};

const avatarColors = ["bg-avatar-1", "bg-avatar-2", "bg-avatar-3", "bg-avatar-4", "bg-avatar-5"];

function initialsOf(name: string): string {
  const words = name.split(" ").filter((w) => /^[A-ZÀ-Þ]/.test(w) && !w.endsWith("."));
  const first = words[0]?.[0] ?? "E";
  const last = words.length > 1 ? (words[words.length - 1]?.[0] ?? "") : "";
  return (first + last).toUpperCase();
}

export function dateLabel(iso: string): string {
  const d = new Date(iso + "T00:00:00");
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.round((d.getTime() - today.getTime()) / 86400000);
  if (diff <= 0) return "Aujourd'hui";
  if (diff === 1) return "Demain";
  return d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
}

export function toTrip(row: DbTripRow): Trip {
  const ratings = row.ratings ?? [];
  const avg = ratings.length ? ratings.reduce((a, r) => a + r.stars, 0) / ratings.length : 0;
  const colorIndex = [...row.id].reduce((a, c) => a + c.charCodeAt(0), 0) % avatarColors.length;
  return {
    id: row.id,
    driver: row.driver_name,
    initials: initialsOf(row.driver_name),
    status: row.profiles ? [row.profiles.role, row.profiles.filiere].filter(Boolean).join(" · ") || "Membre ENSA" : "Membre ENSA",
    rating: Math.round(avg * 10) / 10,
    trips: 0,
    from: row.from_quarter,
    pickups: Array.isArray(row.pickups)
      ? [...new Set(row.pickups.flatMap((pickup) => typeof pickup === "string" && pickup.trim() ? [pickup.trim()] : []))]
      : [],
    time: row.departure_time.slice(0, 5),
    arrival: (row.arrival_time ?? "").slice(0, 5),
    date: dateLabel(row.departure_date),
    dateISO: row.departure_date,
    slot: row.slot,
    vehicle: row.vehicle,
    car: row.car ?? "",
    plate: row.plate ?? "",
    seats: row.seats_left,
    total: row.seats_total,
    preference: row.ambiance ?? "Musique",
    color: avatarColors[colorIndex] ?? "bg-avatar-1",
    lastMinute: row.last_minute,
    recurring: row.recurring,
  };
}

const publicTripColumns = "id, driver_id, driver_name, from_quarter, pickups, departure_date, departure_time, arrival_time, slot, vehicle, car, ambiance, seats_total, seats_left, recurring, last_minute";
type RatingEmbed = { stars: number; comment: string | null };
type PublicTripRow = Omit<DbTripRow, "profiles" | "plate">;
type DriverDisplay = NonNullable<DbProfile> & { id: string };

async function fetchDriverDisplays(ids: (string | null)[]) {
  const driverIds = [...new Set(ids.filter((id): id is string => id !== null))];
  if (!driverIds.length) return new Map<string, DriverDisplay>();
  const { data, error } = await supabase.from("ride_driver_display").select("id, filiere, role").in("id", driverIds);
  if (error) throw error;
  return new Map(((data ?? []) as DriverDisplay[]).map((row) => [row.id, row]));
}

type TripPlate = { trip_id: string; plate: string | null };

async function fetchVisiblePlates(ids: string[]): Promise<Map<string, string | null>> {
  const tripIds = [...new Set(ids)];
  if (!tripIds.length) return new Map();
  const { data, error } = await supabase.rpc("read_trip_plates", { p_trip_ids: tripIds });
  if (error) throw error;
  return new Map(((data ?? []) as TripPlate[]).map((row) => [row.trip_id, row.plate]));
}

export async function fetchTrips(): Promise<Trip[]> {
  const { data, error } = await supabase
    .from("trips")
    .select(`${publicTripColumns}, ratings (stars)`)
    .not("driver_id", "is", null)
    .in("status", ["ouvert", "complet"])
    .order("departure_date", { ascending: true })
    .order("departure_time", { ascending: true });
  if (error) throw error;
  const rows = (data ?? []) as unknown as PublicTripRow[];
  const drivers = await fetchDriverDisplays(rows.map((row) => row.driver_id));
  return rows.map((row) => toTrip({
    ...row, plate: null, profiles: (row.driver_id && drivers.get(row.driver_id)) || null,
  }));
}

function useDataUserId(userId?: string) {
  const { session } = useAuth();
  const currentUser = session?.user.id;
  return userId && userId !== currentUser ? undefined : currentUser;
}

export function useTrips(enabled = true, userId?: string) {
  const identity = useDataUserId(userId);
  return useQuery({ queryKey: ["trips", identity], queryFn: fetchTrips, staleTime: 60_000, retry: 1, enabled: enabled && !!identity });
}

/* ============ Phase 3.3b : détail / billets / wallet réels (mode session) ============ */

export type TripDetail = { trip: Trip; driverId: string | null; reviews: Review[] };

export type MyBooking = {
  id: string;
  trip: Trip;
  driverId: string | null;
  pickup: string;
  pay: Pay;
  status: "confirmé" | "terminé" | "annulé";
  past: boolean;
};

export type WalletTx = {
  id: string;
  label: string;
  amount: number;
  kind: "trajet" | "remboursement" | "recharge" | "cotisation";
  date: string;
};

const casablancaClock = new Intl.DateTimeFormat("en", {
  timeZone: "Africa/Casablanca", year: "numeric", month: "2-digit", day: "2-digit",
  hour: "2-digit", minute: "2-digit", hourCycle: "h23",
});

function departurePassed(date: string, time: string): boolean {
  const parts = Object.fromEntries(casablancaClock.formatToParts().map(({ type, value }) => [type, value]));
  const now = `${parts["year"]}-${parts["month"]}-${parts["day"]}T${parts["hour"]}:${parts["minute"]}`;
  return `${date}T${time.slice(0, 5)}` <= now;
}

function txDate(iso: string): string {
  const d = new Date(iso);
  return `${d.toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })} ${d.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" })}`;
}

export async function fetchTrip(id: string): Promise<TripDetail | null> {
  const { data, error } = await supabase
    .from("trips")
    .select(`${publicTripColumns}, ratings (stars, comment)`)
    .eq("id", id)
    .not("driver_id", "is", null)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as unknown as Omit<PublicTripRow, "ratings"> & { ratings: RatingEmbed[] };
  const [drivers, plates] = await Promise.all([fetchDriverDisplays([row.driver_id]), fetchVisiblePlates([id])]);
  const reviews: Review[] = (row.ratings ?? [])
    .filter((r) => r.comment)
    .map((r) => ({ name: "Membre ENSA", text: r.comment as string, stars: r.stars }));
  const trip = toTrip({ ...row, plate: plates.get(id) ?? null, profiles: (row.driver_id && drivers.get(row.driver_id)) || null });
  return { trip, driverId: row.driver_id, reviews };
}

export function useTrip(id: string, enabled = true) {
  const identity = useDataUserId();
  return useQuery({ queryKey: ["trip", id, identity], queryFn: () => fetchTrip(id), staleTime: 60_000, retry: 1, enabled: enabled && !!identity });
}

export async function fetchMyBookings(userId: string): Promise<MyBooking[]> {
  const { data, error } = await supabase
    .from("bookings")
    .select(`id, pickup, pay, status, trips:trip_id (${publicTripColumns}, ratings (stars))`)
    .eq("passenger_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = (data ?? []) as unknown as {
    id: string;
    pickup: string;
    pay: Pay;
    status: MyBooking["status"];
    trips: PublicTripRow | null;
  }[];
  const tripRows = rows.flatMap((b) => b.trips ? [b.trips] : []);
  const [drivers, plates] = await Promise.all([
    fetchDriverDisplays(tripRows.map((row) => row.driver_id)),
    fetchVisiblePlates(rows.flatMap((b) => b.trips && b.status !== "annulé" ? [b.trips.id] : [])),
  ]);
  return rows.flatMap((booking) => {
    const row = booking.trips;
    if (!row) return [];
    const plate = booking.status === "annulé" ? null : plates.get(row.id) ?? null;
    const trip = toTrip({ ...row, plate, profiles: (row.driver_id && drivers.get(row.driver_id)) || null });
    return [{
      id: booking.id, trip, driverId: row.driver_id, pickup: booking.pickup,
      pay: booking.pay, status: booking.status, past: departurePassed(row.departure_date, row.departure_time),
    }];
  });
}

export function useMyBookings(enabled = true, userId?: string) {
  const identity = useDataUserId(userId);
  return useQuery({
    queryKey: ["my-bookings", identity], queryFn: () => fetchMyBookings(identity!), staleTime: 30_000,
    retry: 1, enabled: enabled && !!identity,
  });
}

export async function fetchMyWallet(userId: string): Promise<{ rows: WalletTx[]; balance: number }> {
  const [ledger, balance] = await Promise.all([
    supabase.from("wallet_transactions")
      .select("id, label, amount, kind, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: false }),
    supabase.rpc("read_my_wallet_balance"),
  ]);
  if (ledger.error) throw ledger.error;
  if (balance.error) throw balance.error;
  const rows: WalletTx[] = (ledger.data ?? []).map((t: { id: string; label: string; amount: number; kind: WalletTx["kind"]; created_at: string }) => ({
    id: t.id,
    label: t.label,
    amount: t.amount,
    kind: t.kind,
    date: txDate(t.created_at),
  }));
  return { rows, balance: Number(balance.data ?? 0) };
}

export function useMyWallet(enabled = true, userId?: string) {
  const identity = useDataUserId(userId);
  return useQuery({
    queryKey: ["my-wallet", identity], queryFn: () => fetchMyWallet(identity!), staleTime: 30_000,
    retry: 1, enabled: enabled && !!identity,
  });
}

function writeError(error: { code?: string; message: string }): Error {
  if (error.code === "23505") return new Error("Tu as déjà réservé ce trajet.");
  if (error.code === "42501") return new Error("Écriture refusée : connecte-toi à nouveau.");
  return new Error(error.message);
}

const bookingErrors: Record<string, string> = {
  RKEB_AUTH_REQUIRED: "Connecte-toi pour gérer tes réservations.",
  RKEB_RIDE_UNAVAILABLE: "Ce trajet n’est plus réservable.",
  RKEB_OWN_RIDE: "Tu ne peux pas réserver ton propre trajet.",
  RKEB_BOOKING_EXISTS: "Tu as déjà un billet pour ce trajet. Retrouve ton point de rendez-vous dans Mes billets.",
  RKEB_ALREADY_CANCELLED: "Tu as déjà annulé une réservation pour ce trajet.",
  RKEB_RIDE_FULL: "Toutes les places sont prises.",
  RKEB_INVALID_PICKUP: "Choisis un point de rendez-vous proposé pour ce trajet.",
  RKEB_WALLET_ONLY: "Seul le paiement par wallet est disponible pour les trajets réels.",
  RKEB_LOW_BALANCE: "Solde insuffisant : recharge ton wallet pour réserver.",
  RKEB_BOOKING_UNAVAILABLE: "Ce billet ne peut pas être annulé.",
};

function bookingError(error: { code?: string; message: string }): Error {
  return new Error(bookingErrors[error.message] ?? (
    error.code === "42501" ? "Connecte-toi pour gérer tes réservations."
      : "L’opération n’a pas pu être confirmée. Réessaie ou vérifie tes billets."
  ));
}

/** La réservation, le débit et la place sont écrits ensemble côté serveur. */
export async function bookSeat(opts: { tripId: string; pickup: string; pay: Pay; userId?: string; label?: string }): Promise<void> {
  const { error } = await supabase.rpc("book_ride_seat", {
    p_trip_id: opts.tripId, p_pickup: opts.pickup, p_pay: opts.pay,
  });
  if (error) throw bookingError(error);
}

/** Renvoie uniquement le montant effectivement remboursé par cet appel. */
export async function cancelBooking(opts: { bookingId: string; userId?: string; pay?: Pay; refundLabel?: string }): Promise<number> {
  const { data, error } = await supabase.rpc("cancel_ride_booking", { p_booking_id: opts.bookingId });
  if (error) throw bookingError(error);
  return Number(data ?? 0);
}

/** Notation réelle : ligne ratings (conducteur du trajet). */
export async function rateTrip(opts: { driverId: string; userId: string; tripId: string; stars: number }): Promise<void> {
  const { error } = await supabase
    .from("ratings")
    .insert({ from_id: opts.userId, to_id: opts.driverId, trip_id: opts.tripId, stars: opts.stars });
  if (error) throw writeError(error);
}

/** Demande de recharge cash (l'admin valide côté guichet). */
export async function requestRecharge(opts: { userId: string; amount: number }): Promise<void> {
  const { error } = await supabase.from("recharge_requests").insert({ user_id: opts.userId, amount: opts.amount });
  if (error) throw writeError(error);
}

export type NewTrip = {
  userId: string;
  driverName: string;
  from: string;
  pickups: string[];
  date: string;
  time: string;
  arrival: string;
  slot: "Matin" | "Soir";
  vehicle: "Voiture" | "Moto";
  car: string;
  plate: string;
  ambiance: Trip["preference"];
  seats: number;
  recurring: boolean;
  lastMinute: boolean;
};

/** Publication réelle d'un trajet (RLS : driver_id = soi-même). */
export async function publishTrip(t: NewTrip): Promise<string> {
  const { data, error } = await supabase.from("trips").insert({
    driver_id: t.userId,
    driver_name: t.driverName,
    from_quarter: t.from,
    pickups: t.pickups,
    departure_date: t.date,
    departure_time: t.time,
    arrival_time: t.arrival,
    slot: t.slot,
    vehicle: t.vehicle,
    car: t.car || null,
    plate: t.plate || null,
    ambiance: t.ambiance,
    seats_total: t.seats,
    seats_left: t.seats,
    recurring: t.recurring,
    last_minute: t.lastMinute,
  }).select("id").single();
  if (error) {
    if (error.code === "23505") throw new Error("Tu as déjà publié un trajet à cette date et cette heure.");
    throw writeError(error);
  }
  if (!data?.id) throw new Error("Publication non confirmée.");
  return data.id as string;
}

export { demoTrips };
