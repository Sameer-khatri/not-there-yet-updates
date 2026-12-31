# Privacy

Not There Yet stores personal app records locally on the device. Photos and audio
recordings stay in local app storage unless you explicitly export or share them.
Microphone permission is used for optional speaking recordings. Notification
permission is used for habit reminders.

In Android 1.3, photo capture delegates to the camera app after you choose Take
photo. Only one temporary capture file is shared with that chosen camera. Gallery
selection uses the system file picker, not broad photo-library access. Cropping
and resizing run locally. Microphone capture stops when speaking practice pauses
or the app is backgrounded. There is no always-on microphone.

Reminder notifications have a private lock-screen version. One follow-up may be
scheduled ten minutes after a habit reminder; opening the app cancels follow-ups.
Notification sounds can be selected or silenced. Android notification and battery
settings may affect sound and delivery timing.

App updates contact this public GitHub Pages site and GitHub Releases to download
release information and app files. This update mechanism sends no habits, financial
records, journals, photos, recordings, or database backups to GitHub. GitHub may
process ordinary network request information such as IP addresses under its policies.

Public release packages contain feature code and app assets, with an empty state
for a new installation. Existing on-device state is kept during an update.
Uninstalling the app or clearing app storage can remove that local data. Use Full
backup in Settings before changing devices or uninstalling.

This is an app update distribution site, not a cloud backup or sync service.

Release 1.7 adds private on-device recovery copies, verified full-backup export,
and read-only backup inspection. Recovery copies are not uploaded and do not
survive uninstalling or clearing storage. Restore keeps a recovery copy of the
current state before committing a replacement database state. New full backups
include an integrity checksum; earlier full backups have no original checksum
and can only be checked for readable structure and expected record counts.

The exported notification sound provider exposes only public WAV assets from
the signed feature bundle. It does not expose the database, photos, recordings,
backups or recovery directory. No contacts, location, broad storage, or background
microphone permissions were added.
