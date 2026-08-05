import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  ImageIcon, Upload, Star, Trash2, ZoomIn, ZoomOut,
  ChevronLeft, ChevronRight, X, Cloud,
} from "lucide-react";
import {
  useDisfrazFotos, useUploadDisfrazFoto,
  useSetPrincipalFoto, useDeleteDisfrazFoto,
} from "@/hooks/useDisfrazFotos";
import { usePermissions } from "@/hooks/usePermissions";
import { cn } from "@/lib/utils";
import { thumbUrl, resizedUrl } from "@/lib/imageUrl";

interface Props {
  disfrazId: string;
  sku: string;
  nombre: string;
}

const CHECKER_BG = `
  repeating-conic-gradient(hsl(var(--muted)) 0% 25%, hsl(var(--muted-foreground)/0.08) 0% 50%) 50% / 24px 24px
`;

export default function DisfrazGallery({ disfrazId, sku, nombre }: Props) {
  const { data: fotos = [], isLoading } = useDisfrazFotos(disfrazId);
  const upload = useUploadDisfrazFoto();
  const setPrincipal = useSetPrincipalFoto();
  const removeFoto = useDeleteDisfrazFoto();
  const { hasPermission } = usePermissions();
  const canEdit = hasPermission("inventario", "write");

  const [activeIdx, setActiveIdx] = useState(0);
  const [fullscreen, setFullscreen] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (activeIdx >= fotos.length) setActiveIdx(0);
  }, [fotos.length, activeIdx]);

  const active = fotos[activeIdx];

  function onPickFiles(files: FileList | null) {
    if (!files || !files.length) return;
    Array.from(files).forEach((f) =>
      upload.mutate({ disfrazId, sku, file: f })
    );
    if (inputRef.current) inputRef.current.value = "";
  }

  return (
    <div className="space-y-3">
      {/* Visor principal */}
      <div
        className="relative w-full aspect-square rounded-xl overflow-hidden border bg-muted/30"
        style={{ background: active ? CHECKER_BG : undefined }}
      >
        {isLoading ? (
          <div className="absolute inset-0 animate-pulse bg-muted" />
        ) : active ? (
          <>
            <img
              src={resizedUrl(active.url, 800)}
              alt={nombre}
              loading="lazy"
              className="absolute inset-0 w-full h-full object-contain cursor-zoom-in"
              onClick={() => setFullscreen(true)}
            />
            {active.origen === "drive" && (
              <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full bg-background/85 backdrop-blur px-2 py-0.5 text-[10px] font-medium text-foreground border">
                <Cloud className="h-3 w-3" /> Drive
              </span>
            )}
            {active.es_principal && (
              <span className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-primary/90 px-2 py-0.5 text-[10px] font-medium text-primary-foreground">
                <Star className="h-3 w-3 fill-current" /> Principal
              </span>
            )}
            {fotos.length > 1 && (
              <>
                <button
                  onClick={(e) => { e.stopPropagation(); setActiveIdx((i) => (i - 1 + fotos.length) % fotos.length); }}
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-background/80 backdrop-blur p-1.5 hover:bg-background border"
                  aria-label="Anterior"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                <button
                  onClick={(e) => { e.stopPropagation(); setActiveIdx((i) => (i + 1) % fotos.length); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-background/80 backdrop-blur p-1.5 hover:bg-background border"
                  aria-label="Siguiente"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}
          </>
        ) : (
          <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground gap-2">
            <ImageIcon className="h-10 w-10" />
            <p className="text-sm">Sin imagen</p>
            {canEdit && (
              <Button size="sm" variant="outline" onClick={() => inputRef.current?.click()}>
                <Upload className="mr-1.5 h-3.5 w-3.5" /> Subir foto
              </Button>
            )}
          </div>
        )}
      </div>

      {/* Miniaturas + acciones */}
      {(fotos.length > 0 || canEdit) && (
        <div className="flex items-center gap-2 flex-wrap">
          {fotos.map((f, i) => (
            <button
              key={f.id}
              onClick={() => setActiveIdx(i)}
              className={cn(
                "relative h-14 w-14 rounded-md overflow-hidden border-2 transition",
                i === activeIdx ? "border-primary ring-2 ring-primary/30" : "border-border hover:border-muted-foreground/50"
              )}
              style={{ background: CHECKER_BG }}
            >
              <img src={thumbUrl(f.url, 112)} alt="" loading="lazy" decoding="async" className="h-full w-full object-contain" />
              {f.es_principal && (
                <Star className="absolute bottom-0.5 right-0.5 h-3 w-3 fill-primary text-primary drop-shadow" />
              )}
            </button>
          ))}
          {canEdit && (
            <button
              onClick={() => inputRef.current?.click()}
              disabled={upload.isPending}
              className="h-14 w-14 rounded-md border-2 border-dashed border-border hover:border-primary hover:bg-primary/5 flex items-center justify-center text-muted-foreground disabled:opacity-50"
              title="Subir foto"
            >
              <Upload className="h-4 w-4" />
            </button>
          )}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => onPickFiles(e.target.files)}
          />
          {/* Acciones sobre la foto activa */}
          {active && canEdit && (
            <div className="ml-auto flex items-center gap-1">
              {!active.es_principal && (
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setPrincipal.mutate({ fotoId: active.id, disfrazId })}
                  className="h-7 text-xs"
                >
                  <Star className="mr-1 h-3 w-3" /> Marcar principal
                </Button>
              )}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => {
                  if (confirm("¿Eliminar esta foto?")) {
                    removeFoto.mutate({ fotoId: active.id, disfrazId, storagePath: active.storage_path });
                  }
                }}
                className="h-7 text-xs text-destructive hover:text-destructive"
              >
                <Trash2 className="mr-1 h-3 w-3" /> Eliminar
              </Button>
            </div>
          )}
        </div>
      )}

      <FullscreenViewer
        open={fullscreen}
        onClose={() => setFullscreen(false)}
        fotos={fotos.map((f) => ({ url: f.url, alt: nombre }))}
        index={activeIdx}
        onIndexChange={setActiveIdx}
      />
    </div>
  );
}

