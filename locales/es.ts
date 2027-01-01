/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import type { MessageKey } from './en';

export const es: Record<MessageKey, string> = {
  appName: 'QuietReplay',
  introIdle:
    'Pulsa Grabar en esta página. Al parar, el archivo se guarda en Descargas.',
  introArmed:
    'Haz lo que quieres mostrar. Luego pulsa Detener y guardar.',
  introSaving: 'Guardando el archivo en Descargas.',
  introReady: 'Guardado. Está en tu carpeta de Descargas.',
  statusIdle: 'Listo',
  statusArmed: 'Grabando…',
  statusSaving: 'Guardando…',
  statusReady: 'Guardado',
  videoOn: 'El video también se está grabando',
  videoOff: 'Empezando el video…',
  videoError: 'No se pudo grabar el video. El resto sí se guarda.',
  capEvents:
    'La grabación llegó a 8.000 notas. QuietReplay sigue grabando y conserva el final de la sesión.',
  capBodies:
    'La grabación llegó al límite de datos de la página. QuietReplay sigue grabando y conserva el final de la sesión.',
  hidingVideoWarn:
    'Ocultar está activado, pero el video es la pantalla tal como la viste. Desmarca Incluir el video si vas a compartir este archivo.',
  includeVideo: 'Incluir el video',
  includeVideoHint:
    'Ocultar nunca tapa el video. Déjalo apagado si vas a compartir el archivo.',
  arm: 'Grabar',
  stop: 'Detener',
  stopAndSave: 'Detener y guardar',
  zipFilename: 'Nombre del archivo',
  zipFilenameHint: 'Puedes cambiarlo. Si lo dejas así, se usa este nombre.',
  save: 'Guardar',
  openOptions: 'Ajustes',
  language: 'Idioma',
  spanish: 'Español',
  english: 'Inglés',
  optionsTitle: 'Ajustes',
  optionsIntro:
    'Puedes grabar con estos ajustes tal como están. Cámbialos solo si lo necesitas.',
  captureBodies: 'Guardar lo que carga la página',
  captureBodiesHint:
    'Guarda los datos que la página envía y recibe. Déjalo activado salvo que el archivo quede demasiado grande.',
  videoEnabled: 'Grabar un video',
  videoEnabledHint: 'Un video de la página, para verlo después.',
  obfuscationEnabled: 'Ocultar contraseñas y datos privados (beta)',
  obfuscationHint:
    'Beta. Viene apagado. Si lo activas, QuietReplay tapa contraseñas y datos privados en todos los archivos que escribe (incluida la lista de red), y difumina campos en las capturas. El video sigue siendo la pantalla tal como la viste.',
  screenshotsBetaHint:
    'Capturas (beta): Chrome captura la ventana que está delante. Mantén visible la pestaña que estás grabando, o una captura puede mostrar otra página.',
  downloadSubfolder: 'Carpeta en Descargas',
  downloadSubfolderHint:
    'Los archivos van dentro de esta carpeta. Si la borras, la carpeta se llama quietreplay.',
  advancedSummary: 'Más formas de ocultar',
  advancedHint:
    'Solo se usa si activaste «Ocultar contraseñas y datos privados». Si no sabes qué poner, deja las dos cajas vacías.',
  customRedaction: 'Palabras que quieres ocultar en el archivo',
  customRedactionHint:
    'Una palabra o frase por línea. Si aparece en el archivo, se sustituye por [REDACTED].',
  customBlur: 'Zonas que quieres ver borrosas',
  customBlurHint:
    'Una por línea. Son los nombres que muestra Chrome al inspeccionar la página. Se ven borrosas en las capturas. Si no sabes qué escribir, déjalo vacío.',
  invalidPattern:
    'Esta línea no se puede usar: {line}. Escribe una palabra normal, o cierra cada ( y [.',
  saveSettings: 'Guardar ajustes',
  settingsSaved: 'Ajustes guardados',
  reportTitle: 'Informe de QuietReplay',
  reportCoverage: 'Qué se observó',
  reportCoverageWindow: 'La captura fue de {from} a {to}.',
  reportCoverageStop: 'Se detuvo por: {reason}.',
  reportCoverageStopUser: 'pulsaste Detener y guardar',
  reportCoverageStopTab: 'se cerró la pestaña',
  reportCoverageNetwork:
    'Las notas de red son solo las peticiones fetch y XHR que hizo la página. No son la lista completa del navegador.',
  reportCoverageNetworkOff: 'No se guardaron los datos de las peticiones.',
  reportCoverageComplete: 'No se recortó la lista de notas.',
  reportCoverageTruncated:
    'Un límite de tamaño recortó el inicio de la sesión. Se conservó el final.',
  reportCoverageDenied: 'Se denegó el acceso al sitio: {origins}.',
  reportCoverageHidingOn:
    'Se aplicó el filtro de datos privados (heurístico) al guardar.',
  reportCoverageHidingOff: 'El filtro de datos privados estaba apagado.',
  reportCoverageVideoPlain:
    'El video está incluido y el filtro de datos privados no lo tapa.',
  reportSteps: 'Qué hiciste',
  reportErrors: 'Errores de la página',
  reportFailed: 'Lo que no cargó',
  reportEnv: 'Tu navegador',
  reportNoSteps: 'No se anotaron clics ni cambios de página.',
  reportNoErrors: 'No apareció ningún error.',
  reportNoFailed: 'Nada falló al cargar.',
  stepClick: 'Clic en «{text}»',
  stepClickPage: 'Clic en la página',
  stepKey: 'Pulsó la tecla {text}',
  stepKeyBare: 'Pulsó una tecla',
  stepOpen: 'Abrió',
  openViewer: 'Ver un archivo guardado',
  viewerTitle: 'Archivos guardados',
  viewerIntro:
    'Abre un archivo de QuietReplay en este equipo. No se sube nada. Puedes abrir varios y guardarlos en un solo archivo.',
  viewerAddCases: 'Abrir archivos',
  viewerCases: 'Grabaciones',
  viewerEmpty: 'Todavía no hay ninguna grabación abierta.',
  viewerSelectCase: 'O suelta un archivo aquí.',
  viewerRename: 'Cambiar nombre',
  viewerCloseCase: 'Cerrar',
  viewerSaveTogether: 'Guardar juntas',
  viewerSaveBundle: 'Guardar en un solo archivo',
  viewerBundleHint:
    'Junta todas las grabaciones abiertas en un archivo, para compartirlas juntas.',
  viewerBundleTitle: 'Título',
  viewerBundleFilename: 'Nombre del archivo',
  viewerBundleFilenameHint:
    'Opcional. Si lo dejas vacío, se elige un nombre.',
  viewerDefaultBundleTitle: 'Grabaciones de QuietReplay',
  viewerBundleSaving: 'Guardando…',
  viewerBundleSaved: 'Guardado en Descargas.',
  viewerBundleSaveFailed: 'No se pudo guardar el archivo.',
  viewerBundleEmpty: 'Este archivo no contiene grabaciones.',
  viewerInvalidZip: 'Este archivo no lo creó QuietReplay.',
  viewerReadFailed: 'No se pudo abrir este archivo.',
  viewerMissingNested: 'Falta una grabación dentro del archivo: {name}',
  viewerSteps: 'Qué hiciste',
  viewerVideo: 'Video',
  viewerErrors: 'Errores de la página',
  viewerFailed: 'Lo que no cargó',
  viewerConsole: 'Mensajes de la página',
  viewerConsoleLevel: 'Mostrar',
  viewerConsoleAll: 'Todos',
  viewerConsoleError: 'Errores',
  viewerConsoleWarn: 'Avisos',
  viewerConsoleLog: 'Notas',
  viewerConsoleInfo: 'Información',
  viewerConsoleDebug: 'Detalle',
  viewerFiles: 'Archivos del ZIP',
  viewerNoVideo: 'Esta grabación no tiene video.',
  viewerNoConsole: 'No hay mensajes con este filtro.',
  viewerRedactionOn:
    'Se aplicó el filtro de datos privados (heurístico) al guardar',
  viewerCoverageTruncated:
    'Se quitó el inicio de esta sesión al llegar a un límite. Se conservó el final.',
  viewerCoverageBridge:
    'QuietReplay no estaba observando las notas de la página en este momento.',
  viewerCoverageDenied: 'Se denegó el acceso al sitio {origin}.',
  viewerCoverageVideoPlain:
    'Este archivo incluye un video. Ocultar no tapa el video.',
  viewerWindowMeta: '{from} → {to} ({seconds}s) · QuietReplay {version}',
  viewerSummaryErrors: 'Errores',
  viewerSummaryFailed: 'No cargó',
  viewerSummaryClicks: 'Clics',
  viewerSummaryShots: 'Capturas',
  viewerSummaryLabel: 'De un vistazo',
  viewerSyncHint:
    'El resaltado sigue el video. Pulsa un paso para ir a ese momento. Pulsa un mensaje, una carga fallida o un error para ver su detalle.',
  viewerSyncNoVideo:
    'No hay video, así que las listas no se mueven con el tiempo. Pulsa un mensaje, una carga fallida o un error para ver su detalle.',
  viewerSeekTo: 'Ir a {time}',
  viewerClockLabel: 'Tiempo de la grabación',
  viewerDetailClose: 'Cerrar',
  viewerDetailLevelError: 'Error',
  viewerDetailLevelWarn: 'Aviso',
  viewerDetailLevelLog: 'Nota',
  viewerDetailLevelInfo: 'Información',
  viewerDetailLevelDebug: 'Detalle',
  viewerDetailPageError: 'Error de la página',
  viewerDetailMessage: 'Mensaje',
  viewerDetailSource: 'Dónde',
  viewerDetailStack: 'Pila',
  viewerDetailUrl: 'Dirección',
  viewerDetailAnswer: 'Respuesta',
  viewerDetailDuration: 'Cuánto tardó',
  viewerDetailSize: 'Tamaño',
  viewerDetailKind: 'Tipo',
  viewerDetailSentHeaders: 'Cabeceras enviadas',
  viewerDetailReceivedHeaders: 'Cabeceras recibidas',
  viewerDetailSentData: 'Datos enviados',
  viewerDetailReceivedData: 'Datos recibidos',
  viewerDetailNotText: 'No es texto ({bytes} bytes).',
  viewerCopyRequest: 'Copiar petición',
  viewerCopyResponse: 'Copiar respuesta',
  viewerCopyCurl: 'Copiar como curl',
  viewerCopied: 'Copiado',
  viewerCopyFailed: 'No se pudo copiar',
};
