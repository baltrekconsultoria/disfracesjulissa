import { useState, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  useClientes,
  useCreateCliente,
  useClienteByDni,
  useClientesByTelefono,
  useClientesByNombre,
  CONSENT_DATOS_VERSION,
  type Cliente,
} from "@/hooks/useClientes";
import { useDebounce } from "@/hooks/useDebounce";
import { Search, UserPlus, User, AlertTriangle, Info, Check, ShieldCheck, MoreVertical, Trash2, EyeOff } from "lucide-react";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "sonner";
import { motivosFichaIncompleta, docValido, normalizarDoc, DOC_CLIENTE_LABEL } from "@/lib/cliente";
import { PhoneInput } from "@/components/ui/phone-input";
import { normalizarTelefonoE164, mensajeErrorTelefono, PAIS_DEFECTO } from "@/lib/telefono";
import type { CountryCode } from "libphonenumber-js/min";
import { useAuth } from "@/hooks/useAuth";
import ClienteDeleteDialog from "./ClienteDeleteDialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface Props {
  onSelect: (cliente: Cliente) => void;
}

type DuplicateHit = Pick<Cliente, "id" | "nombre" | "dni" | "telefono" | "direccion">;

export default function ClientePicker({ onSelect }: Props) {
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const { data: clientes = [] } = useClientes(search);
  const createCliente = useCreateCliente();
  const { isAdmin } = useAuth();
  const [clienteAEliminar, setClienteAEliminar] = useState<Cliente | null>(null);

  const [nuevo, setNuevo] = useState({
    nombre: "",
    dni: "",
    telefono: "",
    direccion: "",
  });
  const [forzarDuplicado, setForzarDuplicado] = useState(false);
  const [aceptaDatos, setAceptaDatos] = useState<"si" | "no" | null>(null);
  const [paisTelefono, setPaisTelefono] = useState<CountryCode>(PAIS_DEFECTO);

  // Debounced lookups
  const dniDebounced = useDebounce(nuevo.dni.trim(), 350);
  const telefonoDebounced = useDebounce(nuevo.telefono.trim(), 400);
  const nombreDebounced = useDebounce(nuevo.nombre.trim(), 500);

  const dniValido = docValido(dniDebounced);
  const { data: dniMatch } = useClienteByDni(dniValido ? dniDebounced : "");
  const { data: telMatches = [] } = useClientesByTelefono(
    telefonoDebounced.replace(/\D/g, "").length >= 7 ? telefonoDebounced : ""
  );
  const { data: nombreMatches = [] } = useClientesByNombre(nombreDebounced);

  const nombreMatchesFiltered = useMemo(
    () =>
      nombreMatches.filter(
        (c) => !dniMatch || c.id !== dniMatch.id
      ),
    [nombreMatches, dniMatch]
  );

  const dniFormatoInvalido =
    nuevo.dni.trim().length > 0 && !docValido(nuevo.dni);

  const dniBloquea = !!dniMatch && !forzarDuplicado;

  const resetNuevo = () => {
    setNuevo({ nombre: "", dni: "", telefono: "", direccion: "" });
    setForzarDuplicado(false);
    setAceptaDatos(null);
  };

  const submitNuevo = async () => {
    if (!nuevo.nombre.trim()) return;
    const dni = normalizarDoc(nuevo.dni);
    if (dni && !docValido(dni)) {
      toast.error("Documento inválido: DNI 8 · CE 8-12 · RUC 11");
      return;
    }
    if (dniBloquea) {
      toast.error("Ya existe un cliente con ese documento. Usa el existente o marca 'Continuar de todos modos'.");
      return;
    }
    if (aceptaDatos === null) {
      toast.error("Debe registrar la respuesta del cliente a la cláusula 6 (Sí o No autoriza).");
      return;
    }
    const telefonoNorm = nuevo.telefono.trim() ? normalizarTelefonoE164(nuevo.telefono, paisTelefono) : null;
    if (nuevo.telefono.trim() && !telefonoNorm) {
      toast.error(mensajeErrorTelefono(nuevo.telefono, paisTelefono) ?? "Teléfono inválido");
      return;
    }
    try {
      const nowIso = new Date().toISOString();
      const created = await createCliente.mutateAsync({
        nombre: nuevo.nombre.toUpperCase().trim(),
        dni: dni || null,
        telefono: telefonoNorm,
        direccion: nuevo.direccion.toUpperCase().trim() || null,
        acepta_datos_personales: aceptaDatos === "si",
        acepta_datos_personales_at: nowIso,
        acepta_datos_personales_version: CONSENT_DATOS_VERSION,
      });
      onSelect(created as Cliente);
    } catch {
      // toast already shown by hook
    }
  };

  const seleccionarExistente = (c: DuplicateHit) => {
    onSelect(c as Cliente);
  };

  if (creating) {
    return (
      <div className="space-y-3">
        <h3 className="text-sm font-medium">Nuevo cliente</h3>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <Label>Nombre completo / Razón social *</Label>
            <Input
              value={nuevo.nombre}
              onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value.toUpperCase() })}
            />
            {nombreMatchesFiltered.length > 0 && nuevo.nombre.trim().length >= 4 && (
              <div className="mt-2 rounded-md border border-amber-300/60 bg-amber-50 dark:bg-amber-950/30 p-2 space-y-1">
                <p className="text-xs font-medium flex items-center gap-1 text-amber-800 dark:text-amber-300">
                  <Info className="h-3.5 w-3.5" /> Clientes con nombre parecido — ¿es alguno de estos?
                </p>
                <div className="space-y-1">
                  {nombreMatchesFiltered.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => seleccionarExistente(c)}
                      className="w-full text-left text-xs rounded border border-amber-200 bg-background hover:bg-amber-100/50 dark:hover:bg-amber-900/40 px-2 py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="truncate">
                        <span className="font-medium">{c.nombre}</span>
                        <span className="text-muted-foreground"> · {c.dni ?? "Sin documento"} · {c.telefono ?? "Sin tel."}</span>
                      </span>
                      <Check className="h-3.5 w-3.5 shrink-0" />
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
          <div>
            <Label>{DOC_CLIENTE_LABEL}</Label>
            <Input
              value={nuevo.dni}
              maxLength={12}
              placeholder="DNI 8 · CE 8-12 · RUC 11"
              onChange={(e) => {
                setNuevo({ ...nuevo, dni: normalizarDoc(e.target.value).slice(0, 12) });
                setForzarDuplicado(false);
              }}
            />
            {dniFormatoInvalido && (
              <p className="text-xs text-amber-600 mt-1">
                Documento inválido: DNI 8 · CE 8-12 · RUC 11.
              </p>
            )}
            {dniMatch && (
              <div className="mt-2 rounded-md border border-orange-400 bg-orange-50 dark:bg-orange-950/40 p-2.5 space-y-2">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-orange-600 mt-0.5 shrink-0" />
                  <div className="text-xs">
                    <p className="font-semibold text-orange-900 dark:text-orange-200">
                      Ya existe un cliente con este DNI
                    </p>
                    <p className="text-orange-800 dark:text-orange-300 mt-0.5">
                      <span className="font-medium">{dniMatch.nombre}</span>
                      {dniMatch.telefono && <> · {dniMatch.telefono}</>}
                    </p>
                    {dniMatch.direccion && (
                      <p className="text-orange-700/80 dark:text-orange-400/80 truncate">{dniMatch.direccion}</p>
                    )}
                  </div>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    type="button"
                    onClick={() => seleccionarExistente(dniMatch)}
                    className="h-7"
                  >
                    Usar este cliente
                  </Button>
                  <Button
                    size="sm"
                    type="button"
                    variant="outline"
                    onClick={() => setForzarDuplicado(true)}
                    disabled={forzarDuplicado}
                    className="h-7"
                  >
                    {forzarDuplicado ? "Continuar permitido" : "Continuar de todos modos"}
                  </Button>
                </div>
              </div>
            )}
          </div>
          <div>
            <Label>Teléfono</Label>
            <PhoneInput
              value={nuevo.telefono}
              pais={paisTelefono}
              onChange={(v, p) => {
                setNuevo({ ...nuevo, telefono: v });
                setPaisTelefono(p);
              }}
            />
            {nuevo.telefono.trim() && mensajeErrorTelefono(nuevo.telefono, paisTelefono) && (
              <p className="text-xs text-amber-600 mt-1">{mensajeErrorTelefono(nuevo.telefono, paisTelefono)}</p>
            )}
            {telMatches.length > 0 && (
              <div className="mt-2 rounded-md border border-amber-300/60 bg-amber-50 dark:bg-amber-950/30 p-2 space-y-1">
                <p className="text-xs font-medium flex items-center gap-1 text-amber-800 dark:text-amber-300">
                  <Info className="h-3.5 w-3.5" /> Teléfono ya registrado
                </p>
                {telMatches.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => seleccionarExistente(c)}
                    className="w-full text-left text-xs rounded border border-amber-200 bg-background hover:bg-amber-100/50 dark:hover:bg-amber-900/40 px-2 py-1 flex items-center justify-between gap-2"
                  >
                    <span className="truncate">
                      <span className="font-medium">{c.nombre}</span>
                      <span className="text-muted-foreground"> · {c.dni ?? "Sin documento"}</span>
                    </span>
                    <Check className="h-3.5 w-3.5 shrink-0" />
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="sm:col-span-2">
            <Label>Dirección</Label>
            <Input
              value={nuevo.direccion}
              onChange={(e) => setNuevo({ ...nuevo, direccion: e.target.value.toUpperCase() })}
            />
          </div>
        </div>

        <div className="rounded-md border border-primary/30 bg-primary/5 p-3 space-y-2">
          <div className="flex items-start gap-2 text-xs">
            <ShieldCheck className="h-4 w-4 text-primary shrink-0 mt-0.5" />
            <p className="text-foreground">
              <b>Cláusula 6 – Protección de Datos (Ley N° 29733).</b> ¿El cliente autoriza a
              Disfraces Comercial Julissa S.A.C. a tratar sus datos personales para
              comunicaciones relacionadas al servicio? Si <b>no autoriza</b>, el contrato igual
              puede continuar: los datos se usarán únicamente para su ejecución
              (Art. 14.5 Ley N° 29733).
            </p>
          </div>
          <label className="flex items-start gap-2 text-xs cursor-pointer select-none rounded border border-transparent hover:border-border p-1.5">
            <input
              type="radio"
              name="consent-nuevo-cliente"
              checked={aceptaDatos === "si"}
              onChange={() => setAceptaDatos("si")}
              className="mt-0.5"
            />
            <span>
              <b>Sí autoriza</b> el tratamiento de sus datos personales (cláusula 6 del contrato).
            </span>
          </label>
          <label className="flex items-start gap-2 text-xs cursor-pointer select-none rounded border border-transparent hover:border-border p-1.5">
            <input
              type="radio"
              name="consent-nuevo-cliente"
              checked={aceptaDatos === "no"}
              onChange={() => setAceptaDatos("no")}
              className="mt-0.5"
            />
            <span>
              <b>No autoriza.</b> Continuar solo para ejecutar el contrato. No se enviarán
              comunicaciones comerciales.
            </span>
          </label>
        </div>

        <div className="flex gap-2 justify-end">
          <Button
            variant="outline"
            onClick={() => {
              setCreating(false);
              resetNuevo();
            }}
          >
            Cancelar
          </Button>
          <Button
            onClick={submitNuevo}
            disabled={!nuevo.nombre.trim() || createCliente.isPending || dniBloquea || aceptaDatos === null}
          >
            Crear y seleccionar
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            autoFocus
            placeholder="Buscar por nombre, DNI o teléfono…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Button variant="outline" onClick={() => setCreating(true)} className="gap-2">
          <UserPlus className="h-4 w-4" /> Nuevo
        </Button>
      </div>

      <div className="max-h-[420px] space-y-2 overflow-y-auto pr-1">
        {clientes.length === 0 && (
          <p className="text-sm text-muted-foreground py-4 text-center">
            {search ? "Sin resultados" : "Escribe para buscar clientes"}
          </p>
        )}
        {clientes.map((c) => {
          const faltantes = motivosFichaIncompleta(c);
          return (
          <div
            key={c.id}
            className={`w-full rounded-lg border bg-card transition-colors flex items-start gap-1 ${faltantes.length ? "border-warning/50" : "border-border"} hover:border-primary`}
          >
            <button
              type="button"
              onClick={() => onSelect(c)}
              className="flex-1 min-w-0 p-3 text-left flex items-start gap-3 hover:bg-accent/30 rounded-l-lg"
            >
              <div className="h-10 w-10 rounded-full bg-muted flex items-center justify-center shrink-0">
                <User className="h-4 w-4 text-muted-foreground" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium truncate">{c.nombre}</p>
                <p className="text-xs text-muted-foreground">
                  {c.dni ?? "Sin documento"} · {c.telefono ?? "Sin teléfono"}
                </p>
                {c.direccion && <p className="text-xs text-muted-foreground truncate">{c.direccion}</p>}
                {faltantes.length > 0 && (
                  <p className="mt-1 text-[11px] text-warning flex items-center gap-1">
                    <AlertTriangle className="h-3 w-3" /> Ficha incompleta (falta {faltantes.join(", ")})
                  </p>
                )}
              </div>
            </button>
            {isAdmin && (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="mt-2 mr-1 h-8 w-8 shrink-0"
                    onClick={(e) => e.stopPropagation()}
                    aria-label={`Acciones de ${c.nombre}`}
                  >
                    <MoreVertical className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => setClienteAEliminar(c)}
                  >
                    <Trash2 className="h-4 w-4 mr-2" /> Eliminar definitivamente
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => setClienteAEliminar(c)}>
                    <EyeOff className="h-4 w-4 mr-2" /> Ocultar de la lista
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
          );
        })}
      </div>

      <ClienteDeleteDialog
        cliente={clienteAEliminar}
        open={!!clienteAEliminar}
        onClose={() => setClienteAEliminar(null)}
      />
    </div>
  );
}
