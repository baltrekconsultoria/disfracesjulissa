## Problema

En el encabezado del PDF el título **CONTRATO** se superpone con la línea **"JULISSA S.A.C."**. La razón: la columna izquierda (logo + nombre de empresa a 13pt bold) y la columna central (CONTRATO a 22pt) usan posiciones fijas sin medir el ancho real del texto, así que al renderizar a la fuente helvetica de jsPDF se solapan.

## Cambios (solo en `drawHeader` de `src/components/alquileres/ContractPDF.ts`)

1. **Reducir y separar la columna izquierda de empresa**
   - Bajar `"DISFRACES COMERCIAL"` y `"JULISSA S.A.C."` de 13pt a 11.5pt bold.
   - Mantener `MUÑECOS PUBLICITARIOS` a 8pt.
   - Limitar el ancho disponible para esa columna a `centerX - (M+30) - 4mm` y aplicar `splitTextToSize` por seguridad.

2. **Mover el bloque central (CONTRATO / N° / número) más a la derecha**
   - Cambiar `centerX` de `W/2 + 8` a un valor calculado: `M + 30 + anchoMaxColumnaEmpresa + 8mm`, con un mínimo de `W/2 + 14`.
   - Reposicionar `N°` y el número del contrato relativos al nuevo `centerX`.

3. **Garantizar que la columna derecha (servicios + RUC) no choque con CONTRATO**
   - Calcular el borde izquierdo del bloque derecho (`W - M - 55`) y, si el ancho de "CONTRATO" supera el espacio entre `centerX` y ese borde, bajar el font del título a 20pt.

4. **Verificación defensiva con texto largo**
   - Si en el futuro `EMPRESA.web` o `EMPRESA.email` exceden el ancho de la columna izquierda, hacer wrap con `splitTextToSize` (las 3 líneas de contacto a 7.5pt).

## QA visual

- Regenerar un contrato (caso actual de Kevin Bonifacio) → el encabezado debe verse limpio: logo + nombre empresa a la izquierda, CONTRATO + N° centrado sin tocar "JULISSA S.A.C.", y bloque RUC a la derecha intacto.
- Probar con un número de contrato largo (`000185` actual y un hipotético `0001850`) para confirmar que sigue sin solaparse.

## Fuera de alcance

No se tocan datos, queries, ni el resto del PDF (cliente, detalles, montos, condiciones). Solo el encabezado.