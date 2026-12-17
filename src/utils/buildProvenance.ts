// Public diagnostics identify Folia by its revision; repository ownership is not a product name.
export const formatBuildProvenance = (): string => {
    const commit = typeof __BUILD_COMMIT__ === 'undefined' ? 'dev' : __BUILD_COMMIT__;
    const host = typeof __BUILD_HOST__ === 'undefined' ? '' : __BUILD_HOST__;
    return host ? `${host} (Folia@${commit})` : `Folia@${commit}`;
};
