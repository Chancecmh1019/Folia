import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

// test/unit/electron/linuxDesktopIntegration.test.ts
// Tests Linux desktop entry metadata, WM_CLASS / app_id alignment, and packaging configuration.

describe('linuxDesktopIntegration', () => {
  const rootDir = path.resolve(__dirname, '../../../');
  const packageJsonPath = path.join(rootDir, 'package.json');
  const linuxDesktopTemplatePath = path.join(rootDir, 'packaging/linux/folia-player.desktop');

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

  it('does not carry upstream AUR packaging in the independent release', () => {
    expect(fs.existsSync(path.join(rootDir, 'packaging', 'aur'))).toBe(false);
  });
});
