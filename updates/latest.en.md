# Responsive web preview candidate

The web client includes an original responsive getting-started guide in Traditional Chinese, English, Japanese and Korean. The browser shell respects safe-area insets and gives the narrow-screen transport more room without altering the Electron window layout.

The current checkout no longer carries dormant upstream workflow copies or the unused review-agent style guide; both remain recoverable from upstream Git history. Read-only CI builds and exercises the web client. The web preview release command requires an authenticated GitHub connection, a matching main commit and a green push run, then generates an archive and checksum.

Desktop packaging is stopped while installer and profile identifiers overlap with upstream. Android and iOS native installers are not part of this web milestone.
