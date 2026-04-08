
Veredicto

No sería honesto decirte “100% seguro” sin volver a validarlo con la pistola física en el entorno real. Pero sí te puedo decir esto con claridad: después de revisar el código actual, ya no estamos adivinando. Sí hay una causa técnica concreta todavía viva y sí hay un plan más sólido que los anteriores.

¿Sé cuál es el problema? Sí.

El problema más probable ya no es el parser del QR ni la base de datos.
La diferencia real entre módulos está en cómo capturan el escaneo antes de resolverlo.

Lo que vi en el código actual

- `InventoryList.tsx` ya no usa `useQRScanner`; hoy usa un input controlado con `searchInput`.
- Ese mismo `searchInput` sirve a la vez para:
  1. capturar lo que manda la pistola
  2. filtrar el inventario
  3. resetear paginación
  4. re-renderizar toda la vista grande de Inventario

- En cambio, en Lavandería el flujo está más separado:
  - `scanInput` captura lo escaneado
  - `scanFilter` aplica el filtro real después de resolver
  - no mezcla tanto la ráfaga HID con la búsqueda pesada del módulo

Diagnóstico técnico más fuerte

El módulo de Inventario sigue siendo frágil porque el escaneo entra en el mismo estado que mueve toda la tabla.
Con un escáner HID rápido, eso puede provocar:
- re-renders durante la ráfaga
- pérdida/truncado del valor completo
- parseo fallido
- caída silenciosa a “búsqueda por texto”

Además, en Inventario el fallback actual todavía no es suficientemente estricto:
- usa `ilike("sku", %raw%)`
- no normaliza el SKU antes del lookup
- si no resuelve, degrada a búsqueda textual en vez de marcar claramente “escaneo no reconocido”

Eso explica por qué el usuario siente “no leyó”, aunque técnicamente el input sí reciba algo.

Plan definitivo propuesto

1. Separar captura de escáner y búsqueda manual en Inventario
- En `src/components/inventory/InventoryList.tsx`, dejar de usar `searchInput` como canal directo de la pistola.
- Mantener un buffer/ref o reutilizar `useQRScanner` solo como motor de captura HID.
- La tabla de inventario no debe re-renderizarse por cada carácter del escáner.

2. Resolver el escaneo solo al final de la lectura
- Procesar únicamente en terminador:
  - `Enter`
  - `Tab`
  - endurecer también para `NumpadEnter`
- Nunca intentar que el escaneo “vaya filtrando” la tabla mientras entra.

3. Unificar la normalización del payload
- En `src/hooks/useScannerInput.ts`, exponer utilidades separadas:
  - normalizar texto escaneado
  - extraer UUID/URL/hex32
  - detectar SKU tipo `DJ-000197`
- Usar esa misma normalización en todos los módulos.

4. Corregir el resolver de Inventario
- Orden de resolución:
  1. UUID/URL/hex32
  2. SKU exacto normalizado
  3. solo si es búsqueda manual, usar filtro textual
- Para escaneo, no usar `%${raw}%` como primer criterio.
- Para escaneo, si no hay coincidencia exacta, mostrar error claro y limpiar input.
- No degradar silenciosamente un escaneo fallido a búsqueda libre.

5. Mantener lo bueno que ya existe
- conservar apertura de `DisfrazDetail`
- conservar skeleton/loading
- conservar caché de consulta
- conservar refocus automático al terminar

6. Endurecer la compatibilidad de etiquetas
- Seguir soportando:
  - UUID puro
  - URL antigua `/disfraz/<uuid>`
  - hex32
  - SKU `DJ-000197`
- Así cubrimos etiquetas antiguas y nuevas.

Archivos a intervenir

- `src/components/inventory/InventoryList.tsx`
- `src/hooks/useScannerInput.ts`
- `src/hooks/useQRScanner.ts` o una utilidad compartida nueva para captura/resolución
- opcional: alinear luego `Lavanderia.tsx`, `Recepcion.tsx`, `Trazabilidad.tsx`, `Movimientos.tsx` al mismo resolver

Qué NO volvería a hacer

- No volvería a mezclar el input del escáner con el filtro pesado de la tabla en Inventario.
- No volvería a dejar que un escaneo fallido termine como “solo búsqueda por texto”.
- No volvería a depender de `%raw%` como estrategia principal para SKU escaneado.

Criterio real para darlo por cerrado

Solo lo consideraría resuelto cuando se cumplan estas validaciones:

- En Inventario, un QR impreso abre el disfraz al primer escaneo.
- En Inventario, un SKU como `DJ-000197` también resuelve correctamente.
- En Lavandería, el mismo código sigue funcionando igual.
- El input se limpia después de cada lectura.
- El foco vuelve solo al campo.
- Un escaneo no reconocido muestra error explícito, no búsqueda silenciosa.
- Se valida con la pistola CHZ 6007 y etiquetas impresas reales.

Conclusión directa

No te diría “100% garantizado” solo por prometer.
Sí te diría que este plan es más serio porque ataca la diferencia real que todavía queda en el código: Inventario sigue mezclando captura HID con estado de búsqueda pesada del módulo, y Lavandería no.

Si quieres el plan realmente definitivo, este es:
desacoplar captura del escáner del filtro de Inventario, resolver con normalización única y tratar el escaneo como operación transaccional, no como texto libre.
