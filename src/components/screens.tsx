import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, BadgeCheck, Ban, Car, Check, Clock, Coins, Eye, EyeOff, Flag, Fuel, Gauge, Megaphone, Navigation as NavIcon, UserX, GraduationCap, IdCard, Leaf, LogOut, Mail, MapPin, MessageCircle, Music, Navigation, Radio, RotateCcw, Search, Send, Share2, ShieldAlert, ShieldCheck, Star, Timer, Trophy, Users, Wallet, X } from "lucide-react";
import { toast } from "sonner";
import { RouteSketch } from "@/components/route-sketch";
import { RouteMap } from "@/components/route-map";
import { leaderboard, rechargeRequests, reviews, seedReports, transactions, trips, verificationQueue, weeklyStats, type ChatMessage, type Report, type Review, type Trip } from "@/lib/demo-data";
import { bookSeat, cancelBooking, rateTrip, requestRecharge, useMyBookings, useMyWallet, useTrip, type MyBooking } from "@/lib/db";
import { COTISATION_DH, COTISATION_GROUP_ID, chatFor, findDemoTrip, ledgerEntry, resetDemo, setStore, useStore, type Pay } from "@/lib/store";
import { formatMinutes, impactFor } from "@/lib/impact";
import { clockNow, demoReply, qrFor } from "@/lib/trip-utils";
import { friendlyAuthError, isCurrentUser, sendEmailCode, signInWithPassword, signOutUser, signUpWithPassword, useAuth, useIdentity, verifyEmailCode } from "@/lib/auth";
import { AppShell, Avatar, SeatDots, TripCard } from "@/components/prototype";
import { ReportModal } from "@/components/features";
import { useConnectionStatus } from "@/components/native-shell";
import { clearOfflineTickets, makeOfflineTicket, pickupTime, pickupTimeLabel, readOfflineTickets, routeLabel, ticketDateLabel, ticketStorage, writeOfflineTickets, type OfflineTicket } from "@/lib/pickup-ticket";
import { Button, EmptyState, Field, inputClass, Logo, Modal, Stamp, Tag } from "@/components/ui";
import { cn } from "@/lib/utils";
import { Bar, BarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";


/* ---------- AUTH ---------- */
export function Auth({ signup = false }: { signup?: boolean }) {
  const nav = useNavigate();
  const { session } = useAuth();
  const [mode, setMode] = useState<"password" | "code">("password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [cne, setCne] = useState("");
  const [role, setRole] = useState<"passager" | "conducteur">("passager");
  const [token, setToken] = useState("");
  const [codeSent, setCodeSent] = useState(false);
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [showPwd, setShowPwd] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Une session réelle vient de s’ouvrir : la console admin de démo n’est pas un outil de gestion réel.
  useEffect(() => {
    if (!session) return;
    setStore(() => ({ demoMode: false }));
    void nav({ to: "/app" });
  }, [session, nav]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setErr(null);
    try {
      await fn();
    } catch (e) {
      setErr(friendlyAuthError(e instanceof Error ? e.message : "Erreur inconnue."));
    } finally {
      setBusy(false);
    }
  };

  const demo = () => { setStore(() => ({ demoMode: true })); nav({ to: "/app" }); };

  const submitPassword = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (signup) {
        const s = await signUpWithPassword({ email, password, fullName, role, cne });
        if (!s) setSent(true); // confirmation par email activée : pas de session immédiate
      } else {
        await signInWithPassword(email, password);
      }
    });
  };

  const submitCode = (e: React.FormEvent) => {
    e.preventDefault();
    void run(async () => {
      if (!codeSent) { await sendEmailCode(email); setCodeSent(true); }
      else await verifyEmailCode(email, token);
    });
  };

  if (sent) return <AuthFrame><div className="text-center"><Stamp className="h-28 w-28 text-base">Dossier<br />envoyé</Stamp><h1 className="mt-6 font-display text-3xl font-extrabold">Dossier envoyé !</h1><p className="mt-2 text-sm text-muted-foreground">Confirme ton email, puis l’admin vérifie ton CNE et ta carte étudiante (sous 24h). Tu peux déjà explorer.</p><Button className="mt-6 w-full" onClick={demo}>Explorer en attendant</Button></div></AuthFrame>;

  return <AuthFrame>
    <h1 className="font-display text-4xl font-extrabold">{signup ? "Rejoindre la ligne." : "Re-salam."}</h1>
    <p className="mt-1 text-sm text-muted-foreground">{signup ? "Étudiants, profs et personnel ENSA uniquement." : "Connecte-toi par code email ou mot de passe."}</p>

    {!signup && <div className="mt-6 inline-flex w-full rounded-full border-2 border-ink bg-card p-1">
      {([["password", "Mot de passe"], ["code", "Code email"]] as const).map(([k, l]) =>
        <button key={k} type="button" onClick={() => { setMode(k); setErr(null); setCodeSent(false); }} className={cn("flex-1 rounded-full px-4 py-2 text-sm font-bold", mode === k ? "bg-ink text-ink-foreground" : "")}>{l}</button>)}
    </div>}

    {err && <p role="alert" className="mt-4 rounded-md border-2 border-ink bg-destructive-soft p-3 text-sm font-bold">{err}</p>}

    {(!signup && mode === "code") ? <form className="mt-6 grid gap-4" onSubmit={submitCode}>
      <Field label="Email institutionnel"><input required type="email" autoComplete="email" className={inputClass} placeholder="prenom.nom@etu.uae.ac.ma" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      {codeSent && <Field label="Code à 6 chiffres" hint="Vérifie ta boîte mail (et les spams)."><input required inputMode="numeric" autoComplete="one-time-code" maxLength={6} className={inputClass} placeholder="123456" value={token} onChange={(e) => setToken(e.target.value)} /></Field>}
      <Button type="submit" className="mt-2 h-14" disabled={busy}>{busy ? "…" : codeSent ? "Valider le code" : "Recevoir un code"} <ArrowRight size={17} /></Button>
      {codeSent && <button type="button" onClick={() => { setCodeSent(false); setToken(""); }} className="text-center font-mono text-[10px] uppercase text-muted-foreground underline">Changer d’email</button>}
    </form> : <form className="mt-6 grid gap-4" onSubmit={submitPassword}>
      {signup && <Field label="Nom complet"><input required className={inputClass} placeholder="Amine Benali" value={fullName} onChange={(e) => setFullName(e.target.value)} /></Field>}
      <Field label="Email institutionnel" hint={signup ? "Seuls @etu.uae.ac.ma et @uae.ac.ma sont acceptés." : undefined}><input required type="email" autoComplete="email" className={inputClass} placeholder="prenom.nom@etu.uae.ac.ma" value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
      <Field label="Mot de passe" hint={signup ? "6 caractères minimum." : undefined}><span className="relative block"><input required minLength={signup ? 6 : undefined} type={showPwd ? "text" : "password"} autoComplete={signup ? "new-password" : "current-password"} className={cn(inputClass, "pr-12")} placeholder="••••••••" value={password} onChange={(e) => setPassword(e.target.value)} /><button type="button" aria-label={showPwd ? "Masquer le mot de passe" : "Afficher le mot de passe"} aria-pressed={showPwd} onClick={() => setShowPwd((v) => !v)} className="absolute right-2 top-1/2 grid h-8 w-8 -translate-y-1/2 place-items-center rounded-full">{showPwd ? <EyeOff size={16} /> : <Eye size={16} />}</button></span></Field>
      {signup && <>
        <Field label="CNE ou matricule (prof / personnel)"><input className={inputClass} placeholder="R136724519" value={cne} onChange={(e) => setCne(e.target.value)} /></Field>
        <div><p className="font-mono text-[11px] font-bold uppercase">Je m’inscris comme</p><div className="mt-2 grid grid-cols-2 gap-2">{(["passager", "conducteur"] as const).map((r) => <button key={r} type="button" aria-pressed={role === r} onClick={() => setRole(r)} className={cn("rounded-md border-2 border-ink py-2.5 text-sm font-bold capitalize", role === r && "bg-primary text-primary-foreground")}>{r}</button>)}</div></div>
      </>}
      <Button type="submit" className="mt-2 h-14" disabled={busy}>{busy ? "…" : signup ? "Créer mon compte" : "Entrer"} <ArrowRight size={17} /></Button>
    </form>}

    <div className="my-5 flex items-center gap-3"><span className="h-0.5 flex-1 bg-ink/20" /><span className="font-mono text-[10px] uppercase text-muted-foreground">ou</span><span className="h-0.5 flex-1 bg-ink/20" /></div>
    <Button variant="paper" className="w-full" onClick={demo}><Users size={16} />Entrer en mode démo (Amine)</Button>

    <p className="mt-6 text-center text-sm">{signup ? <>Déjà membre ? <Link to="/login" className="font-bold text-primary underline">Connexion</Link></> : <>Nouveau ? <Link to="/signup" className="font-bold text-primary underline">Créer un compte</Link></>}</p>
  </AuthFrame>;
}
function AuthFrame({ children }: { children: React.ReactNode }) {
  return <div className="grid min-h-screen lg:grid-cols-2">
    <aside className="relative hidden overflow-hidden border-r-2 border-ink bg-primary p-10 text-primary-foreground lg:flex lg:flex-col lg:justify-between">
      <Link to="/"><Logo invert /></Link>
      <p className="font-display text-6xl font-extrabold leading-[.9]">Même route.<br />Même école.<br /><span className="text-accent">5 dirhams.</span></p>
      <div className="flex gap-3">{trips.slice(0, 4).map((t) => <Avatar key={t.id} trip={t} />)}<span className="self-center text-sm">+ 300 membres vérifiés</span></div>
    </aside>
    <main className="flex items-center justify-center p-5"><div className="w-full max-w-md rounded-xl border-2 border-ink bg-card p-6 hard sm:p-8"><Link to="/" className="mb-6 block lg:hidden"><Logo /></Link>{children}</div></main>
  </div>;
}

