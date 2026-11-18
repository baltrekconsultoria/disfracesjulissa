import { useEffect, useMemo, useRef, useState } from "react";
import { Search, X, MapPin, Clock, Check } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { buscarUbicaciones } from "@/lib/buscarUbicacion";
import { ubicacionesHoja, useUbicaciones } from "@/hooks/useUbicaciones";
import { useAuth } from "@/hooks/useAuth";
import { cn } from "@/lib/utils";

interface Props {
  value: string | null;
  onChange: (id: string | null, path: string | null) => void;
}

interface Reciente {
  id: string;
  path: string;
}

const MAX_RESULTS = 50;
const MAX_RECIENTES = 5;

const STORAGE_PREFIX = "julissa:ubicaciones-recientes:";

function normalize(s: string): string {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function highlight(text: string, tokens: string[]): React.ReactNode {
  if (tokens.length === 0) return text;
  const normText = normalize(text);
  const ranges: Array<[number, number]> = [];
  tokens.forEach((t) => {
    if (!t) return;
    let idx = 0;
    while ((idx = normText.indexOf(t, idx)) !== -1) {
      ranges.push([idx, idx + t.length]);
      idx += t.length;
    }
  });
  if (ranges.length === 0) return text;
  ranges.sort((a, b) => a[0] - b[0]);
  // merge overlapping
  const merged: Array<[number, number]> = [];
  ranges.forEach(([s, e]) => {
    const last = merged[merged.length - 1];
    if (last && s <= last[1]) last[1] = Math.max(last[1], e);
    else merged.push([s, e]);
  });
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  merged.forEach(([s, e], i) => {
    if (cursor < s) parts.push(text.slice(cursor, s));
    parts.push(
      <mark key={i} className="bg-primary/20 text-primary font-semibold rounded px-0.5">
        {text.slice(s, e)}
      </mark>
    );
    cursor = e;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return <>{parts}</>;
}

export function pushReciente(dni: string | undefined, item: Reciente) {
  if (!dni) return;
  try {
    const key = STORAGE_PREFIX + dni;
    const raw = localStorage.getItem(key);
    const list: Reciente[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((r) => r.id !== item.id);
    filtered.unshift(item);
    localStorage.setItem(key, JSON.stringify(filtered.slice(0, MAX_RECIENTES)));
  } catch {
    // ignore
  }
}

export function getRecientes(dni: string | undefined): Reciente[] {
  if (!dni) return [];
  try {
    const raw = localStorage.getItem(STORAGE_PREFIX + dni);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export default function UbicacionQuickSelect({ value, onChange }: Props) {
  const { data: ubicaciones, isLoading } = useUbicaciones();
  const { profile } = useAuth();
  const [query, setQuery] = useState("");
  const [activeIdx, setActiveIdx] = useState(0);
  const [showResults, setShowResults] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Index of sectores (only leaf nodes are assignable)
  const sectores = useMemo(() => {
    if (!ubicaciones) return [];
    return ubicacionesHoja(ubicaciones)
      .map((u) => ({
        id: u.id,
        path: u.path,
        normPath: normalize(u.path),
      }))
      .sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true }));
  }, [ubicaciones]);

  const selectedPath = value ? ubicaciones?.find((u) => u.id === value)?.path ?? null : null;

  // Recientes (validar que aún existan)
  const [recientes, setRecientes] = useState<Reciente[]>([]);
  useEffect(() => {
    const raw = getRecientes(profile?.dni);
    if (sectores.length === 0) {
      setRecientes(raw);
      return;
    }
    const ids = new Set(sectores.map((s) => s.id));
    setRecientes(raw.filter((r) => ids.has(r.id)));
  }, [profile?.dni, sectores]);

  const tokens = useMemo(() => {
    return normalize(query.trim())
      .split(/\s+/)
      .filter(Boolean);
  }, [query]);

  const allResults = useMemo(() => buscarUbicaciones(sectores, query), [sectores, query]);
  const results = useMemo(() => allResults.slice(0, MAX_RESULTS), [allResults]);

  useEffect(() => {
    setActiveIdx(0);
  }, [query]);

  const handleSelect = (id: string, path: string) => {
    onChange(id, path);
    setQuery("");
    setShowResults(false);
    inputRef.current?.blur();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!showResults || results.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActiveIdx((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActiveIdx((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const r = results[activeIdx];
      if (r) handleSelect(r.id, r.path);
    } else if (e.key === "Escape") {
      setQuery("");
      setShowResults(false);
    }
  };

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-6 w-2/3" />
      </div>
    );
  }

  if (sectores.length === 0) {
    return (
      <p className="text-sm text-muted-foreground rounded-md border bg-muted/30 p-3">
        No hay sectores configurados. Crea almacenes, pisos, bloques, secciones y sectores en el módulo Ubicaciones.
      </p>
    );
  }

  const showDropdown = showResults && tokens.length > 0;

  return (
    <div className="space-y-2">
      {/* Input de búsqueda */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
        <Input
          ref={inputRef}
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShowResults(true);
          }}
          onFocus={() => setShowResults(true)}
          onBlur={() => setTimeout(() => setShowResults(false), 150)}
          onKeyDown={handleKeyDown}
          placeholder="Escribe almacén, bloque o sector..."
          className="pl-9 pr-9"
        />
        {query && (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              inputRef.current?.focus();
            }}
            className="absolute right-2 top-1/2 -translate-y-1/2 h-6 w-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}

        {showDropdown && (
          <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover shadow-md overflow-hidden">
            {results.length === 0 ? (
              <p className="px-3 py-4 text-sm text-muted-foreground text-center">
                Sin resultados para "{query}"
              </p>
            ) : (
              <ul className="max-h-72 overflow-y-auto py-1">
                {results.map((r, i) => (
                  <li
                    key={r.id}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSelect(r.id, r.path);
                    }}
                    onMouseEnter={() => setActiveIdx(i)}
                    className={cn(
                      "flex items-start gap-2 px-3 py-2 cursor-pointer text-sm",
                      i === activeIdx ? "bg-accent/15" : "hover:bg-accent/10"
                    )}
                  >
                    <MapPin className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground" />
                    <span className="flex-1 leading-snug">{highlight(r.path, tokens)}</span>
                  </li>
                ))}
              </ul>
            )}
            {allResults.length > MAX_RESULTS && (
              <p className="border-t px-3 py-1.5 text-xs text-muted-foreground">
                Mostrando {MAX_RESULTS} de {allResults.length} coincidencias. Escribe más para afinar (ej. bloque o sección).
              </p>
            )}
          </div>
        )}
      </div>

      {/* Recientes (cuando input vacío y sin selección activa de dropdown) */}
      {!query && recientes.length > 0 && (
        <div>
          <div className="flex items-center gap-1.5 mb-1.5 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            <span>Recientes</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {recientes.map((r) => {
              const isSelected = value === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => handleSelect(r.id, r.path)}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs transition-colors max-w-full",
                    isSelected
                      ? "bg-primary/10 border-primary/30 text-primary"
                      : "bg-background hover:bg-accent/10 border-border"
                  )}
                  title={r.path}
                >
                  <MapPin className="h-3 w-3 shrink-0" />
                  <span className="truncate max-w-[280px]">{r.path}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Selección actual */}
      {value && selectedPath && (
        <div className="flex items-start justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2">
          <div className="flex items-start gap-2 min-w-0">
            <Check className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs text-muted-foreground">Seleccionado</p>
              <p className="text-sm font-medium text-foreground break-words">{selectedPath}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChange(null, null)}
            className="text-xs text-destructive hover:underline shrink-0 mt-0.5"
          >
            Quitar
          </button>
        </div>
      )}
    </div>
  );
}
