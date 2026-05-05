# Mejorar diferenciación de colores — Tendencia diaria

## Problema
En el gráfico "Tendencia diaria — Altas, Bajas y Movimientos" de Usabilidad del App, las tres líneas usan colores de la marca (`primary` terracota, `destructive` rojo, `accent` salvia) que se ven muy similares entre sí, dificultando distinguir cada serie.

## Cambio propuesto
Editar `src/components/dashboard/DailyOpsChart.tsx` y reemplazar los colores de las líneas por una paleta con alto contraste entre sí, manteniendo armonía con la identidad visual:

- **Altas** → Verde esmeralda (`#10B981`) — connota entrada / suma
- **Bajas** → Rojo coral (`#EF4444`) — connota salida / pérdida
- **Movimientos** → Azul índigo (`#6366F1`) — color totalmente distinto a los anteriores

Adicionalmente:
- Aumentar `strokeWidth` de 2 a 2.5 para mayor visibilidad
- Activar `dot={{ r: 3 }}` en lugar de `false` para que los puntos diarios sean identificables
- Mantener el resto del componente intacto (ejes, tooltip, leyenda)

## Alcance
- 1 archivo modificado: `src/components/dashboard/DailyOpsChart.tsx`
- No afecta a otros gráficos del dashboard ni a la paleta global de la app.
