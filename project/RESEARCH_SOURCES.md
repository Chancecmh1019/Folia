# Research sources

- [Folia upstream](https://github.com/chthollyphile/folia-major), v0.8.4: application source and history, tracked under the included AGPL-3.0 license. This distribution does not claim upstream endorsement.
- [Folia documentation upstream](https://github.com/chthollyphile/folia-site): reference only. No site source or content adopted in this milestone.
- [actions/checkout](https://github.com/actions/checkout), v6: used for the dependency-free distribution check, pinned to the reviewed tag's commit. Credentials are not persisted in the checkout.

- [Electron app path documentation](https://www.electronjs.org/docs/latest/api/app#appsetpathname-path) specifies creating the destination and setting sessionData before ready. Adopted early override for separate distribution-owned app and session paths. No dependency added.
