# Not There Yet — App and feature updates

[Download the current APK](https://github.com/Sameer-khatri/not-there-yet-updates/releases/download/v1.8/Not-There-Yet-1.5.apk) · [Release 1.8](https://github.com/Sameer-khatri/not-there-yet-updates/releases/tag/v1.8)

Install over the existing app; do not uninstall or clear storage. The signing identity, application ID, storage origin and database are unchanged. This public package contains no personal phone records.

## Release 1.8

- Mobile progress: swipe or drag the date strip to browse weeks; arrows and date taps remain. Habit grid has centered SVG checks, clear status markers and sticky labels/date headers.
- Fixes the Deep work home card overlap and improves high-resolution photo cropping without changing existing saved photos.
- Android image selection opens the system photo picker, with a local Gallery fallback on older devices. Backup files still use the document picker; no new storage permission.
- Reminders are one plain notification at the scheduled time. Motivational messages and ten-minute follow-ups are removed; older pending follow-ups are ignored.
- Reminders, sound choice, silent mode, permission status and testing are grouped together. Native notification channels use a simple Reminders label.
- App 1.8 uses Android shell 1.5 for the photo picker and native reminder changes. Install over your existing app without uninstalling. Existing identity, signing certificate and records are retained.

Android emulator tests populated the older Android 1.2 app with synthetic notes, habits, photos, audio and money records, installed the new APK over it and verified all fixture fields. Backup round-trip, damaged files, aborted writes, native recovery corruption and read-back export outcomes were tested. These synthetic tests do not verify the user’s actual phone backup.

GitHub Pages and the raw repository are independently signed update sources; the app chooses the newest valid release. Published ZIPs and APKs are immutable. `release.json` and `release.sig` describe the current release. Private signing keys and data are not in this repository.

[Open desktop app](https://sameer-khatri.github.io/not-there-yet-updates/desktop/) � [Inspect a phone backup locally](https://sameer-khatri.github.io/not-there-yet-updates/backup-check.html)
