## Problema

Hoy en Transferencias solo se ve SKU + Nombre del disfraz. El preparador (origen) y el recepcionista (destino) no pueden verificar que las **piezas/accesorios** del disfraz estén completas antes de empacar ni al recibir. Esto es crítico para 40k+ unidades donde un disfraz puede traer 5–10 piezas.

Reutilizamos la tabla `piezas` que ya existe (cada disfraz tiene sus piezas con `nombre_pieza`, `estado_pieza`, `observaciones`).

## Solución — 3 puntos de control visibles

### 1. Expandir cada fila del wizard / detalle / recepción con "Ver piezas"
Nuevo componente compartido `DisfrazPiezasInline` (read-only):
- Botón pequeño `📋 N piezas` en cada fila de:
  - `TransferenciaWizard` (al armar el lote, paso 2)
  - `TransferenciaDetailDialog` → tab Items
  - `RecepcionarLoteDialog` → fila del item
- Al click, expande inline mostrando: nombre pieza · estado actual · observaciones. Sin edición.
- Hook nuevo `usePiezasDisfraz(disfrazId)` o reutilizar `useDisfrazPiezas` si existe.

### 2. Checklist de empaque al "Marcar preparado" (origen)
Nuevo diálogo `MarcarPreparadoDialog` que reemplaza al `mutate()` directo del botón:
- Lista todos los items × sus piezas en formato compacto checkbox.
- Por defecto todas marcadas ✅ ("incluida en el lote").
- El preparador puede destildar una pieza faltante → se guarda como `observacion` en el `transferencia_item` correspondiente con texto `"FALTA: <nombre_pieza>"` y opcionalmente bloquea con badge ⚠ en el item.
- Comentario libre del preparador (ya existe el rol `preparador` en `transferencia_comentarios`).

### 3. Verificación de piezas al recepcionar (destino)
En `RecepcionarLoteDialog`, junto al selector de ubicación final, añadir un mini-popover **"Verificar piezas"**:
- Muestra el listado de piezas esperadas (con su `nombre_pieza`).
- Si el preparador marcó faltantes en paso 2, se ven en rojo con el texto registrado.
- Recepcionista puede confirmar `Conforme` o marcar `Discrepancia` por pieza → texto se concatena al `observacion` del item, prefijo `RECEP:`.
- Resumen visible en el footer: "X items con discrepancia" antes de finalizar.

### 4. Indicador visual en las tarjetas de la lista
En las cards de `Transferencias.tsx`, si algún item tiene `observacion` con `FALTA:` o `RECEP:`, mostrar badge `⚠ N obs.` en la cabecera, junto al estado.

## Cambios técnicos

**Sin migración SQL nueva** — `transferencia_items.observacion` ya existe.

Archivos a crear:
- `src/components/transferencias/DisfrazPiezasInline.tsx` (read-only, reutilizable)
- `src/components/transferencias/MarcarPreparadoDialog.tsx`
- `src/components/transferencias/VerificarPiezasPopover.tsx`

Archivos a editar:
- `src/components/transferencias/TransferenciaWizard.tsx` — botón "ver piezas" en items del paso 2
- `src/components/transferencias/TransferenciaDetailDialog.tsx` — expandir filas tab Items + mostrar observación
- `src/components/transferencias/RecepcionarLoteDialog.tsx` — popover de verificación + columna observación
- `src/pages/Transferencias.tsx` — badge de discrepancias en cards
- `src/hooks/useTransferencias.ts` — incluir `observacion` ya está en el tipo; añadir helper `useActualizarObservacionItem`

## Diagrama de flujo

```text
Origen (preparador)          Tránsito          Destino (recepcionista)
─────────────────────         ────────         ─────────────────────────
Marcar preparado:                              Recepcionar lote:
  [✓] Capa                                      [✓] Capa  ← conforme
  [✓] Sombrero                                  [⚠] Sombrero ← discrepancia
  [✗] Bastón (FALTA)                            [✓] (Bastón ya marcado FALTA)
        ↓                                              ↓
  Guarda observación              →             Suma "RECEP: Sombrero
  por item                                       roto" al item
```

## Fuera de alcance

- No se modifica la tabla `piezas` ni se crea historial por-pieza-por-transferencia (eso sería una tabla nueva, pesado para 40k unidades).
- No se bloquea la transferencia si hay faltantes — es informativo, queda en `observacion` y `transferencia_comentarios`.
