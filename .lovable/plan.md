
## Plan robusto: corregir lectura de QR impreso en Inventario

### Diagnóstico actual del problema
Con el código revisado, el fallo no parece estar en la consulta final del item, sino en la etapa previa de captura/interpretación del texto escaneado.

Hoy el flujo de Inventario es:
1. El escáner escribe texto en el `Input` de `InventoryList.tsx`
2. `useQRScanner` intenta detectar un UUID con `extractDisfrazIdFromScan`
3. Si lo detecta, hace la consulta por `id` y abre el detalle

El problema es que ese parser sigue siendo demasiado estricto:
- `src/hooks/useScannerInput.ts` solo reconoce `disfraz/{uuid}` o `disfraz-{uuid}`
- no acepta bien variantes reales como:
  - URL completa con parámetros
  - UUID suelto
  - texto con espacios/saltos de línea
  - prefijos o sufijos agregados por la pistola
  - posibles formatos alternos impresos o leídos parcialmente

Además, `InventoryList.tsx` no da diagnóstico visible cuando:
- el lector sí escribió algo
- pero el parser no lo reconoció
- y entonces para el usuario “no pasa nada”

### Qué se va a implementar

#### 1. Endurecer el parser QR
Actualizar `extractDisfrazIdFromScan` para soportar de forma robusta:
- URL completa del sistema
- `/disfraz/{uuid}`
- `disfraz-{uuid}`
- UUID solo
- UUID sin guiones
- entrada con espacios, tabs o saltos de línea
- texto con basura antes o después del UUID

En vez de depender de un único regex rígido, la idea es usar una estrategia escalonada:
1. normalizar `trim`
2. buscar patrón `disfraz/...`
3. si no existe, buscar UUID estándar
4. si no existe, buscar hex32 y convertirlo con `toUUID`

Esto protege los QRs ya impresos y mejora compatibilidad con la salida real del lector físico.

#### 2. Agregar diagnóstico explícito en Inventario
Modificar el flujo de escaneo para diferenciar claramente estos casos:
- QR leído pero formato no reconocido
- QR válido pero item no encontrado
- error de consulta
- éxito de lectura

Así dejamos de tener el escenario actual de “escaneó pero no hizo nada”, que es el principal dolor reportado.

#### 3. Blindar foco del input de escaneo
Reforzar en `InventoryList.tsx` que el campo de escaneo:
- entre con foco al abrir el módulo
- recupere foco al cerrar el detalle
- recupere foco después de error
- recupere foco después de escaneo exitoso

Esto es importante porque con lectores HID el sistema depende totalmente de que el cursor siga en el input correcto.

#### 4. Instrumentación temporal para cerrar el incidente
Agregar trazas temporales de diagnóstico en el flujo de escaneo:
- valor crudo recibido
- resultado del parser
- si llegó a consulta o no

No es para dejarlo como feature permanente, sino para validar en campo por qué algunas etiquetas impresas fallan y otras no.

#### 5. Mantener intacta la optimización ya lograda
No tocar la parte buena del rendimiento ya implementada en Inventario:
- `useRef` buffer en `useQRScanner`
- disparo inmediato
- caché con `staleTime`
- modal con skeleton

La corrección debe ir enfocada en robustez de reconocimiento, no en reintroducir latencia.

### Archivos a intervenir
- `src/hooks/useScannerInput.ts`
- `src/hooks/useQRScanner.ts`
- `src/components/inventory/InventoryList.tsx`

### Hallazgo importante del análisis
El QR impreso del sistema hoy se genera correctamente con:
- `APP_BASE_URL/disfraz/{id}` en `QRLabelPrint.tsx`
- misma base URL en `DisfrazDetail.tsx`

O sea: el problema más probable no es que la impresión esté mal construida, sino que el texto real que entrega la pistola no siempre coincide con lo que el parser espera actualmente.

### Resultado esperado
- mayor tolerancia a variaciones reales del escáner físico
- menos casos de “escaneo sin respuesta”
- diagnóstico claro para soporte
- compatibilidad con etiquetas ya impresas
- sin afectar datos, consultas ni lógica funcional existente

### Detalle técnico
```text
Estado actual:
Escáner HID -> Input -> parser rígido -> si no matchea, no pasa nada

Estado propuesto:
Escáner HID -> Input -> normalización -> parser robusto multi-formato
                              -> feedback claro
                              -> consulta por UUID
                              -> detalle con skeleton
```

### Riesgo
Bajo.
No cambia estructura de base de datos ni lógica de negocio.
El cambio es de robustez de captura y experiencia operativa.
