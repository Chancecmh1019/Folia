# Folia on iOS

The internal iOS target uses the system document picker and AVAudioPlayer for foreground, read-only local playback. It retains document-provider access only while the selected file is open. It does not copy or edit the source file, request microphone access, or use a music account. A document provider such as iCloud Drive may independently require network access. Moving the app into the background or disconnecting an audio device pauses playback; playback does not resume automatically.

The workflow builds, installs and launches the isolated `.dev` target on an iOS simulator. It does not create a signed iPhone package. Test file selection, progress, seek, pause, interruption and preserving the original file with a local audio fixture. Background playback, library integration, real-device acceptance and distribution signing are not part of this iteration.

The exact Folia distribution version is read from the root package manifest at build time and shown in the app. Apple bundle marketing version uses the same numeric core. See [Apple's file importer](https://developer.apple.com/documentation/swiftui/view/fileimporter(ispresented:allowedcontenttypes:oncompletion:)) and [AVAudioPlayer](https://developer.apple.com/documentation/avfaudio/avaudioplayer).
