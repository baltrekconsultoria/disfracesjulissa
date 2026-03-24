

## Análisis: Ciclo Taller ↔ Lavandería

### Hallazgo

Revisé el código actual de `src/pages/Taller.tsx` (líneas 136-155) y **ambos botones ya están implementados** para todas las órdenes en estado "en_reparacion", sin importar el origen:

- "Enviar a Lavandería" (siempre visible)
- "Finalizar → Inventario" (siempre visible)

Los hooks `useCompletarTaller` y `useCompletarLavanderia` también soportan el ciclo bidireccional: Taller → Lavandería → Taller → Lavandería, sin límite de iteraciones.

### Verificación actual

Hay una orden activa ahora mismo:
- **DJ-000002** (ALEX EL LEÓN AMARILLO) — estado: `en_reparacion`, origen: `lavanderia`

Esta orden **debería mostrar ambos botones** en el diálogo de detalle.

### Sobre la data existente

Las 17 órdenes de taller completadas con origen "lavandería" todas fueron enviadas a **inventario** (estado_alquiler = disponible). Si alguna de estas debería haber ido a lavandería en su lugar, necesitaría saber cuáles para crear las órdenes de lavandería correspondientes.

### Propuesta

Dado que el código ya soporta el flujo bidireccional completo, sugiero:

1. **Verificar en el preview** — Abrir el módulo Taller, hacer clic en la orden de DJ-000002 y confirmar que ambos botones ("Enviar a Lavandería" y "Finalizar → Inventario") aparecen
2. **Si los botones NO aparecen** — Indicármelo para investigar un posible bug de renderizado
3. **Si hay data existente que corregir** — Indicarme qué disfraces deben enviarse a lavandería para crear las órdenes manualmente

No se requieren cambios de código ya que la funcionalidad está implementada.

