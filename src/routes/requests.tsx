import { createFileRoute } from "@tanstack/react-router";
import { RequestsPage } from "@/components/features";
import { validateRequestSearch } from "@/lib/ride-requests";
export const Route = createFileRoute("/requests")({
  validateSearch: (search: Record<string, unknown>) => validateRequestSearch(search),
  head: () => ({
    meta: [
      { title: "Demandes de trajet - ENSA Carpool" },
      { name: "description", content: "Prépare une demande de trajet pour ton quartier et ton créneau." },
      { property: "og:title", content: "Demandes de trajet - ENSA Carpool" },
      { property: "og:description", content: "Prépare une demande de trajet pour ton quartier et ton créneau." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: RequestsRoute,
});

function RequestsRoute() {
  const prefill = Route.useSearch();
  return <RequestsPage key={`${prefill.from ?? ""}:${prefill.slot ?? ""}:${prefill.date ?? ""}`} prefill={prefill} />;
}
