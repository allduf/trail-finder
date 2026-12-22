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

class Host final : public mln::style::CustomLayerHost {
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
        const double cw = std::max(1.4, std::min(3.2, 1.4 + (zoom - 12) * 0.45)), tw = cw + 0.8;
        const float dark[4] = {0.18f, 0.21f, 0.24f, 1};
        // The ground under a point has come: its height as the map draws it now is near the lift's own ground. Until then
        // the ground there is empty or at sea level, and the lift would stand in the sky (alex's iPhone, 2026-12-22 8:54 AM).
        auto ground = [&](double x, double y, double asl) {
            if (flat || !p.terrain || !p.terrainElevation || asl < 100) return true;
            const double e = p.terrainElevation(p.terrain, std::atan(std::sinh(M_PI * (1 - 2 * y))) * 180 / M_PI, x * 360 - 180);
            return e > asl * 0.5;   // false for "not a number" too
        };
        const size_t lifts = d->starts.size() - 1;
        bool all = true;
        for (size_t i = 0; i < lifts; i++) {
            const int a = d->starts[i], b = d->starts[i + 1] - 1;
            bool there = b >= a;
            for (int k : {a, (a + b) / 2, b}) {
                if (!there) break;
                const double* q = &d->cable[size_t(k) * 4];
                there = ground(q[0], q[1], q[2] - q[3]);
            }
            if (!there) { all = false; continue; }
            const float* c = &d->colours[i * 4];
            std::array<double, 4> prev{};
            for (int k = d->starts[i]; k < d->starts[i + 1]; k++) {
                const double* q = &d->cable[size_t(k) * 4];
                const auto cur = clip(q[0], q[1], q[2], q[3]);
                if (k > d->starts[i]) seg(prev, cur, cw, c);
                prev = cur;
            }
        }
        for (size_t k = 0; k + 3 < d->towers.size(); k += 4) {
            const double* t = &d->towers[k];
            if (!all && !ground(t[0], t[1], t[2])) continue;
            seg(clip(t[0], t[1], t[2], 0), clip(t[0], t[1], t[3], t[3] - t[2]), tw, dark);
        }
        if (zoom >= 14) {
            // each chair or cabin: a short hanger from the cable, then the seat or the cabin under it
            for (size_t k = 0; k + 5 <= d->chairs.size(); k += 5) {
                const double* s = &d->chairs[k];
                if (!all && !ground(s[0], s[1], s[2] - s[3])) continue;
                const bool cabin = s[4] > 0.5;
                const double hang = cabin ? 1.5 : 1.8, body = cabin ? 2.6 : 1.4;
                const double bw = std::max(2.0, std::min(6.0, (cabin ? 2.6 : 1.8) * std::pow(2.0, zoom - 15)));
                const auto top = clip(s[0], s[1], s[2], s[3]), mid = clip(s[0], s[1], s[2] - hang, s[3] - hang),
                           bot = clip(s[0], s[1], s[2] - hang - body, s[3] - hang - body);
                seg(top, mid, 0.6, dark);
                seg(mid, bot, bw, dark);
            }
        }
        if (v.empty()) return;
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
    std::vector<Vertex> v;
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

extern "C" JNIEXPORT void JNICALL Java_com_allduf_trailmap_NativeAirCable_set(JNIEnv* env, jclass, jintArray starts, jfloatArray colours,
                                                                              jdoubleArray cable, jdoubleArray towers, jdoubleArray chairs) {
    auto d = std::make_shared<Lifts>();
    d->starts = copy<jint>(env, starts, &JNIEnv::GetIntArrayRegion);
    d->colours = copy<jfloat>(env, colours, &JNIEnv::GetFloatArrayRegion);
    d->cable = copy<jdouble>(env, cable, &JNIEnv::GetDoubleArrayRegion);
    d->towers = copy<jdouble>(env, towers, &JNIEnv::GetDoubleArrayRegion);
    d->chairs = copy<jdouble>(env, chairs, &JNIEnv::GetDoubleArrayRegion);
    // a lift whose numbers don't add up is left out rather than read past its end
    const size_t lifts = d->starts.empty() ? 0 : d->starts.size() - 1;
    bool ok = d->colours.size() >= lifts * 4 && d->cable.size() % 4 == 0 && d->towers.size() % 4 == 0 && d->chairs.size() % 5 == 0;
    for (size_t i = 0; ok && i < lifts; i++) ok = d->starts[i] >= 0 && d->starts[i] <= d->starts[i + 1] && size_t(d->starts[i + 1]) * 4 <= d->cable.size();
    std::lock_guard<std::mutex> l(lock);
    now = ok && lifts > 0 ? std::shared_ptr<const Lifts>(d) : nullptr;
}
