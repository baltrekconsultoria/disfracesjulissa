# Garantía en el proceso de alquiler

## Qué pasa hoy (verificado en el código)

La garantía **no desapareció**: nunca se pide en los pasos 1 a 4 del wizard. Se captura más tarde, en el momento de la **entrega física** (diálogo "Entregar y firmar RECIBÍ"), donde se piden:

- Tipo(s) de garantía (DNI/CE/otro documento, efectivo)
- Documento retenido
- Monto en efectivo
- Titular de la garantía si es un tercero

En el paso 4 del wizard el resumen muestra "Garantía: PENDIENTE" precisamente porque queda para la entrega. Al generar el contrato, los campos `garantia`, `garantia_tipo`, `garantia_doc` y los de titular se guardan en `null`.

## Propuesta

Permitir registrar la garantía **desde el paso 3 (Fechas y pago)** de forma **opcional**, sin romper el flujo actual de RECIBÍ.

1. Paso 3: nuevo bloque "Garantía (opcional)" con:
   - Tipo de garantía (multi-selección: DNI, CE, Carné, Efectivo, Otro)
   - N° de documento retenido (si aplica)
   - Monto de garantía en S/ (si aplica efectivo)
   - Nada es obligatorio: si se deja vacío, el flujo sigue exactamente igual que hoy.
2. Paso 4: el resumen muestra la garantía capturada (tipo + monto/documento) en vez de "PENDIENTE", y "PENDIENTE" solo si realmente no se registró.
3. Al generar el contrato, esos valores se guardan en el alquiler y se imprimen en el PDF (hoy el PDF ya tiene el campo, solo llega vacío).
4. En el diálogo RECIBÍ, si la garantía ya venía del wizard, los campos aparecen **precargados** y editables; el operador solo confirma o corrige. La validación actual (exigir garantía al entregar) se mantiene intacta.

## Detalle técnico

- `AlquilerWizard.tsx`: agregar al estado `form` los campos `garantia_tipos: string[]`, `garantia_doc`, `garantia_monto`; render en el bloque del `step === 3`; incluirlos en los tres `insert/update` (líneas ~364, ~404 pdfRows, ~453) reemplazando los `null` fijos.
- Reutilizar el mismo vocabulario de tipos que `EntregaRecibiDialog.tsx` (`garantia_tipo` guardado como lista separada por comas) para que la precarga funcione sin conversión.
- `EntregaRecibiDialog.tsx`: la inicialización ya lee `alquiler.garantia_tipo/_doc/garantia`, así que la precarga funciona sin cambios; solo verificar que no se pise con valores vacíos.
- Los campos de titular de garantía (tercero) se siguen pidiendo solo en RECIBÍ, que es cuando la persona está presente.
- Sin cambios de base de datos: las columnas ya existen.
