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
  /** Cooldown in ms after successful detection to ignore scanner trailing chars (default: 400) */
  cooldownMs?: number;
}

/**
 * Optimized QR scanner hook with post-detection cooldown.
 * Uses useRef as internal buffer to avoid re-renders per keystroke from physical scanners.
 * After detecting a QR, enters a cooldown period to absorb trailing characters
 * and the final Enter key sent by HID scanners like CHZ 6007.
 */
export function useQRScanner({
  onDetected,
  onFallbackEnter,
  autoFocus = true,
  debounceMs = 50,
  cooldownMs = 400,
}: QRScannerOptions) {
  const [value, setValue] = useState("");
  const bufferRef = useRef("");
  const timeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const displayTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const processingRef = useRef(false);
  // Cooldown flag — when true, all input events are ignored (scanner still sending chars)
  const cooldownRef = useRef(false);
  const cooldownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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
      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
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
    if (processingRef.current || cooldownRef.current) return false;
    const id = extractDisfrazIdFromScan(text);
    if (!id) return false;

    processingRef.current = true;
    try {
      onDetected(id);

      // Enter cooldown — ignore all further input while scanner finishes sending chars
      cooldownRef.current = true;
      console.debug("[QR-Scanner] Cooldown activado por", cooldownMs, "ms");

      if (cooldownTimerRef.current) clearTimeout(cooldownTimerRef.current);
      cooldownTimerRef.current = setTimeout(() => {
        cooldownRef.current = false;
        clearInput();
        console.debug("[QR-Scanner] Cooldown terminado, input limpiado");
      }, cooldownMs);

      return true;
    } catch {
      toast.error("Error al procesar el código QR");
      return false;
    } finally {
      processingRef.current = false;
    }
  }, [onDetected, clearInput, cooldownMs]);

  const onChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    // During cooldown, absorb and discard all input from trailing scanner chars
    if (cooldownRef.current) {
      e.target.value = "";
      return;
    }

    const v = e.target.value;
    bufferRef.current = v;

    // Cancel pending timers
    if (timeoutRef.current) clearTimeout(timeoutRef.current);
    if (displayTimeoutRef.current) clearTimeout(displayTimeoutRef.current);

    // Check if QR pattern is present — fire immediately
    if (extractDisfrazIdFromScan(v)) {
      console.debug("[QR-Scanner] Patrón detectado en onChange, disparando inmediatamente:", v.substring(0, 60));
      processQR(v);
    } else {
      // For manual text typing, update display state with a longer debounce
      displayTimeoutRef.current = setTimeout(() => {
        setValue(bufferRef.current);
      }, 150);
    }
  }, [processQR]);

  const onKeyDown = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    // During cooldown, absorb Enter and all keys from trailing scanner output
    if (cooldownRef.current) {
      e.preventDefault();
      return;
    }

    if (e.key !== "Enter" && e.key !== "Tab") return;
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