/* ------- Fullscreen viewer con zoom (rueda + pinch + doble click) ------- */
function FullscreenViewer({
  open, onClose, fotos, index, onIndexChange,
}: {
  open: boolean;
  onClose: () => void;
  fotos: { url: string; alt: string }[];
  index: number;
  onIndexChange: (i: number) => void;
}) {
  const [scale, setScale] = useState(1);
  const [pos, setPos] = useState({ x: 0, y: 0 });
  const dragRef = useRef<{ x: number; y: number; px: number; py: number } | null>(null);

  useEffect(() => { setScale(1); setPos({ x: 0, y: 0 }); }, [index, open]);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowLeft") onIndexChange((index - 1 + fotos.length) % fotos.length);
      if (e.key === "ArrowRight") onIndexChange((index + 1) % fotos.length);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, index, fotos.length, onClose, onIndexChange]);

  const foto = fotos[index];
  if (!foto) return null;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent
        className="max-w-[98vw] w-[98vw] h-[96vh] p-0 bg-background/95 backdrop-blur-sm overflow-hidden"
        style={{ background: CHECKER_BG }}
      >
        <button
          onClick={onClose}
          className="absolute top-3 right-3 z-50 rounded-full bg-background/90 backdrop-blur p-2 hover:bg-background border shadow"
          aria-label="Cerrar"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="absolute top-3 left-3 z-50 flex items-center gap-1 rounded-full bg-background/90 backdrop-blur p-1 border shadow">
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setScale((s) => Math.max(0.5, s - 0.5))}>
            <ZoomOut className="h-4 w-4" />
          </Button>
          <span className="text-xs px-2 tabular-nums">{Math.round(scale * 100)}%</span>
          <Button size="icon" variant="ghost" className="h-7 w-7" onClick={() => setScale((s) => Math.min(6, s + 0.5))}>
            <ZoomIn className="h-4 w-4" />
          </Button>
        </div>

        {fotos.length > 1 && (
          <>
            <button
              onClick={() => onIndexChange((index - 1 + fotos.length) % fotos.length)}
              className="absolute left-3 top-1/2 -translate-y-1/2 z-50 rounded-full bg-background/90 backdrop-blur p-2 hover:bg-background border shadow"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <button
              onClick={() => onIndexChange((index + 1) % fotos.length)}
              className="absolute right-3 top-1/2 -translate-y-1/2 z-50 rounded-full bg-background/90 backdrop-blur p-2 hover:bg-background border shadow"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 z-50 rounded-full bg-background/90 backdrop-blur px-3 py-1 text-xs border shadow">
              {index + 1} / {fotos.length}
            </div>
          </>
        )}

        <div
          className="w-full h-full flex items-center justify-center overflow-hidden select-none"
          onWheel={(e) => {
            e.preventDefault();
            setScale((s) => Math.min(6, Math.max(0.5, s - e.deltaY * 0.002)));
          }}
          onDoubleClick={() => { setScale((s) => (s > 1 ? 1 : 2.5)); setPos({ x: 0, y: 0 }); }}
          onMouseDown={(e) => { dragRef.current = { x: e.clientX, y: e.clientY, px: pos.x, py: pos.y }; }}
          onMouseMove={(e) => {
            if (!dragRef.current) return;
            setPos({ x: dragRef.current.px + (e.clientX - dragRef.current.x), y: dragRef.current.py + (e.clientY - dragRef.current.y) });
          }}
          onMouseUp={() => { dragRef.current = null; }}
          onMouseLeave={() => { dragRef.current = null; }}
          style={{ cursor: scale > 1 ? (dragRef.current ? "grabbing" : "grab") : "zoom-in" }}
        >
          <img
            src={foto.url}
            alt={foto.alt}
            draggable={false}
            className="max-w-full max-h-full object-contain transition-transform"
            style={{ transform: `translate(${pos.x}px, ${pos.y}px) scale(${scale})` }}
          />
        </div>
      </DialogContent>
    </Dialog>
  );
}
