import { useState, useEffect, useMemo } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Checkbox } from "@/components/ui/checkbox";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2, Cloud, Download, AlertTriangle, CheckCircle2, Settings, Trash2, Plus, ArrowLeft, RefreshCw, Check, X, Clock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/hooks/useAuth";
import { useDriveFolders, type DriveFolder } from "@/hooks/useDriveFolders";
import { formatDistanceToNow } from "date-fns";
import { es } from "date-fns/locale";


interface Props {
  open: boolean;
  onClose: () => void;
}

type AnalyzeResult = {
  summary: { total: number; to_import: number; needs_review?: number; ambiguous: number; has_photo: number; not_found: number };
  preview: Array<{ name: string; status: string; sku?: string }>;
  not_found_sample: string[];
  ambiguous_sample: string[];
};

type Candidate = { disfrazId: string; sku: string; nombre: string; score: number };
type ReviewItem = { fileId: string; fileName: string; candidates: Candidate[] };

type Job = {
  id: string;
  status: string;
  total: number;
  processed: number;
  matched: number;
  errors: number;
  skipped_ambiguous: number;
  skipped_has_photo: number;
  not_found: number;
  log: Array<{ name: string; status: string; error?: string }>;
  review_items: ReviewItem[];
  finished_at: string | null;
};