/* ---------- RIDE DETAIL ---------- */
const SEAT_PRICE = 5;

function PickupSummary({ pickup, time, departure }: { pickup: string; time: string | null; departure?: string | null }) {
  return <dl className="grid gap-2 rounded-md border-2 border-ink bg-background p-3 text-sm sm:grid-cols-[1fr_auto]">
    <div className="min-w-0"><dt className="font-mono text-[10px] font-bold uppercase text-muted-foreground">Point de rendez-vous</dt><dd className="break-words font-bold">{pickup || "Non renseigné"}</dd></div>
    <div><dt className="font-mono text-[10px] font-bold uppercase text-muted-foreground">Heure de prise en charge</dt><dd className="font-bold tabular-nums">{pickupTimeLabel(time)}</dd>{!time && departure && <dd className="text-xs text-muted-foreground">Départ du trajet prévu à {departure}</dd>}</div>
  </dl>;
}

export function RideDetail({ rideId }: { rideId: string }) {
  const { session, loading } = useAuth();
  const s = useStore();
  const userId = session?.user.id;
  const detail = useTrip(rideId, !!userId);
  const mine = useMyBookings(!!userId, userId);
  const wallet = useMyWallet(!!userId, userId);
  const back = <Link to="/app" className="inline-flex items-center gap-1 font-mono text-xs font-bold uppercase"><ArrowLeft size={14} />Retour</Link>;
  if (loading || (session && detail.isLoading)) return <AppShell>{back}<p className="mt-6 font-mono text-xs uppercase text-muted-foreground">Chargement du trajet…</p></AppShell>;
  const t = session ? detail.data?.trip : s.demoMode ? findDemoTrip(s, rideId) : undefined;
  if (!t) return <AppShell>{back}<div className="mt-6 grid"><EmptyState title="Trajet indisponible."><Link to="/app"><Button className="mt-4">Voir les trajets</Button></Link></EmptyState></div></AppShell>;
  const booking = session
    ? mine.data?.find((b) => b.trip.id === rideId && b.status === "confirmé")
    : s.bookings.find((b) => b.tripId === rideId && b.status === "confirmé");
  const balance = session ? wallet.data?.balance ?? 0 : s.balance;
  return <RideDetailBody key={`${userId ?? "demo"}:${t.id}`} t={t} rideId={rideId} session={!!session} userId={userId ?? null}
    dbReviews={session ? detail.data?.reviews ?? [] : []}
    confirmedPickup={booking?.pickup}
    liveBookingReady={!session || (mine.isSuccess && wallet.isSuccess && !!detail.data?.driverId)}
    balance={balance} />;
}

