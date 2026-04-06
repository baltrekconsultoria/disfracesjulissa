import { useState, useCallback, useRef, useEffect } from "react";
import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import { toast } from "sonner";

interface QRScannerOptions {
  /** Called when a valid disfraz UUID is extracted from QR scan */
  onDetected: (disfrazId: string) => void;
  /** Called on Enter key when no QR pattern is detected — use for SKU fallback */
  onFallbackEnter?: (value: string) => void;
  /** Whether to auto-focus the input on mount (default: true) */
  autoFocus?: boolean;
  /** Debounce delay in ms for onChange detection (default: 50) */
  debounceMs?: number;
}

/**
 * Optimized QR scanner hook.
 * Uses useRef as internal buffer to avoid re-renders per keystroke from physical scanners.
 * Only updates React state via debounce for text search display.
 * Detects QR patterns and extracts UUID without making any DB query.
 */
export function useQRScanner({ onDetected, onFallbackEnter, autoFocus = true, debounceMs = 50 }: QRScannerOptions) {
  // Visible state — updated via debounce, used for text search
  const [value, setValue] = useState("");
  // Internal buffer — accumulates characters without triggering renders
  const bufferRef = useRef("");
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const processingRef = useRef(false);

  useEffect(() => {
    if (autoFocus) {
      const t = setTimeout(() => inputRef.current?.focus(), 100);
      return () => clearTimeout(t);
    }
  }, [autoFocus]);

  // Cleanup timeouts on unmount
  useEffect(() => {
    return () => {
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
      if (displayTimeoutRef.current) clearTimeout(displayTimeoutRef.current);
    };
  }, []);

  const clearInput = useCallback(() => {
    bufferRef.current = "";
    setValue("");
    if (inputRef.current) {
      inputRef.current.value = "";
    }
    // Re-focus for next scan
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  const processQR = useCallback((text: string): boolean => {
    if (processingRef.current) return false;
    const id = extractDisfrazIdFromScan(text);
    if (!id) return false;

    processingRef.current = true;
    try {
      // No DB query here — just pass the UUID to the consumer
      onDetected(id);
      clearInput();
      return true;
    } catch {
      toast.error("Error al procesar el código QR");
      return false;
    } finally {
      processingRef.current = false;
    }
  }, [onDetected, clearInput]);

  const onChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const v = e.target.value;
    bufferRef.current = v;

    // Cancel pending timers
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (displayTimeoutRef.current) clearTimeout(displayTimeoutRef.current);

    // Check if QR pattern is present — fire immediately (UUID already validated by regex)
    if (extractDisfrazIdFromScan(v)) {
      console.debug("[QR-Scanner] Patrón detectado en onChange, disparando inmediatamente:", v.substring(0, 60));
      processQR(v);
    } else {
      // For manual text typing, update display state with a longer debounce
      displayTimeoutRef.current = setTimeout(() => {
        setValue(bufferRef.current);
      }, 150);
    }
  }, [processQR, debounceMs]);

  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== "Enter") return;
    const currentValue = bufferRef.current || (e.target as HTMLInputElement).value;
    if (!currentValue.trim()) return;
    e.preventDefault();

    // Cancel any pending timers
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (displayTimeoutRef.current) clearTimeout(displayTimeoutRef.current);

    console.debug("[QR-Scanner] Enter recibido, valor crudo:", JSON.stringify(currentValue));

    // Try QR first
    const handled = processQR(currentValue);
    if (!handled) {
      console.debug("[QR-Scanner] No se detectó patrón QR/UUID en:", JSON.stringify(currentValue));
      if (onFallbackEnter) {
        // Update display state immediately for text search
        setValue(currentValue);
        onFallbackEnter(currentValue);
      }
    }
  }, [processQR, onFallbackEnter]);

  return {
    value,
    setValue: useCallback((v: string) => {
      bufferRef.current = v;
      setValue(v);
      if (inputRef.current) {
        inputRef.current.value = v;
      }
    }, []),
    ref: inputRef,
    inputProps: {
      onChange,
      onKeyDown,
      ref: inputRef,
      defaultValue: "",
    },
  };
}
