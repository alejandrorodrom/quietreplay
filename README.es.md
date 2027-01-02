<!-- QuietReplay logo: cambia con el tema claro/oscuro de GitHub. -->
<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="logo/quietreplay-logo-dark.svg">
    <source media="(prefers-color-scheme: light)" srcset="logo/quietreplay-logo-light.svg">
    <img alt="QuietReplay" src="logo/quietreplay-logo-light.svg" width="360">
  </picture>
</p>

<p align="center">
  <a href="https://github.com/alejandrorodrom/quietreplay/actions/workflows/ci.yml"><img src="https://github.com/alejandrorodrom/quietreplay/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="https://github.com/alejandrorodrom/quietreplay/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/alejandrorodrom/quietreplay/ci.yml?label=tests" alt="Tests"></a>
  <a href="https://github.com/alejandrorodrom/quietreplay/actions/workflows/npm-audit.yml"><img src="https://github.com/alejandrorodrom/quietreplay/actions/workflows/npm-audit.yml/badge.svg" alt="npm audit"></a>
  <img src="https://img.shields.io/badge/network-none-lightgrey" alt="No network">
  <img src="https://img.shields.io/badge/Chromium-supported-4285F4?logo=chromium&logoColor=white" alt="Chromium">
  <a href="https://chromewebstore.google.com/detail/quietreplay/aihgfajdfplpdohobcfhoamodgpajfhi"><img src="https://img.shields.io/badge/Chrome-Web%20Store-4285F4?logo=googlechrome&logoColor=white" alt="Chrome Web Store"></a>
  <a href="https://microsoftedge.microsoft.com/addons/detail/quietreplay/njaadcilkgchehlpjhpepiigpoflpmnb"><img src="https://img.shields.io/badge/Edge-Add--ons-0078D7?logo=microsoftedge&logoColor=white" alt="Microsoft Edge Add-ons"></a>
  <a href="https://github.com/alejandrorodrom/quietreplay/releases"><img src="https://img.shields.io/github/v/release/alejandrorodrom/quietreplay?label=version" alt="Version"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
  <a href="https://api.scorecard.dev/projects/github.com/alejandrorodrom/quietreplay"><img src="https://api.scorecard.dev/projects/github.com/alejandrorodrom/quietreplay/badge" alt="OpenSSF Scorecard"></a>
  <a href="https://www.bestpractices.dev/projects/17177"><img src="https://www.bestpractices.dev/projects/17177/badge" alt="OpenSSF Best Practices"></a>
  <img src="https://img.shields.io/badge/node-%3E%3D22.12-brightgreen" alt="Node.js >=22.12">
</p>

# QuietReplay

QuietReplay graba lo que haces en una página web y guarda un archivo en tu equipo, para verlo después o enviárselo a alguien. Pulsa **Grabar**, haz lo que quieres mostrar y pulsa **Detener y guardar**. No se envía nada a internet y no hay que crear una cuenta.

[English](./README.md) · [Privacidad](./PRIVACY.es.md) · [Contribuir](./CONTRIBUTING.es.md) · [Seguridad](./SECURITY.es.md) · [Gobernanza](./GOVERNANCE.es.md) · [Roadmap](./ROADMAP.es.md) · [OpenSSF](./docs/OPENSSF.es.md)

## Instalar

