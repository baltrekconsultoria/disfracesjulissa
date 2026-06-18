## Objetivo
Evitar duplicados en la tabla `clientes` al registrar uno nuevo desde el wizard de Alquileres (Paso 2). Detectar duplicados por DNI (principal) y avisar también por teléfono / nombre similar.

## Diagnóstico actual
- `ClientePicker` permite crear cliente sin chequear duplicados.
- La tabla `clientes` NO tiene índices únicos sobre `dni` ni `telefono`, sólo `pkey`. Hoy ya existen filas como `00000000` (CLIENTE MOSTRADOR) y posiblemente DNIs repetidos.
- La búsqueda existe pero el usuario suele ir directo a "Nuevo" sin buscar.

## Plan

### 1. Validación en vivo del DNI (UX principal)
En `ClientePicker.tsx`, en el formulario "Nuevo cliente":
- Al escribir DNI (debounce 300ms), si tiene 8 dígitos:
  - Consultar `clientes` por `dni = X AND activo = true`.
  - Si existe → mostrar un panel naranja debajo del campo:
    - "Ya existe un cliente con este DNI: **NOMBRE** · teléfono"
    - Botones: **"Usar este cliente"** (llama `onSelect`) y **"Continuar de todos modos"** (oculta el aviso).
  - Deshabilitar el botón "Crear y seleccionar" mientras el aviso esté activo y no se haya confirmado "Continuar de todos modos".
- Validar formato: DNI debe ser numérico de 8 dígitos (toast si no cumple al guardar; warning suave mientras escribe).

### 2. Validación secundaria por teléfono y nombre
- Al hacer blur del campo Teléfono (9 dígitos): consulta `clientes` por `telefono = X`. Si existe, banner amarillo "Posible duplicado por teléfono: NOMBRE (DNI)".
- Al hacer blur del campo Nombre: consulta con `ilike %nombre%` limit 5. Si hay coincidencias, mostrar lista compacta "¿Es alguno de estos?" con botón "Usar".

### 3. Endurecer en el backend (clave para no acumular basura)
Migración:
- Normalizar DNIs vacíos a NULL y trim.
- Crear **índice único parcial** sobre DNI para evitar duplicados a nivel BD:
  ```
  CREATE UNIQUE INDEX clientes_dni_unique
    ON public.clientes (dni)
    WHERE dni IS NOT NULL AND dni <> '' AND activo = true;
  ```
- Crear índice de búsqueda rápida (trigram) sobre `nombre` para sugerencias:
  ```
  CREATE INDEX clientes_nombre_trgm ON public.clientes USING gin (nombre gin_trgm_ops);
  ```
- (Opcional) índice único parcial sobre teléfono — sólo si confirmas que no se comparte entre familiares. Recomiendo **no** ponerlo único, sólo indexar.

Antes de aplicar el unique: ejecutar un reporte de DNIs duplicados existentes y consolidarlos manualmente (mostrar lista al usuario para que decida cuál mantener). El plan deja la migración como paso opcional posterior si hay duplicados pendientes.

### 4. Manejo de error de unique en `useCreateCliente`
Si el insert falla con código `23505` (unique violation) → toast claro: *"Ya existe un cliente activo con ese DNI. Búscalo en la lista."* y no re-lanzar como error rojo crudo.

### 5. Hook nuevo `useClienteByDni(dni)`
- React Query, enabled cuando `dni.length === 8`.
- `.from('clientes').select('id,nombre,dni,telefono,direccion').eq('dni', dni).eq('activo', true).maybeSingle()`.
- Reutilizable también en otros módulos.

## Archivos a tocar
- `src/hooks/useClientes.ts` — agregar `useClienteByDni`, `useClientesByTelefono`, manejo error 23505.
- `src/components/alquileres/ClientePicker.tsx` — banners de duplicado, debounce, lógica de "Usar este cliente".
- Migración SQL — limpieza opcional + índice único parcial DNI + índice trigram nombre.

## Detalles técnicos
- Debounce 300ms reutilizando `useDebounce`.
- Todo texto en MAYÚSCULAS (regla del proyecto).
- Mantener placeholder de "DNI" pero añadir hint: "8 dígitos".
- El banner usa colores semánticos: naranja (warning) para DNI exacto, amarillo (info) para similitudes.

## Verificación
1. Crear cliente nuevo con DNI 12345678 → al escribir 8º dígito aparece banner si ya existe.
2. Click "Usar este cliente" → selecciona y avanza el wizard.
3. Crear con DNI inexistente → flujo normal, sin banner.
4. Intentar forzar duplicado (con índice activo) → toast amigable, no crash.
