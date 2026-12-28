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

`web-12.zip` contains the feature code, artwork, fonts and sound assets. `release.json`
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
