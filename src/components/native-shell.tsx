import { useEffect, useRef, useState } from "react";
import { Link, useRouter } from "@tanstack/react-router";
import { App } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { Network } from "@capacitor/network";
import { StatusBar } from "@capacitor/status-bar";
import { WifiOff } from "lucide-react";
import { toast } from "sonner";
import { setStore, useStore } from "@/lib/store";
import { useAuth } from "@/lib/auth";

const EXIT_WINDOW_MS = 2000;
const ROOT_PATHS = new Set(["/", "/app"]);

export function NativeBackButton() {
  const router = useRouter();
  const lastPress = useRef(0);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    void StatusBar.hide();
    const appStateListener = App.addListener("appStateChange", ({ isActive }) => {
      if (isActive) void StatusBar.hide();
    });
    const listener = App.addListener("backButton", ({ canGoBack }) => {
      const path = router.state.location.pathname;
      if (canGoBack && !ROOT_PATHS.has(path)) {
        window.history.back();
        return;
      }
      const now = Date.now();
      if (now - lastPress.current < EXIT_WINDOW_MS) {
        void App.exitApp();
        return;
      }
      lastPress.current = now;
      toast("Appuie encore sur retour pour quitter", { duration: EXIT_WINDOW_MS });
    });
    return () => {
      void listener.then((l) => l.remove());
      void appStateListener.then((l) => l.remove());
    };
  }, [router]);

  return null;
}

/** No reachability probe: use browser and native connection-change signals. */
export function useConnectionStatus() {
  const [online, setOnline] = useState<boolean | null>(null);
  useEffect(() => {
    let active = true;
    let version = 0;
    const onBrowserConnectionChange = () => {
      if (active) setOnline(navigator.onLine);
    };
    onBrowserConnectionChange();
    if (!Capacitor.isNativePlatform()) {
      window.addEventListener("online", onBrowserConnectionChange);
      window.addEventListener("offline", onBrowserConnectionChange);
      return () => {
        active = false;
        window.removeEventListener("online", onBrowserConnectionChange);
        window.removeEventListener("offline", onBrowserConnectionChange);
      };
    }
    const listener = Network.addListener("networkStatusChange", (status) => {
      version++;
      if (active) setOnline(status.connected);
    });
    const current = version;
    void Network.getStatus().then((status) => {
      if (active && current === version) setOnline(status.connected);
    }).catch(onBrowserConnectionChange);
    return () => {
      active = false;
      void listener.then((handle) => handle.remove()).catch(() => undefined);
    };
  }, []);
  return online;
}

export function OfflineBanner() {
  const online = useConnectionStatus();
  const { demoMode } = useStore();
  const { session } = useAuth();
  const router = useRouter();

  if (online !== false) return null;

  const startDemo = () => {
    setStore(() => ({ demoMode: true }));
    void router.navigate({ to: "/app" });
  };

  return (
    <div
      role="status"
      className="sticky top-0 z-50 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-b-2 border-ink bg-accent px-4 py-2 text-center text-xs font-bold text-accent-foreground"
    >
      <WifiOff size={14} aria-hidden="true" />
      {session ? <>
        <span>Hors ligne · tes billets enregistrés sur cet appareil restent consultables.</span>
        <Link to="/trips" className="underline underline-offset-2">Mes billets</Link>
      </> : <>
        <span>Hors ligne · la démo fonctionne sans réseau.</span>
        <button type="button" onClick={startDemo} className="underline underline-offset-2">
          {demoMode ? "Continuer en mode démo" : "Ouvrir le mode démo"}
        </button>
      </>}
    </div>
  );
}
