# Widget privado de prueba — Kommo

Este paquete cumple el manifiesto v2 y sólo comprueba que la cuenta acepta un widget privado y lo ofrece en el diseñador Salesbot. No contiene credenciales, backend, URLs configuradas, automatizaciones, mensajes, mutaciones CRM ni datos de producción.

## Instalación manual

1. En Kommo, abra Ajustes > Integraciones > Crear integración.
2. Elija Subir — Integración con código personalizado y cargue el ZIP.
3. Instale sin habilitar acciones en ningún pipeline.
4. Cree un Salesbot de prueba nuevo, sin trigger activo y fuera de 97050/000887.
5. Añada un paso Widget. Debe aparecer Comprobar compatibilidad widget_request.
6. Guarde el borrador sin completar campos. Produce sólo salida probe_ready; no invoca HTTP.

Si al abrir el bloque no se muestran los campos, primero reemplace el archivo
por la revisión que declara explícitamente la salida probe_ready. El JSON que
Kommo muestra con handler widget y params vacío es el bloque previo a la
expansión de onSalesbotDesignerSave; no es, por sí solo, el flujo final.

## Qué demuestra compatibilidad

Queda confirmada sólo si Kommo acepta el ZIP, permite instalar la integración, muestra la acción en Widget y permite guardar el Salesbot de prueba. No ejecute el bot. La rama widget_request requiere una frase de confirmación y una URL HTTPS para evitar llamadas accidentales.

## Antes de la siguiente fase

- Confirmar que Widget aparece y se guarda.
- Anotar Integration ID/client_uid y confirmar que Kommo expone el secret para JWT.
- Revisar, sin datos reales, la forma de JWT y return_url en un endpoint aislado aprobado.
- Confirmar cuenta/subdominio y permisos API necesarios.
- Mantener 97050 y el piloto 000887 sin cambios.
