import { useEffect, useState, useCallback, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

const STORAGE_PREFIX_V2 = "alquiler_draft_v2_";
const STORAGE_PREFIX_V1 = "alquiler_draft_v1_";

export interface DraftDisfrazResumen {
  id: string;
  sku: string | null;
  nombre: string | null;
  talla: string | null;
}

export interface DraftResumen {
  /** @deprecated mantener compatibilidad con drafts 1-disfraz; espejea el primer item de disfraces[] */
  disfraz_id: string | null;
  sku: string | null;
  nombre: string | null;
  talla: string | null;
  cliente_id: string | null;
  cliente_nombre: string | null;
  /** Lista completa de disfraces seleccionados (multi-disfraz) */
  disfraces: DraftDisfrazResumen[];
}

export interface AlquilerDraft {
  step: number;
  /** @deprecated, mantenido por compat; nuevo storage usa disfraces[] */
  disfraz: any | null;
  /** Lista nueva multi-disfraz */
  disfraces: any[];
  cliente: any | null;
  form: Record<string, any>;
  resumen: DraftResumen;
  savedAt: string;
}

export type DraftConflict =
  | { ok: true }
  | { ok: false; reason: "already_contracted_by_me"; numero_contrato?: string; sku?: string | null }
  | { ok: false; reason: "taken_by_other"; sku?: string | null }
  | { ok: false; reason: "not_available"; estado?: string; sku?: string | null };

function keyFor(userId: string | null | undefined) {
  return `${STORAGE_PREFIX_V2}${userId ?? "anon"}`;
}
function legacyKeyFor(userId: string | null | undefined) {
  return `${STORAGE_PREFIX_V1}${userId ?? "anon"}`;
}

function buildResumen(disfraces: any[], cliente: any | null): DraftResumen {
  const list: DraftDisfrazResumen[] = (disfraces ?? []).filter(Boolean).map((d) => ({
    id: d.id,
    sku: d.sku ?? null,
    nombre: d.nombre ?? null,
    talla: d.talla ?? null,
  }));
  const first = list[0] ?? null;
  return {
    disfraz_id: first?.id ?? null,
    sku: first?.sku ?? null,
    nombre: first?.nombre ?? null,
    talla: first?.talla ?? null,
    cliente_id: cliente?.id ?? null,
    cliente_nombre: cliente?.nombre ?? null,
    disfraces: list,
  };
}

export function readAlquilerDraft(userId: string | null | undefined): AlquilerDraft | null {
  try {
    let raw = localStorage.getItem(keyFor(userId));
    if (!raw) {
      // migrate v1 → v2 silently
      const legacy = localStorage.getItem(legacyKeyFor(userId));
      if (legacy) {
        try {
          const parsed = JSON.parse(legacy);
          const migrated: AlquilerDraft = {
            step: parsed.step ?? 1,
            disfraz: parsed.disfraz ?? null,
            cliente: parsed.cliente ?? null,
            form: parsed.form ?? {},
            resumen: buildResumen(parsed.disfraz ?? null, parsed.cliente ?? null),
            savedAt: parsed.savedAt ?? new Date().toISOString(),
          };
          localStorage.setItem(keyFor(userId), JSON.stringify(migrated));
          localStorage.removeItem(legacyKeyFor(userId));
          raw = JSON.stringify(migrated);
        } catch { /* ignore */ }
      }
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AlquilerDraft;
    if (!parsed.resumen) parsed.resumen = buildResumen(parsed.disfraz ?? null, parsed.cliente ?? null);
    return parsed;
  } catch {
    return null;
  }
}

export function clearAlquilerDraft(userId: string | null | undefined) {
  try {
    localStorage.removeItem(keyFor(userId));
    localStorage.removeItem(legacyKeyFor(userId));
  } catch { /* ignore */ }
  emitDraftChanged();
}

export function saveAlquilerDraft(
  userId: string | null | undefined,
  draft: Omit<AlquilerDraft, "savedAt" | "resumen"> & { resumen?: DraftResumen }
) {
  try {
    const payload: AlquilerDraft = {
      step: draft.step,
      disfraz: draft.disfraz,
      cliente: draft.cliente,
      form: draft.form,
      resumen: draft.resumen ?? buildResumen(draft.disfraz, draft.cliente),
      savedAt: new Date().toISOString(),
    };
    localStorage.setItem(keyFor(userId), JSON.stringify(payload));
    emitDraftChanged();
  } catch { /* ignore */ }
}

export function emitDraftChanged() {
  try { window.dispatchEvent(new Event("alquiler-draft-changed")); } catch { /* ignore */ }
}

/** Validate a draft against current server state. */
export async function validateDraftAgainstServer(
  draft: AlquilerDraft | null,
  currentUserId: string | null | undefined
): Promise<DraftConflict> {
  if (!draft?.disfraz?.id) return { ok: true };
  const disfrazId = draft.disfraz.id as string;

  const { data: d } = await supabase
    .from("disfraces")
    .select("estado_alquiler, activo, sku")
    .eq("id", disfrazId)
    .maybeSingle();

  if (!d || d.activo === false) {
    return { ok: false, reason: "not_available", estado: d?.estado_alquiler ?? "baja" };
  }

  if (d.estado_alquiler === "disponible" || d.estado_alquiler === "nuevo") {
    return { ok: true };
  }

  // Disfraz no disponible — ¿lo tomó el propio usuario?
  if (currentUserId) {
    const { data: mine } = await supabase
      .from("alquileres")
      .select("numero_contrato")
      .eq("disfraz_id", disfrazId)
      .eq("user_id", currentUserId)
      .in("estado", ["activo", "reservado"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (mine?.numero_contrato) {
      return { ok: false, reason: "already_contracted_by_me", numero_contrato: mine.numero_contrato };
    }
  }

  if (d.estado_alquiler === "reservado" || d.estado_alquiler === "alquilado") {
    return { ok: false, reason: "taken_by_other", sku: d.sku };
  }

  return { ok: false, reason: "not_available", estado: d.estado_alquiler };
}

/** Reactive flag — true when a draft exists. */
export function useHasAlquilerDraft(userId: string | null | undefined) {
  const [has, setHas] = useState<boolean>(() => !!readAlquilerDraft(userId));
  const refresh = useCallback(() => setHas(!!readAlquilerDraft(userId)), [userId]);
  useEffect(() => {
    refresh();
    const onStorage = (e: StorageEvent) => { if (e.key === keyFor(userId)) refresh(); };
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

/** Reactive summary + periodic server validation. */
export function useAlquilerDraftSummary(userId: string | null | undefined) {
  const [draft, setDraft] = useState<AlquilerDraft | null>(() => readAlquilerDraft(userId));
  const [conflict, setConflict] = useState<DraftConflict>({ ok: true });
  const [validating, setValidating] = useState(false);
  const lastValidatedFor = useRef<string | null>(null);

  const refresh = useCallback(() => setDraft(readAlquilerDraft(userId)), [userId]);

  useEffect(() => {
    refresh();
    const onStorage = (e: StorageEvent) => { if (e.key === keyFor(userId)) refresh(); };
    const onCustom = () => refresh();
    window.addEventListener("storage", onStorage);
    window.addEventListener("alquiler-draft-changed", onCustom);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("alquiler-draft-changed", onCustom);
    };
  }, [userId, refresh]);

  const validate = useCallback(async () => {
    const current = readAlquilerDraft(userId);
    if (!current?.disfraz?.id) {
      lastValidatedFor.current = null;
      setConflict({ ok: true });
      return { ok: true } as DraftConflict;
    }
    setValidating(true);
    try {
      const result = await validateDraftAgainstServer(current, userId);
      lastValidatedFor.current = current.disfraz.id;
      setConflict(result);
      // Auto-clean on self-contracted / taken_by_other
      if (result.ok === false) {
        if (result.reason === "already_contracted_by_me" || result.reason === "taken_by_other") {
          clearAlquilerDraft(userId);
          setDraft(null);
        }
      }
      return result;
    } finally {
      setValidating(false);
    }
  }, [userId]);

  useEffect(() => {
    if (!draft?.disfraz?.id) return;
    void validate();
    const t = setInterval(() => { void validate(); }, 60_000);
    return () => clearInterval(t);
  }, [draft?.disfraz?.id, validate]);

  return { draft, resumen: draft?.resumen ?? null, savedAt: draft?.savedAt ?? null, conflict, validating, validate, refresh };
}
