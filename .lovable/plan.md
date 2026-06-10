## Objetivo

Arreglar que la sincronización con Drive asigne la foto correcta cuando el nombre del disfraz **termina en un número** (caso JEDY 1…JEDY 8). Hoy ese número se borra al normalizar y la foto se asigna a un JEDY cualquiera. Adicionalmente, limpiar las fotos ya importadas incorrectamente para que la próxima sincronización las reasigne bien.

Solo se toca la edge function `drive-sync-fotos` y un script SQL de limpieza puntual. Sin cambios de UI ni de esquema.

---

## 1. Fix de normalización (raíz del bug)

Archivo: `supabase/functions/drive-sync-fotos/index.ts`

**Problema:** `normalizeStrong()` (línea 60-68) borra el número final del nombre. Pensado para "JEDY 1, 2 y 3.png" (un solo archivo que cubre varios), pero también destruye "JEDY 8.png" (donde el 8 es parte del nombre real).

**Cambio:** estrechar la regla para que SOLO borre el sufijo cuando es claramente un marcador de duplicado, no cuando es parte del nombre.

Nueva regla — el número final solo se elimina si:
- Está dentro de paréntesis o corchetes: `JEDY (2).png`, `JEDY [3].jpg` ✅ (esto ya funciona)
- Es una lista con comas o "y": `JEDY 1, 2 y 3.png` ✅ (mantener)
- **NO** se elimina cuando es un único número suelto tras un espacio: `Jedy 8.png` → conservar como `"jedy 8"` ✅ (este es el cambio)

Implementación: reemplazar la línea 64 por una versión que solo aplique cuando haya comas o "y" (lista) o cuando el número ya esté pegado a algo entre paréntesis. El caso "espacio + un solo número al final" deja de ser eliminado.

**Impacto en `hasNumericDuplicateSuffix()` (línea 51-56):** también detecta "Jedy 8" como sufijo duplicado y lo marca como `secondary` en el dedup. Hay que alinearla a la misma regla — solo paréntesis/corchetes o listas con coma/"y" cuentan como sufijo de duplicado. Un número suelto al final ya no se considera duplicado.

**Resultado esperado tras el fix:**
- `Jedy 8.png` → normaliza a `"jedy 8"` → match exacto por `byName` contra disfraz `JEDY 8` (talla S) → foto correcta.
- `Jedy (1).png`, `Jedy 1, 2 y 3.png` siguen funcionando como duplicado/lista (sin regresión).
- Archivos como `Shera.png` siguen llegando a todas las réplicas SHERA vía `byNombreOnly` (sin regresión, porque no tienen número final).

## 2. Tie-break por calidad del match en el dedup

Mejora menor pero importante para evitar reincidencias: en `analyzeFolders()` (línea 369+), cuando un mismo disfraz recibe varios archivos candidatos, hoy el ganador se elige por `secondary` + longitud de nombre. Vamos a añadir un tercer criterio **arriba de esos**:

- **Prioridad 1:** match por SKU explícito (`[DJ-000796]`)
- **Prioridad 2:** match exacto por `nombre+talla` (`byName`)
- **Prioridad 3:** match por nombre sin talla (`byNombreOnly`)
- **Prioridad 4:** fuzzy
- Solo si empatan en prioridad, se usa `secondary` y longitud.

Esto garantiza que si llega tanto `Jedy 8.png` (match exacto) como `Jedy.png` (match por nombre solo) al disfraz JEDY 8, gana el exacto siempre.

Para lograrlo, `resolveOne()` devolverá también un campo `matchQuality: 1 | 2 | 3 | 4` por cada match, y el dedup lo ordena primero por ese campo.

## 3. Limpieza de fotos mal asignadas (one-shot)

Las fotos ya importadas a los disfraces JEDY 1…JEDY 8 están casi seguro cruzadas. Como no hay forma 100% confiable de saber cuál era la correcta sin re-mirar Drive, lo más limpio es:

1. **Borrar todas las fotos `origen='drive'` de los 8 disfraces JEDY 1…JEDY 8** (DJ-000789 a DJ-000796).
2. También borrar los archivos en Storage asociados (para no dejar basura).
3. Volver a correr "Sincronizar Drive" desde el módulo Inventario. Con el fix de pasos 1 y 2, cada `Jedy N.png` irá a su JEDY N correcto.

Esto se ejecuta como migración SQL one-shot que:
- Toma `storage_path` de las filas afectadas, las borra de `disfraz_fotos`.
- Devuelve la lista de paths para que el sandbox los borre del bucket vía `supabase.storage.remove([...])`.

**Alternativa más conservadora** si prefieres revisar antes de borrar: te dejo un `SELECT` que liste qué se borraría y tú decides; recién después aplico el `DELETE`.

## 4. ¿Hay otros disfraces con nombre que termine en número?

Sí, son varios (por ejemplo `JEDY CON ESCARPINES NIÑO TALLA 8`, `JEDY NIÑO TALLA 4`, etc.). Pero esos casos **no se rompían** porque incluyen palabras intermedias como "TALLA" antes del número y nombres de archivo distintos. Aun así, con el fix de normalización quedan también más robustos.

---

## Detalles técnicos

**Archivos modificados:**
- `supabase/functions/drive-sync-fotos/index.ts` — funciones `normalizeStrong`, `hasNumericDuplicateSuffix`, `resolveOne`, `analyzeFolders` (campo `matchQuality` en `Resolved.matches`).

**Migración SQL:** una para listar/borrar `disfraz_fotos` de los 8 JEDY (opción confirmar antes).

**Sin cambios en:**
- UI (`InventoryList`, `SyncDriveDialog`, `DisfrazDetail`, etc.).
- Esquema, RLS, otros edge functions.
- Lógica de duplicado por paréntesis (sigue funcionando para `Jedy (2).png`).

**Sin riesgo conocido:** el cambio en `normalizeStrong` es estrictamente menos agresivo (preserva más caracteres), así que nada que hoy matchea va a dejar de hacerlo; lo único es que casos como "Jedy 8" ahora pueden matchear exacto donde antes caían a fuzzy/nombre-solo.

---

## Fuera de alcance

- Renombrar archivos en Drive.
- Cambiar el formato de subida (`es_principal`, orden, storage path).
- Reescribir la UI del diálogo de sincronización.

---

## Pregunta para ti

Para el paso 3 (limpieza), ¿prefieres:

**A) Modo agresivo:** borro directo las 8 fotos cruzadas y re-sincronizas. Rápido pero asume que todas están mal.

**B) Modo cauteloso:** te muestro primero qué foto tiene cada JEDY 1…8 (URL + nombre archivo origen) y tú confirmas cuáles borrar.

Por defecto, recomiendo **B** porque puede que alguna esté bien por casualidad.
