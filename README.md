# Not There Yet — Updates

Feature releases and Android downloads for Not There Yet.

- [Download Android 1.2](https://github.com/Sameer-khatri/not-there-yet-updates/releases/tag/v1.2)
- [Update site](https://sameer-khatri.github.io/not-there-yet-updates/)
- [Signed release metadata](release.json)

## Updating an existing installation

Install Android 1.2 over the existing app. Do not uninstall it. The app keeps the
same application ID, signing certificate, local origin and IndexedDB database.
Existing records take precedence over the empty new-install state.

Then open Settings → App updates → Check for updates. Feature packages download
inside the app and apply after you tap Restart and apply. Android wrapper changes
use an APK download and Android's installation confirmation.

## Published files

`web-15-r2.zip` contains the feature code, artwork, fonts and sound assets. `release.json`
describes a release. `release.sig` is its detached SHA256withRSA signature, checked
against a public key pinned in the Android app. The private signing key is not here.

Packages are verified before extraction. A failed download leaves the current
version unchanged. The previous feature version is retained for rollback. A newly
activated version that fails to confirm startup is rolled back on the next launch.
Future schema migrations must preserve compatibility with the previous release.

## Privacy

No personal habits, journals, transactions, progress photos, recordings, exports,
initial-state snapshot, or private signing credentials are included in this repository
or its release APK. Those records remain on the device. Update checks download public
release files and do not upload the app database. See [PRIVACY.md](PRIVACY.md).

The original Android 1.1 APK has no feature updater. Install 1.2 once to add it.

## Feature release 1.3

No additional APK is needed after installing Android 1.2. In Settings → App updates,
check for updates, download the feature update, and tap Restart and apply.

- Home → Day starts: choose midnight, 2 AM, 3 AM, 4 AM or another listed time.
  Midnight remains the default for everyone. The selection is saved locally and
  persists until changed. Existing dated records are not moved or erased.
- Growth → Daily logs → Screen time: enter a total and optionally separate useful
  work from scrolling. Unallocated time remains unclassified. It never completes
  habits automatically.
- Progress → Screen avg: total and classified averages use only recorded days.
  Missing entries are not counted as zero. Tap the statistic to add or edit an entry.
- Body → Health → Sleep: select the wake-up calendar date. Sleep is attributed to
  the app day of waking; time calculations support bedtimes after midnight.

Android Digital Wellbeing uses midnight calendar totals. Selecting another cutoff
in this app does not change Android's own tracking boundary. Screen time here is
entered manually and should cover the app day you select.

## Feature release 1.4 — Progress audit

Adds consistent grouped reports and fixes streak history, actual workout accounting,
personal records, missing-vs-zero averages, future plans, date navigation, review
history and new reading-completion source tracking. See [PROGRESS.md](PROGRESS.md)
for the metric definitions and validation scope.

Install from Settings → App updates. The Android 1.2 APK and signing identity are
unchanged. This full feature package includes the previous 1.3 features.

## Feature release 1.5 — Daily vs weekly scope

Progress defaults to Day. Tapping any date opens its daily report, rather than
changing a highlighted date while leaving the weekly total on screen. Explicit
Week/Month modes show labelled period totals. The date strip shows daily counts
and future plans. No saved records or lower history calculations were changed.

The Home Deep work card shows saved focus plus elapsed time from the current
session, updating live. Earlier 90 minutes plus 20 minutes in progress shows
110:00. Pauses freeze the elapsed time, and finishing saves it once. The graph
shows saved minutes over seven days separately. Reports use saved sessions.

This is still release 1.5, with internal build 16 so earlier 1.5 installations
can receive the combined fixes. Install through Settings → App updates.
