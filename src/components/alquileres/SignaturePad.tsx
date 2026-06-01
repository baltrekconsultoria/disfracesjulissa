import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { cn } from "@/lib/utils";

export interface SignaturePadHandle {
  clear: () => void;
  isEmpty: () => boolean;
  toDataURL: () => string;
}

interface Props {
  className?: string;
  /** CSS height in pixels. Default 320. */
  height?: number;
  onChange?: (isEmpty: boolean) => void;
}

/**
 * Tablet-optimized signature pad.
 * - Pointer events: works with finger, stylus and mouse.
 * - touch-action: none → prevents page scroll while signing.
 * - Re-scales canvas on resize while keeping strokes.
 */
const SignaturePad = forwardRef<SignaturePadHandle, Props>(
  ({ className, height = 320, onChange }, ref) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const wrapRef = useRef<HTMLDivElement | null>(null);
    const drawingRef = useRef(false);
    const lastRef = useRef<{ x: number; y: number } | null>(null);
    // Strokes stored in CSS coordinates so we can redraw after resize.
    const strokesRef = useRef<{ x: number; y: number }[][]>([]);
    const currentStrokeRef = useRef<{ x: number; y: number }[] | null>(null);
    const [empty, setEmpty] = useState(true);

    const dpr = () => window.devicePixelRatio || 1;

    const setup = () => {
      const canvas = canvasRef.current;
      const wrap = wrapRef.current;
      if (!canvas || !wrap) return;
      const cssW = wrap.clientWidth;
      const cssH = height;
      const r = dpr();
      canvas.width = Math.floor(cssW * r);
      canvas.height = Math.floor(cssH * r);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.setTransform(r, 0, 0, r, 0, 0);
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "hsl(220 40% 15%)";
      ctx.lineWidth = 2.5;
      redrawAll();
    };

    const redrawAll = () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      for (const stroke of strokesRef.current) drawStroke(stroke);
    };

    const drawStroke = (pts: { x: number; y: number }[]) => {
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx || pts.length === 0) return;
      ctx.beginPath();
      if (pts.length === 1) {
        ctx.arc(pts[0].x, pts[0].y, 1.25, 0, Math.PI * 2);
        ctx.fillStyle = "hsl(220 40% 15%)";
        ctx.fill();
        return;
      }
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length - 1; i++) {
        const midX = (pts[i].x + pts[i + 1].x) / 2;
        const midY = (pts[i].y + pts[i + 1].y) / 2;
        ctx.quadraticCurveTo(pts[i].x, pts[i].y, midX, midY);
      }
      ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
      ctx.stroke();
    };

    useEffect(() => {
      setup();
      const ro = new ResizeObserver(() => setup());
      if (wrapRef.current) ro.observe(wrapRef.current);
      return () => ro.disconnect();
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [height]);

    const getXY = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const rect = canvasRef.current!.getBoundingClientRect();
      return { x: e.clientX - rect.left, y: e.clientY - rect.top };
    };

    const onPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      e.preventDefault();
      canvasRef.current?.setPointerCapture(e.pointerId);
      drawingRef.current = true;
      const pt = getXY(e);
      lastRef.current = pt;
      currentStrokeRef.current = [pt];
      strokesRef.current.push(currentStrokeRef.current);
      drawStroke(currentStrokeRef.current);
      if (empty) {
        setEmpty(false);
        onChange?.(false);
      }
    };

    const onPointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!drawingRef.current || !currentStrokeRef.current) return;
      const pt = getXY(e);
      currentStrokeRef.current.push(pt);
      // Incrementally draw the latest segment for smoothness
      const ctx = canvasRef.current?.getContext("2d");
      if (!ctx || !lastRef.current) return;
      const pts = currentStrokeRef.current;
      if (pts.length < 3) {
        ctx.beginPath();
        ctx.moveTo(lastRef.current.x, lastRef.current.y);
        ctx.lineTo(pt.x, pt.y);
        ctx.stroke();
      } else {
        const prev = pts[pts.length - 2];
        const before = pts[pts.length - 3];
        const midA = { x: (before.x + prev.x) / 2, y: (before.y + prev.y) / 2 };
        const midB = { x: (prev.x + pt.x) / 2, y: (prev.y + pt.y) / 2 };
        ctx.beginPath();
        ctx.moveTo(midA.x, midA.y);
        ctx.quadraticCurveTo(prev.x, prev.y, midB.x, midB.y);
        ctx.stroke();
      }
      lastRef.current = pt;
    };

    const onPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
      drawingRef.current = false;
      currentStrokeRef.current = null;
      lastRef.current = null;
      try {
        canvasRef.current?.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };

    useImperativeHandle(ref, () => ({
      clear: () => {
        strokesRef.current = [];
        setEmpty(true);
        onChange?.(true);
        redrawAll();
      },
      isEmpty: () => strokesRef.current.length === 0,
      toDataURL: () => {
        const canvas = canvasRef.current;
        if (!canvas) return "";
        return canvas.toDataURL("image/png");
      },
    }));

    return (
      <div
        ref={wrapRef}
        className={cn(
          "relative w-full rounded-md border-2 border-dashed border-border bg-background overflow-hidden select-none",
          className,
        )}
        style={{ height }}
      >
        <canvas
          ref={canvasRef}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
          onPointerLeave={onPointerUp}
          style={{ touchAction: "none", cursor: "crosshair", display: "block" }}
        />
        {empty && (
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-muted-foreground">
            <div className="text-base font-medium">Firme aquí</div>
            <div className="text-xs">Use el dedo o el lápiz óptico</div>
          </div>
        )}
        {/* Línea base */}
        <div className="pointer-events-none absolute left-6 right-6 bottom-12 border-t border-dashed border-muted-foreground/40" />
      </div>
    );
  },
);

SignaturePad.displayName = "SignaturePad";
export default SignaturePad;
