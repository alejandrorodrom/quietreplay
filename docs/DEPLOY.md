# Deploying QuietReplay with organization policy

[Español](./DEPLOY.es.md)

Administrators can lock QuietReplay with Chrome or Edge managed extension policy. The keys are `forceHiding`, `disableVideo`, `disableNetworkBodies`, `disableRecoveryCopy`, `downloadSubfolder`, `retentionHours`, and `requireReviewBeforeShare`. Sites can also be blocked with `runtime_blocked_hosts`.

If QuietReplay cannot read `chrome.storage.managed`, it uses the strictest settings and says so in the popup and in Settings:

- `forceHiding`: on
- `disableVideo`: on
- `disableNetworkBodies`: on
- `disableRecoveryCopy`: on
- `requireReviewBeforeShare`: on

The first read after Chrome starts waits up to 5 seconds. Later reads wait up to 2 seconds. A failed read is retried; it is not kept as the permanent answer. Opening the popup asks again.

On Windows, put the values under `HKEY_LOCAL_MACHINE\SOFTWARE\Policies\Google\Chrome\3rdparty\extensions\<extension-id>\policy`. On macOS, use a managed plist for `com.google.Chrome`. Google Admin can upload the policy for the Chrome Web Store id. Microsoft Edge uses `ExtensionSettings`.

QuietReplay has no `alarms` permission. Recovery copies and the last ZIP expire when QuietReplay next starts or when the popup asks for status. IndexedDB copies and a standard ZIP are not encrypted at rest.
