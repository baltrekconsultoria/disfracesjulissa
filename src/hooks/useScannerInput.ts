import { supabase } from "@/integrations/supabase/client";

// Regex patterns for extracting disfraz UUID from scanner input
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const HEX32_PATTERN = /[0-9a-f]{32}/i;
const DISFRAZ_PATH_PATTERN = /disfraz[\/-]([0-9a-f\-]{32,36})/i;

/** Converts a 32-char hex string to standard UUID format (8-4-4-4-12) */
function toUUID(hex: string): string {
  const clean = hex.replace(/-/g, "");
  if (clean.length !== 32) return hex;
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`;
}

/**
 * Extracts disfraz UUID from a scanned QR input.
 * Uses a tiered strategy for maximum compatibility with hardware scanners:
 * 1. Normalize input (trim whitespace, control chars)
 * 2. Try disfraz/{uuid} or disfraz-{uuid} pattern (URL or path)
 * 3. Try standalone UUID (8-4-4-4-12)
 * 4. Try raw hex32 and convert to UUID
 */
export function extractDisfrazIdFromScan(input: string): string | null {
  // Step 1: Normalize — trim whitespace, newlines, carriage returns, null bytes
  const cleaned = input.replace(/[\r\n\t\0]/g, "").trim();
  if (!cleaned) return null;

  // Step 2: Try disfraz path pattern (covers full URLs and paths)
  const pathMatch = cleaned.match(DISFRAZ_PATH_PATTERN);
  if (pathMatch) {
    return toUUID(pathMatch[1]);
  }

  // Step 3: Try standalone UUID anywhere in the string
  const uuidMatch = cleaned.match(UUID_PATTERN);
  if (uuidMatch) {
    return uuidMatch[0].toLowerCase();
  }

  // Step 4: Try raw hex32 (UUID without hyphens)
  const hexMatch = cleaned.match(HEX32_PATTERN);
  if (hexMatch) {
    return toUUID(hexMatch[0]);
  }

  return null;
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
