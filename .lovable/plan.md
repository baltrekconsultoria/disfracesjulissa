

## Plan: Dos botones para agregar piezas — lista predefinida + artículo libre

### Cambio

Modificar `src/components/inventory/alta/PiezasBuilder.tsx`:

1. **Definir lista de piezas predefinidas** como constante:
   `CABEZA, CUERPO, ZAPATOS, ENTERIZO, POLO, CAMISA, BLUSA, SHORT, PANTALÓN, VESTIDO, TÚNICA`

2. **Reemplazar el botón único "Agregar Pieza"** por dos botones:
   - **"Agregar Pieza"** → Abre un Select/dropdown con las 11 opciones predefinidas. Al seleccionar una, se agrega una pieza con ese nombre ya seteado.
   - **"Agregar Artículo"** → Agrega una pieza con nombre vacío (input libre para digitar manualmente), igual que el comportamiento actual.

3. **Implementación del dropdown**: Usar un `Popover` + lista de opciones (o un `Select` inline) que al hacer click en "Agregar Pieza" muestre las opciones y al seleccionar una, inserte la pieza con `nombre_pieza` ya completado en mayúsculas.

4. El campo `nombre_pieza` en cada fila seguirá siendo editable para ambos casos.

### Archivo afectado
- `src/components/inventory/alta/PiezasBuilder.tsx`

