# Agregar campo de cantidad al editar disfraz

## Contexto

Hoy, en `DisfrazForm.tsx` (Paso 1 · Identificación), el campo **"Cantidad de Disfraz a registrar"** solo se muestra cuando `!isEditing` (alta nueva). Si el usuario olvidó poner la cantidad al dar de alta, no tiene forma de agregar unidades hermanas desde la edición y debe volver a hacer altas manuales.

## Cambio propuesto

Mostrar el control de cantidad también en modo **edición**, pero con semántica clara: **"Agregar unidades adicionales"** (no modifica la unidad actual, solo crea hermanas idénticas).

### Comportamiento en edición

- **Etiqueta:** "Agregar unidades adicionales" (en lugar de "Cantidad de Disfraz a registrar").
- **Valor inicial:** `0` (rango 0–49). Si el usuario lo deja en 0, no se crea nada nuevo: la edición funciona igual que hoy.
- **Texto auxiliar:** "Se crearán N unidades hermanas con el mismo Nombre, Categoría, Talla, Género y Ubicación, cada una con su propio SKU y QR independientes."
- **Al guardar:**
  1. Se actualiza la unidad actual con los cambios del formulario (igual que hoy).
  2. Si `unidades_adicionales > 0`, se ejecuta el mismo bucle de inserción que ya existe para alta múltiple (`for (let u = 0; u < cantidad; u++)`), reutilizando todos los datos del formulario (incluidas piezas y ubicación), generando SKU nuevo por cada una.
  3. Toast final: "Disfraz actualizado y N unidades adicionales creadas".

### En alta nueva

Sin cambios: sigue mostrándose "Cantidad de Disfraz a registrar" con valor inicial 1.

## Archivos a tocar

- `src/components/inventory/DisfrazForm.tsx`
  - Quitar el `!isEditing` que envuelve el bloque de cantidad (líneas 399–426).
  - Renderizar etiqueta/texto distinto y rango distinto según `isEditing`.
  - En el handler de guardado en modo edición, después del `updateDisfraz`, si `cantidad > 0` ejecutar el mismo bucle de creación de hermanas que ya existe para alta múltiple.
  - Resetear `cantidad` a `0` al abrir en modo edición (línea ~101).

## Lo que NO cambia

- Esquema de base de datos.
- Flujo de alta nueva.
- Lógica de duplicados / índice único (las hermanas siempre se permiten con cantidad > 1).
- Componente `UbicacionQuickSelect` ni piezas.
