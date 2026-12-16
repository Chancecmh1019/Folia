'use strict';

const stableTag = /^v((?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8}))$/;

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

module.exports = { readLatestOwnedStableRelease, getOwnedReleaseUrl };
