# IDs de Kommo verificados contra la API oficial (solo lectura)

Consulta realizada: `GET /api/v4/leads/pipelines` usando las credenciales ya configuradas
(no se muestran token ni subdominio). No se modificó nada en Kommo, BD ni archivos.

## Pipeline

Existe **un único pipeline** en la cuenta, por lo que no hay ambigüedad:

- Nombre: **Embudo de ventas**
- `pipeline_id`: **12309759** (es el pipeline principal, `is_main = true`)

## Etapas solicitadas

| # | Nombre exacto en Kommo | `status_id` |
|---|---|---|
| 8 | `8. Envio de datos de cliente` | **110350100** |
| 9 | `9. Contrato Aceptado/reserva` | **96344683** |
| 10 | `10. Disfraz Entregado/RECIBÍ` | **95238179** |

## Valores para las variables del aplicativo

```
KOMMO_PIPELINE_ID=12309759
KOMMO_STAGE_DATOS_CLIENTE_ID=110350100
KOMMO_STAGE_ACEPTADO_ID=96344683
KOMMO_STAGE_ENTREGADO_ID=95238179
```

Estas cuatro variables **siguen sin estar configuradas** como secrets del proyecto
(verificado en la inspección previa). Mientras falten, el webhook inbound responde
`config_missing` y el envío de contrato registra "Etapa omitida" sin mover el lead.
Deben añadirse en Project Settings → Secrets.

## Contexto completo del embudo (para descartar nombres parecidos)

No hay etapas con nombres similares que puedan confundirse: la numeración 1..13 es única.

```text
sort  status_id   nombre
  10   95129479   Leads Entrantes            (tipo entrante)
  20   95129483   1. Contacto inicial (ChatBot)
  30   95236767   2. Sin respuesta (Enviar Recordatorio)
  40   95238171   3. Alquiler Perdido
  50   95129487   4. Interesado / Viendo Catálogo
  60   95129491   5. Selección de Talla y Fecha
  70   95129495   6. Envío de dirección para recojo
  80   95238175   7. Cotizando
  90  110350100   8. Envio de datos de cliente        <-- DATOS_CLIENTE
 100   96344683   9. Contrato Aceptado/reserva        <-- ACEPTADO
 110   95238179   10. Disfraz Entregado/RECIBÍ        <-- ENTREGADO
 120   95238183   11. Devolución
 130   95236771   12. Cliente Fidelizado
 140   95238187   13. Logrado con Éxito
       142        Logrado con éxito (sistema)
       143        Venta Perdido (sistema)
```

## Corroboración cruzada

Los mismos identificadores aparecen como ejemplo real en el parser de webhooks del
repositorio (`supabase/functions/_shared/kommo-webhook.ts`, líneas 6-8):
`status_id=96344683`, `old_status_id=110350100`, `pipeline_id=12309759`. Coinciden
exactamente con lo devuelto por la API, lo que confirma que es el embudo en uso.
