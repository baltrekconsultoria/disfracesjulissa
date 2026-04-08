
Veredicto

No: el plan anterior no es el definitivo.

No sería responsable decirte “sí, va a funcionar” porque, revisando el código actual, ese cambio principal ya está implementado y aun así el incidente sigue abierto. Eso significa que ese plan ya no alcanza por sí solo.

Por qué el plan actual no basta

- `src/hooks/useQRScanner.ts` ya no dispara detección en `onChange`; hoy detecta en `Enter/Tab`.
- `src/components/inventory/InventoryList.tsx` ya tiene apertura inmediata del detalle con loading y caché de 5 minutos.
- `src/components/inventory/QRLabelPrint.tsx` genera etiquetas con `disfrazId` (UUID), o sea que las etiquetas nuevas del aplicativo sí están en un formato correcto para lectura.
- La diferencia real que sigue viva es otra: Inventario usa un flujo propio (`useQRScanner`) y Lavandería usa un `onKeyDown` directo. No están usando exactamente el mismo camino de lectura.
- Además, en Inventario, si algo no entra por UUID, cae a búsqueda textual; en Lavandería sí existe una resolución operativa más directa.

Conclusión técnica real

El problema ya no parece ser “solo” la race condition vieja.  
El foco debe pasar a esto:

1. Inventario sigue teniendo una ruta de escaneo distinta a Lavandería.
2. El hook especial de Inventario es hoy el principal sospechoso porque solo vive allí.
3. Mientras Inventario no use el mismo patrón probado que sí funciona en Lavandería/Taller, el error puede seguir reapareciendo.

Plan definitivo propuesto

1. Alinear Inventario con el patrón que sí funciona
- Quitar la dependencia operativa de `useQRScanner` en `InventoryList.tsx`.
- Hacer que Inventario lea exactamente igual que Lavandería:
  - input controlado
  - `onKeyDown`
  - lectura del valor directo del DOM al presionar `Enter/Tab`
  - resolución inmediata del código escaneado

2. Mantener lo bueno que ya tiene Inventario
- Conservar el modal inmediato con skeleton/loading.
- Conservar la consulta con caché de 5 minutos.
- Conservar el refocus automático después del escaneo.

3. Endurecer la normalización del input
- En `src/hooks/useScannerInput.ts`, separar una utilidad para limpiar el texto del escáner antes de cualquier lógica.
- Usar esa misma normalización tanto para UUID como para fallback por SKU.
- Soportar de forma explícita:
  - UUID puro
  - URL/path legado
  - hex32
  - SKU `DJ-000197`

4. Corregir el fallback de Inventario
- Si no viene UUID pero sí viene un SKU exacto o un único resultado, Inventario debe abrir el detalle del disfraz, no solo filtrar la tabla.
- Dejar la búsqueda textual como comportamiento manual, no como única salida del escaneo.

5. Cerrar el incidente con validación real
- Probar con pistola CHZ 6007 y etiqueta impresa real en:
  - Inventario
  - Lavandería
  - Taller
  - Trazabilidad
- Validar etiquetas nuevas y antiguas.

Detalle técnico

```text
Estado actual:
Lavandería -> onKeyDown directo -> resuelve -> funciona
Inventario -> hook intermedio propio -> resuelve distinto -> falla intermitente

Estado objetivo:
Inventario -> mismo patrón que Lavandería
           -> misma normalización
           -> mismo criterio de resolución
           -> mismo cierre de foco/limpieza
```

Archivos a intervenir

- `src/components/inventory/InventoryList.tsx`
- `src/hooks/useScannerInput.ts`
- `src/hooks/useQRScanner.ts` (retirarlo del flujo o dejarlo fuera del camino crítico)
- opcionalmente extraer una utilidad compartida para Inventario y Lavandería

Criterio para considerar esto “definitivo”

Solo lo consideraría definitivo cuando se cumplan estas 6 condiciones:

- En Inventario, un QR impreso del sistema abre el disfraz al primer escaneo.
- El mismo código funciona igual en Lavandería.
- Un SKU como `DJ-000197` también resuelve correctamente.
- El input queda limpio después de cada lectura.
- El foco vuelve automáticamente al campo.
- Se valida con la pistola física real, no solo escribiendo o pegando texto.

Respuesta directa a tu pregunta

- No, el plan anterior no me parece el definitivo.
- Sí hay un plan más serio y más sólido: dejar de tratar Inventario como caso especial y alinearlo con el flujo que ya funciona en Lavandería, manteniendo el modal/caché de Inventario y endureciendo la normalización/fallback.
- No sería honesto prometerte 100% sin ejecutar y validar con la pistola física, pero con lo que muestra el código, este sí es el plan correcto para cerrar la causa restante y no seguir repitiendo el mismo parche.
