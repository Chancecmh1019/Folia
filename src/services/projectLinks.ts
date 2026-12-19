import { foliaDistribution } from '../../package.json';

// GitHub still needs the real repository path for downloads and issue reports.
// The owner is release routing metadata, never an application name or publisher label.
const { owner, repo } = foliaDistribution.repository;
export const FOLIA_PROJECT_URL = `https://github.com/${owner}/${repo}`;
