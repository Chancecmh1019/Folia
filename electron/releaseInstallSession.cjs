'use strict';

const { createReadStream } = require('node:fs');
const { verifyInstallerBytes } = require('./releaseInstallTrust.cjs');
const { stagePublishedWindowsUpdate } = require('./releaseInstallStaging.cjs');
const { normalizeReleaseMode } = require('./releaseDiscovery.cjs');

// Main-process lifecycle for a user-initiated install. A production caller must
// supply its pinned key, native confirmation, and a platform-signed launch method.
function createWindowsUpdateSession({ getSelection, confirmInstall, verifyPublisher, launchInstaller, stage = stagePublishedWindowsUpdate }) {
  let generation = 0;
  let controller;
  let ready;
  let installing = false;
  let launched = false;

  function selected() {
    const choice = getSelection();
    return { ...choice, candidate: choice?.candidate?.version ? { version: choice.candidate.version } : null,
      mode: normalizeReleaseMode(choice?.mode) };
  }

  function isCurrent(token, choice) {
    const now = selected();
    return token === generation && !!choice.candidate && now.candidate?.version === choice.candidate.version &&
      now.currentVersion === choice.currentVersion && now.mode === choice.mode && now.enabled === true;
  }

  async function reset() {
    generation++;
    controller?.abort();
    controller = undefined;
    const expired = ready;
    ready = undefined;
    if (expired) await expired.file.dispose();
  }

  async function prepare() {
    if (installing || launched) return null;
    const token = generation + 1;
    await reset();
    if (token !== generation || installing || launched) return null;
    const choice = selected();
    if (choice.enabled !== true || !choice.candidate) return null;
    const download = new AbortController();
    controller = download;
    try {
      const file = await stage({ ...choice, signal: download.signal });
      if (!isCurrent(token, choice) || file.asset.version !== choice.candidate.version) {
        await file.dispose();
        return null;
      }
      ready = { file, token, choice };
      return { version: file.asset.version };
    } catch (error) {
      if (download.signal.aborted || token !== generation) return null;
      throw error;
    } finally {
      if (controller === download) controller = undefined;
    }
  }

  async function install() {
    const chosen = ready;
    if (installing || launched || !chosen || !isCurrent(chosen.token, chosen.choice)) return false;
    installing = true;
    try {
      if (!await confirmInstall(chosen.file.asset.version) || !isCurrent(chosen.token, chosen.choice)) return false;
      await verifyInstallerBytes(createReadStream(chosen.file.path), chosen.file.asset);
      if (!await verifyPublisher(chosen.file.path) || !isCurrent(chosen.token, chosen.choice)) return false;
      await launchInstaller(chosen.file.path);
      launched = true;
      // Do not remove the file during installer startup.
      ready = undefined;
      return true;
    } finally {
      installing = false;
    }
  }

  return { prepare, install, reset };
}

module.exports = { createWindowsUpdateSession };
