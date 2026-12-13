import { rawRequest } from "./api";

const QUEUE_KEY = "lifeos:offline-queue";

export interface QueuedOperation {
  id: string;
  method: "POST" | "PATCH" | "PUT" | "DELETE";
  path: string;
  body: unknown;
  label: string;
  createdAt: number;
}

function readQueue(): QueuedOperation[] {
  try {
    const raw = localStorage.getItem(QUEUE_KEY);
    return raw ? (JSON.parse(raw) as QueuedOperation[]) : [];
  } catch {
    return [];
  }
}

function writeQueue(items: QueuedOperation[]) {
  try {
    localStorage.setItem(QUEUE_KEY, JSON.stringify(items));
  } catch {
    /* ignore */
  }
  notify();
}

export function queueLength(): number {
  return readQueue().length;
}

export function enqueueOperation(
  op: Omit<QueuedOperation, "id" | "createdAt">,
): QueuedOperation {
  const item: QueuedOperation = {
    ...op,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    createdAt: Date.now(),
  };
  const queue = readQueue();
  queue.push(item);
  writeQueue(queue);
  return item;
}

function notify() {
  window.dispatchEvent(new Event("lifeos:queue"));
}

let flushing = false;

export async function flushQueue(): Promise<{ synced: number; failed: number; conflicts: number }> {
  if (flushing || !navigator.onLine) return { synced: 0, failed: 0, conflicts: 0 };
  flushing = true;
  let synced = 0;
  let failed = 0;
  let conflicts = 0;
  try {
    let queue = readQueue();
    for (const item of [...queue]) {
      try {
        const response = await rawRequest(item.path, { method: item.method, body: item.body });
        if (response.status === 401) break;
        if (response.status === 409) {
          conflicts += 1;
          queue = queue.filter((q) => q.id !== item.id);
          writeQueue(queue);
          window.dispatchEvent(
            new CustomEvent("lifeos:sync-conflict", { detail: { label: item.label } }),
          );
          continue;
        }
        queue = queue.filter((q) => q.id !== item.id);
        writeQueue(queue);
        if (response.ok) {
          synced += 1;
        } else {
          failed += 1;
        }
      } catch {
        break;
      }
    }
  } finally {
    flushing = false;
    notify();
    window.dispatchEvent(
      new CustomEvent("lifeos:sync-done", { detail: { synced, failed, conflicts } }),
    );
  }
  return { synced, failed, conflicts };
}

if (typeof window !== "undefined") {
  window.addEventListener("online", () => {
    void flushQueue();
  });
  window.addEventListener("lifeos:queue", () => {
    if (navigator.onLine) void flushQueue();
  });
}
