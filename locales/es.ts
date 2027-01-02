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
    'La grabación llegó a 8.000 notas. QuietReplay sigue grabando y conserva el final de la sesión. Si importa el inicio, guarda ahora y vuelve a grabar.',
  capBodies:
    'La grabación llegó al límite de datos de la página. QuietReplay sigue grabando. Se quitaron cuerpos antiguos de petición y respuesta. Las notas se conservaron. Si importa el inicio, guarda ahora y vuelve a grabar.',
  hidingVideoWarn:
    'Ocultar está activado, pero el video es la pantalla tal como la viste. Deja Incluir el video sin marcar si vas a compartir este archivo.',
  hidingVideoWarnSettings:
    'Ocultar está activado, pero el video es la pantalla tal como la viste. Al detener, usa Incluir el video en la ventana de QuietReplay si quieres el video en el archivo.',
  hidingOffWarn:
    'Ocultar está apagado. Contraseñas, correos y otros datos privados pueden quedar legibles en el archivo.',
  harPlainWarn:
    'La lista de red y Copiar como curl pueden incluir Authorization, cookies y claves de API en claro.',
  saveNoticeVideoPlain:
    'El archivo incluye un video. Ocultar no tapó el video.',
  saveNoticeVideoOmitted:
    'El video se dejó fuera del archivo porque ocultar está activado.',
  saveNoticeHarPlain:
    'El archivo incluye una lista de red. Authorization, cookies y claves de API pueden estar legibles. Copiar como curl usa el mismo texto.',
  saveNoticeHidingOff:
    'Ocultar estaba apagado. Revisa el archivo antes de compartirlo.',
  savedFile: 'Guardado: {file}',
  savedFolder: 'En Descargas/{folder}',
  openInViewer: 'Abrir en el visor',
  showInFolder: 'Mostrar en la carpeta',
  tabClosedSaved:
    'Se cerró la pestaña, así que QuietReplay guardó la grabación.',
  recoveredSaved:
    'Se guardó la grabación recuperada. Puedes descartar el archivo si no lo necesitas.',
  discardSave: 'Descartar',
  checkpointQuota:
    'QuietReplay no pudo conservar la copia de recuperación completa. La grabación sigue. Guarda ahora si esta sesión importa.',
  checkpointWrite:
    'QuietReplay no pudo escribir la copia de recuperación. La grabación sigue. Guarda ahora si esta sesión importa.',
  privacyAskTitle: '¿Ocultar contraseñas y datos privados?',
  privacyAskBody:
    'El archivo puede incluir clics, teclas, capturas, mensajes de la página, la lista de red y un video, que viene activado salvo que lo apagues. QuietReplay puede tapar contraseñas, correos y otros datos privados. El video sigue siendo la pantalla tal como la viste. Puedes cambiarlo después en Ajustes.',
  privacyAskHide: 'Ocultarlos y grabar',
  privacyAskKeep: 'Dejarlos visibles y grabar',
  privacyAskNeedChoice:
    'Elige Ocultarlos o Dejarlos visibles para empezar a grabar.',
  interruptedWarn:
    'Chrome reinició QuietReplay. Puede que falten notas; el informe indica qué.',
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
    'Beta. Viene apagado hasta que elijas. Si lo activas, QuietReplay tapa contraseñas y datos privados en el ZIP y en la copia de recuperación (incluida la lista de red), y difumina campos en las capturas. El video sigue siendo la pantalla tal como la viste.',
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
  reportCoverageStopInterrupted: 'Chrome reinició QuietReplay durante la grabación',
  reportCoverageStopNavigated: 'la pestaña abrió otro sitio',
  reportCoverageNetwork:
    'Las notas de red son solo las peticiones fetch y XHR que hizo la página. No son la lista completa del navegador.',
  reportCoverageNetworkOff: 'No se guardaron los datos de las peticiones.',
  reportCoverageComplete: 'No se recortó la lista de notas.',
  reportCoverageTruncated:
    'Un límite de tamaño recortó el inicio de la sesión. Se conservó el final.',
  reportCoverageBodiesDropped:
    'Un límite de tamaño quitó cuerpos antiguos de petición y respuesta. Las notas se conservaron.',
  reportCoverageInterrupted:
    'Chrome reinició QuietReplay durante esta grabación. Las notas de antes del reinicio se recuperaron cuando fue posible.',
  reportCoverageVideoLost:
    'No se pudo recuperar el video después de que QuietReplay se reiniciara.',
  reportCoverageBridgeGap:
    'QuietReplay no estaba observando las notas de la página desde +{from}s durante {duration}s.',
  reportCoverageHidingOffWarn:
    'Ocultar estaba apagado. Contraseñas, correos y otros datos privados pueden estar legibles.',
  reportCoverageHarPlain:
    'La lista de red y Copiar como curl pueden incluir Authorization, cookies y claves de API en claro.',
  reportCoveragePageWorld:
    'Las notas de red, de consola y de error vienen de la página. Una página hostil puede falsificar esas notas.',
  reportCoverageLostTail:
    'Pueden faltar hasta 1,5 segundos de notas posteriores a la última copia de recuperación.',
  reportCoverageDenied: 'Se denegó el acceso al sitio: {origins}.',
  reportCoverageHidingOn:
    'Se aplicó el filtro de datos privados al guardar.',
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
  viewerEmptySaved:
    'El último guardado es {file}, en Descargas/{folder}. QuietReplay no puede leer Descargas por sí solo.',
  viewerOpenFile: 'Abrir archivo',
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
    'Se aplicó el filtro de datos privados al guardar',
  viewerCoverageTruncated:
    'Se quitó el inicio de esta sesión al llegar a un límite. Se conservó el final.',
  viewerCoverageBodiesDropped:
    'Se quitaron cuerpos antiguos de petición y respuesta al llegar a un límite. Las notas se conservaron.',
  viewerCoverageBridge:
    'QuietReplay no estaba observando las notas de la página durante {duration}s.',
  viewerCoverageDenied:
    'Se denegó el acceso al sitio {origin}',
  viewerCoverageDeniedTimed:
    'Se denegó el acceso al sitio {origin} ({duration}s).',
  viewerCoverageVideoPlain:
    'Este archivo incluye un video. Ocultar no tapa el video.',
  viewerCoverageInterrupted:
    'Chrome reinició QuietReplay durante esta grabación.',
  viewerCoverageInterruptedTimed:
    'Chrome reinició QuietReplay durante esta grabación ({duration}s).',
  viewerCoverageVideoLost:
    'No se pudo recuperar el video después de que QuietReplay se reiniciara.',
  viewerGapPrefix: 'Hueco: ',
  viewerCoverageHidingOff:
    'Ocultar estaba apagado. Contraseñas, correos y otros datos privados pueden estar legibles.',
  viewerCoverageHarPlain:
    'La lista de red y Copiar como curl pueden incluir Authorization, cookies y claves de API.',
  viewerCoverageLegend: 'Huecos en esta línea de tiempo',
  viewerCopyCurlWarn:
    'Copiar como curl usa la petición tal como se guardó. Si ocultar estaba apagado, puede haber secretos en ese texto.',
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
  statusOtherTab: 'Grabando en otra pestaña.',
  introOtherTab:
    'Esta pestaña no se está grabando. Cambia a la pestaña que sí graba, o detén esa grabación primero.',
  switchToRecording: 'Ir a esa pestaña',
  managedByOrg: 'Administrado por tu organización',
  saveNoticeVideoLost: 'No se pudo recuperar el video.',
  reportCoverageFrames:
    'QuietReplay no pudo grabar dentro de estos marcos: {origins}.',
  reportCoverageBodiesTruncated:
    'Un cuerpo de petición o respuesta superaba 2 MiB y se recortó.',
  reportNotHiddenTitle: 'Lo que no se ocultó',
  reportNotHiddenScreenshots:
    'Las capturas muestran la página. Con ocultar activado, los campos se tapan en la foto; otro texto visible puede seguir leyéndose.',
  reportNotHiddenVisibleText:
    'El texto visible de la página, incluidas etiquetas y títulos, puede aparecer en las capturas.',
  reportNotHiddenVideo:
    'El video es la pantalla tal como se vio. Ocultar no lo tapa.',
  reportNotHiddenIframes:
    'Los marcos a los que la extensión no puede entrar siguen apareciendo en capturas y video.',
  reportNotHiddenShadow:
    'Los clics dentro de un shadow DOM cerrado se atribuyen al elemento anfitrión.',
  viewerCoverageLostTail:
    'Pueden faltar hasta 1,5 segundos de notas posteriores a la última copia de recuperación.',
  viewerCoverageFrame:
    'QuietReplay no pudo grabar dentro de {origin}',
  viewerReviewTitle: 'Revisar antes de compartir',
  viewerReviewClicks: 'Clics y teclas',
  viewerReviewConsole: 'Mensajes de la página',
  viewerReviewNetwork: 'Lista de red',
  viewerReviewScreenshots: 'Capturas',
  viewerReviewVideo: 'Video',
  viewerReviewVideoPlain: 'No oculto',
  viewerReviewFilename: 'Nombre del archivo',
  viewerReviewHidden: 'Oculto',
  viewerReviewVisible: 'No oculto',
  viewerReviewViewNetwork: 'Ver lista de red',
  viewerReviewViewShots: 'Ver capturas',
  viewerReviewRemoveVideo: 'Quitar el video',
  viewerReviewConfirm: 'He revisado el contenido',
  viewerReviewSaveCopy: 'Guardar una copia para compartir',
  viewerReviewPassphrase: 'Frase secreta opcional',
  viewerReviewPassphraseHint:
    'Si escribes una frase, la copia se cifra. Quien la reciba necesita la misma frase para abrirla.',
  viewerReviewNeedConfirm:
    'Confirma que revisaste el contenido antes de guardar una copia.',
  viewerReviewSaved: 'Copia guardada en Descargas.',
  viewerReviewSavedNoVideo: 'Copia guardada sin el video.',
  viewerReviewSavedSummary: 'Copia guardada: {parts}.',
  viewerReviewSavedSummaryNoVideo: 'Copia guardada: {parts}; sin video.',
  viewerReviewNeedPending: 'Revisa este archivo antes de guardar las grabaciones juntas.',
  viewerReviewBundleBlocked:
    'Guardar juntas está bloqueado hasta que se guarde la revisión pendiente.',
  viewerReviewSavedEncrypted:
    'La copia cifrada es un archivo .qrenc. Quien la reciba la abre con QuietReplay y la misma frase secreta.',
  viewerReviewFailed: 'No se pudo guardar la copia.',
  viewerReviewNoVideo: 'Esta grabación no tiene video.',
  viewerReviewNotIncluded: 'No incluido',
  viewerNetwork: 'Lista de red',
  viewerNoNetwork: 'Esta grabación no tiene lista de red.',
  reportCoverageScreenshotsDropped:
    'Se dejó fuera una captura porque ocultar no pudo taparla.',
  reportCoveragePageCut:
    'Dejaron de llegar notas de la página. Puede que la página bloqueara QuietReplay.',
  reportCoveragePageCompromised:
    'La página ya había tomado el gancho de captura. QuietReplay no entregó la clave de las notas.',
  managedReadFailed:
    'QuietReplay no pudo leer la política de la organización. Se usan los ajustes más estrictos.',
  pendingReview:
    'Revisa la grabación en el visor antes de que se guarde en Descargas.',
  recoveredAsk:
    'Se recuperó una grabación tras reiniciar el navegador. Guárdala en Descargas o descártala.',
  recoveredReview:
    'Se recuperó una grabación tras reiniciar el navegador. Revísala en el visor antes de que se guarde en Descargas.',
  saveRecovered: 'Guardar archivo recuperado',
  viewerCoverageScreenshotsDropped:
    'Se dejó fuera una captura porque ocultar no pudo taparla.',
  viewerCoveragePageCut:
    'Dejaron de llegar notas de la página durante esta grabación.',
  viewerCoveragePageCompromised:
    'La página tomó el gancho de arranque. Las notas de la página no se trataron como fiables en esta grabación.',
};
