# Music library accounts: sign in, switch, and sign out

[繁體中文](library-accounts.md) · **English** · [日本語](library-accounts.ja.md) · [한국어](library-accounts.ko.md)

## Use the shared sign-in window

Grid, Bravais and the player’s account panel use the same sign-in window and account controller. Leaving home or changing layouts does not close the sign-in flow. Methods depend on the provider: some use a QR code, others use the system browser. When there are multiple available methods, the window asks you to choose.

Only one sign-in flow is active at a time. Starting sign-in for another provider cancels the earlier flow; closing the window stops polling. After the provider confirms sign-in, Folia must refresh the account state before showing completion. If refreshing fails, follow the error and retry rather than signing out of other providers.

## Switching providers does not clear the queue

Selecting a provider that is signed in or does not require sign-in switches without a separate confirmation. Selecting a provider that needs sign-in opens the sign-in flow. Queued tracks stay, including tracks already queued from Personal FM, but switching ends Personal FM mode. Follow any error shown if refreshing the account fails.

## Signing out can remove that provider’s tracks

Folia asks for confirmation before signing out. After approval it first removes that provider’s tracks from the player. If a song from that provider is currently playing, playback stops. Local tracks and other providers’ tracks remain. Cancelling sign-out leaves them untouched.

## Troubleshooting

Check the error and diagnostic report in the sign-in window. Restart a local provider service only when the window offers that option. Before sharing diagnostics, remove tokens, cookies, and private details as described in the [logging and privacy guide](client-logging.en.md).

[Full architecture reference](library-suites.md) · [`providerAccountController.service.ts`](../src/library/core/account/providerAccountController.service.ts)
