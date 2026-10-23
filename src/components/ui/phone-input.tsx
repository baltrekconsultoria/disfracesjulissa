import { useMemo, useState } from "react";
import type { CountryCode } from "libphonenumber-js/min";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Check, ChevronsUpDown } from "lucide-react";
import { listaPaises, PAIS_DEFECTO } from "@/lib/telefono";
import { cn } from "@/lib/utils";

interface PhoneInputProps {
  /** Número tal como se muestra (nacional o E.164). */
  value: string;
  /** País seleccionado para interpretar números sin «+». */
  pais: CountryCode;
  onChange: (value: string, pais: CountryCode) => void;
  disabled?: boolean;
  id?: string;
  placeholder?: string;
}

/**
 * Campo de teléfono con selector internacional de país y prefijo.
 * Perú (+51) es el país predeterminado. El número se valida y normaliza
 * a E.164 al guardar (ver src/lib/telefono.ts).
 */
export function PhoneInput({ value, pais, onChange, disabled, id, placeholder }: PhoneInputProps) {
  const [open, setOpen] = useState(false);
  const paises = useMemo(() => listaPaises(), []);
  const actual = paises.find((p) => p.codigo === pais) ?? paises[0];

  return (
    <div className="flex gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            disabled={disabled}
            className="w-[110px] shrink-0 justify-between px-2 font-normal"
            aria-label="País del teléfono"
          >
            <span className="truncate">
              {actual.codigo} {actual.prefijo}
            </span>
            <ChevronsUpDown className="h-3.5 w-3.5 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[280px] p-0" align="start">
          <Command>
            <CommandInput placeholder="Buscar país…" />
            <CommandList>
              <CommandEmpty>Sin resultados</CommandEmpty>
              <CommandGroup>
                {paises.map((p) => (
                  <CommandItem
                    key={p.codigo}
                    value={`${p.nombre} ${p.prefijo} ${p.codigo}`}
                    onSelect={() => {
                      onChange(value, p.codigo);
                      setOpen(false);
                    }}
                  >
                    <Check className={cn("mr-2 h-4 w-4", p.codigo === pais ? "opacity-100" : "opacity-0")} />
                    <span className="flex-1 truncate">{p.nombre}</span>
                    <span className="text-muted-foreground text-xs">{p.prefijo}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      <Input
        id={id}
        value={value}
        disabled={disabled}
        inputMode="tel"
        placeholder={placeholder ?? (pais === PAIS_DEFECTO ? "987654321" : "Número de teléfono")}
        onChange={(e) => onChange(e.target.value.replace(/[^\d+\s]/g, ""), pais)}
      />
    </div>
  );
}
