'use strict';

const manifest = require('../package.json');

// Keep the runtime Windows and Linux identities aligned with their installer metadata.
const desktopIdentity = Object.freeze({
  appId: manifest.build.appId,
  productName: manifest.productName,
  desktopEntry: manifest.desktopName.replace(/\.desktop$/, ''),
  mprisBusName: `org.mpris.MediaPlayer2.${manifest.build.appId}`,
});

module.exports = { desktopIdentity };
