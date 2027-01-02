/**
 * Copyright QuietReplay contributors.
 * SPDX-License-Identifier: MIT
 */

import { t } from '../../lib/i18n';
import type { Locale, Settings, TabStatus } from '../../lib/types';

const statusEl = document.getElementById('status')!;
const statusTextEl = document.getElementById('status-text')!;
const introEl = document.getElementById('intro')!;
const videoStatusEl = document.getElementById('video-status')!;
const localeEl = document.getElementById('locale') as HTMLSelectElement;
const filenameField = document.getElementById('filename-field')!;
const filenameEl = document.getElementById('filename') as HTMLInputElement;
const filenameLabel = filenameField.querySelector('label')!;
const filenameHint = document.getElementById('filename-hint')!;
const capWarningEl = document.getElementById('cap-warning')!;
const hidingVideoWarningEl = document.getElementById('hiding-video-warning')!;
const hidingOffWarningEl = document.getElementById('hiding-off-warning')!;
const interruptedWarningEl = document.getElementById('interrupted-warning')!;
const checkpointWarningEl = document.getElementById('checkpoint-warning')!;
const saveNoticeEl = document.getElementById('save-notice')!;
const managedFailedEl = document.getElementById('managed-failed')!;
const pendingReviewEl = document.getElementById('pending-review')!;
const privacyDialog = document.getElementById('privacy-dialog') as HTMLDialogElement;
const privacyTitle = document.getElementById('privacy-ask-title')!;
const privacyBody = document.getElementById('privacy-ask-body')!;
const privacyNeedChoice = document.getElementById('privacy-need-choice')!;
const privacyHide = document.getElementById('privacy-hide') as HTMLButtonElement;
const privacyKeep = document.getElementById('privacy-keep') as HTMLButtonElement;
const includeVideoField = document.getElementById('include-video-field')!;
const includeVideoEl = document.getElementById(
  'include-video',
) as HTMLInputElement;
const includeVideoHint = document.getElementById('include-video-hint')!;
const toggleBtn = document.getElementById('toggle') as HTMLButtonElement;
const switchTabBtn = document.getElementById('switch-tab') as HTMLButtonElement;
const optionsLink = document.getElementById('options') as HTMLAnchorElement;
const viewerLink = document.getElementById('viewer') as HTMLAnchorElement;
const viewerLabel = document.getElementById('viewer-label')!;
const titleEl = document.getElementById('title')!;
const savedPanel = document.getElementById('saved-panel')!;
const savedFileEl = document.getElementById('saved-file')!;
const savedFolderEl = document.getElementById('saved-folder')!;
const savedHidingEl = document.getElementById('saved-hiding')!;
const tabClosedSaveEl = document.getElementById('tab-closed-save')!;
const recoveredSaveEl = document.getElementById('recovered-save')!;
const openViewerBtn = document.getElementById('open-viewer') as HTMLButtonElement;
const showFolderBtn = document.getElementById('show-folder') as HTMLButtonElement;
const discardSaveBtn = document.getElementById(
  'discard-save',
) as HTMLButtonElement;
const saveRecoveredBtn = document.getElementById(
  'save-recovered',
) as HTMLButtonElement;
let privacyChoiceMade = false;

type LastSave = {
  filename: string;
  folder: string;
  downloadId: number | null;
  hidingOff: boolean;
  tabClosed: boolean;
  recovered?: boolean;
  pendingReview?: boolean;
  pendingRecovered?: boolean;
  notices: string[];
};

type StatusResponse = {
  status: TabStatus;
  settings: Settings;
  videoActive?: boolean;
  videoEnabled?: boolean;
  lastVideoError?: string | null;
  suggestedFilename?: string;
  capNotice?: 'events' | 'bodies' | null;
  hidingEnabled?: boolean;
  privacyChoiceMade?: boolean;
  lastSaveNotice?: string[];
  lastSave?: LastSave | null;
  interrupted?: boolean;
  checkpointIssue?: 'quota' | 'write' | null;
  captureBodies?: boolean;
  recordingTabId?: number | null;
  managedReadFailed?: boolean;
  managed?: { forceHiding?: boolean };
};

function isRecording(status: TabStatus) {
  return status === 'armed' || status === 'saving' || status === 'ready';
}

