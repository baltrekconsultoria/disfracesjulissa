import { useEffect, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { MultiSelect } from "@/components/ui/multi-select";
import { traerTodo } from "@/lib/exportar";
import { CATEGORIAS } from "@/hooks/useDisfraces";
import { PORCENTAJES_RAPIDOS, etiquetaAjuste, type DireccionAjuste } from "@/lib/ajustePrecio";

const soles = (n: number) => `S/ ${Number(n).toFixed(2)}`;
const fecha = (s: string) => new Date(s).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" });

interface Preview {
  cambian: number;
  sin_precio: number;
  ejemplos: { sku: string; nombre: string; talla: string | null; antes: number; despues: number }[];
}

export default function AjustePreciosDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const [direccion, setDireccion] = useState<DireccionAjuste>("subir");
  const [pct, setPct] = useState<string>("10");
  const [motivo, setMotivo] = useState("");
  const [confirmar, setConfirmar] = useState(false);
  const [deshacer, setDeshacer] = useState<any | null>(null);
  const [detalleId, setDetalleId] = useState<string | null>(null);

  const [fCategorias, setFCategorias] = useState<string[]>([]);
  const [fCatVest, setFCatVest] = useState<string[]>([]);
  const [fSubs, setFSubs] = useState<string[]>([]);
  const [fTemps, setFTemps] = useState<string[]>([]);
  const hayFiltros = fCategorias.length + fCatVest.length + fSubs.length + fTemps.length > 0;
  const catLabel = (v: string) => CATEGORIAS.find((c) => c.value === v)?.label ?? v;
  const filtrosRpc = {
    _categorias: fCategorias.length ? fCategorias.map((l) => CATEGORIAS.find((c) => c.label === l)?.value ?? l) : null,
    _cat_vest: fCatVest.length ? fCatVest : null,
    _subcategorias: fSubs.length ? fSubs : null,
    _temporadas: fTemps.length ? fTemps : null,
  };
  const resumenFiltros = [
    fCategorias.length && `Categoría: ${fCategorias.join(", ")}`,
    fCatVest.length && `Tipo: ${fCatVest.join(", ")}`,
    fSubs.length && `Subcategoría: ${fSubs.join(", ")}`,
    fTemps.length && `Temporada: ${fTemps.join(", ")}`,
  ].filter(Boolean).join(" · ");

  // Valores que existen hoy en el inventario activo
  const opciones = useQuery({
    queryKey: ["ajuste-opciones"],
    enabled: open,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const { filas } = await traerTodo(async (p, ps) => {
        const { data, error } = await supabase.from("disfraces")
          .select("categoria, categoria_vestuario, subcategorias, temporada")
          .eq("activo", true).order("id").range(p * ps, p * ps + ps - 1);
        if (error) throw error;
        return { data: data ?? [] };
      }, 200000);
      const uniq = (xs: (string | null | undefined)[]) =>
        [...new Set(xs.filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "es"));
      return {
        categorias: uniq(filas.map((f: any) => catLabel(f.categoria))),
        catVest: uniq(filas.map((f: any) => f.categoria_vestuario)),
        subs: uniq(filas.flatMap((f: any) => f.subcategorias ?? [])),
        temps: uniq(filas.map((f: any) => f.temporada)),
      };
    },
  });

  const porcentaje = Number(pct.replace(",", "."));
  const valido = porcentaje > 0 && !(direccion === "bajar" && porcentaje > 100);

  useEffect(() => { if (!open) { setConfirmar(false); setMotivo(""); setFCategorias([]); setFCatVest([]); setFSubs([]); setFTemps([]); } }, [open]);

  const preview = useQuery({
    queryKey: ["ajuste-preview", porcentaje, direccion, filtrosRpc],
    enabled: open && valido,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("previsualizar_ajuste_precio", { _porcentaje: porcentaje, _direccion: direccion, ...filtrosRpc } as any);
      if (error) throw error;
      return data as unknown as Preview;
    },
  });

  const historial = useQuery({
    queryKey: ["ajustes-precio"],
    enabled: open,
    queryFn: async () => {
      const { data, error } = await supabase.from("ajustes_precio").select("*").order("created_at", { ascending: false }).limit(50);
      if (error) throw error;
      const ids = [...new Set(data.flatMap((a) => [a.aplicado_por, a.revertido_por]).filter(Boolean))] as string[];
      const { data: perfiles } = ids.length
        ? await supabase.from("profiles").select("id, nombre_completo").in("id", ids)
        : { data: [] as any[] };
      const nombres = Object.fromEntries((perfiles ?? []).map((p: any) => [p.id, p.nombre_completo]));
      return data.map((a) => ({ ...a, quien: nombres[a.aplicado_por] ?? "—", quien_revirtio: a.revertido_por ? nombres[a.revertido_por] ?? "—" : null }));
    },
  });

  const detalle = useQuery({
    queryKey: ["ajuste-detalle", detalleId],
    enabled: !!detalleId,
    queryFn: async () => {
      const rows: any[] = [];
      for (let from = 0; ; from += 1000) {
        const { data, error } = await supabase.from("ajustes_precio_detalle")
          .select("precio_anterior, precio_nuevo, disfraces(sku, nombre, talla)")
          .eq("ajuste_id", detalleId!).range(from, from + 999);
        if (error) throw error;
        rows.push(...data);
        if (data.length < 1000) break;
      }
      return rows.sort((a, b) => (a.disfraces?.sku ?? "").localeCompare(b.disfraces?.sku ?? ""));
    },
  });

  const refrescar = () => {
    qc.invalidateQueries({ queryKey: ["ajustes-precio"] });
    qc.invalidateQueries({ queryKey: ["ajuste-preview"] });
    qc.invalidateQueries({ queryKey: ["disfraces"] });
    qc.invalidateQueries({ queryKey: ["disfraz"] });
  };

  const revertir = useMutation({
    mutationFn: async (id: string) => {
      const { data, error } = await supabase.rpc("revertir_ajuste_precio", { _ajuste_id: id });
      if (error) throw error;
      return data as { revertidos: number; omitidos: number };
    },
    onSuccess: (r) => {
      refrescar();
      toast.success(`Se restauraron ${r.revertidos.toLocaleString("es-PE")} precios` +
        (r.omitidos ? `. ${r.omitidos} no se tocaron porque cambiaron después.` : "."));
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const aplicar = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.rpc("aplicar_ajuste_precio", { _porcentaje: porcentaje, _direccion: direccion, _motivo: motivo, ...filtrosRpc } as any);
      if (error) throw error;
      return data as { ajuste_id: string; cantidad: number };
    },
    onSuccess: (r) => {
      refrescar();
      setMotivo("");
      toast.success(`Se actualizaron ${r.cantidad.toLocaleString("es-PE")} precios`, {
        duration: 15000,
        action: { label: "Deshacer", onClick: () => revertir.mutate(r.ajuste_id) },
      });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const descargar = () => {
    const rows = detalle.data ?? [];
    const csv = ["CODIGO;NOMBRE;TALLA;PRECIO ANTERIOR;PRECIO NUEVO",
      ...rows.map((r) => [r.disfraces?.sku, r.disfraces?.nombre, r.disfraces?.talla ?? "", r.precio_anterior, r.precio_nuevo].join(";"))].join("\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a"); a.href = url; a.download = "ajuste_precios.csv"; a.click();
    URL.revokeObjectURL(url);
  };

  const accion = etiquetaAjuste(porcentaje || 0, direccion);

  return (
    <>
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Ajustar precios</DialogTitle>
            <DialogDescription>Aplica a todo el inventario activo o solo a lo que elijas abajo.</DialogDescription>
          </DialogHeader>

          <Tabs defaultValue="ajustar">
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="ajustar">Ajustar</TabsTrigger>
              <TabsTrigger value="historial">Historial</TabsTrigger>
            </TabsList>

            <TabsContent value="ajustar" className="space-y-5 pt-2">
              <ToggleGroup type="single" value={direccion} onValueChange={(v) => v && setDireccion(v as DireccionAjuste)} className="grid grid-cols-2">
                <ToggleGroupItem value="subir">Subir</ToggleGroupItem>
                <ToggleGroupItem value="bajar">Bajar</ToggleGroupItem>
              </ToggleGroup>

              <div className="space-y-3">
                <div className="flex items-baseline justify-between">
                  <Label>Aplicar a</Label>
                  {hayFiltros && (
                    <button type="button" className="text-xs text-muted-foreground underline"
                      onClick={() => { setFCategorias([]); setFCatVest([]); setFSubs([]); setFTemps([]); }}>
                      Quitar filtros
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <MultiSelect options={opciones.data?.categorias ?? []} value={fCategorias} onChange={setFCategorias} placeholder="Categoría" />
                  <MultiSelect options={opciones.data?.catVest ?? []} value={fCatVest} onChange={setFCatVest} placeholder="Tipo de vestuario" />
                  <MultiSelect options={opciones.data?.subs ?? []} value={fSubs} onChange={setFSubs} placeholder="Subcategoría" />
                  <MultiSelect options={opciones.data?.temps ?? []} value={fTemps} onChange={setFTemps} placeholder="Temporada" />
                </div>
                <p className="text-xs text-muted-foreground">
                  {hayFiltros
                    ? "Cambian solo los disfraces que cumplen todos los filtros elegidos."
                    : "Sin filtros: cambia todo el inventario activo."}
                </p>
              </div>

              <div className="space-y-2">
                <Label>Porcentaje</Label>
                <div className="flex flex-wrap gap-2">
                  {PORCENTAJES_RAPIDOS.map((p) => (
                    <Button key={p} type="button" variant={porcentaje === p ? "default" : "outline"} size="sm" onClick={() => setPct(String(p))}>
                      {p}%
                    </Button>
                  ))}
                  <div className="flex items-center gap-1">
                    <Input inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} className="w-24" aria-label="Otro porcentaje" />
                    <span className="text-sm text-muted-foreground">%</span>
                  </div>
                </div>
                {!valido && <p className="text-sm text-destructive">Escribe un porcentaje mayor que 0{direccion === "bajar" ? " y hasta 100" : ""}.</p>}
              </div>

              <div className="rounded-lg border bg-muted/40 p-4 space-y-3">
                {preview.isLoading || !valido ? <Skeleton className="h-16 w-full" /> : preview.error ? (
                  <p className="text-sm text-destructive">{(preview.error as Error).message}</p>
                ) : preview.data && (
                  <>
                    <p className="font-medium">Se actualizarán {preview.data.cambian.toLocaleString("es-PE")} disfraces {hayFiltros ? `(${resumenFiltros})` : "(todo el inventario activo)"}.</p>
                    {preview.data.sin_precio > 0 && (
                      <p className="text-sm text-muted-foreground">{preview.data.sin_precio} disfraces sin precio no cambian.</p>
                    )}
                    <ul className="text-sm space-y-1">
                      {preview.data.ejemplos.map((e) => (
                        <li key={e.sku} className="flex justify-between gap-2">
                          <span className="truncate">{e.nombre}{e.talla ? ` ${e.talla}` : ""}</span>
                          <span className="whitespace-nowrap">{soles(e.antes)} → <strong>{soles(e.despues)}</strong></span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>

              <div className="space-y-2">
                <Label htmlFor="motivo">Motivo (opcional)</Label>
                <Input id="motivo" value={motivo} onChange={(e) => setMotivo(e.target.value.toUpperCase())} placeholder="AUMENTO DE TEMPORADA" />
              </div>

              <Button className="w-full" disabled={!valido || !preview.data?.cambian || aplicar.isPending} onClick={() => setConfirmar(true)}>
                {aplicar.isPending ? "Aplicando…" : accion}
              </Button>
            </TabsContent>

            <TabsContent value="historial" className="space-y-3 pt-2">
              {historial.isLoading ? <Skeleton className="h-24 w-full" /> : !historial.data?.length ? (
                <p className="text-sm text-muted-foreground text-center py-6">Todavía no hay ajustes de precio.</p>
              ) : historial.data.map((a: any) => (
                <div key={a.id} className="rounded-lg border p-3 space-y-2">
                  <div className="flex justify-between gap-2">
                    <div>
                      <p className="font-medium">{etiquetaAjuste(Number(a.porcentaje), a.direccion)} · {a.cantidad.toLocaleString("es-PE")} disfraces</p>
                      <p className="text-xs text-muted-foreground">{fecha(a.created_at)} · {a.quien}</p>
                      {a.filtros && Object.keys(a.filtros).length > 0 && (
                        <p className="text-xs text-muted-foreground">
                          Aplicado a: {[
                            a.filtros.categorias && (a.filtros.categorias as string[]).map(catLabel).join(", "),
                            a.filtros.categorias_vestuario?.join(", "),
                            a.filtros.subcategorias?.join(", "),
                            a.filtros.temporadas?.join(", "),
                          ].filter(Boolean).join(" · ")}
                        </p>
                      )}
                      {a.motivo && <p className="text-xs">{a.motivo}</p>}
                      {a.revertido_at && (
                        <p className="text-xs text-muted-foreground">Deshecho el {fecha(a.revertido_at)} por {a.quien_revirtio} · {a.revertidos} restaurados{a.omitidos_revertir ? `, ${a.omitidos_revertir} omitidos` : ""}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setDetalleId(a.id)}>Ver detalle</Button>
                    {!a.revertido_at && (
                      <Button size="sm" variant="ghost" disabled={revertir.isPending} onClick={() => setDeshacer(a)}>Deshacer</Button>
                    )}
                  </div>
                </div>
              ))}
            </TabsContent>
          </Tabs>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmar} onOpenChange={setConfirmar}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿{accion.toLowerCase().replace(/^./, (c) => c.toUpperCase())} el precio {hayFiltros ? "de los disfraces elegidos" : "de todo el inventario"}?</AlertDialogTitle>
            <AlertDialogDescription>
              Cambiarán {preview.data?.cambian.toLocaleString("es-PE")} precios{hayFiltros ? ` (${resumenFiltros})` : ""}. Los contratos ya hechos no cambian. Puedes deshacerlo desde el historial.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => aplicar.mutate()}>{accion}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={!!deshacer} onOpenChange={(o) => !o && setDeshacer(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Deshacer “{deshacer && etiquetaAjuste(Number(deshacer.porcentaje), deshacer.direccion)}” del {deshacer && fecha(deshacer.created_at)}?</AlertDialogTitle>
            <AlertDialogDescription>
              Se devolverá el precio anterior a cada disfraz. Los que cambiaron después de este ajuste no se tocan.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { revertir.mutate(deshacer.id); setDeshacer(null); }}>Deshacer ajuste</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={!!detalleId} onOpenChange={(o) => !o && setDetalleId(null)}>
        <DialogContent className="max-w-lg max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle>Detalle del ajuste</DialogTitle>
            <DialogDescription>{detalle.data ? `${detalle.data.length.toLocaleString("es-PE")} disfraces` : "Cargando…"}</DialogDescription>
          </DialogHeader>
          <div className="overflow-y-auto flex-1 divide-y text-sm">
            {detalle.data?.map((r, i) => (
              <div key={i} className="flex justify-between gap-2 py-1.5">
                <span className="truncate"><span className="text-muted-foreground">{r.disfraces?.sku}</span> {r.disfraces?.nombre} {r.disfraces?.talla ?? ""}</span>
                <span className="whitespace-nowrap">{soles(r.precio_anterior)} → {soles(r.precio_nuevo)}</span>
              </div>
            ))}
          </div>
          <Button variant="outline" disabled={!detalle.data?.length} onClick={descargar}>Descargar Excel</Button>
        </DialogContent>
      </Dialog>
    </>
  );
}
