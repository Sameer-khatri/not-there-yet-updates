# Not There Yet — App and feature updates

[Download the current APK](https://github.com/Sameer-khatri/not-there-yet-updates/releases/download/v1.7/Not-There-Yet-1.4.apk) · [Release 1.7](https://github.com/Sameer-khatri/not-there-yet-updates/releases/tag/v1.7)

Install over the existing app; do not uninstall or clear storage. The signing identity, application ID, storage origin and database are unchanged. This public package contains no personal phone records.

## Release 1.7

- Verified full backups include all records and media. Export checks the saved bytes when the selected file provider allows read-back. Older full backups can be inspected without replacing records.
- Restore previews record counts, preserves a verified private recovery copy, and changes the live state only after the database transaction succeeds. Failed or cancelled operations keep current records.
- Native capabilities support notification PNG artwork, WAV sounds and reminder templates in signed feature bundles, reducing future APK requirements without additional permissions.
- Product repurchases link to Money. Shelf totals open dated purchase history. Earlier shelf purchases can be linked to an existing expense before migration, preventing duplicate spending.
- Move or remove one habit occurrence with Undo. Repeating schedule edits are separate. Accidental today occurrences can be removed when moving a start date to tomorrow.
- Visual review: daily habit and focus charts, habit-by-day grid, completion-intensity calendar and equal-length period comparisons. Uses real saved records; no new daily logging chores.
- Organised Settings and update page. Profile photo actions include gallery, camera, drag-to-position crop, zoom, preview and removal. Photos stay local.
- Five notification icons by purpose, five original sound previews and a silent choice. Reminder text names the habit with a short motivational nudge; one ten-minute follow-up only if the app has not been opened.
- Microphone recording is optional. Pausing or backgrounding releases capture. Permission status is separate from sound settings. Notifications use private lock-screen content.
- The updater checks two GitHub sources with the same signature and bundle verification, selecting the newest verified release when Pages deployment is delayed.
- Fixes the earlier update filename incompatibility. Android 1.4 is needed for the verified backup/recovery capabilities. Install over your existing app; do not uninstall.

Android emulator tests populated the older Android 1.2 app with synthetic notes, habits, photos, audio and money records, installed the new APK over it and verified all fixture fields. Backup round-trip, damaged files, aborted writes, native recovery corruption and read-back export outcomes were tested. These synthetic tests do not verify the user’s actual phone backup.

GitHub Pages and the raw repository are independently signed update sources; the app chooses the newest valid release. Published ZIPs and APKs are immutable. `release.json` and `release.sig` describe the current release. Private signing keys and data are not in this repository.

## Check an existing phone backup before installing

[Open the local-only backup checker](https://sameer-khatri.github.io/not-there-yet-updates/backup-check.html). The selected JSON is read in your browser, never uploaded. The page cannot restore or change your app database. Earlier raw backups have no original checksum; compare the displayed counts with your phone.
