# Inventario de datos

[English](./DATA_INVENTORY.md)

QuietReplay guarda datos solo en el equipo. No se envía nada a un servidor de QuietReplay.

| Almacén | Qué | Duración |
|---------|-----|----------|
| ZIP en Descargas | Informe, eventos, consola, HAR opcional, capturas, video opcional. No va cifrado salvo que guardes una copia `.qrenc` | Hasta que el usuario borre el archivo |
| IndexedDB `quietreplay` / `sessions` | Punto de recuperación mientras una pestaña graba | Se borra al guardar, descartar o al caducar la retención (24 h por defecto) |
| IndexedDB `quietreplay-export` / `last` | Último ZIP guardado para **Abrir en el visor** | 24 h por defecto, o `retentionHours` de la política de la organización. Una fila sin `savedAt` se trata como caducada. Este plazo no borra un ZIP que ya está en Descargas |
| IndexedDB `quietreplay-shots` / `shots` | Capturas tomadas mientras una pestaña graba. No van cifradas en reposo | Se borran al guardar, descartar, cuando caduca la copia de recuperación, o con el mismo plazo la próxima vez que QuietReplay arranca o la ventana pide el estado |
| `chrome.storage.local` `quietreplay.settings` | Ajustes del usuario | Hasta que el usuario los cambie o desinstale |
| `chrome.storage.managed` | Política de la organización | La controla el administrador |
| `chrome.storage.session` armado + notas por pestaña | Recuperación en sesión si se reinicia el service worker | Se borra al terminar la sesión del navegador |
| `chrome.storage.local` aviso del último guardado | Nombre y carpeta que muestra la ventana | Hasta la siguiente grabación o Descartar |

Las notas del mundo de la página (consola, errores, fetch, XHR) pueden contener lo que la página decidió anotar o enviar. Ocultar, cuando está activado, tapa patrones habituales de secretos. El video es la pantalla tal como se vio.
