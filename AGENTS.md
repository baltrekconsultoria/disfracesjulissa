# AGENTS.md — reglas técnicas

## Integración Kommo / WhatsApp
- Kommo (Salesbot o plantilla aprobada) es el ÚNICO emisor de WhatsApp; Lovable nunca envía mensajes. Por qué: un solo canal auditable y sin duplicados.
- Subdirectories have their own AGENTS.md; read `supabase/functions/AGENTS.md` before changing Kommo/Edge code.

## Precios
- Los ajustes masivos de precio solo pasan por las RPC `aplicar_ajuste_precio` / `revertir_ajuste_precio`, que guardan lote y detalle antes→después. Por qué: trazabilidad y deshacer exacto sin pisar cambios posteriores.
