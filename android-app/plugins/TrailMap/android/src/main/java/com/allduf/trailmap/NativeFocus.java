package com.allduf.trailmap;

import org.maplibre.android.maps.Style;

// A trail's card is open: the other trails fade, as on the flat map and the web 3D map (alex 2026-12-21 "Both", MTB
// bug hunt E9: native 3D kept them at full strength). The page marks the lines that fade (fz: 1, the flat map's trail
// panes) once, and sends only on / off under this key ("1" / "0"); the screen multiplies their opacity by 0.6 in its
// own layers (TrailMapScreen.applyFocus), so no trail is sent again when a card opens or closes. This entry tells the
// page this build can (TrailMap.features has "focus"). Same as the iPhone's NativeFocus.swift.
final class NativeFocus implements NativeLayer {
    @Override public String key() { return "focus"; }
    @Override public void added(Style style, TrailMapScreen screen) {}
    @Override public void setData(String data, Style style) {}
}
