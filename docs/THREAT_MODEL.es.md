# Modelo de amenazas

[English](./THREAT_MODEL.md)

Este es un esquema por componente de QuietReplay 2.1.2. No es una certificación.

## Mundo MAIN de la página

Una página hostil puede falsificar, tirar o repetir notas de consola, red o error. Esas notas siguen marcadas como no fiables y no tienen integridad frente a una página hostil. La clave del saludo se entrega a MAIN y no puede permanecer secreta ahí. Antes de inyectar, QuietReplay comprueba que `__quietreplay_boot` no esté ya definido. Si la página instaló ese gancho primero, QuietReplay no entrega la clave y la cobertura anota `pageCaptureCompromised`. Una página que envuelve `Object.defineProperty` aún puede observar el gancho: mientras la clave pase por MAIN no hay integridad. El gancho de arranque no es configurable y corre una sola vez. Las notas de la página usan `dispatchEvent` de un realm limpio `about:blank` cuando se puede crear ese iframe. Si no se puede crear, la cobertura anota que se cortó esa captura. Una reinyección en el mismo documento conserva el canal vivo. Una carga real del documento recibe un canal y un nonce nuevos. Un salto de secuencia mayor que 10.000 se rechaza, así que un `seq` enorme no puede congelar las notas siguientes. Si dejan de llegar notas de la página o el latido, la cobertura anota que se cortó esa captura.

## Puente aislado

Los clics y las teclas se anotan aquí. La página no puede leer el token de captura. Con ocultar activado, un tipo de campo desconocido se guarda como `*`. El anfitrión de un shadow cerrado cuenta como campo. El interior de un shadow cerrado sigue sin poder nombrarse; el clic se atribuye al anfitrión.

## Service worker y almacenamiento

Los puntos de recuperación en IndexedDB `quietreplay` se ocultan cuando ocultar está activado y caducan por TTL. Las capturas viven en `quietreplay-shots` y se reúnen otra vez tras un reinicio. El último ZIP en `quietreplay-export` caduca por TTL; una fila sin `savedAt` se trata como caducada. `retentionHours` no borra un ZIP que ya está en Descargas. Si no se puede leer `storage.managed`, se aplica la política más estricta.

## Archivo guardado

Ocultar, si está activado, tapa secretos habituales. Las capturas tapan campos en la imagen; si no se pueden tapar, la captura se descarta. El video nunca se tapa. `manifest.json` lista hashes SHA-256 de los archivos. **Revisar antes de compartir** dice lo que contiene el archivo abierto. Si la política fija `requireReviewBeforeShare`, Descargas espera a que se guarde esa revisión, y el archivo que se descarga es la copia revisada.

## Fuera de alcance

- Una página hostil que observa lo que el usuario escribe en esa misma página.
- Tapar el video de la pestaña.
- Grabar dentro de marcos a los que la extensión no puede entrar.
- Nombrar cada control dentro de un shadow DOM cerrado.
- Capturar tramas de WebSocket. Los eventos enviados por el servidor se anotan sin cuerpo.
