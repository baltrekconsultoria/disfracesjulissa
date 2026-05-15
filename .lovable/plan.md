## Objetivo
Reemplazar la lista actual de `CATEGORIAS_VESTUARIO` en `src/hooks/useDisfraces.ts` por la lista completa que aparece en la imagen del usuario, para que al dar de alta un disfraz tipo **Vestuario** el desplegable de Categoría muestre exactamente esas opciones.

## Cambio único

### `src/hooks/useDisfraces.ts`
Reemplazar el array `CATEGORIAS_VESTUARIO` actual (6 ítems) por la siguiente lista de 14 categorías, en MAYÚSCULAS (estándar del proyecto) y ordenadas alfabéticamente para consistencia con el resto de selects:

```ts
export const CATEGORIAS_VESTUARIO: string[] = [
  "ANIMALES",
  "ANIME",
  "ARTICULOS",
  "COMIDAS",
  "DEPORTE",
  "DIBUJOS ANIMADOS",
  "DISNEY",
  "INFANTIL",
  "NATURALEZA",
  "PELICULA",
  "PROFESIONES",
  "SEXY",
  "SUPERHEROES Y VILLANOS",
  "VIDEOJUEGOS",
];
```

## Lo que NO cambia
- `CATEGORIAS_MUNECO`, `SUBCATEGORIAS_VESTUARIO`, `SUBCATEGORIAS_MUNECO` y demás listas.
- Componentes UI (`DisfrazForm.tsx`), filtros, BD ni datos existentes.
- Registros previos con valores antiguos (ej. "DC", "MARVEL") siguen visibles en lectura — solo cambia lo que se ofrece al crear/editar.

## Nota
Si algún registro existente usa una categoría que ya no está en la lista, se mostrará igual el valor guardado pero al editar deberá elegirse uno de los nuevos valores.
