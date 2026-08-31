# Recepción: buscar por DNI dejado como garantía

## Qué pasa hoy

En Recepción (`src/pages/Recepcion.tsx`, hook `useAlquilerActivoPorSKU`, líneas 49-103) el buscador encuentra alquileres activos/reservados por:

1. **SKU** del disfraz (`disfraces.sku ilike`).
2. **DNI del cliente** registrado en `clientes.dni`.

Pero el documento que la persona deja **como garantía** se guarda en otras columnas de `alquileres` que el buscador no consulta:

- `garantia_doc` — número del documento dejado en garantía (capturado en el RECIBÍ).
- `garantia_titular_doc_numero` — documento del titular cuando la garantía es de otra persona.

Resultado: si el cliente alquiló con un nombre/DNI pero dejó como garantía el DNI de un familiar (u otro documento), en Recepción no aparece al buscar por ese número.

## Qué se va a hacer

Extender la búsqueda de Recepción para que, cuando el término sea numérico (documento), también busque en los campos de garantía:

1. En `useAlquilerActivoPorSKU`, además de la búsqueda por `clientes.dni`, consultar directamente `alquileres` con estado `activo`/`reservado` donde:
   - `garantia_doc ilike %termino%`, o
   - `garantia_titular_doc_numero ilike %termino%`
2. Unir los `disfraz_id` resultantes con los ya encontrados (SKU y cliente) sin duplicados; el resto del flujo (cargar disfraces, activos e inactivos) queda igual.
3. Actualizar el placeholder del buscador a algo como "Escanear QR, SKU, DNI del cliente o DNI de garantía...".
4. En la tarjeta de resultado, cuando el alquiler tenga garantía con documento, mostrar una línea pequeña "Garantía: DNI XXXXXXXX" para que el operario confirme visualmente el match.
5. Los resultados "inactivos" (último alquiler cerrado) también se incluyen si el documento de garantía coincide, para no perder trazabilidad.

## Detalle técnico

- Cambio localizado en `src/pages/Recepcion.tsx` (hook `useAlquilerActivoPorSKU` + placeholder + tarjeta de resultado).
- La consulta adicional reusa el patrón existente: `supabase.from("alquileres").select("disfraz_id").in("estado", ["activo","reservado"]).or(\`garantia_doc.ilike.%t%,garantia_titular_doc_numero.ilike.%t%\`)`, solo cuando `/^\d+$/` matchea el término.
- Se normaliza el término con `trim()` y se compara en mayúsculas (los documentos se guardan en UPPERCASE).
- Sin cambios de esquema, migraciones, RLS ni Edge Functions. Sin tocar el flujo de recepción/devolución.
- Tests: no aplica suite nueva para la página, pero se valida compilación y comportamiento manual en preview.
