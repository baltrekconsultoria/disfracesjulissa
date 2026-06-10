## Problema

En el diálogo **RECIBÍ**, al marcar "Otra persona" en *¿Quién recoge?* se piden nombre + tipo doc + N° + relación. Luego, en **GARANTÍA RECIBIDA** se vuelve a pedir N° documento, y más abajo en **GARANTÍA A NOMBRE DE** se ofrece "Titular / Quien recoge / Tercero" — donde si elige "Tercero" se piden otra vez nombre + tipo doc + N° + relación. El operador termina tipeando lo mismo 2-3 veces.

## Solución

Eliminar la sección **"Garantía a nombre de"** como bloque separado y fusionar su lógica dentro de **"Garantía recibida"**, infiriendo el titular del contexto y permitiendo overrride con un solo clic.

### Nuevo flujo del bloque "Garantía recibida"

1. **Tipo de garantía** — ToggleGroup multi, máx. 2. Documentales: **DNI / BREVETE / PASAPORTE / OTRO** (sólo uno a la vez). Adicional: **EFECTIVO** (combinable con cualquiera de los anteriores). Misma regla que ya existe.
2. **N° documento** (si hay tipo documental):
   - **Autocompletado inteligente** según el contexto de *¿Quién recoge?*:
     - Si recoge el **mismo titular** y tipo = DNI → prellena con `cliente.dni`.
     - Si recoge **otra persona** → prellena con `recogeDocNumero` (y el tipo doc seleccionado iguala a `recogeDocTipo` si coincide).
   - Editable. Mayúsculas.
3. **Monto S/** (si hay EFECTIVO).
4. **Link discreto debajo:** *"¿La garantía es de otra persona distinta?"* (checkbox/toggle pequeño). Al activarse, expande inline:
   - Nombre completo *
   - Tipo doc + N° doc *
   - Relación (input libre, opcional)
   - Una nota: *"Este documento reemplaza al N° de arriba en el contrato."*
   - Al confirmar, esos datos se guardan en `garantia_titular_*` y `garantia_doc` se sobrescribe con el N° del tercero (igual que hoy).

### Inferencia automática del `garantia_titular_*` al guardar

- Si **NO** se activó "otra persona distinta":
  - Recoge titular → `garantia_titular_* = null` (la deja el titular del contrato).
  - Recoge otra persona → `garantia_titular_nombre = recogeNombre`, `garantia_titular_doc_tipo = recogeDocTipo`, `garantia_titular_doc_numero = recogeDocNumero`, `garantia_titular_relacion = "QUIEN_RECOGE"`. `garantia_doc` toma el N° de quien recoge.
- Si **SÍ** se activó "otra persona distinta": usa los campos del sub-panel, `garantia_titular_relacion = relacion || "TERCERO"`.
- Si la garantía es **sólo EFECTIVO**: no hay titular de garantía (queda null), no se pide override.

### Resultado visual

```text
GARANTÍA RECIBIDA  (máx. 2)
[DNI] [BREVETE] [PASAPORTE] [OTRO]  +  [EFECTIVO]

N° documento (DNI)            Monto efectivo S/ *
[ 7894561         ]           [ 0.00          ]

⌄ ¿La garantía es de otra persona distinta?
   (al expandir: Nombre / Tipo doc / N° / Relación)
```

Sin el bloque separado "Garantía a nombre de". Una sola pasada visual, sin re-tipear.

---

## Detalles técnicos

**Archivo único modificado:** `src/components/alquileres/EntregaRecibiDialog.tsx`.

- Eliminar el estado `garantiaTitular: "titular" | "quien_recoge" | "tercero"` y la sección JSX "Garantía a nombre de" (líneas ~346-393).
- Añadir estado `garantiaOtraPersona: boolean` (default `false`) y mantener `terceroNombre / terceroDocTipo / terceroDocNumero / terceroRelacion` para cuando se expande.
- En `handleGarantiaTiposChange`, al elegir un tipo documental, auto-prellenar `garantiaDoc`:
  - si `recogeMode === "otro"` y `recogeDocNumero` no vacío → usar ese valor.
  - si no, y tipo = `dni` → usar `cliente.dni` (lógica actual).
- Al activar `garantiaOtraPersona`, si ya se había prellenado desde "quien recoge", limpiar `garantiaDoc` para forzar entrada del tercero (o simplemente dejar el override visible).
- En `handleSubmit`, reemplazar el bloque de resolución de `gt*` por la inferencia descrita arriba.
- En la precarga (`useEffect` al abrir), si `alquiler.garantia_titular_nombre` existe y **no coincide** con quien recoge ya guardado, activar `garantiaOtraPersona = true`.
- Validaciones: si `garantiaOtraPersona` → exigir nombre + N° doc del tercero. Si no, el N° doc se valida igual que hoy (requerido cuando hay tipo documental).

**Sin cambios en:**
- `useAlquileres.ts` (payload `FirmarRecibiPayload` ya soporta todos estos campos).
- `ContractPDF.ts` (sigue leyendo `garantia_titular_*` y `garantia_doc` igual).
- `AlquilerDetailDialog.tsx`, DB, RLS, edge functions.

**Sin riesgo:** contratos previos siguen mostrando los datos de garantía guardados; sólo cambia la UX de captura.

---

## Fuera de alcance

- Cambios en el bloque *¿Quién recoge?* (queda igual).
- Cambios en el PDF.
- Validar duplicados de DNI contra otros contratos.
