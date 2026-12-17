# Folia on Android

The native Android player opens a user-selected audio document in read-only mode. It does not enumerate storage, upload tracks or require an account. While playing, a native foreground media service preserves the same track and position when the app leaves the screen. Android media controls can play, pause and seek when the system exposes them. Playback pauses on audio focus loss or when the active audio route becomes noisy, such as unplugged headphones. A paused session remains available for up to ten minutes; keeping it longer requires reopening the app. Android's file provider may itself need network access.

After opening an audio track, select **Choose a lyric file (LRC)** and choose a UTF-8 LRC file. The player highlights the current line from the audio clock, including after a seek. It reads only the selected files, does not modify lyrics or audio, and clears the attached lyrics when another file opens. Persistent library indexing, online providers and physical-device qualification are separate milestones.

Implementation references: [Folia-Lite native lyric parser, AGPL-3.0](https://github.com/furry-maimai-fork/folia-lite/blob/fb65d6da0bdc3498721e6fcb974bc75538061e03/app/src/main/java/com/folialite/lyrics/LyricParser.kt) informed the line timestamps and first-cue handling. [Folia for Android, AGPL-3.0](https://github.com/whycfawa/folia-android/tree/4d6bbfbb6d08a55753113aaa8928057228de234e/android/app/src/main/java/top/izuna/foliamajor) supplies references for Android document handling and Android media-session and notification behavior. This app does not adopt either Web container, cross-app notification access, or their online stacks.

The Android module expects JDK 17, the Android 35 SDK and Gradle 8.13. From the repository root, run `gradle -p native/android :app:assembleDebug :app:lintDebug`. The debug application ID ends in `.dev`; its version name is read from the root package manifest. CI debug artifacts are internal test builds, not Folia releases.

CI also runs `:app:assembleRelease` and `:app:bundleRelease`. The release variant uses the independent application ID without `.dev`. The workflow verifies the exact manifest/version, confirms the APK is non-debuggable, and checks the APK and the AAB contain the same compiled app code. It signs only a temporary copy of the APK with an ephemeral runner key and drives the stock document picker and playback on the hosted emulator. The test key and emulator-signed APK are never uploaded; the retained unsigned APK, AAB and checksums are signing inputs and verification evidence only. They are not installable downloads.

The **Version updates** dialog reports the installed package version. Its bundled Android notes describe local playback only; different versions without bundled notes do not reuse them. The emulator checks the version and matching notes before testing the file picker and playback.

### Direct-download signing

Run the signing helper on a trusted computer that can access the persistent Folia release key. Use the verified candidate build receipt for the unsigned APK checksum and a previously verified certificate fingerprint. The key alias is `folia-release`; the Android SDK build tools prompt for the key password interactively. Do not use the debug or temporary CI key, commit a keystore, or place passwords on the command line.

```sh
bash native/android/ci/sign-release-apk.sh \
  /path/to/Folia-Android-unsigned.apk "$APK_SHA256" \
  /path/to/owner-controlled-keystore "$CERT_SHA256" "$VERSION" /path/to/output
```

This helper checks the input checksum and independent, non-debug package identity, then verifies the signer fingerprint and prints the output checksum. Before publication, install and exercise the **exact signed APK** on an isolated emulator. A test of the disposable CI signature does not qualify the public APK. Retain the stable key and a secure owner-controlled backup for future updates.

For local qualification: install the debug APK, pick a locally stored audio fixture, play it, confirm time advances, seek, pause, and confirm time stops. Switch away and lock the screen while playing to verify playback continues; pause and resume with Android media controls, then reopen Folia and verify the same position and lyric line. Confirm a canceled picker does not replace the current track, and that an invalid or unavailable audio document presents an error. Use a device or emulator, not the Web player.

References: [Android MediaPlayer](https://developer.android.com/media/platform/mediaplayer/basics), [document access](https://developer.android.com/training/data-storage/shared/documents-files), [AGP 8.11 compatibility](https://developer.android.com/build/releases/agp-8-11-0-release-notes), [Gradle checksums](https://gradle.org/release-checksums/).

Hosted CI uses the [Google-hosted Maven Central mirror](https://docs.cloud.google.com/docs/buildpacks/java) for Central dependencies. Local builds use Maven Central directly. Android Gradle Plugin artifacts remain on Google's Android repository.

The session queue uses the system multi-file picker and stores no files or long-term URI grants. Previous and Next select queued tracks. Natural completion advances when another track is available. A failed replacement leaves the prior track, queue and lyrics intact.
