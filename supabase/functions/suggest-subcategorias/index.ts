// deno-lint-ignore-file no-explicit-any
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");

const CACHE_TTL_DAYS = 30;

function normalize(s: string): string {
  return (s || "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function tokens(s: string): string[] {
  return normalize(s).split(" ").filter((t) => t.length >= 3);
}

async function sha256(str: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(str));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, "0")).join("");
}

function diceCoefficient(a: string, b: string): number {
  if (a === b) return 1;
  if (a.length < 2 || b.length < 2) return 0;
  const bigrams = (s: string) => {
    const out = new Map<string, number>();
    for (let i = 0; i < s.length - 1; i++) {
      const bg = s.slice(i, i + 2);
      out.set(bg, (out.get(bg) ?? 0) + 1);
    }
    return out;
  };
  const A = bigrams(a);
  const B = bigrams(b);
  let inter = 0;
  let total = 0;
  for (const [k, v] of A) {
    total += v;
    if (B.has(k)) inter += Math.min(v, B.get(k)!);
  }
  for (const v of B.values()) total += v;
  return total === 0 ? 0 : (2 * inter) / total;
}

interface ScoredSuggestion {
  valor: string;
  score: number;
  fuente: "heuristica" | "ia" | "ambas";
  razon?: string;
}

async function heuristicSuggest(
  supa: any,
  nombreNorm: string,
  tokensNombre: string[],
  tipo: string,
  whitelist: string[],
  keywords: Array<{ valor: string; keyword: string; peso: number }>,
): Promise<Map<string, number>> {
  const scores = new Map<string, number>();

  // 1. Keyword hits from taxonomia_keywords
  for (const kw of keywords) {
    if (!whitelist.includes(kw.valor)) continue;
    const k = normalize(kw.keyword);
    if (!k) continue;
    if (nombreNorm.includes(k)) {
      scores.set(kw.valor, (scores.get(kw.valor) ?? 0) + 3 * (kw.peso || 1));
    }
  }

  // 2. Match by subcategoria name itself
  for (const valor of whitelist) {
    const vn = normalize(valor);
    if (!vn) continue;
    if (nombreNorm.includes(vn)) {
      scores.set(valor, (scores.get(valor) ?? 0) + 2);
    } else {
      // Token overlap
      const vTokens = tokens(valor);
      let overlap = 0;
      for (const t of tokensNombre) {
        if (vTokens.includes(t)) overlap++;
      }
      if (overlap > 0) {
        scores.set(valor, (scores.get(valor) ?? 0) + overlap);
      } else {
        // Fuzzy
        const d = diceCoefficient(nombreNorm, vn);
        if (d > 0.4) scores.set(valor, (scores.get(valor) ?? 0) + d);
      }
    }
  }

  // 3. Historical boost: subcategorías frecuentes en nombres similares
  if (tokensNombre.length > 0) {
    const firstTok = tokensNombre[0];
    const { data: hist } = await supa
      .from("disfraces")
      .select("subcategorias")
      .ilike("nombre", `%${firstTok}%`)
      .eq("activo", true)
      .limit(100);
    if (hist) {
      const counts = new Map<string, number>();
      for (const row of hist) {
        for (const sc of (row.subcategorias ?? [])) {
          if (whitelist.includes(sc)) counts.set(sc, (counts.get(sc) ?? 0) + 1);
        }
      }
      for (const [valor, c] of counts) {
        scores.set(valor, (scores.get(valor) ?? 0) + Math.min(c * 0.5, 3));
      }
    }
  }

  // 4. Feedback boost: subcategorías aceptadas en nombres similares
  if (tokensNombre.length > 0) {
    const { data: fb } = await supa
      .from("subcategoria_suggestions_feedback")
      .select("aceptadas")
      .ilike("nombre", `%${tokensNombre[0]}%`)
      .limit(50);
    if (fb) {
      for (const row of fb) {
        for (const a of (row.aceptadas ?? [])) {
          if (whitelist.includes(a)) {
            scores.set(a, (scores.get(a) ?? 0) + 0.8);
          }
        }
      }
    }
  }

  return scores;
}

