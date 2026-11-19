# Widget privado de prueba - Kommo

## Revisión 0.1.6 verificada en Kommo

En 0.1.5, Kommo mostró las etiquetas de `probe_action` sin controles editables y guardó el bloque con `params: {}`. En 0.1.6 se quita `manual: true` de `probe_url` y `enable_request` para usar el mismo selector nativo que `qa_capture_attempt`. Se conservan los tipos `url` y `text`, las traducciones y los valores predeterminados vacíos. [SDK de Salesbot](https://developers.kommo.com/docs/salesbot-sdk)

**PASS de edición y persistencia, 19/11/2026.** Se instaló el ZIP v7 en la integración privada `1298476`. En el Salesbot QA `207831`, ambos campos fueron editables y conservaron los valores al guardar y reabrir. Se usó el marcador inerte `QA_PERSISTENCE_CHECK` y luego se retiraron los valores temporales. El código guardado muestra `widget_source_code = probe_action` y `probe_url`, `enable_request` y `value_manual` vacíos. Las salidas `probe_ready`, `qa_auth_ok` y `qa_auth_fail` quedaron conectadas. No hubo lanzamiento. Conservar los ZIP v5 y v6 como respaldo.

## Revisión 0.1.5 preparada

`probe_action` requiere `ENABLE_QA_AUTH_PROBE` y la URL exacta del endpoint `kommo-cumpleanos-qa-auth-probe` del proyecto `bjfzbpyfnwshdkmdfxcn`. Los valores de habilitación de 0.1.4 generan solo `probe_ready`. La acción `qa_capture_attempt` conserva su configuración y comportamiento.

La revisión está preparada en el código fuente. El ZIP v5 instalado sigue siendo 0.1.4. El [procedimiento diagnóstico](../docs/kommo-cumpleanos-qa-auth-probe.md) describe las salidas y la futura prueba autorizada.

## Revision v5: controles QA

El paquete v5 (version 0.1.4) omite manual en los cinco campos QA para que Kommo muestre el selector nativo. Despues de instalarlo manualmente en una fase autorizada, abra el bloque de prueba sin disparadores. Seleccione «Entrada manual» en cada uno de los cuatro campos distintos de habilitacion y escriba valores de prueba no habilitantes. Deje vacia la frase de habilitacion. Guarde y reabra el bloque: compruebe que se conservan los cuatro valores y que la frase sigue vacia. La unica salida debe ser probe_ready. No ejecute el Salesbot.

El bundle examinado indica que Kommo muestra la entrada al seleccionar custom_value, guarda los literales en params.params y los restaura al volver a renderizar. La visibilidad y persistencia reales deben comprobarse en Kommo. Los cinco valores predeterminados siguen vacios.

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
