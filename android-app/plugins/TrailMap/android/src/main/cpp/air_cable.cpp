// Lifts hanging in the air as a real thin cable on Android (NativeAirCable.java; the iPhone's is NativeAirCable.swift):
// a MapLibre custom layer host drawing each lift's cable, towers and chairs with OpenGL ES at their heights over the 3D
// ground, hidden behind the mountains by the terrain's depth (the engine gives a custom layer the 3D depth range when
// the map has terrain: drawable_custom_layer_host_tweaker.cpp in WxByte/maplibre-native 13bf4ec, which the app's engine
// is built from, engine/maplibre).
//
// The engine's CustomLayerHost interface, as its headers declare it (include/mln/style/layers/custom_layer_host.hpp,
// custom_layer_render_parameters.hpp, custom_layer_init_parameters.hpp at 13bf4ec, BSD-2-Clause), is copied below: the
// AAR ships no C++ headers. The order of the virtual functions and the fields must stay exactly theirs: a new engine
// pin must check them again (scripts/lift-air-check.mjs fails when the Android engine pin in build.gradle changes).
#include <GLES3/gl3.h>
#include <android/log.h>
#include <jni.h>

#include <array>
#include <cmath>
#include <cstdint>
#include <memory>
#include <mutex>
#include <optional>
#include <vector>

namespace mln {
namespace gfx {
class Context;
} // namespace gfx
namespace style {
struct CustomLayerInitParameters {
    virtual ~CustomLayerInitParameters() = default;
};
struct CustomLayerRenderParameters {
    double width;
    double height;
    double latitude;
    double longitude;
    double zoom;
    double bearing;
    double pitch;
    double fieldOfView;
    std::array<double, 16> projectionMatrix;
    std::array<double, 16> nearClippedProjectionMatrix;
    bool globe;
    double projectionTransition;
    std::array<double, 16> globeProjectionMatrix;
    std::array<double, 4> globeClippingPlane;
    double terrainExaggeration = 0;
    const void* terrain = nullptr;
    double (*terrainElevation)(const void* terrain, double latitude, double longitude) = nullptr;
};
class CustomLayerHost {
public:
    virtual ~CustomLayerHost() = default;
    virtual void initialize(const CustomLayerInitParameters&) = 0;
    virtual void preRender(const mln::gfx::Context&, const mln::style::CustomLayerRenderParameters&) {};
    virtual void render(const mln::style::CustomLayerRenderParameters&) = 0;
    virtual std::optional<uint64_t> drapeRevision(const mln::style::CustomLayerRenderParameters&) {
        return std::nullopt;
    }
    virtual void renderToTile(uint8_t, uint32_t, uint32_t, const std::array<double, 16>&,
                              const mln::style::CustomLayerRenderParameters&) {}
    virtual void contextLost() = 0;
    virtual void deinitialize() = 0;
};
} // namespace style
} // namespace mln

