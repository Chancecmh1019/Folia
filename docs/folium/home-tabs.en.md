# Develop Folium home tabs

[繁體中文](home-tabs.md) · **English** · [日本語](home-tabs.ja.md) · [한국어](home-tabs.ko.md)

## Register and open

Register a full page with `folium.registries.homeTabs`. Grid and Bravais show the entry after native tabs. TUI has no entry but supports `folium.ui.openHomeTab`. Use an active local ID owned by your mod; the host adds its namespace. Default `order` is 500, with ties sorted by ID. Native order is unchanged. This development example opens on activation; production mods can use a command or user action instead.

```js
export default function activate(folium) {
  const page = folium.registries.homeTabs.register({
    id: 'notes',
    label: { 'zh-TW': '筆記', en: 'Notes', ja: 'メモ', ko: '메모' },
    order: 200,
    mount(container) {
      const field = document.createElement('textarea');
      field.setAttribute('aria-label', 'Notes');
      container.append(field);
      return () => field.remove();
    },
  });
  folium.ui.openHomeTab('notes');
  return () => page.unregister();
}
```

## Container and navigation

The page renders inside a separate ShadowRoot with host-provided dimensions. Manage internal scrolling, using `min-width: 0` and `min-height: 0` as needed. Use the `--folium-*` theme variables or `ctx.getTheme()` and `ctx.onChange()`. Changing languages remounts with the new `ctx.locale`. The host leaves a 32px strip for its draggable title bar.

While the page is open the native home stays mounted but inactive. The page covers home collections and the catalog; the login dialog stays above it. Explicitly opening a collection dismisses the page, but history restoration does not. Selecting an unavailable native tab leaves the page open. The mod owns entry registration when account or source state changes.

## Keyboard and focus

Opening focuses the corresponding header tab, then Tab enters the contents. If settings or the command palette owns focus, the host waits. Tab past the last control wraps to the Back button; Shift+Tab from Back wraps to the last control. The host finds controls through open ShadowRoots and slots, not closed roots or iframes. Closing restores the opener when focus was in the page or lost on removal.

On Grid, Tab moves between home tabs only while the page is closed. In Bravais, F6 and Shift+F6 cycle native and mod tabs, skipping unavailable tabs, but do not take over from mod text inputs. Ctrl+K (Cmd+K on macOS, without Shift or Alt) opens the host command palette. The host respects `preventDefault()` on Tab and F6.

## Unmount and verify

Leaving calls the disposer returned by `mount`. Hiding home (for example, opening the player) also unmounts; returning remounts an open page. Unregistering the active entry or disabling its mod returns to native home. An old handle cannot remove a new registration with the same ID. Export windows ignore registration and opening reports `ui-unavailable-in-export-context`.

Use the [offline home demo](../../dev/folium/sample-home-tab/README.md) to check focus, cleanup, and removal. The [playback console](../../dev/folium/sample-playback-console/README.md) demonstrates volume, repeat, and queue controls. These unsigned samples are not loaded automatically from the default mods directory.
