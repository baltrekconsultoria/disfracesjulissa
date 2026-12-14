import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { AlertTriangle, ChevronDown, ExternalLink, Loader2, RefreshCw } from "lucide-react";
import { useMemo, useState } from "react";
import { useCerrarRevisionKommo, useKommoIncidencias, useProcesarColaKommo, useReenviarKommo } from "@/hooks/useKommoEnvios";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { useAuth } from "@/hooks/useAuth";
import { usePermissions } from "@/hooks/usePermissions";
import {
  clasificarEnvio,
  estadoReal,
  motivoResumido,
  resumir,
  type EnvioIncidencia,
  type GrupoIncidencia,
} from "@/lib/kommoClasificacion";

function fechaCorta(iso?: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("es-PE", { timeZone: "America/Lima", dateStyle: "short", timeStyle: "short" });
}

const GRUPOS: { key: GrupoIncidencia; titulo: string; vacio: string }[] = [
  { key: "revision", titulo: "Requiere revisión", vacio: "Nada requiere revisión humana." },
  { key: "cola", titulo: "En cola automática", vacio: "La cola automática está vacía." },
  { key: "historial", titulo: "Historial", vacio: "Sin incidencias históricas." },
];

interface Props {
  /** Abre el contrato en el listado (filtra por su número). */
  onAbrirContrato?: (numero: string) => void;
}

