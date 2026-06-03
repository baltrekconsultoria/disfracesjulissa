## Objetivo

Lograr que archivos como `Shera.png`, `Batichica.png`, `Catrina.png` se sincronicen automáticamente cuando el nombre coincide exactamente con el `nombre` de uno o varios disfraces activos, sin obligar a que el archivo incluya la talla.

## Cambios en `supabase/functions/drive-sync-fotos/index.ts`

### 1. Nuevo índice por nombre (sin talla)

En `loadDisfracesIndex`, agregar un segundo mapa:

```text
byNombreOnly: Map<normalizeStrong(nombre), DisfrazIdx[]>
```

Agrupa todos los disfraces que comparten el mismo nombre, sin importar la talla.

### 2. Nueva regla de match (antes del fuzzy)

En `resolveOne`, después del lookup exacto `byName` (con talla) y antes del fuzzy scoring:

```text
Regla "Nombre exacto sin talla":
- Si el archivo NO contiene ningún token de talla (XS, S, M, L, XL, número),
  y normalizeStrong(filename) coincide exactamente con una clave de byNombreOnly:
    -> auto-match a TODAS las réplicas sin foto de ese nombre
    -> si hay varias tallas distintas, todas reciben la misma foto
      (es el caso real: una sola foto del modelo aplica a todas sus tallas)
```

Esto resuelve `Shera.png` → ambos `SHERA S` reciben la foto.

### 3. Ajuste defensivo en Regla A (réplicas del mismo modelo)

Bajar el umbral de la Regla A de `AUTO_MATCH_MIN_SCORE` (0.85) a `AUTO_MATCH_MIN_SCORE_UNIQUE` (0.70) cuando todos los empatados del top pertenecen al mismo modelo. Si son el mismo modelo, el empate por sí mismo es señal fuerte.

### 4. Anti–falsos positivos

La nueva regla solo dispara cuando:
- El nombre del archivo (sin tildes/puntuación/extensión) coincide **carácter a carácter** con el nombre normalizado del disfraz.
- El archivo no menciona explícitamente una talla distinta.

Si el archivo dice `Shera M.png` y solo existen `SHERA S`, sigue la lógica fuzzy actual con penalización por talla — evita asignar mal.

## Impacto esperado

De los 53 archivos en "revisión manual", se espera que ~30–40 se resuelvan automáticamente (todos los casos tipo `Shera.png`, `Catrina.png`, `Maléfica.png` donde el nombre del archivo es solo el nombre del modelo). El resto seguirá yendo a revisión solo cuando haya ambigüedad real entre nombres distintos.

## Verificación

1. Volver a correr **Inventario → Sincronizar fotos Drive → Analizar**.
2. Confirmar que `Shera.png` aparece como auto‑match (no en revisión).
3. Importar y validar que las 2 unidades `SHERA S` reciben la misma foto.
4. Revisar el conteo final de `needs_review` (debería bajar significativamente).

## Archivos afectados

- `supabase/functions/drive-sync-fotos/index.ts` (única edición, sin migraciones ni cambios de UI).
