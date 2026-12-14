# Contributing to Folia

[臺灣繁體中文](CONTRIBUTING.md) · **English** · [日本語](CONTRIBUTING.ja.md) · [한국어](CONTRIBUTING.ko.md)

This guide applies to the independent [Chancecmh1019/Folia](https://github.com/Chancecmh1019/Folia) distribution. Follow the [upstream project's](https://github.com/chthollyphile/folia-major) own rules when contributing there.

## Report an issue

Check existing issues and pull requests. Include the version, operating system, whether you use the Web or Electron desktop application, reproduction steps, and expected and actual behavior. If the problem is intermittent, state how often it occurs and describe the test environment. Remove cookies, tokens, API keys, account information, and private file paths from screenshots and logs. Do not post sensitive vulnerability details in a public issue.

Discuss the use case and impact before starting a new feature, an architectural change, or a new dependency. Small, reproducible fixes and documentation corrections may go directly to a pull request.

## Develop and verify

Use Node.js 24 as recorded in [.nvmrc](.nvmrc). From the repository root:

```bash
npm ci --ignore-scripts
npm run typecheck
npm run test:unit
npm run build
```

These commands verify code and the Web build, not native installers. If you cannot run the full suite, report the relevant tests you actually ran and what remains untested. Do not disable tests to obtain a passing result. Add dependencies through the package manager and update the lockfile rather than copying an entire provider backend. See [Dedicatus](dev/dedicatus/README.md) for architecture checks.

## Open a pull request

Keep the PR to one subject. Explain the problem, reason for the change, test results, affected platforms, and known limitations. Include a captured view for relevant UI changes. Contributors must be able to explain their changes and verify actual behavior; AI-generated reviews and test claims are not substitutes for verification. Preserve unrelated branch work, and do not label unqualified artifacts as stable.

## Documentation and license

Taiwan Traditional Chinese is authoritative for documentation; English, Japanese, and Korean equivalents are maintained. The application has a different language scope. Do not remove its Simplified Chinese resource. See the [documentation index](docs/README.en.md) and [release policy](docs/release-policy.en.md).

Submit only material you have the right to contribute under the [repository license](LICENSE). Preserve original authorship, [contributor records](CONTRIBUTORS.md), and required third-party notices.
