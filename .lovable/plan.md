# Verificación de despliegue — 22/08/2026 23:50 UTC

## Conclusión
**DESPLIEGUE CORRECTO y ACTIVO.** `https://disfracesjulissa.lovable.app` ya está sirviendo
el commit `8fc5b03963713925acb9cfb96d259b0682b027db` (HEAD del repositorio) que contiene
la corrección de `fecha_recoge` / `fecha_devuelve`. No hay propagación pendiente; no se
requieren cambios ni re-publicación.

## Evidencia recabada (solo lectura, sin modificaciones)

1. **Sitio activo**
   - `GET https://disfracesjulissa.lovable.app/` → `HTTP/2 200`
   - `x-deployment-id: ba411f4b-ee0f-4907-9361-39ef8c722b86` (despliegue fresco)

2. **Commit servido = commit solicitado**
   - `git rev-parse HEAD` = `8fc5b03963713925acb9cfb96d259b0682b027db`
   - Mensaje: "Update plan"
   - Es exactamente el hash que el usuario pidió verificar.

3. **Corrección de fechas presente en el bundle en producción**
   - La app usa lazy-loading; la corrección vive en el chunk de ruta
     `/assets/Alquileres-Bqkj2jpA.js` (no en el bundle principal).
   - Se descargó y analizó ese chunk desde producción. Contiene las firmas exactas
     de `src/lib/fechas.ts`:
     - Regex ISO: `/^(\d{4})-(\d{2})-(\d{2})/`  → presente (2 veces)
     - Construcción `dd/MM/yyyy`: `${a[3]}/${a[2]}/${a[1]}` → presente (2 veces)
     - Fallback con `new Date` + `getDate()/getMonth()/getFullYear()` + `isNaN` → presente
   - Esto confirma que `fecha_recoge`/`fecha_devuelve` se renderizan extrayendo la
     fecha calendario del ISO (`YYYY-MM-DD`) sin conversión horaria, evitando el
     desfase de un día en zonas UTC negativas (Perú, UTC-5).

4. **Ausencia de regresión visible**
   - El bundle principal no contiene `toLocaleDateString` (que era la causa del bug),
     confirmando que el render de fechas pasó al helper corregido.

## Estado de publicación
- Publicado en la URL de Lovable: `https://disfracesjulissa.lovable.app`
- No hay dominios personalizados conectados.
- No se realizaron cambios adicionales ni re-publicación (cumple el alcance solicitado).

## Acción recomendada
Ninguna. El despliegue ya refleja la corrección de fechas en producción. Solo se
recomienda ejecutar un nuevo escaneo de seguridad antes de compartir el enlace de
forma amplia, dado que algunos escaneos están desactualizados respecto al último commit.
