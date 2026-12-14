# Desktop releases: check versions and update manually

[繁體中文](manual-update.md) · **English** · [日本語](manual-update.ja.md) · [한국어](manual-update.ko.md)

## Where to check

This independent distribution currently disables in-app update checks and automatic installation. Seeing an update setting does not mean the app can fetch a new release. Check [Chancecmh1019/Folia Releases](https://github.com/Chancecmh1019/Folia/releases), not the original Folia installers.

## Check three things before downloading

Confirm the release tag and notes, your platform and processor architecture, and that the file is under Assets for that release. A web preview archive is not a desktop installer. If no appropriate package exists, do not substitute one from a different platform, the original distribution, or an old test build. If the release provides a SHA-256 checksum, compare it to the download; do not run a mismatched file.

## Verify SHA-256

Download the artifact and `SHA256SUMS.txt` from the same release, save them in the same folder and open a terminal there. The commands use the web preview asset `Folia-web.tar.gz`; replace the name for another artifact. Run only the command for your operating system.

**Windows PowerShell**

```powershell
Get-FileHash -Algorithm SHA256 -LiteralPath 'Folia-web.tar.gz'
```

**macOS**

```bash
shasum -a 256 -- Folia-web.tar.gz
```

**Linux**

```bash
sha256sum -- Folia-web.tar.gz
```

Compare the 64 hexadecimal characters in the output with the line for the same filename. Letter case does not matter. If the values differ, do not open or install the file. A match confirms that the file corresponds to the checksum you compared; it does not verify a code signature or establish that the release source is trustworthy.

## Upgrade and recover

Export what you need to keep using the [library backup guide](../local-library-management.en.md). Review the release notes for installation and recovery limits, close Folia, and use the matching installer. Do not overwrite the original and independent editions’ profile folders with each other. Keep the backup if anything goes wrong; do not downgrade in place unless the older version can read the newer data.

[Release policy](../release-policy.en.md)
