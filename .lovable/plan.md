

# Agregar Genero, Talla y Cantidad de Piezas a la etiqueta QR

## Que se va a hacer

Agregar una linea adicional debajo del nombre del disfraz en la etiqueta QR con la informacion de **Genero**, **Talla** y **Cantidad de Piezas**. Ejemplo: `M | Talla: L | 5 pzas`

## Cambios

### 1. `src/components/inventory/QRLabelPrint.tsx`

- Agregar nuevas props: `genero`, `talla`, `cantidadPiezas`
- Aumentar `TEXT_HEIGHT_PX` de 60 a 80 para acomodar la linea extra
- Agregar una tercera linea de texto en `buildLabelCanvas()` con formato: `GENERO | Talla: X | N pzas`
- Agregar la misma linea en la vista previa (preview) del dialogo
- Recalcular `LABEL_H_PX` y `LABEL_H_MM` con la nueva altura

### 2. `src/components/inventory/DisfrazForm.tsx` (registro/alta)

- Pasar las nuevas props al componente `QRLabelPrint`:
  - `genero`: tomado de `form.genero` (convertido a etiqueta legible usando `GENEROS`)
  - `talla`: tomado de `form.talla`
  - `cantidadPiezas`: tomado de `form.piezas.length`

### 3. `src/components/inventory/DisfrazDetail.tsx` (ver detalle)

- Pasar las nuevas props al componente `QRLabelPrint`:
  - `genero`: tomado de `generoLabel` (ya calculado en el componente)
  - `talla`: tomado de `disfraz.talla`
  - `cantidadPiezas`: se obtendra consultando las piezas del disfraz (usar el hook `usePiezas`)

## Resultado visual de la etiqueta

```text
+---------------------------+
|                           |
|        [QR CODE]          |
|                           |
|       DJ-000001           |
|   BRUJA HALLOWEEN         |
|  Fem | Talla: M | 3 pzas |
+---------------------------+
```

## Detalle tecnico

- La etiqueta sigue siendo compatible con la impresora termica 3NSTAR (203 dpi)
- El ancho se mantiene en 43mm
- La altura aumenta de ~50mm a ~53mm para acomodar la linea extra
- Se usa fuente mas pequena (~7pt) para la linea de detalles para que quepa bien
