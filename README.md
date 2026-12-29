# Previa

Prototipo de una ticketera con varios recintos. Los eventos, las ventas y los pagos son de ejemplo: no se cobra nada y los datos quedan en el navegador de cada persona.

- `src/`: código (React, Vite, Tailwind)
- `docs/`: sitio compilado, es lo que muestra GitHub Pages

Para trabajar en tu computadora: `npm install` y `npm run dev`. Para actualizar el sitio: `npm run build` y subir los cambios.

## Base de datos (en preparación, todavía sin conectar a la página)

`supabase/migrations/` tiene la base: cuentas, recintos, eventos, entradas, compras y permisos. `supabase/tests/probar.py` la prueba en un Postgres local.
