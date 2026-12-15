# Folia on Android

This internal foreground player opens one user-selected audio document in read-only mode. It does not enumerate storage, upload tracks or require an account. Audio pauses when the app leaves the foreground or loses audio focus. Android's file provider may itself need network access. The project does not yet include background media controls, a persistent library, remote providers, or release signing.

The Android module expects JDK 17, the Android 35 SDK and Gradle 8.13. From the repository root, run `gradle -p native/android :app:assembleDebug :app:lintDebug`. The debug application ID ends in `.dev`; its version name is read from the root package manifest. CI debug artifacts are internal test builds, not Folia releases.

CI also runs `:app:assembleRelease` and `:app:bundleRelease`. The release variant uses the independent application ID without `.dev`. The workflow verifies the exact manifest/version, confirms the APK is non-debuggable, and checks the APK and the AAB contain the same compiled app code. It signs only a temporary copy of the APK with an ephemeral runner key and drives the stock document picker and playback on the hosted emulator. The test key and emulator-signed APK are never uploaded; the retained unsigned AAB and receipt are for inspection only. An actual public distribution signing key and delivery channel remain separate requirements.

For local qualification: install the debug APK, pick a locally stored audio fixture, play it, confirm time advances, seek, pause, and confirm time stops. Switch away from the app to verify playback pauses and does not auto-resume. Confirm a canceled picker does not replace the current track, and that an invalid or unavailable audio document presents an error. Use a device or emulator, not the Web player.

References: [Android MediaPlayer](https://developer.android.com/media/platform/mediaplayer/basics), [document access](https://developer.android.com/training/data-storage/shared/documents-files), [AGP 8.11 compatibility](https://developer.android.com/build/releases/agp-8-11-0-release-notes), [Gradle checksums](https://gradle.org/release-checksums/).

Hosted CI uses the [Google-hosted Maven Central mirror](https://docs.cloud.google.com/docs/buildpacks/java) for Central dependencies. Local builds use Maven Central directly. Android Gradle Plugin artifacts remain on Google's Android repository.