function RideDetailBody({ t, rideId, session, userId, dbReviews, confirmedPickup, liveBookingReady, balance }: {
  t: Trip; rideId: string; session: boolean; userId: string | null;
  dbReviews: Review[]; confirmedPickup: string | undefined; liveBookingReady: boolean; balance: number;
}) {
  const s = useStore();
  const nav = useNavigate();
  const qc = useQueryClient();
  const online = useConnectionStatus();
  const [chosenPickup, setPickup] = useState(t.pickups[0] ?? "");
  const [payChoice, setPay] = useState<Pay>("wallet");
  const [report, setReport] = useState(false);
  const revs = session ? dbReviews : (reviews[t.id] ?? []);
  const [confirmation, setConfirmation] = useState<{ pickup: string; time: string | null; pay: Pay } | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const booked = confirmedPickup !== undefined;
  const pickup = confirmedPickup ?? (t.pickups.includes(chosenPickup) ? chosenPickup : t.pickups[0] ?? "");
  const time = pickupTime(t, pickup, !session);
  const pay: Pay = session ? "wallet" : payChoice;
  const lowWallet = balance < SEAT_PRICE;
  const lowPoints = !session && s.points < 50;
  const reserve = async () => {
    setErr(null);
    if (busy || booked || t.seats <= 0 || !pickup) return;
    if (session && (online === false || !liveBookingReady)) {
      setErr("La réservation est indisponible. Réessaie avec une connexion active.");
      return;
    }
    if (pay === "wallet" && lowWallet) { setErr("Solde insuffisant : recharge ton wallet."); return; }
    if (pay === "points" && lowPoints) { setErr("Pas assez de points : il en faut 50 pour un trajet."); return; }
    if (pay === "cotisation" && !s.joinedGroups.includes(COTISATION_GROUP_ID)) { setErr("Rejoins d’abord la cotisation essence depuis Groupes ou Wallet."); return; }
    if (session) {
      if (!userId) { setErr("Connecte-toi pour réserver."); return; }
      setBusy(true);
      try {
        await bookSeat({ tripId: rideId, userId, pickup, pay, label: `Trajet ${routeLabel(t)}` });
        if (!isCurrentUser(userId)) return;
        const storage = ticketStorage();
        const ticket = makeOfflineTicket(t, pickup);
        if (storage && ticket) writeOfflineTickets(storage, userId, [...readOfflineTickets(storage, userId), ticket]);
        setConfirmation({ pickup, time, pay });
        void Promise.all([
          qc.invalidateQueries({ queryKey: ["my-bookings"] }),
          qc.invalidateQueries({ queryKey: ["my-wallet"] }),
          qc.invalidateQueries({ queryKey: ["trips"] }),
          qc.invalidateQueries({ queryKey: ["trip", rideId] }),
        ]);
      } catch (e) {
        if (isCurrentUser(userId)) setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setBusy(false);
      }
      return;
    }
    setStore((x) => ({
      balance: pay === "wallet" ? x.balance - SEAT_PRICE : x.balance,
      points: pay === "points" ? x.points - 50 : x.points,
      bookings: [{ tripId: t.id, pay, pickup, status: "confirmé" }, ...x.bookings],
      ledger: pay === "wallet" ? [ledgerEntry(`Trajet ${routeLabel(t)}`, -SEAT_PRICE, "trajet"), ...x.ledger] : x.ledger,
    }));
    setConfirmation({ pickup, time, pay });
  };
  const shareRide = async () => {
    const url = new URL(`/ride/${encodeURIComponent(t.id)}`, window.location.origin).href;
    try {
      if (typeof navigator.share === "function") await navigator.share({ title: "Fiche du trajet Rkeb", url });
      else { await navigator.clipboard.writeText(url); toast.success("Lien de la fiche copié"); }
    } catch {
      // partage annulé ou indisponible
    }
  };
  return <AppShell>
    <Link to="/app" className="inline-flex items-center gap-1 font-mono text-xs font-bold uppercase"><ArrowLeft size={14} />Retour</Link>
    <div className="mt-4 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
      <div className="grid gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div><p className="font-mono text-xs font-bold uppercase text-muted-foreground">{t.date} · {t.vehicle}</p><h1 className="font-display text-5xl font-extrabold tracking-tight">{t.time} <span className="text-primary">→</span> {t.arrival}</h1><p className="mt-1 text-sm font-semibold">{routeLabel(t)}</p></div>
          <Tag className={session ? "" : "bg-accent text-accent-foreground"}>{session ? "Horaires planifiés" : "Trajet de démo"}</Tag>
        </div>
        <RouteMap from={t.from} stops={t.pickups ?? []} evening={t.slot === "Soir"} />
        <div className="rounded-lg border-2 border-ink bg-card p-5">
          <fieldset disabled={booked || busy}>
            <legend className="font-display text-xl font-extrabold">{booked ? "Ton point de rendez-vous" : "Choisis ton point de rendez-vous"}</legend>
            {booked ? <div className="mt-3"><PickupSummary pickup={pickup} time={time} departure={t.time} /></div> :
              <div className="mt-3 grid gap-2">{t.pickups.map((p, i) => <label key={p} className="flex items-center gap-3 rounded-md border-2 border-ink p-3 has-[:checked]:bg-primary-soft">
                <input type="radio" name="pickup" checked={pickup === p} onChange={() => setPickup(p)} className="accent-primary" /><span aria-hidden="true" className="grid h-6 w-6 shrink-0 place-items-center rounded-full border-2 border-ink font-mono text-[10px] font-bold">{i + 1}</span><span className="min-w-0 flex-1 break-words text-sm font-bold">{p}</span><span className="max-w-28 text-right font-mono text-xs text-muted-foreground">{pickupTimeLabel(pickupTime(t, p, !session))}</span></label>)}
                {!t.pickups.length && <p className="text-sm text-muted-foreground">Aucun point de rendez-vous n’a été renseigné.</p>}
              </div>}
          </fieldset>
          {!session && <p className="mt-2 text-xs text-muted-foreground">Horaires d’exemple pour la démonstration.</p>}
        </div>
        <button onClick={() => void shareRide()} className="press flex items-center justify-center gap-2 rounded-lg border-2 border-ink bg-card py-4 font-bold hard-sm"><Share2 size={18} />Partager la fiche du trajet</button>
      </div>
      <aside className="grid content-start gap-5">
        <div className="rounded-lg border-2 border-ink bg-card p-5 hard-sm">
          <div className="flex items-center gap-3"><Avatar trip={t} size="lg" /><div><p className="flex items-center gap-1 font-display text-xl font-extrabold">{t.driver}{!session && <BadgeCheck size={18} className="text-primary" />}</p><p className="font-mono text-[11px] uppercase text-muted-foreground">{t.status} · {t.rating > 0 ? `★ ${t.rating}` : "Non noté"}{!session && ` · ${t.trips} trajets`}</p></div></div>
          <dl className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-md border-2 border-ink bg-ink text-sm">
            {[["Véhicule", t.car || "—"], ["Plaque", (!session || booked) && t.plate ? t.plate : "—"], ["Places", `${t.total - t.seats}/${t.total} prises`], ["Ambiance", t.preference]].map(([k, v]) => <div key={k} className="bg-card p-2.5"><dt className="font-mono text-[10px] uppercase text-muted-foreground">{k}</dt><dd className="font-bold">{v}</dd></div>)}
          </dl>
          {!session && <><Link to="/chat/$tripId" params={{ tripId: t.id }} className="mt-3 flex items-center justify-center gap-2 rounded-md border-2 border-ink py-2.5 text-sm font-bold"><MessageCircle size={16} />Écrire (sans partager ton numéro)</Link>
          <div className="mt-3 flex justify-center gap-4"><button onClick={() => setReport(true)} className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground underline"><Flag size={12} />Signaler</button><button onClick={() => { setStore((x) => ({ blocked: x.blocked.includes(t.driver) ? x.blocked : [...x.blocked, t.driver] })); toast(`${t.driver} bloqué·e`, { description: "Ses trajets disparaissent de ta recherche." }); nav({ to: "/app" }); }} className="inline-flex items-center gap-1.5 text-xs font-bold text-muted-foreground underline"><UserX size={12} />Bloquer</button></div></>}
        </div>
        {revs.length > 0 && <div className="rounded-lg border-2 border-ink bg-card p-5 hard-sm">
          <h2 className="font-display text-xl font-extrabold">Ils en parlent</h2>
          <div className="mt-3 grid gap-2">{revs.map((r, i) => <div key={i} className="rounded-md border-2 border-ink bg-background p-3"><p className="flex gap-0.5" aria-label={`${r.stars} étoiles`}>{[1, 2, 3, 4, 5].map((n) => <Star key={n} size={14} className={cn(n <= r.stars ? "fill-accent" : "")} />)}</p><p className="mt-1 text-sm">“{r.text}”</p><p className="mt-1 font-mono text-[10px] uppercase text-muted-foreground">{r.name}</p></div>)}</div>
        </div>}
        <div className="rounded-lg border-2 border-ink bg-card p-5 hard-sm">
          <h2 className="font-display text-xl font-extrabold">{booked ? "Ma réservation" : "Payer ma place"}</h2>
          {!booked && <div className="mt-3 grid gap-2">{([["wallet", "Wallet", `${SEAT_PRICE} DH · solde ${balance} DH${lowWallet ? " · insuffisant" : ""}`, Coins], ["points", "Carte de points", `50 pts · tu as ${s.points}`, Star], ["cotisation", "Cotisation essence", `${COTISATION_DH} DH/semaine avec le groupe`, Fuel]] as const).filter(([k]) => !session || k === "wallet").map(([k, l, d, I]) =>
            <button key={k} aria-pressed={pay === k} disabled={busy} onClick={() => setPay(k)} className={cn("flex items-center gap-3 rounded-md border-2 border-ink p-3 text-left", pay === k && "bg-ink text-ink-foreground")}><I size={18} /><span className="flex-1"><b className="block text-sm">{l}</b><span className="text-xs opacity-70">{d}</span></span>{pay === k && <Check size={16} />}</button>)}
          </div>}
          {err && <p role="alert" className="mt-4 rounded-md border-2 border-ink bg-destructive-soft p-3 text-sm font-bold">{err}</p>}
          {booked ? <Link to="/trips" className="mt-4 inline-flex w-full justify-center rounded-md border-2 border-ink bg-accent p-3 font-bold text-accent-foreground">Déjà réservé · voir mon billet</Link>
            : <>
              <div className="mt-4"><PickupSummary pickup={pickup} time={time} departure={t.time} /></div>
              <p className="mt-3 text-sm font-bold">{SEAT_PRICE} DH la place{pay === "points" ? " · paiement en points (démo)" : pay === "cotisation" ? " · couvert par la cotisation (démo)" : ""}</p>
              {session && online === false && <p className="mt-1 text-sm text-muted-foreground">Reconnecte-toi pour réserver.</p>}
              {session && online !== false && !liveBookingReady && <p className="mt-1 text-sm text-muted-foreground">La réservation n’est pas disponible pour le moment.</p>}
              <Button className="mt-2 h-14 w-full text-base" disabled={busy || !t.seats || !pickup || (session && (!liveBookingReady || online === false))} onClick={() => void reserve()}>{busy ? "Réservation…" : !t.seats ? "Complet" : "Réserver ma place"}</Button>
            </>}
        </div>
      </aside>
    </div>
    <Modal open={confirmation !== null} onClose={() => setConfirmation(null)} title={session ? "Place réservée" : "Réservation de démonstration"}>
      {confirmation && <>
        <PickupSummary pickup={confirmation.pickup} time={confirmation.time} departure={t.time} />
        {!session && <p className="mt-2 text-sm text-muted-foreground">Aucune place réelle réservée, aucun conducteur contacté.</p>}
        <div className="mt-5 flex gap-2"><Button variant="paper" className="flex-1" onClick={() => setConfirmation(null)}>Fermer</Button><Button className="flex-1" onClick={() => nav({ to: "/trips" })}>Mon billet</Button></div>
      </>}
    </Modal>
    {!session && <ReportModal open={report} onClose={() => setReport(false)} target={t.driver} tripId={t.id} />}
  </AppShell>;
}

/* ---------- TRIPS ---------- */
export function TripsPage() {
  const { session, loading } = useAuth();
  const s = useStore();
  if (loading) return <AppShell><p className="text-sm text-muted-foreground">Chargement de tes billets…</p></AppShell>;
  if (!session && !s.demoMode) return <AppShell><EmptyState title="Connecte-toi pour voir tes billets." /></AppShell>;
  return <TripsBody key={session?.user.id ?? "demo"} userId={session?.user.id ?? null} />;
}

function TripsBody({ userId }: { userId: string | null }) {
  const s = useStore();
  const qc = useQueryClient();
  const online = useConnectionStatus();
  const mine = useMyBookings(!!userId, userId ?? undefined);
  const [tab, setTab] = useState<"next" | "past">("next");
  const [err, setErr] = useState<string | null>(null);
  const [rated, setRated] = useState<Record<string, number>>({});
  type Row = { key: string; t: Trip; pickup: string; pay: Pay; status: "confirmé" | "terminé" | "annulé"; stars: number; rateable: boolean; driverId: string | null; past: boolean };
  const [ticketRow, setTicketRow] = useState<Row | null>(null);
  const [toCancel, setToCancel] = useState<Row | null>(null);
  const [cancelling, setCancelling] = useState(false);
  const offline = !!userId && (online === false || mine.isPaused);

  useEffect(() => {
    if (offline) {
      setTicketRow(null);
      setToCancel(null);
    }
  }, [offline]);

  useEffect(() => {
    if (!userId || online !== true || !mine.isSuccess || !mine.isFetchedAfterMount || !isCurrentUser(userId)) return;
    const storage = ticketStorage();
    if (!storage) return;
    writeOfflineTickets(storage, userId, mine.data.flatMap((b) => {
      if (b.status !== "confirmé" || b.past) return [];
      const ticket = makeOfflineTicket(b.trip, b.pickup);
      return ticket ? [ticket] : [];
    }), new Date(mine.dataUpdatedAt));
  }, [userId, online, mine.isSuccess, mine.isFetchedAfterMount, mine.data, mine.dataUpdatedAt]);

  const rows: Row[] = userId
    ? (mine.data ?? []).map((b) => ({
        key: b.id, t: b.trip, pickup: b.pickup, pay: b.pay, status: b.status,
        stars: rated[b.trip.id] ?? 0,
        rateable: b.status === "terminé" || (b.past && b.status === "confirmé"),
        driverId: b.driverId,
        past: b.past,
      }))
    : s.bookings.flatMap((b, i) => {
        const t = findDemoTrip(s, b.tripId);
        return t ? [{ key: b.tripId + i, t, pickup: b.pickup, pay: b.pay, status: b.status, stars: b.rated ?? 0, rateable: b.status === "terminé", driverId: null, past: false }] : [];
      });
  const upcoming = (r: Row) => r.status === "confirmé" && !r.past;
  const list = rows.filter((r) => tab === "next" ? upcoming(r) : !upcoming(r));
  const cancel = async (r: Row) => {
    if (cancelling || offline) return;
    setToCancel(null);
    if (userId) {
      setErr(null);
      setCancelling(true);
      try {
        const refund = await cancelBooking({ bookingId: r.key, userId, pay: r.pay, refundLabel: `Remboursement : ${routeLabel(r.t)}` });
        if (!isCurrentUser(userId)) return;
        const storage = ticketStorage();
        if (storage) clearOfflineTickets(storage, userId);
        qc.setQueryData<MyBooking[]>(["my-bookings", userId], (existing) =>
          existing?.map((b) => b.id === r.key ? { ...b, status: "annulé" } : b));
        toast.success("Billet annulé", { description: refund > 0 ? `${refund} DH crédités sur ton wallet.` : undefined });
        void Promise.all([
          qc.invalidateQueries({ queryKey: ["my-bookings"] }),
          qc.invalidateQueries({ queryKey: ["my-wallet"] }),
          qc.invalidateQueries({ queryKey: ["trip", r.t.id] }),
          qc.invalidateQueries({ queryKey: ["trips"] }),
        ]);
      } catch (e) {
        if (isCurrentUser(userId)) setErr(e instanceof Error ? e.message : String(e));
      } finally {
        setCancelling(false);
      }
      return;
    }
    setStore((x) => ({
      bookings: x.bookings.map((b) => (b.tripId === r.t.id && b.status === "confirmé" ? { ...b, status: "annulé" } : b)),
      balance: r.pay === "wallet" ? x.balance + SEAT_PRICE : x.balance,
      points: r.pay === "points" ? x.points + 50 : x.points,
      ledger: r.pay === "wallet" ? [ledgerEntry(`Remboursement : ${routeLabel(r.t)}`, SEAT_PRICE, "remboursement"), ...x.ledger] : x.ledger,
    }));
    toast.success("Billet de démo annulé", { description: r.pay === "wallet" ? "5 DH fictifs recrédités." : r.pay === "points" ? "50 points de démo recrédités." : undefined });
  };
  const rate = (r: Row, n: number) => {
    if (offline) return;
    if (userId) {
      if (r.driverId) {
        void rateTrip({ driverId: r.driverId, userId, tripId: r.t.id, stars: n })
          .then(() => {
            if (!isCurrentUser(userId)) return;
            setRated((x) => ({ ...x, [r.t.id]: n }));
            toast.success("Merci pour ta note");
            void Promise.all([qc.invalidateQueries({ queryKey: ["trips"] }), qc.invalidateQueries({ queryKey: ["trip", r.t.id] })]);
          })
          .catch((e) => { if (isCurrentUser(userId)) setErr(e instanceof Error ? e.message : String(e)); });
      }
      return;
    }
    setRated((x) => ({ ...x, [r.t.id]: n }));
    setStore((x) => ({ bookings: x.bookings.map((b) => (b.tripId === r.t.id ? { ...b, rated: n } : b)) }));
  };

  if (offline) {
    const storage = ticketStorage();
    const tickets = storage ? readOfflineTickets(storage, userId) : [];
    return <AppShell>
      <h1 className="font-display text-5xl font-extrabold">Mes billets</h1>
      <p role="status" className="mt-3 text-sm text-muted-foreground">Copie hors ligne · dernière réservation confirmée sur cet appareil. Aucun changement récent ne peut être vérifié.</p>
      <div className="mt-6 grid gap-4 md:grid-cols-2">
        {tickets.map((ticket, i) => <OfflineTicketCard key={i} ticket={ticket} />)}
        {!tickets.length && <EmptyState title="Aucun billet enregistré sur cet appareil." body="Ouvre un billet en ligne pour pouvoir consulter ses détails à la prochaine coupure." />}
      </div>
    </AppShell>;
  }

  const qrData = ticketRow && !userId ? qrFor(ticketRow.key) : null;
  const nextCount = rows.filter(upcoming).length;
  return <AppShell>
    <h1 className="font-display text-5xl font-extrabold">Mes billets</h1>
    {!userId && <p className="mt-2 text-sm text-muted-foreground">Billets de démonstration · aucune place réelle n’est réservée.</p>}
    <div role="tablist" aria-label="Billets" className="mt-5 inline-flex rounded-full border-2 border-ink bg-card p-1">{([["next", `À venir${nextCount ? ` (${nextCount})` : ""}`], ["past", "Historique"]] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("rounded-full px-5 py-2 text-sm font-bold", tab === k && "bg-ink text-ink-foreground")}>{l}</button>)}</div>
    {err && <p role="alert" className="mt-4 rounded-md border-2 border-ink bg-destructive-soft p-3 text-sm font-bold">{err}</p>}
    <div className="mt-6 grid gap-5 md:grid-cols-2">
      {list.map((r) => <div key={r.key} className="grid gap-2">
        <TripCard trip={r.t} />
        <PickupSummary pickup={r.pickup} time={pickupTime(r.t, r.pickup, !userId)} departure={r.t.time} />
        <div className="flex flex-wrap items-center gap-2 px-1">
          <Tag>{r.pay === "wallet" ? "Wallet" : r.pay === "points" ? "Points" : "Cotisation"}</Tag>
          {r.status === "annulé" && <Tag className="bg-destructive-soft">Annulé</Tag>}
          <span className="flex-1" />
          {upcoming(r) && <>{!userId && <Link to="/track/$tripId" params={{ tripId: r.t.id }} className="inline-flex items-center gap-1 text-sm font-bold text-primary underline"><NavIcon size={13} />Parcours simulé</Link>}<button onClick={() => setTicketRow(r)} className="text-sm font-bold text-primary underline">{userId ? "Voir le billet" : "Billet de démo"}</button><button onClick={() => setToCancel(r)} disabled={cancelling} className="text-sm font-bold text-destructive">Annuler</button></>}
          {r.rateable && (!userId || r.driverId) && <span className="flex gap-0.5" role="group" aria-label="Noter le conducteur">{[1, 2, 3, 4, 5].map((n) => <button key={n} onClick={() => rate(r, n)} aria-label={`${n} étoile${n > 1 ? "s" : ""}`}><Star size={20} className={cn(r.stars >= n ? "fill-accent" : "")} /></button>)}</span>}
        </div>
      </div>)}
      {userId && mine.isPending && <p className="text-sm text-muted-foreground">Chargement de tes billets…</p>}
      {userId && mine.isError && <EmptyState title="Impossible de charger tes billets."><Button onClick={() => void mine.refetch()} className="mt-4">Réessayer</Button></EmptyState>}
      {!list.length && (!userId || mine.isSuccess) && <EmptyState title={tab === "next" ? "Aucun billet à venir." : "Aucun trajet passé."} body={tab === "next" ? "Tes réservations confirmées apparaissent ici." : "Tes trajets terminés et annulés apparaîtront ici."}><Link to="/app"><Button className="mt-4">Trouver un trajet</Button></Link></EmptyState>}
    </div>
    <Modal open={ticketRow !== null} onClose={() => setTicketRow(null)} title={userId ? "Billet confirmé" : "Billet de démonstration"}>
      {ticketRow && <>
        <p className="mb-3 text-sm font-bold">{routeLabel(ticketRow.t)} · {ticketRow.t.dateISO ? ticketDateLabel(ticketRow.t.dateISO) : ticketRow.t.date}</p>
        <PickupSummary pickup={ticketRow.pickup} time={pickupTime(ticketRow.t, ticketRow.pickup, !userId)} departure={ticketRow.t.time} />
        <p className="mt-3 text-sm"><b>Véhicule :</b> {ticketRow.t.car || ticketRow.t.vehicle}{ticketRow.t.plate && ` · ${ticketRow.t.plate}`}</p>
        {qrData && <div className="mt-4 border-t-2 border-ink pt-4">
          <div aria-hidden="true" className="mx-auto grid w-32 grid-cols-9 gap-0.5 rounded-md border-2 border-ink bg-white p-2">{qrData.cells.map((on, i) => <span key={i} className={cn("aspect-square", on ? "bg-black" : "")} />)}</div>
          <p className="mt-2 text-center font-mono text-base font-bold">{qrData.code}</p>
          <p className="text-center text-xs text-muted-foreground">Code illustratif non scannable. Il ne valide aucun embarquement.</p>
        </div>}
      </>}
    </Modal>
    <Modal open={!!toCancel} onClose={() => setToCancel(null)} title={userId ? "Annuler ce billet ?" : "Annuler ce billet de démo ?"}>
      {toCancel && <>
        <p className="text-sm">{routeLabel(toCancel.t)} · {toCancel.pickup} · {pickupTimeLabel(pickupTime(toCancel.t, toCancel.pickup, !userId))}.</p>
        {userId && <p className="mt-2 text-sm text-muted-foreground">Un débit lié à ce billet pourra être recrédité sur le wallet.</p>}
        <div className="mt-5 flex gap-2"><Button variant="paper" className="flex-1" onClick={() => setToCancel(null)}>Garder</Button><Button variant="danger" className="flex-1" onClick={() => void cancel(toCancel)}>Annuler le billet</Button></div>
      </>}
    </Modal>
  </AppShell>;
}

