import { useEffect, useRef, useState } from "react";

type Mark = { x: number; y: number; at: number; radius: number };
const fadeDuration = 5000;

export function HeroDye({ label, lang }: { label: string; lang: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [usable, setUsable] = useState(true);

  useEffect(() => {
    const surface = canvas.current;
    const primary = surface ? getComputedStyle(surface).getPropertyValue("--primary").trim() : "";
    const channels = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(primary);
    const context = surface?.getContext("2d", { willReadFrequently: true });
    if (!surface || !context || !channels) {
      const frame = requestAnimationFrame(() => setUsable(false));
      return () => cancelAnimationFrame(frame);
    }

    const rgb = channels.slice(1).map((channel) => Number.parseInt(channel, 16)).join(", ");
    const core = `rgba(${rgb}, 0.68)`;
    const middle = `rgba(${rgb}, 0.38)`;
    const edge = `rgba(${rgb}, 0)`;
    const marks: Mark[] = [];
    let frame = 0;
    let width = 0;
    let height = 0;

    function paint(now: number) {
      if (!context) return;
      frame = 0;
      while (marks[0] && now - marks[0].at >= fadeDuration) marks.shift();
      context.clearRect(0, 0, width, height);
      for (const { x, y, at, radius } of marks) {
        const opacity = Math.max(0, 1 - (now - at) / fadeDuration);
        const pigment = context.createRadialGradient(x, y, 0, x, y, radius);
        pigment.addColorStop(0, core);
        pigment.addColorStop(0.5, middle);
        pigment.addColorStop(1, edge);
        context.globalAlpha = opacity * (0.45 + 0.55 * opacity);
        context.fillStyle = pigment;
        context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
      if (marks.length) frame = requestAnimationFrame(paint);
    }

    function resize() {
      if (!surface || !context) return;
      const box = surface.getBoundingClientRect();
      if (box.width === width && box.height === height) return;
      const scale = Math.min(window.devicePixelRatio || 1, 1.5);
      width = box.width;
      height = box.height;
      surface.width = Math.round(width * scale);
      surface.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);
      marks.length = 0;
    }

    function dab(event: PointerEvent) {
      if (!surface || (event.pointerType === "touch" && event.type === "pointermove" && event.buttons === 0)) return;
      const { left, top } = surface.getBoundingClientRect();
      const x = event.clientX - left;
      const y = event.clientY - top;
      const previous = marks.at(-1);
      const now = performance.now();
      if (previous && now - previous.at < 70 && Math.hypot(x - previous.x, y - previous.y) < 5) return;
      const radius = Math.max(30, Math.min(62, width * 0.08));
      marks.push({ x, y, at: now, radius });
      if (marks.length > 48) marks.shift();
      if (!frame) frame = requestAnimationFrame(paint);
    }

    function loseCanvas() {
      setUsable(false);
    }

    const observer = new ResizeObserver(resize);
    resize();
    observer.observe(surface);
    surface.addEventListener("pointermove", dab);
    surface.addEventListener("pointerdown", dab);
    surface.addEventListener("contextlost", loseCanvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      surface.removeEventListener("pointermove", dab);
      surface.removeEventListener("pointerdown", dab);
      surface.removeEventListener("contextlost", loseCanvas);
    };
  }, []);

  return usable ? <canvas ref={canvas} className="fx-dye" role="img" aria-label={label} lang={lang} /> : null;
}
