# Firma RECIBÍ única para contratos multi-disfraz

## Diagnóstico

La firma **ACEPTADO** (al crear el contrato) ya se aplica una sola vez a todas las filas. El problema está en la firma **RECIBÍ** (entrega):

- `useFirmarRecibi` actualiza **solo 1 fila** (`.eq("id", p.id)`), aunque el contrato N° 000247 tenga 3 disfraces que comparten `numero_contrato`.
- Por eso en tu captura un disfraz quedó "Alquilado" y los otros 2 siguen "Pendiente RECIBÍ", obligando a firmar 3 veces lo mismo.

## Cambios propuestos

### 1. `src/hooks/useAlquileres.ts` — `useFirmarRecibi` grupal
- Antes de actualizar, buscar **todas** las filas con el mismo `numero_contrato` que aún no tengan `firma_recibi` y cuyo estado sea entregable (no devuelto/perdido).
- Excluir las filas bloqueadas por traslado pendiente (`requiere_traslado` y traslado no `recepcionado`) — esas quedan pendientes y se avisa con un toast ("X disfraz(es) aún en traslado, firma pendiente para ellos").
- Aplicar el mismo `update` (firma, quién recoge, garantía) a todas las filas elegibles en una sola operación (`.in("id", ids)`).
- Insertar el movimiento de `salida` **por cada disfraz** entregado (manteniendo el chequeo anti-duplicado actual).
- Invalida las mismas queries de hoy.

### 2. `src/components/alquileres/EntregaRecibiDialog.tsx` — UI clara
- En el encabezado, listar los N disfraces del contrato (SKU + nombre + talla) con nota: "La firma RECIBÍ cubre los N disfraces del contrato".
- Marcar visualmente cuáles se entregarán ahora y cuáles quedan bloqueados por traslado.
- Al confirmar: una sola firma → se firma todo el grupo → se imprime **un solo PDF** del contrato completo (ya lo hace `generarContratoPDFByNumero`).
- El botón se deshabilita solo si **todos** los disfraces están bloqueados por traslado.

## Detalles técnicos
- La carga de los hermanos del contrato se hace con una query ligera por `numero_contrato` (incluyendo su traslado asociado) dentro de la mutación y en el diálogo (React Query).
- No se tocan datos existentes, ni el flujo single-disfraz (N=1 se comporta igual que hoy).
- Sin cambios de esquema ni migraciones.

## Pruebas
1. Contrato con 3 disfraces sin traslado: firmar RECIBÍ una vez → los 3 pasan a "Alquilado", 3 movimientos de salida, 1 PDF.
2. Contrato con 1 disfraz: comportamiento idéntico al actual.
3. Contrato con 1 disfraz en traslado pendiente: se firman los entregables, el bloqueado queda "Pendiente RECIBÍ" con aviso.
