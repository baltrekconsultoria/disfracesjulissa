// Edge function: sincroniza fotos desde carpetas de Google Drive a disfraz_fotos.
// Procesa por lotes pequeños y reanudables para no exceder el límite de CPU del runtime.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
const GOOGLE_DRIVE_API_KEY = Deno.env.get("GOOGLE_DRIVE_API_KEY");
const DRIVE_GATEWAY = "https://connector-gateway.lovable.dev/google_drive/drive/v3";

// Tamaño de lote y concurrencia conservadores para mantenernos por debajo
// del límite de CPU de cada invocación del edge function.
const BATCH_SIZE = 20;
const CONCURRENCY = 3;

type DriveFile = { id: string; name: string; mimeType: string };
type PendingFile = { id: string; name: string; disfrazId: string; sku: string };

function extractFolderId(url: string): string | null {
  const u = url.trim();
  const m1 = u.match(/\/folders\/([a-zA-Z0-9_-]+)/);
  if (m1) return m1[1];
  const m2 = u.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  if (m2) return m2[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(u)) return u;
  return null;
}

function normalize(s: string): string {
  return s.trim().toUpperCase().replace(/\s+/g, " ");
}

function stripExt(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 ? name.slice(0, i) : name;
}

function extToContentType(name: string): { ext: string; ct: string } {
  const lower = name.toLowerCase();
  if (lower.endsWith(".png")) return { ext: "png", ct: "image/png" };
  if (lower.endsWith(".webp")) return { ext: "webp", ct: "image/webp" };
  if (lower.endsWith(".gif")) return { ext: "gif", ct: "image/gif" };
  if (lower.endsWith(".heic")) return { ext: "heic", ct: "image/heic" };
  return { ext: "jpg", ct: "image/jpeg" };
}

