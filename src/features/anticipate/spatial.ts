import type { Point, Scenario } from "../../types";
export function segmentDistance(p: Point, a: Point, b: Point) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1],
    t = Math.max(
      0,
      Math.min(
        1,
        ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1),
      ),
    );
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}
function cross(a: Point, b: Point, c: Point) {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}
export function segmentsDistance(a: Point, b: Point, c: Point, d: Point) {
  if (
    Math.max(a[0], b[0]) >= Math.min(c[0], d[0]) &&
    Math.max(c[0], d[0]) >= Math.min(a[0], b[0]) &&
    Math.max(a[1], b[1]) >= Math.min(c[1], d[1]) &&
    Math.max(c[1], d[1]) >= Math.min(a[1], b[1]) &&
    cross(a, b, c) * cross(a, b, d) <= 0 &&
    cross(c, d, a) * cross(c, d, b) <= 0
  )
    return 0;
  return Math.min(
    segmentDistance(a, c, d),
    segmentDistance(b, c, d),
    segmentDistance(c, a, b),
    segmentDistance(d, a, b),
  );
}
export const floodWidth = (severity: number) =>
  severity === 0 ? 0 : 12 + severity * 1.1;
export function exposure(s: Scenario, severity: number) {
  if (severity <= 0) return [];
  return s.roads
    .filter((r) => {
      const a = s.nodes.find((n) => n.id === r.from)!.xy,
        b = s.nodes.find((n) => n.id === r.to)!.xy;
      return s.river
        .slice(1)
        .some(
          (d, i) =>
            segmentsDistance(a, b, s.river[i], d) <= floodWidth(severity),
        );
    })
    .map((r) => r.id);
}
