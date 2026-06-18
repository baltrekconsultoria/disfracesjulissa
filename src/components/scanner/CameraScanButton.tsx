import { useState } from "react";
import { Camera } from "lucide-react";
import { Button } from "@/components/ui/button";
import QRCameraScanner from "./QRCameraScanner";
import { cn } from "@/lib/utils";

interface Props {
  /** Called with the raw decoded text. */
  onScan: (rawText: string) => void;
  /** Optional className for the trigger button. */
  className?: string;
  /** Optional aria-label. */
  label?: string;
  /** Visual variant of the button. Defaults to "outline". */
  variant?: "outline" | "ghost" | "secondary" | "default";
  /** Size. Defaults to icon. */
  size?: "icon" | "sm" | "default";
  /** Tooltip title shown on hover (native). */
  title?: string;
  disabled?: boolean;
}

/**
 * Button that opens a camera-based QR scanner dialog.
 * Auto-hides on devices/browsers without getUserMedia support.
 */
export default function CameraScanButton({
  onScan,
  className,
  label = "Escanear QR con la cámara",
  variant = "outline",
  size = "icon",
  title = "Escanear QR con la cámara",
  disabled,
}: Props) {
  const [open, setOpen] = useState(false);
  const supported = typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia;
  if (!supported) return null;

  return (
    <>
      <Button
        type="button"
        variant={variant}
        size={size}
        aria-label={label}
        title={title}
        disabled={disabled}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        className={cn("shrink-0", className)}
      >
        <Camera className="h-4 w-4" />
      </Button>
      <QRCameraScanner
        open={open}
        onClose={() => setOpen(false)}
        onDetected={(raw) => {
          setOpen(false);
          onScan(raw);
        }}
      />
    </>
  );
}
