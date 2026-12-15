'use strict';

const manifest = require('../package.json');

// electron-builder strips build configuration from the packaged manifest.
function createDesktopIdentity(metadata) {
  const appId = metadata?.foliaDistribution?.appId;
  const productName = metadata?.productName;
  const desktopName = metadata?.desktopName;
  if (typeof appId !== 'string' || !/^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*){2,}$/.test(appId)
    || typeof productName !== 'string' || !productName.trim()
    || typeof desktopName !== 'string' || !/^[a-z0-9.-]+\.desktop$/.test(desktopName)) {
    throw new Error('Folia desktop runtime metadata is missing or invalid.');
  }
  return Object.freeze({
    appId, productName,
    desktopEntry: desktopName.slice(0, -'.desktop'.length),
    mprisBusName: `org.mpris.MediaPlayer2.${appId}`,
  });
}

module.exports = { createDesktopIdentity, desktopIdentity: createDesktopIdentity(manifest) };
