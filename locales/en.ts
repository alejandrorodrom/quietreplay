/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

export const en = {
  appName: 'QuietReplay',
  introIdle:
    'Press Record on this page. When you stop, the file is saved in Downloads.',
  introArmed:
    'Do what you want to show. Then press Stop and save.',
  introSaving: 'Saving the file to Downloads.',
  introReady: 'Saved. Look in your Downloads folder.',
  statusIdle: 'Ready',
  statusArmed: 'Recording…',
  statusSaving: 'Saving…',
  statusReady: 'Saved',
  videoOn: 'The video is recording too',
  videoOff: 'Starting the video…',
  videoError: 'The video could not be recorded. Everything else is still saved.',
  capEvents:
    'The recording reached 8,000 notes. QuietReplay is still recording and is keeping the latest part of the session. If the start matters, save now and record again.',
  capBodies:
    'The recording reached the limit for saved page data. QuietReplay is still recording. Older request and response bodies were dropped. The notes themselves were kept. If the start matters, save now and record again.',
  hidingVideoWarn:
    'Hiding is on, but the video is the screen as you saw it. Leave Include the video unchecked if you will share this file.',
  hidingVideoWarnSettings:
    'Hiding is on, but the video is the screen as you saw it. When you stop, use Include the video in the QuietReplay popup if you want the video in the file.',
  hidingOffWarn:
    'Hiding is off. Passwords, emails, and other private text can stay readable in the saved file.',
  harPlainWarn:
    'The network list and Copy as curl can include Authorization, cookies, and API keys in clear text.',
  saveNoticeVideoPlain:
    'The file includes a video. Hiding did not cover the video.',
  saveNoticeVideoOmitted:
    'The video was left out of the file because hiding is on.',
  saveNoticeHarPlain:
    'The file includes a network list. Authorization, cookies, and API keys may be readable. Copy as curl uses the same text.',
  saveNoticeHidingOff:
    'Hiding was off. Review the file before sharing.',
  savedFile: 'Saved: {file}',
  savedFolder: 'In Downloads/{folder}',
  openInViewer: 'Open in viewer',
  showInFolder: 'Show in folder',
  tabClosedSaved:
    'The tab closed, so QuietReplay saved the recording.',
  recoveredSaved:
    'Recovered recording saved. You can discard the file if you do not need it.',
  discardSave: 'Discard',
  checkpointQuota:
    'QuietReplay could not keep the full recovery copy. Recording continues. Save now if this session matters.',
  checkpointWrite:
    'QuietReplay could not write the recovery copy. Recording continues. Save now if this session matters.',
  privacyAskTitle: 'Hide passwords and private details?',
  privacyAskBody:
    'The saved file can include clicks, keys, screenshots, page messages, the network list, and a video, which is on unless you turn it off. QuietReplay can cover passwords, emails, and other private text. The video is still the screen as you saw it. You can change this later in Settings.',
  privacyAskHide: 'Hide them and record',
  privacyAskKeep: 'Leave them visible and record',
  privacyAskNeedChoice:
    'Choose Hide them or Leave them visible to start recording.',
  interruptedWarn:
    'Chrome restarted QuietReplay. Some notes may be missing; the report says what.',
  includeVideo: 'Include the video',
  includeVideoHint:
    'The video is never covered by hiding. Leave this off if the file will be shared.',
  arm: 'Record',
  stop: 'Stop',
  stopAndSave: 'Stop and save',
  zipFilename: 'File name',
  zipFilenameHint: 'You can change it. If you leave it, this name is used.',
  save: 'Save',
  openOptions: 'Settings',
  language: 'Language',
  spanish: 'Spanish',
  english: 'English',
  optionsTitle: 'Settings',
  optionsIntro:
    'You can record with these settings as they are. Change them only if you need to.',
  captureBodies: 'Save what the page loads',
  captureBodiesHint:
    'Keeps the data the page sends and receives. Leave this on unless the file would be too large.',
  videoEnabled: 'Record a video',
  videoEnabledHint: 'A video of the page, so you can watch it later.',
  obfuscationEnabled: 'Hide passwords and private details (beta)',
  obfuscationHint:
    'Beta. Off until you choose. When on, QuietReplay covers passwords and private text in the ZIP and in the recovery copy (including the network list), and blurs fields in screenshots. The video is still the screen as you saw it.',
  screenshotsBetaHint:
    'Screenshots (beta): Chrome captures the window that is in front. Keep the tab you are recording visible, or a screenshot may show another page.',
  downloadSubfolder: 'Folder in Downloads',
  downloadSubfolderHint:
    'Files go inside this folder. If you clear it, the folder name is quietreplay.',
  advancedSummary: 'More ways to hide',
  advancedHint:
    'Only used when “Hide passwords and private details” is on. Leave both boxes empty if you are not sure.',
  customRedaction: 'Words to hide in the file',
  customRedactionHint:
    'One word or phrase per line. If it appears in the file, it is replaced with [REDACTED].',
  customBlur: 'Areas to blur',
  customBlurHint:
    'One per line. These are the names Chrome shows when you inspect the page. They look blurred in screenshots. Leave this empty if you are not sure.',
  invalidPattern:
    'This line cannot be used: {line}. Write a plain word, or close every ( and [.',
  saveSettings: 'Save settings',
  settingsSaved: 'Settings saved',
  reportTitle: 'QuietReplay report',
  reportCoverage: 'What was observed',
  reportCoverageWindow: 'Capture ran from {from} to {to}.',
  reportCoverageStop: 'Stopped because: {reason}.',
  reportCoverageStopUser: 'you pressed Stop and save',
  reportCoverageStopTab: 'the tab was closed',
  reportCoverageStopInterrupted: 'Chrome restarted QuietReplay during the recording',
  reportCoverageStopNavigated: 'the tab opened another site',
  reportCoverageNetwork:
    'Network notes are only the fetch and XHR calls the page made. They are not a full browser list.',
  reportCoverageNetworkOff: 'Page request bodies were not saved.',
  reportCoverageComplete: 'The note stream was not trimmed.',
  reportCoverageTruncated:
    'A size cap trimmed the start of the session. The end was kept.',
  reportCoverageBodiesDropped:
    'A size cap dropped older request and response bodies. The notes themselves were kept.',
  reportCoverageInterrupted:
    'Chrome restarted QuietReplay during this recording. Notes from before the restart were restored when possible.',
  reportCoverageVideoLost:
    'The video could not be recovered after QuietReplay restarted.',
  reportCoverageBridgeGap:
    'QuietReplay was not watching the page notes from +{from}s for {duration}s.',
  reportCoverageHidingOffWarn:
    'Hiding was off. Passwords, emails, and other private text may be readable.',
  reportCoverageHarPlain:
    'The network list and Copy as curl may include Authorization, cookies, and API keys in clear text.',
  reportCoveragePageWorld:
    'Network, console, and error notes come from the page. A hostile page can forge those notes.',
  reportCoverageLostTail:
    'Up to 1.5 seconds of notes after the last recovery copy may be missing.',
  reportCoverageDenied: 'Site access was denied for: {origins}.',
  reportCoverageHidingOn:
    'The private-details filter was applied when this was saved.',
  reportCoverageHidingOff: 'The private-details filter was off.',
  reportCoverageVideoPlain:
    'The video is included and was not covered by the private-details filter.',
  reportSteps: 'What you did',
  reportErrors: 'Page errors',
  reportFailed: 'What did not load',
  reportEnv: 'Your browser',
  reportNoSteps: 'No clicks or page changes were noted.',
  reportNoErrors: 'No errors appeared.',
  reportNoFailed: 'Nothing failed to load.',
  stepClick: 'Click on "{text}"',
  stepClickPage: 'Click on the page',
  stepKey: 'Pressed the {text} key',
  stepKeyBare: 'Pressed a key',
  stepOpen: 'Opened',
  openViewer: 'View a saved file',
  viewerTitle: 'Saved files',
  viewerIntro:
    'Open a QuietReplay file from this computer. Nothing is uploaded. You can open several and save them as one file.',
  viewerAddCases: 'Open files',
  viewerCases: 'Recordings',
  viewerEmpty: 'No recording open yet.',
  viewerEmptySaved:
    'The last save is {file}, in Downloads/{folder}. QuietReplay cannot read Downloads by itself.',
  viewerOpenFile: 'Open file',
  viewerSelectCase: 'Or drop a file here.',
  viewerRename: 'Rename',
  viewerCloseCase: 'Close',
  viewerSaveTogether: 'Save together',
  viewerSaveBundle: 'Save as one file',
  viewerBundleHint:
    'Puts every open recording into a single file, so you can share them together.',
  viewerBundleTitle: 'Title',
  viewerBundleFilename: 'File name',
  viewerBundleFilenameHint:
    'Optional. Leave it blank and a name is chosen for you.',
  viewerDefaultBundleTitle: 'QuietReplay recordings',
  viewerBundleSaving: 'Saving…',
  viewerBundleSaved: 'Saved to Downloads.',
  viewerBundleSaveFailed: 'Could not save the file.',
  viewerBundleEmpty: 'This file has no recordings inside.',
  viewerInvalidZip: 'QuietReplay did not make this file.',
  viewerReadFailed: 'This file could not be opened.',
  viewerMissingNested: 'A recording is missing inside the file: {name}',
  viewerSteps: 'What you did',
  viewerVideo: 'Video',
  viewerErrors: 'Page errors',
  viewerFailed: 'What did not load',
  viewerConsole: 'Messages from the page',
  viewerConsoleLevel: 'Show',
  viewerConsoleAll: 'All',
  viewerConsoleError: 'Errors',
  viewerConsoleWarn: 'Warnings',
  viewerConsoleLog: 'Notes',
  viewerConsoleInfo: 'Info',
  viewerConsoleDebug: 'Details',
  viewerFiles: 'Files in the ZIP',
  viewerNoVideo: 'No video in this recording.',
  viewerNoConsole: 'No messages for this filter.',
  viewerRedactionOn:
    'The private-details filter was applied when this was saved',
  viewerCoverageTruncated:
    'The start of this session was dropped after a size cap. The end was kept.',
  viewerCoverageBodiesDropped:
    'Older request and response bodies were dropped after a size cap. The notes were kept.',
  viewerCoverageBridge:
    'QuietReplay was not watching the page notes for {duration}s.',
  viewerCoverageDenied:
    'Site access was denied for {origin}',
  viewerCoverageDeniedTimed:
    'Site access was denied for {origin} ({duration}s).',
  viewerCoverageVideoPlain:
    'This file includes a video. Hiding does not cover the video.',
  viewerCoverageInterrupted:
    'Chrome restarted QuietReplay during this recording.',
  viewerCoverageInterruptedTimed:
    'Chrome restarted QuietReplay during this recording ({duration}s).',
  viewerCoverageVideoLost:
    'The video could not be recovered after QuietReplay restarted.',
  viewerGapPrefix: 'Gap: ',
  viewerCoverageHidingOff:
    'Hiding was off. Passwords, emails, and other private text may be readable.',
  viewerCoverageHarPlain:
    'The network list and Copy as curl may include Authorization, cookies, and API keys.',
  viewerCoverageLegend: 'Gaps on this timeline',
  viewerCopyCurlWarn:
    'Copy as curl uses the request as saved. If hiding was off, secrets may be in that text.',
  viewerWindowMeta: '{from} → {to} ({seconds}s) · QuietReplay {version}',
  viewerSummaryErrors: 'Errors',
  viewerSummaryFailed: 'Did not load',
  viewerSummaryClicks: 'Clicks',
  viewerSummaryShots: 'Screenshots',
  viewerSummaryLabel: 'At a glance',
  viewerSyncHint:
    'The highlight follows the video. Click a step to jump to that moment. Click a message, a failed load, or an error to see its detail.',
  viewerSyncNoVideo:
    'There is no video, so the lists do not move with time. Click a message, a failed load, or an error to see its detail.',
  viewerSeekTo: 'Jump to {time}',
  viewerClockLabel: 'Time in the recording',
  viewerDetailClose: 'Close',
  viewerDetailLevelError: 'Error',
  viewerDetailLevelWarn: 'Warning',
  viewerDetailLevelLog: 'Note',
  viewerDetailLevelInfo: 'Info',
  viewerDetailLevelDebug: 'Detail',
  viewerDetailPageError: 'Page error',
  viewerDetailMessage: 'Message',
  viewerDetailSource: 'Where',
  viewerDetailStack: 'Stack',
  viewerDetailUrl: 'Address',
  viewerDetailAnswer: 'Answer',
  viewerDetailDuration: 'How long',
  viewerDetailSize: 'Size',
  viewerDetailKind: 'Type',
  viewerDetailSentHeaders: 'Sent headers',
  viewerDetailReceivedHeaders: 'Received headers',
  viewerDetailSentData: 'Sent data',
  viewerDetailReceivedData: 'Received data',
  viewerDetailNotText: 'Not text ({bytes} bytes).',
  viewerCopyRequest: 'Copy request',
  viewerCopyResponse: 'Copy response',
  viewerCopyCurl: 'Copy as curl',
  viewerCopied: 'Copied',
  viewerCopyFailed: 'Copy failed',
  statusOtherTab: 'Recording on another tab.',
  introOtherTab:
    'This tab is not recording. Switch to the tab that is recording, or stop that recording first.',
  switchToRecording: 'Switch to that tab',
  managedByOrg: 'Managed by your organization',
  saveNoticeVideoLost: 'The video could not be recovered.',
  reportCoverageFrames:
    'QuietReplay could not record inside these frames: {origins}.',
  reportCoverageBodiesTruncated:
    'A request or response body was longer than 2 MiB and was clipped.',
  reportNotHiddenTitle: 'What was not hidden',
  reportNotHiddenScreenshots:
    'Screenshots show the page. When hiding is on, fields are covered on the picture; other visible text can still be read.',
  reportNotHiddenVisibleText:
    'Visible text on the page, including labels and headings, can appear in screenshots.',
  reportNotHiddenVideo: 'The video is the screen as it was seen. Hiding does not cover it.',
  reportNotHiddenIframes:
    'Iframes the extension cannot enter still appear in screenshots and video.',
  reportNotHiddenShadow:
    'Clicks inside a closed shadow root are attributed to the host element.',
  viewerCoverageLostTail:
    'Up to 1.5 seconds of notes after the last recovery copy may be missing.',
  viewerCoverageFrame:
    'QuietReplay could not record inside {origin}',
  viewerReviewTitle: 'Review before sharing',
  viewerReviewClicks: 'Clicks and keys',
  viewerReviewConsole: 'Page messages',
  viewerReviewNetwork: 'Network list',
  viewerReviewScreenshots: 'Screenshots',
  viewerReviewVideo: 'Video',
  viewerReviewVideoPlain: 'Not hidden',
  viewerReviewFilename: 'File name',
  viewerReviewHidden: 'Hidden',
  viewerReviewVisible: 'Not hidden',
  viewerReviewViewNetwork: 'View network list',
  viewerReviewViewShots: 'View screenshots',
  viewerReviewRemoveVideo: 'Remove video',
  viewerReviewConfirm: 'I reviewed the contents',
  viewerReviewSaveCopy: 'Save a copy to share',
  viewerReviewPassphrase: 'Optional passphrase',
  viewerReviewPassphraseHint:
    'If you type a passphrase, the copy is encrypted. The recipient needs the same passphrase to open it.',
  viewerReviewNeedConfirm: 'Confirm that you reviewed the contents before saving a copy.',
  viewerReviewSaved: 'Copy saved to Downloads.',
  viewerReviewSavedNoVideo: 'Copy saved without the video.',
  viewerReviewSavedSummary: 'Copy saved: {parts}.',
  viewerReviewSavedSummaryNoVideo: 'Copy saved: {parts}; no video.',
  viewerReviewNeedPending: 'Review this file before saving recordings together.',
  viewerReviewBundleBlocked: 'Save together is blocked until the pending review is saved.',
  viewerReviewSavedEncrypted:
    'The encrypted copy is a .qrenc file. The recipient opens it with QuietReplay and the same passphrase.',
  viewerReviewFailed: 'Could not save the copy.',
  viewerReviewNoVideo: 'This recording has no video.',
  viewerReviewNotIncluded: 'Not included',
  viewerNetwork: 'Network list',
  viewerNoNetwork: 'No network list in this recording.',
  reportCoverageScreenshotsDropped:
    'A screenshot was left out because hiding could not cover it.',
  reportCoveragePageCut:
    'Page notes stopped arriving. The page may have blocked QuietReplay.',
  reportCoveragePageCompromised:
    'The page had already taken the capture hook. QuietReplay did not hand over the note key.',
  managedReadFailed:
    'QuietReplay could not read the organization policy. The strictest settings are in use.',
  pendingReview:
    'Review the recording in the viewer before it is saved to Downloads.',
  recoveredAsk:
    'A recording was recovered after the browser restarted. Save it to Downloads, or discard it.',
  recoveredReview:
    'A recording was recovered after the browser restarted. Review it in the viewer before it is saved to Downloads.',
  saveRecovered: 'Save recovered file',
  viewerCoverageScreenshotsDropped:
    'A screenshot was left out because hiding could not cover it.',
  viewerCoveragePageCut:
    'Page notes stopped arriving during this recording.',
  viewerCoveragePageCompromised:
    'The page captured the boot hook. Page notes were not trusted for this recording.',
} as const;

export type MessageKey = keyof typeof en;
