// Check of Trail Finder's patch to MapLibre Native's updateRenderables (engine/maplibre/update-renderables.patch).
// run.sh builds this against the engine's own headers: orig_body.hpp is the file as the engine has it, patched_body.hpp
// the same file with the patch. It fails if the patched code picks other tiles, or another order, than the original in
// 300 random tile sets, or if the freeze case (alex's iPhone, 2026-12-14 and 12-16: 0x8BADF00D in TilePyramid::update)
// still takes more than 5 ms per frame.
#include <map>
#include <memory>
#include <vector>
#include <random>
#include <chrono>
#include <cstdio>
#include <set>
#include <mln/tile/tile_id.hpp>
#include <mln/tile/tile_necessity.hpp>
#include <mln/util/range.hpp>
std::size_t std::hash<mln::OverscaledTileID>::operator()(const mln::OverscaledTileID& i) const noexcept { return (std::size_t(i.overscaledZ) * 1315423911u) ^ (std::size_t(i.wrap) << 7) ^ (std::size_t(i.canonical.z) << 50) ^ (std::size_t(i.canonical.x) << 25) ^ i.canonical.y; }
#include "orig_body.hpp"
#include "patched_body.hpp"
struct O { template <class... A> static void updateRenderables(A&&... a) { mln::algorithm_orig::updateRenderables(std::forward<A>(a)...); } };
struct P { template <class... A> static void updateRenderables(A&&... a) { mln::algorithm_patched::updateRenderables(std::forward<A>(a)...); } };
using namespace mln;
struct T { OverscaledTileID id; bool r; bool loaded; bool isRenderable() const { return r; } bool hasTriedCache() const { return true; } bool isLoaded() const { return loaded; } };
using Map = std::map<OverscaledTileID, std::unique_ptr<T>>;
template <class NS> std::vector<std::pair<UnwrappedTileID,int>> run(Map& tiles, const std::vector<OverscaledTileID>& ideal, Range<uint8_t> zr, double& ms) {
  std::vector<std::pair<UnwrappedTileID,int>> out;
  auto get = [&](const OverscaledTileID& id) -> T* { auto it = tiles.find(id); return it == tiles.end() ? nullptr : it->second.get(); };
  auto create = [&](const OverscaledTileID& id) -> T* { return nullptr; };
  auto retain = [&](T&, TileNecessity) {};
  auto render = [&](const UnwrappedTileID& u, T& t) { out.push_back({u, (int)t.id.overscaledZ}); };
  auto t0 = std::chrono::steady_clock::now();
  NS::updateRenderables(get, create, retain, render, ideal, tiles, zr);
  ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();
  return out;
}
int stress();
int edges();
int main() { if (stress() || edges()) return 1;
  std::mt19937 rng(7);
  int fails = 0; double worstO = 0, worstP = 0;
  for (int round = 0; round < 300; ++round) {
    Range<uint8_t> zr{(uint8_t)(rng() % 4), (uint8_t)(12 + rng() % 4)};
    Map tiles;
    int n = round < 290 ? 50 + rng() % 400 : 6000;
    uint8_t baseZ = 10 + rng() % 3;
    uint32_t bx = 160 + rng() % 4, by = 350 + rng() % 4;
    for (int i = 0; i < n; ++i) {
      uint8_t oz = zr.min + rng() % (zr.max + 3 - zr.min);
      uint8_t cz = std::min<uint8_t>(oz, zr.max);
      uint32_t span = cz >= 9 ? (1u << (cz - 9)) * 4 : 4;
      uint32_t ox = cz >= 9 ? (bx << (cz - 9)) : bx >> (9 - cz), oy = cz >= 9 ? (by << (cz - 9)) : by >> (9 - cz);
      OverscaledTileID id(oz, (int16_t)(rng() % 3 == 0 ? 1 : 0), cz, (ox + rng() % span) % (1u << cz), (oy + rng() % span) % (1u << cz));
      tiles.emplace(id, std::make_unique<T>(T{id, rng() % 3 != 0, rng() % 2 == 0}));
    }
    std::vector<OverscaledTileID> ideal;
    std::set<OverscaledTileID> seen;
    int ni = round < 290 ? 5 + rng() % 60 : 150;
    for (int i = 0; i < ni; ++i) {
      uint8_t oz = std::max<uint8_t>(zr.min, std::min<uint8_t>(zr.max + 1, baseZ));
      uint8_t cz = std::min<uint8_t>(oz, zr.max);
      uint32_t ox = cz >= 9 ? (bx << (cz - 9)) : bx >> (9 - cz), oy = cz >= 9 ? (by << (cz - 9)) : by >> (9 - cz);
      uint32_t span = cz >= 9 ? (1u << (cz - 9)) * 4 : 4;
      OverscaledTileID id(oz, 0, cz, (ox + rng() % span) % (1u << cz), (oy + rng() % span) % (1u << cz));
      if (seen.insert(id).second) { ideal.push_back(id); auto it = tiles.find(id); if (it != tiles.end()) it->second->r = false; }
    }
    double mo, mp;
    auto a = run<O>(tiles, ideal, zr, mo);
    auto b = run<P>(tiles, ideal, zr, mp);
    if (a != b) { ++fails; if (fails < 4) printf("round %d differs: %zu vs %zu renders\n", round, a.size(), b.size()); }
    if (round >= 290) { worstO = std::max(worstO, mo); worstP = std::max(worstP, mp); }
  }
  printf("%s: 300 random tile sets, same tiles in the same order: %d differ; 6000 held x 150 ideal: original %.2f ms, patched %.2f ms\n", fails ? "FAIL" : "OK", fails, worstO, worstP);
  return fails ? 1 : 0;
}
// Stress: the freeze case. Every ideal tile still loading with no loaded parent or child, many tiles held.
int stress() {
  Range<uint8_t> zr{0, 15}; Map tiles; std::mt19937 rng(3);
  for (int i = 0; i < 20000; ++i) { uint8_t z = 8 + rng() % 8; OverscaledTileID id(z, 0, z, rng() % (1u << z), rng() % (1u << z)); tiles.emplace(id, std::make_unique<T>(T{id, false, false})); }
  std::vector<OverscaledTileID> ideal;
  for (uint32_t x = 0; x < 30; ++x) for (uint32_t y = 0; y < 20; ++y) { OverscaledTileID id(14, 0, 14, 2600 + x, 5600 + y); ideal.push_back(id); tiles.emplace(id, std::make_unique<T>(T{id, false, false})); }
  double mo, mp; auto a = run<O>(tiles, ideal, zr, mo); auto b = run<P>(tiles, ideal, zr, mp);
  printf("%s: freeze case, %zu held x %zu ideal still loading: original %.1f ms per frame, patched %.2f ms\n", a == b ? "OK" : "FAIL", tiles.size(), ideal.size(), mo, mp);
  if (a != b) return 1;
  if (mp > 5.0) { printf("FAIL: the patched search still takes %.2f ms per frame (over 5 ms)\n", mp); return 1; }
  return 0;
}
// Edges (Fable review 2026-12-16): ideal tiles in the world's last column and row, at zoom 0-2, with wraps -1, 0 and 1,
// overscaled ideal tiles, and zoomRange.max under the ideal tile's zoom. Built with asserts on, so an id outside the
// world aborts here. Counts the rounds where the stand-in search itself drew something.
int edges() {
  std::mt19937 rng(11); int fails = 0, searched = 0;
  for (int round = 0; round < 400; ++round) {
    Range<uint8_t> zr{0, (uint8_t)(1 + rng() % 6)};
    Map tiles;
    auto add = [&](uint8_t oz, int16_t w, uint8_t cz, uint32_t x, uint32_t y, bool r) {
      OverscaledTileID id(oz, w, cz, x, y); tiles.emplace(id, std::make_unique<T>(T{id, r, true})); };
    for (int i = 0; i < 300; ++i) {
      uint8_t oz = rng() % 9; uint8_t cz = std::min<uint8_t>(oz, zr.max); uint32_t n = 1u << cz;
      // half the held tiles crowd the last column and row
      uint32_t x = rng() % 2 ? n - 1 - rng() % std::min<uint32_t>(n, 2) : rng() % n;
      uint32_t y = rng() % 2 ? n - 1 - rng() % std::min<uint32_t>(n, 2) : rng() % n;
      add(oz, (int16_t)((int)(rng() % 3) - 1), cz, x, y, rng() % 2);
    }
    std::vector<OverscaledTileID> ideal; std::set<OverscaledTileID> seen;
    for (int i = 0; i < 12; ++i) {
      uint8_t oz = rng() % 5; uint8_t cz = std::min<uint8_t>(oz, (uint8_t)(rng() % 2 ? zr.max : std::min<uint8_t>(oz, zr.max))); uint32_t n = 1u << cz;
      OverscaledTileID id(oz, (int16_t)((int)(rng() % 3) - 1), cz, rng() % 2 ? n - 1 : rng() % n, rng() % 2 ? n - 1 : rng() % n);
      if (seen.insert(id).second) { ideal.push_back(id); auto it = tiles.find(id); if (it != tiles.end()) it->second->r = false; }
    }
    double mo, mp;
    auto a = run<O>(tiles, ideal, zr, mo);
    auto b = run<P>(tiles, ideal, zr, mp);
    if (a != b) ++fails;
    // the stand-in search ran and drew: some render deeper than any ideal tile and no renders of their parents
    for (auto& r : a) { bool deeper = true; for (auto& i : ideal) if (r.second <= i.overscaledZ) deeper = false; if (deeper) { ++searched; break; } }
  }
  printf("%s: 400 edge tile sets (last column, zoom 0-2, wraps -1..1, overscaled): %d differ; %d drew deeper tiles\n",
         fails || searched < 20 ? "FAIL" : "OK", fails, searched);
  return fails || searched < 20 ? 1 : 0;
}
