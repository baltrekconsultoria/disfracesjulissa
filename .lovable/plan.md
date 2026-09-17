# Documentos con ceros adelante (Carnet de Extranjería)

## Qué pasa hoy

El campo "DNI / CE / RUC" solo acepta documentos numéricos de 7, 8 u 11 dígitos. Un carnet de extranjería como `003566585` (9 dígitos, con ceros adelante) se marca como inválido y bloquea el avance del contrato.

En el contrato **000452** el documento quedó guardado como `03566585` (le falta un cero); el correcto es `003566585`.

## Qué se va a hacer

1. **Aceptar documentos numéricos de 7 a 12 dígitos**, conservando los ceros a la izquierda tal cual se escriben. Así entran DNI (7-8), RUC (11) y carnets de extranjería con ceros adelante (9, 10, 12...).
2. Se mantiene el rechazo de documentos falsos formados solo por ceros.
3. Se sigue aceptando el CE alfanumérico de 8 a 12 caracteres, y el límite del campo se amplía a 12 caracteres numéricos.
4. **Actualizar los textos de ayuda y de error** para que digan: "DNI 8 · CE 8-12 · RUC 11", sin sugerir que los ceros iniciales estén prohibidos.
5. **Corregir el contrato 000452**: dejar el documento del cliente y del contrato como `003566585`, con motivo registrado ("corrección de dígito faltante en carnet de extranjería"), usando el mecanismo de corrección de identidad que ya existe y que deja constancia auditable.

## Detalle técnico

- `src/lib/cliente.ts`: en `docValido`, la rama numérica pasa de `length === 7 || 8 || 11` a `length >= 7 && length <= 12`, manteniendo el guard `/^0+$/`. `normalizarDoc` ya no altera ceros (solo quita espacios y sube a mayúscula), sin cambios.
- Textos y `maxLength` en `ClienteEditDialog.tsx`, `ClientePicker.tsx` y `AlquilerWizard.tsx` (placeholder "DNI 8 · CE 8-12 · RUC 11").
- `src/test/doc-cliente.test.ts`: añadir casos `003566585` → válido, `0012345678` → válido, `000000000` → inválido.
- Corrección de datos del 000452 con `corregir_identidad_contrato` (actualiza la ficha del cliente y el snapshot sellado del contrato, y registra la corrección en `contrato_correcciones`). Sin migraciones de esquema ni cambios en funciones de servidor.
