import { Checkbox } from "@/components/ui/checkbox";
import { AUTORIZACION_COMERCIAL_TEXTO } from "@/lib/comercial/consentimientoContrato";

/**
 * Casilla opcional de autorización comercial por WhatsApp. Independiente de los términos
 * obligatorios: nunca condiciona el botón de firma. Siempre empieza desmarcada.
 */
export default function AutorizacionComercialCasilla({ id, checked, onChange, disabled }: {
  id: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean;
}) {
  return (
    <div className="rounded-md border border-dashed p-3 flex items-start gap-3" data-testid="autorizacion-comercial">
      <Checkbox id={id} checked={checked} onCheckedChange={(v) => onChange(v === true)} disabled={disabled} className="mt-0.5" />
      <div className="flex-1 space-y-1">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
          Opcional · promociones por WhatsApp
        </p>
        <label htmlFor={id} className="text-sm leading-snug cursor-pointer block">
          {AUTORIZACION_COMERCIAL_TEXTO}
        </label>
        <p className="text-xs text-muted-foreground">
          Solo si el cliente lo desea. El contrato se genera igual si no la marca.
        </p>
      </div>
    </div>
  );
}
