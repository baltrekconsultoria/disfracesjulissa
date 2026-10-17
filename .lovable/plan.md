# Subir o bajar precios por porcentaje a todo el inventario

## La idea en una frase
Un botón **"Ajustar precios"** en Inventario: el cliente elige un porcentaje, ve cómo quedarán los precios, confirma, y todo queda registrado y se puede deshacer.

## Cómo se ve (estilo iPhone)
Una sola ventana, tres pasos, un botón principal por paso.

1. **¿Cuánto?**
   Botones rápidos: **+5%  +10%  +15%  +20%**, o escribir otro valor. Interruptor **Subir / Bajar**.
   Opcional: "Aplicar a" **Todo** (por defecto), o solo Vestuario, Muñeco, Adulto o Niño.
2. **Revisa**
   "Cambiarán **1,053** disfraces. 45 sin precio no se tocan."
   Tres ejemplos: *Spiderman L — S/ 80 → S/ 88*.
   Precios redondeados (por ejemplo, terminados en 0 o 5).
3. **Confirma**
   Botón **"Aplicar +10%"**. Para evitar errores, pide escribir el porcentaje o mantener presionado el botón (como en el iPhone).

Al terminar: aviso "Se actualizaron 1,053 precios" con **Deshacer**.

## Historial de cambios (la trazabilidad)
Una pestaña **"Historial de precios"** muestra cada ajuste como una tarjeta:
- Fecha, hora y **quién** lo hizo.
- Porcentaje aplicado, a qué grupo y cuántos disfraces.
- Motivo (campo corto, opcional: "Aumento temporada Halloween").
- Botón **"Ver detalle"**: lista de cada disfraz con precio antes → después, descargable en Excel.
- Botón **"Deshacer"**: devuelve los precios exactos de ese ajuste.

En la ficha de cada disfraz aparece también su historial de precios.

## Iterativo (aplicar varias veces sin perder el control)
- Cada ajuste se calcula sobre el **precio actual**: +10% y luego +5% se acumulan, y el historial lo muestra paso a paso.
- Se puede deshacer el último ajuste. Si después hubo otro ajuste o un cambio manual, el sistema avisa y deshace solo los disfraces que no se tocaron después, para no pisar nada.

## Seguridad
- Solo administradores (y quien el cliente autorice) ven el botón; el servidor lo vuelve a verificar.
- Límite por ajuste (por ejemplo, máximo ±50%) para evitar errores de dedo.
- Todo se aplica en un solo paso: se actualiza todo o nada.
- **Los contratos y alquileres ya hechos conservan su precio.**

## Qué necesitamos que confirme el cliente
1. **Redondeo:** ¿precios enteros, terminados en 0 o en 5?
2. **Quién puede usarlo:** solo administrador u otras personas (nombres).
3. **Límite máximo** por ajuste (sugerimos 50%).
4. ¿Quiere filtrar por grupo (tipo, adulto/niño) o solo "todo el inventario"?

## Detalles técnicos (interno)
- Tablas nuevas: `ajustes_precio` (lote: usuario, %, filtro, motivo, conteo, fecha, estado revertido) y `ajustes_precio_detalle` (disfraz, precio_anterior, precio_nuevo). RLS + GRANTs; lectura para usuarios con permiso de inventario.
- RPC `aplicar_ajuste_precio(pct, filtro, redondeo, motivo)` SECURITY DEFINER: valida `has_role admin` o `has_permission('inventario','precios')`, límite de %, actualiza en una sola transacción solo activos con precio no nulo, inserta lote y detalle.
- RPC `previsualizar_ajuste_precio(...)` de solo lectura: conteo y muestras.
- RPC `revertir_ajuste_precio(lote_id)`: restaura solo filas cuyo precio actual sigue igual a `precio_nuevo`; reporta las omitidas; marca lote revertido.
- Alquileres guardan su propio monto, por lo que no se ven afectados (se verifica en pruebas).
- Registro adicional en `audit_log` mediante triggers existentes.
- Pruebas: cálculo de %, redondeo, acumulado de dos ajustes, límite, permiso denegado, deshacer parcial y contratos intactos.
