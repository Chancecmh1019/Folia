"use strict";

// Desktop installations must not share the upstream installer, executable or profile names.
function assertIndependentDesktopIdentity(manifest) {
  const build = manifest?.build;
  const normalize = (value) => typeof value === "string" ? value.trim().toLowerCase() : "";
  const expected = {
    packageName: 'chancecmh1019-folia',
    productName: 'folia independent',
    appId: 'io.github.chancecmh1019.folia',
    desktopName: 'chancecmh1019-folia.desktop',
    linuxExecutable: 'chancecmh1019-folia',
    linuxWindowClass: 'chancecmh1019-folia',
    windowsShortcut: 'folia independent',
  };
  const observed = {
    packageName: normalize(manifest?.name),
    productName: normalize(manifest?.productName),
    appId: normalize(build?.appId),
    desktopName: normalize(manifest?.desktopName),
    linuxExecutable: normalize(build?.linux?.executableName),
    linuxWindowClass: normalize(build?.linux?.desktop?.entry?.StartupWMClass),
    windowsShortcut: normalize(build?.nsis?.shortcutName),
  };
  if (Object.keys(expected).some((key) => expected[key] !== observed[key])
    || normalize(build?.productName) !== expected.productName
    || build?.linux?.syncDesktopName !== true
    || build?.nsis?.deleteAppDataOnUninstall !== false
    || build?.nsis?.allowToChangeInstallationDirectory !== false
    || build?.nsis?.guid != null) {
    throw new Error("Desktop packaging blocked: this build does not yet have isolated installation and profile identifiers. Verify coexistence before releasing installers.");
  }
}

// Source checks are not native coexistence evidence. No environment override.
function assertIndependentDesktopPackagingReady(manifest) {
  assertIndependentDesktopIdentity(manifest);
  throw new Error("Desktop packaging blocked pending native coexistence and uninstall validation.");
}

module.exports = { assertIndependentDesktopIdentity, assertIndependentDesktopPackagingReady };
