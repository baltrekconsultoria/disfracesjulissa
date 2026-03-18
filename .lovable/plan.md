

## Verificación: Scanner QR en todos los módulos

He revisado el código de todos los módulos y confirmo que la lógica de escaneo QR ya está implementada de forma consistente en los **6 módulos** del aplicativo:

### Estado actual por módulo

| Módulo | Archivo | Comportamiento al escanear QR |
|--------|---------|-------------------------------|
| **Inventario** | `InventoryList.tsx` | Abre detalle del disfraz directamente |
| **Recepción** | `Recepcion.tsx` | Busca alquiler activo del disfraz y lo selecciona automáticamente |
| **Lavandería** | `Lavanderia.tsx` | Filtra la tabla por `disfraz_id` + muestra badge con SKU/nombre |
| **Taller** | `Taller.tsx` | Filtra la tabla por `disfraz_id` + muestra badge con SKU/nombre |
| **Movimientos** | `Movimientos.tsx` | Filtra por SKU del disfraz escaneado |
| **Trazabilidad** | `Trazabilidad.tsx` | Selecciona el disfraz y muestra su historial completo |

### Lógica compartida (`useScannerInput.ts`)

Todos usan la misma función central:
- `extractDisfrazIdFromScan(input)` — Regex que extrae UUID de URLs tipo `/disfraz/{uuid}`
- `fetchDisfrazById(id)` — Consulta el disfraz por UUID
- Si el input no es una URL QR, se trata como búsqueda manual por SKU

### No se requieren cambios de código

La funcionalidad está completa y consistente. Para verificar el funcionamiento real, necesito que pruebes en el preview escaneando un QR con la pistola láser en cada módulo. Yo no puedo simular el escáner físico desde aquí, pero puedo usar el navegador para probar ingresando manualmente una URL tipo QR en los campos de búsqueda.

### Propuesta

Si lo deseas, puedo probar con el navegador integrado ingresando una URL de ejemplo (como `https://disfracesjulissa.lovable.app/disfraz/{uuid-real}`) en el campo de búsqueda de cada módulo para confirmar que el filtrado funciona correctamente. Para esto necesitaría que me proporciones un UUID real de un disfraz existente, o puedo consultar uno de la base de datos.

