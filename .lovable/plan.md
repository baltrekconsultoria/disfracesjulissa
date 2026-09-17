# Plan: fechas y orden en el Historial de Recepciones

## Diagnóstico (confirmado en código)

- La columna **Fecha Devolución** muestra `fecha_devolucion_real`, que solo existe cuando el disfraz ya fue recibido. Con el filtro "Alquilado" (estado `activo`) ninguna fila la tiene, por eso sale "—".
- La lista se ordena por `created_at` descendente (cuándo se creó el contrato), no por fechas de devolución. Por eso no aparece primero lo más próximo a vencer.

## Cambios

### 1. Columna de fecha útil según el estado filtrado (`src/pages/Recepcion.tsx`)

- Si el filtro es un estado pendiente de recepción (`activo`, `reservado`, `vencido`): la columna muestra **Devolución esperada** (`fecha_devolucion_esperada`), con la fecha de salida como dato secundario.
- Si el filtro es un estado ya recibido (`devuelto`, `observado`): muestra **Fecha Devolución real** como hoy.
- El encabezado de la columna cambia según el caso para que sea claro qué fecha se está viendo.

### 2. Orden por proximidad

- Estados pendientes: ordenar por `fecha_devolucion_esperada` **ascendente** (lo que vence primero arriba; los sin fecha al final), desempate por fecha de salida.
- Estados recibidos: ordenar por `fecha_devolucion_real` **descendente** (lo último recibido arriba).

### 3. Implementación técnica

- `useAlquileres` es compartido con otras pantallas: se añade un parámetro opcional de orden (`orderBy`/`ascending`) sin cambiar el comportamiento por defecto, y Recepción lo usa. Ninguna otra pantalla se ve afectada.
- Sin cambios de SQL, base de datos ni despliegues.

## Verificación

- Typecheck y build.
- Tests de la lógica de orden/fechas si aplica.
- Revisión visual en la vista previa de Recepción con ambos filtros (Alquilado y Devuelto).