function applyLocale(locale: Locale, res: StatusResponse) {
  const { status } = res;
  document.documentElement.lang = locale;
  titleEl.textContent = t(locale, 'appName');
  const lastSave = res.lastSave ?? null;
  const otherTab =
    !isRecording(status) && typeof res.recordingTabId === 'number';
  const showSaved = !isRecording(status) && Boolean(lastSave) && !otherTab;
  const statusKey = showSaved
    ? 'statusIdle'
    : otherTab
      ? 'statusOtherTab'
      : status === 'armed'
        ? 'statusArmed'
        : status === 'saving'
          ? 'statusSaving'
          : status === 'ready'
            ? 'statusReady'
            : 'statusIdle';
  statusTextEl.textContent = showSaved ? '' : t(locale, statusKey);
  statusEl.hidden = showSaved;
  const introKey =
    otherTab
      ? 'introOtherTab'
      : status === 'armed'
        ? 'introArmed'
        : status === 'saving'
          ? 'introSaving'
          : status === 'ready'
            ? 'introReady'
            : 'introIdle';
  introEl.hidden = showSaved;
  introEl.textContent = showSaved ? '' : t(locale, introKey);
  statusEl.dataset.state = showSaved ? 'ready' : otherTab ? 'armed' : status;
  const recording = isRecording(status);
  toggleBtn.dataset.recording = recording ? 'true' : 'false';
  toggleBtn.textContent = t(locale, recording ? 'stopAndSave' : 'arm');
  toggleBtn.disabled = status === 'saving' || otherTab;
  toggleBtn.hidden = otherTab;
  switchTabBtn.hidden = !otherTab;
  switchTabBtn.textContent = t(locale, 'switchToRecording');
  switchTabBtn.dataset.tabId = otherTab ? String(res.recordingTabId) : '';
  optionsLink.textContent = t(locale, 'openOptions');
  viewerLink.hidden = showSaved;
  viewerLabel.textContent = t(locale, 'openViewer');
  filenameLabel.textContent = t(locale, 'zipFilename');
  filenameHint.textContent = t(locale, 'zipFilenameHint');
  const label = localeEl.previousElementSibling;
  if (label) label.textContent = t(locale, 'language');

  filenameField.hidden = !recording || status === 'saving';
  if (recording && res.suggestedFilename && !filenameEl.dataset.touched) {
    filenameEl.value = res.suggestedFilename;
  }

  const showExport = recording && status !== 'saving';
  const videoWillBeIncluded =
    Boolean(res.videoActive) &&
    (includeVideoEl.dataset.touched
      ? includeVideoEl.checked
      : !res.hidingEnabled);
  includeVideoField.hidden = !showExport || !res.videoActive;
  (
    includeVideoField.querySelector('label[for="include-video"]') as HTMLLabelElement
  ).textContent = t(locale, 'includeVideo');
  includeVideoHint.textContent = res.hidingEnabled
    ? t(locale, 'includeVideoHint')
    : '';
  if (showExport && res.videoActive && !includeVideoEl.dataset.touched) {
    includeVideoEl.checked = !res.hidingEnabled;
  }

  const capText = !showExport
    ? ''
    : res.capNotice === 'bodies'
      ? t(locale, 'capBodies')
      : res.capNotice === 'events'
        ? t(locale, 'capEvents')
        : '';
  if (capWarningEl.textContent !== capText) capWarningEl.textContent = capText;

  const hidingText =
    showExport && res.hidingEnabled && videoWillBeIncluded && res.videoActive
      ? t(locale, 'hidingVideoWarn')
      : '';
  if (hidingVideoWarningEl.textContent !== hidingText) {
    hidingVideoWarningEl.textContent = hidingText;
  }

  const hidingOffText =
    showExport && !res.hidingEnabled
      ? res.captureBodies === false
        ? t(locale, 'hidingOffWarn')
        : `${t(locale, 'hidingOffWarn')} ${t(locale, 'harPlainWarn')}`
      : '';
  if (hidingOffWarningEl.textContent !== hidingOffText) {
    hidingOffWarningEl.textContent = hidingOffText;
  }

  const interruptedText =
    showExport && res.interrupted ? t(locale, 'interruptedWarn') : '';
  if (interruptedWarningEl.textContent !== interruptedText) {
    interruptedWarningEl.textContent = interruptedText;
  }

  const checkpointText =
    showExport && res.checkpointIssue === 'quota'
      ? t(locale, 'checkpointQuota')
      : showExport && res.checkpointIssue === 'write'
        ? t(locale, 'checkpointWrite')
        : '';
  if (checkpointWarningEl.textContent !== checkpointText) {
    checkpointWarningEl.textContent = checkpointText;
  }

  savedPanel.hidden = !showSaved;
  if (showSaved && lastSave) {
    savedFileEl.textContent = `✓ ${t(locale, 'savedFile', { file: lastSave.filename })}`;
    savedFolderEl.textContent = lastSave.pendingReview
      ? t(locale, 'pendingReview')
      : lastSave.pendingRecovered
        ? t(locale, 'recoveredAsk')
        : t(locale, 'savedFolder', {
            folder: lastSave.folder,
          });
    openViewerBtn.textContent = t(locale, 'openInViewer');
    showFolderBtn.textContent = t(locale, 'showInFolder');
    showFolderBtn.hidden = lastSave.downloadId == null;
    const noticeMap: Record<string, string> = {
      'video-plain': t(locale, 'saveNoticeVideoPlain'),
      'video-omitted': t(locale, 'saveNoticeVideoOmitted'),
      'har-plain': t(locale, 'saveNoticeHarPlain'),
      'hiding-off': t(locale, 'saveNoticeHidingOff'),
      'video-lost': t(locale, 'saveNoticeVideoLost'),
    };
    const noticeLines = (lastSave.notices ?? [])
      .map((key) => noticeMap[key])
      .filter(Boolean);
    if (lastSave.hidingOff && !noticeLines.includes(t(locale, 'saveNoticeHidingOff'))) {
      noticeLines.unshift(t(locale, 'saveNoticeHidingOff'));
    }
    savedHidingEl.textContent = noticeLines.join(' ');
    tabClosedSaveEl.textContent = lastSave.tabClosed
      ? t(locale, 'tabClosedSaved')
      : '';
    recoveredSaveEl.textContent = lastSave.pendingRecovered
      ? t(locale, 'recoveredAsk')
      : lastSave.recovered
        ? t(locale, 'recoveredSaved')
        : '';
    saveRecoveredBtn.hidden =
      !lastSave.pendingRecovered || Boolean(lastSave.pendingReview);
    saveRecoveredBtn.textContent = t(locale, 'saveRecovered');
    discardSaveBtn.hidden = !(
      lastSave.tabClosed ||
      lastSave.recovered ||
      lastSave.pendingReview ||
      lastSave.pendingRecovered
    );
    discardSaveBtn.textContent = t(locale, 'discardSave');
    saveNoticeEl.textContent = lastSave.pendingReview
      ? t(locale, 'pendingReview')
      : '';
  } else {
    recoveredSaveEl.textContent = '';
    saveRecoveredBtn.hidden = true;
    const noticeMap: Record<string, string> = {
      'video-plain': t(locale, 'saveNoticeVideoPlain'),
      'video-omitted': t(locale, 'saveNoticeVideoOmitted'),
      'har-plain': t(locale, 'saveNoticeHarPlain'),
      'hiding-off': t(locale, 'saveNoticeHidingOff'),
      'video-lost': t(locale, 'saveNoticeVideoLost'),
    };
    const saveText =
      status === 'ready' || status === 'idle'
        ? (res.lastSaveNotice ?? [])
            .map((key) => noticeMap[key])
            .filter(Boolean)
            .join(' ')
        : '';
    if (saveNoticeEl.textContent !== saveText) saveNoticeEl.textContent = saveText;
  }

  privacyTitle.textContent = t(locale, 'privacyAskTitle');
  privacyBody.textContent = t(locale, 'privacyAskBody');
  privacyHide.textContent = t(locale, 'privacyAskHide');
  privacyKeep.textContent = t(locale, 'privacyAskKeep');
  privacyNeedChoice.textContent = t(locale, 'privacyAskNeedChoice');
  privacyKeep.hidden = Boolean(res.managed?.forceHiding);
  privacyKeep.disabled = Boolean(res.managed?.forceHiding);

  const managedFailedText = res.managedReadFailed
    ? t(locale, 'managedReadFailed')
    : '';
  if (managedFailedEl.textContent !== managedFailedText) {
    managedFailedEl.textContent = managedFailedText;
  }
  const pendingText =
    showSaved && lastSave?.pendingReview ? t(locale, 'pendingReview') : '';
  if (pendingReviewEl.textContent !== pendingText) {
    pendingReviewEl.textContent = pendingText;
  }

  if (!recording || !res.videoEnabled) {
    videoStatusEl.hidden = true;
    videoStatusEl.textContent = '';
    return;
  }
  videoStatusEl.hidden = false;
  if (res.videoActive) {
    videoStatusEl.textContent = t(locale, 'videoOn');
    videoStatusEl.dataset.state = 'on';
  } else if (res.lastVideoError) {
    videoStatusEl.textContent = t(locale, 'videoError');
    videoStatusEl.dataset.state = 'error';
  } else {
    videoStatusEl.textContent = t(locale, 'videoOff');
    videoStatusEl.dataset.state = 'off';
  }
}

