'use strict';

const { owner, repo } = require('../package.json').foliaDistribution.repository;
const repository = `${owner}/${repo}`;
const projectUrl = `https://github.com/${repository}`;

module.exports = { owner, repo, repository, projectUrl };
