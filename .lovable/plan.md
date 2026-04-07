
Plan completo para cerrar el incidente del QR y dejarlo estable de verdad

Diagnóstico real del código actual
- Hoy el sistema no tiene un solo flujo de escaneo:
  - `InventoryList.tsx` sí usa `useQRScanner`
  - `Recepcion.tsx`, `Lavanderia.tsx`, `Taller.tsx`, `Trazabilidad.tsx` y `Movimientos.tsx` siguen con lógica antigua de `onChange + setTimeout(200) + fetchDisfrazById`
- Eso explica por qué “a veces sí / a veces no”: cada módulo se comporta distinto frente a la misma pistola.
- El parser actual en `useScannerInput.ts` mejoró, pero todavía limpia solo algunos caracteres de control (`\r \n \t \0`). Si el lector manda prefijos/sufijos HID no visibles, el QR puede no reconocerse.
- El foco no está blindado: en casi todos los módulos depende solo de `autoFocus`, y eso no garantiza que el input siga activo después de modales, clics o cambios de pantalla.
- Los QR impresos nuevos siguen siendo pesados para pistola: en `QRLabelPrint.tsx` se genera `URL completa + nivel H` en 35 mm. Eso aumenta densidad y puede provocar que la pistola ni siquiera decodifique el símbolo.
- Hay además una advertencia de refs en runtime dentro de Inventario; no es necesariamente la causa principal, pero sí indica que aún hay inestabilidad en el árbol del módulo y debe corregirse como parte del cierre.

Qué se va a implementar
1. Unificar el motor de escaneo en toda la app
- Convertir `useQRScanner.ts` en el único flujo válido para todos los campos de escaneo.
- Soportar terminadores típicos del lector: `Enter`, `NumpadEnter` y `Tab`.
- Mantener buffer con `useRef`, detección inmediata cuando el UUID quede completo, cooldown post-lectura y limpieza segura.
- Eliminar código muerto/inconsistente del hook (`debounceMs` no usado, timers heredados que ya no aportan).

2. Endurecer el parser para pistolas HID reales
- En `useScannerInput.ts` ampliar la normalización para limpiar todos los caracteres ASCII de control no imprimibles, no solo 4 casos.
- Mantener compatibilidad con:
  - URL completa antigua
  - `/disfraz/{uuid}`
  - `disfraz-{uuid}`
  - UUID solo
  - UUID sin guiones
  - basura antes o después del código

3. Reemplazar la lógica vieja en todos los módulos con scanner
- Refactorizar:
  - `src/pages/Recepcion.tsx`
  - `src/pages/Lavanderia.tsx`
  - `src/pages/Taller.tsx`
  - `src/pages/Trazabilidad.tsx`
  - `src/pages/Movimientos.tsx`
  - revisar y ajustar `src/components/inventory/InventoryList.tsx`
- Quitar de esos módulos:
  - `setTimeout(..., 200)`
  - detección por carácter con query inmediata
  - dobles consultas innecesarias
  - comportamiento distinto entre pantallas
- Dejar un solo patrón:
```text
scanner HID -> parser robusto -> detección única -> consulta única -> acción del módulo
```

4. Blindar foco operativo
- En cada campo de escaneo usar ref persistente real, no solo `autoFocus`.
- Recuperar foco después de:
  - escaneo exitoso
  - escaneo inválido
  - cierre de modal
  - error
  - completar una acción operativa
- Mostrar un indicador visible tipo:
  - “Scanner listo”
  - “Haz clic para reactivar scanner”
- Evitar fallas silenciosas cuando la pistola escribe fuera del input.

5. Separar bien QR de búsqueda manual
- Si entra un QR válido: procesar inmediatamente.
- Si no entra QR válido: solo entonces permitir búsqueda manual por SKU/nombre.
- Bloquear que residuos del lector terminen lanzando búsquedas falsas.

6. Corregir la estrategia de QR para que los nuevos sí lean mejor
- Cambiar los QR nuevos en:
  - `src/components/inventory/QRLabelPrint.tsx`
  - `src/components/inventory/DisfrazDetail.tsx`
- En vez de codificar la URL completa, codificar solo el `UUID` del disfraz.
- Bajar la densidad del símbolo usando una corrección menos agresiva para impresión térmica interna.
- Mantener el parser compatible con los QR antiguos para no romper lo ya emitido.

7. Resolver el problema de los QR ya impresos
- Si una etiqueta antigua fue generada con símbolo demasiado denso, ningún cambio en la app podrá hacer que la pistola lea algo que no logra decodificar físicamente.
- Por eso el cierre real debe incluir una ruta de migración:
  - mantener lectura de QR antiguos cuando el lector sí entregue texto
  - permitir reimpresión rápida de etiquetas existentes con formato nuevo liviano
- Así garantizamos:
  - QR antiguos: compatibilidad lógica
  - QR nuevos y reimpresos: mejor legibilidad física

8. Instrumentación temporal para cerrar el incidente
- Agregar trazas temporales del flujo:
  - texto crudo recibido
  - texto saneado
  - UUID extraído
  - terminador recibido
  - si hubo consulta
  - si hubo hallazgo o no
- Esto se deja temporalmente para validar en campo el CHZ 6007 y luego se reduce o se deja solo en desarrollo.

9. Corregir la advertencia de refs en Inventario
- Revisar el árbol de `InventoryList.tsx` y sus hijos para eliminar el warning actual de refs.
- Objetivo: no dejar componentes de Inventario con comportamiento de DOM/ref dudoso mientras estabilizamos foco y escaneo.

Archivos principales a intervenir
- `src/hooks/useScannerInput.ts`
- `src/hooks/useQRScanner.ts`
- `src/components/inventory/InventoryList.tsx`
- `src/pages/Recepcion.tsx`
- `src/pages/Lavanderia.tsx`
- `src/pages/Taller.tsx`
- `src/pages/Trazabilidad.tsx`
- `src/pages/Movimientos.tsx`
- `src/components/inventory/QRLabelPrint.tsx`
- `src/components/inventory/DisfrazDetail.tsx`

Resultado esperado
- Un solo comportamiento de escaneo en toda la app
- Menos “no pasa nada” por pérdida de foco
- Compatibilidad con QR antiguos cuando sí son decodificados por la pistola
- QR nuevos mucho más fáciles de leer
- Sin cambios en datos ni estructura de base de datos

Detalle técnico
```text
Problema actual:
módulos distintos + parser incompleto + foco frágil + QR impreso denso

Estado final buscado:
un motor HID único
+ parser endurecido
+ foco persistente
+ consulta única por lectura
+ QR nuevo de baja densidad
+ reimpresión de etiquetas antiguas problemáticas
```

Riesgo
- Bajo a medio.
- No toca datos ni reglas de negocio.
- El cambio es transversal, pero justamente eso es lo que falta para dejar de repetir el incidente.