async function refresh() {
  const res = (await chrome.runtime.sendMessage({
    type: 'qr:get-status',
  })) as StatusResponse;
  localeEl.value = res.settings.locale;
  privacyChoiceMade = Boolean(res.settings.privacyChoiceMade);
  applyLocale(res.settings.locale, res);
  return res;
}

async function prepareStartPermissions() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab?.url && /^https?:/i.test(tab.url)) {
    try {
      const originPattern = `${new URL(tab.url).origin}/*`;
      const hasOrigin = await chrome.permissions.contains({
        origins: [originPattern],
      });
      if (!hasOrigin) {
        await chrome.permissions.request({ origins: [originPattern] });
      }
    } catch {
      /* optional for reload persistence */
    }
  }
}

filenameEl.addEventListener('input', () => {
  filenameEl.dataset.touched = '1';
});

includeVideoEl.addEventListener('change', () => {
  includeVideoEl.dataset.touched = '1';
});

async function startRecording() {
  await chrome.runtime.sendMessage({ type: 'qr:toggle' });
  void prepareStartPermissions();
}

async function ensurePrivacyChoice(): Promise<boolean> {
  const res = (await chrome.runtime.sendMessage({
    type: 'qr:get-status',
  })) as StatusResponse;
  if (res.settings.privacyChoiceMade) return true;
  privacyDialog.returnValue = '';
  privacyNeedChoice.hidden = true;
  privacyDialog.showModal();
  const dialogBottom = privacyDialog.getBoundingClientRect().bottom;
  document.documentElement.style.minBlockSize = `${Math.ceil(dialogBottom + 12)}px`;
  const choice = await new Promise<string>((resolve) => {
    privacyDialog.addEventListener(
      'close',
      () => {
        document.documentElement.style.minBlockSize = '';
        resolve(privacyDialog.returnValue);
      },
      { once: true },
    );
  });
  if (choice !== 'hide' && choice !== 'keep') return false;
  await chrome.runtime.sendMessage({
    type: 'qr:start-with-privacy',
    obfuscationEnabled: choice === 'hide',
  });
  return true;
}

