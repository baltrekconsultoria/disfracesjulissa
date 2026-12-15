# Cierre de usabilidad de la ficha comercial (15/12/2026)

Ajustes de presentación solicitados durante el QA funcional de entrega de Comercial V1–V5. No cambian reglas de consentimiento, BAJA, OMITIR, frecuencia, clasificación V2, promociones ni automatizaciones; no se aplicaron migraciones, no se desplegaron funciones y no se crearon campañas, consentimientos, contratos ni mensajes.

## Cambios

| Área | Antes | Ahora |
|---|---|---|
| Consentimiento | «Consentimiento promocional», fecha en ISO 8601 | «Consentimiento comercial por WhatsApp» con estado actual, teléfono autorizado, origen, evidencia, fecha, registro/revocación e historial; fecha y hora con control visual en hora de Perú |
| BAJA | «Registrar BAJA verificada» | «Registrar solicitud de BAJA», etiquetas funcionales y confirmación previa que informa el efecto sobre el número |
| Pruebas | «Autorización exclusiva de QA» dentro del consentimiento | Sección «Herramientas técnicas de pruebas», al final de la ficha, contraída, solo administradores; mismos registros, historial y validaciones |
| Campañas | Audiencia predeterminada «QA sintético» | Predeterminada «Cartera real de clientes»; la «Simulación con datos de ejemplo» va diferenciada y no envía |
| Indicadores | Frecuencia anual 365,25 con dos contratos el mismo día | Con menos de 90 días de historial se muestra «Historial reciente»; desde 90 días, el promedio anual |

El estado actual del consentimiento es informativo: BAJA > sin registro > revocado > autorizado para otro número > autorizado. El servidor sigue revalidando cada destinatario antes de enviar (incluido el número compartido, que la ficha no evalúa).

La frecuencia anual sigue calculándose en el servidor como contratos × 365,25 / días desde la primera operación; solo cambia cuándo se muestra. El umbral de 90 días coincide con el plazo de la categoría «Nuevo».

## Rutas del administrador

- Consentimiento: Clientes y promociones → Clasificación de cartera → buscar y seleccionar el cliente → «Consentimiento comercial por WhatsApp».
- BAJA: misma ficha → «Registrar solicitud de BAJA» → confirmar.
- Campañas: Clientes y promociones → Campañas → «Nueva campaña» → «Previsualizar audiencia» (cartera real) → «Guardar borrador» → «Gestionar».
- Indicadores: misma ficha → «Indicadores comerciales».
- Pruebas (equipo técnico): misma ficha → al final, «Herramientas técnicas de pruebas».

## Pruebas

- 15 pruebas nuevas en `src/test/ficha-comercial-usabilidad.test.tsx`.
- Regresión completa de la aplicación: 1.159 pruebas en verde.
- No se verificó la pantalla real con sesión de administrador.
