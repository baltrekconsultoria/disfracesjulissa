# Disfraces Julissa

Estoy construyendo un sistema SaaS logístico para una empresa de alquiler de disfraces llamada “Disfraces Julissa”.

Necesito implementar SOLO el módulo central de Gestión de Inventario de Disfraces, enfocado exclusivamente en:
- Alta
- Modificación
- Baja lógica (soft delete)
- Consulta detallada

NO incluir lógica financiera.

Cada “Disfraz” representa una UNIDAD física individual (no un modelo). El sistema debe soportar +40,000 unidades activas con buen rendimiento.

El diseño debe quedar preparado para integrarse en el futuro con: movimientos, alquileres, devoluciones, lavandería, taller y trazabilidad QR.

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://disfracesjulissa.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/30875a5b-0608-470b-a7fa-558c48a4d54a).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
