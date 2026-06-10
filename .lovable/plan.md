## Problema

Hoy en el módulo de Alquileres, cuando un cliente deja como garantía un documento que NO es suyo (DNI del hermano, del mensajero, de un amigo, etc.), el sistema solo guarda el **N° de documento** en `garantia_doc` y asume que es del titular. Existe el campo "Garantía a nombre de" (titular / quien recoge / tercero) en la pantalla de firma RECIBÍ, pero **no guarda el N° de documento real del tercero** ni su tipo de documento. Resultado: en el contrato queda un número de DNI que aparenta ser del cliente, cuando en realidad es de otra persona, y no hay trazabilidad de a quién devolverle ese documento.

## Alcance

Capturar y persistir, cuando aplique, **nombre completo + tipo de documento + N° de documento del titular real de la garantía**, en dos momentos:

1. **Wizard de Nuevo contrato — paso "Garantía"**: registrar desde el inicio si el documento es de otra persona.
2. **Diálogo RECIBÍ (entrega del disfraz)**: permitir confirmar o corregir si cambió a último momento (ej. al final lo dejó el mensajero).

Se imprime en el contrato **solo en la sección de firma RECIBÍ** (no en la cabecera).

---

## 1. Base de datos

Agregar columnas a `public.alquileres` (todas opcionales, NULL = la garantía es del titular):

- `garantia_titular_doc_tipo TEXT` — DNI / CE / PASAPORTE / BREVETE.
- `garantia_titular_doc_numero TEXT` — N° de documento del tercero.

Las columnas `garantia_titular_nombre` y `garantia_titular_relacion` ya existen y se siguen usando.

Regla de uso (sin trigger, solo convención aplicada por la UI):
- Si los 4 campos `garantia_titular_*` están vacíos → la garantía es del titular del contrato y el documento es `garantia_doc` (que pertenece al cliente).
- Si están llenos → `garantia_doc` representa el **mismo** N° que `garantia_titular_doc_numero` y debe coincidir (la UI los mantiene sincronizados).

Migración vía herramienta de migración Supabase.

---

## 2. Wizard de Nuevo contrato — paso Garantía

Archivo: `src/components/alquileres/AlquilerWizard.tsx`.

Justo debajo de los campos actuales **N° de documento + Monto** del paso de Garantía, agregar:

- Toggle: **"¿El documento es de otra persona?"** (Sí / No, default No).
- Cuando es **Sí**, mostrar tres campos en grilla:
  - **Nombre completo del titular del documento** (uppercase, requerido).
  - **Tipo de documento** (Select: DNI / CE / PASAPORTE / BREVETE; default DNI).
  - **N° de documento del titular** (uppercase, requerido). Este valor se sincroniza con `garantia_doc` (sobrescribe el del cliente para no imprimir el DNI equivocado).
- Validación: si el toggle está en Sí, los tres campos son obligatorios antes de avanzar al paso siguiente / confirmar.
- Quitar el auto-relleno actual de `garantia_doc` con `cliente.dni` cuando el toggle está en Sí (línea 744 del wizard).

El estado del form agrega: `garantia_es_tercero`, `garantia_titular_nombre`, `garantia_titular_doc_tipo`, `garantia_titular_doc_numero` (con `garantia_titular_relacion` opcional, que ya existe).

En `submit` (crear y editar) se mandan los nuevos campos al hook `useAlquileres`.

## 3. Diálogo RECIBÍ — Entrega

Archivo: `src/components/alquileres/EntregaRecibiDialog.tsx`.

La sección **"Garantía a nombre de"** ya existe (Titular / Quien recoge / Tercero). Cambios:

- **Pre-cargar** desde el alquiler: si en el wizard se marcó tercero, abrir el diálogo con `garantiaTitular = "tercero"` y los campos del tercero pre-llenados.
- Cuando se selecciona **Tercero** o **Quien recoge**, mostrar adicionalmente:
  - **Tipo de documento** (DNI/CE/PASAPORTE/BREVETE).
  - **N° de documento del titular de la garantía** (uppercase, requerido si no es efectivo).
- Si selecciona **Quien recoge**: auto-llenar nombre/tipo/N° con los datos ya capturados en "¿Quién recoge?" (sección de arriba), permitiendo edición.
- Validación: si la garantía no es efectivo y el titular no es el cliente, el N° de documento del tercero es obligatorio.
- Al guardar, también actualiza `garantia_doc` con el N° del tercero para que el PDF reimpreso sea consistente.

## 4. Tipos y hooks

Archivo: `src/hooks/useAlquileres.ts`.

- Añadir `garantia_titular_doc_tipo` y `garantia_titular_doc_numero` al tipo `Alquiler`, al payload de crear, al payload de actualizar y al hook `useFirmarRecibi`.
- Sin cambios de lógica; solo pasar los campos.

## 5. Contrato PDF

Archivo: `src/components/alquileres/ContractPDF.ts`.

- En la cabecera del contrato (`drawMontosRow`) **no se cambia**: sigue mostrando GARANTÍA con el N° actual (que ahora es el del tercero si aplica).
- En la sección final de firma **RECIBÍ**, agregar una línea visible cuando exista titular tercero:
  - `Garantía a nombre de: NOMBRE — DNI N° XXXX (RELACIÓN)`.
- Si la garantía es del titular del contrato, no se imprime esa línea (igual que hoy).

## 6. Detalle de alquiler

Archivo: `src/components/alquileres/AlquilerDetailDialog.tsx`.

Ampliar la línea actual "Garantía a nombre de" para incluir tipo y N° de documento del tercero cuando existan, para que cualquier operador pueda verlo sin abrir el PDF.

---

## Detalles técnicos

**Archivos modificados:**
- `supabase/migrations/...sql` — añadir 2 columnas a `alquileres`.
- `src/hooks/useAlquileres.ts` — tipos + payloads + `useFirmarRecibi`.
- `src/components/alquileres/AlquilerWizard.tsx` — toggle + 3 campos en el paso Garantía + validaciones + envío.
- `src/components/alquileres/EntregaRecibiDialog.tsx` — campos doc del tercero, pre-carga desde wizard, sincronización con "Quien recoge", validación.
- `src/components/alquileres/ContractPDF.ts` — línea en sección RECIBÍ cuando el titular de garantía no es el cliente.
- `src/components/alquileres/AlquilerDetailDialog.tsx` — mostrar doc del tercero en el detalle.

**Sin cambios en:**
- Inventario, Recepción, Lavandería, Taller, Traslados.
- Esquema de `clientes` (no se crea cliente para el tercero; es solo un dato del contrato).
- RLS ni edge functions.

**Sin riesgo conocido:** los nuevos campos son nullables y opcionales; alquileres existentes y nuevos sin tercero siguen funcionando idénticamente.

---

## Fuera de alcance

- Crear un mini-registro de "terceros" reutilizable (hoy se guarda solo en el contrato; si en el futuro un mismo tercero aparece seguido, se evalúa).
- Capturar foto del documento del tercero.
- Validación de formato del DNI (8 dígitos) — se respeta tal cual lo escribe el operador, en uppercase.
