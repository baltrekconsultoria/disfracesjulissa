import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { MultiSelect } from "@/components/ui/multi-select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useTaxonomiaValues } from "@/hooks/useTaxonomias";
import {
  GENEROS, TALLAS_POR_GENERO, TEMPORADAS, CATEGORIAS_VESTUARIO, SUBCATEGORIAS_VESTUARIO, PIEZAS_VESTUARIO,
  useCreateDisfraz, useCreatePieza,
} from "@/hooks/useDisfraces";
import { readScopedDraft, saveScopedDraft, clearScopedDraft } from "@/hooks/useAlquilerDraft";
import UbicacionQuickSelect, { getRecientes, pushReciente } from "./alta/UbicacionQuickSelect";
import QRLabelPrint from "./QRLabelPrint";
import { ChevronDown, ChevronRight, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";

/** Piezas más usadas para armar disfraces a pedido (un toque). */
export const PIEZAS_FRECUENTES = [
  "CAPA", "GORRO", "SOMBRERO", "TUNICA", "MASCARA", "PELUCA", "VARITA", "CORONA", "ALAS", "CAPUCHA", "VESTIDO", "PANTALON",
];

/** Valores estándar del alta rápida: mismo registro que el Alta normal. */
export const ESTANDAR_PEDIDO = {
  categoria: "otros",
  categoria_vestuario: "FANTASIA",
  subcategorias: ["PERSONAJE INVENTADO"],
  condicion_general: "nuevo",
  estado_alquiler: "disponible",
} as const;

export function validarPedidoRapido(f: { nombre: string; talla: string; piezas: string[] }): string | null {
  if (!f.nombre.trim()) return "Escribe el nombre del disfraz";
  if (!f.talla) return "Elige la talla";
  if (f.piezas.length === 0) return "Agrega al menos una pieza";
  return null;
}

// ---------------------------------------------------------------------------
// Borrador automático de la ventana (mismo mecanismo que el wizard de alquileres)
// ---------------------------------------------------------------------------

export const PEDIDO_RAPIDO_SCOPE = "pedido_rapido";

export interface PedidoRapidoDraft {
  nombre: string;
  genero: string;
  talla: string;
  precio: string;
  piezas: string[];
  masDatos: boolean;
  categoria: string;
  subcategorias: string[];
  temporada: string;
  ubic: { id: string | null; path: string | null };
}

/** true si el borrador tiene contenido que valga la pena conservar. */
export function pedidoDraftTieneContenido(d: Partial<PedidoRapidoDraft> | null | undefined): boolean {
  if (!d) return false;
  return !!(d.nombre?.trim()) || (d.piezas?.length ?? 0) > 0 || !!d.talla || !!d.precio?.trim();
}

export function readPedidoRapidoDraft(userId: string | null | undefined): PedidoRapidoDraft | null {
  const d = readScopedDraft<PedidoRapidoDraft>(PEDIDO_RAPIDO_SCOPE, userId);
  if (!d || !pedidoDraftTieneContenido(d.data)) return null;
  return d.data;
}

export function clearPedidoRapidoDraft(userId: string | null | undefined) {
  clearScopedDraft(PEDIDO_RAPIDO_SCOPE, userId);
}

interface Props {
  open: boolean;
  onClose: () => void;
}

export default function DisfrazPedidoRapidoDialog({ open, onClose }: Props) {
  const navigate = useNavigate();
  const { profile } = useAuth();
  const createDisfraz = useCreateDisfraz();
  const createPieza = useCreatePieza();
  const piezasDb = useTaxonomiaValues("pieza");
  const catDb = useTaxonomiaValues("categoria_vestuario");
  const subDb = useTaxonomiaValues("subcategoria_vestuario");
  const tempDb = useTaxonomiaValues("temporada");
  const tallaAdultoDb = useTaxonomiaValues("talla", "adulto");
  const tallaNinoDb = useTaxonomiaValues("talla", "niño");

  const [nombre, setNombre] = useState("");
  const [genero, setGenero] = useState("adulto");
  const [talla, setTalla] = useState("");
  const [precio, setPrecio] = useState("");
  const [piezas, setPiezas] = useState<string[]>([]);
  const [query, setQuery] = useState("");
  const [masDatos, setMasDatos] = useState(false);
  const [categoria, setCategoria] = useState<string>(ESTANDAR_PEDIDO.categoria_vestuario);
  const [subcategorias, setSubcategorias] = useState<string[]>([...ESTANDAR_PEDIDO.subcategorias]);
  const [temporada, setTemporada] = useState("");
  const [ubic, setUbic] = useState<{ id: string | null; path: string | null }>({ id: null, path: null });
  const [saving, setSaving] = useState(false);
  const [creado, setCreado] = useState<{ id: string; sku: string; alquilar: boolean } | null>(null);
  const [borradorRecuperado, setBorradorRecuperado] = useState(false);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const draftActual: PedidoRapidoDraft = {
    nombre, genero, talla, precio, piezas, masDatos, categoria, subcategorias, temporada, ubic,
  };
  const draftRef = useRef(draftActual);
  draftRef.current = draftActual;

  const resetForm = () => {
    setNombre(""); setGenero("adulto"); setTalla(""); setPrecio(""); setPiezas([]); setQuery("");
    setMasDatos(false); setCategoria(ESTANDAR_PEDIDO.categoria_vestuario);
    setSubcategorias([...ESTANDAR_PEDIDO.subcategorias]); setTemporada("");
    const r = getRecientes(profile?.dni)[0];
    setUbic(r ? { id: r.id, path: r.path } : { id: null, path: null });
  };

  // Al abrir: restaurar borrador si existe; si no, formulario limpio.
  useEffect(() => {
    if (!open) return;
    const draft = readPedidoRapidoDraft(profile?.dni);
    if (draft) {
      setNombre(draft.nombre ?? ""); setGenero(draft.genero ?? "adulto"); setTalla(draft.talla ?? "");
      setPrecio(draft.precio ?? ""); setPiezas(draft.piezas ?? []); setQuery("");
      setMasDatos(draft.masDatos === true);
      setCategoria(draft.categoria || ESTANDAR_PEDIDO.categoria_vestuario);
      setSubcategorias(draft.subcategorias?.length ? draft.subcategorias : [...ESTANDAR_PEDIDO.subcategorias]);
      setTemporada(draft.temporada ?? "");
      setUbic(draft.ubic ?? { id: null, path: null });
      setBorradorRecuperado(true);
    } else {
      resetForm();
      setBorradorRecuperado(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Guardado automático con debounce de 250 ms mientras la ventana está abierta.
  useEffect(() => {
    if (!open || creado) return;
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = setTimeout(() => {
      const d = draftRef.current;
      if (pedidoDraftTieneContenido(d)) saveScopedDraft(PEDIDO_RAPIDO_SCOPE, profile?.dni, d);
      else clearPedidoRapidoDraft(profile?.dni);
    }, 250);
    return () => { if (saveTimer.current) clearTimeout(saveTimer.current); };
  }, [open, creado, nombre, genero, talla, precio, piezas, masDatos, categoria, subcategorias, temporada, ubic, profile?.dni]);

  // Flush al perder visibilidad o descargar la página.
  useEffect(() => {
    if (!open) return;
    const flush = () => {
      const d = draftRef.current;
      if (pedidoDraftTieneContenido(d)) saveScopedDraft(PEDIDO_RAPIDO_SCOPE, profile?.dni, d);
    };
    const onVis = () => { if (document.visibilityState === "hidden") flush(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pagehide", flush);
    window.addEventListener("beforeunload", flush);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pagehide", flush);
      window.removeEventListener("beforeunload", flush);
    };
  }, [open, profile?.dni]);

  /** Cierre con contenido: el avance queda guardado como borrador (nunca se pierde). */
  const solicitarCierre = () => {
    if (saving) return;
    const d = draftRef.current;
    if (pedidoDraftTieneContenido(d)) {
      saveScopedDraft(PEDIDO_RAPIDO_SCOPE, profile?.dni, d);
      toast.info("Tu avance quedó guardado. Vuelve a abrir «Disfraz a pedido» para continuar.");
    }
    onClose();
  };

  const descartarBorrador = () => {
    clearPedidoRapidoDraft(profile?.dni);
    resetForm();
    setBorradorRecuperado(false);
    toast.success("Borrador descartado");
  };

  const tallas = genero === "niño"
    ? (tallaNinoDb.length ? tallaNinoDb : TALLAS_POR_GENERO["niño"] ?? [])
    : (tallaAdultoDb.length ? tallaAdultoDb : TALLAS_POR_GENERO.adulto);
  const catalogo = piezasDb.length ? piezasDb : PIEZAS_VESTUARIO;
  const resultados = useMemo(() => {
    const q = query.trim().toUpperCase();
    if (!q) return [];
    return catalogo.filter((p) => p.toUpperCase().includes(q) && !piezas.includes(p)).slice(0, 8);
  }, [query, catalogo, piezas]);

  const agregar = (p: string) => {
    const v = p.trim().toUpperCase();
    if (!v) return;
    setPiezas((prev) => (prev.includes(v) ? prev : [...prev, v]));
    setQuery("");
  };

  const error = validarPedidoRapido({ nombre, talla, piezas });

  const guardar = async (alquilar: boolean) => {
    if (error) { toast.error(error); return; }
    if (saving) return; // protección contra doble clic / doble toque
    setSaving(true);
    try {
      const nombreN = nombre.trim().toUpperCase();
      const { data: dup } = await supabase.from("disfraces").select("sku").eq("activo", true)
        .eq("categoria", "otros" as any).ilike("nombre", nombreN).eq("talla", talla).limit(1);
      if (dup && dup.length > 0) {
        const ok = window.confirm(`Ya existe ${dup[0].sku} (${nombreN} talla ${talla}). ¿Crear otro igual de todos modos?`);
        if (!ok) { setSaving(false); return; }
      }
      const { data: { user } } = await supabase.auth.getUser();
      const created = await createDisfraz.mutateAsync({
        sku: "",
        nombre: nombreN,
        categoria: ESTANDAR_PEDIDO.categoria,
        categoria_vestuario: categoria || null,
        subcategorias,
        subcategoria: null,
        genero,
        talla,
        temporada: temporada || null,
        precio_alquiler: parseFloat(precio) || null,
        condicion_general: ESTANDAR_PEDIDO.condicion_general,
        estado_alquiler: ESTANDAR_PEDIDO.estado_alquiler,
        ubicacion_id: ubic.id,
        descripcion: null,
        notas: null,
        created_by: user?.id,
      } as any);
      for (let i = 0; i < piezas.length; i++) {
        await createPieza.mutateAsync({ disfraz_id: created.id, nombre_pieza: piezas[i], estado_pieza: "ok", observaciones: null, orden: i } as any);
      }
      if (ubic.id && ubic.path) pushReciente(profile?.dni, { id: ubic.id, path: ubic.path });
      clearPedidoRapidoDraft(profile?.dni);
      toast.success(`Disfraz ${created.sku} creado`);
      setCreado({ id: created.id, sku: created.sku, alquilar });
    } catch (e: any) {
      toast.error(e?.message ?? "No se pudo crear el disfraz");
    } finally {
      setSaving(false);
    }
  };

  const cerrarTodo = () => {
    const c = creado;
    setCreado(null);
    onClose();
    if (c?.alquilar) navigate(`/alquileres?nuevo=1&disfraz=${c.id}`);
  };

  return (
    <>
      <Dialog open={open && !creado} onOpenChange={(o) => { if (!o) solicitarCierre(); }}>
        <DialogContent className="max-w-lg max-h-[92vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Disfraz a pedido</DialogTitle>
            <DialogDescription>Registra el disfraz que pide el cliente. Se genera un solo código y QR.</DialogDescription>
          </DialogHeader>

          {borradorRecuperado && (
            <div className="flex items-center justify-between gap-2 rounded-md border border-primary/30 bg-primary/5 px-3 py-2 text-sm">
              <span>Se recuperó tu avance anterior.</span>
              <Button type="button" variant="ghost" size="sm" onClick={descartarBorrador}>Descartar</Button>
            </div>
          )}

          <div className="space-y-4">
            <div>
              <Label>Nombre *</Label>
              <Input autoFocus placeholder="Ej.: MAGO OSCURO" value={nombre} onChange={(e) => setNombre(e.target.value.toUpperCase())} />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Género *</Label>
                <div className="flex gap-2 mt-1">
                  {GENEROS.map((g) => (
                    <Button key={g.value} type="button" size="sm" variant={genero === g.value ? "default" : "outline"}
                      onClick={() => { setGenero(g.value); setTalla(""); }}>
                      {g.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div>
                <Label>Talla *</Label>
                <Select value={talla || undefined} onValueChange={setTalla}>
                  <SelectTrigger aria-label="Talla"><SelectValue placeholder="Elegir" /></SelectTrigger>
                  <SelectContent>{tallas.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            </div>

            <div className="max-w-[200px]">
              <Label>Precio de alquiler (S/)</Label>
              <Input type="number" min="0" step="0.5" placeholder="0.00" value={precio} onChange={(e) => setPrecio(e.target.value)} />
            </div>

            <div className="space-y-2">
              <Label>Piezas *</Label>
              <div className="flex flex-wrap gap-1.5">
                {PIEZAS_FRECUENTES.filter((p) => !piezas.includes(p)).map((p) => (
                  <button key={p} type="button" onClick={() => agregar(p)}
                    className="rounded-full border px-2.5 py-1 text-xs hover:bg-muted">+ {p}</button>
                ))}
              </div>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input className="pl-9" placeholder="Buscar otra pieza…" value={query}
                  onChange={(e) => setQuery(e.target.value.toUpperCase())}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); agregar(resultados[0] ?? query); } }} />
                {resultados.length > 0 && (
                  <div className="absolute z-10 mt-1 w-full rounded-md border bg-popover shadow">
                    {resultados.map((p) => (
                      <button key={p} type="button" className="block w-full px-3 py-1.5 text-left text-sm hover:bg-muted" onClick={() => agregar(p)}>{p}</button>
                    ))}
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5 min-h-[28px]">
                {piezas.length === 0 && <span className="text-xs text-muted-foreground">Aún no hay piezas elegidas.</span>}
                {piezas.map((p) => (
                  <span key={p} className="inline-flex items-center gap-1 rounded-full bg-primary/10 text-primary px-2.5 py-1 text-xs font-medium">
                    {p}
                    <button type="button" aria-label={`Quitar ${p}`} onClick={() => setPiezas((prev) => prev.filter((x) => x !== p))}>
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>

            <button type="button" className="flex items-center gap-1 text-sm text-muted-foreground" onClick={() => setMasDatos((v) => !v)}>
              {masDatos ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />} Más datos (opcional)
            </button>
            {masDatos && (
              <div className="space-y-3 rounded-md border p-3">
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <Label>Categoría</Label>
                    <Select value={categoria || undefined} onValueChange={setCategoria}>
                      <SelectTrigger><SelectValue placeholder="Seleccionar" /></SelectTrigger>
                      <SelectContent>
                        {[...(catDb.length ? catDb : CATEGORIAS_VESTUARIO)].sort((a, b) => a.localeCompare(b, "es"))
                          .map((c) => <SelectItem key={c} value={c}>{c}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label>Temporada</Label>
                    <Select value={temporada || undefined} onValueChange={setTemporada}>
                      <SelectTrigger><SelectValue placeholder="Seleccionar" /></SelectTrigger>
                      <SelectContent>
                        {(tempDb.length ? tempDb : TEMPORADAS).map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                <div>
                  <Label>Subcategorías</Label>
                  <MultiSelect summaryMode="count" options={subDb.length ? subDb : SUBCATEGORIAS_VESTUARIO}
                    value={subcategorias} onChange={setSubcategorias} />
                </div>
                <div>
                  <Label>Ubicación</Label>
                  <UbicacionQuickSelect value={ubic.id} onChange={(id, path) => setUbic({ id, path })} />
                </div>
              </div>
            )}
            {!masDatos && (
              <p className="text-xs text-muted-foreground">
                Ubicación: {ubic.path ?? "sin asignar (se puede asignar después)"} · Categoría: {categoria || "—"}
              </p>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-2">
            <Button variant="ghost" onClick={solicitarCierre}>Cancelar</Button>
            <Button variant="outline" disabled={!!error || saving} onClick={() => guardar(false)}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Guardar
            </Button>
            <Button disabled={!!error || saving} onClick={() => guardar(true)}>Guardar y alquilar</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {creado && (
        <QRLabelPrint
          open
          onClose={cerrarTodo}
          disfrazId={creado.id}
          sku={creado.sku}
          nombre={nombre.trim().toUpperCase()}
          genero={GENEROS.find((g) => g.value === genero)?.label}
          talla={talla || undefined}
          cantidadPiezas={piezas.length}
        />
      )}
    </>
  );
}
