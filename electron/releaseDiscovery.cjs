'use strict';

const { compareVersions } = require('./updateChannels.cjs');

const stableTag = /^v((?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8}))$/;

const devTag = /^v((?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})-dev\.[1-9]\d{0,8})$/;

function getOwnedReleaseUrl(releasesUrl, value) {
    const normalized = typeof value === 'string' ? value.trim().replace(/^v/, '') : '';
    const tag = `v${normalized}`;
    return stableTag.test(tag) ? `${releasesUrl}/tag/${tag}` : releasesUrl;
}

// Read only metadata. Neither assets nor URLs supplied by release descriptions can start a download.
async function readLatestOwnedStableRelease({ repository, releasesUrl, readText }) {
    const url = `https://api.github.com/repos/${repository.owner}/${repository.repo}/releases/latest`;
    let content;
    try {
        content = await readText(url);
    } catch (error) {
        // GitHub returns 404 while this known, public repository has no stable release.
        if (error?.statusCode === 404) return null;
        throw error;
    }
    const data = JSON.parse(content);
    if (!data || data.draft !== false || data.prerelease !== false || !data.published_at) {
        throw new Error('GitHub did not return a published stable release.');
    }
    const match = typeof data.tag_name === 'string' && stableTag.exec(data.tag_name);
    if (!match) throw new Error('GitHub did not return a supported stable version tag.');
    const updateUrl = getOwnedReleaseUrl(releasesUrl, match[1]);
    if (data.html_url !== updateUrl) throw new Error('GitHub release did not match this distribution.');
    return { version: match[1], updateUrl, via: 'github' };
}

// This feed is different from /latest and is only called by the desktop preview button.
async function readOwnedDevRelease({ repository, releasesUrl, installedVersion, readText }) {
    const url = `https://api.github.com/repos/${repository.owner}/${repository.repo}/releases?per_page=50`;
    const records = JSON.parse(await readText(url));
    if (!Array.isArray(records)) throw new Error('GitHub did not return a release list.');
    let found = null;
    for (const record of records) {
        if (!record || record.draft !== false || record.prerelease !== true || !record.published_at) continue;
        const match = typeof record.tag_name === 'string' && devTag.exec(record.tag_name);
        if (!match) continue;
        const version = match[1];
        const updateUrl = `${releasesUrl}/tag/${record.tag_name}`;
        if (record.html_url !== updateUrl || compareVersions(version, installedVersion) <= 0) continue;
        if (!found || compareVersions(version, found.version) > 0) found = { version, updateUrl };
    }
    return found;
}

module.exports = { readLatestOwnedStableRelease, readOwnedDevRelease, getOwnedReleaseUrl };
