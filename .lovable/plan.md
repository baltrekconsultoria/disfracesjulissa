## Estado actual
Implementación parcial. La base (DB, PDF con dos firmas + timestamps, wizard con ACEPTADO obligatorio) ya está. Falta cerrar el flujo de **entrega + RECIBÍ** y limpiar el último resto de "proforma".

## Casos de negocio cubiertos
El modelo soporta los 3 que diste **y los adicionales reales del rubro**:

| # | ACEPTA | RECOGE | GARANTÍA (DNI/objeto a nombre de) |
|---|--------|--------|-----------------------------------|
| 1 | Cliente 1 | Cliente 1 | Cliente 1 (titular) |
| 2 | Cliente 1 | Cliente 2 (familiar) | Cliente 1 (titular) |
| 3 | Cliente 1 | Cliente 2 | Tercero (DNI 3) |
| 4 | Cliente 1 | Cliente 2 | Cliente 2 (quien recoge) |
| 5 | Cliente 1 acepta, **no recoge nunca** | — | titular (queda pendiente / cancelado) |
| 6 | Cliente 1 | mensajero/delivery sin DNI propio | Cliente 1 (relación = MENSAJERO) |
| 7 | Cliente 1 acepta varios disfraces, recoge **parte hoy y parte mañana** | distinto por ítem | titular (RECIBÍ por ítem o por grupo) |
| 8 | Cliente 1 acepta, **garantía en efectivo** (sin DNI físico retenido) | cualquiera | "EFECTIVO" → no requiere titular |

Por eso el dialog de RECIBÍ debe permitir: **quien recoge** (libre) + **a nombre de quién está la garantía** (Titular / Quien recoge / Tercero, con nombre y relación).

## Cambios pendientes

### 1. `src/hooks/useAlquileres.ts` — agregar `useFirmarRecibi`
Mutación que para cada alquiler del grupo:
- Update `firma_recibi`, `firma_recibi_at = now()`, `firma_recibi_by = auth.uid()`, `recoge_nombre`, `recoge_doc_tipo`, `recoge_doc_numero`, `recoge_relacion`, `garantia_titular_nombre`, `garantia_titular_relacion`.
- Si no había movimiento de `salida` para el disfraz en este alquiler, insertarlo.
- Re-llamar `generarContratoPDFFromAlquiler` con ambas firmas para imprimir copia definitiva.
- Invalidar queries `alquileres`, `alquiler`, `disfraces`.

### 2. `src/components/alquileres/EntregaRecibiDialog.tsx` (NUEVO)
Dialog enfocado, mínimo clicks, pensado para ejecutarse frente al cliente:
- Cabecera: N° contrato, cliente titular, disfraz(es).
- Chip group **¿Quién recoge?** → `[Mismo titular] [Otra persona]`.
  - Si "Otra persona": inputs `nombre`, `tipo doc` (DNI/CE/Pasaporte), `número`, `relación` (FAMILIAR/AMIGO/MENSAJERO/OTRO).
- Chip group **Garantía a nombre de** → `[Titular del contrato] [Quien recoge] [Tercero]`.
  - Si "Tercero": input `nombre`, input `relación`.
  - Si `medio_pago = EFECTIVO`: ocultar (no aplica).
- `SignaturePad` RECIBÍ (obligatorio).
- Validaciones: si tenía traslado → `traslado.estado === 'recepcionado'`; garantía registrada (excepto efectivo); firma no vacía.
- Submit → `useFirmarRecibi` → toast → cerrar → abrir PDF.

### 3. `src/components/alquileres/AlquilerDetailDialog.tsx` — limpiar "proforma"
Reemplazar el cálculo de `modo`:
```ts
const modo = !contratoGenerado
  ? "pendiente_aceptado"
  : !alquiler.firma_recibi
    ? "pendiente_recibi"
    : "completo";
```
Footer:
- `pendiente_aceptado` → botón "Generar contrato (firma ACEPTADO)" → `onFinalizar`.
- `pendiente_recibi` → botón "Entregar y firmar RECIBÍ" → emite `onEntregar(alquiler)`; secundario "Reimprimir reserva".
- `completo` → "Reimprimir contrato" + "Editar".
Mostrar en el panel: fechas/horas de `firma_cliente_at` y `firma_recibi_at`, nombre de quien recogió y a nombre de quién está la garantía. Eliminar referencia a `proforma` del texto explicativo.

### 4. `src/pages/Alquileres.tsx` — wiring
- Estado `entregarAlquiler: Alquiler | null`.
- Pasar `onEntregar={(a) => { setDetailId(null); setEntregarAlquiler(a); }}` al `AlquilerDetailDialog`.
- Render `<EntregaRecibiDialog open={!!entregarAlquiler} alquiler={entregarAlquiler} onClose={...} />`.
- En la columna Estado, badge extra **"Pendiente RECIBÍ"** (info) cuando `contrato_generado_at && !firma_recibi`.

### 5. Verificación
- Crear contrato → firma ACEPTADO → PDF muestra solo bloque izquierdo con timestamp.
- Click "Entregar y firmar RECIBÍ" → llenar otra persona + garantía tercero → firma → PDF re-emitido con ambos bloques y ambos timestamps.
- Caso efectivo: el selector de garantía no aparece y se permite RECIBÍ sin titular.

## Fuera de alcance
- Cambios visuales del PDF (ya está como se acordó).
- Schema (ya migrado).
- Lógica de traslados (sin cambios).
