import { useCallback, useEffect, useState } from "react";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

let captured: BeforeInstallPromptEvent | null = null;

export function useInstallPrompt() {
  const [available, setAvailable] = useState(Boolean(captured));

  useEffect(() => {
    const onPrompt = (event: Event) => {
      event.preventDefault();
      captured = event as BeforeInstallPromptEvent;
      setAvailable(true);
    };
    const onInstalled = () => {
      captured = null;
      setAvailable(false);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  const install = useCallback(async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!captured) return "unavailable";
    await captured.prompt();
    const choice = await captured.userChoice;
    captured = null;
    setAvailable(false);
    return choice.outcome;
  }, []);

  const isStandalone =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(display-mode: standalone)").matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true);

  return { available, install, isStandalone };
}
