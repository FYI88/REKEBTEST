import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { Bike, Bell, Bookmark, CalendarDays, Car, Check, ChevronDown, Clock, Compass, Fuel, Gauge, Heart, House, Megaphone, MapPin, Moon, Palette, Plus, Repeat, Search, SlidersHorizontal, Sun, Ticket, Trash2, User, WalletCards, X, Zap } from "lucide-react";
import { toast } from "sonner";
import { me, neighborhoods, notifications, type Trip, type NotifIcon } from "@/lib/demo-data";
import { dateLabel, publishTrip, useMyWallet, useTrips } from "@/lib/db";
import { setStore, useStore, visibleDemoTrips, type Theme } from "@/lib/store";
import { initialsOf, useAuth } from "@/lib/auth";
import { addMinutes, type TripSort } from "@/lib/trip-utils";
import {
  addSearchDays, chooseRideSource, filterRideResults, isRideSearchDate, isSearchNeighborhood,
  matchingTripRoutes, readSavedCommute, rideSearchDateLabel, rideSearchTime, rideSearchToday, savedCommuteKey,
  type Neighborhood, type RideSearchFilters, type SavedCommute, type TripDirection,
} from "@/lib/ride-search";
import { Button, EmptyState, Field, inputClass, Logo, Stamp, Tag } from "@/components/ui";
import { cn } from "@/lib/utils";

const nav = [
  { to: "/app", label: "Rouler", icon: House },
  { to: "/requests", label: "Demandes", icon: Megaphone },
  { to: "/trips", label: "Billets", icon: Ticket },
  { to: "/wallet", label: "Wallet", icon: WalletCards },
  { to: "/profile", label: "Moi", icon: User },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const s = useStore();
  const { session, loading, profile } = useAuth();
  const navigate = useNavigate();
  const wallet = useMyWallet(!!session, session?.user.id);
  const demo = !loading && !session && s.demoMode;
  const profileInitials = session && profile?.id === session.user.id ? initialsOf(profile.fullName) : demo ? me.initials : null;
  useEffect(() => {
    if (!loading && !session && !s.demoMode) navigate({ to: "/login" });
  }, [loading, session, s.demoMode, navigate]);
  return <div className="min-h-screen">
    <a href="#contenu" className="sr-only z-[60] rounded-md border-2 border-ink bg-accent px-3 py-2 text-sm font-bold text-accent-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Aller au contenu</a>
    <header className="sticky top-0 z-30 border-b-2 border-ink bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4">
        <Link to="/app"><Logo /></Link>
        <div className="flex items-center gap-3">
          {(session || demo) && <Link to="/wallet" className="hidden rounded-full border-2 border-ink bg-card px-3 py-1.5 font-mono text-xs font-bold sm:block">{session ? (wallet.isError ? "Wallet" : wallet.data ? `${wallet.data.balance} DH` : "…") : `${s.balance} DH · ${s.points} pts`}</Link>}
          <ThemeToggle />
          {demo && <NotificationsBell />}
          <Link to="/profile" aria-label="Mon profil" className="grid h-10 w-10 place-items-center rounded-full border-2 border-ink bg-avatar-4 font-display text-sm font-extrabold">{profileInitials ?? <User size={17} aria-hidden="true" />}</Link>
        </div>
      </div>
    </header>
    <main id="contenu" className="mx-auto max-w-5xl px-4 pb-32 pt-6">{children}</main>
    <nav aria-label="Navigation principale" className="fixed inset-x-3 bottom-3 z-40 mx-auto max-w-lg rounded-xl border-2 border-ink bg-ink p-1.5 hard">
      <div className="grid grid-cols-5 gap-1">{nav.map(({ to, label, icon: Icon }) =>
        <Link key={to} to={to} className="flex flex-col items-center gap-0.5 rounded-lg py-2 font-mono text-[10px] font-bold uppercase text-ink-muted transition [&.active]:bg-accent [&.active]:text-accent-foreground"><Icon size={19} />{label}</Link>)}
      </div>
    </nav>
  </div>;
}

export function Avatar({ trip, size = "md" }: { trip: Pick<Trip, "initials" | "color">; size?: "md" | "lg" }) {
  return <span className={cn("grid shrink-0 place-items-center rounded-full border-2 border-ink font-display font-extrabold", trip.color, size === "lg" ? "h-16 w-16 text-xl" : "h-10 w-10 text-sm")}>{trip.initials}</span>;
}

const notifIcons: Record<NotifIcon, typeof Bell> = { booking: Ticket, flash: Zap, wallet: WalletCards, route: Car };

const themeCycle: Theme[] = ["ensa", "tanger", "nuit"];
const themeLabel: Record<Theme, string> = { tanger: "Tanger", ensa: "ENSA", nuit: "Nuit" };

