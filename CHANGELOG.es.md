# Registro de cambios

Todos los cambios notables de este proyecto se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/),
y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

[English](./CHANGELOG.md)

## [2.1.2] - 2027-01-01

### Añadido

- Tras guardar, la ventana muestra el nombre del archivo, que está en Descargas, **Abrir en el visor** y **Mostrar en la carpeta**. Si ocultar estaba apagado, pide revisar el archivo antes de compartirlo
- Si se cerró la pestaña y QuietReplay guardó el archivo, la siguiente visita a la ventana ofrece **Descartar**
- Los puntos de recuperación en IndexedDB se ocultan igual que el ZIP y caducan al cabo de un día. Si el navegador se reinicia, las copias que quedan esperan a que las guardes o las descartes
- `report.json` usa el esquema `quietreplay/v2` e incluye un objeto `coverage` legible por máquina: cuándo empezó y paró la captura, por qué se detuvo, si un límite quitó notas o cuerpos, los intervalos con el puente conectado, el acceso denegado a un sitio y si el video está en el archivo. Los archivos `quietreplay/v1` se siguen abriendo
- La página de archivos guardados muestra esos huecos en la línea de pasos
- Mientras se graba, la ventana puede dejar el video fuera del ZIP
- Si ocultar y el video están activos a la vez, QuietReplay avisa en la ventana, en Ajustes y al guardar
- La primera vez que grabas, QuietReplay pregunta si quieres ocultar contraseñas y datos privados
- Después de guardar, QuietReplay dice si el video quedó en el archivo, si ocultar estaba apagado y si la lista de red o Copiar como curl pueden contener secretos
- Si Chrome reinicia el grabador, QuietReplay recupera las notas que aún tiene. La ventana dice que puede que falten notas, y el informe indica qué
- Tras reiniciar el navegador, una grabación recuperada espera en la ventana hasta que la guardes o elijas **Descartar**
- El visor puede abrir el archivo que se acaba de guardar, o dice su nombre y carpeta si no puede

### Cambiado

- Las notas de la página siguen usando un saludo, un contador por mensaje y un nombre de canal que no incluye la clave. Una página hostil aún puede falsificar o tirar esas notas
- Los ajustes se pueden bloquear con una política de la organización (`storage.managed`)
- La grabación y el tapado de capturas también corren en los marcos a los que la extensión puede entrar. Los marcos sin acceso se nombran en el informe
- El visor tiene una pantalla **Revisar antes de compartir**. El informe lista **Lo que no se ocultó**
- Al llegar a 8.000 notas se conservan las más recientes. Al llegar al límite de datos de la página se quitan cuerpos antiguos de petición y respuesta y se conservan las notas. La ventana dice qué límite se alcanzó
- Las copias de recuperación emparejan cuerpos de respuesta tardíos por id de petición, para que ocultar pueda tapar las claves guardadas
- Las notas de la página viajan con un saludo. La página sigue sin ser de confianza para red, consola o errores
- Navegar a otro sitio queda como un motivo de parada propio
- El límite de datos de la página cuenta los cuerpos de petición y las respuestas XHR, además de las respuestas fetch
- El aviso de la página de archivos dice que el filtro de datos privados se aplicó al guardar, y que ocultar no tapa el video
- Los atajos de teclado dejan el video fuera del ZIP cuando ocultar está activado
- La página ya no puede leer el token de captura desde `window`. Los clics y las teclas se anotan solo en el puente aislado. La red, la consola y los errores de la página quedan marcados como procedentes de la página
- Los tiempos de la línea usan el momento en que empezó la grabación, también después de un recorte
- Al cerrar la pestaña se guarda la grabación y el informe dice que se cerró la pestaña
- El video y la lista de red vienen activados salvo que los apagues
- Los puntos de recuperación se escriben al menos cada 1,5 segundos aunque sigan llegando notas
- La primera pregunta de ocultar empieza a grabar después de elegir, y solo aparece si no había un ajuste anterior
- **Ver un archivo guardado** es un botón a todo lo ancho debajo de Grabar
- El informe legible conserva el motivo real de la parada y anota un reinicio de QuietReplay en su propia línea
- Los huecos de la línea de tiempo usan tiempos reales. Si no se conoce la duración, se omite. Los nombres de sitio ya no terminan en `/*`

### Corregido

