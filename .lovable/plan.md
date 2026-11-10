# Mostrar autorización de datos personales en el detalle del contrato

## Qué verá el usuario
En **Alquileres → Ver → Detalle del contrato**, dentro del recuadro CLIENTE, debajo de «Medio de pago», una nueva línea:

- **Tratamiento de datos (Cláusula 6):** `SÍ AUTORIZÓ` (etiqueta verde) o `NO AUTORIZÓ` (etiqueta gris/terracota)
- Texto pequeño debajo: fecha y hora de la autorización (Lima), p. ej. «Otorgada el 16/10/2026 18:51».
- Si el contrato aún no tiene datos sellados, se usa lo que figura en la ficha del cliente; si no hay dato, «No registrado».
- Nota breve aclaratoria: «Autoriza el uso de datos para comunicaciones relacionadas al servicio» / «No se enviarán comunicaciones comerciales», igual al texto que se le pregunta al cliente.

## Alcance
- Solo pantalla de detalle; solo lectura. Sin cambios en base de datos, PDF, Kommo ni flujo de firma.
- No se publica automáticamente.

## Técnico
- `AlquilerDetailDialog.tsx`: leer `alquiler.contratos.cliente_acepta_datos_snapshot` / `cliente_acepta_datos_at_snapshot` (ya se cargan en `useAlquileres`), fallback a `alquiler.clientes.acepta_datos_personales`.
- Verificación con Playwright en el contrato 000887 (esperado: SÍ, 16/10/2026).
