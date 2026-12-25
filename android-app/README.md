# Tankōbon Android app

This folder turns the web app (the files at the top of this repository) into an Android app with Capacitor.

- GitHub builds the app file automatically (see `.github/workflows/android.yml`) whenever this folder changes, and publishes it on the repository's **Releases** page as `Tankobon.apk`.
- The app's screens come with the app, and later versions are downloaded from the website only when you tap **Update** in the app (or when automatic updates are switched on).
- Pages are stored as encrypted files in the app's own storage, not in Chrome.
- The app is signed by the workflow with a private key kept in GitHub Secrets (`ANDROID_KEYSTORE_B64`, `ANDROID_KEYSTORE_PASSWORD`). Never put that key in this repository, and keep a backup: without it, no update can be installed over the app.
- `keystore/tankobon.jks` is the old key. It is public, so it proves nothing by itself. It stays only so that the workflow can hand over from it to the private key (Android's key rotation), which lets updates install over apps signed with it. Android 7 to 8.1 cannot do this and still checks the old key.