namespace {

// What the page sent (NativeAirCable.java turns it into these): shared by every layer made from it, swapped whole.
struct Lifts {
    std::vector<int> starts;        // where each lift's cable starts in `cable` (one more at the end)
    std::vector<int> towerStarts, chairStarts;   // the same for `towers` and `chairs`
    std::vector<float> colours;     // r, g, b, a per lift
    std::vector<double> cable;      // mercator x, y (0..1), m above sea, m above the ground
    std::vector<double> towers;     // x, y, foot m, top m
    std::vector<double> chairs;     // x, y, m (the cable there), m above the ground, 1 for a cabin
};
std::mutex lock;
std::shared_ptr<const Lifts> now;

struct Vertex {
    float x, y, z, w, r, g, b, a;
};

const char* VS = "#version 300 es\nin vec4 p; in vec4 c; out vec4 v; void main() { gl_Position = p; v = c; }\n";
const char* FS = "#version 300 es\nprecision mediump float; in vec4 v; out vec4 o; void main() { o = v; }\n";

GLuint shader(GLenum kind, const char* src) {
    GLuint s = glCreateShader(kind);
    glShaderSource(s, 1, &src, nullptr);
    glCompileShader(s);
    GLint ok = 0;
    glGetShaderiv(s, GL_COMPILE_STATUS, &ok);
    if (!ok) {
        __android_log_print(ANDROID_LOG_WARN, "TrailMap", "air cable: shader didn't compile");
        glDeleteShader(s);
        return 0;
    }
    return s;
}

class Host : public mln::style::CustomLayerHost {
public:
    void initialize(const mln::style::CustomLayerInitParameters&) override {
        GLuint v = shader(GL_VERTEX_SHADER, VS), f = shader(GL_FRAGMENT_SHADER, FS);
        if (!v || !f) return;
        program = glCreateProgram();
        glAttachShader(program, v);
        glAttachShader(program, f);
        glBindAttribLocation(program, 0, "p");
        glBindAttribLocation(program, 1, "c");
        glLinkProgram(program);
        glDeleteShader(v);
        glDeleteShader(f);
        GLint ok = 0;
        glGetProgramiv(program, GL_LINK_STATUS, &ok);
        if (!ok) {
            glDeleteProgram(program);
            program = 0;
            return;
        }
        glGenBuffers(1, &buffer);
    }

