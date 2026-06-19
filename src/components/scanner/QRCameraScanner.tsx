import { useEffect, useRef, useState } from "react";
import { Html5Qrcode, Html5QrcodeSupportedFormats } from "html5-qrcode";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Camera, SwitchCamera, AlertCircle } from "lucide-react";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onClose: () => void;
  /** Called with the raw decoded text. The parent decides how to interpret it. */
  onDetected: (rawText: string) => void;
  title?: string;
}

const REGION_ID = "qr-camera-region";

export default function QRCameraScanner({ open, onClose, onDetected, title = "Escanear QR con cámara" }: Props) {
  const scannerRef = useRef<Html5Qrcode | null>(null);
  const lastDetectionRef = useRef<{ text: string; at: number } | null>(null);
  const [cameras, setCameras] = useState<{ id: string; label: string }[]>([]);
  const [currentCameraId, setCurrentCameraId] = useState<string | null>(null);
  const [status, setStatus] = useState<"idle" | "starting" | "running" | "denied" | "no-camera" | "error">("idle");
  const [errorMsg, setErrorMsg] = useState<string>("");

  // Start / stop the camera when dialog opens/closes
  useEffect(() => {
    if (!open) return;

    let cancelled = false;

    const start = async () => {
      setStatus("starting");
      setErrorMsg("");
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setStatus("no-camera");
          setErrorMsg("Este equipo no soporta acceso a la cámara desde el navegador.");
          return;
        }

        const devices = await Html5Qrcode.getCameras();
        if (cancelled) return;

        if (!devices || devices.length === 0) {
          setStatus("no-camera");
          setErrorMsg("No se detectó ninguna cámara.");
          return;
        }
        setCameras(devices);

        // Prefer back camera by label
        const back = devices.find((d) => /back|trase|rear|environment/i.test(d.label));
        const chosenId = currentCameraId ?? back?.id ?? devices[devices.length - 1].id;
        setCurrentCameraId(chosenId);

        const scanner = new Html5Qrcode(REGION_ID, {
          formatsToSupport: [Html5QrcodeSupportedFormats.QR_CODE],
          verbose: false,
        });
        scannerRef.current = scanner;

        await scanner.start(
          chosenId,
          {
            fps: 10,
            qrbox: (vw, vh) => {
              const base = Math.floor(Math.min(vw || 0, vh || 0) * 0.75);
              const size = Math.max(50, base || 250);
              return { width: size, height: size };
            },
            aspectRatio: 1.0,
          },
          (decodedText) => {
            // Cooldown 1.5s between detections of the same text
            const now = Date.now();
            const last = lastDetectionRef.current;
            if (last && last.text === decodedText && now - last.at < 1500) return;
            lastDetectionRef.current = { text: decodedText, at: now };

            try {
              if (navigator.vibrate) navigator.vibrate(80);
            } catch {
              /* noop */
            }
            onDetected(decodedText);
          },
          () => {
            /* per-frame error — ignored */
          }
        );
        if (!cancelled) setStatus("running");
      } catch (err: any) {
        if (cancelled) return;
        const msg = String(err?.message || err);
        if (/permission|denied|notallowed/i.test(msg)) {
          setStatus("denied");
          setErrorMsg("Permiso de cámara denegado. Habilítalo desde la barra de direcciones del navegador.");
        } else {
          setStatus("error");
          setErrorMsg(msg || "No se pudo iniciar la cámara.");
        }
      }
    };

    start();

    return () => {
      cancelled = true;
      const sc = scannerRef.current;
      scannerRef.current = null;
      if (sc) {
        try {
          // Html5QrcodeScannerState.SCANNING === 2, PAUSED === 3
          const state = typeof sc.getState === "function" ? sc.getState() : 0;
          if (state === 2 || state === 3) {
            sc.stop()
              .then(() => { try { sc.clear(); } catch { /* noop */ } })
              .catch(() => { try { sc.clear(); } catch { /* noop */ } });
          } else {
            try { sc.clear(); } catch { /* noop */ }
          }
        } catch {
          try { sc.clear(); } catch { /* noop */ }
        }
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, currentCameraId]);

  const switchCamera = () => {
    if (cameras.length < 2 || !currentCameraId) return;
    const idx = cameras.findIndex((c) => c.id === currentCameraId);
    const next = cameras[(idx + 1) % cameras.length];
    setCurrentCameraId(next.id);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next) onClose();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md p-0 overflow-hidden">
        <DialogHeader className="p-4 pb-2">
          <DialogTitle className="flex items-center gap-2 text-base">
            <Camera className="h-4 w-4" /> {title}
          </DialogTitle>
          <DialogDescription className="text-xs">
            Apunta la cámara al código QR del disfraz. Se detecta automáticamente.
          </DialogDescription>
        </DialogHeader>

        <div className="relative bg-black aspect-square w-full">
          {/* html5-qrcode injects the video here */}
          <div id={REGION_ID} className="absolute inset-0 [&_video]:w-full [&_video]:h-full [&_video]:object-cover" />

          {/* Visual reticle overlay */}
          {status === "running" && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative w-3/4 aspect-square">
                <span className="absolute top-0 left-0 h-6 w-6 border-t-2 border-l-2 border-success rounded-tl" />
                <span className="absolute top-0 right-0 h-6 w-6 border-t-2 border-r-2 border-success rounded-tr" />
                <span className="absolute bottom-0 left-0 h-6 w-6 border-b-2 border-l-2 border-success rounded-bl" />
                <span className="absolute bottom-0 right-0 h-6 w-6 border-b-2 border-r-2 border-success rounded-br" />
              </div>
            </div>
          )}

          {/* Status overlays */}
          {status !== "running" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-white p-6 text-center gap-2 bg-black/60">
              {status === "starting" && <p className="text-sm">Iniciando cámara…</p>}
              {(status === "denied" || status === "no-camera" || status === "error") && (
                <>
                  <AlertCircle className="h-8 w-8 text-warning" />
                  <p className="text-sm">{errorMsg}</p>
                </>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 p-3 border-t border-border bg-card">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={switchCamera}
            disabled={cameras.length < 2}
          >
            <SwitchCamera className="h-4 w-4 mr-2" />
            Cambiar cámara
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onClose}>
            Cerrar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
