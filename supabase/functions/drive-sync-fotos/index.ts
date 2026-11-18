// @ts-nocheck -- tipos heredados de supabase-js; comportamiento sin cambios.
// Edge function: sincroniza fotos desde carpetas de Google Drive a disfraz_fotos.
// Procesa por lotes pequeños y reanudables para no exceder el límite de CPU del runtime.
// Matching: exacto por SKU > nombre normalizado exacto > fuzzy con score.
//   - score alto + único top => match automático
//   - score medio => va a review_items para que el usuario confirme manualmente
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders } from "npm:@supabase/supabase-js@2/cors";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_ROLE = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
const GOOGLE_DRIVE_API_KEY = Deno.env.get("GOOGLE_DRIVE_API_KEY");
const DRIVE_GATEWAY = "https://connector-gateway.lovable.dev/google_drive/drive/v3";

const BATCH_SIZE = 20;
const CONCURRENCY = 3;
const AUTO_MATCH_MIN_SCORE = 0.85;          // top vs second
const AUTO_MATCH_MIN_SCORE_UNIQUE = 0.70;   // único candidato
const REVIEW_MIN_SCORE = 0.50;
const MAX_CANDIDATES = 5;
const SIZE_MISMATCH_PENALTY = -0.30;
const SIZE_MATCH_BONUS = 0.10;

type DriveFile = { id: string; name: string; mimeType: string };
type PendingFile = { id: string; name: string; disfrazId: string; sku: string };
type Candidate = { disfrazId: string; sku: string; nombre: string; score: number };
type ReviewItem = { fileId: string; fileName: string; candidates: Candidate[] };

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

// Detecta si el nombre del archivo tiene un sufijo CLARO de duplicado:
//   - Número entre paréntesis/corchetes: "JEDY (2).jpg", "JEDY [3].png"
//   - Lista de números separados por comas o "y": "JEDY 1, 2 y 3.jpg"
// Un número solo al final ("JEDY 8.jpg") NO es sufijo de duplicado: puede ser
// parte legítima del nombre (caso disfraces "JEDY 1".."JEDY 8").
function hasNumericDuplicateSuffix(rawName: string): boolean {
  const base = stripExt(rawName);
  if (/[\(\[]\s*\d+\s*[\)\]]\s*$/.test(base)) return true;
  if (/\d+\s*(,\s*\d+\s*)+(y\s*\d+\s*)?$/i.test(base)) return true;
  if (/\d+\s+y\s+\d+\s*$/i.test(base)) return true;
  return false;
}

