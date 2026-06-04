## Objetivo

En "Nuevo contrato", al seleccionar un disfraz en el Paso 1, el usuario debe poder seguir agregando más disfraces en la misma vista (sin avanzar de paso) o avanzar al cliente cuando termine. Hoy al seleccionar un disfraz se salta automáticamente al Paso 2.

## Cambios (solo Paso 1 del wizard)

### 1. Quitar el auto-avance al Paso 2
En `AlquilerWizard.tsx` (línea 524-531), el `onSelect` del `DisfrazPicker` ya agrega al array `disfraces`, pero hace `setStep(2)`. Se elimina ese `setStep(2)` — el picker queda activo para seguir escaneando/buscando.

### 2. Carrito visible de disfraces seleccionados
Encima del `DisfrazPicker`, mostrar una lista compacta de los disfraces ya agregados:

```text
Disfraces en este contrato (3)                 Total ref: S/ 240
─────────────────────────────────────────────────────────
[QR] DJ-000123 · BATMAN ADULTO · Talla L · S/80   [x]
[QR] DJ-000456 · CATWOMAN · Talla M · S/80        [x]
[QR] DJ-000789 · ROBIN NIÑO · Talla 8 · S/80      [x]
─────────────────────────────────────────────────────────
[ Agregar otro ↓ ]          [ Continuar con cliente → ]
```

- Cada fila: SKU, nombre, talla, almacén (badge si requiere traslado), precio, botón quitar (X).
- Sin items: solo el picker visible con hint "Escanea o busca el primer disfraz".
- Con ≥1 item: botón primario **"Continuar"** habilitado que hace `setStep(2)`.

### 3. Feedback al agregar
- Toast corto "Agregado: DJ-000123 BATMAN" (1.5s).
- Si ya estaba en la lista (mismo id), toast warning "Ya está en el contrato" — no duplica.
- Auto-scroll del carrito al item recién agregado y focus de vuelta al input del picker (clave para escáner HID en rafaga).

### 4. Total sugerido (precio_alquiler)
El `form.total` actual se setea con el precio del primer disfraz. Cambiar a:
- Si el usuario no editó `total` manualmente, recalcular como suma de `precio_alquiler` de todos los items cada vez que cambia la lista.
- Marcar `totalEditadoManual` cuando el usuario toca el input en Paso 3 para no pisarlo.

### 5. Validación traslado mixto
Si la lista tiene disfraces de distintos almacenes operativos, mantener la lógica actual (`anyRequiereTraslado` ya existe línea 84). El badge "Requiere traslado interno" se muestra a nivel de fila, no global, y el Paso 3 sigue calculando el `bufferDias` con el más restrictivo.

### 6. Autoguardado
El `useAlquilerDraft` ya persiste `disfraces[]` (V2). No requiere cambios — cada agregar/quitar dispara el autosave existente (línea 208).

## UX para el operador (flujo típico)

1. Abre "Nuevo contrato" → cursor en input del picker.
2. Escanea QR #1 → fila aparece en el carrito, toast, cursor vuelve al input.
3. Escanea QR #2, #3… cada uno se suma sin cambiar de pantalla.
4. Cuando termina presiona **"Continuar"** o Enter en un input vacío del picker → Paso 2 (cliente).
5. Si se equivocó, X en la fila para removerla.

## Fuera de alcance (no se toca)

- `useCreateAlquilerGrupo`, `ContractPDF`, agrupación en lista de Alquileres, detalle por contrato — ya implementados en iteración anterior.
- Pasos 2, 3, 4 del wizard.
- Modo `isFinalize` (edición de reserva existente): mantiene comportamiento single-disfraz bloqueado.

## Archivos a editar

- `src/components/alquileres/AlquilerWizard.tsx` — Paso 1: quitar auto-avance, agregar carrito, botón Continuar, recálculo de total.

Sin migraciones, sin nuevos hooks, sin cambios de esquema.
