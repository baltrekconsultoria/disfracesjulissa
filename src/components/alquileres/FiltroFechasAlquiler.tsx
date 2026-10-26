import { useState } from "react";
import { es } from "date-fns/locale";
import { CalendarDays, X } from "lucide-react";
import type { DateRange } from "react-day-picker";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { fmtFechaCalendario, hoyNegocioISO, sumarDiasCalendario } from "@/lib/fechas";

export interface FiltroFecha {
  tipo: "creados" | "cerrados";
  desde?: string;
  hasta?: string;
}
export const FILTRO_FECHA_VACIO: FiltroFecha = { tipo: "creados" };

const toISO = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const fromISO = (s?: string) => {
  if (!s) return undefined;
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};

function atajos(): { label: string; desde: string; hasta: string }[] {
  const hoy = hoyNegocioISO();
  const [y, m] = hoy.split("-").map(Number);
  const inicioMes = `${y}-${String(m).padStart(2, "0")}-01`;
  const finMesPasado = sumarDiasCalendario(inicioMes, -1);
  const inicioMesPasado = `${finMesPasado.slice(0, 7)}-01`;
  return [
    { label: "Hoy", desde: hoy, hasta: hoy },
    { label: "Ayer", desde: sumarDiasCalendario(hoy, -1), hasta: sumarDiasCalendario(hoy, -1) },
    { label: "Últimos 7 días", desde: sumarDiasCalendario(hoy, -6), hasta: hoy },
    { label: "Este mes", desde: inicioMes, hasta: hoy },
    { label: "Mes pasado", desde: inicioMesPasado, hasta: finMesPasado },
  ];
}

export default function FiltroFechasAlquiler({ value, onChange }: { value: FiltroFecha; onChange: (v: FiltroFecha) => void }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<FiltroFecha>(value);

  const activo = !!value.desde;
  const etiqueta = activo
    ? `${value.tipo === "creados" ? "Creados" : "Cerrados"} · ${fmtFechaCalendario(value.desde)}${
        value.hasta && value.hasta !== value.desde ? ` – ${fmtFechaCalendario(value.hasta)}` : ""
      }`
    : "Todo el tiempo";

  const range: DateRange | undefined = draft.desde ? { from: fromISO(draft.desde), to: fromISO(draft.hasta) } : undefined;

  const aplicar = (v: FiltroFecha) => { onChange(v); setOpen(false); };

  return (
    <div className="flex items-center gap-1">
      <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setDraft(value); }}>
        <PopoverTrigger asChild>
          <Button variant="outline" className={cn("min-w-[200px] justify-start gap-2 font-normal", !activo && "text-muted-foreground")} aria-label="Filtrar por fechas">
            <CalendarDays className="h-4 w-4" />
            {etiqueta}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <div className="flex justify-center border-b bg-muted/40 p-3">
            <ToggleGroup
              type="single"
              value={draft.tipo}
              onValueChange={(t) => t && setDraft({ ...draft, tipo: t as FiltroFecha["tipo"] })}
              className="rounded-lg bg-background p-0.5 shadow-sm border"
            >
              <ToggleGroupItem value="creados" className="h-8 px-5 rounded-md data-[state=on]:bg-secondary data-[state=on]:font-semibold">Creados</ToggleGroupItem>
              <ToggleGroupItem value="cerrados" className="h-8 px-5 rounded-md data-[state=on]:bg-secondary data-[state=on]:font-semibold">Cerrados</ToggleGroupItem>
            </ToggleGroup>
          </div>
          <div className="flex flex-col sm:flex-row">
            <div className="flex flex-row flex-wrap gap-1 border-b p-2 sm:flex-col sm:border-b-0 sm:border-r">
              {atajos().map((a) => (
                <Button key={a.label} variant="ghost" size="sm" className="justify-start" onClick={() => aplicar({ ...draft, desde: a.desde, hasta: a.hasta })}>
                  {a.label}
                </Button>
              ))}
              <Button variant="ghost" size="sm" className="justify-start" onClick={() => aplicar({ tipo: draft.tipo })}>Todo el tiempo</Button>
            </div>
            <div>
              <Calendar
                mode="range"
                locale={es}
                weekStartsOn={1}
                selected={range}
                defaultMonth={fromISO(draft.desde)}
                onSelect={(r) => setDraft({ ...draft, desde: r?.from ? toISO(r.from) : undefined, hasta: r?.to ? toISO(r.to) : r?.from ? toISO(r.from) : undefined })}
                initialFocus
                className="p-3 pointer-events-auto"
              />
              <div className="flex justify-between gap-2 border-t p-3">
                <Button variant="ghost" size="sm" onClick={() => setDraft({ tipo: draft.tipo })}>Limpiar</Button>
                <Button size="sm" onClick={() => aplicar(draft)}>Listo</Button>
              </div>
            </div>
          </div>
        </PopoverContent>
      </Popover>
      {activo && (
        <Button variant="ghost" size="icon" aria-label="Quitar filtro de fechas" onClick={() => onChange({ tipo: value.tipo })}>
          <X className="h-4 w-4" />
        </Button>
      )}
    </div>
  );
}
