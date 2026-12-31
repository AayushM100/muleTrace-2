import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";

type View = { x: number; y: number; zoom: number };
const initial: View = { x: 0, y: 0, zoom: 1 };

// View coordinates are in the original SVG's units. Keep a portion of the
// diagram in reach even when the pointer leaves the panel during a drag.
function bounded(view: View, width: number, height: number) {
  const limit = (origin: number, size: number) =>
    Math.max(
      (-0.8 * size) / view.zoom,
      Math.min(size - (0.2 * size) / view.zoom, origin),
    );
  return { ...view, x: limit(view.x, width), y: limit(view.y, height) };
}

export function useGraphViewport(width: number, height: number) {
  const shell = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const canvas = useRef<SVGSVGElement>(null);
  const pan = useRef<{
    pointer: number;
    start: View;
    scale: number;
    x: number;
    y: number;
  } | null>(null);
  const [view, setView] = useState(initial);
  const [expanded, setExpanded] = useState(false);
  const [fallback, setFallback] = useState(false);
  useLayoutEffect(() => {
    const change = () =>
      setExpanded(document.fullscreenElement === shell.current);
    document.addEventListener("fullscreenchange", change);
    return () => document.removeEventListener("fullscreenchange", change);
  }, []);
  useLayoutEffect(() => {
    if (!fallback) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFallback(false);
    };
    document.addEventListener("keydown", close);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", close);
      document.body.style.overflow = previous;
    };
  }, [fallback]);
  async function toggle() {
    if (fallback) {
      setFallback(false);
      return;
    }
    if (document.fullscreenElement === shell.current) {
      await document.exitFullscreen();
      return;
    }
    try {
      await shell.current!.requestFullscreen();
    } catch {
      setFallback(true);
    }
  }

  // Measure the unzoomed canvas independently of scroll and letterboxing.
  // A fixed SVG frame prevents wheel input from moving the page layout.
  function zoomBy(amount: number, point?: { x: number; y: number }) {
    const rect = canvas.current!.getBoundingClientRect(),
      panel = viewport.current!.getBoundingClientRect();
    const scale = Math.min(rect.width / width, rect.height / height);
    if (!scale) return;
    const ax =
      width / 2 +
      ((point?.x ?? panel.left + panel.width / 2) -
        rect.left -
        rect.width / 2) /
        scale;
    const ay =
      height / 2 +
      ((point?.y ?? panel.top + panel.height / 2) -
        rect.top -
        rect.height / 2) /
        scale;
    setView((prev) => {
      const zoom = Math.min(3, Math.max(0.5, prev.zoom + amount));
      const shift = 1 / prev.zoom - 1 / zoom;
      return bounded(
        { x: prev.x + ax * shift, y: prev.y + ay * shift, zoom },
        width,
        height,
      );
    });
  }
  useLayoutEffect(() => {
    const el = viewport.current!;
    function wheel(e: WheelEvent) {
      if (!e.deltaY || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      if (pan.current || el.querySelector(".node:active")) return;
      const delta =
        e.deltaY *
        (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? el.clientHeight : 1);
      zoomBy(Math.max(-0.3, Math.min(0.3, -delta * 0.002)), {
        x: e.clientX,
        y: e.clientY,
      });
    }
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [width, height]);
  function start(e: PointerEvent<HTMLDivElement>) {
    if (
      e.button !== 0 ||
      !e.isPrimary ||
      (e.target as Element).closest(".node")
    )
      return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    if (
      e.clientX - rect.left >= el.clientWidth ||
      e.clientY - rect.top >= el.clientHeight
    )
      return;
    el.setPointerCapture(e.pointerId);
    pan.current = {
      pointer: e.pointerId,
      start: view,
      scale: canvas.current!.getScreenCTM()!.a,
      x: e.clientX,
      y: e.clientY,
    };
    el.classList.add("panning");
  }
  function move(e: PointerEvent<HTMLDivElement>) {
    const p = pan.current;
    if (!p || p.pointer !== e.pointerId) return;
    setView(
      bounded(
        {
          ...p.start,
          x: p.start.x - (e.clientX - p.x) / p.scale,
          y: p.start.y - (e.clientY - p.y) / p.scale,
        },
        width,
        height,
      ),
    );
  }
  function finish(e: PointerEvent<HTMLDivElement>) {
    if (pan.current?.pointer !== e.pointerId) return;
    pan.current = null;
    e.currentTarget.classList.remove("panning");
  }
  return {
    shell,
    viewport,
    canvas,
    fullscreen: expanded || fallback,
    toggle,
    zoomBy,
    reset: () => setView({ ...initial }),
    view,
    viewBox: [view.x, view.y, width / view.zoom, height / view.zoom].join(" "),
    background: {
      onPointerDown: start,
      onPointerMove: move,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
    },
  };
}
