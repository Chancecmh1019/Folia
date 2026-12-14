# Independent distribution bootstrap

The repository retains upstream development history and licenses. Inherited workflows are archived outside GitHub's active workflows directory, including release, mirror publication, and automated triage jobs. The desktop update client and packaging configuration use the distribution's release destination; update discovery is disabled until corresponding installers have been verified.

Node 24 type checking, the production web build, four distribution checks and 31 related upstream tests passed locally. The full suite is not green: seven observed failures in three provider-sandbox test files also occur on untouched upstream in this environment. That is an observed baseline, not a diagnosis. Native packaging, GitHub Actions, mobile support and device performance are not yet verified. No installer has been released.