    void render(const mln::style::CustomLayerRenderParameters& p) override {
        std::shared_ptr<const Lifts> d;
        {
            std::lock_guard<std::mutex> l(lock);
            d = now;
        }
        if (!program || !buffer || !d || d->starts.size() < 2 || p.width < 1 || p.height < 1) return;
        if (p.globe && p.projectionTransition > 0) return;   // only on the flat (Mercator) 3D map the app shows near the ground
        const auto& m = p.projectionMatrix;   // column-major; world in points at this zoom, z in metres
        const double scale = 512.0 * std::pow(2.0, p.zoom), ex = p.terrainExaggeration;
        const bool flat = !(ex > 0);
        const double w = p.width, h = p.height, zoom = p.zoom;
        auto clip = [&](double x, double y, double asl, double up) {
            const double px = x * scale, py = y * scale, pz = flat ? up : asl * ex;
            return std::array<double, 4>{m[0] * px + m[4] * py + m[8] * pz + m[12], m[1] * px + m[5] * py + m[9] * pz + m[13],
                                         m[2] * px + m[6] * py + m[10] * pz + m[14], m[3] * px + m[7] * py + m[11] * pz + m[15]};
        };
        v.clear();
        auto seg = [&](const std::array<double, 4>& a, const std::array<double, 4>& b, double width, const float* c) {
            if (a[3] <= 1e-6 || b[3] <= 1e-6) return;
            const double ax = a[0] / a[3], ay = a[1] / a[3], bx = b[0] / b[3], by = b[1] / b[3];
            if ((ax < -1.3 && bx < -1.3) || (ax > 1.3 && bx > 1.3) || (ay < -1.3 && by < -1.3) || (ay > 1.3 && by > 1.3)) return;
            double dx = (bx - ax) * w, dy = (by - ay) * h;
            const double l = std::sqrt(dx * dx + dy * dy);
            if (l > 1e-9) { dx /= l; dy /= l; } else { dx = 1; dy = 0; }
            const double ox = -dy * width / w, oy = dx * width / h;   // half the width each side
            auto at = [&](const std::array<double, 4>& q, double s) {
                v.push_back({float(q[0] + s * ox * q[3]), float(q[1] + s * oy * q[3]), float(q[2]), float(q[3]), c[0], c[1], c[2], c[3]});
            };
            at(a, 1); at(a, -1); at(b, 1); at(a, -1); at(b, -1); at(b, 1);
        };
        // How big things look at a spot against the middle of the map: one point there (at this zoom) measured on screen,
        // the longest of four ways across (east, north and the two between, so the map's turn hardly counts). About 1 near
        // the middle, less farther up a tilted map.
        auto near = [&](double x, double y, double asl, double up) {
            const double k = 1 / scale, r = k * 0.7071;
            const auto c = clip(x, y, asl, up);
            if (c[3] <= 1e-6) return 0.0;
            const double cx = c[0] / c[3], cy = c[1] / c[3], dirs[4][2] = {{k, 0}, {0, k}, {r, r}, {r, -r}};
            double best = 0;
            for (const auto& dd : dirs) {
                const auto e = clip(x + dd[0], y + dd[1], asl, up);
                if (e[3] > 1e-6) best = std::max(best, std::hypot((e[0] / e[3] - cx) * w / 2, (e[1] / e[3] - cy) * h / 2));
            }
            return best;
        };
        const double cw = std::max(1.4, std::min(3.2, 1.4 + (zoom - 12) * 0.45)), tw = cw + 0.8;
        const float dark[4] = {0.18f, 0.21f, 0.24f, 1};
        // The ground under a lift has come: five points along it, and each one whose ground is on screen has a height near the
        // lift's own ground as the map draws it now. Until then the ground there is empty or at sea level, and the lift
        // would stand in the sky (alex's iPhone, 2026-12-22 8:54 AM). Ends off the screen don't count: their heights may not
        // be held, and the rest of the lift still shows.
        auto grounded = [&](int a, int b) {
            if (flat || !p.terrain || !p.terrainElevation) return true;
            for (int k = 0; k <= 4; k++) {
                const double* q = &d->cable[size_t(a + (b - a) * k / 4) * 4];
                const double asl = q[2] - q[3];
                if (asl < 100) continue;
                const auto c = clip(q[0], q[1], asl, 0);
                if (c[3] <= 1e-6 || std::abs(c[0]) > c[3] * 0.95 || std::abs(c[1]) > c[3] * 0.95) continue;
                const double e = p.terrainElevation(p.terrain, std::atan(std::sinh(M_PI * (1 - 2 * q[1]))) * 180 / M_PI, q[0] * 360 - 180);
                if (!(e > asl * 0.5)) return false;   // "not a number" too
            }
            return true;
        };
        const size_t lifts = d->starts.size() - 1;
        for (size_t i = 0; i < lifts; i++) {
            const int a = d->starts[i], b = d->starts[i + 1] - 1;
            if (b < a || !grounded(a, b)) continue;   // its towers and chairs wait with it
            const float* c = &d->colours[i * 4];
            std::array<double, 4> prev{};
            for (int k = a; k <= b; k++) {
                const double* q = &d->cable[size_t(k) * 4];
                const auto cur = clip(q[0], q[1], q[2], q[3]);
                if (k > a) seg(prev, cur, cw, c);
                prev = cur;
            }
            for (int k = d->towerStarts[i]; k < d->towerStarts[i + 1]; k++) {
                const double* t = &d->towers[size_t(k) * 4];
                seg(clip(t[0], t[1], t[2], 0), clip(t[0], t[1], t[3], t[3] - t[2]), tw, dark);
            }
            if (zoom < 14) continue;
            // each chair or cabin: a short hanger from the cable, then the seat or the cabin under it
            for (int k = d->chairStarts[i]; k < d->chairStarts[i + 1]; k++) {
                const double* s = &d->chairs[size_t(k) * 5];
                const bool cabin = s[4] > 0.5;
                const double hang = cabin ? 1.5 : 1.8, body = cabin ? 2.6 : 1.4;
                const double bw = std::max(2.0, std::min(6.0, (cabin ? 2.6 : 1.8) * std::pow(2.0, zoom - 15)));
                const auto top = clip(s[0], s[1], s[2], s[3]), mid = clip(s[0], s[1], s[2] - hang, s[3] - hang),
                           bot = clip(s[0], s[1], s[2] - hang - body, s[3] - hang - body);
                // Narrower the farther it hangs: far up a tilted map the chairs kept the width of close ones and piled up into
                // black scribbles along the cable (alex's iPhone, Tremblant, 2027-01-01 11:54 PM). Too small to see: left out.
                const double seen = bw * std::min(1.0, near(s[0], s[1], s[2] - hang, s[3] - hang));
                if (seen < 1) continue;
                seg(top, mid, 0.6, dark);
                seg(mid, bot, seen, dark);
            }
        }
        draw(flat);
    }

protected:
    // Draws the triangles in `v` (corners in clip space, premultiplied colours), hidden behind what stands nearer.
    void draw(bool flat) {
        if (v.empty() || !program || !buffer) return;
        glUseProgram(program);
        glBindVertexArray(0);
        glBindBuffer(GL_ARRAY_BUFFER, buffer);
        glBufferData(GL_ARRAY_BUFFER, GLsizeiptr(v.size() * sizeof(Vertex)), v.data(), GL_STREAM_DRAW);
        glEnableVertexAttribArray(0);
        glEnableVertexAttribArray(1);
        glVertexAttribPointer(0, 4, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<const void*>(0));
        glVertexAttribPointer(1, 4, GL_FLOAT, GL_FALSE, sizeof(Vertex), reinterpret_cast<const void*>(4 * sizeof(float)));
        glDisable(GL_CULL_FACE);
        glDisable(GL_STENCIL_TEST);
        if (flat) glDisable(GL_DEPTH_TEST);
        else { glEnable(GL_DEPTH_TEST); glDepthFunc(GL_LEQUAL); }   // behind a mountain: hidden by the terrain's depth
        glDepthMask(GL_FALSE);
        glEnable(GL_BLEND);
        glBlendFunc(GL_ONE, GL_ONE_MINUS_SRC_ALPHA);
        glDrawArrays(GL_TRIANGLES, 0, GLsizei(v.size()));
        glDisableVertexAttribArray(0);
        glDisableVertexAttribArray(1);
        glBindBuffer(GL_ARRAY_BUFFER, 0);
    }

public:
    void contextLost() override {
        program = 0;
        buffer = 0;
    }
    void deinitialize() override {
        if (buffer) glDeleteBuffers(1, &buffer);
        if (program) glDeleteProgram(program);
        buffer = 0;
        program = 0;
    }

private:
    GLuint program = 0, buffer = 0;

protected:
    std::vector<Vertex> v;
};

// The sky over the 3D map, as SkyLayer in NativeSky.swift (alex 2026-12-22, his pick "Stronger blue"): the website's two
// colours and blend (map3d.js "sky"), drawn right after the ground, at the far end of the depth: only where no ground is.
class Sky final : public Host {
public:
    void render(const mln::style::CustomLayerRenderParameters& p) override {
        if (p.globe && p.projectionTransition > 0) return;
        // The horizon's height on the screen (-1 the bottom, 1 the top): where the flat ground straight ahead ends.
        const auto& m = p.projectionMatrix;
        const double mx = m[3], my = m[7], w = mx * mx + my * my;
        if (!(w > 1e-6)) return;   // looking straight down
        const double h = (m[1] * mx + m[5] * my) / w, blend = 0.5, hazeFull = 1.0, hazeEnd = 1.6;
        if (!(h - hazeEnd < 1)) return;
        const float top[4] = {0x5d / 255.f, 0x9b / 255.f, 0xe0 / 255.f, 1}, low[4] = {0xd8 / 255.f, 0xe6 / 255.f, 0xf2 / 255.f, 1};
        struct Row { double y; float c[4]; };
        std::vector<Row> rows{{h - hazeEnd, {0, 0, 0, 0}}, {h - hazeFull, {low[0], low[1], low[2], 1}}};
        for (int i = 0; i <= 12; i++) {
            const double t = i / 12.0;
            const float k = float((1 - t) * (1 - t));
            rows.push_back({h + t * blend, {top[0] + (low[0] - top[0]) * k, top[1] + (low[1] - top[1]) * k, top[2] + (low[2] - top[2]) * k, 1}});
        }
        if (h + blend < 1) rows.push_back({1, {top[0], top[1], top[2], 1}});
        v.clear();
        auto at = [&](float x, const Row& r) { v.push_back({x, float(r.y), 1, 1, r.c[0], r.c[1], r.c[2], r.c[3]}); };
        for (size_t i = 0; i + 1 < rows.size(); i++) {
            const Row &a = rows[i], &b = rows[i + 1];
            if (b.y <= -1 || a.y >= 1) continue;
            at(-1, a); at(1, a); at(-1, b); at(1, a); at(1, b); at(-1, b);
        }
        draw(false);
    }
};

template <typename T, typename A>
std::vector<T> copy(JNIEnv* env, A arr, void (JNIEnv::*get)(A, jsize, jsize, T*)) {
    std::vector<T> out;
    if (!arr) return out;
    out.resize(size_t(env->GetArrayLength(arr)));
    if (!out.empty()) (env->*get)(arr, 0, jsize(out.size()), out.data());
    return out;
}

} // namespace

