import { supabase } from "@/integrations/supabase/client";

// Pattern: matches /disfraz/{uuid} in a URL
const DISFRAZ_URL_PATTERN = /\/disfraz\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i;

/**
 * Extracts disfraz UUID from a scanned QR URL.
 * Returns null if input is a manual SKU (not a URL).
 */
export function extractDisfrazIdFromScan(input: string): string | null {
  const match = input.match(DISFRAZ_URL_PATTERN);
  return match ? match[1] : null;
}

/**
 * Fetches a disfraz by its UUID (used after QR scan detection).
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
