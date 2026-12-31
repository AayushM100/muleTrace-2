import { useLayoutEffect, useRef, useState, type PointerEvent } from "react";

type Size = { width: number; height: number };
type View = { x: number; y: number; zoom: number; frame?: Size };
const initial: View = { x: 0, y: 0, zoom: 1 };

// View coordinates are in the original SVG's units. Keep a portion of the
// diagram in reach even when the pointer leaves the panel during a drag.
function bounded(view: View, width: number, height: number) {
  const limit = (origin: number, size: number, span: number) =>
    Math.max(
      (-0.8 * span) / view.zoom,
      Math.min(size - (0.2 * span) / view.zoom, origin),
    );
  return {
    ...view,
    x: limit(view.x, width, view.frame?.width ?? width),
    y: limit(view.y, height, view.frame?.height ?? height),
  };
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

  // Measure in graph coordinates, independent of the current pan and zoom.
  // The SVG's default centered aspect fit also handles fullscreen and resize.
  const frameWidth = view.frame?.width ?? width;
  const frameHeight = view.frame?.height ?? height;
  function fit() {
    const bounds = canvas.current!.getBBox();
    if (!bounds.width || !bounds.height) return;
    const padding = Math.max(12, Math.min(bounds.width, bounds.height) * 0.035);
    setView({
      x: bounds.x - padding,
      y: bounds.y - padding,
      zoom: 1,
      frame: {
        width: bounds.width + padding * 2,
        height: bounds.height + padding * 2,
      },
    });
  }

  useLayoutEffect(() => {
    if (!view.frame || expanded || fallback) return;
    // A tall panel can fit its graph but still extend below the browser window.
    const panel = viewport.current!;
    const graph = panel.parentElement!;
    const target = graph.clientHeight <= window.innerHeight ? graph : panel;
    target.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [view.frame, expanded, fallback]);

  // Measure the unzoomed canvas independently of scroll and letterboxing.
  // A fixed SVG frame prevents wheel input from moving the page layout.
  function zoomBy(amount: number, point?: { x: number; y: number }) {
    const rect = canvas.current!.getBoundingClientRect(),
      panel = viewport.current!.getBoundingClientRect();
    const scale = Math.min(rect.width / frameWidth, rect.height / frameHeight);
    if (!scale) return;
    const ax =
      frameWidth / 2 +
      ((point?.x ?? panel.left + panel.width / 2) -
        rect.left -
        rect.width / 2) /
        scale;
    const ay =
      frameHeight / 2 +
      ((point?.y ?? panel.top + panel.height / 2) -
        rect.top -
        rect.height / 2) /
        scale;
    setView((prev) => {
      const zoom = Math.min(3, Math.max(0.5, prev.zoom + amount));
      const shift = 1 / prev.zoom - 1 / zoom;
      return bounded(
        { ...prev, x: prev.x + ax * shift, y: prev.y + ay * shift, zoom },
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
  }, [width, height, frameWidth, frameHeight]);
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
    fit,
    reset: () => setView({ ...initial }),
    view,
    viewBox: [
      view.x,
      view.y,
      frameWidth / view.zoom,
      frameHeight / view.zoom,
    ].join(" "),
    background: {
      onPointerDown: start,
      onPointerMove: move,
      onPointerUp: finish,
      onPointerCancel: finish,
      onLostPointerCapture: finish,
    },
  };
}
