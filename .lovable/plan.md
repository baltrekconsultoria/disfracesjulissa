

## Plan: Redisenar Alquileres como modulo "Recepcion"

El modulo actual de Alquileres se transforma en **Recepcion**, enfocado en registrar la devolucion de vestuarios/munecos con escaneo QR, fecha real de devolucion y comentarios sobre el estado.

### Cambios

**1. Renombrar en sidebar y rutas:**
- `AppSidebar.tsx`: Cambiar label "Alquileres" a "Recepcion", icono a `ClipboardCheck`, href a `/recepcion`
- `App.tsx`: Cambiar ruta `/alquileres` a `/recepcion`, import del componente renombrado
- Renombrar archivo `src/pages/Alquileres.tsx` a `src/pages/Recepcion.tsx`

**2. Redisenar la pagina `Recepcion.tsx`:**

La vista principal tiene dos secciones:

**Seccion superior: Formulario de recepcion (ingreso de devolucion)**
- Campo de busqueda/escaneo QR para encontrar el alquiler activo por SKU del disfraz
- Al encontrar, mostrar tarjeta con info del alquiler: disfraz (SKU + nombre), cliente, fecha salida, fecha devolucion esperada
- Campo **Fecha real de devolucion** (date picker, por defecto hoy)
- Campo **Comentarios** (textarea, para registrar imperfecciones/estado al recibir)
- Boton "Registrar Ingreso" que:
  - Actualiza el alquiler a estado "devuelto" con fecha_devolucion_real y notas
  - Genera movimiento tipo "entrada"
  - Actualiza estado del disfraz a "disponible"
  - Invalida queries de alquileres, disfraces, movimientos

**Seccion inferior: Historial de recepciones recientes**
- Tabla con las devoluciones registradas (filtro por estado, paginacion)
- Columnas: Fecha Devolucion, Disfraz, Cliente, Estado, Comentarios

**3. Actualizar `useAlquileres.ts` (hook useDevolucionAlquiler):**
- Ampliar parametros para aceptar `fecha_devolucion_real` (string) y `comentarios` (string)
- Guardar los comentarios en el campo `notas` del alquiler
- Usar la fecha proporcionada en vez de `new Date().toISOString()`

### Archivos afectados
- `src/pages/Alquileres.tsx` → eliminar, crear `src/pages/Recepcion.tsx`
- `src/hooks/useAlquileres.ts` — actualizar useDevolucionAlquiler
- `src/components/layout/AppSidebar.tsx` — renombrar nav item
- `src/App.tsx` — actualizar ruta e import

