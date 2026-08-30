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

Tienes razón: el contrato debe conservar el nombre con el que se firmó. Hoy no lo conserva
porque solo guarda un enlace a la ficha del cliente. Eso se corrige.

## Qué se va a hacer

### 1. El contrato guarda el nombre con el que se firmó (congelado)
Se agregan al contrato los datos del cliente del momento de la firma (nombre, documento,
teléfono, dirección). La lista de alquileres, el detalle y el PDF muestran **ese** dato
congelado, no el actual de la ficha. Aunque después alguien edite el cliente, el contrato
firmado ya no cambia nunca más.

### 2. Recuperar el nombre original de los contratos ya afectados — SÍ SE PUEDE
La auditoría guarda todos los cambios de esa ficha desde su creación (24/03). La línea de
tiempo real es:

```text
24/03 → CLIENTE MOSTRADOR
18/07 → (nombre vacío)
20/08 → MAYRA BUENDIA
22/08 → ESTEBAN OSWALDO PEREDA CASTILLO
26/08 00:21 → BARBARA JIMÉNEZ
26/08 17:11 → ESTEBAN PEREDA
```

Con esto se puede calcular, para **cada uno de los 247 contratos**, qué nombre tenía la ficha
el día en que se firmó, y escribirlo en el contrato como dato congelado. Es decir: los
contratos de marzo–julio recuperan "CLIENTE MOSTRADOR" (que fue su nombre real de mostrador),
los del 20–21/08 "MAYRA BUENDIA", etc.

Antes de aplicarlo se te muestra el listado con el nombre propuesto por contrato para que lo
apruebes. Nada se escribe sin tu visto bueno.

### 3. Impedir que vuelva a ocurrir al editar un cliente
En "Editar datos del cliente" (detalle, firma y asistente):

- Aviso visible: **"Esta ficha está usada en N contratos."**
- Si se cambia nombre o documento a otra persona, se pregunta:
  - **"Es la misma persona, solo corrijo un error"** → actualiza la ficha.
  - **"Es otra persona"** → crea un cliente nuevo y reasigna **solo este contrato**.
- Correcciones menores (teléfono, dirección, tildes) se guardan sin fricción.

### 4. Evitar que nuevos contratos caigan en la ficha comodín
En el buscador de clientes, marcar las fichas usadas en muchos contratos como
**"Ficha compartida / genérica"** con advertencia antes de seleccionarla.

Nada de esto toca firmas, números de contrato ni la integración de WhatsApp/Kommo.

## Detalle técnico

- Migración: columnas `cliente_nombre_snapshot`, `cliente_doc_snapshot`,
  `cliente_telefono_snapshot`, `cliente_direccion_snapshot` en `public.alquileres`.
- Backfill en la misma migración: reconstruir el nombre vigente por `created_at` cruzando
  `alquileres` con la línea de tiempo derivada de `audit_log` (entidad `clientes`), usando el
  último `despues->>'nombre'` anterior a la fecha del contrato; fallback al nombre actual de
  la ficha cuando no haya historial.
- Escritura del snapshot al crear/firmar el alquiler en `src/hooks/useAlquileres.ts`.
- Lectura preferente del snapshot en `src/pages/Alquileres.tsx`,
  `AlquilerDetailDialog.tsx` y `ContractPDF.ts` (fallback al join de `clientes`).
- `src/hooks/useClientes.ts`: `useClienteContratosCount(clienteId)` y mutación que crea
  cliente y reasigna un solo `numero_contrato`.
- `ClienteEditDialog.tsx`: aviso de conteo + `AlertDialog` de bifurcación.
- `ClientePicker.tsx`: badge de ficha compartida.
- Sin cambios en Edge Functions.