/** Tablero de incidencias de la integración Kommo, agrupado por acción requerida. */
export default function KommoPendientesPanel({ onAbrirContrato }: Props) {
  const { data, isLoading, error } = useKommoIncidencias();
  const procesar = useProcesarColaKommo();
  const reenviar = useReenviarKommo();
  const { hasPermission } = usePermissions();
  const { isAdmin } = useAuth();
  const cerrar = useCerrarRevisionKommo();
  const [cerrando, setCerrando] = useState<EnvioIncidencia | null>(null);
  const [motivo, setMotivo] = useState("");
  const puedeGestionar = hasPermission("alquileres", "write");
  const [abierto, setAbierto] = useState(false);
  const [grupo, setGrupo] = useState<GrupoIncidencia>("revision");

  const envios = data?.envios ?? [];
  const resumen = useMemo(() => resumir(envios), [envios]);
  const totales = data?.totales;
  const coherente = totales ? totales.noEnviados === envios.length : true;

  if (isLoading) return null;
  if (error) {
    return (
      <div className="rounded-lg border bg-card px-3 py-2 text-sm text-muted-foreground">
        No se pudo leer el estado de Kommo. No se muestran conteos para no inventarlos.
      </div>
    );
  }
  if (envios.length === 0) return null;

  const visibles = envios.filter((e) => clasificarEnvio(e) === grupo);
  const colaVacia = resumen.registros.cola === 0;

  return (
    <Collapsible open={abierto} onOpenChange={setAbierto} className="rounded-lg border bg-card">
      <div className="flex items-center gap-2 px-3 py-2">
        <CollapsibleTrigger className="flex flex-1 flex-wrap items-center gap-2 text-left text-sm font-medium">
          <ChevronDown className={`h-4 w-4 transition-transform ${abierto ? "" : "-rotate-90"}`} />
          <span>Integración Kommo</span>
          {resumen.contratos.revision > 0 ? (
            <Badge variant="destructive" className="text-xs">
              {resumen.contratos.revision} contrato(s) requieren revisión
            </Badge>
          ) : (
            <Badge variant="secondary" className="text-xs">Sin casos por revisar</Badge>
          )}
          <span className="text-xs font-normal text-muted-foreground">
            En cola: {resumen.registros.cola}
          </span>
        </CollapsibleTrigger>
        {puedeGestionar && (
          <Button
            size="sm"
            variant="outline"
            className="h-7"
            disabled={procesar.isPending || colaVacia}
            title={colaVacia ? "No hay envíos elegibles en la cola" : undefined}
            onClick={() => procesar.mutate()}
          >
            {procesar.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            <span className="ml-1 hidden sm:inline">Procesar cola</span>
          </Button>
        )}
      </div>

      <CollapsibleContent className="border-t">
        {totales && (
          <p className="px-3 pt-2 text-[11px] text-muted-foreground">
            {totales.registros} envíos de {totales.contratos} contratos · {totales.enviados} enviados ·{" "}
            {totales.noEnviados} sin enviar
          </p>
        )}
        {!coherente && (
          <p className="mx-3 mt-2 flex items-center gap-1 rounded-md bg-warning/10 px-2 py-1 text-[11px] text-warning">
            <AlertTriangle className="h-3 w-3" /> Los conteos no coinciden con el detalle; revise antes de actuar.
          </p>
        )}

        <div className="flex gap-1 px-3 pt-2" role="tablist">
          {GRUPOS.map((g) => (
            <button
              key={g.key}
              role="tab"
              aria-selected={grupo === g.key}
              onClick={() => setGrupo(g.key)}
              className={`rounded-full px-3 py-1 text-xs transition-colors ${
                grupo === g.key ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground hover:text-foreground"
              }`}
            >
              {g.titulo} · {resumen.contratos[g.key]}
            </button>
          ))}
        </div>
        <p className="px-3 pt-1 text-[11px] text-muted-foreground">
          {resumen.registros[grupo]} evento(s): {resumen.porTipo[grupo].ACEPTADO} ACEPTADO ·{" "}
          {resumen.porTipo[grupo].RECIBI} RECIBÍ
        </p>

        <div className="mt-2 max-h-[50vh] divide-y overflow-y-auto border-t">
          {visibles.length === 0 && (
            <p className="px-3 py-4 text-center text-xs text-muted-foreground">
              {GRUPOS.find((g) => g.key === grupo)!.vacio}
            </p>
          )}
          {visibles.map((e) => (
            <FilaIncidencia
              key={e.id}
              e={e}
              grupo={grupo}
              puedeGestionar={puedeGestionar}
              trabajando={reenviar.isPending && reenviar.variables?.envioId === e.id}
              onReintentar={() => reenviar.mutate({ envioId: e.id, numeroContrato: e.numero_contrato })}
              onCerrar={isAdmin && grupo === "revision" ? () => { setMotivo(""); setCerrando(e); } : undefined}
              onAbrir={onAbrirContrato}
            />
          ))}
        </div>
      </CollapsibleContent>
      <Dialog open={!!cerrando} onOpenChange={(o) => !o && setCerrando(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Cerrar revisión · N° {cerrando?.numero_contrato} {cerrando?.tipo === "ACEPTADO" ? "ACEPTADO" : "RECIBÍ"}</DialogTitle>
            <DialogDescription>
              El envío seguirá figurando como no enviado, con su error original. No se reenviará nada ni se tocará el Lead en Kommo.
            </DialogDescription>
          </DialogHeader>
          <Textarea placeholder="Motivo documentado (mínimo 10 caracteres)" value={motivo} onChange={(ev) => setMotivo(ev.target.value.toUpperCase())} />
          <DialogFooter>
            <Button variant="outline" onClick={() => setCerrando(null)}>Cancelar</Button>
            <Button
              disabled={motivo.trim().length < 10 || cerrar.isPending}
              onClick={() => cerrando && cerrar.mutate({ envioId: cerrando.id, motivo: motivo.trim() }, { onSuccess: () => setCerrando(null) })}
            >
              Cerrar revisión
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Collapsible>
  );
}

function FilaIncidencia({
  e,
  grupo,
  puedeGestionar,
  trabajando,
  onReintentar,
  onAbrir,
  onCerrar,
}: {
  e: EnvioIncidencia;
  grupo: GrupoIncidencia;
  puedeGestionar: boolean;
  trabajando: boolean;
  onReintentar: () => void;
  onAbrir?: (n: string) => void;
  onCerrar?: () => void;
}) {
  // Reintento individual solo para la cola (las validaciones del servidor siguen aplicando).
  const puedeReintentar = puedeGestionar && grupo === "cola" && e.estado !== "procesando";
  return (
    <div className="flex items-start gap-2 px-3 py-2 text-sm">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono font-medium">N° {e.numero_contrato}</span>
          <span className="text-xs text-muted-foreground">{e.tipo === "ACEPTADO" ? "ACEPTADO" : "RECIBÍ"}</span>
          <Badge variant={grupo === "revision" ? "destructive" : "outline"} className="text-[10px]">
            {estadoReal(e)}
          </Badge>
          {grupo === "revision" && <span className="text-[11px] text-destructive">Requiere intervención</span>}
        </div>
        <p className="text-[11px] text-muted-foreground">
          {motivoResumido(e)} · Intentos {e.intentos}/5 · Último: {fechaCorta(e.ultimo_intento_at)}
        </p>
      </div>
      {onAbrir && (
        <Button size="sm" variant="ghost" className="h-7 px-2" onClick={() => onAbrir(e.numero_contrato)} aria-label={`Abrir contrato ${e.numero_contrato}`}>
          <ExternalLink className="h-3.5 w-3.5" />
        </Button>
      )}
      {onCerrar && (
        <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={onCerrar}>Cerrar revisión</Button>
      )}
      {puedeReintentar && (
        <Button size="sm" variant="ghost" className="h-7 px-2" disabled={trabajando} onClick={onReintentar} aria-label="Reintentar">
          {trabajando ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
        </Button>
      )}
    </div>
  );
}