- Con ocultar activado, las teclas dentro de un shadow DOM cerrado se guardan como `*`, aunque el anfitrión sea un `div`
- Las capturas tapan el anfitrión de un shadow cerrado cuando no se pueden leer los campos de dentro, y una captura que no se puede tapar se deja fuera del ZIP
- Las capturas se guardan en un almacén IndexedDB propio para que un ZIP recuperado pueda incluirlas si se reinicia el grabador
- **Revisar antes de compartir** dice lo que contiene el archivo abierto. La copia para compartir se reescribe, y el aviso dice si se dejó fuera el video
- Si la política pide revisar antes de compartir, el ZIP no entra en Descargas hasta guardar esa revisión
- Si no se puede leer la política de la organización, QuietReplay usa los ajustes más estrictos y lo dice
- Las notas de la página usan un canal nuevo en cada inyección. Un salto enorme de secuencia se rechaza. Si dejan de llegar notas, el informe lo dice
- Con ocultar activado, se tapan respuestas SAML, IBAN con espacios, JSON corto en base64, JSON en CDATA y claves de ancho completo. Un id de 11 dígitos sin etiqueta, un SKU corto y un hash de 44 caracteres se dejan visibles
- Con ocultar activado, las teclas dentro de shadow DOM y de elementos personalizados se guardan como `*`, y las notas de `contenteditable` ya no conservan el texto escrito
- Las capturas tapan los campos en la imagen. La página no se pone borrosa, así que la grabación ya no parpadea
- El informe vuelve a incluir la dirección, el título y los datos del navegador
- Reiniciar QuietReplay ya no dice que un límite de tamaño recortó el inicio de la sesión
- Dos pestañas grabando a la vez conservan las dos copias de notas de recuperación
- Con ocultar activado, las copias de recuperación ya no guardan tokens en claro en las claves de IndexedDB
- Las líneas de consola cubren por completo las credenciales Basic y Bearer
- La ventana vuelve a avisar de que la lista de red y Copiar como curl pueden incluir secretos si ocultar está apagado, y muestra todos los avisos al guardar
- Un clic de unos segundos antes de que Chrome reiniciara QuietReplay se conserva si la copia de recuperación aún lo tiene
- Un ZIP de recuperación se conserva si la descarga falla, y se marca cuando se perdió el video
- El visor ya no se abre vacío después de **Abrir en el visor**
- Una página ocupada ya no puede impedir que se escriba el punto de recuperación
- Una sesión antigua ya no reaparece tras reiniciar el navegador porque se reutilizó el id de la pestaña
- La página no puede sustituir el canal de captura después del primer saludo. Las notas de la página conservan la marca de no confiables
- Ocultar cubre credenciales Basic en texto libre, cuerpos XML, cabeceras de credencial, JSON `credentials.value`, tokens codificados en la URL y `token:` en la consola
- Con «Ocultar contraseñas y datos privados» activado, las letras escritas en áreas de texto y en campos `contenteditable` se guardan como `*`
- Los cuerpos de formulario (`application/x-www-form-urlencoded`) y los pares `{name, value}` ocultan el valor de las claves sensibles
- Las líneas de consola y las peticiones fallidas ocultan secretos en URL y en objetos JSON registrados
- Las URL guardadas ocultan `code`, `state`, `key`, `sig` y `signature`, los tokens del fragmento y la contraseña de la URL, y conservan los parámetros repetidos
- Se ocultan cabeceras habituales de clave de API, como `api-key` y `x-goog-api-key`
- Se actualizan las dependencias de desarrollo que marcaba `pnpm audit`: `cross-spawn`, `ws`, `css-what`, `minimatch` y `@isaacs/nonrecursive-glob-match`
- `htmlparser2` queda fijado en 12 y `domutils` en 4.1.2, así que dejan de aplicar los avisos restantes de `domutils` del analizador HTML de WXT
- Los atajos ya no meten en el ZIP un video sin tapar mientras ocultar está activado
- Una petición lenta puede conservar el cuerpo de la respuesta aunque lleguen notas posteriores
- Ocultar cubre cuerpos de texto en base64, formularios multipart, campos `csrf`, JWT en la ruta de la URL, `X-Signature` y `X-Otp`, y el DNI y los móviles de Perú cuando van etiquetados
- En `report.json`, `coverage` puede ser `null` si el archivo se armó sin una sesión en vivo. Un límite de cuerpos se informa como cuerpos quitados, no como inicio recortado
- Ajustes ya no pide desmarcar una casilla que solo está en la ventana. Los avisos se ven como avisos. Los huecos de la línea muestran su tiempo y su duración
- La última captura de **Detener y guardar** se toma mientras ocultar aún puede tapar campos, también en marcos y shadow DOM cerrado
- Reiniciar QuietReplay ya no dice que un límite de tamaño o una captura que falta recortó la sesión
- Si la política pide revisar antes de compartir, la copia que llega a Descargas es la revisada, y **Guardar juntas** espera esa revisión
- Una copia para compartir reescribe el informe legible y los hashes. El aviso dice qué contiene la copia
- Tras reiniciar el navegador, una grabación recuperada espera a que la guardes o la descartes
- Las capturas tapan los campos de contraseña aunque ocultar esté apagado. Un RUC de Perú o un CPF de Brasil sin etiqueta se dejan visibles; los valores etiquetados se siguen tapando
- Un `pushState` en la misma página conserva las notas de consola, red y navegación
- Reiniciar QuietReplay mientras se guarda un archivo ya no borra esa sesión porque terminó una descarga anterior
- Tras reiniciar el navegador, se reintenta una lectura fallida de la política, y un archivo recuperado se puede guardar salvo que haga falta revisarlo
- Si la página definió primero el gancho de arranque, QuietReplay no entrega la clave de las notas y el informe lo dice
- Cuando ocultar está activado, se tapa un valor junto a un nombre de documento conocido. La lista está en la política de privacidad
- Una copia revisada solo se libera si coincide con el original retenido. La copia para compartir conserva el idioma del informe original
- Los marcos a los que QuietReplay no puede entrar se nombran con su id de marco. **REC!** también sale cuando no se pudieron guardar las notas

