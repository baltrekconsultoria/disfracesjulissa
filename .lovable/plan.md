## Captura ágil del N° de documento de garantía (atención al mostrador)

### Contexto operativo
Se atiende frente al cliente, varios contratos al día. Cero clics extra, cero campos ocultos por defecto, cero modales. El operador debe poder tipear sin pensar.

### Diagnóstico actual
- DB, hook y PDF ya soportan `garantia_doc`.
- El wizard nunca lo pide → siempre se guarda `null` y el contrato sale con `N° —`.
- Hoy "Tipo de garantía" es un **multi-select** (`MultiSelect`), lo cual es lento: requiere abrir popover, marcar 1 item, cerrar. En la práctica el 99% de los casos es **un solo tipo** por contrato.

### Decisión de UX
1. **Reemplazar el multi-select por un grupo de botones tipo "chips" (toggle group de selección única)** con los 5 tipos: `DNI · BREVETE · PASAPORTE · EFECTIVO · OTRO`. Un solo click selecciona.
2. **Mostrar siempre el input "N° documento"**, en la misma fila al lado del chip seleccionado. No se oculta — evitar layout shift cuando se cambia de tipo. Cuando el tipo es `EFECTIVO`, el input cambia su `label` a "Referencia (opcional)" y se deshabilita o queda libre.
3. **Autofocus al N° de documento** apenas se clickea un chip de tipo documental → el operador no necesita mover el mouse, sólo teclear.
4. **Enter en el N° de documento avanza al siguiente campo** (monto). Esto encadena el flujo sin tocar mouse.
5. **Prefill inteligente:** si el tipo es `DNI` y el cliente ya tiene `clientes.dni` cargado, pre-llenar el N° con ese DNI (el operador lo confirma o sobrescribe). Esto cubre el caso mayoritario.
6. **Uppercase automático** en `onChange` (estándar del proyecto).
7. **Quitar la complejidad multi-tipo** del PDF y resumen — usar un solo `garantia_tipo`. Es retrocompatible con los datos viejos (el string ya guardado se sigue mostrando tal cual).

### Cambios en `src/components/alquileres/AlquilerWizard.tsx`

1. **Estado:**
   - Reemplazar `garantia_tipos: string[]` por `garantia_tipo: GarantiaTipo | ""`.
   - Agregar `garantia_doc: ""`.
   - Ajustar `reset` y la hidratación desde `alquiler` (parsear el primer tipo del string viejo si vienen varios separados por coma).

2. **UI Paso 3 — bloque Garantía (3 controles en una sola fila responsive):**
   ```
   [ DNI ] [ BREVETE ] [ PASAPORTE ] [ EFECTIVO ] [ OTRO ]   ← ToggleGroup type="single"
   N° documento: [_______________ ]   Monto S/: [_____]
   ```
   - `ToggleGroup` de shadcn (`type="single"`), valores = `GARANTIA_TIPOS`.
   - Input N° con `ref` + `useEffect` que hace `.focus()` cuando cambia `garantia_tipo` a un tipo documental.
   - Si `garantia_tipo === "dni"` y `garantia_doc === ""` y `cliente?.dni` existe → pre-llenar al seleccionar.
   - `onKeyDown` Enter → focus al input de monto.

3. **Submit (4 rutas):** reemplazar `garantia_tipo: garantiaTipoStr || null` por `form.garantia_tipo || null` y `garantia_doc: null` por `form.garantia_doc.trim() || null`.

4. **Resumen Paso 4:** mostrar `Garantía: DNI · N° 12345678 · S/ 50.00`.

5. **Sin validación bloqueante** del N°. Si está vacío para un tipo documental, mostrar sólo un texto suave debajo: "Recomendado para imprimir contrato". No frena nada.

### Imports/dependencias
- `ToggleGroup`, `ToggleGroupItem` de `@/components/ui/toggle-group` (ya en el proyecto).
- Eliminar `MultiSelect` del bloque garantía (queda usado en otras pantallas si aplica).

### Sin tocar
- DB, RLS, hook, PDF (ya listos).
- Cliente, multi-disfraz, firma, pagos.

### QA (flujo cronometrado)
Simular alta de contrato y medir clics desde el chip de tipo hasta avanzar a paso 4:
1. Click "DNI" → input se autofoco-llena con DNI del cliente → Enter → tipea monto → Continuar. **Meta: ≤3 segundos.**
2. Click "EFECTIVO" → tipea monto directo. **Meta: ≤2 segundos.**
3. Cambiar de DNI a Pasaporte → el N° se limpia y autofoco al input vacío. Tipea → Enter → monto.
4. Editar contrato existente → tipo y N° pre-cargados.
5. Verificar PDF: muestra correctamente `DNI / N° 12345678`, `EFECTIVO / S/ 50.00`, etc.