- [Chrome Web Store](https://chromewebstore.google.com/detail/quietreplay/aihgfajdfplpdohobcfhoamodgpajfhi)
- [Microsoft Edge Add-ons](https://microsoftedge.microsoft.com/addons/detail/quietreplay/njaadcilkgchehlpjhpepiigpoflpmnb)

O [instálala desde el código](#para-quien-la-instala-desde-el-código).

Las palabras de esta guía son las mismas que aparecen en la pantalla.

## Grabar una página

1. Abre la página. Tiene que ser un sitio normal (la dirección empieza por `http://` o `https://`). QuietReplay no puede grabar las páginas propias de Chrome, la Chrome Web Store ni otra extensión.
2. Pulsa el icono de QuietReplay. Al pasar el cursor dice **QuietReplay — grabar esta página**.
3. Pulsa **Grabar**. Chrome puede pedir acceso a ese sitio. Acéptalo si vas a recargar la página. Si lo rechazas, esta vista se puede grabar, pero al recargar pueden dejar de anotarse cosas nuevas.
4. Haz lo que quieres mostrar. Puedes cerrar la ventana de QuietReplay: la grabación sigue. Si recargas la página, la grabación sigue. Si cierras la pestaña, se guarda la grabación.
5. Abre QuietReplay otra vez y pulsa **Detener y guardar**.

Graba una página cada vez. El video es el de la pestaña donde pulsaste **Grabar** por última vez.

### Qué dice la ventana

| Lo que ves | Cuándo |
|------------|--------|
| **Listo** | En esta pestaña no se está grabando. El texto dice que pulses **Grabar**. |
| **Grabando…** | QuietReplay está grabando. El texto dice que pulses **Detener y guardar** al terminar. El botón se pone rojo. |
| **Guardando…** | Se está escribiendo el archivo. El botón no se puede pulsar. |
| **Guardado** | El archivo está en Descargas. La ventana muestra el nombre, **Abrir en el visor** y **Mostrar en la carpeta**. Si ocultar estaba apagado, pide revisar el archivo antes de compartirlo. |

Mientras grabas aparece **Nombre del archivo**. Puedes cambiarlo. Si lo dejas así, se usa ese nombre. El campo se oculta mientras se guarda.

Si la grabación llega a 8.000 notas, QuietReplay conserva las notas más recientes. Si los datos de la página llegan a su límite, se quitan cuerpos antiguos de petición y respuesta y las notas se quedan. La ventana dice qué límite se alcanzó. El icono de la barra muestra que hay una grabación en curso hasta que guardas.

Si el video se está grabando de verdad, aparece **Incluir el video** antes de guardar. Si el video falló, esa casilla no se muestra. Ocultar nunca tapa el video. Si ocultar está activado, la casilla empieza desmarcada, la ayuda dice **Déjalo apagado**, y la ventana avisa de que ocultar no tapa el video.

Si **Grabar un video** está activado, bajo el botón sale una de estas frases:

- **Empezando el video…**
- **El video también se está grabando**
- **No se pudo grabar el video. El resto sí se guarda.**

**Idioma** es **English** o **Español**. Cambiarlo aquí se guarda al momento. La misma elección está en **Ajustes**, donde igual hay que pulsar **Guardar ajustes**. La primera vez, QuietReplay sigue a Chrome: español si el idioma de Chrome es español, e inglés en los demás casos.

**Ver un archivo guardado** es el botón con borde debajo de **Grabar**. Abre la página de [Ver un archivo guardado](#ver-un-archivo-guardado).

**Ajustes** abre la página de [Ajustes](#ajustes).

### El icono de la barra

| Marca | Significado |
|-------|-------------|
| **REC** | Esta pestaña se está grabando. |
| **REC!** | Esta pestaña sigue grabando. Se alcanzó un límite de tamaño, Chrome reinició QuietReplay, no se pudo escribir una copia de recuperación, o no se pudieron guardar las notas. |
| **…** | Esta pestaña se está guardando. |
| **✓** | Acaba de guardarse. Desaparece al momento. |

Recargar no quita **REC** mientras la grabación siga.

## Atajos de teclado

Chrome propone estos. Se pueden cambiar en `chrome://extensions/shortcuts`. En un Mac, Alt es la tecla Opción.

| Atajo | Qué hace |
|-------|----------|
| `Alt+Mayús+R` | Empezar a grabar, o parar y guardar |
| `Alt+Mayús+B` | Parar y guardar. Si esta pestaña no está grabando, no pasa nada. |
| `Alt+Mayús+L` | Abrir QuietReplay |

## Ajustes

Puedes grabar sin cambiar nada. Pulsa **Guardar ajustes** cuando los cambies. QuietReplay los recuerda en este navegador. No se copian a tu cuenta de Google.

La carpeta, el idioma y **Ocultar contraseñas y datos privados** se usan al pulsar **Detener y guardar**.

**Guardar lo que carga la página** y **Grabar un video** se usan la próxima vez que pulses **Grabar**. Si la página se recarga durante una grabación, **Guardar lo que carga la página** se lee de nuevo.

| Ajuste | Al empezar | Qué hace |
|--------|------------|----------|
| **Idioma** | El de Chrome | English o Español, para QuietReplay y para el informe legible. |
| **Guardar lo que carga la página** | Activado | Guarda los datos que la página envía y recibe. Apágalo si el archivo quedaría demasiado grande. El archivo sigue anotando que hubo una petición. |
| **Grabar un video** | Activado | Un video de la página, para verlo después. |
| **Ocultar contraseñas y datos privados (beta)** | Apagado hasta que elijas | Beta. La primera vez que pulsas **Grabar**, QuietReplay pregunta. Al elegir, empieza la grabación. Las instalaciones que ya guardaron un ajuste no vuelven a preguntar. Si está activado, tapa contraseñas y datos privados en el ZIP y en la copia de recuperación (incluida la lista de red), y pone borrosos los campos en las capturas. El video es la pantalla tal como la viste. Si esto y **Grabar un video** están activos a la vez, Ajustes dice que ocultar no tapa el video, y que eliges **Incluir el video** en la ventana al detener. |
| **Carpeta en Descargas** | `quietreplay` | Los archivos van dentro de esta carpeta. Si la borras, se usa el nombre `quietreplay`. Se quitan las barras. |
| **Más formas de ocultar** | Vacío | Solo se usa si **Ocultar contraseñas y datos privados** está activado. Se abre solo si ya guardaste algo aquí. |

**Palabras que quieres ocultar en el archivo** — una palabra o frase por línea. Si aparece en el archivo, se sustituye por `[REDACTED]`. Basta una palabra normal. No distingue mayúsculas. Caracteres como `(` y `[` empiezan un patrón: si no los cierras, **Guardar ajustes** no guarda y el mensaje **Esta línea no se puede usar** nombra esa línea.

**Zonas que quieres ver borrosas** — una por línea. Son los nombres que muestra Chrome al inspeccionar la página. Se ven borrosas en las capturas. Si no sabes qué escribir, déjalo vacío. Para copiar un nombre:

1. Pulsa el área con el botón derecho y elige **Inspeccionar**.
2. Pulsa con el botón derecho la línea resaltada y elige **Copiar**, luego **Copiar selector**.
3. Pégalo en una línea sola.

Un nombre que no coincide con nada se guarda y, simplemente, no difumina nada.

Si se guardó bien, la página dice **Ajustes guardados**.

## Qué se graba

El archivo guarda las notas desde **Grabar** hasta **Detener y guardar**. Si la sesión llega a 8.000 notas, QuietReplay sigue grabando y conserva las notas más recientes. Si los datos de la página llegan a su límite, se quitan cuerpos antiguos de petición y respuesta y las notas se quedan. La ventana dice qué límite se alcanzó y, si importa el inicio, que guardes ahora y vuelvas a grabar. El informe nombra lo que se quitó. Si cierras la pestaña, se guarda la grabación. La siguiente vez que abras QuietReplay, dice que se cerró la pestaña y ofrece **Descartar**. Si Chrome reinicia QuietReplay mientras una pestaña graba, QuietReplay recupera las notas que aún tiene. Puede que falten notas; el informe indica qué, sin cambiar el motivo por el que paraste. Si la pestaña pasa a otro sitio, QuietReplay guarda la grabación. Si eso ocurre mientras QuietReplay está dormido, guarda la copia de recuperación al despertar; si la pestaña ya no existe, ese guardado es lo que queda.

La primera vez que pulsas **Grabar**, y solo si nunca guardaste esta elección, QuietReplay pregunta si quieres ocultar contraseñas y datos privados. Después de elegir, empieza la grabación. Escape no salta la pregunta.

| Entra | No entra |
|-------|----------|
| Los clics, con las palabras del botón o del enlace (no el texto que hay dentro de un campo) | Lo que escribiste, guardado como el contenido de un campo |
| Cada tecla que pulsas. En un campo de contraseña la nota es `*`. En los demás campos es la tecla, salvo que ocultar esté activado: entonces las letras de los campos de texto también son `*`. Mayús, Ctrl, Alt y la tecla Comando solas no se anotan. El espacio se escribe como Space. | Otras pestañas (capturas en beta: mantén visible la pestaña grabada para que Chrome no capture otra ventana) |
| Cada vez que la página cambia de dirección, con la dirección y el título | Imágenes, estilos y otros archivos que el navegador carga por su cuenta |
| Los errores que encuentra la página | Las direcciones de la propia QuietReplay |
| Los mensajes que la página escribe para sí misma (lo que un desarrollador llama consola). Una página hostil puede falsificar, tirar o repetir esas notas, y también las de red y de error. | Lo que ocurre solo dentro de un shadow DOM cerrado (el clic se nombra por el anfitrión), el visor de PDF, arrastrar y soltar, subir un archivo y el desplazamiento. |
| Las peticiones que hace la página. Una petición «no cargó» si falló o si el sitio respondió con un error. | Mensajes de WebSocket. Los eventos enviados por el servidor se anotan sin cuerpo. |
| Capturas al hacer clic, al cambiar de página y una al parar. Como mucho, una cada 2 segundos. | |
| Un video de esa pestaña, si **Grabar un video** está activado y la grabación sale bien | |

Ocultar, cuando lo activas, tapa en el archivo textos privados habituales: correos, teléfonos, números de tarjeta, direcciones IP, contraseñas dentro de una dirección web, cadenas largas que parecen un secreto, y un valor junto a un nombre de documento como DNI, RUC, CPF, SSN, pasaporte o IBAN. La lista completa está en [PRIVACY.es.md](./PRIVACY.es.md). Un número sin etiqueta no se adivina por su longitud, salvo un IBAN válido, una tarjeta, un CPF con puntos y un DNI de Perú de 8 dígitos. También tapa cabeceras de petición que llevan un inicio de sesión, una cookie o un token. Puede dejar fuera algo que tú consideres privado, y puede tapar algo que querías conservar (un correo, por ejemplo). También se aplican las líneas de **Palabras que quieres ocultar en el archivo**.

Las capturas tapan los campos de texto, las áreas de texto y las **Zonas que quieres ver borrosas** en la foto. La página no se pone borrosa. El video queda como viste la pantalla.

Si tu organización administra QuietReplay, Ajustes muestra **Administrado por tu organización** en las opciones bloqueadas. Los administradores pueden fijar `forceHiding`, `disableVideo`, `disableNetworkBodies`, `disableRecoveryCopy`, `downloadSubfolder`, `retentionHours` y `requireReviewBeforeShare` con Chrome Enterprise o `ExtensionSettings` de Edge, y pueden bloquear sitios con `runtime_blocked_hosts`. `retentionHours` cubre las copias de recuperación y el último ZIP en el navegador. No borra un ZIP que ya está en Descargas. Si no se puede leer la política, QuietReplay espera hasta 5 segundos al arrancar y 2 segundos después, reintenta, usa los ajustes más estrictos y lo dice. Ver [docs/DEPLOY.es.md](./docs/DEPLOY.es.md).

Ejemplo de JSON de política:

```json
{
  "forceHiding": true,
  "disableVideo": false,
  "disableNetworkBodies": false,
  "disableRecoveryCopy": false,
  "downloadSubfolder": "quietreplay",
  "retentionHours": 24,
  "requireReviewBeforeShare": true
}
```

En Windows, esos valores van en `HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<id-de-extensión>\policy`. En macOS, usa un plist administrado de `com.google.Chrome` con las mismas claves bajo el id de la extensión. Google Admin puede subir la política para el id de Chrome Web Store. Intune y GPO usan las plantillas ADMX de Chrome para extensiones administradas. Microsoft Edge usa `ExtensionSettings` y la política de extensiones de Edge, no la ruta de registro de Chrome.

`requireReviewBeforeShare` retiene el ZIP hasta **Guardar una copia para compartir** después de la revisión. Entonces se escribe el archivo original en Descargas.

## El archivo

Una grabación se guarda directo en **Descargas**, dentro de la carpeta de Ajustes (normalmente `quietreplay`). QuietReplay no pregunta dónde ponerla. Si Chrome está configurado para preguntar dónde guardar cada archivo, Chrome sí pregunta.

El nombre tiene esta forma: `quietreplay-20261126-133045-ejemplo.com.zip`: la palabra quietreplay, la fecha, la hora y el sitio. Si ocultar está activado, el sitio se omite y el nombre termina en `page`. Los caracteres que no pueden ir en un nombre se sustituyen. Si no pones `.zip`, se añade. Si el nombre es muy largo, se recorta.

Al abrir el ZIP hay:

| Archivo | Qué es |
|---------|--------|
| `report.md` | Un informe legible en el idioma que tenías elegido: qué hiciste, errores de la página, lo que no cargó y tu navegador (nombre, tamaño de la ventana, densidad de la pantalla, idioma, zona horaria). |
| `report.json` | Los mismos datos en un archivo estructurado. El nombre del esquema es `quietreplay/v2`. Los archivos antiguos `quietreplay/v1` se siguen abriendo. También incluye `coverage`: cuándo empezó y paró la captura, por qué se detuvo, si un límite quitó notas o cuerpos, cuándo QuietReplay estaba observando la página y si se denegó el acceso a un sitio. |
| `console.json` | Los mensajes de la página, con la hora y el tipo de mensaje. |
| `events.json` | La línea de tiempo completa. |
| `network.har` | Las peticiones de la página, solo si hubo alguna. HAR es una forma habitual de guardar una lista de peticiones. No hace falta para entender la grabación. |
| `screenshots/001-….jpg` | Las fotos, en orden. |
| `video.webm` | El video, solo si se grabó. |

En el informe legible, un paso es uno de estos: **Clic en «…»**, **Clic en la página**, **Pulsó la tecla …**, **Pulsó una tecla**, o **Abrió** seguido del nombre de la página.

## Ver un archivo guardado

Desde la ventana de QuietReplay, elige **Ver un archivo guardado**. El título de la página es **Archivos guardados**, con el logo de QuietReplay al lado. No se sube nada.

**Abrir archivos**, o suelta un archivo en cualquier parte de la página. Puedes abrir varios a la vez.

Cuando hay una grabación abierta, **Revisar antes de compartir** dice si los clics, los mensajes, la lista de red, las capturas, el video y el nombre del archivo están ocultos, o **No incluido** si esa parte no está. La fila del nombre muestra el nombre del ZIP. Usa **Ver lista de red**, **Ver capturas** y **Quitar el video** cuando esas partes existen, marca **He revisado el contenido** y luego **Guardar una copia para compartir**. La página dice si la copia conservó o dejó fuera el video. Una frase secreta opcional cifra esa copia como un archivo `.qrenc`. Quien la reciba la abre con QuietReplay y la misma frase.

- Una grabación se abre como un elemento en **Grabaciones**.
- Un archivo que contiene varias grabaciones las abre todas. Si **Título** está vacío, se rellena con el título guardado en ese archivo.
- Cada elemento muestra su nombre, el sitio y cuántos segundos duró.
- Pulsa un elemento para verlo. El actual queda resaltado.
- **Cambiar nombre** (el lápiz, o un doble clic en el nombre): escribe el nombre nuevo y pulsa Intro o haz clic fuera. Escape cancela. Un nombre vacío conserva el anterior. Este nombre es para la lista y para un archivo que guardes después. No cambia el archivo que ya está en Descargas.
- **Cerrar** (la ×) lo quita de la lista. El archivo en Descargas se queda.
- Los videos grandes usan memoria en esta pestaña. Cierra las grabaciones que ya no necesites.

Si el archivo no se puede usar, la página dice una de estas frases:

- **Este archivo no lo creó QuietReplay.**
- **No se pudo abrir este archivo.**
- **Falta una grabación dentro del archivo:** seguido del nombre interno. Las demás grabaciones sí se abren.
- **Este archivo no contiene grabaciones.**

### Una grabación

| Parte de la página | Qué muestra |
|--------------------|-------------|
| El nombre | El nombre de la lista. |
| El título de la página y la dirección | Dónde se grabó. |
| La línea de tiempo | Inicio, fin, duración en segundos y la versión de QuietReplay. |
| **Se aplicó el filtro de datos privados al guardar** | Solo si ocultar estaba activado al guardar el archivo. |
| Un aviso bajo esa marca | Sale si un límite de tamaño quitó notas o cuerpos, si Chrome reinició QuietReplay, o si el archivo incluye un video que ocultar no tapó. |
| Huecos en **Qué hiciste** | Un momento en el que QuietReplay no estaba observando las notas de la página, o un sitio que no se pudo grabar. |
| **De un vistazo** | Cuentas de **Errores**, **No cargó**, **Clics** y **Capturas**. |
| **Tiempo de la grabación** | Un reloj como `+0.0s`. Sigue al video. |
| **Video** | El reproductor, ocupando el espacio junto a los pasos, o **Esta grabación no tiene video.** La imagen se ve entera. |
| **Qué hiciste** | Cada paso con su tiempo, o **No se anotaron clics ni cambios de página.** |
| **Mensajes de la página** | Cada mensaje con su tiempo. **Mostrar** los filtra: **Todos**, **Errores**, **Avisos**, **Notas**, **Información**, **Detalle**. Si el filtro no encuentra nada: **No hay mensajes con este filtro.** |
| **Lo que no cargó** | La petición, el código de respuesta, la dirección y cuánto tardó, o **Nada falló al cargar.** |
| **Errores de la página** | El texto del error, o **No apareció ningún error.** |

Si hay video, la página dice: **El resaltado sigue el video. Pulsa un paso para ir a ese momento. Pulsa un mensaje, una carga fallida o un error para ver su detalle.** Un paso mueve el video. El nombre del botón es **Ir a** y el tiempo. Un mensaje, una carga fallida o un error abre una ventana con el texto completo. **Cerrar** la quita. Esc o un clic fuera también la quitan. Si hay video, **Ir a** también está en esa ventana. En una carga fallida, **Copiar petición**, **Copiar respuesta** y **Copiar como curl** copian ese texto. Si sale bien, aparece **Copiado**. Si no, **No se pudo copiar**.

Si no hay video, la página dice: **No hay video, así que las listas no se mueven con el tiempo. Pulsa un mensaje, una carga fallida o un error para ver su detalle.**

### Guardar juntas

**Guardar juntas** junta todas las grabaciones abiertas en un archivo, para compartirlas juntas.

| Control | Qué hace |
|---------|----------|
| **Título** | Opcional. Si lo dejas vacío, el título es **Grabaciones de QuietReplay**. |
| **Nombre del archivo** | Opcional. El texto gris es un nombre automático. Deja la caja vacía para usarlo. |
| **Guardar en un solo archivo** | No se puede pulsar hasta que haya una grabación abierta. Chrome pregunta dónde guardar. Este archivo no tiene que ir a la carpeta de QuietReplay. |

Mientras guarda, la página dice **Guardando…** y luego **Guardado en Descargas.** Si no puede, dice **No se pudo guardar el archivo.**

Ese archivo contiene `bundle.json` (esquema `quietreplay-bundle/v1`, con el título y la lista) y un ZIP por grabación dentro de una carpeta `cases`. Ábrelo después con **Abrir archivos** y cada grabación vuelve con su nombre.

## Para quien la instala desde el código

```bash
pnpm install
pnpm run build
```

Abre `chrome://extensions` → Modo desarrollador → **Cargar descomprimida** → elige `.output/chrome-mv3`.

Requiere un navegador Chromium: Chrome 116+ o Microsoft Edge 116+. La extensión no abre conexiones de red (`connect-src 'none'`).

## Scripts

Ver [CONTRIBUTING.es.md](./CONTRIBUTING.es.md).

## Licencia

MIT — ver [LICENSE](./LICENSE).