## [2.1.1] - 2026-11-26

### Añadido

- La página de archivos guardados muestra el logo de QuietReplay junto al título

## [2.1.0] - 2026-11-26

### Añadido

- Página para abrir archivos guardados de QuietReplay en este equipo, cambiarles el nombre y guardar varias grabaciones en un solo archivo (`quietreplay-bundle/v1`)

### Cambiado

- El popup, los ajustes y la página de archivos guardados usan palabras cotidianas, y el README describe cada control de esas pantallas
- La página de archivos guardados muestra el video entero. Desaparece la tira de capturas; la cuenta sigue en **De un vistazo**, y las fotos siguen en el archivo

### Eliminado

- Tira de capturas en la página de archivos guardados

## [2.0.0] - 2026-11-26

### Cambiado

- La grabación guarda toda la sesión desde **Grabar** hasta **Detener y guardar** (sin ventana de tiempo)
- Textos del popup, los ajustes y la descripción de Chrome en lenguaje cotidiano: la acción principal es **Grabar**
- Ocultar contraseñas y datos privados sigue apagado hasta que lo actives
- El informe legible describe los clics con palabras, sin códigos de la página
- Los pasos del informe nombran la tecla pulsada y, en los clics, el texto del botón o la etiqueta del campo (aria-label, `<label>`, placeholder, contenedores de formulario), sin leer lo escrito
- El informe JSON y Markdown incluye todos los pasos, errores y requests fallidos (sin tope)
- La captura guarda la sesión completa: sin tope de eventos, capturas, video, bodies ni consola

### Eliminado

- Ajuste de duración del búfer (30 s–5 min)

## [1.0.0] - 2026-11-25

### Añadido

- Extensión Chrome MV3 local de captura de bugs (iniciar / detener / guardar) con búfer circular
- Consola, errores, clics, navegación, capturas; video y cuerpos de red activos por defecto
- Popup con estado claro de capturando / detenido; la captura sobrevive recargas hasta detenerla
- Captura de red (fetch/XHR) y HAR 1.2; se excluye tráfico `chrome-extension://` de la extensión
- Ofuscación opcional (redacción + blur de inputs), apagada por defecto
- Video de pestaña vía `tabCapture` + MediaRecorder offscreen
- Página de opciones: duración del búfer, cuerpos de red, video, ofuscación, carpeta de descarga, reglas extra, idioma ES/EN
- Exportación ZIP: `report.json`, `report.md`, `console.json`, `events.json`, `network.har`, capturas, `video.webm` opcional
- Check de cero red en CI, tests unitarios, e2e Playwright
- Docs bilingües (EN/ES), SECURITY, CONTRIBUTING, PRIVACY, plantillas de comunidad

## [0.1.0] - 2026-11-25

### Añadido

- Scaffold inicial y pipeline de captura (supersedido por 1.0.0 en el mismo tren de release)
