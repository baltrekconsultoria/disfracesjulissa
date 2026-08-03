# Corregir el rango de fechas en Usabilidad

## Problema confirmado

En `src/hooks/useDashboardMetrics.ts` la consulta primero llama a la función `dashboard-metrics` **sin enviar las fechas** (`supabase.functions.invoke(...)` no admite query params). Como esa llamada responde correctamente, nunca se ejecuta la segunda llamada — la única que sí envía `from` y `to`.

Al no recibir fechas, el backend aplica su valor por defecto: los últimos 30 días. Por eso, aunque se seleccione 01–31 de julio, los gráficos muestran del 04-07 al 03-08.

## Solución

1. **`src/hooks/useDashboardMetrics.ts`**: eliminar el intento inicial con `functions.invoke` y hacer siempre la llamada directa con `?from=...&to=...`, tal como ya hace `useModuleUsageByUser`. Mantener el manejo de errores (mensaje claro si la respuesta no es 200) y el `staleTime`.

2. **Coherencia del rango en pantalla**: la tarjeta "Actividad total por día" y las series de altas/bajas/movimientos pasarán a reflejar exactamente el rango elegido, ya que el backend recorta por `from`/`to`.

3. **Verificación**: comprobar en el preview con rango 01–31 jul que el eje X inicia en 07-01 y termina en 07-31, y que "Top 5 usuarios" y "Actividad por módulo" cambian al variar el rango.

## Nota

Las tarjetas "Activos hoy / semana / mes" seguirán siendo relativas a la fecha actual (DAU/WAU/MAU), no al rango — es su definición estándar. Si prefieres que también respondan al filtro, lo indico y lo ajusto.