export default function SyncDriveDialog({ open, onClose }: Props) {
  const qc = useQueryClient();
  const { isAdmin } = useAuth();
  const { data: defaultFolders = [], create, update, remove } = useDriveFolders();
  const [extraUrlsText, setExtraUrlsText] = useState("");
  const [excludedDefaults, setExcludedDefaults] = useState<Set<string>>(new Set());
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AnalyzeResult | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [starting, setStarting] = useState(false);
  const [manageMode, setManageMode] = useState(false);
  const [newUrl, setNewUrl] = useState("");
  const [newLabel, setNewLabel] = useState("");
  const [pickedCandidate, setPickedCandidate] = useState<Record<string, string>>({});
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [rescanning, setRescanning] = useState(false);
  const [autoImport, setAutoImport] = useState(false);
  const [lastSync, setLastSync] = useState<{ finished_at: string; matched: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    (async () => {
      const { data } = await supabase
        .from("drive_sync_jobs")
        .select("finished_at, matched")
        .eq("status", "done")
        .order("finished_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (data?.finished_at) setLastSync(data as any);
      else setLastSync(null);
    })();
  }, [open]);


  useEffect(() => {
    if (!open) {
      setExtraUrlsText(""); setAnalysis(null); setJobId(null); setJob(null);
      setExcludedDefaults(new Set()); setManageMode(false); setNewUrl(""); setNewLabel("");
      setPickedCandidate({}); setResolvingId(null); setRescanning(false); setAutoImport(false);
    }
  }, [open]);

  useEffect(() => {
    if (!jobId) return;
    let alive = true;
    const tick = async () => {
      const { data } = await supabase
        .from("drive_sync_jobs")
        .select("*")
        .eq("id", jobId)
        .maybeSingle();
      if (!alive || !data) return;
      setJob(data as any);
      if (data.status === "done" || data.status === "failed") {
        qc.invalidateQueries({ queryKey: ["disfraces"] });
        return;
      }
      setTimeout(tick, 2000);
    };
    tick();
    return () => { alive = false; };
  }, [jobId, qc]);

  const activeDefaults = useMemo(
    () => defaultFolders.filter((f) => f.activo),
    [defaultFolders]
  );

  const parseUrls = () => {
    const fromDefaults = activeDefaults
      .filter((f) => !excludedDefaults.has(f.id))
      .map((f) => f.url.trim())
      .filter(Boolean);
    const fromExtra = extraUrlsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);
    return Array.from(new Set([...fromDefaults, ...fromExtra]));
  };

  async function handleAnalyze(opts?: { autoImport?: boolean }) {
    const urls = parseUrls();
    if (!urls.length) {
      toast.error("No hay enlaces para analizar");
      return;
    }
    setAnalyzing(true);
    setAnalysis(null);
    setAutoImport(!!opts?.autoImport);
    try {
      const { data, error } = await supabase.functions.invoke("drive-sync-fotos", {
        body: { action: "analyze", folderUrls: urls },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.message || data.error);
      setAnalysis(data);

      if (opts?.autoImport) {
        const toImport = data?.summary?.to_import ?? 0;
        const needsReview = data?.summary?.needs_review ?? 0;
        const notFound = data?.summary?.not_found ?? 0;
        if (toImport === 0 && needsReview === 0 && notFound === 0) {
          toast.success("Todo está al día — no hay fotos nuevas");
          setAutoImport(false);
          return;
        }
        if (needsReview === 0 && notFound === 0 && toImport > 0) {
          // Continuar directo a importar
          await runImport(data, urls);
          return;
        }
        // Hay algo que revisar: detener y mostrar resumen
        setAutoImport(false);
      }
    } catch (e: any) {
      toast.error(e.message || "Error al analizar la carpeta");
      setAutoImport(false);
    } finally {
      setAnalyzing(false);
    }
  }

  async function runImport(currentAnalysis: AnalyzeResult, urls: string[]) {
    setStarting(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) throw new Error("No autenticado");
      const { data: jobRow, error: jErr } = await supabase
        .from("drive_sync_jobs")
        .insert({
          user_id: user.id,
          status: "pending",
          folder_urls: urls,
          total: currentAnalysis.summary.total,
        })
        .select("id")
        .single();
      if (jErr) throw jErr;
      const id = jobRow.id;
      setJobId(id);
      const { data, error } = await supabase.functions.invoke("drive-sync-fotos", {
        body: { action: "import", folderUrls: urls, jobId: id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.message || data.error);
      toast.success("Importación iniciada");

      let done = data?.done === true;
      while (!done) {
        const { data: nextData, error: nextErr } = await supabase.functions.invoke("drive-sync-fotos", {
          body: { action: "import_next", jobId: id },
        });
        if (nextErr) throw nextErr;
        if (nextData?.error) throw new Error(nextData.message || nextData.error);
        done = nextData?.done === true;
      }
    } catch (e: any) {
      toast.error(e.message || "Error al iniciar la importación");
    } finally {
      setStarting(false);
    }
  }

  async function handleImport() {
    if (!analysis) return;
    await runImport(analysis, parseUrls());
  }


  async function handleAssign(item: ReviewItem) {
    const disfrazId = pickedCandidate[item.fileId] ?? item.candidates[0]?.disfrazId;
    if (!disfrazId || !jobId) return;
    setResolvingId(item.fileId);
    try {
      const { data, error } = await supabase.functions.invoke("drive-sync-fotos", {
        body: { action: "resolve_review", jobId, fileId: item.fileId, disfrazId },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.message || data.error);
      toast.success("Foto asignada");
      // refrescar job
      const { data: jobRow } = await supabase.from("drive_sync_jobs").select("*").eq("id", jobId).maybeSingle();
      if (jobRow) setJob(jobRow as any);
      qc.invalidateQueries({ queryKey: ["disfraces"] });
    } catch (e: any) {
      toast.error(e.message || "No se pudo asignar");
    } finally {
      setResolvingId(null);
    }
  }

  async function handleDiscard(item: ReviewItem) {
    if (!jobId) return;
    setResolvingId(item.fileId);
    try {
      const { data, error } = await supabase.functions.invoke("drive-sync-fotos", {
        body: { action: "discard_review", jobId, fileId: item.fileId },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.message || data.error);
      const { data: jobRow } = await supabase.from("drive_sync_jobs").select("*").eq("id", jobId).maybeSingle();
      if (jobRow) setJob(jobRow as any);
    } catch (e: any) {
      toast.error(e.message || "Error");
    } finally {
      setResolvingId(null);
    }
  }

  async function handleRescan() {
    if (!jobId) return;
    setRescanning(true);
    try {
      const { data, error } = await supabase.functions.invoke("drive-sync-fotos", {
        body: { action: "rescan_not_found", jobId },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.message || data.error);
      toast.success(`Re-escaneado: ${data.needs_review ?? 0} para revisar`);
      const { data: jobRow } = await supabase.from("drive_sync_jobs").select("*").eq("id", jobId).maybeSingle();
      if (jobRow) setJob(jobRow as any);
    } catch (e: any) {
      toast.error(e.message || "Error al re-escanear");
    } finally {
      setRescanning(false);
    }
  }

  function downloadReport() {
    if (!analysis) return;
    const rows = [
      ["status", "filename"],
      ...analysis.not_found_sample.map((n) => ["not_found", n]),
      ...analysis.ambiguous_sample.map((n) => ["ambiguous", n]),
    ];
    const csv = rows.map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `drive-sync-reporte-${new Date().toISOString().slice(0,10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function handleAddFolder() {
    const u = newUrl.trim();
    if (!u) { toast.error("Pega un enlace"); return; }
    try {
      await create.mutateAsync({ url: u, label: newLabel.trim() || null });
      setNewUrl(""); setNewLabel("");
      toast.success("Carpeta agregada");
    } catch (e: any) {
      toast.error(e.message || "No se pudo agregar");
    }
  }

  const isRunning = job && job.status === "running";
  const isDone = job && (job.status === "done" || job.status === "failed");
  const progressPct = job && job.total > 0 ? Math.round((job.processed / Math.max(1, analysis?.summary.to_import ?? job.total)) * 100) : 0;
  const totalSelectedUrls = parseUrls().length;
  const reviewItems: ReviewItem[] = job?.review_items ?? [];

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {manageMode && (
              <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => setManageMode(false)}>
                <ArrowLeft className="h-4 w-4" />
              </Button>
            )}
            <Cloud className="h-5 w-5 text-primary" />
            {manageMode ? "Gestionar carpetas predeterminadas" : "Sincronizar fotos desde Google Drive"}
          </DialogTitle>
          <DialogDescription>
            {manageMode
              ? "Estas carpetas se cargan automáticamente cada vez que sincronizas."
              : "Importa fotos desde Google Drive y las asigna automáticamente a cada disfraz por nombre y talla."}
          </DialogDescription>
        </DialogHeader>


        {manageMode && (
          <div className="space-y-4">
            <div className="space-y-2 rounded-lg border bg-muted/30 p-3">
              <Label className="text-xs">Agregar nueva carpeta</Label>
              <Input
                placeholder="https://drive.google.com/drive/folders/..."
                value={newUrl}
                onChange={(e) => setNewUrl(e.target.value)}
                className="font-mono text-xs"
              />
              <Input
                placeholder="Etiqueta (opcional) — ej. Almacén Breña"
                value={newLabel}
                onChange={(e) => setNewLabel(e.target.value)}
              />
              <Button size="sm" onClick={handleAddFolder} disabled={create.isPending} className="w-full">
                {create.isPending ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Plus className="mr-2 h-3.5 w-3.5" />}
                Agregar
              </Button>
            </div>
            <div className="space-y-2">
              {defaultFolders.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-4">Sin carpetas predeterminadas.</p>
              )}
              {defaultFolders.map((f) => (
                <FolderRow
                  key={f.id}
                  folder={f}
                  onToggle={(activo) => update.mutate({ id: f.id, patch: { activo } })}
                  onDelete={() => {
                    if (confirm("¿Eliminar esta carpeta predeterminada?")) remove.mutate(f.id);
                  }}
                />
              ))}
            </div>
          </div>
        )}

        {!manageMode && !jobId && (
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-xs text-muted-foreground rounded-md border bg-muted/20 px-3 py-2">
              <Clock className="h-3.5 w-3.5" />
              {lastSync
                ? <>Última sincronización: <strong className="text-foreground">hace {formatDistanceToNow(new Date(lastSync.finished_at), { locale: es })}</strong> — {lastSync.matched} fotos importadas</>
                : <>Aún no se ha sincronizado.</>}
            </div>
            {activeDefaults.length > 0 && (
              <div className="rounded-lg border bg-muted/20 p-3 space-y-2">

                <div className="flex items-center justify-between">
                  <Label className="text-xs">Carpetas predeterminadas ({activeDefaults.length})</Label>
                  {isAdmin && (
                    <Button variant="ghost" size="sm" className="h-7 text-xs" onClick={() => setManageMode(true)}>
                      <Settings className="mr-1 h-3 w-3" /> Gestionar
                    </Button>
                  )}
                </div>
                <div className="space-y-1.5">
                  {activeDefaults.map((f) => (
                    <label key={f.id} className="flex items-start gap-2 text-xs cursor-pointer hover:bg-muted/40 rounded p-1">
                      <Checkbox
                        checked={!excludedDefaults.has(f.id)}
                        onCheckedChange={(c) => {
                          setExcludedDefaults((prev) => {
                            const next = new Set(prev);
                            if (c) next.delete(f.id); else next.add(f.id);
                            return next;
                          });
                        }}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        {f.label && <div className="font-medium truncate">{f.label}</div>}
                        <div className="font-mono text-[10px] text-muted-foreground truncate">{f.url}</div>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {activeDefaults.length === 0 && isAdmin && (
              <Button variant="outline" size="sm" onClick={() => setManageMode(true)} className="w-full">
                <Plus className="mr-2 h-3.5 w-3.5" /> Configurar carpetas predeterminadas
              </Button>
            )}

            <div>
              <Label htmlFor="urls" className="text-xs">Enlaces adicionales (opcional)</Label>
              <Textarea
                id="urls"
                value={extraUrlsText}
                onChange={(e) => setExtraUrlsText(e.target.value)}
                placeholder={"https://drive.google.com/drive/folders/XXXXXXXX"}
                rows={3}
                className="font-mono text-xs"
                disabled={analyzing}
              />
              <p className="text-xs text-muted-foreground mt-1">
                Tip: si dos disfraces tienen el mismo nombre, renombra el archivo con
                <code className="mx-1 px-1 rounded bg-muted">NOMBRE [DJ-000458].jpg</code> para forzar el SKU.
              </p>
            </div>

            {analysis && (
              <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                  <Stat label="Total" value={analysis.summary.total} />
                  <Stat label="Listas para subir" value={analysis.summary.to_import} variant="primary" />
                  <Stat label="Por confirmar" value={analysis.summary.needs_review ?? 0} variant="warn" />
                  <Stat label="Ya con foto" value={analysis.summary.has_photo} variant="muted" />
                  <Stat label="No encontradas" value={analysis.summary.not_found} variant="warn" />

                </div>
                {(analysis.summary.not_found > 0 || analysis.summary.ambiguous > 0) && (
                  <Button size="sm" variant="outline" onClick={downloadReport} className="w-full">
                    <Download className="mr-2 h-3.5 w-3.5" /> Descargar reporte de no emparejados
                  </Button>
                )}
              </div>
            )}
          </div>
        )}

        {!manageMode && jobId && job && (
          <div className="space-y-4">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-sm">
                <span className="font-medium">
                  {isRunning && <Loader2 className="inline h-3.5 w-3.5 mr-1 animate-spin" />}
                  {isDone && job.status === "done" && <CheckCircle2 className="inline h-3.5 w-3.5 mr-1 text-green-600" />}
                  {isDone && job.status === "failed" && <AlertTriangle className="inline h-3.5 w-3.5 mr-1 text-destructive" />}
                  {job.status === "pending" && "Esperando..."}
                  {isRunning && "Importando fotos..."}
                  {isDone && job.status === "done" && "Importación completada"}
                  {isDone && job.status === "failed" && "Importación con errores"}
                </span>
                <span className="text-muted-foreground tabular-nums">
                  {job.processed} / {analysis?.summary.to_import ?? job.total}
                </span>
              </div>
              <Progress value={progressPct} />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
              <Stat label="Importadas" value={job.matched} variant="primary" />
              <Stat label="Por confirmar" value={reviewItems.length} variant="warn" />
              <Stat label="Ya con foto" value={job.skipped_has_photo} variant="muted" />
              <Stat label="No encontradas" value={job.not_found} variant={job.not_found > 0 ? "warn" : "muted"} />

              <Stat label="Errores" value={job.errors} variant={job.errors > 0 ? "warn" : "muted"} />
            </div>

            {/* Panel de revisión manual */}
            {reviewItems.length > 0 && (
              <div className="rounded-lg border bg-amber-500/5 border-amber-500/20 p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-sm font-medium flex items-center gap-2">
                    <AlertTriangle className="h-4 w-4 text-amber-600" />
                    Revisar coincidencias ({reviewItems.length})
                  </div>
                  <p className="text-[10px] text-muted-foreground">Confirma el disfraz correcto para cada archivo.</p>
                </div>
                <div className="space-y-2 max-h-[400px] overflow-y-auto">
                  {reviewItems.map((item) => {
                    const selected = pickedCandidate[item.fileId] ?? item.candidates[0]?.disfrazId;
                    const busy = resolvingId === item.fileId;
                    return (
                      <div key={item.fileId} className="rounded border bg-background p-2 space-y-2">
                        <div className="text-xs font-mono truncate" title={item.fileName}>{item.fileName}</div>
                        <div className="flex flex-col sm:flex-row gap-2">
                          <Select
                            value={selected}
                            onValueChange={(v) => setPickedCandidate((p) => ({ ...p, [item.fileId]: v }))}
                            disabled={busy}
                          >
                            <SelectTrigger className="h-8 text-xs flex-1">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {item.candidates.map((c) => (
                                <SelectItem key={c.disfrazId} value={c.disfrazId} className="text-xs">
                                  <span className="font-mono text-muted-foreground mr-1">{c.sku}</span>
                                  {c.nombre}
                                  <span className="ml-2 text-[10px] text-muted-foreground">({Math.round(c.score * 100)}%)</span>
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <div className="flex gap-1">
                            <Button size="sm" className="h-8" onClick={() => handleAssign(item)} disabled={busy}>
                              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Check className="h-3.5 w-3.5" />}
                              <span className="ml-1">Confirmar</span>
                            </Button>
                            <Button size="sm" variant="ghost" className="h-8" onClick={() => handleDiscard(item)} disabled={busy} title="No subir esta foto">
                              <X className="h-3.5 w-3.5" />
                              <span className="ml-1">Descartar</span>
                            </Button>

                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {isDone && (
              <Button variant="outline" size="sm" onClick={handleRescan} disabled={rescanning} className="w-full">
                {rescanning ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="mr-2 h-3.5 w-3.5" />}
                Reintentar coincidencias (re-escanear contra inventario actual)
              </Button>
            )}

            {job.errors > 0 && job.log.filter((l) => l.status === "error").length > 0 && (
              <div className="rounded border bg-destructive/5 p-2 max-h-32 overflow-auto text-xs space-y-1">
                {job.log.filter((l) => l.status === "error").slice(0, 20).map((l, i) => (
                  <div key={i}><span className="font-mono">{l.name}</span> — {l.error}</div>
                ))}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {manageMode ? (
            <Button onClick={() => setManageMode(false)}>Listo</Button>
          ) : !jobId ? (
            <>
              <Button variant="outline" onClick={onClose} disabled={analyzing || starting}>Cancelar</Button>
              {!analysis && (
                <>
                  <Button
                    variant="ghost"
                    onClick={() => handleAnalyze()}
                    disabled={analyzing || starting || totalSelectedUrls === 0}
                  >
                    Solo analizar (vista previa)
                  </Button>
                  <Button
                    onClick={() => handleAnalyze({ autoImport: true })}
                    disabled={analyzing || starting || totalSelectedUrls === 0}
                  >
                    {(analyzing || starting) && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Sincronizar ahora {totalSelectedUrls > 0 ? `(${totalSelectedUrls})` : ""}
                  </Button>
                </>
              )}
              {analysis && !autoImport && (
                <>
                  <Button variant="outline" onClick={() => setAnalysis(null)}>Volver a analizar</Button>
                  <Button
                    onClick={handleImport}
                    disabled={starting || (analysis.summary.to_import === 0 && (analysis.summary.needs_review ?? 0) === 0)}
                  >
                    {starting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Continuar e importar
                  </Button>
                </>
              )}
            </>
          ) : (
            <Button onClick={onClose} variant={isDone ? "default" : "outline"}>
              {isDone ? "Cerrar" : "Cerrar (sigue en segundo plano)"}
            </Button>
          )}

        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function FolderRow({
  folder,
  onToggle,
  onDelete,
}: {
  folder: DriveFolder;
  onToggle: (activo: boolean) => void;
  onDelete: () => void;
}) {
  return (
    <div className="flex items-center gap-2 rounded border p-2">
      <Checkbox checked={folder.activo} onCheckedChange={(c) => onToggle(!!c)} />
      <div className="flex-1 min-w-0">
        {folder.label && <div className="text-sm font-medium truncate">{folder.label}</div>}
        <div className="font-mono text-[10px] text-muted-foreground truncate">{folder.url}</div>
      </div>
      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={onDelete}>
        <Trash2 className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

function Stat({ label, value, variant }: { label: string; value: number; variant?: "primary" | "muted" | "warn" }) {
  const cls =
    variant === "primary" ? "bg-primary/10 text-primary border-primary/20"
    : variant === "warn" ? "bg-amber-500/10 text-amber-700 border-amber-500/20 dark:text-amber-400"
    : "bg-muted text-muted-foreground border-border";
  return (
    <div className={`rounded-md border px-2 py-1.5 ${cls}`}>
      <div className="text-lg font-semibold tabular-nums">{value}</div>
      <div className="text-[10px] uppercase tracking-wide">{label}</div>
    </div>
  );
}
