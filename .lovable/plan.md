# Subir o bajar el precio de TODO el inventario por porcentaje

## La idea en una frase
Un botón **"Ajustar precios"** en Inventario. El cliente elige un porcentaje, ve el resultado, confirma, y el cambio se aplica a **todo el inventario activo**. Siempre queda registrado y se puede deshacer.

**No hay filtros ni grupos.** El ajuste siempre aplica a todo el inventario, y la pantalla lo dice claramente para que nadie se confunda.

## Pautas de Apple aplicadas (Human Interface Guidelines)
Revisamos las guías oficiales de Apple (Alertas, Botones, Hojas de acción, Deshacer):
- **Que el resultado se pueda prever:** antes de aplicar, se muestra qué va a pasar.
- **Confirmar solo lo importante:** una sola confirmación, porque el cambio afecta a todo el inventario.
- **Botones con nombre claro:** el botón dice la acción y el valor ("Subir 10%"), no "Aceptar" ni "Sí".
- **Cancelar siempre visible** y separado del botón principal.
- **Deshacer fácil**, diciendo exactamente qué se va a revertir ("Deshacer +10% del 16/10").
- **Mostrar el resultado** al terminar, para que nadie repita el cambio sin querer.
- Lenguaje simple, sin términos técnicos.

## Cómo se ve (3 pasos, una ventana)
1. **¿Cuánto?**
   Título fijo: **"Ajuste para todo el inventario"**.
   Botones rápidos **5% · 10% · 15% · 20%** u "Otro". Selector **Subir / Bajar**.
2. **Revisa**
   "Se actualizarán **1,053 disfraces** (todo el inventario activo)."
   "45 disfraces sin precio no cambian."
   Tres ejemplos: *Spiderman L — S/ 80 → S/ 88*.
   Motivo opcional ("Aumento de temporada").
3. **Confirma**
   Alerta de Apple: "¿Subir 10% el precio de todo el inventario?"
   Botones: **Cancelar** | **Subir 10%**.

Al terminar: "Se actualizaron 1,053 precios" con **Deshacer**.

## Trazabilidad: "Historial de precios"
Cada ajuste aparece como una tarjeta:
- Fecha, hora y **quién** lo hizo.
- Porcentaje, cantidad de disfraces y motivo.
- **Ver detalle:** cada disfraz con precio antes → después, descargable en Excel.
- **Deshacer:** devuelve los precios exactos de ese ajuste.

La ficha de cada disfraz también muestra su historial de precios.

## Iterativo
- Cada ajuste se calcula sobre el **precio actual**. Por ejemplo, +10% y luego +5% se acumulan, y el historial muestra cada paso.
- Al deshacer un ajuste antiguo, el sistema avisa si hubo cambios después. Solo revierte los disfraces que nadie tocó luego, para no pisar nada.

## Seguridad
- Solo personas autorizadas ven el botón, y el servidor lo vuelve a verificar.
- Límite por ajuste (sugerido ±50%) para evitar errores de dedo.
- Se aplica todo o nada; nunca queda a medias.
- **Los contratos y alquileres ya hechos mantienen su precio.**

## Qué necesitamos que confirme el cliente
1. **Redondeo:** ¿precios enteros, terminados en 0 o en 5?
2. **Quién puede usarlo:** solo administrador u otras personas (nombres).
3. **Límite máximo** por ajuste (sugerimos 50%).

## Detalles técnicos (interno)
- Tablas `ajustes_precio` (lote: usuario, %, motivo, conteo, fecha, revertido) y `ajustes_precio_detalle` (disfraz, precio_anterior, precio_nuevo), con RLS y GRANTs.
- RPC `previsualizar_ajuste_precio(pct, redondeo)` de solo lectura, y RPC `aplicar_ajuste_precio(pct, redondeo, motivo)` SECURITY DEFINER. Ambas sin parámetros de filtro: siempre aplican a todos los activos con precio no nulo. Validan admin o `has_permission('inventario','precios')` y el límite, y se ejecutan en una sola transacción.
- RPC `revertir_ajuste_precio(lote_id)`: restaura solo las filas cuyo precio actual sigue igual a `precio_nuevo` e informa las omitidas.
- Los alquileres guardan su propio monto; una prueba confirma que no cambian.
- Pruebas: cálculo de %, redondeo, acumulado, límite, permiso denegado, deshacer parcial y contratos intactos.