function OfflineTicketCard({ ticket }: { ticket: OfflineTicket }) {
  return <article className="rounded-lg border-2 border-ink bg-card p-4 hard-sm">
    <h2 className="font-display text-xl font-extrabold">{ticket.route}</h2>
    <p className="mb-3 text-sm text-muted-foreground">{ticketDateLabel(ticket.date)} · {ticket.vehicle}</p>
    <PickupSummary pickup={ticket.pickup} time={null} departure={ticket.departure} />
  </article>;
}

/* ---------- WALLET ---------- */
export function WalletPage() {
  const s = useStore();
  const { session, loading } = useAuth();
  if (loading) return <AppShell><p className="text-sm text-muted-foreground">Chargement du wallet…</p></AppShell>;
  if (!session && !s.demoMode) return <AppShell><EmptyState title="Connecte-toi pour voir ton wallet." /></AppShell>;
  return <WalletBody key={session?.user.id ?? "demo"} userId={session?.user.id ?? null} />;
}

function WalletBody({ userId }: { userId: string | null }) {
  const s = useStore();
  const session = !!userId;
  const online = useConnectionStatus();
  const w = useMyWallet(!!session, userId ?? undefined);
  const [open, setOpen] = useState(false);
  const [amt, setAmt] = useState(50);
  const [sent, setSent] = useState(false);
  const [requesting, setRequesting] = useState(false);
  const [rechErr, setRechErr] = useState<string | null>(null);
  const balance = session ? w.data?.balance ?? 0 : s.balance;
  const list = session ? (w.data?.rows ?? []) : [...s.ledger, ...transactions];
  const sendRecharge = async () => {
    if (requesting || (userId && online === false)) return;
    setRechErr(null);
    if (userId) {
      setRequesting(true);
      try {
        await requestRecharge({ userId, amount: amt });
        if (!isCurrentUser(userId)) return;
      } catch (e) {
        if (isCurrentUser(userId)) setRechErr(e instanceof Error ? e.message : String(e));
        return;
      } finally {
        setRequesting(false);
      }
    }
    setSent(true);
  };
  const inPool = s.joinedGroups.includes(COTISATION_GROUP_ID);
  const toggleCotisation = () => {
    if (session) return;
    if (!inPool && s.balance < COTISATION_DH) { toast.error("Solde insuffisant", { description: `Il faut ${COTISATION_DH} DH pour rejoindre la cotisation.` }); return; }
    setStore((x) => inPool
      ? { cotisation: false, joinedGroups: x.joinedGroups.filter((g) => g !== COTISATION_GROUP_ID) }
      : { cotisation: true, joinedGroups: [...x.joinedGroups, COTISATION_GROUP_ID], balance: x.balance - COTISATION_DH, ledger: [ledgerEntry("Cotisation essence · Groupe de Yasmine", -COTISATION_DH, "cotisation"), ...x.ledger] });
    toast.success(inPool ? "Cotisation quittée" : "Bienvenue dans le groupe", { description: inPool ? undefined : `${COTISATION_DH} DH débités pour cette semaine.` });
  };
  const toNext = s.points % 50;
  return <AppShell>
    <h1 className="font-display text-5xl font-extrabold">Wallet</h1>
    <div className="mt-6 grid gap-4 md:grid-cols-3">
      <div className="relative overflow-hidden rounded-xl border-2 border-ink bg-ink p-6 text-ink-foreground hard md:col-span-2">
        <p className="font-mono text-xs uppercase text-ink-muted">Solde disponible</p>
        <p className="mt-2 font-display text-7xl font-extrabold">{session && !w.data ? "—" : balance}<span className="text-3xl text-accent"> DH</span></p>
        <p className="mt-1 text-sm text-ink-muted">{session && !w.data ? "Solde indisponible pour le moment." : `≈ ${Math.floor(balance / SEAT_PRICE)} trajets`}</p>
        <div className="mt-6 flex gap-2"><Button variant="accent" disabled={session && online === false} onClick={() => { setSent(false); setOpen(true); }}>{session ? "Demander une recharge" : "Simuler une recharge"}</Button></div>
        <Stamp className="absolute -right-4 -top-4 h-28 w-28 text-2xl">5 DH</Stamp>
      </div>
      {!session && <div className="rounded-xl border-2 border-ink bg-accent p-6 text-accent-foreground hard-sm">
        <p className="font-mono text-xs font-bold uppercase">Carte de points de démo</p>
        <p className="mt-2 font-display text-6xl font-extrabold">{s.points}</p>
        <p className="text-sm">= {Math.floor(s.points / 50)} trajets offerts. +10 pts par passager transporté.</p>
        <div className="mt-3 h-2.5 overflow-hidden rounded-full border-2 border-ink bg-card" role="progressbar" aria-valuemin={0} aria-valuemax={50} aria-valuenow={toNext} aria-label="Progression vers le prochain trajet offert"><div className="h-full bg-ink" style={{ width: `${(toNext / 50) * 100}%` }} /></div>
        <p className="mt-1 font-mono text-[10px] font-bold uppercase">{50 - toNext} pts avant le prochain trajet offert</p>
      </div>}
    </div>
    {!session && <div className="mt-4 grid gap-4 md:grid-cols-2">
      <div className="rounded-xl border-2 border-ink bg-card p-5">
        <div className="flex items-center gap-2"><Fuel size={18} /><h2 className="font-display text-xl font-extrabold">Cotisation essence</h2></div>
        <p className="mt-1 text-sm text-muted-foreground">Groupe de Yasmine · 4 passagers · plein de 150 DH partagé chaque semaine. <Link to="/groups" className="font-bold text-primary underline">Tous les groupes</Link></p>
        <div className="mt-3 h-3 overflow-hidden rounded-full border-2 border-ink"><div className="h-full w-2/3 bg-primary" /></div>
        <Button variant={inPool ? "paper" : "primary"} className="mt-4 w-full" onClick={toggleCotisation}>{inPool ? `Inscrit · ${COTISATION_DH} DH/semaine ✓` : `Rejoindre pour ${COTISATION_DH} DH/semaine`}</Button>
      </div>
      <div className="rounded-xl border-2 border-ink bg-card p-5">
        <h2 className="font-display text-xl font-extrabold">Abonnement mensuel</h2>
        <p className="mt-1 text-sm text-muted-foreground">40 trajets aller retour pour 170 DH au lieu de 200.</p>
        <p className="mt-3 font-display text-4xl font-extrabold">170 DH<span className="text-base font-bold text-muted-foreground"> /mois</span></p>
        <Tag className="mt-2 bg-primary-soft">Bientôt</Tag>
      </div>
    </div>}
    <h2 className="mt-8 font-display text-2xl font-extrabold">Historique</h2>
    {list.length === 0 && <p className="mt-3 rounded-xl border-2 border-dashed border-ink p-6 text-center text-sm text-muted-foreground">Aucune opération pour l’instant. Recharge ton wallet puis réserve ton premier trajet.</p>}
    <ul className="mt-3 divide-y-2 divide-ink overflow-hidden rounded-xl border-2 border-ink bg-card empty:hidden">{list.map((t) => <li key={t.id} className="flex items-center gap-3 p-4">
      <span className={cn("grid h-9 w-9 place-items-center rounded-full border-2 border-ink", t.amount > 0 ? "bg-success-soft" : "bg-background")}>{t.kind === "cotisation" ? <Fuel size={15} /> : t.amount > 0 ? <ArrowLeft size={15} /> : <Car size={15} />}</span>
      <div className="flex-1"><p className="text-sm font-bold">{t.label}</p><p className="font-mono text-[11px] text-muted-foreground">{t.date}</p></div>
      <span className={cn("font-mono font-bold", t.amount > 0 && "text-success")}>{t.amount > 0 ? "+" : ""}{t.amount} DH</span></li>)}</ul>
    <Modal open={open} onClose={() => setOpen(false)} title={sent ? (session ? "Demande enregistrée" : "Recharge de démo") : "Demander une recharge"}>
      {sent ? <p className="text-sm">{session ? `Demande de ${amt} DH en attente de validation. Ton solde n’a pas été crédité.` : `Exemple de demande de ${amt} DH. Aucun paiement ni enregistrement réel.`}</p> : <>
        <p className="text-sm text-muted-foreground">{session ? "La demande ne débite aucun paiement et ne crédite pas directement le wallet." : "Choisis un montant fictif pour tester."}</p>
        <div className="mt-4 grid grid-cols-3 gap-2">{[20, 50, 100].map((a) => <button key={a} aria-pressed={amt === a} disabled={requesting} onClick={() => setAmt(a)} className={cn("rounded-md border-2 border-ink py-3 font-display text-xl font-extrabold", amt === a && "bg-ink text-ink-foreground")}>{a}</button>)}</div>
        {rechErr && <p role="alert" className="mt-3 rounded-md border-2 border-ink bg-destructive-soft p-2 text-sm font-bold">{rechErr}</p>}
        <Button className="mt-4 w-full" disabled={requesting || (session && online === false)} onClick={() => void sendRecharge()}>{requesting ? "Enregistrement…" : session ? "Enregistrer la demande" : "Simuler la demande"}</Button></>}
    </Modal>
  </AppShell>;
}

