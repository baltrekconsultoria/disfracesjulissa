# Prueba controlada Kommo CRM — Edge Function + UI de prueba

## Objetivo
Actualizar de forma segura el campo personalizado `3898049` del lead `61115445` en Kommo (`disfracesjulissa.kommo.com`) desde una pantalla de prueba, sin exponer el token al frontend.

## Secrets
Los cuatro secrets ya existen en el backend: `KOMMO_SUBDOMAIN`, `KOMMO_ACCESS_TOKEN`, `KOMMO_TEST_LEAD_ID`, `KOMMO_TEST_FIELD_ID`. No se pedirá nada al usuario. El token solo se lee dentro de la Edge Function.

## 1. Edge Function `kommo-update-test`
Archivo nuevo: `supabase/functions/kommo-update-test/index.ts`.

Comportamiento:
- Método `POST`. Maneja preflight `OPTIONS` con CORS (`Access-Control-Allow-Headers` incluye `authorization, content-type`).
- Parsear JSON del body y validar con Zod: `{ value: string (trim, 1..2000) }`. Si falla → 400 con mensaje claro.
- Leer los 4 secrets desde `Deno.env`. Si falta alguno → 500 con `"Configuración incompleta del servidor"` (sin revelar cuál).
- `PATCH https://{KOMMO_SUBDOMAIN}.kommo.com/api/v4/leads/{KOMMO_TEST_LEAD_ID}` con:
  - `Authorization: Bearer {KOMMO_ACCESS_TOKEN}`
  - `Content-Type: application/json`
  - Body:
    ```json
    {
      "custom_fields_values": [
        { "field_id": Number(KOMMO_TEST_FIELD_ID),
          "values": [{ "value": value }] }
      ]
    }
    ```
- Interpretar respuesta y mapear a mensajes amigables en español:
  - 200/202 → `success: true`, `"Campo actualizado correctamente en Kommo."`
  - 400 → `"Datos inválidos enviados a Kommo."`
  - 401 → `"Token de Kommo inválido o expirado."`
  - 403 → `"Sin permisos para actualizar este lead."`
  - 404 → `"Lead o campo no encontrado en Kommo."`
  - 429 → `"Kommo está limitando las solicitudes. Intenta nuevamente en unos segundos."`
  - 500+ → `"Kommo respondió con un error interno."`
- Respuesta al frontend (JSON):
  ```
  { success, message, kommoStatus, kommoResponse: { id?, updated_at? } }
  ```
  Nunca incluir headers, token ni secrets. Loguear detalle completo en `console.error` para debugging server-side.
- Configuración: `verify_jwt = false` ya es el default administrado; no se toca `supabase/config.toml`.

Validación con `supabase--deploy_edge_functions` + `supabase--curl_edge_functions` (envío de un `value` de prueba) tras implementar.

## 2. Cliente frontend
Archivo nuevo: `src/components/kommo/KommoTestPanel.tsx`.
- Card con:
  - Título "Prueba de conexión Kommo" y subtítulo con el lead ID (61115445) y campo (3898049).
  - `Input` controlado, `defaultValue = "Actualizado desde Lovable Cloud"`, `maxLength=2000`.
  - `Button` "Enviar prueba a Kommo".
  - Badge de estado: `Pendiente` → `Enviando…` → `Enviado correctamente` / `Error` (colores del design system: `bg-muted`, `bg-primary/10`, `bg-emerald-500/10`, `bg-destructive/10`).
  - Bloque de resultado mostrando `message`, `kommoStatus` y JSON resumido de `kommoResponse`.
- Llamada: `supabase.functions.invoke("kommo-update-test", { body: { value } })`. No se toca `src/integrations/supabase/client.ts`.
- Manejo de errores: si `error` de invoke → estado Error con `"No se pudo contactar la Edge Function."`.

## 3. Punto de entrada en la app
Archivo nuevo: `src/pages/KommoTest.tsx` que renderiza `KommoTestPanel` dentro del layout estándar.

Ruta nueva en `src/App.tsx`:
```
<Route path="/kommo-test" element={<ProtectedRoute><KommoTest/></ProtectedRoute>} />
```
Protegida por `ProtectedRoute` (requiere sesión). Sin `requiredModule` para evitar depender de permisos que aún no existen — solo admins/usuarios logueados verán el link.

Link visible únicamente para admin en `src/components/layout/AppSidebar.tsx`: nueva entrada `{ icon: Zap, label: "Prueba Kommo", href: "/kommo-test", adminOnly: true }`.

## 4. Fuera de alcance
- No se crean leads, contactos, compañías ni webhooks.
- No se automatiza nada más de Kommo.
- No se cambian tablas, RLS, ni otros módulos.
- No se agrega `VITE_KOMMO_*` ni se expone el token en `.env`.

## Verificación
1. `deploy_edge_functions(["kommo-update-test"])` sin errores.
2. `curl_edge_functions` con `{ "value": "" }` → 400 con mensaje de validación.
3. `curl_edge_functions` con `{ "value": "Actualizado desde Lovable Cloud" }` → 200 y en Kommo el campo 3898049 del lead 61115445 refleja el texto.
4. UI en `/kommo-test`: transiciones de estado correctas, mensaje amigable en éxito y en error simulado (romper temporalmente el token para verificar 401 → luego restaurar).

Confirma para pasar a build mode.
