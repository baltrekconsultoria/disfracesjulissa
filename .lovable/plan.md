

## Manual funcional con pantallazos reales incluidos

Voy a regenerar el Word **incluyendo capturas de pantalla reales** del aplicativo en producción, en lugar de marcadores `[📸 SCREENSHOT]`. El cliente recibe un manual completamente listo para entregar, sin trabajo manual de captura posterior.

### Cómo se obtienen los pantallazos

Usaré la herramienta `browser--navigate_to_sandbox` + `browser--screenshot` contra la URL de preview autenticada del proyecto, recorriendo cada vista del aplicativo. Las capturas se guardan temporalmente en `/tmp/screenshots/` y luego se embeben en el `.docx` mediante `ImageRun` del paquete `docx`.

### Pantallas a capturar (una por caso de uso)

**Acceso**
- Pantalla de Login (DNI + contraseña)

**Inventario**
- Listado con filtros y búsqueda
- Wizard Paso 1 — Identificación
- Wizard Paso 2 — Ubicación (árbol)
- Wizard Paso 3 — Piezas (builder)
- Wizard Paso 4 — Condición
- Detalle del disfraz (pestañas)
- Popover de cambio rápido de estado
- Diálogo de impresión QR
- Diálogo de Baja lógica

**Ubicaciones**
- Árbol completo de los 2 almacenes
- Diálogo de creación de nodo

**Movimientos**
- Listado con filtros aplicados

**Recepción**
- Listado de alquileres activos
- Vista de inspección de piezas tras escaneo
- Confirmación de devolución

**Lavandería**
- Cola de pendientes con prioridades
- Diálogo de inspección al cierre

**Taller**
- Cola de pendientes
- Diálogo con las 15+ categorías de reparación

**Trazabilidad**
- Línea de tiempo de un SKU

**Usuarios**
- Listado de usuarios
- Formulario de alta
- Matriz de permisos

**Total estimado:** ~22-25 capturas

### Estructura del nuevo Word

Mismo contenido aprobado anteriormente (portada, TOC, 7 módulos + anexos), pero cada caso de uso ahora tiene:

- Título del caso
- Quién lo ejecuta / precondiciones
- Pasos numerados
- **Imagen embebida del aplicativo** (centrada, ancho ~14 cm, con borde sutil y caption)
- Resultado esperado
- Reglas de negocio / validaciones

### Consideraciones técnicas

- Las capturas se toman a viewport 1366x768 (lectura cómoda en Word A4)
- Si alguna vista requiere datos previos (ej. detalle de disfraz), navegaré primero a una unidad existente
- Vistas modales/diálogos se capturan tras abrirlos vía `browser--act`
- Si una captura falla (timeout, error), el manual mantiene un marcador legible y reporto al final qué quedó pendiente

### Archivo a producir

- `/mnt/documents/Manual_Funcional_Disfraces_Julissa_v2.docx` (versión nueva, conserva la v1 como respaldo)

QA obligatoria: convertiré el `.docx` final a imágenes y revisaré página por página antes de entregar — confirmando que cada pantallazo se ve nítido, no se desborda y queda en la sección correcta.

Sin cambios en el código del aplicativo.