/* ---------- CHAT ---------- */
export function ChatPage() {
  const { tripId } = useParams({ strict: false }) as { tripId?: string };
  const { session, loading } = useAuth();
  const s = useStore();
  const t = !loading && !session && s.demoMode ? findDemoTrip(s, tripId) : undefined;
  const [txt, setTxt] = useState("");
  const [report, setReport] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const msgs = tripId ? chatFor(s, tripId) : [];
  useEffect(() => { end.current?.scrollIntoView({ block: "end" }); }, [msgs.length]);
  if (loading) return <AppShell><p className="font-mono text-xs uppercase text-muted-foreground">Chargement…</p></AppShell>;
  if (session || !s.demoMode) return <AppShell><EmptyState title="La messagerie n’est pas encore disponible." body="Le chat de démonstration n’envoie aucun message réel." /></AppShell>;
  if (!t || !tripId) return <AppShell><div className="grid"><EmptyState title="Conversation introuvable."><Link to="/app"><Button className="mt-4">Voir les trajets</Button></Link></EmptyState></div></AppShell>;
  const push = (m: ChatMessage) => setStore((x) => ({ chats: { ...x.chats, [tripId]: [...chatFor(x, tripId), m] } }));
  const send = (m: string) => {
    const text = m.trim();
    if (!text) return;
    push({ from: "me", text, time: clockNow() });
    setTxt("");
    setTimeout(() => push({ from: "them", text: demoReply(text), time: clockNow() }), 1200);
  };
  return <AppShell>
    <div className="mx-auto max-w-2xl overflow-hidden rounded-xl border-2 border-ink bg-card hard">
      <div className="flex items-center gap-3 border-b-2 border-ink p-4"><Link to="/ride/$rideId" params={{ rideId: t.id }} aria-label="Retour au trajet"><ArrowLeft size={18} /></Link><Avatar trip={t} /><div className="min-w-0 flex-1"><p className="truncate font-bold">{t.driver}</p><p className="truncate font-mono text-[10px] uppercase text-muted-foreground">{t.time} · {t.from} · numéro masqué</p></div><Tag><Music size={11} />{t.preference}</Tag><button onClick={() => setReport(true)} aria-label={`Signaler ${t.driver}`} title="Signaler" className="grid h-8 w-8 shrink-0 place-items-center rounded-full border-2 border-ink"><Flag size={14} /></button></div>
      <div role="log" aria-live="polite" className="grid max-h-[55vh] min-h-80 content-start gap-3 overflow-y-auto bg-background p-4">
        {msgs.length === 0 && <p className="m-auto max-w-xs text-center text-sm text-muted-foreground">Dis bonjour à {t.driver.split(" ")[0]} : pickup, heure, point de rencontre. Ton numéro reste masqué.</p>}
        {msgs.map((m, i) => <div key={i} className={cn("max-w-[80%] rounded-lg border-2 border-ink px-3 py-2 text-sm", m.from === "me" ? "ml-auto bg-primary text-primary-foreground" : "bg-card")}>{m.text}<span className="mt-0.5 block font-mono text-[9px] opacity-70">{m.time}</span></div>)}
        <div ref={end} />
      </div>
      <div className="flex gap-2 overflow-x-auto border-t-2 border-ink px-4 pt-3">{["J’arrive dans 2 min", "Je suis au pickup", "Tu es où ?", "Merci !"].map((q) => <button key={q} onClick={() => send(q)} className="shrink-0 rounded-full border-2 border-ink px-3 py-1 text-xs font-bold">{q}</button>)}</div>
      <form className="flex gap-2 p-4" onSubmit={(e) => { e.preventDefault(); send(txt); }}><input value={txt} onChange={(e) => setTxt(e.target.value)} aria-label="Message" className={inputClass} placeholder="Écris un message…" /><Button aria-label="Envoyer"><Send size={16} /></Button></form>
      <p className="border-t-2 border-ink px-4 py-2 text-center font-mono text-[10px] uppercase text-muted-foreground">Chat de démonstration · réponses simulées</p>
    </div>
    <ReportModal open={report} onClose={() => setReport(false)} target={t.driver} tripId={t.id} />
  </AppShell>;
}

