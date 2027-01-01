# Registro de cambios

Todos los cambios notables de este proyecto se documentan en este archivo.

El formato sigue [Keep a Changelog](https://keepachangelog.com/es-ES/1.1.0/),
y el proyecto usa [Versionado Semántico](https://semver.org/lang/es/).

[English](./CHANGELOG.md)

## [Sin publicar]

## [2.1.2] - 2027-01-01

### Añadido

- `report.json` incluye un objeto `coverage` legible por máquina: cuándo empezó y paró la captura, por qué se detuvo, si un límite recortó el inicio, los intervalos con el puente conectado, el acceso denegado a un sitio y si el video está en el archivo
- La página de archivos guardados muestra esos huecos en la línea de pasos
- Mientras se graba, la ventana puede dejar el video fuera del ZIP
- Si ocultar y el video están activos a la vez, QuietReplay avisa en la ventana, en Ajustes y al guardar

### Cambiado

- Al llegar a 8.000 notas o al límite de datos de la página, la grabación sigue, se conserva el final de la sesión y la ventana lo dice. El icono muestra `!` hasta que guardas
- El límite de datos de la página cuenta los cuerpos de petición y las respuestas XHR, además de las respuestas fetch
- El aviso de la página de archivos dice que el filtro de datos privados se aplicó al guardar, y que ocultar no tapa el video

### Corregido

- Con «Ocultar contraseñas y datos privados» activado, las letras escritas en áreas de texto y en campos `contenteditable` se guardan como `*`
- Los cuerpos de formulario (`application/x-www-form-urlencoded`) y los pares `{name, value}` ocultan el valor de las claves sensibles
- Las líneas de consola y las peticiones fallidas ocultan secretos en URL y en objetos JSON registrados
- Las URL guardadas ocultan `code`, `state`, `key`, `sig` y `signature`, los tokens del fragmento y la contraseña de la URL, y conservan los parámetros repetidos
- Se ocultan cabeceras habituales de clave de API, como `api-key` y `x-goog-api-key`
- Se actualizan las dependencias de desarrollo que marcaba `pnpm audit`: `cross-spawn`, `ws`, `css-what`, `minimatch` y `@isaacs/nonrecursive-glob-match`
- `htmlparser2` queda fijado en 12 y `domutils` en 4.1.2, así que dejan de aplicar los avisos restantes de `domutils` del analizador HTML de WXT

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
