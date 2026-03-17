

## Plan: Mejorar módulo Trazabilidad QR con línea de tiempo estandarizada y resumen

### 1. Reestructurar hook `src/hooks/useTrazabilidad.ts`

**Nuevo modelo de `TimelineEvent`** con campos adicionales:
- `esAutomatico: boolean` — para identificar eventos generados por el sistema
- `costo?: number` — cobro adicional asociado
- `usuario?: string` — nombre del usuario que generó el evento (resolver desde profiles)

**Mejorar mapeo de eventos** para generar descripciones claras y estandarizadas:
- **Movimientos**: Mapear cada `tipo` a título legible:
  - `entrada` → "Entrada por devolución"
  - `envio_lavanderia` → "Envío a lavandería"
  - `retorno_lavanderia` → "Retorno de lavandería → Inventario"
  - `envio_taller` → "Envío a taller"
  - `retorno_taller` → "Retorno de taller → Inventario"
  - `transferencia` → "Transferencia de ubicación"
- Detectar eventos automáticos por motivo (contiene "Auto desde" o "Desde taller")
- **Alquileres**: Título según estado (`activo` → "Alquiler activo", `devuelto` → "Devolución completada", `observado` → "Devolución con daños detectados")
- **Lavandería**: Título según estado (`pendiente` → "Pendiente de lavandería", `en_proceso` → "Lavado en proceso", `completado` → "Lavado completado")
- **Taller**: Título según estado (`pendiente` → "Pendiente de reparación", `en_reparacion` → "Reparación en proceso", `completado` → "Reparación completada")

**Nueva query de resumen** dentro del mismo hook que retorne:
- Estado actual del disfraz
- Total de alquileres
- Total de reparaciones (órdenes taller)
- Última fecha de mantenimiento (última orden lavandería o taller completada)

Resolver nombres de usuario: consultar `profiles` para los `user_id` de movimientos, órdenes lavandería y órdenes taller.

### 2. Rediseñar `src/pages/Trazabilidad.tsx`

**Tarjeta de resumen** (encima de la línea de tiempo):
- 4 indicadores: Estado actual (badge con color), Total alquileres, Total reparaciones, Último mantenimiento
- Disposición horizontal en cards compactas

**Línea de tiempo mejorada**:
- Colores específicos por módulo con clases Tailwind directas:
  - Alquiler: `border-l-orange-500`, icono naranja
  - Movimiento: `border-l-blue-500`, icono azul  
  - Lavandería: `border-l-green-500`, icono verde
  - Taller: `border-l-red-500`, icono rojo
  - Inventario: `border-l-gray-400`, icono gris
- Badge de "Sistema" si `esAutomatico === true`
- Mostrar usuario (nombre) cuando disponible
- Mostrar costo adicional cuando aplique (formato moneda S/)
- Línea vertical continua conectando todos los eventos

### Archivos afectados
- `src/hooks/useTrazabilidad.ts` — reestructurar eventos, agregar resumen, resolver usuarios
- `src/pages/Trazabilidad.tsx` — tarjeta resumen + timeline rediseñada con colores y etiquetas

