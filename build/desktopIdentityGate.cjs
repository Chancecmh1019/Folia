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
  };
  const observed = {
    packageName: normalize(manifest?.name),
    productName: normalize(manifest?.productName),
    appId: normalize(build?.appId),
    desktopName: normalize(manifest?.desktopName),
    linuxExecutable: normalize(build?.linux?.executableName),
  };
  if (Object.keys(expected).some((key) => expected[key] !== observed[key])
    || normalize(build?.productName) !== expected.productName) {
    throw new Error("Desktop packaging blocked: this build does not yet have isolated installation and profile identifiers. Verify coexistence before releasing installers.");
  }
}

module.exports = { assertIndependentDesktopIdentity };
