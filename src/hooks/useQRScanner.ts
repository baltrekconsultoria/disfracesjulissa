import { useState, useCallback, useRef, useEffect } from "react";
import { extractDisfrazIdFromScan, fetchDisfrazById } from "@/hooks/useScannerInput";
import { toast } from "sonner";

interface QRScannerOptions {
  /** Called when a valid disfraz is detected from QR scan */
  onDetected: (disfrazId: string, disfraz: { id: string; sku: string; nombre: string; estado_alquiler: string; talla: string | null; categoria: string }) => void;
  /** Called on Enter key when no QR pattern is detected — use for SKU fallback */
  onFallbackEnter?: (value: string) => void;
  /** Whether to auto-focus the input on mount (default: true) */
  autoFocus?: boolean;
  /** Debounce delay in ms for onChange detection (default: 200) */
  debounceMs?: number;
}

/**
 * Unified QR scanner hook for all modules.
 * Detects QR patterns in onChange (debounced) and onKeyDown Enter (immediate).
 * Returns input props ready to spread onto an <Input> component.
 */
export function useQRScanner({ onDetected, onFallbackEnter, autoFocus = true, debounceMs = 200 }: QRScannerOptions) {
  const [value, setValue] = useState("");
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ref = useRef<HTMLInputElement>(null);
  const processingRef = useRef(false);

  useEffect(() => {
    if (autoFocus) {
      // Small delay to ensure DOM is ready
      const t = setTimeout(() => ref.current?.focus(), 100);
      return () => clearTimeout(t);
    }
  }, [autoFocus]);

  // Cleanup timeout on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const processQR = useCallback(async (text: string): Promise<boolean> => {
    if (processingRef.current) return false;
    const id = extractDisfrazIdFromScan(text);
    if (!id) return false;

    processingRef.current = true;
    try {
      const disfraz = await fetchDisfrazById(id);
      if (disfraz) {
        onDetected(id, disfraz);
        setValue("");
        return true;
      } else {
        toast.error("Disfraz no encontrado");
        setValue("");
        return true; // consumed the input even though not found
      }
    } catch {
      toast.error("Error al buscar el disfraz");
      return false;
    } finally {
      processingRef.current = false;
    }
  }, [onDetected]);

  const onChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    setValue(v);

    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    // Check if QR pattern is present
    if (extractDisfrazIdFromScan(v)) {
      timeoutRef.current = setTimeout(() => {
        processQR(v);
      }, debounceMs);
    }
  }, [processQR, debounceMs]);

  const onKeyDown = useCallback(async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter" || !value.trim()) return;
    e.preventDefault();

    // Cancel any pending debounce
    if (timeoutRef.current) clearTimeout(timeoutRef.current);

    // Try QR first
    const handled = await processQR(value);
    if (!handled && onFallbackEnter) {
      onFallbackEnter(value);
    }
  }, [value, processQR, onFallbackEnter]);

  return {
    value,
    setValue,
    ref,
    inputProps: {
      value,
      onChange,
      onKeyDown,
      ref,
    },
  };
}