async function callAI(nombre: string, categoriaLabel: string, whitelist: string[]): Promise<Array<{ valor: string; razon?: string }>> {
  if (!LOVABLE_API_KEY) return [];
  const prompt = `Eres un experto clasificador de disfraces. Recibirás el NOMBRE de un disfraz y debes elegir entre 1 y 4 SUBCATEGORÍAS de la siguiente lista EXACTA (no inventes valores nuevos, copia tal cual):

CATEGORÍA: ${categoriaLabel}
SUBCATEGORÍAS PERMITIDAS:
${whitelist.map((v) => `- ${v}`).join("\n")}

NOMBRE DEL DISFRAZ: ${nombre}

Devuelve ÚNICAMENTE JSON válido con esta forma:
{"sugerencias":[{"valor":"<una de la lista exacta>","razon":"<breve>"}]}`;

  try {
    const r = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${LOVABLE_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash",
        messages: [
          { role: "system", content: "Devuelves solo JSON válido. Nunca inventes valores fuera del catálogo." },
          { role: "user", content: prompt },
        ],
        response_format: { type: "json_object" },
      }),
    });
    if (!r.ok) {
      console.error("AI gateway error", r.status, await r.text());
      return [];
    }
    const data = await r.json();
    const content = data.choices?.[0]?.message?.content ?? "{}";
    const parsed = JSON.parse(content);
    const arr = Array.isArray(parsed?.sugerencias) ? parsed.sugerencias : [];
    const set = new Set(whitelist);
    return arr
      .filter((x: any) => x && typeof x.valor === "string" && set.has(x.valor))
      .slice(0, 4)
      .map((x: any) => ({ valor: x.valor, razon: x.razon }));
  } catch (e) {
    console.error("callAI failed", e);
    return [];
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
  try {
    // Require authenticated user (prevents AI cost abuse and data exposure)
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const userClient = createClient(SUPABASE_URL, anonKey, { global: { headers: { Authorization: authHeader } }, auth: { persistSession: false } });
    const { data: claimsData, error: claimsErr } = await userClient.auth.getClaims(authHeader.replace("Bearer ", ""));
    if (claimsErr || !claimsData?.claims?.sub) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    const { nombre, categoria, force_ai } = await req.json();
    if (!nombre || !categoria) {
      return new Response(JSON.stringify({ error: "nombre y categoria son requeridos" }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }
    if (typeof nombre !== "string" || nombre.trim().length < 3) {
      return new Response(JSON.stringify({ sugerencias: [] }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    const tipo = categoria === "vestuario" ? "subcategoria_vestuario" : "subcategoria_muneco";
    const supa = createClient(SUPABASE_URL, SERVICE_KEY, { auth: { persistSession: false } });

    // Load whitelist from taxonomias
    const { data: taxRows, error: taxErr } = await supa
      .from("taxonomias")
      .select("valor")
      .eq("tipo", tipo)
      .eq("activo", true);
    if (taxErr) throw taxErr;
    const whitelist = (taxRows ?? []).map((r: any) => r.valor).filter(Boolean);
    if (whitelist.length === 0) {
      return new Response(JSON.stringify({ sugerencias: [] }), { headers: { ...corsHeaders, "Content-Type": "application/json" } });
    }

    // Load keywords
    const { data: kwRows } = await supa
      .from("taxonomia_keywords")
      .select("valor, keyword, peso")
      .eq("tipo", tipo);
    const keywords = kwRows ?? [];

    const nombreNorm = normalize(nombre);
    const tokensNombre = tokens(nombre);

    // Heuristic scoring
    const heuScores = await heuristicSuggest(supa, nombreNorm, tokensNombre, tipo, whitelist, keywords);

    // Decide whether to call AI
    const topHeu = Math.max(0, ...Array.from(heuScores.values()));
    const lowConfidence = topHeu < 2;
    const shouldAI = force_ai === true || lowConfidence;

    let aiResults: Array<{ valor: string; razon?: string }> = [];
    if (shouldAI && LOVABLE_API_KEY) {
      const hash = await sha256(`${tipo}|${nombreNorm}`);
      // Try cache
      const { data: cached } = await supa
        .from("subcategoria_suggestions_cache")
        .select("payload, created_at")
        .eq("hash", hash)
        .maybeSingle();
      const fresh = cached && (Date.now() - new Date(cached.created_at).getTime()) < CACHE_TTL_DAYS * 86400_000;
      if (fresh && Array.isArray((cached as any).payload?.sugerencias)) {
        aiResults = (cached as any).payload.sugerencias;
      } else {
        aiResults = await callAI(nombre, categoria, whitelist);
        if (aiResults.length > 0) {
          await supa.from("subcategoria_suggestions_cache").upsert({
            hash,
            categoria: tipo,
            payload: { sugerencias: aiResults },
          });
        }
      }
    }

    // Merge: heuristic + AI
    const merged = new Map<string, ScoredSuggestion>();
    for (const [valor, score] of heuScores) {
      merged.set(valor, { valor, score, fuente: "heuristica" });
    }
    for (let i = 0; i < aiResults.length; i++) {
      const a = aiResults[i];
      const aiScore = 4 - i; // 4, 3, 2, 1
      const existing = merged.get(a.valor);
      if (existing) {
        merged.set(a.valor, {
          valor: a.valor,
          score: existing.score + aiScore + 1,
          fuente: "ambas",
          razon: a.razon,
        });
      } else {
        merged.set(a.valor, { valor: a.valor, score: aiScore, fuente: "ia", razon: a.razon });
      }
    }

    const sorted = Array.from(merged.values())
      .sort((a, b) => b.score - a.score)
      .slice(0, 5);

    const maxScore = sorted[0]?.score ?? 1;
    const out = sorted.map((s) => ({
      valor: s.valor,
      confianza: Math.min(1, s.score / Math.max(maxScore, 4)),
      fuente: s.fuente,
      razon: s.razon,
    }));

    return new Response(JSON.stringify({ sugerencias: out }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("suggest-subcategorias error", e);
    return new Response(JSON.stringify({ error: e?.message ?? "Unknown error" }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
