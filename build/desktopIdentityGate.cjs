"use strict";

const { owner, repo, repository } = require('../electron/projectRepository.cjs');

// Keep installer and update identifiers independent across desktop targets.
function assertIndependentDesktopIdentity(manifest) {
  const build = manifest?.build;
  const normalize = (value) => typeof value === "string" ? value.trim().toLowerCase() : "";
  const expected = {
    packageName: 'folia-player',
    productName: 'folia player',
    windowsExecutable: 'folia player',
    macExecutable: 'folia player',
    appId: 'app.folia.player',
    desktopName: 'folia-player.desktop',
    linuxExecutable: 'folia-player',
    linuxWindowClass: 'folia-player',
    windowsShortcut: 'folia player',
    windowsMenuCategory: 'folia player',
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
    || runtime?.repository?.owner !== owner || runtime?.repository?.repo !== repo
    || githubDestination?.provider !== 'github' || githubDestination?.owner !== runtime.repository.owner
    || githubDestination?.repo !== runtime.repository.repo
    || normalize(build?.productName) !== expected.productName
    || build?.deb?.packageName !== 'folia-player'
    || build?.rpm?.packageName !== 'folia-player'
    || build?.linux?.syncDesktopName !== true
    || build?.nsis?.createDesktopShortcut !== 'always'
    || build?.nsis?.deleteAppDataOnUninstall !== true
    || build?.nsis?.allowToChangeInstallationDirectory !== false
    || build?.nsis?.guid != null) {
    throw new Error("Desktop packaging blocked: this build does not yet have isolated installation and profile identifiers. Verify coexistence before releasing installers.");
  }
}

// Public/native release packaging remains closed. This narrowly scoped qualification
// builds the actual x64 app only as a disposable CI input and only with publishing disabled.
const { posix, win32 } = require('node:path');
const desktopPlayerQualificationRef = 'refs/heads/fix/folia-player-desktop';
const dev2QualificationRef = 'refs/heads/engineering/dev2-parity-validation';
const qualificationRefs = new Set([
  dev2QualificationRef,
  desktopPlayerQualificationRef,
  'refs/heads/review/dev3-source-localization',
  'refs/heads/engineering/windows-coexistence',
  'refs/heads/engineering/integration-playback',
  'refs/heads/engineering/windows-upstream-parity',
  'refs/heads/engineering/store-traditional-and-identity',
  'refs/heads/engineering/windows-folia-branding',
]);
const qualificationWorkflow = `${repository}/.github/workflows/windows-coexistence.yml@`;
const qualificationDirectoryName = 'folia-player-qualification';

function isIsolatedWindowsQualification(context, env, platform = process.platform, arch = process.arch) {
  if (platform !== 'win32' || arch !== 'x64'
    || env.GITHUB_ACTIONS !== 'true' || env.RUNNER_ENVIRONMENT !== 'github-hosted'
    || env.GITHUB_REPOSITORY !== repository || !qualificationRefs.has(env.GITHUB_REF)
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
const linuxBrandingQualificationRef = 'refs/heads/engineering/linux-folia-branding';
const linuxQualificationDirectoryName = 'folia-deb-qualification';
const linuxQualificationWorkflow = `${repository}/.github/workflows/linux-deb-qualification.yml@`;

function isIsolatedLinuxQualification(context, env, platform = process.platform, arch = process.arch) {
  if (platform !== 'linux' || arch !== 'x64'
    || env.GITHUB_ACTIONS !== 'true' || env.RUNNER_ENVIRONMENT !== 'github-hosted'
    || env.GITHUB_REPOSITORY !== repository || ![linuxQualificationRef, dev2QualificationRef, linuxBrandingQualificationRef, desktopPlayerQualificationRef].includes(env.GITHUB_REF)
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
const macQualificationWorkflow = `${repository}/.github/workflows/macos-dmg-qualification.yml@`;

function isIsolatedMacQualification(context, env, platform = process.platform, arch = process.arch) {
  const config = context?.packager?.config;
  return platform === 'darwin' && arch === 'arm64'
    && env.GITHUB_ACTIONS === 'true' && env.RUNNER_ENVIRONMENT === 'github-hosted'
    && env.GITHUB_REPOSITORY === repository && [macQualificationRef, macFeedbackQualificationRef, dev2QualificationRef, desktopPlayerQualificationRef].includes(env.GITHUB_REF)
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

module.exports = { assertIndependentDesktopIdentity, assertIndependentDesktopPackagingReady, isIsolatedWindowsQualification, isIsolatedLinuxQualification, qualificationDirectoryName, linuxQualificationDirectoryName, isIsolatedMacQualification, macQualificationDirectoryName };
