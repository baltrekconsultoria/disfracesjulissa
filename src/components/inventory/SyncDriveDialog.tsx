import { useState, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { Badge } from "@/components/ui/badge";
import { Loader2, Cloud, Download, AlertTriangle, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

interface Props {
  open: boolean;
  onClose: () => void;
}

type AnalyzeResult = {
  summary: { total: number; to_import: number; ambiguous: number; has_photo: number; not_found: number };
  preview: Array<{ name: string; status: string; sku?: string }>;
  not_found_sample: string[];
  ambiguous_sample: string[];
};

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
  finished_at: string | null;
};

export default function SyncDriveDialog({ open, onClose }: Props) {
  const qc = useQueryClient();
  const [folderUrlsText, setFolderUrlsText] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState<AnalyzeResult | null>(null);
  const [jobId, setJobId] = useState<string | null>(null);
  const [job, setJob] = useState<Job | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!open) {
      setFolderUrlsText(""); setAnalysis(null); setJobId(null); setJob(null);
    }
  }, [open]);

  // Polling del job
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

  const parseUrls = () =>
    folderUrlsText.split(/\r?\n/).map((s) => s.trim()).filter(Boolean);

  async function handleAnalyze() {
    const urls = parseUrls();
    if (!urls.length) {
      toast.error("Pega al menos un enlace de carpeta de Drive");
      return;
    }
    setAnalyzing(true);
    setAnalysis(null);
    try {
      const { data, error } = await supabase.functions.invoke("drive-sync-fotos", {
        body: { action: "analyze", folderUrls: urls },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.message || data.error);
      setAnalysis(data);
    } catch (e: any) {
      toast.error(e.message || "Error al analizar la carpeta");
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleImport() {
    if (!analysis) return;
    const urls = parseUrls();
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
          total: analysis.summary.total,
        })
        .select("id")
        .single();
      if (jErr) throw jErr;
      const id = jobRow.id;
      setJobId(id);
      // Primer lote: el edge function prepara la cola y queda en estado "running"
      const { data, error } = await supabase.functions.invoke("drive-sync-fotos", {
        body: { action: "import", folderUrls: urls, jobId: id },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.message || data.error);
      toast.success("Importación iniciada");

      // Procesar lotes restantes uno por uno hasta terminar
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

  const isRunning = job && job.status === "running";
  const isDone = job && (job.status === "done" || job.status === "failed");
  const progressPct = job && job.total > 0 ? Math.round((job.processed / Math.max(1, analysis?.summary.to_import ?? job.total)) * 100) : 0;

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Cloud className="h-5 w-5 text-primary" /> Sincronizar fotos desde Google Drive
          </DialogTitle>
          <DialogDescription>
            Pega uno o varios enlaces de carpetas de Drive (uno por línea). Las imágenes se asignarán al disfraz cuyo
            <span className="font-medium"> nombre exacto</span> coincida con el nombre del archivo (sin extensión).
            Solo se importa si el disfraz aún no tiene foto.
          </DialogDescription>
        </DialogHeader>

        {!jobId && (
          <div className="space-y-4">
            <div>
              <Label htmlFor="urls">Enlaces de carpeta</Label>
              <Textarea
                id="urls"
                value={folderUrlsText}
                onChange={(e) => setFolderUrlsText(e.target.value)}
                placeholder={"https://drive.google.com/drive/folders/XXXXXXXX\nhttps://drive.google.com/drive/folders/YYYYYYYY"}
                rows={4}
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
                  <Stat label="A importar" value={analysis.summary.to_import} variant="primary" />
                  <Stat label="Ya con foto" value={analysis.summary.has_photo} variant="muted" />
                  <Stat label="Ambiguos" value={analysis.summary.ambiguous} variant="warn" />
                  <Stat label="Sin match" value={analysis.summary.not_found} variant="warn" />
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

        {jobId && job && (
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

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
              <Stat label="Importadas" value={job.matched} variant="primary" />
              <Stat label="Ya con foto" value={job.skipped_has_photo} variant="muted" />
              <Stat label="Ambiguas" value={job.skipped_ambiguous} variant="warn" />
              <Stat label="Errores" value={job.errors} variant={job.errors > 0 ? "warn" : "muted"} />
            </div>

            {job.errors > 0 && job.log.length > 0 && (
              <div className="rounded border bg-destructive/5 p-2 max-h-32 overflow-auto text-xs space-y-1">
                {job.log.filter((l) => l.status === "error").slice(0, 20).map((l, i) => (
                  <div key={i}><span className="font-mono">{l.name}</span> — {l.error}</div>
                ))}
              </div>
            )}
          </div>
        )}

        <DialogFooter>
          {!jobId && (
            <>
              <Button variant="outline" onClick={onClose} disabled={analyzing}>Cancelar</Button>
              {!analysis && (
                <Button onClick={handleAnalyze} disabled={analyzing || !folderUrlsText.trim()}>
                  {analyzing && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Analizar carpeta
                </Button>
              )}
              {analysis && (
                <>
                  <Button variant="outline" onClick={() => setAnalysis(null)}>Re-analizar</Button>
                  <Button
                    onClick={handleImport}
                    disabled={starting || analysis.summary.to_import === 0}
                  >
                    {starting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                    Importar {analysis.summary.to_import} foto{analysis.summary.to_import === 1 ? "" : "s"}
                  </Button>
                </>
              )}
            </>
          )}
          {jobId && (
            <Button onClick={onClose} variant={isDone ? "default" : "outline"}>
              {isDone ? "Cerrar" : "Cerrar (continúa en segundo plano)"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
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
