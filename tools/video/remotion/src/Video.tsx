// Video maker, editing step: draws one frame of the video from plan.json. The film frames, real footage and fly-over
// frames are still pictures; this lays captions, rings (what the voice names), the tapping finger and the end card
// over them, and plays the soundtrack. The look matches the app: Inter, dark green cards, lime marks.
import React, { useEffect, useState } from "react";
import { AbsoluteFill, Audio, Img, continueRender, delayRender, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";

type Shot = { src: string; from: number; dur: number; fadeIn: number };
type Tap = { x: number; y: number; from: number };
type Ring = { from: number; to: number; rect?: number[]; dot?: number[] };
type Cap = { from: number; to: number; title: string; sub?: string | null };
type End = { from: number; dur: number; title?: string; sub?: string; small?: string; sources: string[]; icon: string } | null;
export type Plan = { width: number; height: number; fps: number; durationInFrames: number; shots: Shot[]; taps: Tap[]; rings: Ring[]; caps: Cap[]; end: End; audio: string | null };

const LIME = "#c6f26b", DARK = "rgba(14,24,19,0.9)";
const FONT = "Inter, system-ui, sans-serif";

function useFonts() {   // the app's own Inter (vendor/fonts-5.3.0), copied next to the plan
  const [handle] = useState(() => delayRender("fonts"));
  useEffect(() => {
    const faces = ["inter-latin-wght-normal.woff2", "inter-latin-ext-wght-normal.woff2"].map((f) => new FontFace("Inter", `url(${staticFile("fonts/" + f)})`, { weight: "100 900" }));
    Promise.all(faces.map((f) => f.load().then((x) => document.fonts.add(x)))).catch(() => null).then(() => continueRender(handle));
  }, [handle]);
}

const fadeOut = (frame: number, to: number, n: number) => interpolate(frame, [to - n, to], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });

function Pictures({ shots, frame }: { shots: Shot[]; frame: number }) {
  let lo = 0, hi = shots.length - 1;   // the shot showing now: the last one that started
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (shots[mid].from <= frame) lo = mid; else hi = mid - 1; }
  const cur = shots[lo], prev = lo > 0 ? shots[lo - 1] : null;
  if (!cur) return null;
  const a = cur.fadeIn > 0 ? interpolate(frame - cur.from, [0, cur.fadeIn], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }) : 1;
  const style = { position: "absolute" as const, width: "100%", height: "100%", objectFit: "cover" as const };
  return (
    <AbsoluteFill>
      {prev && a < 1 ? <Img src={staticFile(prev.src)} style={style} /> : null}
      <Img src={staticFile(cur.src)} style={{ ...style, opacity: a }} />
    </AbsoluteFill>
  );
}

function Caption({ c, frame, fps, k }: { c: Cap; frame: number; fps: number; k: number }) {
  if (frame < c.from || frame > c.to) return null;
  const s = spring({ frame: frame - c.from, fps, config: { damping: 16, stiffness: 140 } });
  const o = Math.min(s, fadeOut(frame, c.to, 12));
  return (
    <div style={{ position: "absolute", top: 200 * k, left: 0, right: 0, display: "flex", justifyContent: "center", opacity: o, transform: `translateY(${(1 - s) * -30 * k}px)` }}>
      <div style={{ background: DARK, borderRadius: 34 * k, padding: `${36 * k}px ${60 * k}px`, maxWidth: 780 * k, textAlign: "center", boxShadow: `0 ${12 * k}px ${40 * k}px rgba(0,0,0,0.45)` }}>
        <div style={{ fontFamily: FONT, fontWeight: 700, fontSize: 58 * k, lineHeight: 1.2, color: "#fff" }}>{c.title}</div>
        {c.sub ? <div style={{ fontFamily: FONT, fontWeight: 500, fontSize: 32 * k, lineHeight: 1.35, color: "#e1ebe4", marginTop: 14 * k }}>{c.sub}</div> : null}
      </div>
    </div>
  );
}

function RingMark({ r, frame, fps, k }: { r: Ring; frame: number; fps: number; k: number }) {
  if (frame < r.from || frame > r.to) return null;
  const s = spring({ frame: frame - r.from, fps, config: { damping: 12, stiffness: 160 } });
  const o = Math.min(Math.min(1, (frame - r.from) / 6), fadeOut(frame, r.to, 6));
  const scale = 1.25 - 0.25 * s, line = 6 * k;
  const base = { position: "absolute" as const, border: `${line}px solid ${LIME}`, boxShadow: `0 0 0 ${4 * k}px rgba(0,0,0,0.45), inset 0 0 0 ${3 * k}px rgba(0,0,0,0.25)`, opacity: o, transform: `scale(${scale})` };
  if (r.dot) {
    const [x, y, rad] = r.dot, R = rad + 8 * k;
    return <div style={{ ...base, left: x - R, top: y - R, width: 2 * R, height: 2 * R, borderRadius: "50%", boxSizing: "border-box" }} />;
  }
  const [x, y, w, h] = r.rect!, p = 18;
  return <div style={{ ...base, left: x - p, top: y - p, width: w + 2 * p, height: h + 2 * p, borderRadius: 26 * k, boxSizing: "border-box" }} />;
}

