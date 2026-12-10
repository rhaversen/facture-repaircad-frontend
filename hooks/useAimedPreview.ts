"use client";

import { useEffect, useState, type RefObject } from "react";

import { headingFor, inRect, type Point } from "@/lib/aim";

/** How long a pointer must rest on another row, while still heading for the
    target, before that row takes over the preview. */
const REST_MS = 300;

/*
  The row a mouse previews in a list of rows (elements carrying
  `data-param`), with hover intent toward a target area (the viewport): the
  previewed row stays while the pointer moves inside the triangle from its
  last position to the target's facing edge, so crossing other rows on the
  way does not preview them. Every move inside redraws the triangle from the
  new position; leaving it hands the preview to the row under the pointer.
  Inside the target the preview stays. Leaving the rows for anywhere but a
  gap between them ends it (null). Touch and pen never preview.
*/
export function useAimedPreview(
  list: RefObject<HTMLElement | null>,
  target: RefObject<HTMLElement | null>,
): string | null {
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    let shown: string | null = null;
    let last: Point | null = null;
    let rest: ReturnType<typeof setTimeout> | undefined;
    const show = (name: string | null) => {
      shown = name;
      setPreview(name);
    };

    function onMove(event: PointerEvent) {
      if (event.pointerType !== "mouse") return;
      const at = { x: event.clientX, y: event.clientY };
      const from = last;
      last = at;
      clearTimeout(rest);
      const node = event.target instanceof Element ? event.target : null;
      const rowElement = node?.closest<HTMLElement>("[data-param]");
      const row = rowElement && list.current?.contains(rowElement) ? (rowElement.dataset.param ?? null) : null;
      const area = target.current?.getBoundingClientRect();

      if (shown !== null && area !== undefined) {
        if (inRect(at, area)) return;
        if (from !== null && !inRect(from, area) && headingFor(area, from, at)) {
          // On the way; a pointer that comes to rest on another row picks it.
          if (row !== null && row !== shown) rest = setTimeout(() => show(row), REST_MS);
          return;
        }
      }
      if (row !== null) show(row);
      else if (!(node !== null && list.current?.contains(node))) show(null);
    }

    // The pointer left the page.
    function onOut(event: PointerEvent) {
      if (event.relatedTarget !== null) return;
      clearTimeout(rest);
      last = null;
      show(null);
    }

    window.addEventListener("pointermove", onMove);
    document.addEventListener("pointerout", onOut);
    return () => {
      clearTimeout(rest);
      window.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerout", onOut);
    };
  }, [list, target]);

  return preview;
}
