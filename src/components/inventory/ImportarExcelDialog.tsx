import { useMemo, useRef, useState } from "react";
import readXlsxFile from "read-excel-file";
import writeExcelFile from "write-excel-file/browser";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Loader2, Upload, XCircle } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { supabase } from "@/integrations/supabase/client";
import { CATEGORIAS, PIEZAS_VESTUARIO } from "@/hooks/useDisfraces";
import UbicacionQuickSelect from "./alta/UbicacionQuickSelect";
import CompletarDisfracesDialog from "./CompletarDisfracesDialog";
import { useTaxonomias, useTaxonomiaValues } from "@/hooks/useTaxonomias";
import { ubicacionesHoja, useUbicaciones } from "@/hooks/useUbicaciones";
import { downloadBlob } from "@/lib/exportar";
import {
  COLUMNAS_IMPORT, MAX_BYTES_IMPORT, MAX_FILAS_IMPORT, MAX_PIEZAS_DISFRAZ, aPayload, parsearPiezas, piezasFueraDeCatalogo,
  recalcularFila, validarFilas, type FilaImport,
} from "@/lib/importarInventario";
import { cn } from "@/lib/utils";

type Paso = "guia" | "revisar" | "guardando" | "resultado";
interface Resultado { ok: boolean; importacionId?: string; piezas?: number; conUbicacion?: number; creados: { fila: number; sku: string; piezas?: number }[]; errores: { fila: number; error: string }[]; total: number; mensaje?: string }

const bold = (v: string) => ({ value: v, fontWeight: "bold" as const });

