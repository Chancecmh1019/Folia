"use strict";

// The UI name can match upstream; installer IDs and on-disk destinations cannot.
function assertIndependentDesktopIdentity(manifest) {
  const build = manifest?.build;
  const normalize = (value) => typeof value === "string" ? value.trim().toLowerCase() : "";
  const expected = {
    packageName: 'chancecmh1019-folia',
    productName: 'folia',
    windowsExecutable: 'folia player',
    macExecutable: 'folia player',
    appId: 'app.folia.player',
    desktopName: 'chancecmh1019-folia.desktop',
    linuxExecutable: 'chancecmh1019-folia',
    linuxWindowClass: 'chancecmh1019-folia',
    windowsShortcut: 'folia',
    windowsMenuCategory: 'folia',
  };
  const observed = {
    packageName: normalize(manifest?.name),
    productName: normalize(manifest?.productName),
    appId: normalize(build?.appId),
    desktopName: normalize(manifest?.desktopName),
    linuxExecutable: normalize(build?.linux?.executableName),
    linuxWindowClass: normalize(build?.linux?.desktop?.entry?.StartupWMClass),
    windowsExecutable: normalize(build?.win?.executableName),
    macExecutable: normalize(build?.mac?.executableName),
    windowsShortcut: normalize(build?.nsis?.shortcutName),
    windowsMenuCategory: normalize(build?.nsis?.menuCategory),
  };
  const runtime = manifest?.foliaDistribution;
  const githubDestination = Array.isArray(build?.publish) && build.publish.length === 1 ? build.publish[0] : null;
  if (Object.keys(expected).some((key) => expected[key] !== observed[key])
    || runtime?.appId !== build?.appId
    || runtime?.repository?.owner !== 'Chancecmh1019' || runtime?.repository?.repo !== 'Folia'
    || githubDestination?.provider !== 'github' || githubDestination?.owner !== runtime.repository.owner
    || githubDestination?.repo !== runtime.repository.repo
    || normalize(build?.productName) !== expected.productName
    || build?.linux?.syncDesktopName !== true
    || build?.nsis?.createDesktopShortcut !== false
    || build?.nsis?.deleteAppDataOnUninstall !== false
    || build?.nsis?.allowToChangeInstallationDirectory !== false
    || build?.nsis?.guid != null) {
    throw new Error("Desktop packaging blocked: this build does not yet have isolated installation and profile identifiers. Verify coexistence before releasing installers.");
  }
}

// Public/native release packaging remains closed. This narrowly scoped qualification
// builds the actual x64 app only as a disposable CI input and only with publishing disabled.
const { posix, win32 } = require('node:path');
const devQualificationRef = 'refs/heads/release/desktop-0.0.1-dev.1';
function isDevQualification(env) {
  return env.GITHUB_REF === devQualificationRef
    && env.FOLIA_DESKTOP_DEV_QUALIFICATION === '0.0.1-dev.1';
}
const qualificationRefs = new Set([
  'refs/heads/engineering/windows-coexistence',
  'refs/heads/engineering/integration-playback',
  'refs/heads/engineering/windows-upstream-parity',
  'refs/heads/engineering/store-traditional-and-identity',
  'refs/heads/engineering/windows-folia-branding',
]);
const qualificationWorkflow = 'Chancecmh1019/Folia/.github/workflows/windows-coexistence.yml@';
const qualificationDirectoryName = 'folia-player-qualification';

function isIsolatedWindowsQualification(context, env, platform = process.platform, arch = process.arch) {
  if (platform !== 'win32' || arch !== 'x64'
    || env.GITHUB_ACTIONS !== 'true' || env.RUNNER_ENVIRONMENT !== 'github-hosted'
    || env.GITHUB_REPOSITORY !== 'Chancecmh1019/Folia' || (!qualificationRefs.has(env.GITHUB_REF) && !isDevQualification(env))
    || env.GITHUB_WORKFLOW_REF !== qualificationWorkflow + env.GITHUB_REF || env.GITHUB_EVENT_NAME !== 'push'
    || env.FOLIA_WINDOWS_QUALIFICATION !== '1' || !env.RUNNER_TEMP || !win32.isAbsolute(env.RUNNER_TEMP)) {
    return false;
  }
  const targets = context?.targets;
  const packager = context?.packager;
  const output = win32.join(env.RUNNER_TEMP, qualificationDirectoryName);
  return context?.electronPlatformName === 'win32' && context.arch === 1
    && Array.isArray(targets) && targets.length === 1 && targets[0]?.name === 'nsis'
    && packager?.info?.options?.publish === 'never' && packager?.config?.publish === null
    && typeof context.outDir === 'string' && win32.normalize(context.outDir).toLowerCase() === output.toLowerCase();
}

