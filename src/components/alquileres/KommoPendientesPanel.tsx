import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { ChevronDown, Loader2, RefreshCw } from "lucide-react";
import { useState } from "react";
import { useKommoPendientes, useProcesarColaKommo, useReenviarKommo, type KommoEnvio } from "@/hooks/useKommoEnvios";
import { usePermissions } from "@/hooks/usePermissions";

function fechaCorta(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" });
}

function badge(e: KommoEnvio) {
  if (e.estado === "procesando") return <Badge variant="secondary" className="text-xs">Procesando…</Badge>;
  if (e.estado === "pendiente") return <Badge variant="secondary" className="text-xs">En cola</Badge>;
  return e.reintentable ? (
    <Badge variant="outline" className="text-xs bg-warning/10 text-warning border-warning/30">Reintento programado</Badge>
  ) : (
    <Badge variant="destructive" className="text-xs">Requiere acción</Badge>
  );
}

/** Tablero de contratos que aún no llegaron a Kommo. */
export default function KommoPendientesPanel() {
  const { data, isLoading } = useKommoPendientes();
  const procesar = useProcesarColaKommo();
  const reenviar = useReenviarKommo();
  const { hasPermission } = usePermissions();
  const puedeGestionar = hasPermission("alquileres", "write");
  const [abierto, setAbierto] = useState(false);

  const envios = data ?? [];
  if (isLoading || envios.length === 0) return null;

  const requierenAccion = envios.filter((e) => e.estado === "error" && !e.reintentable).length;

  return (
    <Collapsible open={abierto} onOpenChange={setAbierto} className="rounded-lg border bg-card">
      <div className="flex items-center gap-2 px-3 py-2">
        <CollapsibleTrigger className="flex flex-1 items-center gap-2 text-left text-sm font-medium">
          <ChevronDown className={`h-4 w-4 transition-transform ${abierto ? "" : "-rotate-90"}`} />
          <span>Contratos pendientes de enviar a Kommo</span>
          <Badge variant="secondary" className="text-xs">{envios.length}</Badge>
          {requierenAccion > 0 && (
            <Badge variant="destructive" className="text-xs">{requierenAccion} requieren acción</Badge>
          )}
        </CollapsibleTrigger>
        {puedeGestionar && (
          <Button size="sm" variant="outline" className="h-7" disabled={procesar.isPending} onClick={() => procesar.mutate()}>
            {procesar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span className="ml-1 hidden sm:inline">Procesar cola</span>
          </Button>
        )}
      </div>

      <CollapsibleContent>
        <div className="divide-y border-t">
          {envios.map((e) => (
            <div key={e.id} className="flex items-start gap-2 px-3 py-2 text-sm">
              <div className="min-w-0 flex-1">
                <span className="font-medium">N° {e.numero_contrato}</span>
                <span className="ml-2 text-xs text-muted-foreground">
                  {e.tipo === "ACEPTADO" ? "Contrato aceptado" : "Entrega (RECIBÍ)"}
                </span>
                <p className="text-[11px] text-muted-foreground">
                  Intentos {e.intentos}/5 · Último: {fechaCorta(e.ultimo_intento_at)}
                  {e.reintentable && e.proximo_intento_at ? ` · Próximo: ${fechaCorta(e.proximo_intento_at)}` : ""}
                </p>
                {(e.mensaje_usuario ?? e.ultimo_error) && (
                  <p className="text-[11px] text-destructive break-words line-clamp-2">
                    {e.mensaje_usuario ?? e.ultimo_error}
                  </p>
                )}
              </div>
              {badge(e)}
              {puedeGestionar && e.estado !== "procesando" && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-7 px-2"
                  disabled={reenviar.isPending && reenviar.variables?.envioId === e.id}
                  onClick={() => reenviar.mutate({ envioId: e.id, numeroContrato: e.numero_contrato })}
                >
                  {reenviar.isPending && reenviar.variables?.envioId === e.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <RefreshCw className="h-3.5 w-3.5" />
                  )}
                </Button>
              )}
            </div>
          ))}
        </div>
      </CollapsibleContent>
    </Collapsible>
  );
}
