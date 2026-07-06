
## Objetivo

1. Incorporar la cláusula 6 **"Protección de Datos"** al bloque de Términos y Condiciones del contrato PDF.
2. Registrar de forma verificable el **consentimiento del cliente** (obligatorio para que la firma tenga validez legal bajo Ley 29733 – Protección de Datos Personales de Perú).

## Análisis legal (breve)

Bajo la Ley 29733 y su reglamento, el titular de los datos debe otorgar consentimiento **previo, informado, expreso e inequívoco**. Incluir el texto solo dentro del contrato firmado es válido, pero la buena práctica exige un **acto afirmativo separado** (checkbox no pre-marcado) y dejar rastro de fecha/quién/qué versión aceptó. Esto también protege a la empresa ante fiscalizaciones de la Autoridad Nacional de Protección de Datos Personales.

## Momento recomendado del flujo

El mejor punto es el **Paso 2 del `AlquilerWizard` (selección/registro del cliente)**, no el paso final de firma. Razones:

- Es cuando el cliente **entrega sus datos personales** (DNI, teléfono, dirección) → la ley exige informar el uso *en ese momento*.
- Si es cliente nuevo → el checkbox aparece dentro del `ClientePicker` al crearlo.
- Si es cliente existente sin consentimiento previo → el wizard bloquea el paso hasta obtenerlo (una sola vez en su historial).
- Si ya lo otorgó antes → se muestra badge "✓ Consentimiento otorgado el dd/mm/aaaa" y se avanza sin fricción.

Además, en el **Paso 4 (firma ACEPTADO)** se muestra un resumen: *"El cliente ya autorizó el tratamiento de datos el [fecha]. La cláusula 6 aparece en el contrato."* — reforzando la trazabilidad sin volver a pedirlo.

## Cambios técnicos

### 1. Base de datos (`clientes`)
Migración con:
```sql
ALTER TABLE public.clientes
  ADD COLUMN acepta_datos_personales boolean NOT NULL DEFAULT false,
  ADD COLUMN acepta_datos_personales_at timestamptz,
  ADD COLUMN acepta_datos_personales_version text; -- ej. 'v1-2026-07'
```
No requiere GRANTs nuevos (tabla ya expuesta).

### 2. `src/components/alquileres/ContractPDF.ts`
Agregar la cláusula 6 al array `CLAUSULAS`:
```ts
'Protección de Datos. El cliente autoriza a Disfraces Comercial Julissa S.A.C. a tratar sus datos personales para la gestión del servicio y comunicaciones relacionadas, conforme a la Ley N° 29733 de Protección de Datos Personales.'
```
El renderizado ya soporta N cláusulas (numeración automática).

### 3. `src/components/alquileres/ClientePicker.tsx` (formulario de alta de cliente nuevo)
- Nuevo checkbox obligatorio: **"El cliente autoriza el tratamiento de sus datos personales (cláusula 6 del contrato)"**.
- Al guardar → setear `acepta_datos_personales = true`, `_at = now()`, `_version = 'v1'`.
- El botón "Crear cliente" queda deshabilitado hasta marcarlo.

### 4. `src/components/alquileres/AlquilerWizard.tsx` — Paso 2
- Al seleccionar un cliente existente **sin consentimiento**, mostrar un `Alert` amarillo con el texto de la cláusula 6 y un checkbox **"El cliente confirma que autoriza el tratamiento de sus datos personales"**.
- Botón "Siguiente" bloqueado hasta que se marque.
- Al marcar → `UPDATE clientes SET acepta_datos_personales = true, _at = now(), _version = 'v1' WHERE id = ...`.
- Si ya tiene consentimiento → badge verde "✓ Consentimiento otorgado el [fecha]" y avanza libre.

### 5. Paso 4 (revisión previa a firma)
Añadir línea informativa:
> *"Cláusula 6 – Protección de Datos: aceptada por el cliente el [fecha]."*

### 6. `useClientes.ts`
Extender el tipo `Cliente` y el `insert/update` para incluir los tres campos nuevos.

## Archivos a modificar

- `supabase/migrations/<nueva>.sql` (nueva)
- `src/components/alquileres/ContractPDF.ts`
- `src/components/alquileres/ClientePicker.tsx`
- `src/components/alquileres/AlquilerWizard.tsx`
- `src/hooks/useClientes.ts`

## Fuera de alcance (propuestas futuras opcionales)

- Página pública `/politica-privacidad` enlazada desde el checkbox.
- Flujo de **revocación** del consentimiento (derecho ARCO).
- Registrar consentimiento por canal separado (WhatsApp / email double opt-in).

Confirma para pasar a build mode e implementarlo.
