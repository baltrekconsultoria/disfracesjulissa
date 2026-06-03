# Plan: Auto-sincronizar lo que claramente coincide

## Problema

De los 53 archivos en "revisión manual", la mayoría **sí coinciden perfectamente** con disfraces del inventario, pero el algoritmo los manda a revisión por dos razones técnicas:

- Hay disfraces que existen **duplicados como unidades físicas distintas** (ej. `BATICHICA CORSET TALLA S` está como DJ-000701 y DJ-000702). Cuando un archivo coincide al 100% con ambos, el sistema no sabe a cuál asignar y los manda a revisión.
- Cuando hay **un único candidato** con coincidencia "buena pero no perfecta" (ej. `Kill bill.png` con score 0.72), el sistema lo manda a revisión en vez de aceptarlo.

El usuario quiere que estos casos se resuelvan automáticamente y **solo lleguen a revisión los que realmente no coinciden** (ej. `Ladybug talla niña 14` vs `LADYBUG TALLA M` — talla distinta, requiere ojo humano).

## Cambios propuestos

### 1. Mejorar el algoritmo de matching (`drive-sync-fotos/index.ts`)

**Regla A — Empate entre unidades del mismo modelo (mismo nombre+talla):**
- Si todos los candidatos top empatados son del **mismo nombre+talla** (= misma foto física aplica a todas las unidades), se asigna **la misma foto a todas las unidades del grupo que aún no tengan foto**.
- Esto resuelve los casos como Batichica/Gatubela donde existen N unidades replicadas del mismo modelo.

**Regla B — Candidato único con score medio-alto:**
- Si después del scoring hay **un único candidato** sin ambigüedad (no hay un "segundo" cercano), bajar el umbral de auto-match de 0.85 → **0.70**.
- Esto resuelve casos como `Kill bill.png` (score 0.72 único) o `Shera.png` (0.55 único, este queda en revisión todavía).

**Regla C — Mejorar la normalización del exact-match:**
- Usar `normalizeStrong` (que quita tildes, paréntesis, puntuación) también en el byName-lookup, no solo en fuzzy. Hoy `normalize` deja tildes y paréntesis y por eso muchos archivos con nombre idéntico caen al fuzzy en vez del match directo.

**Regla D — Penalización fuerte cuando la talla del archivo no aparece en el disfraz:**
- Hoy es ±0.10/-0.15. Subir penalización a **-0.30** cuando el archivo tiene token de talla explícito (`talla 14`, `S`, `M`) que **no aparece** en el disfraz. Esto evita falsos positivos como `Ladybug talla 14` → `LADYBUG TALLA M`.

### 2. Re-ejecutar la sincronización

Después de actualizar la edge function, el usuario aprieta otra vez **Inventario → Sincronizar fotos Drive**. El sync detecta los disfraces sin foto y solo procesa esos (728 archivos pero solo descarga los que falten).

### 3. Resultado esperado

De los ~53 items que hoy van a revisión:
- ~40 se auto-resolverán (empates por unidades duplicadas + candidatos únicos con score 0.70-0.85).
- ~13 quedarán en revisión real (talla distinta, abreviaciones ambiguas, nombres que no existen en inventario).

## Detalles técnicos

Archivos modificados:
- `supabase/functions/drive-sync-fotos/index.ts` — funciones `resolveOne`, `scoreMatch`, `loadDisfracesIndex` (cambiar `byName` para usar `normalizeStrong`).

Constantes nuevas:
- `AUTO_MATCH_MIN_SCORE_UNIQUE = 0.70` (cuando solo hay 1 candidato).
- `AUTO_MATCH_MIN_SCORE = 0.85` (se mantiene cuando hay ambigüedad).
- `SIZE_MISMATCH_PENALTY = -0.30` (sube de -0.15).

No requiere cambios en la base de datos ni en el frontend. La UI de revisión manual (`SyncDriveDialog`) sigue igual para los casos restantes.
