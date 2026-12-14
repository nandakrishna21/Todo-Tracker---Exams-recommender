import { useCallback, useSyncExternalStore } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let captured: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function notify() {
  for (const listener of listeners) listener();
}

export function isIOSUserAgent(userAgent: string): boolean {
  return /iPad|iPhone|iPod/i.test(userAgent);
}

export function detectIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  if (isIOSUserAgent(navigator.userAgent || "")) return true;
  return navigator.platform === "MacIntel" && (navigator.maxTouchPoints || 0) > 1;
}

export function detectStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return (
    Boolean(window.matchMedia?.("(display-mode: standalone)").matches) ||
    (window.navigator as unknown as { standalone?: boolean }).standalone === true
  );
}

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    captured = event as BeforeInstallPromptEvent;
    notify();
  });
  window.addEventListener("appinstalled", () => {
    captured = null;
    notify();
  });
}

function subscribe(callback: () => void) {
  listeners.add(callback);
  return () => {
    listeners.delete(callback);
  };
}

export function useInstallPrompt() {
  const available = useSyncExternalStore(
    subscribe,
    () => captured !== null,
    () => false,
  );

  const install = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!captured) return "unavailable";
    const prompt = captured;
    await prompt.prompt();
    const choice = await prompt.userChoice;
    captured = null;
    notify();
    return choice.outcome;
  }, []);

  return { available, install, isStandalone: detectStandalone(), isIOS: detectIOS() };
}
