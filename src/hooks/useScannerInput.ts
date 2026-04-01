import { supabase } from "@/integrations/supabase/client";

// Matches disfraz/{uuid} or disfraz-{uuid} (with or without hyphens in UUID)
const DISFRAZ_PATTERN = /disfraz[\/-]([0-9a-f\-]{32,36})/i;

/** Converts a 32-char hex string to standard UUID format (8-4-4-4-12) */
function toUUID(hex: string): string {
  const clean = hex.replace(/-/g, "");
  if (clean.length !== 32) return hex;
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

/**
 * Extracts disfraz UUID from a scanned QR input.
 * Supports: full URL, path with dashes, path without dashes in UUID.
 */
export function extractDisfrazIdFromScan(input: string): string | null {
  const match = input.match(DISFRAZ_PATTERN);
  if (!match) return null;
  return toUUID(match[1]);
}

/**
 * Fetches a disfraz by its UUID (used by Lavandería, Taller, Recepción, etc.).
 * NOTE: InventoryList uses queryClient.fetchQuery with cache instead.
 */
export async function fetchDisfrazById(id: string) {
  const { data, error } = await supabase
    .from("disfraces")
    .select("id, sku, nombre, estado_alquiler, talla, categoria")
    .eq("id", id)
    .maybeSingle();
  if (error) throw error;
  return data;
}
