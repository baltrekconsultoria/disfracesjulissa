import { useState, useMemo } from "react";
import { Check, ChevronsUpDown, X, Search } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface MultiSelectProps {
  options: string[];
  value: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
  className?: string;
  emptyText?: string;
  summaryMode?: "chips" | "count";
}

export function MultiSelect({
  options,
  value,
  onChange,
  placeholder = "Seleccionar...",
  className,
  emptyText = "Sin resultados",
  summaryMode = "chips",
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  const sorted = useMemo(
    () => [...options].sort((a, b) => a.localeCompare(b, "es")),
    [options],
  );
  const filtered = useMemo(
    () => sorted.filter((o) => o.toLowerCase().includes(query.toLowerCase())),
    [sorted, query],
  );

  const toggle = (item: string) => {
    if (value.includes(item)) onChange(value.filter((v) => v !== item));
    else onChange([...value, item]);
  };

  const remove = (item: string, e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(value.filter((v) => v !== item));
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          className={cn(
            "w-full justify-between font-normal",
            summaryMode === "count"
              ? "h-10"
              : "h-auto min-h-10 py-1.5 px-3",
            !value.length && "text-muted-foreground",
            className,
          )}
        >
          {summaryMode === "count" ? (
            <span className="text-sm truncate">
              {value.length === 0
                ? placeholder
                : `${value.length} seleccionada${value.length !== 1 ? "s" : ""}`}
            </span>
          ) : (
            <div className="flex flex-wrap gap-1 items-center flex-1">
              {value.length === 0 ? (
                <span className="text-sm">{placeholder}</span>
              ) : (
                value.map((v) => (
                  <Badge key={v} variant="secondary" className="gap-1 pr-1">
                    {v}
                    <span
                      role="button"
                      tabIndex={0}
                      onClick={(e) => remove(v, e)}
                      className="ml-0.5 rounded-sm hover:bg-muted-foreground/20 p-0.5 cursor-pointer"
                    >
                      <X className="h-3 w-3" />
                    </span>
                  </Badge>
                ))
              )}
            </div>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-[var(--radix-popover-trigger-width)] min-w-[260px] max-w-[calc(100vw-2rem)] p-0"
        align="start"
        sideOffset={4}
        collisionPadding={12}
      >
        <div className="p-2 border-b">
          <div className="relative">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              autoFocus
              placeholder="Buscar..."
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="h-8 pl-7 text-sm"
            />
          </div>
        </div>
        <div className="max-h-[240px] overflow-y-auto py-1">
          {filtered.length === 0 ? (
            <p className="text-xs text-muted-foreground text-center py-3">{emptyText}</p>
          ) : (
            filtered.map((o) => {
              const selected = value.includes(o);
              return (
                <button
                  key={o}
                  type="button"
                  onClick={() => toggle(o)}
                  className="flex items-center w-full px-3 py-1.5 text-sm hover:bg-accent text-left"
                >
                  <div
                    className={cn(
                      "mr-2 flex h-4 w-4 items-center justify-center rounded-sm border border-primary",
                      selected ? "bg-primary text-primary-foreground" : "opacity-60",
                    )}
                  >
                    {selected && <Check className="h-3 w-3" />}
                  </div>
                  {o}
                </button>
              );
            })
          )}
        </div>
        {value.length > 0 && (
          <div className="border-t p-2 flex justify-between items-center">
            <span className="text-xs text-muted-foreground">{value.length} seleccionada{value.length !== 1 ? "s" : ""}</span>
            <Button type="button" variant="ghost" size="sm" className="h-7 text-xs" onClick={() => onChange([])}>
              Limpiar
            </Button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
