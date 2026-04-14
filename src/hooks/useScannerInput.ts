// Regex patterns for extracting disfraz UUID from scanner input
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const HEX32_PATTERN = /[0-9a-f]{32}/i;
const SKU_PATTERN = /^DJ-\d{4,6}$/i;

/**
 * Keyboard layout mapping: Spanish (LAA) and other layouts may remap
 * certain US-QWERTY characters when the scanner sends HID keycodes.
 * 
 * Known mappings (ES-LAA):
 *   : → Ñ/ñ    / → -    - → '    ; → ñ
 * 
 * We normalize these BEFORE attempting pattern matching.
 */
const LAYOUT_CHAR_MAP: Record<string, string> = {
  'Ñ': ':',
  'ñ': ':',
  // Spanish LAA maps US slash to dash — but we handle separators generically below
};

/** Strips all ASCII control characters, normalizes keyboard layout artifacts, and trims */
export function sanitizeScannerInput(input: string): string {
  // eslint-disable-next-line no-control-regex
  let cleaned = input.replace(/[\x00-\x1F\x7F]/g, "");
  
  // Apply known keyboard layout character mappings
  for (const [from, to] of Object.entries(LAYOUT_CHAR_MAP)) {
    cleaned = cleaned.split(from).join(to);
  }
  
  return cleaned.trim();
}

/** Checks if the input looks like a SKU (e.g. DJ-000197) */
export function isSKU(input: string): boolean {
  return SKU_PATTERN.test(sanitizeScannerInput(input));
}

/** Converts a 32-char hex string to standard UUID format (8-4-4-4-12) */
function toUUID(hex: string): string {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "");
  if (clean.length !== 32) return hex;
  return `${clean.slice(0, 8)}-${clean.slice(8, 12)}-${clean.slice(12, 16)}-${clean.slice(16, 20)}-${clean.slice(20)}`.toLowerCase();
}

/**
 * Extracts hex characters from a segment that should contain a UUID,
 * tolerating any non-hex separators (hyphens, apostrophes, dots, etc.)
 * that keyboard layout mismatches may have injected.
 */
function extractHexFromSegment(segment: string): string | null {
  const hexOnly = segment.replace(/[^0-9a-fA-F]/g, "");
  if (hexOnly.length === 32) {
    return toUUID(hexOnly);
  }
  return null;
}

/**
 * Extracts disfraz UUID from a scanned QR input.
 * 
 * LAYOUT-AGNOSTIC: After sanitizing known keyboard layout artifacts,
 * the parser extracts hex characters while ignoring any non-hex separators.
 * This makes it resilient to Spanish (LAA), Portuguese, French, and other
 * keyboard layouts that remap US-QWERTY punctuation.
 *
 * Strategy:
 * 1. Normalize input (strip control chars + layout normalization + trim)
 * 2. Look for "disfraz" keyword and extract hex chars after it
 * 3. Try standard UUID pattern (8-4-4-4-12)
 * 4. Try to find 32+ hex chars with any separators between them
 * 5. Try raw hex32 block
 */
export function extractDisfrazIdFromScan(input: string): string | null {
  const cleaned = sanitizeScannerInput(input);
  if (!cleaned) return null;

  // Step 2: Look for "disfraz" keyword followed by any separator, then extract hex
  const disfrazIdx = cleaned.toLowerCase().indexOf("disfraz");
  if (disfrazIdx !== -1) {
    // Take everything after "disfraz" + separator char(s)
    const afterDisfraz = cleaned.slice(disfrazIdx + 7);
    // Skip leading non-hex separators (/, -, :, ', etc.)
    const hexPortion = afterDisfraz.replace(/^[^0-9a-fA-F]+/, "");
    // Take enough characters to contain a UUID (32 hex + up to ~4 separators)
    const candidate = hexPortion.slice(0, 50);
    const result = extractHexFromSegment(candidate);
    if (result) return result;
  }

  // Step 3: Try standard UUID anywhere in the string
  const uuidMatch = cleaned.match(UUID_PATTERN);
  if (uuidMatch) {
    return uuidMatch[0].toLowerCase();
  }

  // Step 4: Try to find a sequence of 32 hex chars with non-hex separators
  // This catches UUIDs with apostrophes, dots, or other layout-injected chars
  // Pattern: at least 32 hex chars interspersed with non-hex, non-space separators
  const hexWithSeparators = cleaned.match(/[0-9a-fA-F](?:[0-9a-fA-F'.\-_:;,]{30,50})[0-9a-fA-F]/);
  if (hexWithSeparators) {
    const result = extractHexFromSegment(hexWithSeparators[0]);
    if (result) return result;
  }

  // Step 5: Try raw hex32 (UUID without any separators)
  const hexMatch = cleaned.match(HEX32_PATTERN);
  if (hexMatch) {
    return toUUID(hexMatch[0]);
  }

  return null;
}
