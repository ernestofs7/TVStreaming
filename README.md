# TVStreaming

Reproductor web de listas M3U con guía de programación (EPG/XMLTV). La app **no incluye contenido**: solo reproduce las listas que cargue el usuario.

## Desarrollo

```powershell
npm install
npm run dev      # http://localhost:5173
npm test         # vitest (parser M3U, XMLTV, proxy)
npm run build
```

> El proyecto debe vivir en un disco local. Google Drive no soporta `node_modules`.

## Atajos de teclado

| Tecla | Acción |
| --- | --- |
| `M` | Silenciar |
| `F` | Pantalla completa |
| `PageUp` / `PageDown` | Canal anterior / siguiente (dentro del filtro activo) |
| `←` `→` `↑` `↓` | Mover el cursor en la grilla de la guía |
| `Enter` | Sintonizar el canal (programa en emisión) o ver detalle (otros) |
| `Home` | Volver al horario actual |
| `Esc` | Cerrar el panel de detalle |

## Proxy CORS (`worker/`)

Muchas guías y listas no envían cabeceras CORS, así que el navegador no puede descargarlas. El Worker de Cloudflare en `worker/proxy.ts` las descarga por vos:

```powershell
npm i -g wrangler
cd worker
wrangler deploy            # opcional: definí ALLOWED_ORIGIN en wrangler.toml
```

Luego creá `.env.local` con la URL del Worker:

```
VITE_PROXY_URL=https://tvstreaming-proxy.<tu-subdominio>.workers.dev/
```

La app intenta primero la descarga directa y usa el proxy solo si falla.

- Usalo **solo para M3U y XMLTV**. No pases segmentos de video por el proxy (consumo de ancho de banda y límites del plan gratuito).
- Bloquea hosts locales/privados, esquemas distintos de http(s) y respuestas de más de 100 MB. Definí `ALLOWED_ORIGIN` para que solo tu app pueda usarlo.
- Con `VITE_PROXY_URL` definido, su valor queda visible en el bundle: no pongas secretos ahí.

## Limitaciones conocidas

- **Mixed content:** si publicás la app en HTTPS, los streams `http://` quedan bloqueados por el navegador. Alternativas: servir la app por HTTP local o empaquetarla (Tauri/Electron).
- **Streams:** se soportan HLS (hls.js) y MPEG-TS (mpegts.js, carga bajo demanda). No hay DASH ni DRM.
- **Cabeceras:** `#EXTVLCOPT` (User-Agent, Referer) no se pueden aplicar desde el navegador.
- **Guía:** al cargar una lista nueva se borra la guía guardada (los ids de canal cambian); hay que volver a cargarla. Se guarda solo la ventana de −6 h a +48 h de los canales que coinciden con la lista.
- Los datos (lista y guía) se guardan en IndexedDB del navegador. Las URLs con usuario/contraseña se almacenan en claro en ese almacenamiento local.
