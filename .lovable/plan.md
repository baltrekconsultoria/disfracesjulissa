## Objetivo
Agregar aceptación explícita de términos antes de firmar en el diálogo `FirmaClienteDialog.tsx` (módulo Alquileres).

## Cambios en `src/components/alquileres/FirmaClienteDialog.tsx`

1. **Checkbox de aceptación** justo encima del botón "Confirmar firma y generar contrato":
   - Texto: **"El cliente acepta los términos y condiciones del contrato"**
   - Estado local `aceptaTerminos` (default `false`).
   - El botón "Confirmar firma y generar contrato" queda deshabilitado mientras `aceptaTerminos === false` (además de la validación actual de firma vacía).

2. **Botón "Ver términos y condiciones"** al lado del checkbox:
   - Abre un sub-diálogo (o `Collapsible` interno con scroll) que muestra las 5 cláusulas tal cual las indicó el usuario, numeradas 1-5, con buen espaciado (lista ordenada, `space-y-3`, `text-sm leading-relaxed`, `max-h-[60vh] overflow-y-auto`).
   - Las cláusulas se leerán desde la constante existente `CONTRATO_CLAUSULAS` en `src/lib/constants.ts`.

3. **Sincronización de texto con el PDF**:
   - Verificar que `CONTRATO_CLAUSULAS` coincida exactamente con el texto solicitado (especialmente cláusula 5: usar **"íntegro"** con tilde — el actual dice "integro"). Corregir esa tilde en `constants.ts` para que PDF y diálogo muestren el mismo texto.

## Lo que NO cambia
- Lógica de firma (`SignaturePad`, `onConfirm`), generación de PDF (`ContractPDF.ts`), hooks ni base de datos.
- Diseño general del diálogo (header, tarjeta de cliente/disfraz, pad de firma).

## Archivos
- `src/components/alquileres/FirmaClienteDialog.tsx` — checkbox + botón términos + sub-diálogo.
- `src/lib/constants.ts` — corregir tilde en cláusula 5 ("íntegro").
