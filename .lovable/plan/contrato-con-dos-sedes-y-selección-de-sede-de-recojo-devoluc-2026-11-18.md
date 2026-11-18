# Contrato con dos sedes y selección de sede de recojo/devolución

## Ticket 1 — Plantilla del contrato
- **Encabezado:** donde hoy dice «Jr. José Gálvez 1869 Lince», mostrar las dos sedes:
  - Sede Breña: Av. Arica 849, Breña
  - Sede Lince: Jr. José Gálvez 1869, Lince
  (teléfono, web y correo se mantienen; se ajusta el tamaño para que entre sin montarse sobre el RUC).
- **Cláusula 5:** cambiar «en nuestra tienda» por «en cualquiera de nuestras sedes», con el texto exacto enviado. Se cambia en ambos lugares donde vive la cláusula (PDF y texto del paso de aceptación) para que lo que ve el cliente y lo que se imprime coincidan.

## Ticket 2 — Sede de recojo y devolución
- **Paso 3 del asistente de alquiler:** debajo de «Detalles del disfraz» y antes de «Fecha de recojo», un selector obligatorio de una sola opción «Sede de recojo y devolución»:
  - Sede Breña (Av. Arica 849, Breña)
  - Sede Lince (Jr. José Gálvez 1869, Lince)
  Sin opción marcada por defecto; no se puede avanzar sin elegir.
- **Guardado:** la sede elegida se guarda en cada prenda del contrato.
- **PDF:** debajo de la línea PAGOS y encima del recuadro RECOGE/DEVUELVE se imprime, por ejemplo: «SEDE DE RECOJO Y DEVOLUCIÓN: Sede Lince: Jr. José Gálvez 1869, Lince.» Se respeta el arreglo previo que reserva espacio para que las firmas no se salgan de la página.
- **Detalle del contrato (módulo Alquileres):** mostrar también la sede elegida.
- **Contratos anteriores:** no tienen sede; al regenerarlos el PDF simplemente no muestra esa línea (no se inventa una sede).

## Fuera de alcance
- No se regeneran ni reenvían a Kommo contratos ya emitidos.
- No se envía la sede a un campo de Kommo (se puede hacer luego si crean el campo).
- No se publica sin tu autorización.

## Detalles técnicos
- `src/lib/constants.ts`: `EMPRESA.sedes = [{ key: "BRENA", ... }, { key: "LINCE", ... }]`; actualizar `CONTRATO_CLAUSULAS[4]`. Mismo texto en `ContractPDF.ts` (línea 36), idealmente reutilizando la constante.
- `ContractPDF.ts`: encabezado con dos líneas de sedes (~l.167); nueva línea de sede tras «PAGOS:» (~l.688) incluida en el cálculo de altura reservada; campo opcional `sede_recojo` en los datos de entrada y en el mapeo desde la base (~l.1193/1539).
- Migración: `ALTER TABLE public.alquileres ADD COLUMN sede_recojo text NULL` con CHECK `IN ('BRENA','LINCE')` (nullable por históricos).
- `AlquilerWizard.tsx` (~l.1306): `RadioGroup` obligatorio, validación del paso 3, insertar `sede_recojo`. Revisar también la conversión de pre-reservas Kommo para que pida la sede antes de generar.
- `AlquilerDetailDialog.tsx`: mostrar sede.
- Pruebas: texto de cláusula 5 exacto, wizard bloquea sin sede, PDF incluye la línea de sede cuando existe y la omite si es nula; verificación visual del PDF generado.
