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
const saveNoticeEl = document.getElementById('save-notice')!;
const privacyDialog = document.getElementById('privacy-dialog') as HTMLDialogElement;
const privacyTitle = document.getElementById('privacy-ask-title')!;
const privacyBody = document.getElementById('privacy-ask-body')!;
const privacyHide = document.getElementById('privacy-hide') as HTMLButtonElement;
const privacyKeep = document.getElementById('privacy-keep') as HTMLButtonElement;
const includeVideoField = document.getElementById('include-video-field')!;
const includeVideoEl = document.getElementById(
  'include-video',
) as HTMLInputElement;
const includeVideoHint = document.getElementById('include-video-hint')!;
const toggleBtn = document.getElementById('toggle') as HTMLButtonElement;
const optionsLink = document.getElementById('options') as HTMLAnchorElement;
const viewerLink = document.getElementById('viewer') as HTMLAnchorElement;
const titleEl = document.getElementById('title')!;
let privacyChoiceMade = false;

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
  interrupted?: boolean;
};

function isRecording(status: TabStatus) {
  return status === 'armed' || status === 'saving' || status === 'ready';
}

function applyLocale(locale: Locale, res: StatusResponse) {
  const { status } = res;
  document.documentElement.lang = locale;
  titleEl.textContent = t(locale, 'appName');
  const statusKey =
    status === 'armed'
      ? 'statusArmed'
      : status === 'saving'
        ? 'statusSaving'
        : status === 'ready'
          ? 'statusReady'
          : 'statusIdle';
  statusTextEl.textContent = t(locale, statusKey);
  const introKey =
    status === 'armed'
      ? 'introArmed'
      : status === 'saving'
        ? 'introSaving'
        : status === 'ready'
          ? 'introReady'
          : 'introIdle';
  introEl.textContent = t(locale, introKey);
  statusEl.dataset.state = status;
  const recording = isRecording(status);
  toggleBtn.dataset.recording = recording ? 'true' : 'false';
  toggleBtn.textContent = t(locale, recording ? 'stopAndSave' : 'arm');
  toggleBtn.disabled = status === 'saving';
  optionsLink.textContent = t(locale, 'openOptions');
  viewerLink.textContent = t(locale, 'openViewer');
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
    Boolean(res.videoEnabled) &&
    (includeVideoEl.dataset.touched
      ? includeVideoEl.checked
      : !res.hidingEnabled);
  includeVideoField.hidden = !showExport || !res.videoEnabled;
  (
    includeVideoField.querySelector('label[for="include-video"]') as HTMLLabelElement
  ).textContent = t(locale, 'includeVideo');
  includeVideoHint.textContent = t(locale, 'includeVideoHint');
  if (showExport && res.videoEnabled && !includeVideoEl.dataset.touched) {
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

  const hidingOffBits: string[] = [];
  if (showExport && !res.hidingEnabled) {
    hidingOffBits.push(t(locale, 'hidingOffWarn'));
    if (res.settings.captureBodies) hidingOffBits.push(t(locale, 'harPlainWarn'));
  }
  const hidingOffText = hidingOffBits.join(' ');
  if (hidingOffWarningEl.textContent !== hidingOffText) {
    hidingOffWarningEl.textContent = hidingOffText;
  }

  const interruptedText =
    showExport && res.interrupted ? t(locale, 'interruptedWarn') : '';
  if (interruptedWarningEl.textContent !== interruptedText) {
    interruptedWarningEl.textContent = interruptedText;
  }

  const noticeMap: Record<string, string> = {
    'video-plain': t(locale, 'saveNoticeVideoPlain'),
    'video-omitted': t(locale, 'saveNoticeVideoOmitted'),
    'har-plain': t(locale, 'saveNoticeHarPlain'),
    'hiding-off': t(locale, 'saveNoticeHidingOff'),
  };
  const saveText =
    status === 'ready' || status === 'idle'
      ? (res.lastSaveNotice ?? [])
          .map((key) => noticeMap[key])
          .filter(Boolean)
          .join(' ')
      : '';
  if (saveNoticeEl.textContent !== saveText) saveNoticeEl.textContent = saveText;

  privacyTitle.textContent = t(locale, 'privacyAskTitle');
  privacyBody.textContent = t(locale, 'privacyAskBody');
  privacyHide.textContent = t(locale, 'privacyAskHide');
  privacyKeep.textContent = t(locale, 'privacyAskKeep');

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

async function ensurePrivacyChoice(): Promise<boolean> {
  const res = (await chrome.runtime.sendMessage({
    type: 'qr:get-status',
  })) as StatusResponse;
  if (res.settings.privacyChoiceMade) return true;
  privacyDialog.returnValue = '';
  privacyDialog.showModal();
  const choice = await new Promise<string>((resolve) => {
    privacyDialog.addEventListener(
      'close',
      () => resolve(privacyDialog.returnValue),
      { once: true },
    );
  });
  if (choice !== 'hide' && choice !== 'keep') return false;
  await chrome.runtime.sendMessage({
    type: 'qr:save-settings',
    patch: {
      privacyChoiceMade: true,
      obfuscationEnabled: choice === 'hide',
    },
  });
  return true;
}

toggleBtn.addEventListener('click', async () => {
  const recording = toggleBtn.dataset.recording === 'true';
  toggleBtn.disabled = true;
  if (!recording) {
    filenameEl.dataset.touched = '';
    if (!privacyChoiceMade) {
      toggleBtn.disabled = false;
      await ensurePrivacyChoice();
      await refresh();
      return;
    }
    // Fire start first so tabCapture still sees the user gesture.
    await chrome.runtime.sendMessage({ type: 'qr:toggle' });
    void prepareStartPermissions();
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

viewerLink.addEventListener('click', (e) => {
  e.preventDefault();
  void chrome.tabs.create({
    url: chrome.runtime.getURL('/viewer.html'),
  });
});

void (async () => {
  const res = await refresh();
  if (!res.settings.privacyChoiceMade) await ensurePrivacyChoice();
  await refresh();
})();
setInterval(() => {
  void refresh();
}, 1000);
