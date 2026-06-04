import { useEffect, useState, useCallback } from "react";

const STORAGE_PREFIX = "alquiler_draft_v1_";

export interface AlquilerDraft {
  step: number;
  disfraz: any | null;
  cliente: any | null;
  form: Record<string, any>;
  savedAt: string;
}

function keyFor(userId: string | null | undefined) {
  return `${STORAGE_PREFIX}${userId ?? "anon"}`;
}

export function readAlquilerDraft(userId: string | null | undefined): AlquilerDraft | null {
  try {
    const raw = localStorage.getItem(keyFor(userId));
    if (!raw) return null;
    return JSON.parse(raw) as AlquilerDraft;
  } catch {
    return null;
  }
}

export function clearAlquilerDraft(userId: string | null | undefined) {
  try { localStorage.removeItem(keyFor(userId)); } catch { /* ignore */ }
}

export function saveAlquilerDraft(userId: string | null | undefined, draft: Omit<AlquilerDraft, "savedAt">) {
  try {
    const payload: AlquilerDraft = { ...draft, savedAt: new Date().toISOString() };
    localStorage.setItem(keyFor(userId), JSON.stringify(payload));
  } catch { /* ignore */ }
}

/** Reactive flag — true when a draft exists for this user. Refreshes on storage changes. */
export function useHasAlquilerDraft(userId: string | null | undefined) {
  const [has, setHas] = useState<boolean>(() => !!readAlquilerDraft(userId));
  const refresh = useCallback(() => setHas(!!readAlquilerDraft(userId)), [userId]);
  useEffect(() => {
    refresh();
    const onStorage = (e: StorageEvent) => {
      if (e.key === keyFor(userId)) refresh();
    };
    const onCustom = () => refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("alquiler-draft-changed", onCustom);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("alquiler-draft-changed", onCustom);
    };
  }, [userId, refresh]);
  return { has, refresh };
}

export function emitDraftChanged() {
  try { window.dispatchEvent(new Event("alquiler-draft-changed")); } catch { /* ignore */ }
}
