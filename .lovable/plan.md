# Contratos que cambian de nombre solos: causa y solución

## Qué está pasando (verificado en la base)

El contrato 000398 (y otros 246 contratos más) apuntan **a la misma ficha de cliente**
(id `f89eb805…`, hoy "ESTEBAN PEREDA"). Es una ficha heredada de la carga inicial que se
quedó como "cliente comodín": 247 contratos históricos comparten ese único registro.

El historial de auditoría de esa ficha muestra exactamente lo que reportó el usuario:

- 26/08 00:21 — un usuario cambió el nombre de "ESTEBAN OSWALDO PEREDA CASTILLO" a
  "BARBARA JIMÉNEZ" (y el DNI 71291906 → 43921525).
- 26/08 17:11 — otro usuario lo devolvió a "ESTEBAN PEREDA".

Como el nombre del contrato se lee de la ficha del cliente (no se copia al contrato),
**al editar la ficha cambian de nombre los 247 contratos a la vez**. No es un error de
guardado ni del wizard: es que se está reutilizando/renombrando una ficha compartida en
lugar de crear un cliente nuevo.

## Qué se va a hacer

### 1. Impedir que editar un cliente reescriba contratos ajenos
En "Editar datos del cliente" (detalle del contrato, firma y asistente):

- Mostrar de forma visible: **"Esta ficha está usada en N contratos. Los cambios afectan a
  todos."** (con el número real).
- Si se cambia el **nombre** o el **documento** a otra persona, no se guarda directo: aparece
  una confirmación con dos caminos claros:
  - **"Es la misma persona, solo corrijo un error"** → actualiza la ficha (comportamiento actual).
  - **"Es otra persona"** → crea un **cliente nuevo** con esos datos y reasigna **solo este
    contrato**, dejando intactos los demás.
- Correcciones menores (teléfono, dirección, tildes/mayúsculas del mismo nombre) siguen
  guardándose sin fricción.

### 2. Evitar que nuevos contratos caigan en la ficha comodín
En el buscador de clientes del asistente, marcar las fichas con muchos contratos como
**"Ficha compartida / genérica"** y advertir antes de seleccionarla, para que el operador
cree un cliente propio.

### 3. Corrección de datos históricos — respuesta honesta
El nombre correcto de cada uno de los 247 contratos **no está en la base**: solo queda el
último valor de la ficha compartida. El sistema nunca guardó el nombre por contrato, así que
**no se pueden recuperar automáticamente**.

Lo que sí se puede hacer:

- **Contratos recientes que tú recuerdes** (000398, y los del 25–27/08): los separamos
  creando su cliente real y reasignando solo ese contrato, con tu confirmación del nombre
  correcto por contrato. Estos sí quedan corregidos.
- **Los 247 contratos antiguos**: no hay forma segura de saber a quién correspondía cada
  uno. Quedan apuntando a la ficha genérica. Si quieres, los marcamos como "ficha
  compartida" para que un operador los revise a mano uno por uno cuando tenga tiempo.

Importante: con la medida 1 y 2, **esto no vuelve a pasar** con contratos nuevos. La
corrección de los 247 viejos es manual y gradual, no automática.

Nada de esto toca firmas, números de contrato ni la integración de WhatsApp/Kommo.

## Detalle técnico

- `src/hooks/useClientes.ts`: nuevo hook `useClienteContratosCount(clienteId)` (conteo sobre
  `alquileres` por `cliente_id`) y mutación `useCreateClienteYReasignar` que crea el cliente y
  actualiza `alquileres.cliente_id` de un único `numero_contrato`.
- `src/components/alquileres/ClienteEditDialog.tsx`: aviso con el conteo + `AlertDialog` de
  bifurcación (misma persona / otra persona) cuando cambia `nombre` o `dni`.
- `src/components/alquileres/ClientePicker.tsx`: badge de advertencia en fichas con conteo alto.
- Sin cambios en Edge Functions ni en el esquema de base de datos.
