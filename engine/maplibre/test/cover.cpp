// center-altitude.patch: tileCover (the engine's own code) with the camera over high ground, before and after the patch.
// The full-detail tiles must sit round the ground at the middle of the screen, whatever its height (cover.sh builds this).
#include <mln/map/transform_state.hpp>
#include <mln/util/logging.hpp>
#include <mln/util/projection.hpp>
#include <mln/util/tile_cover.hpp>

#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <numbers>

namespace mln {
void Log::record(EventSeverity, Event, const std::string&) noexcept {}
namespace util {
std::vector<OverscaledTileID> tileCoverOrig(const TileCoverParameters&, uint8_t, const Range<uint8_t>, const std::optional<uint8_t>&);
}
} // namespace mln
using namespace mln;

struct Flat : util::TileElevationProvider {
    double h;
    explicit Flat(double h_) : h(h_) {}
    std::optional<Range<double>> getTileElevationRange(const CanonicalTileID&) const override {
        return Range<double>(h, h);
    }
};

using Cover = std::vector<OverscaledTileID> (*)(const util::TileCoverParameters&, uint8_t, const Range<uint8_t>, const std::optional<uint8_t>&);

struct Shot { int full = 0, all = 0, near = 99; };

int main() {
    int bad = 0;
    auto fail = [&](const char* why) { std::printf("  FAIL: %s\n", why); ++bad; };
    auto patched = [](const util::TileCoverParameters& p, uint8_t z, const Range<uint8_t> r, const std::optional<uint8_t>& o) { return util::tileCover(p, z, r, o); };
    std::printf("ground  tilt  zoom | zoom of the photo at the middle of the screen, and squares asked: before -> after\n");
    for (double ground : {0.0, 700.0, 2000.0, 3500.0}) for (double pitch : {45.0, 60.0, 75.0, 80.0}) for (double zoom : {12.4, 13.6, 14.6}) for (double turn : {0.0, 130.0}) {
        TransformState t;
        t.setSize({402, 874});
        t.setMaxPitch(80 * std::numbers::pi / 180);
        t.setLatLngZoom({50.0944, -122.9055}, zoom);
        t.setBearing(turn * std::numbers::pi / 180);
        t.setPitch(pitch * std::numbers::pi / 180);
        t.setCenterAltitude(ground);
        Flat dem(ground);
        util::TileCoverParameters p{.transformState = t, .tileLodMinRadius = 8, .tileLodScale = 1.5, .tileLodPitchThreshold = 20 * std::numbers::pi / 180, .elevationProvider = &dem};
        const auto want = static_cast<uint8_t>(util::coveringZoomLevel(zoom, style::SourceType::Raster, 256));
        const uint8_t z = std::min<uint8_t>(want, 17);
        auto look = [&](Cover f) {
            Shot s;
            const auto c = f(p, z, {0, 17}, std::nullopt);
            const auto m = Projection::project(t.getLatLng(), std::exp2(z)) / util::tileSize_D;
            for (const auto& id : c) {
                const double k = std::exp2(z - id.canonical.z);
                if (id.wrap == 0 && std::floor(m.x / k) == id.canonical.x && std::floor(m.y / k) == id.canonical.y) s.near = id.canonical.z;
                s.full += id.canonical.z == z;
                ++s.all;
            }
            return s;
        };
        const Shot a = look(util::tileCoverOrig), b = look(patched);
        if (turn == 0) std::printf("%5.0f m  %3.0f  %4.1f | z%d -> z%d (full detail z%d), %d -> %d squares\n", ground, pitch, zoom, a.near, b.near, z, a.all, b.all);
        if (b.near != z) fail("the ground at the middle of the screen has no full-detail square");
        if (ground == 0 && util::tileCoverOrig(p, z, {0, 17}, {}) != util::tileCover(p, z, {0, 17}, {})) fail("at sea level the squares changed");
        p.tileLodMode = TileLodMode::Adaptive;
        if (util::tileCoverOrig(p, z, {0, 17}, {}) != util::tileCover(p, z, {0, 17}, {})) fail("the terrain's own squares changed");
        if (getenv("ORIG_ONLY") && a.near != z) fail("before the patch: the ground at the middle of the screen has no full-detail square");
    }
    std::printf(bad ? "%d failures\n" : "tile cover: all good\n", bad);
    return bad ? 1 : 0;
}
