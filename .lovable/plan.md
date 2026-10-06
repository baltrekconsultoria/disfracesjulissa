# Corregir "Almacén operativo requerido" al pasar de Disfraz a pedido a Alquileres

## Causa (confirmada)
- Tu usuario SÍ tiene almacén operativo asignado (todos los usuarios activos lo tienen).
- Al pulsar "Guardar y alquilar", Alquileres abre el asistente al instante, antes de terminar de cargar tus datos de usuario. En ese primer momento el asistente cree que no tienes almacén y muestra el aviso rojo. Con "Nuevo contrato" no pasa porque al hacer clic los datos ya cargaron.
- Mi prueba anterior fue solo automática (sin sesión real), por eso no detectó este caso de tiempo de carga. Error mío.

## Cambios
1. El asistente espera a que carguen tus datos: mientras tanto muestra "Cargando…" en vez del aviso rojo.
2. El aviso de almacén solo aparece si, ya cargados los datos, el usuario realmente no tiene almacén.
3. Mismo cuidado en la ventana de prereservas Kommo, que usa el mismo dato.

## Pruebas obligatorias antes de darte el OK
- Recorrido real en navegador con tu sesión: Inventario → Disfraz a pedido → Guardar y alquilar → QR → cerrar → Alquileres abre con el disfraz cargado, sin aviso rojo. Con capturas.
- Abrir Alquileres directo con el enlace del disfraz (recarga de página) → sin aviso rojo.
- Usuario sin almacén (simulado en prueba automática) → aviso sí aparece.
- Disfraces de prueba creados se dan de baja al final.
- Si no puedo iniciar sesión, te lo diré claramente como pendiente, no como verificado.

## Cómo pedirme las cosas para que salgan bien
- Escribe al final: "Verifica en el navegador con sesión iniciada y muéstrame capturas de cada paso antes de decir que está listo."
- Lista el recorrido exacto: "Inventario → Disfraz a pedido → Guardar y alquilar → Alquileres".
- Pide: "Dime explícitamente qué NO pudiste probar."
- Mantén abierta tu sesión en la vista previa mientras pruebo.

## Detalle técnico
- `useAuth` no es contexto compartido: cada pantalla recarga el perfil, por eso `profile` es null al montar.
- `AlquilerWizard.tsx`: usar `loading` de `useAuth`; si `loading || !profile`, mostrar estado de carga; la guardia de almacén solo cuando `profile` existe.
- `PrereservaDetailDialog.tsx`: misma guardia.
- Test de la condición de guardia.