export default function ImportarExcelDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const inputRef = useRef<HTMLInputElement>(null);
  const [paso, setPaso] = useState<Paso>("guia");
  const [archivo, setArchivo] = useState("");
  const [filas, setFilas] = useState<FilaImport[]>([]);
  const [soloErrores, setSoloErrores] = useState(false);
  const [leyendo, setLeyendo] = useState(false);
  const [arrastrando, setArrastrando] = useState(false);
  const [resultado, setResultado] = useState<Resultado | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [ubMasivo, setUbMasivo] = useState<{ id: string; path: string } | null>(null);
  const [piezasMasivo, setPiezasMasivo] = useState("");
  const [completarOpen, setCompletarOpen] = useState(false);

  const { data: tallasDb = [] } = useTaxonomias("talla" as any);
  const temporadas = useTaxonomiaValues("temporada" as any);
  const piezasDb = useTaxonomiaValues("pieza" as any);
  const piezasCatalogo = piezasDb.length ? piezasDb : PIEZAS_VESTUARIO;
  const { data: ubicaciones = [] } = useUbicaciones();
  const hojas = useMemo(() => ubicacionesHoja(ubicaciones as any[]) as { id: string; path: string }[], [ubicaciones]);
  const ctx = useMemo(() => ({
    categorias: CATEGORIAS,
    tallas: (tallasDb as any[]).map((t) => ({ valor: t.valor, parent: t.parent_valor ?? null })),
    temporadas, ubicaciones: hojas, piezasCatalogo,
  }), [tallasDb, temporadas, hojas, piezasCatalogo]);

  const conError = filas.filter((f) => f.nivel === "error");
  const visibles = soloErrores ? conError : filas;

  const sinPiezas = filas.filter((f) => !f.piezas.length).length;
  const reiniciar = () => {
    setPaso("guia"); setFilas([]); setArchivo(""); setResultado(null); setSoloErrores(false);
    setSel(new Set()); setUbMasivo(null); setPiezasMasivo("");
  };

  /** Aplica un cambio a las filas indicadas y recalcula su revisión. */
  const editar = (nums: number[], fn: (f: FilaImport) => void) => {
    const set = new Set(nums);
    setFilas((prev) => prev.map((f) => {
      if (!set.has(f.fila)) return f;
      const c: FilaImport = { ...f, piezas: [...f.piezas], piezasNuevas: [...f.piezasNuevas], errores: [...f.errores], avisos: [...f.avisos] };
      fn(c); recalcularFila(c); return c;
    }));
  };
  const asignarUbicacion = (nums: number[], u: { id: string; path: string }) =>
    editar(nums, (f) => { f.ubicacion_id = u.id; f.ubicacionTexto = u.path; f.ubicacionSugerencias = []; });
  const usarPieza = (num: number, de: string, a: string) =>
    editar([num], (f) => {
      f.piezas = f.piezas.map((p) => (p === de ? a : p));
      f.piezasNuevas = f.piezasNuevas.filter((p) => p.texto !== de);
    });
  const pzMasivo = parsearPiezas(piezasMasivo);
  const agregarPiezas = () => {
    const nums = Array.from(sel);
    const exceden = filas.filter((f) => sel.has(f.fila) && f.piezas.length + pzMasivo.piezas.length > MAX_PIEZAS_DISFRAZ);
    if (exceden.length) { toast.error(`Máximo ${MAX_PIEZAS_DISFRAZ} piezas por disfraz (fila ${exceden[0].fila}).`); return; }
    editar(nums, (f) => {
      f.piezas = [...f.piezas, ...pzMasivo.piezas];
      f.piezasNuevas = piezasFueraDeCatalogo(f.piezas, piezasCatalogo);
    });
    setPiezasMasivo("");
    toast.success(`Piezas agregadas a ${nums.length} disfraces.`);
  };
  const todosSel = visibles.length > 0 && visibles.every((f) => sel.has(f.fila));
  const cerrar = () => { if (paso === "guardando") return; reiniciar(); onClose(); };

  const descargarFormato = async () => {
    const ejemplo = ["", "ZORRO SEXY", "Vestuario", "SEXY, EL ZORRO", "M", "", "", hojas[0]?.path ?? "", 70, "", "CAPA, MÁSCARA, SOMBRERO, GUANTES (2)"];
    const instrucciones = [
      [bold("Columna"), bold("Qué escribir")],
      ...[
        ["SKU", "Déjalo VACÍO. El sistema asigna el código DJ-000000."],
        ["Nombre", "Obligatorio. Se guarda en MAYÚSCULAS."],
        ["Categoría", `Obligatorio. Una de: ${CATEGORIAS.map((c) => c.label).join(", ")}.`],
        ["Subcategorías", "Opcional. Varias separadas por coma."],
        ["Talla", `Obligatorio. Una de: ${Array.from(new Set(ctx.tallas.map((t) => t.valor))).join(", ")}.`],
        ["Temporada", `Opcional. Una de: ${temporadas.join(", ") || "—"}.`],
        ["Estado", "Se ignora. Todo ingreso entra como NUEVO."],
        ["Ubicación", "Opcional. Copia la ruta exacta desde la hoja «Ubicaciones»."],
        ["Precio (S/)", "Opcional. Número mayor o igual a 0, sin símbolo."],
        ["Registrado por", "Se ignora. Queda registrado quien importa."],
        ["Piezas", `Opcional. Separadas por coma. Para varias iguales pon la cantidad entre paréntesis: GUANTES (2). Usa los nombres de la hoja «Piezas». Máximo ${MAX_PIEZAS_DISFRAZ} por disfraz.`],
        ["", ""],
        ["Paso 1", "Llena una fila por cada unidad física (2 trajes iguales = 2 filas)."],
        ["Paso 2", "Ubicación: copia la ruta desde la hoja «Ubicaciones», o escribe solo el final si no se repite (ej. PISO 4 > BLOQUE A > SECCIÓN 1)."],
        ["Paso 3", "Guarda como .xlsx y súbelo en «Importar Excel». Revisa la vista previa; ahí puedes corregir ubicación y piezas sin volver al Excel."],
        ["Paso 4", "Confirma. Si una fila falla no se crea ninguna; descarga los errores, corrige y vuelve a subir."],
        ["Máximo", `${MAX_FILAS_IMPORT} disfraces por archivo (5 MB). Una fila = una unidad.`],
      ].map((r) => r.map((v) => ({ value: v }))),
    ];
    const blob = await writeExcelFile([
      { data: [COLUMNAS_IMPORT.map(bold), ejemplo.map((v) => (v === "" ? null : { value: v }))], sheet: "Disfraces", columns: [...Array(10).fill({ width: 22 }), { width: 45 }], stickyRowsCount: 1 },
      { data: instrucciones, sheet: "Instrucciones", columns: [{ width: 18 }, { width: 90 }] },
      { data: [[bold("Ubicación")], ...hojas.map((u) => [{ value: u.path }])], sheet: "Ubicaciones", columns: [{ width: 80 }] },
      { data: [[bold("Pieza")], ...[...piezasCatalogo].sort().map((p) => [{ value: p }])], sheet: "Piezas", columns: [{ width: 40 }] },
    ] as any).toBlob();
    downloadBlob(blob, "formato_importacion_inventario.xlsx");
  };

  const leer = async (file: File) => {
    if (!/\.xlsx$/i.test(file.name)) { toast.error("Solo se aceptan archivos .xlsx."); return; }
    if (file.size > MAX_BYTES_IMPORT) { toast.error("El archivo supera 5 MB."); return; }
    setLeyendo(true);
    try {
      const rows = await readXlsxFile(file);
      const r = validarFilas(rows as unknown[][], ctx);
      if (r.errorArchivo) { toast.error(r.errorArchivo); return; }
      setArchivo(file.name); setFilas(r.filas); setPaso("revisar");
    } catch {
      toast.error("No se pudo leer el archivo. Verifica que sea el formato descargado.");
    } finally {
      setLeyendo(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const importar = async () => {
    setPaso("guardando");
    const { data, error } = await supabase.rpc("importar_disfraces" as any, { _archivo: archivo, _filas: aPayload(filas) as any });
    const d = data as any;
    if (error || !d?.ok) {
      setResultado({
        ok: false, creados: [], total: filas.length,
        errores: d?.errores ?? [], mensaje: error ? "No se guardó nada. Revisa tu conexión e inténtalo de nuevo." : undefined,
      });
    } else {
      setResultado({
        ok: true, creados: d.creados, errores: [], total: filas.length, importacionId: d.importacion_id,
        piezas: d.piezas ?? 0, conUbicacion: filas.filter((f) => f.ubicacion_id).length,
      });
      qc.invalidateQueries({ queryKey: ["disfraces"] });
    }
    setPaso("resultado");
  };

  const descargarErrores = async () => {
    const lista = resultado?.errores.length
      ? resultado.errores.map((e) => [e.fila, e.error])
      : conError.map((f) => [f.fila, f.errores.join(" · ")]);
    const blob = await writeExcelFile([[bold("Fila"), bold("Qué corregir")], ...lista.map((r) => r.map((v) => ({ value: v })))] as any,
      { columns: [{ width: 8 }, { width: 100 }] } as any).toBlob();
    downloadBlob(blob, "errores_importacion.xlsx");
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !o && cerrar()}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Importar disfraces desde Excel</DialogTitle>
          <DialogDescription>Crea varios disfraces nuevos a la vez. Nada se guarda hasta que confirmes.</DialogDescription>
        </DialogHeader>

        {paso === "guia" && (
          <div className="space-y-5">
            <ol className="grid gap-3 sm:grid-cols-2">
              {[
                ["Descarga el formato", "Mismas columnas que el Excel que exportas, más «Piezas». Incluye instrucciones, ubicaciones y piezas."],
                ["Llena una fila por disfraz", "Deja el SKU vacío. Nombre, Categoría y Talla son obligatorios. Piezas separadas por coma: CAPA, GUANTES (2)."],
                ["Guarda y súbelo aquí", `Archivo .xlsx de hasta ${MAX_FILAS_IMPORT} disfraces (5 MB).`],
                ["Revisa y confirma", "Verás cada fila marcada. Si algo falla, no se crea ninguno y te decimos qué corregir."],
              ].map(([t, d], i) => (
                <li key={t} className="flex gap-3 rounded-xl border bg-card p-4">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground">{i + 1}</span>
                  <div><p className="font-medium">{t}</p><p className="text-sm text-muted-foreground">{d}</p></div>
                </li>
              ))}
            </ol>
            <Button variant="outline" onClick={descargarFormato} className="w-full sm:w-auto">
              <Download className="mr-2 h-4 w-4" /> Descargar formato
            </Button>
            <div
              onDragOver={(e) => { e.preventDefault(); setArrastrando(true); }}
              onDragLeave={() => setArrastrando(false)}
              onDrop={(e) => { e.preventDefault(); setArrastrando(false); const f = e.dataTransfer.files[0]; if (f) leer(f); }}
              onClick={() => inputRef.current?.click()}
              className={cn("flex cursor-pointer flex-col items-center gap-2 rounded-xl border-2 border-dashed p-8 text-center transition-colors",
                arrastrando ? "border-primary bg-primary/5" : "border-border hover:border-primary/50")}
            >
              {leyendo ? <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" /> : <FileSpreadsheet className="h-8 w-8 text-muted-foreground" />}
              <p className="font-medium">{leyendo ? "Leyendo archivo…" : "Arrastra tu archivo aquí o haz clic para elegirlo"}</p>
              <p className="text-xs text-muted-foreground">Máximo {MAX_FILAS_IMPORT} disfraces · .xlsx · 5 MB</p>
              <input ref={inputRef} type="file" accept=".xlsx" className="hidden" aria-label="Archivo Excel"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) leer(f); }} />
            </div>
            <p className="text-xs text-muted-foreground">Solo se crean disfraces nuevos: no se modifica ni borra nada de lo que ya existe. Todos entran en estado «Nuevo». Las fotos se agregan después desde cada disfraz.</p>
          </div>
        )}

        {paso === "revisar" && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-medium">{archivo}</span>
              <Badge variant="secondary">{filas.length} filas</Badge>
              <Badge className="bg-success/15 text-success hover:bg-success/15">{filas.length - conError.length} listas</Badge>
              {conError.length > 0 && <Badge variant="destructive">{conError.length} con error</Badge>}
              <div className="ml-auto flex items-center gap-2">
                <Switch id="solo-err" checked={soloErrores} onCheckedChange={setSoloErrores} disabled={!conError.length} />
                <Label htmlFor="solo-err" className="text-xs">Ver solo errores</Label>
              </div>
            </div>
            {conError.length > 0 && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-sm">
                <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-destructive" />
                <span>Corrige las {conError.length} filas marcadas en tu Excel y vuelve a subirlo. Mientras haya errores no se crea ningún disfraz.</span>
              </div>
            )}
            {sinPiezas > 0 && (
              <p className="flex items-center gap-2 text-sm text-warning"><AlertTriangle className="h-4 w-4" />{sinPiezas} disfraces quedarán sin piezas. Selecciónalos y agrégalas abajo, o hazlo después.</p>
            )}
            <div className="grid gap-3 rounded-xl border bg-muted/30 p-3 md:grid-cols-2">
              <p className="text-sm font-medium md:col-span-2">
                {sel.size ? `${sel.size} filas seleccionadas` : "Selecciona filas para corregirlas en grupo"}
              </p>
              <div className="space-y-2">
                <Label className="text-xs">Asignar ubicación</Label>
                <UbicacionQuickSelect value={ubMasivo?.id ?? null} onChange={(id, path) => setUbMasivo(id && path ? { id, path } : null)} />
                <Button size="sm" variant="secondary" disabled={!sel.size || !ubMasivo}
                  onClick={() => { asignarUbicacion(Array.from(sel), ubMasivo!); toast.success(`Ubicación asignada a ${sel.size} disfraces.`); }}>
                  Asignar a {sel.size}
                </Button>
              </div>
              <div className="space-y-2">
                <Label htmlFor="piezas-import" className="text-xs">Agregar piezas</Label>
                <Input id="piezas-import" value={piezasMasivo} onChange={(e) => setPiezasMasivo(e.target.value)} placeholder="CAPA, MÁSCARA, GUANTES (2)" />
                {pzMasivo.errores.map((e) => <p key={e} className="text-xs text-destructive">{e}</p>)}
                <Button size="sm" variant="secondary" disabled={!sel.size || !pzMasivo.piezas.length || pzMasivo.errores.length > 0} onClick={agregarPiezas}>
                  Agregar a {sel.size}
                </Button>
              </div>
            </div>
            <div className="max-h-[45vh] overflow-auto rounded-lg border">
              <Table>
                <TableHeader><TableRow>
                  <TableHead className="w-10">
                    <Checkbox aria-label="Seleccionar todas" checked={todosSel}
                      onCheckedChange={(v) => setSel((s) => { const n = new Set(s); visibles.forEach((f) => (v ? n.add(f.fila) : n.delete(f.fila))); return n; })} />
                  </TableHead>
                  <TableHead className="w-14">Fila</TableHead><TableHead>Nombre</TableHead><TableHead>Categoría</TableHead>
                  <TableHead>Talla</TableHead><TableHead>Precio</TableHead><TableHead>Ubicación</TableHead><TableHead>Piezas</TableHead><TableHead>Revisión</TableHead>
                </TableRow></TableHeader>
                <TableBody>
                  {visibles.map((f) => (
                    <TableRow key={f.fila} data-state={sel.has(f.fila) ? "selected" : undefined}>
                      <TableCell>
                        <Checkbox aria-label={`Seleccionar fila ${f.fila}`} checked={sel.has(f.fila)}
                          onCheckedChange={() => setSel((s) => { const n = new Set(s); n.has(f.fila) ? n.delete(f.fila) : n.add(f.fila); return n; })} />
                      </TableCell>
                      <TableCell className="text-muted-foreground">{f.fila}</TableCell>
                      <TableCell className="font-medium">{f.nombre || "—"}</TableCell>
                      <TableCell>{f.categoriaLabel || "—"}</TableCell>
                      <TableCell>{f.talla || "—"}</TableCell>
                      <TableCell>{f.precio ?? "—"}</TableCell>
                      <TableCell className="min-w-[160px] text-xs">
                        {f.ubicacion_id ? <span className="text-success">{f.ubicacionTexto}</span>
                          : f.ubicacionTexto && f.ubicacionTexto !== "SIN ASIGNAR" ? <span className="text-destructive">{f.ubicacionTexto}</span>
                          : <span className="text-muted-foreground">—</span>}
                        {f.ubicacionSugerencias.map((u) => (
                          <button key={u.id} type="button" onClick={() => asignarUbicacion([f.fila], u)}
                            className="mt-1 block w-full rounded-md border px-1.5 py-0.5 text-left hover:border-primary hover:bg-primary/5">
                            Usar: {u.path}
                          </button>
                        ))}
                      </TableCell>
                      <TableCell className="min-w-[160px]">
                        <div className="flex flex-wrap gap-1">
                          {f.piezas.length ? f.piezas.map((p, i) => (
                            <Badge key={i} variant="outline" className={cn("text-[10px]", f.piezasNuevas.some((n) => n.texto === p) && "border-warning text-warning")}>{p}</Badge>
                          )) : <span className="text-xs text-muted-foreground">—</span>}
                        </div>
                        {f.piezasNuevas.filter((n) => n.sugerencia).map((n) => (
                          <button key={n.texto} type="button" onClick={() => usarPieza(f.fila, n.texto, n.sugerencia!)}
                            className="mt-1 block rounded-md border px-1.5 py-0.5 text-left text-xs hover:border-primary hover:bg-primary/5">
                            Usar {n.sugerencia} en vez de {n.texto}
                          </button>
                        ))}
                      </TableCell>
                      <TableCell className="text-xs">
                        {f.nivel === "ok" && <span className="flex items-center gap-1 text-success"><CheckCircle2 className="h-3.5 w-3.5" /> Lista</span>}
                        {[...f.errores.map((m) => ["e", m]), ...f.avisos.map((m) => ["a", m])].map(([t, m], i) => (
                          <p key={i} className={cn("flex items-start gap-1", t === "e" ? "text-destructive" : "text-warning")}>
                            {t === "e" ? <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0" /> : <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />}{m}
                          </p>
                        ))}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              {conError.length > 0 && <Button variant="outline" onClick={descargarErrores}><Download className="mr-2 h-4 w-4" />Descargar errores</Button>}
              <Button variant="ghost" onClick={reiniciar}><Upload className="mr-2 h-4 w-4" />Subir otro archivo</Button>
              <Button onClick={importar} disabled={conError.length > 0}>Crear {filas.length} disfraces</Button>
            </DialogFooter>
          </div>
        )}

        {paso === "guardando" && (
          <div className="space-y-3 py-10 text-center">
            <Loader2 className="mx-auto h-8 w-8 animate-spin text-primary" />
            <p className="font-medium">Creando {filas.length} disfraces…</p>
            <Progress value={66} className="mx-auto max-w-sm" />
            <p className="text-xs text-muted-foreground">No cierres esta ventana.</p>
          </div>
        )}

        {paso === "resultado" && resultado && (
          <div className="space-y-4">
            {resultado.ok ? (
              <div className="flex items-start gap-3 rounded-xl border border-success/40 bg-success/5 p-4">
                <CheckCircle2 className="h-6 w-6 shrink-0 text-success" />
                <div>
                  <p className="font-semibold">Se crearon {resultado.creados.length} de {resultado.total} disfraces</p>
                  <p className="text-sm text-muted-foreground">
                    Todo subió correctamente: {resultado.piezas} piezas y {resultado.conUbicacion} con ubicación. Quedaron en estado «Nuevo».
                    {resultado.creados.some((c) => !c.piezas) || (resultado.conUbicacion ?? 0) < resultado.creados.length
                      ? " Algunos quedaron sin piezas o sin ubicación: complétalos con el botón de abajo." : ""}
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex items-start gap-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
                <XCircle className="h-6 w-6 shrink-0 text-destructive" />
                <div>
                  <p className="font-semibold">Se crearon 0 de {resultado.total} disfraces</p>
                  <p className="text-sm text-muted-foreground">
                    {resultado.mensaje ?? `No se guardó nada. Revisa ${resultado.errores.length} fila(s), corrige el Excel y vuelve a subirlo.`}
                  </p>
                </div>
              </div>
            )}
            <div className="max-h-[40vh] overflow-auto rounded-lg border">
              <Table>
                <TableHeader><TableRow><TableHead className="w-14">Fila</TableHead><TableHead>{resultado.ok ? "SKU asignado" : "Qué revisar"}</TableHead>{resultado.ok && <TableHead>Piezas</TableHead>}</TableRow></TableHeader>
                <TableBody>
                  {(resultado.ok ? resultado.creados.map((c) => [c.fila, c.sku, c.piezas ?? 0]) : resultado.errores.map((e) => [e.fila, e.error])).map(([f, t, n], i) => (
                    <TableRow key={i}>
                      <TableCell className="text-muted-foreground">{f}</TableCell><TableCell className="font-medium">{t}</TableCell>
                      {resultado.ok && <TableCell>{n || <span className="text-warning">Sin piezas</span>}</TableCell>}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <DialogFooter className="gap-2 sm:gap-2">
              {!resultado.ok && resultado.errores.length > 0 && <Button variant="outline" onClick={descargarErrores}><Download className="mr-2 h-4 w-4" />Descargar errores</Button>}
              {!resultado.ok && <Button variant="ghost" onClick={reiniciar}>Subir otro archivo</Button>}
              {resultado.ok && <Button variant="outline" onClick={() => setCompletarOpen(true)}>Completar piezas o ubicación</Button>}
              <Button onClick={cerrar}>Listo</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
      <CompletarDisfracesDialog open={completarOpen} onClose={() => setCompletarOpen(false)} importacionId={resultado?.importacionId} />
    </Dialog>
  );
}