// Normalización fuerte para fuzzy: minúsculas, sin tildes, sin paréntesis ni
// puntuación. SOLO se elimina el sufijo numérico cuando es claramente una lista
// de duplicados (con comas o "y"). Un número suelto al final SE CONSERVA porque
// puede ser parte del nombre real del disfraz (ej. "JEDY 8").
function normalizeStrong(s: string): string {
  let x = stripExt(s).toLowerCase();
  x = x.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
  x = x.replace(/\[[^\]]*\]/g, " ").replace(/\([^)]*\)/g, " ");
  x = x.replace(/[\s,]+\d+\s*(,\s*\d+\s*)+(y\s*\d+\s*)?$/i, " ");
  x = x.replace(/[\s,]+\d+\s+y\s+\d+\s*$/i, " ");
  x = x.replace(/[._\-,;:!¡¿?"'`/\\|]+/g, " ");
  x = x.replace(/\s+/g, " ").trim();
  return x;
}

const SIZE_TOKENS = new Set([
  "xs","s","m","l","xl","xxl",
  "0","2","4","6","8","10","12","14","16","18",
]);
const STOP_TOKENS = new Set([
  "talla","de","del","la","el","con","sin","y","o","para","en","un","una",
  "the","of",
]);

function tokenize(normalized: string): string[] {
  return normalized.split(" ").filter((t) => t && !STOP_TOKENS.has(t));
}

function sizeTokensIn(tokens: string[]): Set<string> {
  return new Set(tokens.filter((t) => SIZE_TOKENS.has(t)));
}

function scoreMatch(
  fileNorm: string, fileToks: string[], fileSizes: Set<string>,
  disfrazNorm: string, disfrazToks: string[], disfrazSizes: Set<string>,
): number {
  if (!fileToks.length || !disfrazToks.length) return 0;
  const a = new Set(fileToks);
  const b = new Set(disfrazToks);
  let inter = 0;
  for (const t of a) if (b.has(t)) inter++;
  const union = a.size + b.size - inter;
  let score = union > 0 ? inter / union : 0;
  if (fileSizes.size && disfrazSizes.size) {
    let sizeMatch = false;
    for (const s of fileSizes) if (disfrazSizes.has(s)) { sizeMatch = true; break; }
    if (sizeMatch) score += SIZE_MATCH_BONUS;
    else return 0; // STRICT: si archivo trae talla explícita y no coincide, descarta.
  } else if (fileSizes.size && !disfrazSizes.size) {
    // archivo tiene talla pero el disfraz no la tiene registrada → descarta (estricto)
    return 0;
  }
  if (disfrazNorm.length >= 4 && fileNorm.includes(disfrazNorm)) score += 0.10;
  else if (fileNorm.length >= 4 && disfrazNorm.includes(fileNorm)) score += 0.05;
  return Math.max(0, Math.min(1, score));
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
  status: "match" | "ambiguous" | "has_photo" | "needs_review" | "not_found";
  // Para "match": puede tener 1..N disfraces destino (replicas del mismo modelo
  // sin foto reciben la misma imagen). Para "has_photo": el primer hit informativo.
  matches?: Array<{ disfrazId: string; sku: string }>;
  disfrazId?: string;
  sku?: string;
  candidates?: Candidate[];
  // Calidad del match: 1=SKU explícito, 2=nombre+talla exacto, 3=solo nombre, 4=fuzzy.
  // Se usa en el dedup para preferir el match más específico cuando varios archivos
  // apuntan al mismo disfraz.
  matchQuality?: 1 | 2 | 3 | 4;
};

type DisfrazIdx = {
  id: string; sku: string; nombre: string; talla: string | null;
  norm: string; toks: string[]; sizes: Set<string>;
};

// Key compartida entre "modelo": misma nombre+talla normalizados (sin tildes / puntuación).
function modelKey(nombre: string | null | undefined, talla: string | null | undefined): string {
  return normalizeStrong(`${nombre ?? ""} ${talla ?? ""}`);
}

async function loadDisfracesIndex(admin: ReturnType<typeof createClient>) {
  // Paginado: el Data API devuelve como máximo 1000 filas por consulta.
  const disfraces: any[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error: dErr } = await admin
      .from("disfraces")
      .select("id, sku, nombre, talla, activo")
      .eq("activo", true)
      .order("id")
      .range(off, off + 999);
    if (dErr) throw dErr;
    disfraces.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }

  // byName ahora usa normalizeStrong + incluye talla, para que el lookup directo
  // tolere tildes, paréntesis y puntuación.
  const byName = new Map<string, { id: string; sku: string }[]>();
  // byNombreOnly: agrupa por nombre normalizado SIN talla — permite que un archivo
  // "Shera.png" se asigne a todas las réplicas SHERA sin importar su talla.
  const byNombreOnly = new Map<string, { id: string; sku: string }[]>();
  const bySku = new Map<string, { id: string; sku: string }>();
  const all: DisfrazIdx[] = [];
  for (const d of (disfraces ?? []) as any[]) {
    const key = modelKey(d.nombre, d.talla);
    if (key) {
      const arr = byName.get(key) ?? [];
      arr.push({ id: d.id, sku: d.sku });
      byName.set(key, arr);
    }
    const nameKey = normalizeStrong(d.nombre ?? "");
    if (nameKey) {
      const arr = byNombreOnly.get(nameKey) ?? [];
      arr.push({ id: d.id, sku: d.sku });
      byNombreOnly.set(nameKey, arr);
    }
    if (d.sku) bySku.set(d.sku.toUpperCase(), { id: d.id, sku: d.sku });
    const norm = key;
    const toks = tokenize(norm);
    all.push({
      id: d.id, sku: d.sku, nombre: d.nombre, talla: d.talla,
      norm, toks, sizes: sizeTokensIn(toks),
    });
  }

  const fotos: any[] = [];
  for (let off = 0; ; off += 1000) {
    const { data, error: fErr } = await admin
      .from("disfraz_fotos").select("id, disfraz_id").order("id").range(off, off + 999);
    if (fErr) throw fErr;
    fotos.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  const hasPhoto = new Set<string>(((fotos ?? []) as any[]).map((f) => f.disfraz_id));

  // Mapa modelo → lista de disfraces, para resolver empates entre réplicas.
  const byModel = new Map<string, Array<{ id: string; sku: string }>>();
  for (const d of all) {
    const k = d.norm;
    const arr = byModel.get(k) ?? [];
    arr.push({ id: d.id, sku: d.sku });
    byModel.set(k, arr);
  }

  return { all, byName, byNombreOnly, bySku, hasPhoto, byModel };
}


type Idx = Awaited<ReturnType<typeof loadDisfracesIndex>>;

// Dado un conjunto de hits que comparten el mismo modelo (mismo nombre+talla),
// devuelve los que aún no tienen foto. Si todos tienen, devuelve [].
function pickUnphotographed(hits: Array<{ id: string; sku: string }>, idx: Idx) {
  return hits.filter((h) => !idx.hasPhoto.has(h.id));
}

function resolveOne(f: DriveFile, idx: Idx): Resolved {
  const raw = stripExt(f.name);

  // 1) SKU explícito en el nombre  → calidad 1
  const skuMatch = raw.match(/\[(DJ-\d{4,6})\]/i);
  if (skuMatch) {
    const hit = idx.bySku.get(skuMatch[1].toUpperCase());
    if (!hit) return { file: f, status: "not_found" };
    if (idx.hasPhoto.has(hit.id)) return { file: f, status: "has_photo", disfrazId: hit.id, sku: hit.sku };
    return { file: f, status: "match", disfrazId: hit.id, sku: hit.sku, matches: [hit], matchQuality: 1 };
  }
  const skuOnly = raw.toUpperCase().match(/^DJ-\d{4,6}$/);
  if (skuOnly) {
    const hit = idx.bySku.get(skuOnly[0]);
    if (!hit) return { file: f, status: "not_found" };
    if (idx.hasPhoto.has(hit.id)) return { file: f, status: "has_photo", disfrazId: hit.id, sku: hit.sku };
    return { file: f, status: "match", disfrazId: hit.id, sku: hit.sku, matches: [hit], matchQuality: 1 };
  }

  // 2) Lookup directo por nombre normalizado fuerte (con talla)  → calidad 2
  const fileKey = normalizeStrong(raw.replace(/\[.*?\]/g, ""));
  const exactHits = idx.byName.get(fileKey) ?? [];
  if (exactHits.length >= 1) {
    const unphoto = pickUnphotographed(exactHits, idx);
    if (unphoto.length === 0) {
      return { file: f, status: "has_photo", disfrazId: exactHits[0].id, sku: exactHits[0].sku };
    }
    return {
      file: f, status: "match",
      disfrazId: unphoto[0].id, sku: unphoto[0].sku,
      matches: unphoto, matchQuality: 2,
    };
  }

  // 2.b) Nombre exacto SIN talla  → calidad 3
  const fileToksForSize = tokenize(fileKey);
  const fileHasSize = sizeTokensIn(fileToksForSize).size > 0;
  if (!fileHasSize) {
    const nameHits = idx.byNombreOnly.get(fileKey) ?? [];
    if (nameHits.length >= 1) {
      const unphoto = pickUnphotographed(nameHits, idx);
      if (unphoto.length === 0) {
        return { file: f, status: "has_photo", disfrazId: nameHits[0].id, sku: nameHits[0].sku };
      }
      return {
        file: f, status: "match",
        disfrazId: unphoto[0].id, sku: unphoto[0].sku,
        matches: unphoto, matchQuality: 3,
      };
    }
  }

  // 3) Fuzzy scoring  → calidad 4
  const fileNorm = fileKey;
  const fileToks = tokenize(fileNorm);
  if (fileToks.length === 0) return { file: f, status: "not_found" };
  const fileSizes = sizeTokensIn(fileToks);

  const scored: Candidate[] = [];
  for (const d of idx.all) {
    const s = scoreMatch(fileNorm, fileToks, fileSizes, d.norm, d.toks, d.sizes);
    if (s >= REVIEW_MIN_SCORE) {
      scored.push({ disfrazId: d.id, sku: d.sku, nombre: d.nombre, score: Math.round(s * 100) / 100 });
    }
  }
  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return { file: f, status: "not_found" };

  const top = scored[0];
  const second = scored[1];

  const topTied = scored.filter((c) => Math.abs(c.score - top.score) < 0.001);
  const topDisfraces = topTied.map((c) => idx.all.find((x) => x.id === c.disfrazId)!);
  const sameModel = topDisfraces.every((d) => d.norm === topDisfraces[0].norm);

  if (sameModel && top.score >= AUTO_MATCH_MIN_SCORE_UNIQUE) {
    const unphoto = pickUnphotographed(
      topTied.map((c) => ({ id: c.disfrazId, sku: c.sku })),
      idx,
    );
    if (unphoto.length === 0) {
      return { file: f, status: "has_photo", disfrazId: top.disfrazId, sku: top.sku };
    }
    return {
      file: f, status: "match",
      disfrazId: unphoto[0].id, sku: unphoto[0].sku,
      matches: unphoto, matchQuality: 4,
    };
  }

  if (top.score >= AUTO_MATCH_MIN_SCORE && (!second || top.score - second.score >= 0.15)) {
    if (idx.hasPhoto.has(top.disfrazId)) return { file: f, status: "has_photo", disfrazId: top.disfrazId, sku: top.sku };
    return { file: f, status: "match", disfrazId: top.disfrazId, sku: top.sku, matches: [{ id: top.disfrazId, sku: top.sku }], matchQuality: 4 };
  }

  if (scored.length === 1 && top.score >= AUTO_MATCH_MIN_SCORE_UNIQUE) {
    if (idx.hasPhoto.has(top.disfrazId)) return { file: f, status: "has_photo", disfrazId: top.disfrazId, sku: top.sku };
    return { file: f, status: "match", disfrazId: top.disfrazId, sku: top.sku, matches: [{ id: top.disfrazId, sku: top.sku }], matchQuality: 4 };
  }

  const usable = scored.filter((c) => !idx.hasPhoto.has(c.disfrazId)).slice(0, MAX_CANDIDATES);
  if (usable.length === 0) return { file: f, status: "has_photo", disfrazId: top.disfrazId, sku: top.sku };
  if (usable.length === 1 && usable[0].score >= AUTO_MATCH_MIN_SCORE_UNIQUE) {
    return { file: f, status: "match", disfrazId: usable[0].disfrazId, sku: usable[0].sku, matches: [{ id: usable[0].disfrazId, sku: usable[0].sku }], matchQuality: 4 };
  }
  return { file: f, status: "needs_review", candidates: usable };
}



async function analyzeFolders(
  admin: ReturnType<typeof createClient>,
  folderUrls: string[],
): Promise<{ resolved: Resolved[]; summary: any; duplicates: Array<{ disfrazId: string; sku: string; kept: string; discarded: string[] }> }> {
  const folderIds = folderUrls.map(extractFolderId).filter((x): x is string => !!x);
  const allFiles: DriveFile[] = [];
  for (const fid of folderIds) {
    const files = await listFolderImages(fid);
    allFiles.push(...files);
  }
  const idx = await loadDisfracesIndex(admin);
  const resolved = allFiles.map((f) => resolveOne(f, idx));

  // POST-DEDUP: agrupa todas las asignaciones por disfrazId y deja UNA sola foto
  // por disfraz. Prioridad: archivo SIN sufijo numérico > nombre más corto.
  // Las demás se descartan y se reportan como duplicados.
  type Assign = { resolvedIdx: number; matchIdx: number; fileName: string; secondary: boolean; quality: number };
  const byDisfraz = new Map<string, Assign[]>();
  resolved.forEach((r, ri) => {
    if (r.status !== "match" || !r.matches) return;
    r.matches.forEach((m, mi) => {
      const arr = byDisfraz.get(m.id) ?? [];
      arr.push({
        resolvedIdx: ri, matchIdx: mi, fileName: r.file.name,
        secondary: hasNumericDuplicateSuffix(r.file.name),
        quality: r.matchQuality ?? 4,
      });
      byDisfraz.set(m.id, arr);
    });
  });

  const duplicates: Array<{ disfrazId: string; sku: string; kept: string; discarded: string[] }> = [];
  const keepSet = new Set<string>(); // key = `${resolvedIdx}:${matchIdx}`

  for (const [disfrazId, assigns] of byDisfraz.entries()) {
    assigns.sort((a, b) => {
      // 1) Mejor calidad de match (1=SKU, 2=nombre+talla, 3=solo nombre, 4=fuzzy)
      if (a.quality !== b.quality) return a.quality - b.quality;
      // 2) Archivo no marcado como duplicado (sin sufijo "(2)" o lista "1,2 y 3")
      if (a.secondary !== b.secondary) return a.secondary ? 1 : -1;
      // 3) Nombre de archivo más corto
      return a.fileName.length - b.fileName.length;
    });
    const winner = assigns[0];
    keepSet.add(`${winner.resolvedIdx}:${winner.matchIdx}`);
    if (assigns.length > 1) {
      const sku = resolved[winner.resolvedIdx].matches![winner.matchIdx].sku;
      duplicates.push({
        disfrazId, sku,
        kept: winner.fileName,
        discarded: assigns.slice(1).map((a) => a.fileName),
      });
    }
  }

  // Reconstruir matches[] de cada Resolved filtrando los que NO quedaron como ganadores.
  resolved.forEach((r, ri) => {
    if (r.status !== "match" || !r.matches) return;
    const kept = r.matches.filter((_m, mi) => keepSet.has(`${ri}:${mi}`));
    if (kept.length === 0) {
      // todos sus matches fueron descartados por duplicidad → marca el archivo como "has_photo"
      // (otro archivo se quedó con ese disfraz)
      r.status = "has_photo";
      r.matches = undefined;
    } else {
      r.matches = kept;
      r.disfrazId = kept[0].id;
      r.sku = kept[0].sku;
    }
  });

  const summary = {
    total: resolved.length,
    to_import: resolved
      .filter((r) => r.status === "match")
      .reduce((acc, r) => acc + (r.matches?.length ?? 1), 0),
    needs_review: resolved.filter((r) => r.status === "needs_review").length,
    ambiguous: resolved.filter((r) => r.status === "ambiguous").length,
    has_photo: resolved.filter((r) => r.status === "has_photo").length,
    not_found: resolved.filter((r) => r.status === "not_found").length,
    duplicates: duplicates.length,
  };
  return { resolved, summary, duplicates };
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
        // RUNTIME GUARD: si el disfraz ya tiene foto en BD, salta sin descargar.
        const { data: existing } = await admin
          .from("disfraz_fotos")
          .select("id")
          .eq("disfraz_id", r.disfrazId)
          .limit(1);
        if (existing && existing.length > 0) {
          log.push({ name: r.name, status: "skipped_already_has_photo" });
          continue;
        }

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

async function uploadSingle(
  admin: ReturnType<typeof createClient>,
  userId: string,
  file: { id: string; name: string; disfrazId: string; sku: string },
) {
  // RUNTIME GUARD
  const { data: existing } = await admin
    .from("disfraz_fotos")
    .select("id")
    .eq("disfraz_id", file.disfrazId)
    .limit(1);
  if (existing && existing.length > 0) {
    throw new Error("El disfraz ya tiene una foto registrada.");
  }
  const bytes = await downloadFile(file.id);
  const { ext, ct } = extToContentType(file.name);
  const path = `${file.sku}/drive-${file.id}.${ext}`;
  const { error: upErr } = await admin.storage
    .from("disfraz-fotos")
    .upload(path, bytes, { contentType: ct, upsert: true });
  if (upErr) throw upErr;
  const { data: pub } = admin.storage.from("disfraz-fotos").getPublicUrl(path);
  const { error: insErr } = await admin.from("disfraz_fotos").insert({
    disfraz_id: file.disfrazId,
    url: pub.publicUrl,
    storage_path: path,
    orden: 0,
    es_principal: true,
    origen: "drive",
    drive_file_id: file.id,
    size_bytes: bytes.byteLength,
    uploaded_by: userId,
  });
  if (insErr) throw insErr;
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
    const action: string = body.action;
    const folderUrls: string[] = body.folderUrls ?? [];
    const jobId: string | undefined = body.jobId;

    if (action === "analyze") {
      if (!folderUrls.length) {
        return new Response(JSON.stringify({ error: "no_folders" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { resolved, summary, duplicates } = await analyzeFolders(admin, folderUrls);
      return new Response(
        JSON.stringify({
          ok: true,
          summary,
          preview: resolved.slice(0, 50).map((r) => ({ name: r.file.name, status: r.status, sku: r.sku })),
          not_found_sample: resolved.filter((r) => r.status === "not_found").slice(0, 500).map((r) => r.file.name),
          ambiguous_sample: resolved.filter((r) => r.status === "ambiguous").slice(0, 200).map((r) => r.file.name),
          duplicates_sample: duplicates.slice(0, 200),
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "import") {
      if (!jobId) return new Response(JSON.stringify({ error: "missing_job_id" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      if (!folderUrls.length) return new Response(JSON.stringify({ error: "no_folders" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const { resolved, summary } = await analyzeFolders(admin, folderUrls);
      // Aplanar matches[]: una réplica del modelo = un PendingFile (mismo drive id, distinto disfraz/sku)
      const pending: PendingFile[] = [];
      for (const r of resolved) {
        if (r.status !== "match") continue;
        const targets = r.matches && r.matches.length > 0
          ? r.matches
          : [{ id: r.disfrazId!, sku: r.sku! }];
        for (const t of targets) {
          pending.push({ id: r.file.id, name: r.file.name, disfrazId: t.id, sku: t.sku });
        }
      }
      const reviewItems: ReviewItem[] = resolved
        .filter((r) => r.status === "needs_review")
        .map((r) => ({ fileId: r.file.id, fileName: r.file.name, candidates: r.candidates! }));
      const notFoundLog = resolved.filter((r) => r.status === "not_found")
        .map((r) => ({ name: r.file.name, status: "not_found" as const }));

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
        review_items: reviewItems,
        log: notFoundLog.slice(0, 500),
        finished_at: pending.length === 0 ? new Date().toISOString() : null,
      }).eq("id", jobId);

      return new Response(JSON.stringify({
        ok: true, jobId, summary,
        to_import: pending.length,
        needs_review: reviewItems.length,
        done: pending.length === 0,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (action === "import_next") {
      if (!jobId) return new Response(JSON.stringify({ error: "missing_job_id" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const { data: job, error: jErr } = await admin
        .from("drive_sync_jobs").select("*").eq("id", jobId).maybeSingle();
      if (jErr || !job) return new Response(JSON.stringify({ error: "job_not_found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const pending: PendingFile[] = Array.isArray(job.pending_files) ? job.pending_files as PendingFile[] : [];
      if (pending.length === 0) {
        await admin.from("drive_sync_jobs").update({
          status: "done", finished_at: new Date().toISOString(),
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
      const newLog = prevLog.concat(log).slice(-500);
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
        ok: true, done, remaining: rest.length,
        batch_processed: batch.length, batch_matched: matched, batch_errors: errors,
      }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    if (action === "resolve_review") {
      const fileId: string = body.fileId;
      const disfrazId: string = body.disfrazId;
      if (!jobId || !fileId || !disfrazId) {
        return new Response(JSON.stringify({ error: "missing_params" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: job } = await admin.from("drive_sync_jobs").select("*").eq("id", jobId).maybeSingle();
      if (!job) return new Response(JSON.stringify({ error: "job_not_found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const reviewItems: ReviewItem[] = Array.isArray(job.review_items) ? job.review_items as ReviewItem[] : [];
      const item = reviewItems.find((r) => r.fileId === fileId);
      if (!item) return new Response(JSON.stringify({ error: "review_item_not_found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      const cand = item.candidates.find((c) => c.disfrazId === disfrazId);
      if (!cand) return new Response(JSON.stringify({ error: "candidate_not_found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      try {
        await uploadSingle(admin, user.id, { id: fileId, name: item.fileName, disfrazId, sku: cand.sku });
      } catch (e: any) {
        return new Response(JSON.stringify({ error: "upload_failed", message: String(e?.message ?? e) }), { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }

      const newReview = reviewItems.filter((r) => r.fileId !== fileId);
      await admin.from("drive_sync_jobs").update({
        review_items: newReview,
        matched: (job.matched ?? 0) + 1,
      }).eq("id", jobId);

      return new Response(JSON.stringify({ ok: true, remaining_review: newReview.length }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "discard_review") {
      const fileId: string = body.fileId;
      if (!jobId || !fileId) {
        return new Response(JSON.stringify({ error: "missing_params" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      }
      const { data: job } = await admin.from("drive_sync_jobs").select("review_items").eq("id", jobId).maybeSingle();
      if (!job) return new Response(JSON.stringify({ error: "job_not_found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      const reviewItems: ReviewItem[] = Array.isArray(job.review_items) ? job.review_items as ReviewItem[] : [];
      const newReview = reviewItems.filter((r) => r.fileId !== fileId);
      await admin.from("drive_sync_jobs").update({ review_items: newReview }).eq("id", jobId);
      return new Response(JSON.stringify({ ok: true, remaining_review: newReview.length }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "rescan_not_found") {
      if (!jobId) return new Response(JSON.stringify({ error: "missing_job_id" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
      const { data: job } = await admin.from("drive_sync_jobs").select("folder_urls").eq("id", jobId).maybeSingle();
      if (!job) return new Response(JSON.stringify({ error: "job_not_found" }), { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const urls: string[] = (job.folder_urls as any) ?? [];
      if (!urls.length) return new Response(JSON.stringify({ error: "no_folders" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });

      const { resolved, summary } = await analyzeFolders(admin, urls);
      const reviewItems: ReviewItem[] = resolved
        .filter((r) => r.status === "needs_review")
        .map((r) => ({ fileId: r.file.id, fileName: r.file.name, candidates: r.candidates! }));
      const notFoundLog = resolved.filter((r) => r.status === "not_found")
        .map((r) => ({ name: r.file.name, status: "not_found" as const }));

      await admin.from("drive_sync_jobs").update({
        review_items: reviewItems,
        not_found: summary.not_found,
        skipped_has_photo: summary.has_photo,
        skipped_ambiguous: summary.ambiguous,
        log: notFoundLog.slice(0, 500),
      }).eq("id", jobId);

      return new Response(JSON.stringify({ ok: true, summary, needs_review: reviewItems.length }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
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
