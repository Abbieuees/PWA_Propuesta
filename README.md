# Presupuesto de Obra — App instalable (PWA)

Calculadora de presupuestos de construcción que se instala en tu celular como una app,
sin pasar por ninguna tienda de aplicaciones. Todo el trabajo ocurre en tu dispositivo.

## Qué la hace privada y segura

- **Sin servidor.** La app no tiene backend ni base de datos remota. No hay ningún
  lugar al que tus datos "suban". Puedes revisar `app.js`: no hay ni una sola llamada
  `fetch` a un dominio externo.
- **Cifrado real.** Todo el presupuesto se cifra con **AES-256-GCM** antes de guardarse
  en el dispositivo. La llave de cifrado se deriva de tu PIN con **PBKDF2**
  (150,000 iteraciones) — el PIN nunca se guarda tal cual, ni siquiera localmente.
- **Nada en la nube.** Los datos cifrados viven en el almacenamiento local del
  navegador (IndexedDB), dentro de tu teléfono.
- **Bloqueo automático.** La app se bloquea sola tras 5 minutos de inactividad, y
  también al minimizarla o cambiar de app.
- **Sin analítica ni rastreo.** Cero scripts de terceros, cero llamadas de red una vez
  instalada (el *service worker* la deja funcionando 100% sin internet).

### Límite importante que debes conocer

Como no hay servidor, **nadie puede recuperar tu PIN si lo olvidas** — ni tú, ni
nosotros. Por eso la app incluye un botón de **"Respaldo"** que descarga un archivo
`.json` cifrado con el mismo PIN. Guárdalo en un lugar seguro (o dos) y podrás
restaurarlo en este mismo teléfono, en otro, o después de reinstalar.

## Cómo instalarla en tu celular

Un navegador solo puede instalar una PWA si los archivos están servidos por HTTPS
(o en localhost). Estas son las dos formas más simples de lograrlo, gratis:

### Opción A — GitHub Pages (recomendada, ~5 minutos)
1. Crea una cuenta gratuita en [github.com](https://github.com) si no tienes una.
2. Crea un repositorio nuevo (puede ser privado) y sube **todos los archivos de esta
   carpeta** (`index.html`, `styles.css`, `app.js`, `manifest.json`,
   `service-worker.js`, la carpeta `icons/`).
3. Ve a **Settings → Pages**, en "Source" elige la rama `main` y la carpeta `/root`,
   guarda.
4. GitHub te da una URL como `https://tuusuario.github.io/tu-repo/`. Ábrela en el
   navegador de tu celular (Chrome en Android, Safari en iPhone).

### Opción B — Netlify Drop (más rápida, sin cuenta de GitHub)
1. Entra a [app.netlify.com/drop](https://app.netlify.com/drop) desde tu computadora.
2. Arrastra esta carpeta completa a la página.
3. Netlify te da una URL pública al instante. Ábrela en tu celular.

### Instalar en la pantalla de inicio
- **Android (Chrome):** abre la URL → menú (⋮) → "Instalar app" o "Agregar a
  pantalla de inicio".
- **iPhone (Safari):** abre la URL → botón de compartir (□↑) → "Agregar a pantalla
  de inicio".

A partir de ahí abre como cualquier otra app: ícono propio, pantalla completa, y
funciona sin internet.

## Archivos de este proyecto
- `index.html` — estructura de la app
- `styles.css` — estilos
- `app.js` — toda la lógica: cifrado, base de datos local, cálculos, interfaz
- `manifest.json` — metadatos para que el navegador la trate como app instalable
- `service-worker.js` — cachea la app para que funcione sin conexión
- `icons/` — ícono de la app en dos tamaños
