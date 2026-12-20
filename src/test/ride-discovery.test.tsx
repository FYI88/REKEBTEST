import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  auth: { session: null as { user: { id: string } } | null, loading: false, profile: null as { id: string; fullName: string } | null },
  query: { status: "pending", data: [] as unknown[], isPaused: false, isFetching: false, refetch: vi.fn() },
  demoMode: true,
  role: "passager" as "passager" | "conducteur",
  publishTrip: vi.fn(),
  invalidateQueries: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children, to, params, search, ...rest }: {
    children?: ReactNode; to: string; params?: { rideId?: string }; search?: Record<string, string | undefined>;
  }) => {
    const query = search ? new URLSearchParams(Object.entries(search).filter((entry): entry is [string, string] => entry[1] !== undefined)).toString() : "";
    return <a href={to.replace("$rideId", params?.rideId ?? "") + (query ? "?" + query : "")} {...rest}>{children}</a>;
  },
  useNavigate: () => mocks.navigate,
}));
vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries }),
}));
vi.mock("@/lib/auth", () => ({
  useAuth: () => mocks.auth,
  initialsOf: (name: string) => name[0],
}));
vi.mock("@/lib/db", () => ({
  useMyWallet: () => ({ data: undefined }),
  useTrips: () => mocks.query,
  publishTrip: mocks.publishTrip,
  dateLabel: () => "Demain",
}));
vi.mock("@/lib/store", async () => {
  const { trips } = await import("@/lib/demo-data");
  return {
    useStore: () => ({ demoMode: mocks.demoMode, role: mocks.role, theme: "ensa", blocked: [], favorites: [] }),
    setStore: vi.fn(),
    visibleDemoTrips: () => trips,
  };
});

import { Dashboard } from "@/components/prototype";
import { addSearchDays, rideSearchToday, savedCommuteKey } from "@/lib/ride-search";
import { trips } from "@/lib/demo-data";

beforeEach(() => {
  mocks.auth.session = null;
  mocks.auth.loading = false;
  mocks.auth.profile = null;
  mocks.demoMode = true;
  mocks.role = "passager";
  mocks.publishTrip.mockReset();
  mocks.query.status = "pending";
  mocks.query.data = [];
  mocks.query.isPaused = false;
  mocks.query.isFetching = false;
  mocks.query.refetch.mockClear();
  window.localStorage.clear();
});
afterEach(cleanup);

describe("Rkeb discovery", () => {
  it("shows a clearly labeled demo ticket with time, pickup and price", () => {
    render(<Dashboard />);
    expect(screen.getByText("Mode démo")).toBeVisible();
    expect(screen.getByRole("button", { name: "Demain" })).toHaveAttribute("aria-pressed", "true");
    const card = screen.getByRole("link", { name: /Yasmine El Amrani/ });
    expect(within(card).getByText("07:25")).toBeVisible();
    expect(within(card).getByText("07:52")).toBeVisible();
    expect(within(card).getByText("Rond-point Marjane")).toBeVisible();
    expect(within(card).getByText("3 places libres")).toBeVisible();
    expect(within(card).getByText("DH")).toBeVisible();
  });

  it("does not confuse authenticated loading or an immediate query error with the demo", () => {
    mocks.auth.session = { user: { id: "synthetic-only" } };
    const { rerender } = render(<Dashboard />);
    expect(screen.getByText("Chargement des trajets réels…")).toBeVisible();
    expect(screen.queryByText("Yasmine El Amrani")).toBeNull();
    expect(screen.queryByRole("button", { name: /notifications de démo/i })).toBeNull();

    mocks.query.status = "error";
    rerender(<Dashboard />);
    expect(screen.getByText("Impossible de charger les trajets réels")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Réessayer" }));
    expect(mocks.query.refetch).toHaveBeenCalledOnce();
    expect(screen.queryByText("Aucun trajet réel")).toBeNull();
  });

  it("passes the selected date, public neighborhood and direction to the request draft", () => {
    mocks.auth.session = { user: { id: "synthetic-only" } };
    mocks.query.status = "success";
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Depuis l’ENSA" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Quartier" }), { target: { value: "Malabata" } });
    const date = addSearchDays(rideSearchToday(), 3);
    fireEvent.click(screen.getByRole("button", { name: "Autre date" }));
    fireEvent.change(screen.getByLabelText("Date du trajet"), { target: { value: date } });
    expect(screen.getByText("Aucun trajet réel")).toBeVisible();
    const link = screen.getByRole("link", { name: "Préparer une demande" });
    const url = new URL(link.getAttribute("href")!, "https://example.test");
    expect(url.pathname).toBe("/requests");
    expect(Object.fromEntries(url.searchParams)).toEqual({ date, slot: "Soir", from: "Malabata" });
    expect(screen.queryByText("Mode démo")).toBeNull();
  });

  it("shows only matching real rides after successful loading", () => {
    mocks.auth.session = { user: { id: "synthetic-only" } };
    mocks.query.status = "success";
    mocks.query.data = [
      { ...trips[0], id: "synthetic-trip", driver: "Live Test", dateISO: addSearchDays(rideSearchToday(), 1) },
      { ...trips[1], id: "later", driver: "Other date", dateISO: addSearchDays(rideSearchToday(), 3) },
    ];
    render(<Dashboard />);
    expect(screen.getByRole("link", { name: /Live Test/ })).toHaveAttribute("href", "/ride/synthetic-trip");
    expect(screen.queryByText("Other date")).toBeNull();
    expect(screen.queryByText("Yasmine El Amrani")).toBeNull();
  });

  it("opens the real published ride ID instead of inventing a demo ID", async () => {
    mocks.auth.session = { user: { id: "synthetic-only" } };
    mocks.auth.profile = { id: "synthetic-only", fullName: "QA driver" };
    mocks.role = "conducteur";
    mocks.publishTrip.mockResolvedValue("new-synthetic-ride");
    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Publier · 5 DH la place" }));
    expect(await screen.findByRole("link", { name: "Voir mon trajet" })).toHaveAttribute("href", "/ride/new-synthetic-ride");
    expect(mocks.publishTrip).toHaveBeenCalledWith(expect.objectContaining({ userId: "synthetic-only", driverName: "QA driver" }));
  });

  it("can save and reuse a search without recording an absolute date or booking", () => {
    const view = render(<Dashboard />);
    fireEvent.change(screen.getByRole("combobox", { name: "Quartier" }), { target: { value: "Malabata" } });
    fireEvent.click(screen.getByRole("button", { name: "Depuis l’ENSA" }));
    fireEvent.click(screen.getByRole("button", { name: "Mémoriser ce trajet" }));
    expect(JSON.parse(window.localStorage.getItem(savedCommuteKey)!)).toEqual({ from: "Malabata", slot: "Soir" });
    view.unmount();

    render(<Dashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Aujourd’hui" }));
    fireEvent.click(screen.getByRole("button", { name: /Mon trajet · Malabata/ }));
    expect(screen.getByRole("combobox", { name: "Quartier" })).toHaveValue("Malabata");
    expect(screen.getByRole("button", { name: "Depuis l’ENSA" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Aujourd’hui" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("link", { name: /Leila Amrani/ })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Oublier mon trajet mémorisé" }));
    expect(window.localStorage.getItem(savedCommuteKey)).toBeNull();
  });
});