/* ---------- PROFILE ---------- */
export function ProfilePage() {
  const s = useStore();
  const nav = useNavigate();
  const id = useIdentity();
  const { session } = useAuth();
  const mine = useMyBookings(!!session, session?.user.id);
  const rides = session ? (mine.data ?? []).filter((b) => b.status !== "annulé").length : 24 + s.bookings.filter((b) => b.status === "confirmé").length;
  const driven = session ? "—" : String(8 + s.published);
  const impact = impactFor(rides);
  const isAdmin = !session && id.isDemo && s.demoMode;
  const signOut = async () => {
    try {
      await signOutUser();
      setStore(() => ({ demoMode: false }));
      void nav({ to: "/login" });
    } catch { toast.error("La déconnexion a échoué. Réessaie."); }
  };
  return <AppShell>
    <div className="grid gap-5 md:grid-cols-[1fr_1.2fr]">
      <div className="rounded-xl border-2 border-ink bg-card p-6 hard">
        <div className="flex items-center gap-4"><span className="grid h-20 w-20 place-items-center rounded-full border-2 border-ink bg-avatar-4 font-display text-2xl font-extrabold">{id.initials}</span><div><h1 className="font-display text-3xl font-extrabold">{id.name}</h1><Tag className="mt-1 bg-primary-soft"><BadgeCheck size={11} />{id.verified ? "Profil vérifié ENSA" : "Vérification en cours"}{id.isDemo ? " · démo" : ""}</Tag></div></div>
        <dl className="mt-5 grid gap-2 text-sm">{[[GraduationCap, id.filiere], [IdCard, id.cne], [Mail, id.email]].map(([I, v]) => { const Icon = I as typeof Mail; return <div key={v as string} className="flex items-center gap-2"><Icon size={15} /><span className="break-all font-mono text-xs">{v as string}</span></div>; })}</dl>
        <div className="mt-5 grid grid-cols-3 gap-2 text-center">{[[String(rides), "passager"], [driven, "conducteur"], [session ? "—" : "4.9★", "note"]].map(([n, l]) => <div key={l} className="rounded-md border-2 border-ink p-2"><p className="font-display text-2xl font-extrabold">{n}</p><p className="font-mono text-[10px] uppercase">{l}</p></div>)}</div>
        <div className="mt-5"><p className="font-mono text-[11px] font-bold uppercase">Mode actuel</p><div className="mt-2 grid grid-cols-2 gap-2">{(["passager", "conducteur"] as const).map((r) => <button key={r} aria-pressed={s.role === r} onClick={() => setStore(() => ({ role: r }))} className={cn("rounded-md border-2 border-ink py-2.5 text-sm font-bold capitalize", s.role === r && "bg-primary text-primary-foreground")}>{r}</button>)}</div></div>
        <div className="mt-5"><p className="font-mono text-[11px] font-bold uppercase">Thème</p><div className="mt-2 grid grid-cols-3 gap-2">{(["ensa", "tanger", "nuit"] as const).map((t) => <button key={t} aria-pressed={s.theme === t} onClick={() => setStore(() => ({ theme: t }))} className={cn("rounded-md border-2 border-ink py-2.5 text-sm font-bold capitalize", s.theme === t && "bg-primary text-primary-foreground")}>{t}</button>)}</div><p className="mt-1.5 text-xs text-muted-foreground">ENSA = thème par défaut · Tanger = variante Billet de Tanger · Nuit = mode sombre.</p></div>
        <div className="mt-5"><p className="font-mono text-[11px] font-bold uppercase">Ambiance préférée</p><div className="mt-2 flex flex-wrap gap-2">{(["Musique", "Silence", "Discussion"] as const).map((p) => <button key={p} aria-pressed={s.ambiance === p} onClick={() => setStore(() => ({ ambiance: p }))} className={cn("rounded-full border-2 border-ink px-3 py-1.5 text-xs font-bold", s.ambiance === p && "bg-ink text-ink-foreground")}>{p}</button>)}</div></div>
        <div className="mt-5 grid gap-2">{[["/requests", "Mes demandes de trajet", Megaphone], ["/groups", "Mes groupes", Fuel], ["/driver", "Tableau conducteur", Gauge]].map(([to, l, I]) => { const Icon = I as typeof Fuel; return <Link key={to as string} to={to as "/requests"} className="flex items-center gap-2 rounded-md border-2 border-ink py-2.5 pl-3 text-sm font-bold"><Icon size={16} />{l as string}<ArrowRight size={14} className="ml-auto mr-3" /></Link>; })}</div>
        {!session && s.blocked.length > 0 && <div className="mt-5"><p className="font-mono text-[11px] font-bold uppercase">Utilisateurs bloqués</p><ul className="mt-2 grid gap-2">{s.blocked.map((b) => <li key={b} className="flex items-center gap-2 rounded-md border-2 border-ink bg-background p-2 text-sm"><UserX size={14} /><span className="flex-1 font-bold">{b}</span><button onClick={() => { setStore((x) => ({ blocked: x.blocked.filter((n) => n !== b) })); toast(`${b} débloqué·e`); }} className="text-xs font-bold text-primary underline">Débloquer</button></li>)}</ul></div>}
        {isAdmin && <Link to="/admin" className="mt-5 flex items-center justify-center gap-2 rounded-md border-2 border-ink py-2.5 text-sm font-bold"><ShieldCheck size={16} />Console d’administration</Link>}
        <nav aria-label="Aide et projet" className="mt-5 flex flex-wrap gap-3 text-xs font-bold text-primary underline"><Link to="/help">Aide et FAQ</Link><Link to="/safety">Sécurité</Link><Link to="/about">Équipe</Link><Link to="/contact">Contact</Link></nav>
        <Button variant="paper" className="mt-3 w-full" onClick={signOut}><LogOut size={16} />Se déconnecter</Button>
        {!session && <button onClick={() => { resetDemo(); toast("Démo réinitialisée"); nav({ to: "/app" }); }} className="mt-3 inline-flex w-full items-center justify-center gap-1.5 text-center font-mono text-[11px] uppercase text-muted-foreground underline"><RotateCcw size={12} />Recommencer la démo</button>}
      </div>
      <div className="grid content-start gap-5">
        <div className="rounded-xl border-2 border-ink bg-card p-6 hard-sm">
          <div className="flex items-center gap-2"><Leaf /><h2 className="font-display text-2xl font-extrabold">Ton impact</h2></div>
          <p className="text-sm text-muted-foreground">Estimé sur {impact.rides} trajet{impact.rides > 1 ? "s" : ""} en covoiturage, par rapport à un taxi (30 DH), une voiture seule (12 km) et le bus.</p>
          <div className="mt-4 grid grid-cols-3 gap-2 text-center">{([[Wallet, `${impact.savedDh} DH`, "économisés"], [Leaf, `${impact.co2Kg} kg`, "CO₂ évités"], [Timer, formatMinutes(impact.minutes), "gagnées"]] as const).map(([I, n, l]) => <div key={l} className="rounded-md border-2 border-ink bg-background p-3"><I size={18} className="mx-auto text-primary" /><p className="mt-1 font-display text-xl font-extrabold">{n}</p><p className="font-mono text-[10px] uppercase text-muted-foreground">{l}</p></div>)}</div>
        </div>
        {!session && <div className="rounded-xl border-2 border-ink bg-accent p-6 text-accent-foreground hard-sm">
          <div className="flex items-center gap-2"><Trophy /><h2 className="font-display text-2xl font-extrabold">Top helpers ENSA</h2></div>
          <p className="text-sm">Les conducteurs qui remplissent le plus de places ce mois. Les éco-points se transforment en trajets offerts.</p>
          <ol className="mt-4 grid gap-2 text-foreground">{leaderboard.map((l, i) => <li key={l.name} className="flex items-center gap-3 rounded-md border-2 border-ink bg-card p-3"><span className="font-display text-2xl font-extrabold">{i + 1}</span><span className="flex-1 font-bold">{l.name}</span><span className="font-mono text-xs">{l.pts} pts</span></li>)}
            <li className="flex items-center gap-3 rounded-md border-2 border-dashed border-ink bg-card p-3"><span className="font-display text-2xl font-extrabold">17</span><span className="flex-1 font-bold">Toi</span><span className="font-mono text-xs">{s.points} pts</span></li></ol>
        </div>}
      </div>
    </div>
  </AppShell>;
}

