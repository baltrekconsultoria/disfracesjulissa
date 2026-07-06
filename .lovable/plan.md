# Ajustar posición de la firma en el PDF

## Problema
En el contrato PDF, la imagen de la firma (Aceptado / Recibí) aparece **flotando muy por encima** de la línea horizontal. Debería descansar **sobre la línea**, como una firma real hecha con lapicero.

## Causa
En `ContractPDF.ts` (función `drawFirmas` → `drawSide`, línea ~713-719), la imagen se dibuja con:

```ts
doc.addImage(firma, "PNG", cx - boxW/2, y - boxH, boxW, boxH);
// boxW = 70, boxH = 18
```

Esto ubica el **borde inferior** de la imagen exactamente en `y` (la línea). Pero como el `SignaturePad` genera un PNG cuadrado con mucho espacio en blanco alrededor del trazo, visualmente la firma queda "flotando" muy arriba.

## Cambio propuesto

Un solo archivo, un solo bloque:

**`src/components/alquileres/ContractPDF.ts`** — dentro de `drawSide`:

1. Aumentar el ancho/alto del recuadro de la firma para aprovechar mejor el espacio (`boxW: 70 → 60`, `boxH: 18 → 22`).
2. Desplazar la imagen hacia abajo para que **cruce ligeramente la línea** (aprox. 4 mm por debajo), de modo que el trazo real quede apoyado sobre ella:

```ts
const boxW = 60;
const boxH = 22;
// Antes: y - boxH  (bottom exactamente en la línea → firma flota)
// Ahora: y - boxH + 4  (bottom 4mm bajo la línea → trazo se apoya en la línea)
doc.addImage(firma, "PNG", cx - boxW/2, y - boxH + 4, boxW, boxH, undefined, "FAST");
```

Aplica igual para "Aceptado" y "Recibí" (el mismo helper `drawSide` sirve a los dos).

## Sin cambios en

- Base de datos.
- `SignaturePad`, `FirmaClienteDialog`, wizard.
- Layout del resto del contrato (cláusulas, montos, textos).
- Nada de lógica de negocio.

## Verificación

Generar un contrato con firma real desde la app y confirmar visualmente que el trazo se apoya sobre la línea del bloque "Aceptado" y "Recibí".

Confirma para pasar a build mode.
