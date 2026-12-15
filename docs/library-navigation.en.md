# Library navigation: back and browsing state

[繁體中文](library-navigation.md) · **English** · [日本語](library-navigation.ja.md) · [한국어](library-navigation.ko.md)

## Going back does not delete a playlist

Collections and artist pages form a stack. Finishing clears browsing state for that layer, not the playlist, music files or playback queue. The explicit in-page Back button calls `onDone`: the host clears filter and focus state, asks each layout to forget its stored layout for the layer, then goes back.

Once higher-priority surfaces have handled Escape, `onBack` leaves the layer while preserving browsing state. Browser Back preserves it too. If a Bravais panel is the most recent history entry, Back or Escape closes the panel first rather than immediately leaving the collection.

## Open another collection

Opening the current collection again does not add a layer. Going A → B → A treats the last step as a return. If A lies deeper in the stack, opening it adds another A instead of removing the intervening layers. The host ignores new pushes and jumps while a Back operation is pending.

## Breadcrumbs and developer interfaces

Breadcrumbs use `trail` to display each layer. In `onPopTo(depth)`, `depth` is the number of layers to keep; 0 closes the entire stack. Identify repeated collections by position, not ID. Negative, fractional or non-shallower depths have no effect. The host handles the jump; do not run `beforeBack` or close a layout panel yourself first.

A layout can record local panel state in history. Moving between records in the same collection layer is not leaving the collection. The host runs the back transition once for an actual pop. When saving focus on unmount, check the browsing state generation so recently cleared state is not restored accidentally.

[Full architecture reference](library-suites.md) · [`GridViewOverlayHost.tsx`](../src/library/app/GridViewOverlayHost.tsx) · [`collectionNavigation.ts`](../src/library/core/collection/collectionNavigation.ts)