extern "C" JNIEXPORT jlong JNICALL Java_com_allduf_trailmap_NativeAirCable_host(JNIEnv*, jclass) {
    // MapLibre's CustomLayer takes this pointer and owns the host from then on (it frees it with the layer).
    return reinterpret_cast<jlong>(static_cast<mln::style::CustomLayerHost*>(new Host()));
}

extern "C" JNIEXPORT jlong JNICALL Java_com_allduf_trailmap_NativeAirCable_sky(JNIEnv*, jclass) {
    return reinterpret_cast<jlong>(static_cast<mln::style::CustomLayerHost*>(new Sky()));
}

extern "C" JNIEXPORT void JNICALL Java_com_allduf_trailmap_NativeAirCable_set(JNIEnv* env, jclass, jintArray starts, jintArray towerStarts,
                                                                              jintArray chairStarts, jfloatArray colours,
                                                                              jdoubleArray cable, jdoubleArray towers, jdoubleArray chairs) {
    auto d = std::make_shared<Lifts>();
    d->starts = copy<jint>(env, starts, &JNIEnv::GetIntArrayRegion);
    d->towerStarts = copy<jint>(env, towerStarts, &JNIEnv::GetIntArrayRegion);
    d->chairStarts = copy<jint>(env, chairStarts, &JNIEnv::GetIntArrayRegion);
    d->colours = copy<jfloat>(env, colours, &JNIEnv::GetFloatArrayRegion);
    d->cable = copy<jdouble>(env, cable, &JNIEnv::GetDoubleArrayRegion);
    d->towers = copy<jdouble>(env, towers, &JNIEnv::GetDoubleArrayRegion);
    d->chairs = copy<jdouble>(env, chairs, &JNIEnv::GetDoubleArrayRegion);
    // a lift whose numbers don't add up is left out rather than read past its end
    const size_t lifts = d->starts.empty() ? 0 : d->starts.size() - 1;
    bool ok = d->colours.size() >= lifts * 4 && d->cable.size() % 4 == 0 && d->towers.size() % 4 == 0 && d->chairs.size() % 5 == 0;
    auto fits = [&](const std::vector<int>& at, size_t numbers, size_t each) {
        if (at.size() != lifts + 1) return false;
        for (size_t i = 0; i < lifts; i++) if (at[i] < 0 || at[i] > at[i + 1] || size_t(at[i + 1]) * each > numbers) return false;
        return true;
    };
    ok = ok && lifts > 0 && fits(d->starts, d->cable.size(), 4) && fits(d->towerStarts, d->towers.size(), 4) && fits(d->chairStarts, d->chairs.size(), 5);
    std::lock_guard<std::mutex> l(lock);
    now = ok ? std::shared_ptr<const Lifts>(d) : nullptr;
}
