# AGENTS.md — src/lib/comercial

- Commercial consent captured at contract signature goes only through the RPC `registrar_consentimiento_contrato_v5`, called after the signature write succeeds and only when the optional box was ticked; it is non-blocking, never throws into the contract flow, and stays behind the single frontend switch in `consentimientoContrato.ts`. Why: consent must never be inferred from the signature nor break contracting.
- The authorization text shown to the client is a versioned constant that must equal the server's `consentimiento_textos` row byte for byte; changing the wording means adding a new version on both sides, never editing an existing one. Why: stored evidence must keep the text each client actually accepted.
- The PDF note comes only from an effective acceptance record of that contract (`constancia_consentimiento_contrato_v5`). Why: contracts without it, including all earlier ones, must print unchanged.
