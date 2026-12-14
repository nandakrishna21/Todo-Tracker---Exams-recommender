import { useState } from "react";
import { useToast } from "../context/ToastContext";
import { useInstallPrompt } from "../lib/useInstallPrompt";
import { Icon } from "./Icon";

const DISMISS_KEY = "lifeos:install:dismissed";

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

function persistDismissed() {
  try {
    localStorage.setItem(DISMISS_KEY, "1");
  } catch {
    /* storage unavailable */
  }
}

const IOS_HINT = "Tap the Share icon, then “Add to Home Screen”.";
const MENU_HINT = "Open your browser menu, then choose “Install app”.";

export function InstallBanner() {
  const { available, install, isStandalone, isIOS } = useInstallPrompt();
  const toast = useToast();
  const [dismissed, setDismissed] = useState(readDismissed);
  const [busy, setBusy] = useState(false);

  if (isStandalone || dismissed || (!available && !isIOS)) return null;

  const dismiss = () => {
    persistDismissed();
    setDismissed(true);
  };

  const onInstall = async () => {
    if (!available) {
      toast.info(IOS_HINT);
      return;
    }
    setBusy(true);
    const outcome = await install();
    setBusy(false);
    if (outcome === "accepted") {
      toast.success("LifeOS installed");
      dismiss();
    } else if (outcome === "dismissed") {
      toast.info("Installation dismissed");
    } else if (isIOS) {
      toast.info(IOS_HINT);
    } else {
      toast.info(MENU_HINT);
    }
  };

  return (
    <div className="flex items-center gap-3 rounded-2xl border border-[var(--primary)]/30 bg-[var(--primary-soft)] px-3 py-2.5">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[var(--primary)] text-white">
        <Icon name="download" size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">Install LifeOS on your phone</p>
        <p className="muted text-[11px]">
          {isIOS ? IOS_HINT : "Open fullscreen, launch faster and use it offline."}
        </p>
      </div>
      <button type="button" className="btn-primary shrink-0 px-3 py-1.5 text-xs" onClick={() => void onInstall()} disabled={busy}>
        {available ? "Install" : "How"}
      </button>
      <button type="button" className="icon-btn shrink-0" onClick={dismiss} aria-label="Dismiss install banner">
        <Icon name="x" size={15} />
      </button>
    </div>
  );
}