privacyDialog.addEventListener('cancel', (e) => {
  e.preventDefault();
  privacyNeedChoice.hidden = false;
  privacyDialog.setAttribute(
    'aria-describedby',
    'privacy-ask-body privacy-need-choice',
  );
  privacyHide.focus();
});

toggleBtn.addEventListener('click', async () => {
  const recording = toggleBtn.dataset.recording === 'true';
  toggleBtn.disabled = true;
  if (!recording) {
    filenameEl.dataset.touched = '';
    await chrome.runtime.sendMessage({ type: 'qr:clear-save-notice' });
    if (!privacyChoiceMade) {
      toggleBtn.disabled = false;
      await ensurePrivacyChoice();
      await refresh();
      return;
    }
    await startRecording();
  } else {
    await chrome.runtime.sendMessage({
      type: 'qr:toggle',
      filename: filenameEl.value,
      includeVideo: includeVideoField.hidden ? true : includeVideoEl.checked,
    });
    filenameEl.dataset.touched = '';
    includeVideoEl.dataset.touched = '';
  }
  await refresh();
});

includeVideoEl.addEventListener('change', () => {
  void refresh();
});

localeEl.addEventListener('change', async () => {
  const locale = localeEl.value as Locale;
  await chrome.runtime.sendMessage({
    type: 'qr:save-settings',
    patch: { locale },
  });
  await refresh();
});

optionsLink.addEventListener('click', (e) => {
  e.preventDefault();
  void chrome.runtime.openOptionsPage();
});

async function openViewer(fromSave = false) {
  const url = fromSave
    ? chrome.runtime.getURL('/viewer.html?last=1')
    : chrome.runtime.getURL('/viewer.html');
  void chrome.tabs.create({ url });
}

viewerLink.addEventListener('click', (e) => {
  e.preventDefault();
  void openViewer();
});

openViewerBtn.addEventListener('click', () => {
  void openViewer(true);
});

showFolderBtn.addEventListener('click', () => {
  void chrome.runtime.sendMessage({ type: 'qr:show-save' });
});

switchTabBtn.addEventListener('click', async () => {
  const tabId = Number(switchTabBtn.dataset.tabId);
  if (!Number.isFinite(tabId)) return;
  await chrome.runtime.sendMessage({ type: 'qr:focus-tab', tabId });
  window.close();
});

discardSaveBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'qr:discard-save' });
  await refresh();
});

saveRecoveredBtn.addEventListener('click', async () => {
  await chrome.runtime.sendMessage({ type: 'qr:save-recovered' });
  await refresh();
});

void (async () => {
  await refresh();
})();
const poll = window.setInterval(() => {
  void refresh();
}, 1000);
window.addEventListener('pagehide', () => {
  window.clearInterval(poll);
});
