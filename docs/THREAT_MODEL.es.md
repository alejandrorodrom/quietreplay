# Modelo de amenazas

[English](./THREAT_MODEL.md)

Este es un esquema STRIDE de QuietReplay 2.1.2. No es una certificación.

| STRIDE | Ejemplo | Mitigación |
|--------|---------|------------|
| Spoofing | Una página hostil falsifica notas de consola, red o error | El mundo aislado anota clics y teclas. Las notas del mundo de la página quedan marcadas como no fiables. Saludo, HMAC y contador por mensaje. MAIN no puede guardar la clave en secreto. |
| Tampering | La página tira o repite eventos `qr-*` | Contador de repetición. La captura aislada sigue si MAIN es hostil. Se documenta que las notas del mundo de la página no son fiables frente a una página hostil. |
| Repudiation | Un ZIP compartido se edita después de guardar | `manifest.json` en el ZIP lista hashes SHA-256 de los archivos. |
| Information disclosure | Secretos en el ZIP, capturas, video o copia de recuperación | Ocultar opcional. Las capturas tapan regiones en la imagen. Las copias de recuperación se ocultan. El último ZIP en IndexedDB caduca. El video nunca se tapa. |
| Denial of service | Una página ocupada llena el búfer de notas | Los límites conservan las notas más recientes o quitan cuerpos antiguos. Coverage anota el hueco. |
| Elevation of privilege | La página lee el almacenamiento de la extensión | Los content scripts no exponen `chrome.storage` a MAIN. Los tokens se quedan en el mundo aislado y en el service worker. |

## Fuera de alcance

- Una página hostil que observa lo que el usuario escribe en esa misma página.
- Tapar el video de la pestaña.
- Grabar dentro de marcos a los que la extensión no puede entrar.
- El interior de un shadow DOM cerrado (los clics se atribuyen al anfitrión).
