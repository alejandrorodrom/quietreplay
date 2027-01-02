# Desplegar QuietReplay con política de la organización

[English](./DEPLOY.md)

Los administradores pueden bloquear QuietReplay con la política de extensiones gestionadas de Chrome o Edge. Las claves son `forceHiding`, `disableVideo`, `disableNetworkBodies`, `disableRecoveryCopy`, `downloadSubfolder`, `retentionHours` y `requireReviewBeforeShare`. También se pueden bloquear sitios con `runtime_blocked_hosts`.

Si QuietReplay no puede leer `chrome.storage.managed`, usa los ajustes más estrictos y lo dice en la ventana y en Ajustes:

- `forceHiding`: activado
- `disableVideo`: activado
- `disableNetworkBodies`: activado
- `disableRecoveryCopy`: activado
- `requireReviewBeforeShare`: activado

La primera lectura al arrancar Chrome espera hasta 5 segundos. Las lecturas siguientes esperan hasta 2 segundos. Una lectura fallida se reintenta; no se queda como respuesta permanente. Al abrir la ventana se vuelve a preguntar.

En Windows, pon los valores en `HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<extension-id>\policy`. En macOS, usa un plist gestionado de `com.google.Chrome`. Google Admin puede subir la política para el id de Chrome Web Store. Microsoft Edge usa `ExtensionSettings`.

QuietReplay no pide el permiso `alarms`. Las copias de recuperación y el último ZIP caducan la próxima vez que QuietReplay arranca o cuando la ventana pide el estado. Las copias de IndexedDB y un ZIP normal no van cifrados en reposo.
