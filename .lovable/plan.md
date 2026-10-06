# Plan de pruebas QA — Botón "Disfraz a pedido" (Inventario)

## Hallazgo previo (importante)

La ventana de alta rápida **no guarda borrador** hoy: un clic fuera del cuadro, la tecla Escape o cerrar la pestaña **pierde todo lo escrito** (nombre, talla, piezas). El asistente de alquileres sí tiene borrador automático; esta ventana no. El plan incluye probar esto y, como parte del endurecimiento para temporada alta, agregarle el mismo guardado automático.

## Objetivo

Verificar que el alta rápida frente al cliente sea ágil, no pierda información y conecte bien con el módulo de Alquileres, bajo todos los casos reales de uso en temporada alta (prisa, errores de tipeo, interrupciones, doble clic, mala señal).

## Bloque 1 — Endurecimiento previo (código)

1. **Borrador automático de la ventana**: guardar el avance (nombre, género, talla, precio, piezas, más datos) cada ~250 ms y al cerrar/interrumpir, aislado por usuario, con aviso "Tienes un borrador sin terminar: ¿continuar?" al reabrir. Misma técnica que el borrador del wizard de alquileres.
2. **Confirmación al cerrar con datos**: si hay algo escrito y el usuario hace clic fuera, Escape o Cancelar, preguntar "¿Descartar este disfraz a pedido?" antes de perderlo.
3. **Protección contra doble clic**: los botones Guardar / Guardar y alquilar ya se deshabilitan mientras guarda; verificar que no se puedan crear dos disfraces iguales por doble toque en celular.
4. Limpiar el borrador al guardar con éxito o al descartar explícitamente.

## Bloque 2 — Casos de prueba funcionales (como usuario humano)

### Flujo feliz
- Abrir Inventario → botón "Disfraz a pedido" → la ventana abre con foco en Nombre.
- Escribir "mago oscuro" → se convierte a MAYÚSCULAS automáticamente.
- Elegir género Adulto → tallas de adulto; cambiar a Niño → la talla se reinicia y muestra tallas de niño.
- Agregar piezas con un toque (CAPA, GORRO, VARITA) → aparecen como chips; quitar una con la X.
- Buscar pieza no frecuente ("escoba") → aparece en resultados; Enter agrega el primer resultado.
- Escribir una pieza que no existe en el catálogo → Enter la agrega como pieza libre en mayúsculas.
- Guardar → aparece el código DJ-XXXXXX y la ventana de etiqueta QR; el disfraz queda en Inventario con estado Disponible, condición Nuevo, categoría Otros / FANTASÍA / PERSONAJE INVENTADO.

### Guardar y alquilar (conexión entre módulos)
- Guardar y alquilar → tras cerrar la etiqueta QR, redirige a Alquileres con el asistente abierto y el disfraz recién creado **ya precargado** en el paso de selección.
- Completar el alquiler normal hasta el final → el disfraz pasa a estado Alquilado/Reservado correctamente.

### Validaciones (no debe dejar avanzar)
- Guardar sin nombre → mensaje "Escribe el nombre del disfraz".
- Guardar sin talla → "Elige la talla".
- Guardar sin piezas → "Agrega al menos una pieza".
- Precio con texto o negativo → no rompe; se guarda vacío o válido.

### Duplicados
- Crear "MAGO OSCURO" talla M dos veces → la segunda vez advierte que ya existe (muestra el SKU) y pide confirmación antes de crear otro igual.

### Interrupciones (el corazón de este pedido)
- Escribir nombre + piezas → **clic fuera del cuadro** → con el endurecimiento: pide confirmación; al reabrir, ofrece continuar el borrador con todo intacto.
- Escribir datos → presionar **Escape** → igual que arriba.
- Escribir datos → **cerrar la pestaña / recargar** → al volver a Inventario y abrir el botón, el borrador sigue ahí.
- Escribir datos → cambiar de módulo (menú lateral) → al volver, el borrador persiste.
- Borrador de un usuario no debe aparecer en la sesión de otro usuario (aislamiento por DNI de usuario).

### Opciones avanzadas
- "Más datos (opcional)" cerrado → muestra resumen de ubicación reciente y categoría estándar.
- Abrirlo → cambiar categoría, temporada, subcategorías y ubicación → se guardan en el disfraz.
- Sin ubicación → el disfraz se crea "sin asignar" y luego se puede ubicar desde Inventario.

### QR e impresión
- Tras guardar, la etiqueta QR muestra el código correcto y cantidad de piezas.
- Cerrar la etiqueta sin imprimir → el disfraz ya existe igual (no se pierde).

### Temporada alta (estrés)
- Crear 5 disfraces seguidos rápido → cada uno con SKU distinto, sin duplicados ni errores.
- Doble clic rápido en Guardar → solo se crea un disfraz.
- Uso desde celular/tablet: botones alcanzables, chips de piezas tocables, teclado no tapa el botón Guardar.

## Bloque 3 — Verificación técnica

- Tests automáticos nuevos: validación de campos, piezas libres, duplicado con confirmación, borrador (guardar/restaurar/limpiar/aislar por usuario), navegación "Guardar y alquilar".
- Suite completa verde (hoy 386 tests) + typecheck + build.
- Prueba visual con navegador automatizado del flujo completo: abrir → llenar → interrumpir → recuperar → guardar → alquilar.

## Qué NO se toca

- Alta normal de 4 pasos (siguen coexistiendo).
- Estructura de base de datos: mismo registro, mismos campos, sin SQL nuevo.
- Flujo de Alquileres, Recepción, Kommo, pagos: sin cambios.

## Entregable

Ventana endurecida con borrador + confirmación de cierre, suite de tests ampliada y evidencia de cada caso probado. Sin publicar hasta que lo indiques.
