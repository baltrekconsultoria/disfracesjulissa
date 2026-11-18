# Plan: el buscador de ubicación no muestra "Breña Piso 4"

## Causa confirmada
Ahora las secciones de Piso 4 ya se pueden elegir, pero el buscador muestra solo los primeros resultados en orden alfabético. Al escribir "breña piso 4" coinciden **95 ubicaciones**, porque el "4" aparece en cualquier parte, por ejemplo "Piso 1 > Sección 4" o "Sección 14". Las de Piso 1 salen primero y llenan la lista, así que Piso 4 nunca llega a mostrarse.

Le pasa a cualquier disfraz (no solo DJ-001524) y a cualquier búsqueda con números ("sección 1", "bloque 2"...).

## Solución
- Un número escrito solo coincide con el número completo: "4" ya no coincide con "14".
- Ordenar por relevancia: primero las ubicaciones donde las palabras aparecen juntas y en el mismo orden ("Piso 4"), y después las demás.
- Mostrar cuántas coincidencias hay en total y pedir que se escriba algo más cuando son demasiadas.
- Prueba automática: "breña piso 4" muestra primero las secciones de Piso 4, y "sección 1" no muestra "Sección 14".

## Detalles técnicos
- `UbicacionQuickSelect.tsx`: los tokens numéricos coinciden por límite de palabra (`\b4\b`); puntaje según coincidencia de frase consecutiva y orden; el ordenamiento se hace antes de `slice(MAX_RESULTS)`.
- La lógica de búsqueda se extrae a una función pura con su prueba en `src/test`.
- Sin cambios en datos ni en la base de datos. No se publica sin tu aprobación.