export function ThemeToggle() {
  const s = useStore();
  const next = themeCycle[(themeCycle.indexOf(s.theme) + 1) % themeCycle.length] ?? "ensa";
  const Icon = s.theme === "nuit" ? Moon : Palette;
  return <button
    aria-label={`Thème ${themeLabel[s.theme]} : passer à ${themeLabel[next]}`}
    title={`Thème ${themeLabel[s.theme]} — cliquer pour ${themeLabel[next]}`}
    onClick={() => setStore(() => ({ theme: next }))}
    className="relative grid h-10 w-10 place-items-center rounded-full border-2 border-ink bg-card">
    <Icon size={17} />
    {s.theme !== "ensa" && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-ink bg-accent" />}
  </button>;
}

export function NotificationsBell() {
  const s = useStore();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (box.current && !box.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("mousedown", onDown); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const unread = s.notifsRead ? 0 : notifications.length;
  return <div ref={box} className="relative">
    <button aria-label={unread ? `Notifications de démo, ${unread} non lues` : "Notifications de démo"} aria-expanded={open} onClick={() => setOpen((o) => !o)} className="relative grid h-10 w-10 place-items-center rounded-full border-2 border-ink bg-card"><Bell size={17} />{unread > 0 && <span className="absolute -right-1.5 -top-1.5 grid h-5 min-w-5 place-items-center rounded-full border-2 border-ink bg-accent px-1 font-mono text-[10px] font-bold text-accent-foreground">{unread}</span>}</button>
    {open && <div className="absolute right-0 top-12 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-lg border-2 border-ink bg-card p-2 hard-sm">
      <div className="flex items-center justify-between px-2 py-1.5"><p className="font-display text-base font-extrabold">Exemples de notifications</p><button onClick={() => setStore(() => ({ notifsRead: true }))} disabled={s.notifsRead} className="font-mono text-[10px] font-bold uppercase text-primary underline disabled:no-underline disabled:opacity-50">{s.notifsRead ? "Tout est lu" : "Tout marquer comme lu"}</button></div>
      <div className="grid gap-1">{notifications.map((n) => { const Icon = notifIcons[n.icon]; return <div key={n.id} className="flex items-start gap-2.5 rounded-md p-2 hover:bg-background"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-ink bg-primary-soft"><Icon size={14} /></span><div className="min-w-0"><p className="text-sm font-bold">{n.title}</p><p className="text-xs text-muted-foreground">{n.body}</p><p className="mt-0.5 font-mono text-[10px] uppercase text-muted-foreground">{n.time}</p></div></div>; })}</div>
    </div>}
  </div>;
}
export function SeatDots({ trip }: { trip: Trip }) {
  return <span className="flex gap-1" aria-label={`${trip.total - trip.seats}/${trip.total} places prises`}>{Array.from({ length: trip.total ?? trip.seats ?? 0 }, (_, i) =>
    <span key={i} className={cn("h-3 w-3 rounded-full border-[1.5px] border-ink", i < trip.total - trip.seats ? "bg-ink" : "bg-card")} />)}</span>;
}

export function TripCard({ trip, favorite, onToggleFavorite }: { trip: Trip; favorite?: boolean; onToggleFavorite?: () => void }) {
  const full = trip.seats <= 0;
  const toEnsa = trip.slot === "Matin";
  const instantDate = trip.dateISO && isRideSearchDate(trip.dateISO) ? rideSearchDateLabel(trip.dateISO, rideSearchToday()) : trip.date;
  const [firstPickup, ...otherPickups] = trip.pickups.filter((pickup) => pickup.trim());
  return <article className="relative">
    <Link to="/ride/$rideId" params={{ rideId: trip.id }} className="press group relative grid h-full grid-cols-[minmax(0,1fr)_auto] rounded-lg border-2 border-ink bg-card hard-sm">
      <div className="min-w-0 px-3 py-3.5 sm:px-4">
        <div className={cn("flex flex-wrap items-center gap-1.5 text-muted-foreground", onToggleFavorite && "pr-9")}>
          <p className="font-mono text-[11px] font-bold">{instantDate}</p>
          <Tag>{trip.vehicle === "Moto" ? <Bike aria-hidden="true" size={11} /> : <Car aria-hidden="true" size={11} />}{trip.vehicle}</Tag>
        </div>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-2 font-display font-extrabold tracking-tight tabular-nums">
          <span className="text-3xl leading-none"><span className="sr-only">Départ à </span>{trip.time}</span>
          {trip.arrival && <span className="text-base text-muted-foreground"><span aria-hidden="true">→ </span><span className="sr-only">Arrivée à </span>{trip.arrival}</span>}
        </p>
        <p className="mt-1.5 break-words text-sm font-bold">{toEnsa ? trip.from : "ENSA"} <span className="text-primary">→</span> {toEnsa ? "ENSA" : trip.from}</p>
        <div className="mt-2 flex items-start gap-1.5 text-sm">
          <MapPin size={15} aria-hidden="true" className="mt-0.5 shrink-0 text-primary" />
          <span className="min-w-0 break-words">
            {firstPickup ? <><span className="sr-only">Rendez-vous : </span>{firstPickup}</> : "Rendez-vous non précisé"}
            {otherPickups.length > 0 && <span className="ml-1.5 text-xs text-muted-foreground">+ {otherPickups.length} {otherPickups.length === 1 ? "arrêt" : "arrêts"}</span>}
          </span>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <Avatar trip={trip} />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold">{trip.driver}</p>
            <p className="text-[11px] text-muted-foreground">{trip.rating > 0 ? `★ ${trip.rating}` : "Sans avis"}{trip.recurring && " · Récurrent"}</p>
          </div>
        </div>
      </div>
      <div className="relative flex w-[5.4rem] flex-col items-center justify-center gap-3 px-2 py-3 text-center sm:w-24">
        <span aria-hidden="true" className="perforated absolute inset-y-3 left-0 w-[2px]" />
        <p className="font-display text-2xl font-extrabold leading-none">5 <span className="text-sm">DH</span></p>
        <p className={cn("rounded-md px-1.5 py-1 text-xs font-extrabold leading-tight", full ? "bg-background text-muted-foreground" : "bg-accent text-accent-foreground")}>{full ? "Complet" : <>{trip.seats} {trip.seats === 1 ? "place libre" : "places libres"}</>}</p>
      </div>
    </Link>
    {onToggleFavorite && <button type="button" onClick={onToggleFavorite} aria-pressed={!!favorite} aria-label={favorite ? `Retirer le trajet de ${trip.driver} des favoris` : `Ajouter le trajet de ${trip.driver} aux favoris`}
      className="absolute right-[5.7rem] top-1.5 grid h-10 w-10 place-items-center rounded-full border-2 border-ink bg-card sm:right-[6.4rem]"><Heart aria-hidden="true" size={16} className={cn(favorite && "fill-destructive text-destructive")} /></button>}
  </article>;
}

const defaultFilters: RideSearchFilters = { vehicle: "", availableOnly: false, favoritesOnly: false, query: "", sort: "heure" };
const rideLinkClass = "press hard-sm inline-flex h-10 max-w-full items-center justify-center gap-2 rounded-md border-2 border-ink px-3 text-sm font-bold";

function SearchChoice({ selected, children, onClick }: { selected: boolean; children: React.ReactNode; onClick: () => void }) {
  return <button type="button" aria-pressed={selected} onClick={onClick} className={cn(
    "min-h-11 min-w-0 rounded-md border-2 border-ink px-1.5 text-xs font-bold leading-tight sm:text-sm",
    selected ? "bg-primary text-primary-foreground" : "bg-card text-foreground",
  )}>{children}</button>;
}

function RequestLink({ date, from, slot, demo }: { date: string; from: Neighborhood | ""; slot: TripDirection; demo: boolean }) {
  return <Link to="/requests" search={from ? { date, slot, from } : { date, slot }} className={cn(rideLinkClass, "bg-accent text-accent-foreground")}>
    <Megaphone aria-hidden="true" size={15} />{demo ? "Simuler une demande" : "Préparer une demande"}
  </Link>;
}

function RideDiscovery() {
  const s = useStore();
  const { session, loading } = useAuth();
  const dbTrips = useTrips(!!session, session?.user.id);
  const demoTrips = useMemo(() => visibleDemoTrips(s), [s]);
  const source = chooseRideSource({
    authLoading: loading, hasSession: !!session, demoEnabled: s.demoMode, liveStatus: dbTrips.status,
    livePaused: dbTrips.isPaused, liveTrips: dbTrips.data ?? [], demoTrips, blocked: s.blocked,
  });

  const [campusNow, setCampusNow] = useState(() => new Date());
  const today = rideSearchToday(campusNow);
  const [day, setDay] = useState("tomorrow");
  const [customOpen, setCustomOpen] = useState(false);
  const [from, setFrom] = useState<Neighborhood | "">("");
  const [slot, setSlot] = useState<TripDirection>("Matin");
  const [saved, setSaved] = useState<SavedCommute | null>(null);
  const [filters, setFilters] = useState(defaultFilters);

  useEffect(() => {
    try { setSaved(readSavedCommute(window.localStorage.getItem(savedCommuteKey))); } catch { /* Storage can be disabled. */ }
    const refresh = () => setCampusNow(new Date());
    const timer = window.setInterval(refresh, 60_000);
    window.addEventListener("focus", refresh);
    return () => { window.clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);

  const tomorrow = addSearchDays(today, 1);
  const date = day === "tomorrow" ? tomorrow : day === "today" || day < today ? today : day;
  const exactMatches = source.kind === "ready" ? matchingTripRoutes(source.trips, { from, slot, date, today, nowTime: rideSearchTime(campusNow), mode: source.mode }) : [];
  const results = filterRideResults(exactMatches, filters, s.favorites);
  const filterCount = [filters.vehicle, filters.availableOnly, filters.favoritesOnly, filters.query.trim()].filter(Boolean).length;
  const demo = source.kind === "ready" && source.mode === "demo";
  const empty = source.kind === "ready" && results.length === 0;
  const isSaved = !!saved && from === saved.from && slot === saved.slot;

  const storeCommute = (commute: SavedCommute | null) => {
    try {
      if (commute) window.localStorage.setItem(savedCommuteKey, JSON.stringify(commute));
      else window.localStorage.removeItem(savedCommuteKey);
      setSaved(commute);
      toast.success(commute ? "Trajet mémorisé sur cet appareil" : "Trajet mémorisé supprimé", commute ? { description: "C’est un raccourci de recherche, pas une réservation." } : undefined);
    } catch {
      toast.error("Le stockage de cet appareil n’est pas accessible.");
    }
  };
  const toggleFav = (t: Trip) => setStore((x) => ({ favorites: x.favorites.includes(t.id) ? x.favorites.filter((f) => f !== t.id) : [...x.favorites, t.id] }));
  const clearFilters = () => setFilters((prev) => ({ ...defaultFilters, sort: prev.sort }));

  return <>
    <section aria-label="Rechercher un trajet" className="mt-4 rounded-xl border-2 border-ink bg-card p-3.5 hard-sm sm:p-5">
      <div className="grid gap-3.5 sm:gap-4 md:grid-cols-[1.1fr_1.1fr_1fr]">
        <fieldset className="min-w-0">
          <legend className="mb-1.5 font-mono text-[11px] font-bold uppercase tracking-wide">Quand ?</legend>
          <div className="grid grid-cols-3 gap-1.5">
            <SearchChoice selected={date === today} onClick={() => { setDay("today"); setCustomOpen(false); }}>Aujourd’hui</SearchChoice>
            <SearchChoice selected={date === tomorrow} onClick={() => { setDay("tomorrow"); setCustomOpen(false); }}>Demain</SearchChoice>
            <button type="button" aria-expanded={customOpen} aria-controls="ride-custom-date" onClick={() => setCustomOpen((open) => !open)}
              className={cn("flex min-h-11 items-center justify-center gap-1 rounded-md border-2 border-ink px-1 text-xs font-bold leading-tight sm:text-sm", date !== today && date !== tomorrow ? "bg-primary text-primary-foreground" : "bg-card")}>
              <CalendarDays aria-hidden="true" size={13} className="hidden shrink-0 min-[380px]:block" />Autre date
            </button>
          </div>
          <label id="ride-custom-date" hidden={!customOpen} className={cn("mt-2 gap-1", customOpen && "grid")}>
            <span className="text-xs font-bold">Date du trajet</span>
            <input type="date" min={today} value={date} onChange={(e) => {
              const value = e.currentTarget.value;
              if (isRideSearchDate(value) && value >= today) setDay(value);
            }} className={cn(inputClass, "min-w-0")} />
          </label>
        </fieldset>
        <fieldset className="min-w-0">
          <legend className="mb-1.5 font-mono text-[11px] font-bold uppercase tracking-wide">Dans quel sens ?</legend>
          <div className="grid grid-cols-2 gap-1.5">
            <SearchChoice selected={slot === "Matin"} onClick={() => setSlot("Matin")}>Vers l’ENSA</SearchChoice>
            <SearchChoice selected={slot === "Soir"} onClick={() => setSlot("Soir")}>Depuis l’ENSA</SearchChoice>
          </div>
        </fieldset>
        <label className="grid min-w-0 content-start gap-1.5">
          <span className="font-mono text-[11px] font-bold uppercase tracking-wide">Quartier</span>
          <select value={from} onChange={(e) => setFrom(isSearchNeighborhood(e.target.value) ? e.target.value : "")} className={cn(inputClass, "h-11")}>
            <option value="">Tous les quartiers</option>{neighborhoods.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      {(saved || from) && <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-ink/20 pt-2">
        {saved && <div className="inline-flex min-w-0 max-w-full items-center overflow-hidden rounded-md border-2 border-ink">
          <button type="button" onClick={() => { setFrom(saved.from); setSlot(saved.slot); clearFilters(); }} className="inline-flex min-h-10 min-w-0 items-center gap-1.5 bg-primary-soft px-2 text-left text-xs font-bold">
            <Bookmark aria-hidden="true" size={14} className="shrink-0" /><span>Mon trajet · {saved.from}<span className="sr-only"> {saved.slot === "Matin" ? "vers l’ENSA" : "depuis l’ENSA"}</span></span>
          </button>
          <button type="button" onClick={() => storeCommute(null)} aria-label="Oublier mon trajet mémorisé" className="grid min-h-10 w-10 shrink-0 place-items-center border-l-2 border-ink bg-card"><X aria-hidden="true" size={15} /></button>
        </div>}
        {from && !isSaved && <button type="button" onClick={() => storeCommute({ from, slot })} className="inline-flex min-h-10 items-center gap-1.5 rounded-sm text-xs font-bold text-primary underline underline-offset-2">
          <Bookmark aria-hidden="true" size={14} />{saved ? "Mettre à jour mon trajet" : "Mémoriser ce trajet"}
        </button>}
      </div>}
    </section>

    <section aria-labelledby="ride-results-title" className="mt-5">
      <div className="flex flex-wrap items-end justify-between gap-2.5">
        <div>
          <h2 id="ride-results-title" className="font-display text-2xl font-extrabold">Trajets {slot === "Matin" ? "vers l’ENSA" : "depuis l’ENSA"}</h2>
          <p className="text-sm text-muted-foreground"><span className="capitalize">{rideSearchDateLabel(date, today)}</span>{from && ` · ${from}`}</p>
        </div>
        <span role="status" className="font-mono text-xs font-bold text-muted-foreground">
          {source.kind === "ready" && `${results.length} trajet${results.length === 1 ? "" : "s"}${demo ? " de démo" : ""}`}
        </span>
      </div>

      <details className="group mt-3 overflow-hidden rounded-lg border-2 border-ink bg-card">
        <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 px-3 text-sm font-bold [&::-webkit-details-marker]:hidden">
          <SlidersHorizontal aria-hidden="true" size={16} />Filtres{filterCount > 0 && <Tag className="bg-accent text-accent-foreground">{filterCount}</Tag>}
          <ChevronDown aria-hidden="true" size={17} className="ml-auto group-open:rotate-180" />
        </summary>
        <div className="grid gap-3 border-t border-ink p-3 sm:grid-cols-3">
          <label className="grid min-w-0 content-start gap-1.5 text-xs font-bold"><span>Nom ou point de rendez-vous</span>
            <span className="relative"><Search aria-hidden="true" size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <input type="search" value={filters.query} onChange={(e) => setFilters({ ...filters, query: e.target.value })} placeholder="Ex. Rond-point Marjane" className={cn(inputClass, "h-11 pl-9")} />
            </span>
          </label>
          <label className="grid min-w-0 content-start gap-1.5 text-xs font-bold"><span>Véhicule</span>
            <select value={filters.vehicle} onChange={(e) => setFilters({ ...filters, vehicle: e.target.value as RideSearchFilters["vehicle"] })} className={cn(inputClass, "h-11")}>
              <option value="">Tous les véhicules</option><option>Voiture</option><option>Moto</option>
            </select>
          </label>
          <label className="grid min-w-0 content-start gap-1.5 text-xs font-bold"><span>Trier par</span>
            <select value={filters.sort} onChange={(e) => setFilters({ ...filters, sort: e.target.value as TripSort })} className={cn(inputClass, "h-11")}>
              <option value="heure">Départ le plus tôt</option><option value="places">Plus de places libres</option><option value="note">Meilleure note</option>
            </select>
          </label>
          <div className="flex flex-wrap gap-x-4 gap-y-1 sm:col-span-3">
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={filters.availableOnly} onChange={(e) => setFilters({ ...filters, availableOnly: e.target.checked })} className="h-4 w-4 accent-primary" />Places libres seulement</label>
            <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" checked={filters.favoritesOnly} onChange={(e) => setFilters({ ...filters, favoritesOnly: e.target.checked })} className="h-4 w-4 accent-primary" />Favoris seulement</label>
            {filterCount > 0 && <button type="button" onClick={clearFilters} className="min-h-10 text-sm font-bold text-primary underline">Effacer les filtres</button>}
          </div>
        </div>
      </details>

      <div className="mt-3 grid gap-3 md:grid-cols-2">
        {source.kind === "auth-loading" && <p role="status" className="rounded-lg border-2 border-ink bg-card p-4 text-sm md:col-span-2">Vérification de la session…</p>}
        {source.kind === "loading" && <p role="status" className="rounded-lg border-2 border-ink bg-card p-4 text-sm md:col-span-2">Chargement des trajets réels…</p>}
        {source.kind === "signed-out" && <EmptyState title="Connecte-toi pour voir les trajets"><Link to="/login" className={cn(rideLinkClass, "mt-4 bg-primary text-primary-foreground")}>Me connecter</Link></EmptyState>}
        {(source.kind === "error" || source.kind === "offline") && <EmptyState icon={<Compass />} title={source.kind === "offline" ? "Connexion indisponible" : "Impossible de charger les trajets réels"} body="Vérifie ta connexion, puis réessaie. Aucun trajet de démo n’est affiché ici.">
          <Button type="button" variant="paper" className="mt-3" disabled={dbTrips.isFetching} onClick={() => void dbTrips.refetch()}>{dbTrips.isFetching ? "Nouvel essai…" : "Réessayer"}</Button>
        </EmptyState>}
        {source.kind === "ready" && results.map((trip) => <TripCard key={trip.id} trip={trip} favorite={s.favorites.includes(trip.id)} onToggleFavorite={() => toggleFav(trip)} />)}
        {empty && exactMatches.length > 0 && <EmptyState icon={<Compass />} title="Aucun résultat avec ces filtres" body="La recherche trouve des trajets pour ce jour, mais tes filtres les masquent.">
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Button type="button" variant="paper" className="h-10" onClick={clearFilters}>Effacer les filtres</Button>
            {!exactMatches.some((trip) => trip.seats > 0) && <RequestLink date={date} from={from} slot={slot} demo={demo} />}
          </div>
        </EmptyState>}
        {empty && exactMatches.length === 0 && <EmptyState icon={<Compass />} title={demo ? "Aucun trajet de démo pour cette recherche" : "Aucun trajet réel"} body="Aucun départ ne correspond à ce jour, à ce sens et à ce quartier.">
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <RequestLink date={date} from={from} slot={slot} demo={demo} />
            {from && <Button type="button" variant="paper" className="h-10" onClick={() => setFrom("")}>Tous les quartiers</Button>}
          </div>
        </EmptyState>}
        {source.kind === "ready" && results.length > 0 && !exactMatches.some((trip) => trip.seats > 0) && <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border-2 border-dashed border-ink p-3 md:col-span-2">
          <p className="text-sm font-bold">Plus de place libre pour cette recherche.</p><RequestLink date={date} from={from} slot={slot} demo={demo} />
        </div>}
      </div>
    </section>
  </>;
}

export function Dashboard() {
  const s = useStore();
  const { loading, session } = useAuth();
  const driver = s.role === "conducteur";
  const demo = !loading && !session && s.demoMode;

  return <AppShell>
    <section className="grid gap-3 sm:grid-cols-[1fr_16rem] sm:items-end">
      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-mono text-[11px] font-bold uppercase tracking-wider text-muted-foreground">ENSA Tanger</p>
          {demo && <Tag className="bg-accent text-accent-foreground">Mode démo</Tag>}
        </div>
        <h1 className="mt-1 font-display text-4xl font-extrabold leading-tight tracking-tight sm:text-5xl">{driver ? "Proposer un trajet" : "Trouver un trajet"}</h1>
        {demo && !driver && <p className="text-sm text-muted-foreground">Trajets d’exemple, aucune réservation réelle.</p>}
      </div>
      <div role="group" aria-label="Mode" className="grid grid-cols-2 gap-1 rounded-lg border-2 border-ink bg-card p-1 hard-sm">
        {(["passager", "conducteur"] as const).map((role) => <button type="button" key={role} aria-pressed={s.role === role} onClick={() => setStore(() => ({ role }))} className={cn("min-h-10 rounded-md px-2 text-sm font-bold", s.role === role ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{role === "passager" ? "Je cherche" : "Je conduis"}</button>)}
      </div>
    </section>

    {driver ? (!loading && (session || demo) ? <OfferRide /> : null) : <RideDiscovery />}

    <nav aria-label="Raccourcis" className="mt-6 flex flex-wrap gap-2">
      {[{ to: "/requests", label: "Demandes", Icon: Megaphone }, { to: "/groups", label: "Groupes et cotisation", Icon: Fuel }, ...(driver ? [{ to: "/driver", label: "Tableau conducteur", Icon: Gauge }] : [])].map(({ to, label, Icon }) => <Link key={to} to={to} className="press inline-flex min-h-10 items-center gap-1.5 rounded-full border-2 border-ink bg-card px-3.5 text-xs font-bold hard-sm"><Icon aria-hidden="true" size={13} />{label}</Link>)}
    </nav>
  </AppShell>;
}

function OfferRide() {
  const s = useStore();
  const { session, profile } = useAuth();
  const qc = useQueryClient();
  const [done, setDone] = useState<Trip | null>(null);
  const [from, setFrom] = useState<string>(neighborhoods[0]);
  const [date, setDate] = useState(() => addSearchDays(rideSearchToday(), 1));
  const [slot, setSlot] = useState<"Matin" | "Soir">("Matin");
  const [time, setTime] = useState("07:30");
  const [vehicle, setVehicle] = useState<"Voiture" | "Moto">("Voiture");
  const [seats, setSeats] = useState(3);
  const [car, setCar] = useState("");
  const [plate, setPlate] = useState("");
  const [stops, setStops] = useState(["Rond-point Marjane"]);
  const [stop, setStop] = useState("");
  const [recurring, setRecurring] = useState(true);
  const [lastMinute, setLastMinute] = useState(true);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const addStop = () => { const v = stop.trim(); if (v && !stops.includes(v)) { setStops([...stops, v]); setStop(""); } };
  const pickSlot = (v: "Matin" | "Soir") => { setSlot(v); setTime(v === "Matin" ? "07:30" : "17:00"); };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErr(null);
    if (!stops.length) { setErr("Ajoute au moins un pickup sur ta route."); return; }
    const arrival = addMinutes(time, vehicle === "Moto" ? 20 : 27);
    if (!isRideSearchDate(date) || date < rideSearchToday()) { setErr("Choisis une date de départ aujourd’hui ou plus tard."); return; }
    const userId = session?.user.id;
    const name = !session ? me.name : profile?.id === session.user.id ? profile.fullName : null;
    if (!name) { setErr("Ton profil n’est pas encore disponible. Réessaie quand il est chargé."); return; }
    let rideId = `mine-${Date.now()}`;
    if (userId) {
      setBusy(true);
      try {
        rideId = await publishTrip({ userId, driverName: name, from, pickups: stops, date, time, arrival, slot, vehicle, car, plate, ambiance: s.ambiance, seats, recurring, lastMinute });
        void qc.invalidateQueries({ queryKey: ["trips"] });
      } catch (x) {
        setErr(x instanceof Error ? x.message : String(x));
        return;
      } finally {
        setBusy(false);
      }
    }
    const trip: Trip = {
      id: rideId, driver: name, initials: initialsOf(name), status: "Conducteur · toi", rating: 0, trips: 0,
      from, pickups: stops, time, arrival, date: dateLabel(date), dateISO: date, slot, vehicle, car: car || (vehicle === "Moto" ? "Ma moto" : "Ma voiture"), plate: plate || "—",
      seats, total: seats, preference: s.ambiance, color: "bg-avatar-4", recurring, lastMinute,
    };
    if (!session) setStore((x) => ({ published: x.published + 1, myRides: [trip, ...x.myRides] }));
    const route = slot === "Matin" ? `${from} → ENSA` : `ENSA → ${from}`;
    toast.success(session ? "Trajet publié" : "Trajet ajouté à la démo", { description: `${time} · ${route} · ${seats} place${seats > 1 ? "s" : ""}` });
    setDone(trip);
  };

  if (done) return <div className="animate-in zoom-in-95 mt-8 grid place-items-center rounded-xl border-2 border-ink bg-card p-10 text-center hard">
    <Stamp className="h-28 w-28 text-lg">Publié<br />✓</Stamp>
    <h2 className="mt-6 font-display text-3xl font-extrabold">{session ? "Ton trajet est en ligne." : "Ton trajet a été ajouté à la démo."}</h2>
    <p className="mt-2 max-w-sm text-sm text-muted-foreground">{done.total} place{done.total > 1 ? "s" : ""} à 5 DH.{!session && " Aucun départ réel n’a été publié."}</p>
    <div className="mt-6 flex flex-wrap justify-center gap-3"><Button variant="paper" onClick={() => setDone(null)}>Publier un autre</Button><Link to="/ride/$rideId" params={{ rideId: done.id }} className={cn(rideLinkClass, "h-12 bg-primary px-5 text-primary-foreground")}>Voir mon trajet</Link></div>
  </div>;

  return <>
    <form onSubmit={(e) => void submit(e)} className="mt-8 grid gap-6 rounded-xl border-2 border-ink bg-card p-5 hard sm:p-7 md:grid-cols-2">
      <div className="md:col-span-2 flex items-start justify-between gap-3"><div><h2 className="font-display text-3xl font-extrabold">Proposer un trajet</h2><p className="text-sm text-muted-foreground">Ouvert aux étudiants, profs et personnel vérifiés. {!session && " Publication locale de démonstration."}</p></div><Stamp className="h-16 w-16 shrink-0 text-xl">5DH</Stamp></div>
      <Field label="Créneau"><div className="grid grid-cols-2 gap-2">{(["Matin", "Soir"] as const).map((v) => <button key={v} type="button" aria-pressed={slot === v} onClick={() => pickSlot(v)} className={cn("flex h-12 items-center justify-center gap-2 rounded-md border-2 border-ink text-sm font-bold", slot === v ? "bg-primary text-primary-foreground" : "bg-background")}>{v === "Matin" ? <Sun size={16} /> : <Moon size={16} />}{v === "Matin" ? "Aller · vers l’ENSA" : "Retour · depuis l’ENSA"}</button>)}</div></Field>
      <Field label={slot === "Matin" ? "Quartier de départ" : "Quartier d’arrivée"}><select value={from} onChange={(e) => setFrom(e.target.value)} className={inputClass}>{neighborhoods.map((n) => <option key={n}>{n}</option>)}</select></Field>
      <Field label="Jour"><input type="date" required min={rideSearchToday()} value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} /></Field>
      <Field label="Heure de départ"><input type="time" required value={time} onChange={(e) => setTime(e.target.value)} className={inputClass} /></Field>
      <Field label="Véhicule"><div className="grid grid-cols-2 gap-2">{(["Voiture", "Moto"] as const).map((v) => <label key={v} className="flex h-12 items-center justify-center gap-2 rounded-md border-2 border-ink bg-background text-sm font-bold has-[:checked]:bg-primary has-[:checked]:text-primary-foreground has-[:focus-visible]:outline has-[:focus-visible]:outline-2"><input type="radio" name="v" checked={vehicle === v} className="sr-only" onChange={() => { setVehicle(v); setSeats(v === "Moto" ? 1 : 3); }} />{v === "Moto" ? <Bike size={16} /> : <Car size={16} />}{v}</label>)}</div></Field>
      <Field label={`Places : ${seats}`}><input type="range" min={1} max={vehicle === "Moto" ? 1 : 4} value={seats} onChange={(e) => setSeats(+e.target.value)} className="h-12 accent-primary" /></Field>
      <Field label="Modèle (optionnel)"><input value={car} onChange={(e) => setCar(e.target.value)} placeholder={vehicle === "Moto" ? "Yamaha NMAX noire" : "Dacia Sandero blanche"} className={inputClass} /></Field>
      <Field label="Plaque (optionnel)" hint="Visible seulement par les passagers qui réservent."><input value={plate} onChange={(e) => setPlate(e.target.value)} placeholder="45-A-2841" className={inputClass} /></Field>
      <div className="md:col-span-2">
        <Field label="Pickups sur ta route" hint="Les passagers choisiront le plus proche de chez eux.">
          <div className="flex flex-wrap gap-2">{stops.map((p) => <span key={p} className="inline-flex items-center gap-1.5 rounded-full border-2 border-ink bg-primary-soft px-3 py-1 text-xs font-bold"><MapPin size={12} />{p}<button type="button" aria-label={`Retirer ${p}`} onClick={() => setStops(stops.filter((x) => x !== p))}>×</button></span>)}</div>
          <div className="flex gap-2"><input value={stop} onChange={(e) => setStop(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addStop(); } }} placeholder="Ex : Station Shell Boukhalef" className={inputClass} /><Button type="button" variant="ink" aria-label="Ajouter le pickup" onClick={addStop}><Plus size={16} /></Button></div>
        </Field>
      </div>
      <div className="grid gap-2 md:col-span-2 sm:grid-cols-2">
        {([["Trajet récurrent", "Lun. au ven., même horaire", Repeat, recurring, setRecurring], ["Accepter le last minute", "Notifie quand une place est libre", Clock, lastMinute, setLastMinute]] as const).map(([t, d, Icon, on, set]) =>
          <label key={t} className="flex items-center gap-3 rounded-md border-2 border-ink bg-background p-3"><Icon size={18} /><span className="flex-1"><b className="block text-sm">{t}</b><span className="text-xs text-muted-foreground">{d}</span></span><input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="h-5 w-5 accent-primary" /></label>)}
      </div>
      {err && <p role="alert" className="md:col-span-2 rounded-md border-2 border-ink bg-destructive-soft p-3 text-sm font-bold">{err}</p>}
      <Button type="submit" disabled={busy} className="md:col-span-2 h-14 text-base"><Check size={18} />{busy ? "Publication…" : "Publier · 5 DH la place"}</Button>
    </form>

    {!session && s.myRides.length > 0 && <section className="mt-8">
      <h2 className="font-display text-2xl font-extrabold">Mes trajets publiés</h2>
      <div className="mt-3 grid gap-4 md:grid-cols-2">{s.myRides.map((t) => <div key={t.id} className="grid gap-2">
        <TripCard trip={t} />
        <button onClick={() => { setStore((x) => ({ myRides: x.myRides.filter((r) => r.id !== t.id) })); toast("Trajet retiré"); }} className="inline-flex items-center gap-1.5 justify-self-end px-1 text-sm font-bold text-destructive"><Trash2 size={14} />Retirer ce trajet</button>
      </div>)}</div>
    </section>}
  </>;
}
