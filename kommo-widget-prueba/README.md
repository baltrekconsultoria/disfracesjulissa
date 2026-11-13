# Widget privado de prueba - Kommo

## Revision v4: controles QA

Instale manualmente `disfraces-julissa-kommo-widget-probe-v4.zip` (version
`0.1.3`). El v4 sustituye los textos literales de los cinco controles QA por
claves `salesbot.*` con traducciones completas en ambos idiomas, como requiere
el ejemplo oficial del SDK. El callback conserva solamente la salida
`probe_ready` y no altera el DOM ni los controles generados por el manifiesto.

En `QA: preparar UUID de intento` deben verse: endpoint HTTPS, frase de
habilitacion, UUID intento, respuesta y UUID de respuesta. Cierre y reabra el
bloque antes de guardar para comprobar que Kommo conserva los cinco valores.
Si falta endpoint, la frase exacta o un ID positivo, guardar genera solo
`probe_ready`; no ejecute el Salesbot.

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
