# Sugerencia inteligente de Subcategorías en Alta de Disfraz

## Objetivo

En el Paso 1 de "Alta de Disfraz", proponer automáticamente las **Subcategorías** correctas en base al **Nombre** ingresado y a la **Categoría / Categoría Vestuario** seleccionada, eligiendo SIEMPRE de la lista oficial ya cargada en taxonomías. El usuario sigue teniendo la última palabra (acepta, edita o ignora la sugerencia).

## Arquitectura de la solución

Combinaremos dos motores complementarios. Esto asegura velocidad, robustez y bajo costo:

### Motor A — Heurístico local (instantáneo, sin red)
- Diccionario de sinónimos/keywords por subcategoría almacenado en la nueva tabla `taxonomia_keywords` (ver abajo) o, en su defecto, derivado del propio nombre de la subcategoría.
- Normalización: minúsculas, sin tildes, sin signos, tokenización por palabras y bigramas.
- Score = `keyword_hits * 3 + substring_match * 2 + fuzzy_match (levenshtein/Dice) * 1`.
- Aprende del histórico: query agregada a `disfraces` (categoría = la seleccionada) que devuelve las subcategorías más usadas para nombres similares (`ILIKE %tokens%`), ponderadas por frecuencia.
- Resultado: top-N subcategorías con score ≥ umbral, **en orden**, todas validadas contra la lista oficial de taxonomías.

### Motor B — IA semántica (Lovable AI Gateway, fallback/respaldo)
- Se invoca sólo cuando el heurístico tiene confianza baja (< umbral) o el usuario pulsa "Sugerir más".
- Edge function `suggest-subcategorias` que recibe `{ nombre, categoria, categoria_vestuario }` y la lista oficial de subcategorías permitidas, llama a `google/gemini-2.5-flash` vía Lovable AI Gateway con un prompt que **obliga** a elegir 1–4 valores **exclusivamente del catálogo enviado** y devuelve JSON `{ sugerencias: [{ valor, confianza, razon }] }`.
- Validación server-side: cualquier valor que no esté en la whitelist se descarta. Sin alucinaciones que escapen del catálogo.
- Caché por hash `(nombre_normalizado + categoria)` en tabla `subcategoria_suggestions_cache` (TTL 30 días) para no pagar dos veces la misma sugerencia.

### Aprendizaje continuo
- Cuando el usuario confirma el alta, se registra en `subcategoria_suggestions_feedback` qué se sugirió y qué se aceptó/descartó. Esto alimenta tanto el ranking heurístico (boost por confirmaciones) como, a futuro, fine-tuning de prompts.

## Cambios de base de datos

Nueva migración con tres tablas auxiliares:

1. `taxonomia_keywords` (opcional, semilla manual desde Catálogos):
   - `taxonomia_id uuid` (FK lógica al valor de taxonomía)
   - `tipo text`, `valor text`, `keyword text`, `peso int default 1`
   - Permite que el equipo enriquezca el motor heurístico sin tocar código.

2. `subcategoria_suggestions_cache`:
   - `hash text PK`, `categoria text`, `payload jsonb`, `created_at timestamptz`.

3. `subcategoria_suggestions_feedback`:
   - `id uuid PK`, `nombre text`, `categoria text`, `sugeridas text[]`, `aceptadas text[]`, `user_id uuid`, `created_at timestamptz`.

Todas con sus `GRANT` correspondientes (`authenticated` lectura, edge function vía `service_role`) y RLS.

## Edge Function

`supabase/functions/suggest-subcategorias/index.ts`:
- Input: `{ nombre, categoria, categoria_vestuario }`.
- Pasos:
  1. Normaliza el nombre.
  2. Carga del catálogo (`taxonomias` filtradas por `tipo = subcategoria_vestuario | subcategoria_muneco`) la whitelist y los `keywords` asociados.
  3. Calcula score heurístico + boost por histórico (`disfraces` y `subcategoria_suggestions_feedback`).
  4. Si confianza top < umbral o `force_ai=true`, consulta caché → si no, llama a Lovable AI Gateway (`google/gemini-2.5-flash`) con prompt estructurado y `response_format: json_schema`.
  5. Filtra contra whitelist, fusiona scores heurístico+IA y devuelve top 5 ordenado.
- Respuesta: `{ sugerencias: [{ valor, confianza, fuente: "heuristica"|"ia"|"ambas", razon? }] }`.

Sin secretos extra: `LOVABLE_API_KEY` ya está disponible en Edge Functions.

## Cambios de Frontend

`src/components/inventory/DisfrazForm.tsx` (Paso 1 — Identificación):

- Nuevo hook `useSubcategoriaSuggestions({ nombre, categoria, categoria_vestuario })`:
  - Debounce de 500 ms sobre `nombre`.
  - Sólo dispara cuando `nombre.length ≥ 4` y hay categoría.
  - Llama primero al heurístico local (síncrono) para mostrar sugerencias inmediatas.
  - En paralelo invoca la Edge Function para refinar; al recibir respuesta, hace merge.
  - Cancelación con `AbortController` si el usuario sigue tipeando.

- UI bajo el `MultiSelect` de Subcategorías:
  - Fila "Sugeridas:" con chips clickeables (las que aún no están seleccionadas). Click → agrega al `form.subcategorias`.
  - Botón "Sugerir con IA" para forzar el Motor B explícitamente.
  - Skeleton/loader sutil mientras llega la respuesta.
  - Si el usuario está en modo edición y ya hay subcategorías, las sugerencias se muestran sólo como "podrías agregar también…".

- Al confirmar el alta (success de `createDisfraz`), se hace `insert` en `subcategoria_suggestions_feedback` con lo sugerido vs lo aceptado.

## UX / reglas de negocio

- Las sugerencias **nunca** auto-llenan el campo; siempre requieren clic del usuario (evita ruido y respeta la decisión humana).
- Máximo 5 chips visibles, ordenadas por confianza.
- Si confianza < 40 %: se muestran en gris con tooltip "baja confianza".
- Respeta la jerarquía: si `categoria = vestuario`, sólo se sugieren `subcategoria_vestuario`; ídem `muñeco`.
- Texto normalizado a UPPERCASE al insertar (consistente con la regla global del proyecto).
- Sin sugerencias si la categoría aún no fue seleccionada (mensaje "Selecciona categoría para ver sugerencias").

## Criterios de aceptación

1. Al escribir "PRINCESA ELSA TALLA M" con categoría "Vestuario", aparecen chips como `DISNEY`, `PRINCESAS`, `FROZEN` (si existen en el catálogo).
2. Las sugerencias **nunca** incluyen valores fuera de las taxonomías oficiales.
3. La primera sugerencia llega en < 200 ms (heurístico); la refinada por IA en < 2 s.
4. La caché evita llamadas IA repetidas para el mismo nombre+categoría dentro de 30 días.
5. El feedback queda registrado para mejorar el ranking en el tiempo.
6. Si el AI Gateway falla o agota cuota, el heurístico sigue dando sugerencias sin romper el flujo.

## Orden de implementación sugerido

1. Migración de las 3 tablas + RLS + GRANT.
2. Edge function `suggest-subcategorias` (con heurístico + IA + caché).
3. Hook `useSubcategoriaSuggestions` y UI de chips en Paso 1.
4. Inserción de feedback al confirmar alta.
5. (Opcional fase 2) UI en Catálogos para gestionar `taxonomia_keywords`.