function Finger({ t, frame, k }: { t: Tap; frame: number; k: number }) {
  const f = frame - t.from;
  if (f < 0 || f > 42) return null;
  // lands (grows in) while the screen waits, then lifts and fades as the screen answers the tap
  const land = interpolate(f, [0, 14], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const lift = interpolate(f, [24, 42], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });
  const r = 30 * k * (0.7 + 0.3 * land + 0.3 * lift), a = Math.min(land, 1 - lift);
  return <div style={{ position: "absolute", left: t.x - r, top: t.y - r, width: 2 * r, height: 2 * r, borderRadius: "50%", background: `rgba(255,255,255,${0.5 * a})`, border: `${3 * k}px solid rgba(255,255,255,${0.95 * a})`, boxShadow: `0 ${8 * k}px ${16 * k}px rgba(0,0,0,${0.25 * a})`, boxSizing: "border-box" }} />;
}

function EndCard({ e, frame, fps, k }: { e: NonNullable<End>; frame: number; fps: number; k: number }) {
  const f = frame - e.from;
  if (f < 0) return null;
  const bg = interpolate(f, [0, 24], [0, 1], { extrapolateRight: "clamp" });
  const out = interpolate(f, [e.dur - 50, e.dur - 1], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" });   // to black at the very end
  const pop = (d: number) => { const s = spring({ frame: f - d, fps, config: { damping: 15, stiffness: 120 } }); return { opacity: s, transform: `translateY(${(1 - s) * 40 * k}px)` }; };
  const txt = (size: number, weight: number, color: string) => ({ fontFamily: FONT, fontSize: size * k, fontWeight: weight, color, textAlign: "center" as const, lineHeight: 1.3 });
  return (
    <AbsoluteFill style={{ background: `rgba(14,24,19,${bg})` }}>
      <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", gap: 24 * k, padding: `0 ${110 * k}px`, opacity: out }}>
        <Img src={staticFile(e.icon)} style={{ width: 260 * k, height: 260 * k, borderRadius: 58 * k, ...pop(6) }} />
        <div style={{ ...txt(104, 700, "#fff"), ...pop(12) }}>Trail Finder</div>
        {e.title ? <div style={{ ...txt(58, 700, LIME), ...pop(18) }}>{e.title}</div> : null}
        {e.sub ? <div style={{ ...txt(36, 500, "#e1e8e4"), ...pop(22) }}>{e.sub}</div> : null}
        <div style={{ ...txt(44, 700, "#fff"), marginTop: 40 * k, ...pop(28) }}>trailfinderapp.ca</div>
        {e.small ? <div style={{ ...txt(36, 700, "#fff"), border: `${3 * k}px solid ${LIME}`, borderRadius: 28 * k, padding: `${28 * k}px ${44 * k}px`, marginTop: 40 * k, ...pop(34) }}>{e.small}</div> : null}
      </AbsoluteFill>
      <div style={{ position: "absolute", bottom: 340 * k, left: 0, right: 0, opacity: Math.min(bg, out) }}>
        {e.sources.map((s) => <div key={s} style={txt(27, 400, "#a0aaa5")}>{s}</div>)}
      </div>
    </AbsoluteFill>
  );
}

export const Video: React.FC<Plan> = (p) => {
  useFonts();
  const frame = useCurrentFrame(); const { fps, width } = useVideoConfig(); const k = width / 1080;
  return (
    <AbsoluteFill style={{ background: "#0e1813" }}>
      <Pictures shots={p.shots} frame={frame} />
      {p.rings.map((r, i) => <RingMark key={i} r={r} frame={frame} fps={fps} k={k} />)}
      {p.taps.map((t, i) => <Finger key={i} t={t} frame={frame} k={k} />)}
      {p.caps.map((c, i) => <Caption key={i} c={c} frame={frame} fps={fps} k={k} />)}
      {p.end ? <EndCard e={p.end} frame={frame} fps={fps} k={k} /> : null}
      {p.audio ? <Audio src={staticFile(p.audio)} /> : null}
    </AbsoluteFill>
  );
};
