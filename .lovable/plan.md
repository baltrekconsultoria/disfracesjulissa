
Veredicto

No, no se debe a falta de potencia de esa PC. Revisé las características y son suficientes para esta app:
- AMD Ryzen 3 3250U
- 12 GB de RAM
- Windows 11 de 64 bits
- espacio libre disponible

Ese tipo de hardware no debería causar fallas al leer un QR en una app web.

Lo más importante es esto: si al conectar el mismo escáner al celular aparece el mismo mensaje, entonces la causa ya no apunta a la PC. Eso desplaza el problema a la forma en que el escáner entrega el texto y cómo la app lo interpreta.

Qué muestra la evidencia

La captura del error muestra que el contenido leído llega alterado:
- `httpsÑ--...`
- `f1d98d01'2787'434f'92d3'7153b251dcc0`

Eso no parece un problema de rendimiento. Parece un problema de compatibilidad de caracteres del escáner en modo teclado HID o de normalización del texto escaneado.

Qué pasa hoy en el código

En `src/hooks/useScannerInput.ts`, el parser actual solo reconoce:
- UUID normal con guiones
- hex32 continuo
- rutas tipo `disfraz/<uuid>` o `disfraz-<uuid>`

No tolera variantes como:
- `Ñ` en lugar de `:`
- `'` en lugar de `-`
- otros separadores alterados

Por eso ocurre este flujo:

```text
QR escaneado
→ el texto entra con separadores alterados
→ el parser no logra extraer el UUID
→ la app responde “Código no reconocido”
```

Conclusión técnica

La causa más probable no es la PC ni sus especificaciones.

La causa más probable es una combinación de:
1. el escáner envía el QR como texto tipo teclado HID
2. algunos caracteres llegan transformados según el dispositivo/configuración
3. el parser compartido de la app es demasiado estricto para esas variaciones

Además, como ese parser se usa en varios módulos, el problema no es exclusivo de Recepción.

Plan correcto
1. Corregir `src/hooks/useScannerInput.ts` para reconstruir el UUID aunque el texto llegue con separadores alterados.
2. Mantener compatibilidad con:
   - UUID puro
   - URL antigua
   - hex32
   - SKU
3. Aplicar la corrección de forma central para cubrir todos los módulos que escanean.
4. Como buena práctica, migrar progresivamente las etiquetas antiguas a QR con UUID puro, porque son más robustas.

Contención inmediata
- Probar el escáner con teclado/idioma en Inglés (EE.UU.) en PC y celular.
- Identificar si los incidentes ocurren sobre todo con etiquetas antiguas que contienen URL completa.
- Reimprimir etiquetas críticas en formato UUID puro cuando corresponda.

Validación que debería hacerse después
- La misma etiqueta debe funcionar en PC y celular.
- Debe funcionar igual en Recepción, Inventario, Lavandería y Taller.
- Un QR antiguo y uno nuevo deben resolver correctamente el mismo disfraz.

Resumen final

Revisar la PC ayuda a descartar hardware, y con esas características queda descartada como causa principal. El problema real está en la interpretación del contenido escaneado y en que el parser actual no soporta esas variantes de entrada.
