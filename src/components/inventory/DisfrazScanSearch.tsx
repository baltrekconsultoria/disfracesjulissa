import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { extractDisfrazIdFromScan } from "@/hooks/useScannerInput";
import { useDebounce } from "@/hooks/useDebounce";
import { toast } from "sonner";
import CameraScanButton from "@/components/scanner/CameraScanButton";

type DisfrazLite = { id: string; sku: string; nombre: string; talla?: string | null };

interface Props {
  selected: { id: string; label: string } | null;
  onSelect: (d: DisfrazLite) => void;
  onClear: () => void;
  placeholder?: string;
  autoFocus?: boolean;
}

export default function DisfrazScanSearch({ selected, onSelect, onClear, placeholder = "Escanear QR o buscar por SKU o nombre...", autoFocus = true }: Props) {
  const [input, setInput] = useState("");
  const [results, setResults] = useState<DisfrazLite[]>([]);
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const debounced = useDebounce(input, 250);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const q = debounced.trim();
    if (!q || q.length < 2 || selected) {
      setResults([]);
      setOpen(false);
      return;
    }
    // Skip live search if the input looks like a scanned QR payload (UUID).
    if (extractDisfrazIdFromScan(q)) {
      setResults([]);
      setOpen(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    supabase
      .from("disfraces")
      .select("id, sku, nombre, talla")
      .or(`sku.ilike.%${q}%,nombre.ilike.%${q}%`)
      .eq("activo", true)
      .order("sku", { ascending: true })
      .limit(8)
      .then(({ data }) => {
        if (cancelled) return;
        setResults((data as DisfrazLite[]) || []);
        setOpen(true);
        setLoading(false);
      });
    return () => { cancelled = true; };
  }, [debounced, selected]);

  useEffect(() => {
    const onDocClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, []);

  const pick = (d: DisfrazLite) => {
    onSelect(d);
    setInput("");
    setResults([]);
    setOpen(false);
  };

  const processRaw = async (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    const scannedId = extractDisfrazIdFromScan(trimmed);
    if (scannedId) {
      const { data: disfraz } = await supabase
        .from("disfraces")
        .select("id, sku, nombre, talla")
        .eq("id", scannedId)
        .maybeSingle();
      if (disfraz) pick(disfraz as DisfrazLite);
      else toast.error("Disfraz no encontrado");
      return;
    }
    if (results.length === 1) {
      pick(results[0]);
    } else if (results.length === 0) {
      toast.error("Sin coincidencias para SKU o nombre");
    } else {
      setOpen(true);
    }
  };

  const handleEnter = () => processRaw(input);

  return (
    <div className="flex items-center gap-2 flex-1 min-w-[220px] max-w-md">
      <div ref={containerRef} className="relative flex-1">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          className="pl-9 pr-9"
          placeholder={placeholder}
          value={input}
          autoFocus={autoFocus}
          disabled={!!selected}
          onChange={(e) => setInput(e.target.value)}
          onFocus={() => { if (results.length > 0) setOpen(true); }}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === "Tab") {
              e.preventDefault();
              handleEnter();
            } else if (e.key === "Escape") {
              setOpen(false);
            }
          }}
        />
        {(input || selected) && (
          <button
            type="button"
            className="absolute right-2 top-1/2 -translate-y-1/2"
            onClick={() => { setInput(""); setResults([]); setOpen(false); if (selected) onClear(); }}
          >
            <X className="h-4 w-4 text-muted-foreground hover:text-foreground" />
          </button>
        )}
        {open && !selected && (
          <div className="absolute z-50 left-0 right-0 mt-1 bg-popover border border-border rounded-md shadow-md max-h-72 overflow-auto">
            {loading && <div className="px-3 py-2 text-sm text-muted-foreground">Buscando...</div>}
            {!loading && results.length === 0 && (
              <div className="px-3 py-2 text-sm text-muted-foreground">Sin resultados</div>
            )}
            {!loading && results.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => pick(r)}
                className="w-full text-left px-3 py-2 text-sm hover:bg-accent flex items-center justify-between gap-2"
              >
                <span className="font-medium">{r.sku}</span>
                <span className="flex-1 truncate text-muted-foreground">{r.nombre}</span>
                {r.talla && <span className="text-xs text-muted-foreground">{r.talla}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
      {!selected && (
        <CameraScanButton
          variant="outline"
          size="icon"
          onScan={(raw) => processRaw(raw)}
        />
      )}
      {selected && (
        <Badge variant="secondary" className="h-10 px-3 flex items-center gap-2 text-sm whitespace-nowrap">
          {selected.label}
          <button type="button" onClick={onClear}>
            <X className="h-3 w-3" />
          </button>
        </Badge>
      )}
    </div>
  );
}
