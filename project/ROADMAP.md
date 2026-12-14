# Engineering roadmap

1. **Establish an isolated build.** Audit native dependencies and packaging hooks, separate app identifiers and user data, and establish desktop build, lint and test baselines. Do not publish packages until this gate is met.
2. **Stabilize playback.** Reproduce failures with controlled fixtures and distinguish unavailable content from provider/network errors. Preserve upstream tests and capture repeatable performance baselines before optimizations.
3. **Localize the product.** Establish zh-TW defaults and terminology, then validate equivalent app keys in en, zh-TW, zh-CN, ja and ko. User documentation is maintained in en, zh-TW, ja and ko.
4. **Validate platforms separately.** Verify each desktop installer; design Android/iOS audio and storage lifecycles before asserting support. Release only artifacts backed by platform-specific evidence.
