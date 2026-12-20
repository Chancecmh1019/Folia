// Public diagnostics retain the source revision and host without judging the distribution.
export const formatBuildProvenance = (): string => {
    const repo = 'Folia';
    const commit = typeof __BUILD_COMMIT__ === 'undefined' ? 'dev' : __BUILD_COMMIT__;
    const host = typeof __BUILD_HOST__ === 'undefined' ? '' : __BUILD_HOST__;
    return host ? `${host} (${repo}@${commit})` : `${repo}@${commit}`;
};
