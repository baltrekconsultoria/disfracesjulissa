# Demostración manual sin servicios remotos

Requisitos: navegador moderno con JavaScript; no requiere Node, Docker, instalación de paquetes, credenciales ni servidor. El archivo es una maqueta independiente con la misma navegación comercial básica y datos exclusivamente ficticios; no prueba la integración con la aplicación ni sus permisos.

En PowerShell, desde la raíz del repositorio:

```powershell
Start-Process (Join-Path (Get-Location) 'scripts/demo/comercial-demo.html')
```

El archivo se abre con el navegador predeterminado usando `file://`. Pulse **Entrar a la demostración** para asumir el perfil ficticio; no hay autenticación real. Busque o filtre clientes, abra una ficha y pruebe cumpleaños y aceptación/revocación. El historial, las métricas y la promoción son ejemplos. El encabezado de seguridad de la página prohíbe `connect`, imágenes, marcos y formularios remotos; no hace ninguna llamada de red. No abra esta maqueta desde un servidor remoto ni introduzca datos reales.

Para cerrar y borrar el estado, pulse **Salir y borrar los cambios** o cierre la pestaña. Todo vive en memoria y se pierde al recargar. Esta página no controla la conectividad de otras pestañas ni del navegador completo; para una demostración física completamente sin red, desconecte el equipo de todas las redes antes de abrirla. No confundirla con Lovable Preview.

Las capturas existentes del prototipo integrado con backend simulado están en [Actions 48168139524](https://github.com/baltrekconsultoria/disfracesjulissa/actions/runs/48168139524/artifacts/16219554268), con retención limitada; no son capturas de esta maqueta independiente.
