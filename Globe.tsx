import { useEffect, useRef } from "react";
import type { Topology, GeometryCollection } from "topojson-specification";
import atlas from "world-atlas/land-110m.json";
import { feature } from "topojson-client";

const tau = Math.PI * 2,
  rad = tau / 360;
function landTopology(
  data: typeof atlas,
): Topology<{ land: GeometryCollection }> {
  if (
    data.type !== "Topology" ||
    data.objects.land.type !== "GeometryCollection" ||
    data.transform.scale.length !== 2 ||
    data.transform.translate.length !== 2
  )
    throw Error("Invalid world atlas");
  return {
    type: "Topology",
    arcs: data.arcs,
    objects: { land: data.objects.land as GeometryCollection },
    transform: {
      scale: [data.transform.scale[0], data.transform.scale[1]],
      translate: [data.transform.translate[0], data.transform.translate[1]],
    },
  };
}
function surface() {
  const map = document.createElement("canvas");
  map.width = 1440;
  map.height = 720;
  const c = map.getContext("2d")!;
  const world = landTopology(atlas);
  const land = feature(world, world.objects.land).features[0].geometry;
  if (land.type !== "MultiPolygon") throw Error("Unexpected land geometry");
  for (const poly of land.coordinates) {
    c.beginPath();
    for (const ring of poly) {
      ring.forEach(([x, y], i) =>
        c[i ? "lineTo" : "moveTo"]((180 + x) * 4, (90 - y) * 4),
      );
      c.closePath();
    }
    c.fill("evenodd");
  }
  const mask = c.getImageData(0, 0, 1440, 720).data;
  const points = [];
  for (let lat = -15; lat < 90; lat += 0.84) {
    const h = Math.cos(lat * rad);
    for (let lon = -180; lon < 180; lon += 0.84 / h) {
      const land =
        mask[
          4 *
            (Math.floor((90 - lat) * 4) * 1440 + Math.floor((lon + 180) * 4)) +
            3
        ];
      points.push([
        h * Math.sin(lon * rad),
        Math.sin(lat * rad),
        h * Math.cos(lon * rad),
        land ? 1 : 0,
        Math.random(),
      ]);
    }
  }
  return points;
}
export default function Globe() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current!,
      c = canvas.getContext("2d")!,
      points = surface();
    const stars = Array.from({ length: 460 }, () => [
      Math.random(),
      Math.random(),
      Math.random() ** 5,
    ]);
    let frame = 0,
      last = -100,
      w = 0,
      h = 0,
      r = 0,
      cy = 0;
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    function resize() {
      w = canvas.clientWidth;
      h = canvas.clientHeight;
      const d = Math.min(devicePixelRatio, 2);
      canvas.width = w * d;
      canvas.height = h * d;
      c.scale(d, d);
      r = Math.max(w * 0.405, h * 0.49);
      cy = h * 0.636 + r;
      draw(0);
    }
    function glow(x: number, y: number, size: number, color: string) {
      const g = c.createRadialGradient(x, y, 0, x, y, size);
      g.addColorStop(0, color);
      g.addColorStop(1, "transparent");
      c.fillStyle = g;
      c.fillRect(x - size, y - size, size * 2, size * 2);
    }
    function draw(t: number) {
      c.clearRect(0, 0, w, h);
      c.save();
      c.translate(w / 2, cy);
      for (const [x, y, s] of stars) {
        const yy = (0.32 + y * 0.69) * h - cy,
          xx = (x - 0.5) * w;
        glow(
          xx,
          yy,
          1.7 + 9 * s,
          "rgba(195,234,255," + (0.15 + 0.55 * s) * y + ")",
        );
      }
      c.globalCompositeOperation = "lighter";
      glow(0, -r * 0.84, r * 0.63, "#59cd595e");
      c.beginPath();
      c.arc(0, 0, r, 0, tau);
      c.shadowBlur = 28;
      c.shadowColor = "#53ffe2";
      c.strokeStyle = "#85fbff99";
      c.lineWidth = 2;
      c.stroke();
      c.shadowBlur = 0;
      c.save();
      c.clip();
      const g = c.createRadialGradient(0, 0, r * 0.32, 0, 0, r);
      for (const [p, color] of [
        [0, "#061720"],
        [0.68, "#07312c"],
        [0.92, "#10554d"],
        [0.991, "#277579"],
        [1, "#87edff"],
      ] as const)
        g.addColorStop(p, color);
      c.globalCompositeOperation = "source-over";
      c.fillStyle = g;
      c.fillRect(-r, -r, r * 2, r * 2);
      c.globalCompositeOperation = "lighter";
      glow(-r * 0.1, -r * 0.88, r * 0.55, "#77b82572");
      glow(r * 0.33, -r * 0.5, r * 0.27, "#38e1df44");
      glow(-r * 0.24, -r * 0.45, r * 0.34, "#f5c94c40");
      const angle = (78 + t * 0.001) * rad,
        co = Math.cos(angle),
        si = Math.sin(angle);
      for (const [x, y, z, land, l] of points) {
        const front = z * co + x * si,
          depth = front * 0.9063 - y * 0.4226,
          py = -(y * 0.9063 + front * 0.4226) * r;
        if (depth < 0 || py + cy > h + 3) continue;
        const px = (x * co - z * si) * r,
          size =
            Math.max(0.75, r * 0.002) * (land ? 1.25 : 0.72) * (0.72 + l * 0.6);
        c.fillStyle = land ? "#80ecfd" : "#74e3c5";
        c.globalAlpha = (land ? 0.37 : 0.12) + l * (land ? 0.49 : 0.28);
        c.beginPath();
        c.arc(px, py, size, 0, tau);
        c.fill();
      }
      c.globalAlpha = 1;
      c.restore();
      c.scale(r, r);
      for (const [y, rx, tilt] of [
        [-0.87, 0.68, -0.08],
        [-0.55, 1.14, -0.19],
        [-0.44, 1.2, 0.15],
      ]) {
        c.beginPath();
        c.ellipse(0, y, rx, 0.105, tilt, -0.65, Math.PI + 0.65);
        c.lineWidth = 0.002;
        c.setLineDash([0.002, 0.01]);
        c.strokeStyle = "#a3e2d565";
        c.lineDashOffset = -t * 0.00002;
        c.stroke();
      }
      c.setLineDash([]);
      for (const [x, y, u, v, bend] of [
        [-0.68, -0.64, -0.26, -0.81, 0.32],
        [-0.26, -0.81, 0.06, -0.65, 0.17],
        [0.06, -0.65, 0.52, -0.76, 0.36],
        [0.52, -0.76, 0.79, -0.48, 0.22],
        [-0.49, -0.46, 0.06, -0.65, 0.21],
        [0.06, -0.65, 0.19, -0.89, 0.09],
      ]) {
        const mid = (y + v) / 2 - bend;
        c.beginPath();
        c.moveTo(x, y);
        c.quadraticCurveTo((x + u) / 2, mid, u, v);
        c.lineWidth = 0.0017;
        c.strokeStyle = "#bcfbe7b0";
        c.stroke();
        const f = (t / 3800 + u + 1) % 1;
        glow(
          x + (u - x) * f,
          (1 - f) ** 2 * y + 2 * f * (1 - f) * mid + f * f * v,
          0.014,
          "#ffffff",
        );
        glow(x, y, 0.067, "#55ffd7");
        glow(x, y, 0.02, "white");
        c.beginPath();
        c.arc(x, y, 0.007, 0, tau);
        c.fillStyle = "#ffeab3";
        c.fill();
      }
      c.restore();
    }
    function tick(t: number) {
      if (t - last > 44) {
        draw(t);
        last = t;
      }
      frame = requestAnimationFrame(tick);
    }
    resize();
    if (!still) frame = requestAnimationFrame(tick);
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
    };
  }, []);
  return <canvas ref={ref} aria-hidden="true" />;
}