const linuxQualificationRef = 'refs/heads/engineering/linux-deb-qualification';
const linuxQualificationDirectoryName = 'folia-deb-qualification';
const linuxQualificationWorkflow = 'Chancecmh1019/Folia/.github/workflows/linux-deb-qualification.yml@';

function isIsolatedLinuxQualification(context, env, platform = process.platform, arch = process.arch) {
  if (platform !== 'linux' || arch !== 'x64'
    || env.GITHUB_ACTIONS !== 'true' || env.RUNNER_ENVIRONMENT !== 'github-hosted'
    || env.GITHUB_REPOSITORY !== 'Chancecmh1019/Folia' || (env.GITHUB_REF !== linuxQualificationRef && !isDevQualification(env))
    || env.GITHUB_WORKFLOW_REF !== linuxQualificationWorkflow + env.GITHUB_REF || env.GITHUB_EVENT_NAME !== 'push'
    || env.FOLIA_LINUX_QUALIFICATION !== '1' || !env.RUNNER_TEMP || !posix.isAbsolute(env.RUNNER_TEMP)) {
    return false;
  }
  return context?.electronPlatformName === 'linux' && context.arch === 1
    && Array.isArray(context.targets) && context.targets.length === 1 && context.targets[0]?.name === 'deb'
    && context.packager?.info?.options?.publish === 'never' && context.packager?.config?.publish === null
    && context.outDir === posix.join(env.RUNNER_TEMP, linuxQualificationDirectoryName);
}

const macQualificationRef = 'refs/heads/engineering/macos-dmg-qualification';
const macFeedbackQualificationRef = 'refs/heads/engineering/macos-feedback-qualification';
const macQualificationDirectoryName = 'folia-dmg-qualification';
const macQualificationWorkflow = 'Chancecmh1019/Folia/.github/workflows/macos-dmg-qualification.yml@';

function isIsolatedMacQualification(context, env, platform = process.platform, arch = process.arch) {
  const config = context?.packager?.config;
  return platform === 'darwin' && arch === 'arm64'
    && env.GITHUB_ACTIONS === 'true' && env.RUNNER_ENVIRONMENT === 'github-hosted'
    && env.GITHUB_REPOSITORY === 'Chancecmh1019/Folia' && ([macQualificationRef, macFeedbackQualificationRef].includes(env.GITHUB_REF)
      || isDevQualification(env))
    && env.GITHUB_WORKFLOW_REF === macQualificationWorkflow + env.GITHUB_REF && env.GITHUB_EVENT_NAME === 'push'
    && env.FOLIA_MACOS_QUALIFICATION === '1' && env.CSC_IDENTITY_AUTO_DISCOVERY === 'false'
    && typeof env.RUNNER_TEMP === 'string' && posix.isAbsolute(env.RUNNER_TEMP)
    && context?.electronPlatformName === 'darwin' && context.arch === 3
    && Array.isArray(context.targets) && context.targets.length === 1 && context.targets[0]?.name === 'dmg'
    && context.packager?.info?.options?.publish === 'never' && config?.publish === null
    && config?.mac?.identity === '-' && config?.mac?.notarize === false
    && context.outDir === posix.join(env.RUNNER_TEMP, macQualificationDirectoryName);
}

function assertIndependentDesktopPackagingReady(manifest, context, env = process.env) {
  assertIndependentDesktopIdentity(manifest);
  if (!isIsolatedWindowsQualification(context, env) && !isIsolatedLinuxQualification(context, env)
    && !isIsolatedMacQualification(context, env)) {
    throw new Error("Desktop packaging blocked pending native coexistence and uninstall validation.");
  }
}

module.exports = { isDevQualification, assertIndependentDesktopIdentity, assertIndependentDesktopPackagingReady, isIsolatedWindowsQualification, isIsolatedLinuxQualification, qualificationDirectoryName, linuxQualificationDirectoryName, isIsolatedMacQualification, macQualificationDirectoryName };