async function driveFetch(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${DRIVE_GATEWAY}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${LOVABLE_API_KEY}`,
      "X-Connection-Api-Key": GOOGLE_DRIVE_API_KEY!,
      ...(init.headers ?? {}),
    },
  });
}

async function listFolderImages(folderId: string): Promise<DriveFile[]> {
  const out: DriveFile[] = [];
  let pageToken: string | undefined;
  do {
    const params = new URLSearchParams({
      q: `'${folderId}' in parents and mimeType contains 'image/' and trashed = false`,
      fields: "nextPageToken, files(id, name, mimeType)",
      pageSize: "1000",
    });
    if (pageToken) params.set("pageToken", pageToken);
    const r = await driveFetch(`/files?${params.toString()}`);
    if (!r.ok) {
      const body = await r.text();
      throw new Error(`Drive list ${r.status}: ${body.slice(0, 300)}`);
    }
    const j = await r.json();
    for (const f of j.files ?? []) out.push(f);
    pageToken = j.nextPageToken;
  } while (pageToken);
  return out;
}

async function downloadFile(fileId: string): Promise<Uint8Array> {
  const r = await driveFetch(`/files/${fileId}?alt=media`);
  if (!r.ok) {
    const body = await r.text();
    throw new Error(`Drive download ${r.status}: ${body.slice(0, 200)}`);
  }
  return new Uint8Array(await r.arrayBuffer());
}

type Resolved = {
  file: DriveFile;
  status: "match" | "ambiguous" | "has_photo" | "not_found";
  disfrazId?: string;
  sku?: string;
};

async function analyzeFolders(
  admin: ReturnType<typeof createClient>,
  folderUrls: string[],
): Promise<{ resolved: Resolved[]; summary: any }> {
  const folderIds = folderUrls.map(extractFolderId).filter((x): x is string => !!x);
  const allFiles: DriveFile[] = [];
  for (const fid of folderIds) {
    const files = await listFolderImages(fid);
    allFiles.push(...files);
  }

  const { data: disfraces, error: dErr } = await admin
    .from("disfraces")
    .select("id, sku, nombre, activo")
    .eq("activo", true);
  if (dErr) throw dErr;

  const byName = new Map<string, { id: string; sku: string }[]>();
  const bySku = new Map<string, { id: string; sku: string }>();
  for (const d of (disfraces ?? []) as any[]) {
    const key = normalize(d.nombre ?? "");
    if (key) {
      const arr = byName.get(key) ?? [];
      arr.push({ id: d.id, sku: d.sku });
      byName.set(key, arr);
    }
    if (d.sku) bySku.set(d.sku.toUpperCase(), { id: d.id, sku: d.sku });
  }

  const { data: fotos } = await admin.from("disfraz_fotos").select("disfraz_id");
  const hasPhoto = new Set<string>(((fotos ?? []) as any[]).map((f) => f.disfraz_id));

  const resolved: Resolved[] = allFiles.map((f) => {
    const raw = stripExt(f.name);
    const skuMatch = raw.match(/\[(DJ-\d{4,6})\]/i);
    if (skuMatch) {
      const hit = bySku.get(skuMatch[1].toUpperCase());
      if (!hit) return { file: f, status: "not_found" };
      if (hasPhoto.has(hit.id)) return { file: f, status: "has_photo", disfrazId: hit.id, sku: hit.sku };
      return { file: f, status: "match", disfrazId: hit.id, sku: hit.sku };
    }
    const skuOnly = raw.toUpperCase().match(/^DJ-\d{4,6}$/);
    if (skuOnly) {
      const hit = bySku.get(skuOnly[0]);
      if (!hit) return { file: f, status: "not_found" };
      if (hasPhoto.has(hit.id)) return { file: f, status: "has_photo", disfrazId: hit.id, sku: hit.sku };
      return { file: f, status: "match", disfrazId: hit.id, sku: hit.sku };
    }
    const cleaned = normalize(raw.replace(/\[.*?\]/g, ""));
    const hits = byName.get(cleaned) ?? [];
    if (hits.length === 0) return { file: f, status: "not_found" };
    if (hits.length > 1) return { file: f, status: "ambiguous" };
    const hit = hits[0];
    if (hasPhoto.has(hit.id)) return { file: f, status: "has_photo", disfrazId: hit.id, sku: hit.sku };
    return { file: f, status: "match", disfrazId: hit.id, sku: hit.sku };
  });

  const summary = {
    total: resolved.length,
    to_import: resolved.filter((r) => r.status === "match").length,
    ambiguous: resolved.filter((r) => r.status === "ambiguous").length,
    has_photo: resolved.filter((r) => r.status === "has_photo").length,
    not_found: resolved.filter((r) => r.status === "not_found").length,
  };

  return { resolved, summary };
}

async function processBatch(
  admin: ReturnType<typeof createClient>,
  userId: string,
  batch: PendingFile[],
): Promise<{ matched: number; errors: number; log: Array<{ name: string; status: string; error?: string }> }> {
  let matched = 0;
  let errors = 0;
  const log: Array<{ name: string; status: string; error?: string }> = [];
  let idx = 0;

  const workers = Array.from({ length: CONCURRENCY }, async () => {
    while (idx < batch.length) {
      const i = idx++;
      const r = batch[i];
      try {
        const bytes = await downloadFile(r.id);
        const { ext, ct } = extToContentType(r.name);
        const path = `${r.sku}/drive-${r.id}.${ext}`;
        const { error: upErr } = await admin.storage
          .from("disfraz-fotos")
          .upload(path, bytes, { contentType: ct, upsert: true });
        if (upErr) throw upErr;
        const { data: pub } = admin.storage.from("disfraz-fotos").getPublicUrl(path);
        const { error: insErr } = await admin.from("disfraz_fotos").insert({
          disfraz_id: r.disfrazId,
          url: pub.publicUrl,
          storage_path: path,
          orden: 0,
          es_principal: true,
          origen: "drive",
          drive_file_id: r.id,
          size_bytes: bytes.byteLength,
          uploaded_by: userId,
        });
        if (insErr) throw insErr;
        matched++;
      } catch (e: any) {
        errors++;
        log.push({ name: r.name, status: "error", error: String(e?.message ?? e).slice(0, 300) });
      }
    }
  });
  await Promise.all(workers);
  return { matched, errors, log };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "no_auth" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const userClient = createClient(SUPABASE_URL, SERVICE_ROLE, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) {
      return new Response(JSON.stringify({ error: "unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (!LOVABLE_API_KEY || !GOOGLE_DRIVE_API_KEY) {
      return new Response(JSON.stringify({ error: "drive_not_connected", message: "Falta conectar Google Drive en Lovable." }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE);

    const { data: hasPerm } = await admin.rpc("has_permission", { _user_id: user.id, _module: "inventario", _action: "write" });
    const { data: isAdmin } = await admin.rpc("has_role", { _user_id: user.id, _role: "admin" });
    if (!hasPerm && !isAdmin) {
      return new Response(JSON.stringify({ error: "forbidden" }), { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const body = await req.json();
    const action: "analyze" | "import" | "import_next" = body.action;
    const folderUrls: string[] = body.folderUrls ?? [];
    const jobId: string | undefined = body.jobId;

    // ============= ANALYZE =============
    if (action === "analyze") {
      if (!folderUrls.length) {
        return new Response(JSON.stringify({ error: "no_folders" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { resolved, summary } = await analyzeFolders(admin, folderUrls);
      return new Response(
        JSON.stringify({
          ok: true,
          summary,
          preview: resolved.slice(0, 50).map((r) => ({ name: r.file.name, status: r.status, sku: r.sku })),
          not_found_sample: resolved.filter((r) => r.status === "not_found").slice(0, 200).map((r) => r.file.name),
          ambiguous_sample: resolved.filter((r) => r.status === "ambiguous").slice(0, 200).map((r) => r.file.name),
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // ============= IMPORT (primer lote) =============
    if (action === "import") {
      if (!jobId) {
        return new Response(JSON.stringify({ error: "missing_job_id" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      if (!folderUrls.length) {
        return new Response(JSON.stringify({ error: "no_folders" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const { resolved, summary } = await analyzeFolders(admin, folderUrls);
      const pending: PendingFile[] = resolved
        .filter((r) => r.status === "match")
        .map((r) => ({ id: r.file.id, name: r.file.name, disfrazId: r.disfrazId!, sku: r.sku! }));

      await admin.from("drive_sync_jobs").update({
        status: pending.length === 0 ? "done" : "running",
        total: resolved.length,
        processed: 0,
        matched: 0,
        errors: 0,
        skipped_ambiguous: summary.ambiguous,
        skipped_has_photo: summary.has_photo,
        not_found: summary.not_found,
        pending_files: pending,
        log: [],
        finished_at: pending.length === 0 ? new Date().toISOString() : null,
      }).eq("id", jobId);

      return new Response(JSON.stringify({
        ok: true,
        jobId,
        summary,
        to_import: pending.length,
        done: pending.length === 0,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // ============= IMPORT NEXT (siguiente lote) =============
    if (action === "import_next") {
      if (!jobId) {
        return new Response(JSON.stringify({ error: "missing_job_id" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const { data: job, error: jErr } = await admin
        .from("drive_sync_jobs")
        .select("*")
        .eq("id", jobId)
        .maybeSingle();
      if (jErr || !job) {
        return new Response(JSON.stringify({ error: "job_not_found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const pending: PendingFile[] = Array.isArray(job.pending_files) ? job.pending_files as PendingFile[] : [];
      if (pending.length === 0) {
        await admin.from("drive_sync_jobs").update({
          status: "done",
          finished_at: new Date().toISOString(),
        }).eq("id", jobId);
        return new Response(JSON.stringify({ ok: true, done: true, remaining: 0 }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const batch = pending.slice(0, BATCH_SIZE);
      const rest = pending.slice(batch.length);

      const { matched, errors, log } = await processBatch(admin, user.id, batch);

      const newProcessed = (job.processed ?? 0) + batch.length;
      const newMatched = (job.matched ?? 0) + matched;
      const newErrors = (job.errors ?? 0) + errors;
      const prevLog: any[] = Array.isArray(job.log) ? job.log : [];
      const newLog = prevLog.concat(log).slice(-200);
      const done = rest.length === 0;

      await admin.from("drive_sync_jobs").update({
        status: done ? (newErrors > 0 && newMatched === 0 ? "failed" : "done") : "running",
        processed: newProcessed,
        matched: newMatched,
        errors: newErrors,
        pending_files: rest,
        log: newLog,
        finished_at: done ? new Date().toISOString() : null,
      }).eq("id", jobId);

      return new Response(JSON.stringify({
        ok: true,
        done,
        remaining: rest.length,
        batch_processed: batch.length,
        batch_matched: matched,
        batch_errors: errors,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    return new Response(JSON.stringify({ error: "invalid_action" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (e: any) {
    console.error("drive-sync-fotos error", e);
    return new Response(JSON.stringify({ error: "server_error", message: String(e?.message ?? e) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
