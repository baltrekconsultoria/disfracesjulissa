# Alta rápida de "Otros disfraces (a pedido)" frente al cliente

Objetivo: registrar el disfraz en **menos de 1 minuto** mientras el cliente dicta qué piezas quiere. Se usa el mismo Alta de Disfraz y se guardan los mismos datos de siempre, así Alquileres, Recepción, Lavandería, Taller, QR y auditoría siguen funcionando igual.

## Cómo se ve para el usuario

```text
Inventario  [+ Alta de Disfraz]  [+ Disfraz a pedido (rápido)]

 ┌ Disfraz a pedido ─────────────────────────────┐
 │ Nombre *        [ MAGO OSCURO              ]  │
 │ Género *  (Adulto) (Niño)   Talla [ M v ]     │
 │ Precio S/ [ 80.00 ]                           │
 │ Piezas *  [buscar pieza...]                   │
 │   frecuentes: CAPA  GORRO  TUNICA  VARITA ... │
 │   elegidas:   CAPA x  GORRO x                 │
 │ > Más datos (opcional)                        │
 │                                               │
 │ [Cancelar]   [Guardar]   [Guardar y alquilar] │
 └───────────────────────────────────────────────┘
```

- **Una sola pantalla**, sin 4 pasos. Solo 4 datos obligatorios: nombre, género, talla y al menos una pieza. El precio es opcional.
- **Piezas con un toque:** chips con las más usadas (CAPA, GORRO, SOMBRERO, TÚNICA, MÁSCARA, PELUCA, VARITA, CORONA, ALAS, CAPUCHA...) y buscador con la lista completa. Tocar agrega la pieza; tocar la "x" la quita.
- **"Guardar y alquilar":** crea el disfraz y abre directamente Alquileres con ese disfraz ya elegido, para seguir con el cliente sin buscar el código.
- **"Más datos (opcional)":** despliega categoría, subcategorías, temporada y ubicación por si se quieren completar.

## Datos estándar que se llenan solos
| Campo | Valor automático |
|---|---|
| Disfraz | Otros disfraces (a pedido) |
| Categoría | FANTASÍA (editable en "Más datos") |
| Subcategoría | PERSONAJE INVENTADO |
| Cantidad | 1 (un código y QR) |
| Condición | Nuevo, y cada pieza en estado OK |
| Ubicación | La última usada por el usuario; si no hay, queda sin ubicación y se asigna después, como hoy |
| Textos | En MAYÚSCULAS, como el resto del sistema |

## Qué no cambia
- El disfraz se guarda con el mismo registro, código DJ-xxxxxx, QR, piezas y auditoría que el Alta normal.
- Se puede abrir y editar luego con el Alta completa (4 pasos).
- El control de duplicados se mantiene: si ya existe "MAGO OSCURO" con la misma talla, avisa y ofrece usar el existente o crear otro igual.
- Desarmar sigue siendo "Dar de baja", con el motivo "Desarmado".

## Detalle técnico
- Nuevo `DisfrazPedidoRapidoDialog.tsx` que reutiliza la misma lógica de guardado de `DisfrazForm.tsx`: extraer `handleSubmit` a un helper/hook compartido (`useGuardarDisfraz`) para no duplicar inserción, piezas, duplicados ni recientes de ubicación.
- Chips de piezas frecuentes: lista fija en el código ordenada por uso, más el buscador sobre la taxonomía `pieza` existente.
- Ubicación por defecto: `getRecientes(profile.dni)[0]`, del mismo helper `pushReciente` que ya usa el Alta.
- Botón nuevo en la página de Inventario junto a "Alta de Disfraz".
- "Guardar y alquilar": navegar a `/alquileres?nuevo=1&disfraz=<id>`; `Alquileres.tsx` abre el wizard y precarga el disfraz (mismo mecanismo que `?lead_id=`).
- Sin cambios de base de datos.
- Tests: guardado con valores estándar, bloqueo sin piezas, aviso de duplicado y precarga en el wizard.
