import { api } from "./api";

export type PushResult = "ok" | "unsupported" | "denied" | "unconfigured" | "error";

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function pushSupported(): boolean {
  return "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export async function enablePush(): Promise<PushResult> {
  if (!pushSupported()) return "unsupported";
  try {
    const vapid = await api.get<{ public_key: string; configured: boolean }>("/push/vapid-key", false);
    if (!vapid.configured || !vapid.public_key) return "unconfigured";
    const permission = await Notification.requestPermission();
    if (permission !== "granted") return "denied";
    const registration = await navigator.serviceWorker.getRegistration();
    const scopeRegistration = registration ?? (await navigator.serviceWorker.ready);
    const existing = await scopeRegistration.pushManager.getSubscription();
    const subscription =
      existing ??
      (await scopeRegistration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.public_key) as BufferSource,
      }));
    await api.post("/push/subscribe", subscription.toJSON());
    return "ok";
  } catch {
    return "error";
  }
}

export async function disablePush(): Promise<boolean> {
  if (!pushSupported()) return false;
  try {
    const registration = await navigator.serviceWorker.getRegistration();
    const subscription = await registration?.pushManager.getSubscription();
    if (subscription) {
      await api.post("/push/unsubscribe", { endpoint: subscription.endpoint });
      await subscription.unsubscribe();
    }
    return true;
  } catch {
    return false;
  }
}
