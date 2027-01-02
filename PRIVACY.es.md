# Política de privacidad

QuietReplay no recoge, no envía y no vende tus datos.

[English](./PRIVACY.md)

## Qué hace

- Funciona dentro de Chrome, en tu equipo.
- Solo graba la página cuando pulsas **Grabar**.
- Guarda un archivo en tu carpeta de Descargas.
- La primera vez que grabas, pregunta si quieres ocultar contraseñas y datos privados en el archivo, y poner borrosos los campos en las capturas. Esa opción sigue apagada hasta que la actives. El video es la pantalla tal como la viste. Puedes dejar el video fuera del archivo guardado.
- Si la grabación llega a un límite de tamaño, QuietReplay conserva las notas más recientes, o quita cuerpos antiguos si ese es el límite alcanzado. El informe guardado dice que ocurrió.
- Si ocultar está apagado, la lista de red y Copiar como curl pueden contener cabeceras Authorization, cookies y claves de API.
- Mientras una pestaña graba, QuietReplay guarda una copia de recuperación de las notas en IndexedDB de este navegador para restaurarlas si Chrome reinicia el grabador. Esa copia usa el mismo ocultado que el archivo cuando ocultar está activado, incluidas las direcciones de petición que emparejan cuerpos de respuesta tardíos. Se borra al guardar, descartar o cerrar la grabación, y cuando tiene un día. Si el navegador arranca de nuevo, QuietReplay guarda esa copia hasta que la guardes en Descargas o la descartes, y después borra la copia de recuperación. No se sube.
- Las notas de red, de consola y de error vienen de la página. Una página hostil puede falsificar esas notas, tirarlas o repetirlas. El saludo y el contador por mensaje suben el listón; no hacen fiables las notas del mundo de la página frente a una página hostil. Los clics y las teclas se anotan en el puente aislado.
- Tras guardar, QuietReplay guarda el último ZIP en IndexedDB (`quietreplay-export`) para que **Abrir en el visor** pueda abrirlo. Esa copia caduca al cabo de un día, o antes si la organización fijó una retención más corta. Un ZIP que ya está en Descargas se queda hasta que lo borres. Si la política pide revisar antes de compartir, el ZIP se retiene en este almacén hasta que guardes la revisión. Si la política apaga las copias de recuperación, el último ZIP no se conserva después de esa revisión. No se sube.
- Mientras una pestaña graba, las capturas también se guardan en IndexedDB (`quietreplay-shots`) para poder recuperarlas si Chrome reinicia el grabador. No van cifradas en reposo. Se borran al guardar o descartar la grabación, y siguen el mismo plazo que la copia de recuperación.
- Las capturas tapan los campos de contraseña aunque ocultar esté apagado. Cuando ocultar está activado, también se tapan los campos de texto. El anfitrión de un shadow cerrado se tapa cuando no se pueden leer los campos de dentro. Si no se puede tapar, esa captura se deja fuera. El texto visible que no está en un campo, los marcos a los que la extensión no puede entrar y el video pueden seguir mostrando lo que había en pantalla.
- Un RUC de Perú sin etiqueta, o un CPF de Brasil de 11 dígitos sin etiqueta, se deja visible. Esos mismos números junto a su etiqueta se tapan cuando ocultar está activado.
- Cuando ocultar está activado, QuietReplay tapa un valor que va junto a un nombre de documento conocido, o que está guardado con ese nombre de campo. Los nombres son: DNI, DNIe, NIE, NIF, CIF, TIE, cédula, CC, CI, DUI, DPI, CURP, INE, RG, documento de identidad, national ID, identity card, passport, pasaporte, passaporte, driver license, driving licence, licencia de conducir, CNH, RUC, RUT, RFC, NIT, CUIT, CUIL, CPF, CNPJ, SSN, SIN, TIN, EIN, ITIN, NINO, VAT, IVA, GST, TFN, PESEL, CNP, codice fiscale, BSN, HETU, PPS, Aadhaar, PAN, IBAN, SWIFT, BIC, CLABE, CCI, CBU, CVU, routing, ABA, sort code, account number, número de cuenta, NHS, NSS, IMSS, NUSS, seguro social y social security. Un número suelto no se adivina por su longitud, salvo las comprobaciones de formato ya dichas (IBAN válido, tarjeta, CPF con puntos y DNI de Perú de 8 dígitos).
- Si no se puede leer la política de la organización, QuietReplay espera hasta 5 segundos al arrancar y 2 segundos después, reintenta y entonces usa los ajustes más estrictos: ocultar forzado, video apagado, cuerpos de red apagados, copias de recuperación apagadas y revisión antes de compartir activada.
- Tras un reinicio del navegador, las copias de recuperación esperan en la ventana hasta que las guardes o elijas **Descartar**.

## Qué no hace

- No pide una cuenta.
- No envía nada a internet: ni estadísticas ni avisos de fallos.
- Un clic se guarda como el nombre del botón o del enlace, no como el texto de dentro de un campo.
- Cada tecla que pulsas queda anotada. En un campo de contraseña la nota es `*`. En los demás campos es la tecla, salvo que actives **Ocultar contraseñas y datos privados**: entonces las letras escritas en campos de texto también son `*`.
- Esa opción viene apagada hasta que elijas. Tapa textos privados habituales en el archivo y pone borrosos los campos en las capturas. El video es la pantalla tal como la viste.
- Tus ajustes se quedan en este navegador. No se copian a tu cuenta de Google.

## Permisos

Chrome permite a QuietReplay actuar en la pestaña que estás viendo, guardar el archivo, recordar tus ajustes y grabar el video de esa pestaña. Al pulsar Grabar puede pedir acceso a ese sitio para que la grabación siga si recargas la página. Hace falta Chrome 116 o posterior.

## Contacto

Si tienes dudas, escribe en la página del proyecto. Para avisos de seguridad, usa [SECURITY.es.md](./SECURITY.es.md).