/* ---------- ADMIN ---------- */
export function AdminPage() {
  const s = useStore();
  const { session, loading } = useAuth();
  if (loading) return <div className="grid min-h-screen place-items-center font-mono text-xs uppercase text-muted-foreground">Vérification des accès…</div>;
  if (session || !s.demoMode) return <div className="grid min-h-screen place-items-center p-6">
    <div className="max-w-md rounded-xl border-2 border-ink bg-card p-8 text-center hard">
      <ShieldAlert size={36} className="mx-auto text-destructive" />
      <h1 className="mt-3 font-display text-3xl font-extrabold">Console de démonstration.</h1>
      <p className="mt-2 text-sm text-muted-foreground">La console ne gère pas les vérifications, recharges ou signalements réels.</p>
      <div className="mt-6 flex justify-center"><Link to="/app"><Button variant="paper">Retour à l’app</Button></Link></div>
    </div>
  </div>;
  return <AdminConsole />;
}

function AdminConsole() {
  const s = useStore();
  const nav = useNavigate();
  const [queue, setQueue] = useState(verificationQueue);
  const [recharges, setRecharges] = useState(rechargeRequests);
  const [log, setLog] = useState<string[]>([]);
  const [search, setSearch] = useState("");
  const weeklyTotal = weeklyStats.reduce((a, d) => a + d.trajets, 0);
  const avgTaux = Math.round(weeklyStats.reduce((a, d) => a + d.taux, 0) / weeklyStats.length);
  const act = (m: string) => setLog((l) => [`${clockNow()} · ${m}`, ...l].slice(0, 5));
  const allTrips = [...s.myRides, ...trips];
  const shown = allTrips.filter((t) => `${t.driver} ${t.from} ${t.plate}`.toLowerCase().includes(search.trim().toLowerCase()));
  const allReports = [...s.reports, ...seedReports];
  const openReports = allReports.filter((r) => !s.handledReports.includes(r.id));
  const closeReport = (r: Report, suspend: boolean) => {
    const ids = suspend ? allTrips.filter((t) => t.driver === r.target).map((t) => t.id) : [];
    setStore((x) => ({ handledReports: [...x.handledReports, r.id], hiddenTrips: [...new Set([...x.hiddenTrips, ...ids])] }));
    act(suspend ? `${r.target} suspendu·e après signalement` : `Signalement contre ${r.target} classé`);
  };
  const toggleTrip = (t: Trip) => {
    const hidden = s.hiddenTrips.includes(t.id);
    setStore((x) => ({ hiddenTrips: hidden ? x.hiddenTrips.filter((h) => h !== t.id) : [...x.hiddenTrips, t.id] }));
    act(hidden ? `Trajet de ${t.driver} réactivé` : `Trajet de ${t.driver} suspendu`);
  };
  const signOut = async () => {
    try {
      await signOutUser();
      setStore(() => ({ demoMode: false }));
      void nav({ to: "/login" });
    } catch { toast.error("La déconnexion a échoué. Réessaie."); }
  };
  return <div className="min-h-screen">
    <header className="border-b-2 border-ink bg-ink text-ink-foreground"><div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5"><Logo invert /><div className="flex items-center gap-3"><Tag className="bg-accent text-accent-foreground">Console admin de démo</Tag><Link to="/app" className="font-mono text-[11px] font-bold uppercase underline">App</Link><button onClick={signOut} aria-label="Déconnexion"><LogOut size={18} /></button></div></div></header>
    <main className="mx-auto max-w-6xl px-5 py-8">
      <h1 className="font-display text-5xl font-extrabold">Tour de contrôle</h1>
      <div className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-6">{[["Membres vérifiés", "312"], ["En attente", String(queue.length)], ["Trajets cette semaine", String(weeklyTotal)], ["Recharges à valider", String(recharges.length)], ["Signalements ouverts", String(openReports.length)], ["Trajets suspendus", String(s.hiddenTrips.length)]].map(([l, n]) => <div key={l} className="rounded-lg border-2 border-ink bg-card p-4 hard-sm"><p className="font-display text-4xl font-extrabold">{n}</p><p className="font-mono text-[10px] uppercase">{l}</p></div>)}</div>
      {log.length > 0 && <div aria-live="polite" className="mt-4 rounded-md border-2 border-ink bg-success-soft p-3 font-mono text-xs">{log.map((l, i) => <p key={i}>✓ {l}</p>)}</div>}
      <section className="mt-8"><h2 className="font-display text-2xl font-extrabold">Trajets de la semaine</h2>
        <div className="mt-3 rounded-lg border-2 border-ink bg-card p-4 hard-sm">
          <ResponsiveContainer width="100%" height={220}>
            <BarChart data={weeklyStats} margin={{ top: 4, right: 4, bottom: 0, left: -18 }}>
              <XAxis dataKey="day" tickLine={false} axisLine={false} tick={{ fontSize: 11, fontWeight: 700, fill: "var(--foreground)" }} />
              <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "var(--foreground)" }} />
              <Tooltip contentStyle={{ borderRadius: 8, border: "2px solid var(--ink)", background: "var(--card)", color: "var(--foreground)", fontFamily: "monospace", fontSize: 12 }} />
              <Bar dataKey="trajets" fill="var(--primary)" stroke="var(--ink)" strokeWidth={2} radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
          <p className="mt-2 font-mono text-[11px] uppercase text-muted-foreground">{weeklyTotal} trajets · remplissage moyen {avgTaux} % · pic jeudi 7h30</p>
        </div>
      </section>
      <div className="mt-8 grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <section><h2 className="font-display text-2xl font-extrabold">Vérification CNE + email</h2>
          <div className="mt-3 grid gap-3">{queue.map((v) => <div key={v.id} className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-ink bg-card p-4">
            <Avatar trip={{ initials: v.initials, color: "bg-avatar-2" }} /><div className="min-w-0 flex-1"><p className="font-bold">{v.name} <Tag>{v.role}</Tag></p><p className="truncate font-mono text-[11px] text-muted-foreground">{v.cne} · {v.email} · {v.filiere}</p></div>
            <div className="flex gap-2"><Button className="h-9 px-3" onClick={() => { setQueue((q) => q.filter((x) => x.id !== v.id)); act(`${v.name} validé·e`); }}><Check size={15} />Valider</Button><Button variant="paper" className="h-9 px-3" aria-label={`Refuser ${v.name}`} onClick={() => { setQueue((q) => q.filter((x) => x.id !== v.id)); act(`${v.name} refusé·e`); }}><X size={15} /></Button></div>
          </div>)}{!queue.length && <p className="rounded-lg border-2 border-dashed border-ink p-6 text-center font-bold">File vide. Beau travail.</p>}</div>
        </section>
        <section><h2 className="font-display text-2xl font-extrabold">Recharges cash</h2>
          <div className="mt-3 grid gap-3">{recharges.map((r) => <div key={r.id} className="flex items-center gap-3 rounded-lg border-2 border-ink bg-card p-4"><Coins size={18} /><div className="flex-1"><p className="font-bold">{r.name}</p><p className="font-mono text-[11px] text-muted-foreground">{r.at}</p></div><span className="font-display text-xl font-extrabold">{r.amount} DH</span><Button variant="accent" className="h-9 px-3" onClick={() => { setRecharges((x) => x.filter((y) => y.id !== r.id)); act(`${r.amount} DH crédités à ${r.name}`); }}>Créditer</Button></div>)}{!recharges.length && <p className="rounded-lg border-2 border-dashed border-ink p-6 text-center font-bold">Aucune recharge en attente.</p>}</div>
        </section>
      </div>
      <section className="mt-8"><h2 className="font-display text-2xl font-extrabold">Signalements <span className="font-mono text-base text-muted-foreground">({openReports.length} ouverts)</span></h2>
        <div className="mt-3 grid gap-3">{openReports.map((r) => <div key={r.id} className="flex flex-wrap items-center gap-3 rounded-lg border-2 border-ink bg-card p-4">
          <Flag size={18} className="shrink-0 text-destructive" />
          <div className="min-w-0 flex-1"><p className="font-bold">{r.target} <Tag>{r.reason}</Tag></p><p className="text-sm text-muted-foreground">{r.details}</p><p className="mt-1 font-mono text-[11px] text-muted-foreground">Par {r.by} · {r.time}</p></div>
          <div className="flex gap-2"><Button variant="danger" className="h-9 px-3" onClick={() => closeReport(r, true)}><Ban size={14} />Suspendre</Button><Button variant="paper" className="h-9 px-3" onClick={() => closeReport(r, false)}>Classer</Button></div>
        </div>)}{!openReports.length && <p className="rounded-lg border-2 border-dashed border-ink p-6 text-center font-bold">Aucun signalement ouvert.</p>}</div>
      </section>
      <section className="mt-8"><div className="flex flex-wrap items-end justify-between gap-3"><h2 className="font-display text-2xl font-extrabold">Modération des trajets</h2>
        <label className="relative block min-w-56"><span className="sr-only">Filtrer les trajets</span><Search size={14} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" /><input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Conducteur, quartier, plaque…" className={cn(inputClass, "h-10 pl-9")} /></label></div>
        <div className="mt-3 overflow-x-auto rounded-lg border-2 border-ink bg-card"><table className="w-full min-w-[640px] text-sm"><thead className="border-b-2 border-ink bg-muted font-mono text-[10px] uppercase"><tr>{["Conducteur", "Trajet", "Plaque", "Places", ""].map((h) => <th key={h} className="p-3 text-left">{h}</th>)}</tr></thead>
          <tbody>{shown.map((t) => { const off = s.hiddenTrips.includes(t.id); return <tr key={t.id} className={cn("border-b border-ink/20 last:border-0", off && "bg-destructive-soft")}><td className="p-3 font-bold">{t.driver}{off && <Tag className="ml-2">Suspendu</Tag>}</td><td className="p-3">{t.date} {t.time} · {t.from}</td><td className="p-3 font-mono">{t.plate}</td><td className="p-3">{t.total - t.seats}/{t.total}</td><td className="p-3 text-right"><button onClick={() => toggleTrip(t)} className={cn("inline-flex items-center gap-1 font-bold", off ? "text-primary" : "text-destructive")}>{off ? <><RotateCcw size={14} />Réactiver</> : <><Ban size={14} />Suspendre</>}</button></td></tr>; })}
            {!shown.length && <tr><td colSpan={5} className="p-6 text-center text-muted-foreground">Aucun trajet ne correspond.</td></tr>}</tbody></table></div>
      </section>
      <p className="mt-8 flex items-center gap-2 font-mono text-xs text-muted-foreground"><Navigation size={13} />Prototype : la suspension d’un trajet le retire de la découverte côté passager ; les autres actions ne modifient que cet écran.</p>
    </main>
  </div>;
}
