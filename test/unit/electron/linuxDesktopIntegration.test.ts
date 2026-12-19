import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// test/unit/electron/linuxDesktopIntegration.test.ts
// Tests Linux desktop entry metadata, WM_CLASS / app_id alignment, and packaging configuration.

describe('linuxDesktopIntegration', () => {
  const rootDir = path.resolve(__dirname, '../../../');
  const packageJsonPath = path.join(rootDir, 'package.json');
  const linuxDesktopTemplatePath = path.join(rootDir, 'packaging/linux/folia-player.desktop');
  const aurDesktopPath = path.join(rootDir, 'packaging/aur/folia-major-bin/folia-major.desktop');
  const aurPkgbuildPath = path.join(rootDir, 'packaging/aur/folia-major-bin/PKGBUILD');
  const aurSrcinfoPath = path.join(rootDir, 'packaging/aur/folia-major-bin/.SRCINFO');

  it('declares desktopName and syncDesktopName in package.json matching executableName', () => {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));

    expect(pkg.desktopName).toBe('folia-player.desktop');
    expect(pkg.build?.linux?.executableName).toBe('folia-player');
    expect(pkg.build?.linux?.syncDesktopName).toBe(true);
    expect(pkg.build?.deb?.packageName).toBe('folia-player');
    expect(pkg.build?.rpm?.packageName).toBe('folia-player');
    expect(pkg.build?.extraResources).toContainEqual({ from: 'packaging/linux/folia-player.desktop', to: 'linux/folia-player.desktop' });
    expect(pkg.build?.linux?.desktop?.entry?.StartupWMClass).toBe('folia-player');
  });

  it('aligns StartupWMClass to the independent portable Linux desktop entry', () => {
    const content = fs.readFileSync(linuxDesktopTemplatePath, 'utf8');

    expect(content).toMatch(/^StartupWMClass=folia-player$/m);
  });

  it('aligns StartupWMClass and verifies sha256 checksums in AUR package', () => {
    const desktopContent = fs.readFileSync(aurDesktopPath, 'utf8');
    expect(desktopContent).toMatch(/^StartupWMClass=folia-major$/m);

    const desktopHash = crypto.createHash('sha256').update(desktopContent).digest('hex');
    const pkgbuildContent = fs.readFileSync(aurPkgbuildPath, 'utf8');
    const srcinfoContent = fs.readFileSync(aurSrcinfoPath, 'utf8');

    expect(pkgbuildContent).toContain(desktopHash);
    expect(srcinfoContent).toContain(desktopHash);
  });

  it('disables makepkg strip/debug for the prebuilt AUR package (#1138)', () => {
    // Prebuilt Electron binaries carry incomplete split-DWARF; makepkg strip/debug only yields gdb-add-index errors.
    const pkgbuildContent = fs.readFileSync(aurPkgbuildPath, 'utf8');
    const srcinfoContent = fs.readFileSync(aurSrcinfoPath, 'utf8');
    const updateScript = fs.readFileSync(path.join(rootDir, 'packaging/aur/folia-major-bin/update.sh'), 'utf8');

    expect(pkgbuildContent).toMatch(/^options=\('!strip' '!debug'\)$/m);
    for (const content of [srcinfoContent, updateScript]) {
      expect(content).toMatch(/^\toptions = !strip$/m);
      expect(content).toMatch(/^\toptions = !debug$/m);
    }
  });
});
