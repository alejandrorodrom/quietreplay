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
    'The recording reached 8,000 notes. QuietReplay is still recording and is keeping the latest part of the session.',
  capBodies:
    'The recording reached the limit for saved page data. QuietReplay is still recording and is keeping the latest part of the session.',
  hidingVideoWarn:
    'Hiding is on, but the video is the screen as you saw it. Uncheck Include the video if you will share this file.',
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
    'Beta. Off until you turn it on. When on, QuietReplay covers passwords and private text in every file it writes (including the network list), and blurs fields in screenshots. The video is still the screen as you saw it.',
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
  reportCoverageNetwork:
    'Network notes are only the fetch and XHR calls the page made. They are not a full browser list.',
  reportCoverageNetworkOff: 'Page request bodies were not saved.',
  reportCoverageComplete: 'The note stream was not trimmed.',
  reportCoverageTruncated:
    'A size cap trimmed the start of the session. The end was kept.',
  reportCoverageDenied: 'Site access was denied for: {origins}.',
  reportCoverageHidingOn:
    'The private-details filter (heuristic) was applied when this was saved.',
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
    'The private-details filter (heuristic) was applied when this was saved',
  viewerCoverageTruncated:
    'The start of this session was dropped after a size cap. The end was kept.',
  viewerCoverageBridge:
    'QuietReplay was not watching the page notes at this moment.',
  viewerCoverageDenied: 'Site access was denied for {origin}.',
  viewerCoverageVideoPlain:
    'This file includes a video. Hiding does not cover the video.',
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
} as const;

export type MessageKey = keyof typeof en;
