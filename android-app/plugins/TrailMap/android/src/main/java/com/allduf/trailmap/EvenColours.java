package com.allduf.trailmap;

// The sums of EsriEven: the same as "engine" in even-photo.js (website) and EvenColours in EsriEven.swift (iPhone), with
// the same numbers: change all three together (scripts/photo-far/even.mjs). No Android in here, so it can be checked on
// any computer.
final class EvenColours {
    static final int C = 64, N = 3 * C, M = C + 2, BIG = 4, REACH = 14;
    static final double NEAR = 1.25, BROAD = 6.25;
    static final float KEEP = 0.75f;
    private static final float[] K1 = kernel(NEAR, 3), K2 = kernel(BROAD, REACH);

    private static float[] kernel(double sd, int r) {
        double[] k = new double[2 * r + 1];
        double s = 0;
        for (int i = 0; i < k.length; i++) s += k[i] = Math.exp(-(i - r) * (double) (i - r) / (2 * sd * sd));
        float[] o = new float[k.length];
        for (int i = 0; i < k.length; i++) o[i] = (float) (k[i] / s);
        return o;
    }
    // Blurs a grid of n x n with ch numbers a cell, for the cells from..to only (both ways), edges repeated.
    private static float[] blur(float[] a, int n, int ch, float[] k, int from, int to) {
        int r = (k.length - 1) / 2, w = to - from;
        float[] t = new float[n * w * ch], o = new float[n * n * ch];
        for (int y = 0; y < n; y++) for (int x = from; x < to; x++) for (int c = 0; c < ch; c++) {
            float s = 0;
            for (int i = -r; i <= r; i++) s += k[i + r] * a[(y * n + Math.max(0, Math.min(n - 1, x + i))) * ch + c];
            t[(y * w + x - from) * ch + c] = s;
        }
        for (int y = from; y < to; y++) for (int x = from; x < to; x++) for (int c = 0; c < ch; c++) {
            float s = 0;
            for (int i = -r; i <= r; i++) s += k[i + r] * t[(Math.max(0, Math.min(n - 1, y + i)) * w + x - from) * ch + c];
            o[(y * n + x) * ch + c] = s;
        }
        return o;
    }
    private static float lum(float[] a, int i) { return 0.3f * a[i] + 0.59f * a[i + 1] + 0.11f * a[i + 2]; }
    // Read in between the bigger cells.
    private static float broad(float[] l, int s, int x, int y, int c) {
        float u = (x + 0.5f) / BIG - 0.5f, v = (y + 0.5f) / BIG - 0.5f;
        int i = (int) Math.floor(u), j = (int) Math.floor(v), p = (j * s + i) * 4 + c;
        float a = u - i, b = v - j;
        return (l[p] * (1 - a) + l[p + 4] * a) * (1 - b) + (l[p + s * 4] * (1 - a) + l[p + s * 4 + 4] * a) * b;
    }
    // near: the 3 x 3 zoom-12 squares' average colours, far: the lifted zoomed-out photo's there (both N x N x 3). Returns
    // the middle square's difference with one cell more all round: M x M x 3.
    static float[] work(float[] near, float[] far) {
        float[] a = blur(near, N, 3, K1, 0, N), b = blur(far, N, 3, K1, 0, N), d = new float[N * N * 4], out = new float[M * M * 3];
        for (int i = 0, p = 0, q = 0; i < N * N; i++, p += 3, q += 4) {
            float land = 1 - Math.min(1, Math.max(0, (Math.max(lum(a, p), lum(b, p)) - 125) / 40));   // 0 on snow
            for (int c = 0; c < 3; c++) d[q + c] = (b[p + c] - a[p + c]) * land;
            d[q + 3] = land;
        }
        int s = N / BIG;
        float[] e = new float[s * s * 4];
        for (int y = 0; y < N; y++) for (int x = 0; x < N; x++) for (int c = 0, q = (y * N + x) * 4, j = (y / BIG * s + x / BIG) * 4; c < 4; c++) e[j + c] += d[q + c] / (BIG * BIG);
        float[] l = blur(e, s, 4, K2, C / BIG - 1, 2 * C / BIG + 1);
        for (int y = 0; y < M; y++) for (int x = 0; x < M; x++) {
            int X = x + C - 1, Y = y + C - 1, q = (Y * N + X) * 4, o = (y * M + x) * 3;
            float k = KEEP * d[q + 3] / (broad(l, s, X, Y, 3) + 1e-3f);
            for (int c = 0; c < 3; c++) out[o + c] = d[q + c] - k * broad(l, s, X, Y, c);
        }
        return out;
    }
    // A 256 x 256 picture's average colours (0xAARRGGBB) in cells of n x n pixels.
    static float[] cells(int[] px, int n) {
        int w = 256, m = w / n;
        float[] o = new float[m * m * 3];
        for (int y = 0; y < w; y++) for (int x = 0; x < w; x++) {
            int p = px[y * w + x], j = (y / n * m + x / n) * 3;
            o[j] += p >> 16 & 255; o[j + 1] += p >> 8 & 255; o[j + 2] += p & 255;
        }
        for (int i = 0; i < o.length; i++) o[i] /= n * n;
        return o;
    }
    // Puts C x C cells of one square (m cells wide, from its cell fx, fy) at place tx, ty of the 3 x 3.
    static void put(float[] to, int tx, int ty, float[] from, int m, int fx, int fy) {
        for (int y = 0; y < C; y++) System.arraycopy(from, ((y + fy) * m + fx) * 3, to, ((ty * C + y) * N + tx * C) * 3, C * 3);
    }
    // Adds the difference to the picture (w x h, 0xAARRGGBB) of tile z/x/y, in place.
    static void apply(int[] px, int w, int h, float[] d, int z, int x, int y) {
        int n = 1 << (z - 12);
        int[] at = new int[w];
        float[] part = new float[w];
        for (int i = 0; i < w; i++) {
            float u = ((x & (n - 1)) + (i + 0.5f) / w) * C / n + 0.5f;
            at[i] = Math.min(M - 2, (int) u); part[i] = u - at[i];
        }
        for (int j = 0; j < h; j++) {
            float v = ((y & (n - 1)) + (j + 0.5f) / h) * C / n + 0.5f;
            int r = Math.min(M - 2, (int) v);
            float b = v - r;
            for (int i = 0; i < w; i++) {
                int p = px[j * w + i], q = (r * M + at[i]) * 3, o = p & 0xff000000;
                float a = part[i];
                for (int c = 0; c < 3; c++, q++) {
                    float add = (d[q] * (1 - a) + d[q + 3] * a) * (1 - b) + (d[q + M * 3] * (1 - a) + d[q + M * 3 + 3] * a) * b;
                    int s = 16 - 8 * c, f = Math.round((p >> s & 255) + add);
                    o |= (f < 0 ? 0 : f > 255 ? 255 : f) << s;
                }
                px[j * w + i] = o;
            }
        }
    }
}
