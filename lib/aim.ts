/*
  Hover intent toward a target area, the way good menus tell a pointer
  heading for a submenu from one browsing the items: the triangle between
  the pointer's last position and the target's facing edge. A pointer that
  stays inside it is still on its way; one that leaves it has changed course.
*/

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const inRect = (p: Point, r: Rect) => p.x >= r.left && p.x <= r.right && p.y >= r.top && p.y <= r.bottom;

/** The two corners of the target's edge that faces the point: its side edge
    when the point is beside it, else its top or bottom edge. */
export function facingEdge(target: Rect, p: Point): [Point, Point] {
  if (p.x >= target.right) return [{ x: target.right, y: target.top }, { x: target.right, y: target.bottom }];
  if (p.x <= target.left) return [{ x: target.left, y: target.top }, { x: target.left, y: target.bottom }];
  if (p.y >= target.bottom) return [{ x: target.left, y: target.bottom }, { x: target.right, y: target.bottom }];
  return [{ x: target.left, y: target.top }, { x: target.right, y: target.top }];
}

const cross = (o: Point, a: Point, b: Point) => (a.x - o.x) * (b.y - o.y) - (a.y - o.y) * (b.x - o.x);

/** Whether p lies in the triangle a, b, c (its edges included). */
export function inTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const d1 = cross(a, b, p);
  const d2 = cross(b, c, p);
  const d3 = cross(c, a, p);
  const negative = d1 < 0 || d2 < 0 || d3 < 0;
  const positive = d1 > 0 || d2 > 0 || d3 > 0;
  return !(negative && positive);
}

/** Whether a pointer that moved from `from` to `to` is still heading for
    the target: `to` lies in the triangle from `from` to the target's edge
    facing `from`. */
export function headingFor(target: Rect, from: Point, to: Point): boolean {
  const [b, c] = facingEdge(target, from);
  return inTriangle(to, from, b, c);
}
