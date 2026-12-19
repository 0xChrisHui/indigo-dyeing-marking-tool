import { useEffect, useRef, useState } from "react";
import { makeDyeSprites, smoothstep, spriteReach, spriteSize, type Tint } from "./dye-sprites";

type Stamp = { x: number; y: number; at: number; radius: number; weight: number; spread: number; cos: number; sin: number; variant: number };
type Stroke = { x: number; y: number; mx: number; my: number; time: number; wall: number; speed: number; radius: number; amp: number; moved: boolean; settled: boolean };
type Point = { x: number; y: number };

/** Every stamp is fully gone this long after it was laid. The locked acceptance needs a clean canvas within 8 s. */
const life = 5600;
const maxStamps = 520;
const settleDelay = 140;
const newStrokeGap = 260;
const longestSegment = 900;
const pixelBudget = 2_500_000;
const inkWeight = 0.42;

const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

export function HeroDye({ label, lang }: { label: string; lang: string }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [usable, setUsable] = useState(true);

  useEffect(() => {
    const surface = canvas.current;
    const primary = surface ? getComputedStyle(surface).getPropertyValue("--primary").trim() : "";
    const channels = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(primary);
    const context = surface?.getContext("2d");
    if (!surface || !context || !channels) {
      const frame = requestAnimationFrame(() => setUsable(false));
      return () => cancelAnimationFrame(frame);
    }

    const sprites = makeDyeSprites(channels.slice(1).map((channel) => Number.parseInt(channel, 16)) as unknown as Tint);
    const stamps: Stamp[] = [];
    let stroke: Stroke | undefined;
    let frame = 0;
    let width = 0;
    let height = 0;
    let scale = 1;
    let largest = 30;
    let stampCount = 0;

    function lay(x: number, y: number, now: number, radius: number, weight: number, spread: number) {
      const turn = Math.random() * Math.PI * 2;
      stamps.push({ x, y, at: now, radius, weight, spread, cos: Math.cos(turn), sin: Math.sin(turn), variant: stampCount++ % sprites.length });
      if (stamps.length > maxStamps) stamps.shift();
    }

    /** Stamps along a quadratic curve so strokes read as one continuous brush line. */
    function brush(from: Point, control: Point, to: Point, radii: [number, number], amps: [number, number], now: number) {
      const length = Math.hypot(control.x - from.x, control.y - from.y) + Math.hypot(to.x - control.x, to.y - control.y);
      const steps = clamp(Math.ceil(length / Math.max(Math.min(...radii) * 0.34, 7)), 1, 40);
      for (let step = 1; step <= steps; step++) {
        const t = step / steps;
        const rest = 1 - t;
        const amp = lerp(amps[0], amps[1], t);
        lay(
          rest * rest * from.x + 2 * rest * t * control.x + t * t * to.x,
          rest * rest * from.y + 2 * rest * t * control.y + t * t * to.y,
          now,
          lerp(radii[0], radii[1], t),
          inkWeight * amp,
          0.18 + 0.3 * amp * amp,
        );
      }
    }

    /** A pressed point of cloth: a small cluster that soaks in more than a passing stroke does. */
    function press(x: number, y: number, now: number, radius: number, weight: number) {
      for (let index = 0; index < 4; index++) {
        lay(
          x + (Math.random() - 0.5) * radius * 0.28,
          y + (Math.random() - 0.5) * radius * 0.28,
          now,
          radius * (0.9 + Math.random() * 0.2),
          weight,
          0.45,
        );
      }
    }

    function begin(x: number, y: number, time: number, now: number) {
      stroke = { x, y, mx: x, my: y, time, wall: now, speed: 0, radius: largest * 0.85, amp: 0.9, moved: false, settled: false };
      press(x, y, now, largest * 0.8, inkWeight * 0.7);
    }

    function sample(x: number, y: number, time: number, now: number) {
      if (!stroke || time - stroke.time > newStrokeGap || Math.hypot(x - stroke.x, y - stroke.y) > longestSegment) {
        begin(x, y, time, now);
        return;
      }
      const distance = Math.hypot(x - stroke.x, y - stroke.y);
      if (distance < 1.5) return;
      const speed = lerp(stroke.speed, distance / clamp(time - stroke.time, 4, 80), 0.4);
      const quick = clamp(speed / 1.8, 0, 1);
      const radius = lerp(stroke.radius, lerp(largest, largest * 0.4, quick), 0.5);
      const amp = lerp(stroke.amp, lerp(1, 0.38, quick), 0.5);
      const middle = { x: (stroke.x + x) / 2, y: (stroke.y + y) / 2 };
      brush({ x: stroke.mx, y: stroke.my }, stroke, middle, [stroke.radius, radius], [stroke.amp, amp], now);
      Object.assign(stroke, { x, y, mx: middle.x, my: middle.y, time, wall: now, speed, radius, amp, moved: true, settled: false });
    }

    /** When the pointer stops: finish the line under the cursor and let the ink bleed into a wider bloom. */
    function settle(now: number) {
      if (!stroke || stroke.settled || now - stroke.wall < settleDelay) return;
      stroke.settled = true;
      if (!stroke.moved) return;
      const end = { x: stroke.x, y: stroke.y };
      brush({ x: stroke.mx, y: stroke.my }, end, end, [stroke.radius, stroke.radius], [stroke.amp, stroke.amp], now);
      press(end.x, end.y, now, largest * 1.1, inkWeight * 0.6);
    }

    function paint(now: number) {
      frame = 0;
      if (!context || !surface) return;
      settle(now);
      let expired = 0;
      while (expired < stamps.length && now - (stamps[expired]?.at ?? now) >= life) expired++;
      stamps.splice(0, expired);

      context.setTransform(1, 0, 0, 1, 0, 0);
      context.globalAlpha = 1;
      context.globalCompositeOperation = "source-over";
      context.clearRect(0, 0, surface.width, surface.height);
      context.globalCompositeOperation = "multiply";
      for (const { x, y, at, radius, weight, spread, cos, sin, variant } of stamps) {
        const age = Math.max(0, now - at) / life;
        const fade = 1 - smoothstep(0.22, 1, age);
        const dry = smoothstep(0.3, 0.8, age);
        const size = radius * (1 + spread * (1 - (1 - age) ** 3)) * spriteReach * 2 / spriteSize * scale;
        const sprite = sprites[variant];
        if (!sprite) continue;
        context.setTransform(size * cos, size * sin, -size * sin, size * cos, x * scale, y * scale);
        if (dry < 1) {
          context.globalAlpha = weight * fade * (1 - dry);
          context.drawImage(sprite.wet, -spriteSize / 2, -spriteSize / 2);
        }
        if (dry > 0) {
          context.globalAlpha = weight * fade * dry;
          context.drawImage(sprite.dry, -spriteSize / 2, -spriteSize / 2);
        }
      }
      context.setTransform(1, 0, 0, 1, 0, 0);
      if (stamps.length || (stroke && !stroke.settled)) frame = requestAnimationFrame(paint);
    }

    function wake() {
      if (!frame && !document.hidden) frame = requestAnimationFrame(paint);
    }

    function resize() {
      if (!surface) return;
      const nextWidth = surface.clientWidth;
      const nextHeight = surface.clientHeight;
      if (!nextWidth || !nextHeight) return;
      const nextScale = clamp(Math.min(window.devicePixelRatio || 1, 1.5, Math.sqrt(pixelBudget / (nextWidth * nextHeight))), 0.5, 1.5);
      largest = clamp(Math.min(nextWidth, nextHeight) * 0.04, 22, 38);
      if (nextWidth === width && nextHeight === height && nextScale === scale) return;
      width = nextWidth;
      height = nextHeight;
      scale = nextScale;
      surface.width = Math.round(width * scale);
      surface.height = Math.round(height * scale);
      // Resizing wipes the bitmap; the stamps live in viewport coordinates, so they are simply laid again.
      if (stamps.length) wake();
    }

    function ink(event: PointerEvent) {
      if (event.pointerType === "touch" && event.type === "pointermove" && event.buttons === 0) return;
      const now = performance.now();
      if (event.type === "pointerdown") {
        if (event.pointerType === "touch") stroke = undefined;
        sample(event.clientX, event.clientY, event.timeStamp || now, now);
        press(event.clientX, event.clientY, now, largest, inkWeight);
      } else {
        const points = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
        for (const point of points.length ? points : [event]) sample(point.clientX, point.clientY, point.timeStamp || now, now);
      }
      wake();
    }

    function release(event: PointerEvent) {
      if (event.pointerType === "touch") stroke = undefined;
    }

    function visibility() {
      if (document.hidden) {
        cancelAnimationFrame(frame);
        frame = 0;
        stroke = undefined;
      } else wake();
    }

    function loseCanvas() {
      setUsable(false);
    }

    const observer = new ResizeObserver(resize);
    resize();
    observer.observe(surface);
    window.addEventListener("pointermove", ink, { passive: true });
    window.addEventListener("pointerdown", ink, { passive: true });
    window.addEventListener("pointerup", release, { passive: true });
    window.addEventListener("pointercancel", release, { passive: true });
    document.addEventListener("visibilitychange", visibility);
    surface.addEventListener("contextlost", loseCanvas);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", ink);
      window.removeEventListener("pointerdown", ink);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", release);
      document.removeEventListener("visibilitychange", visibility);
      surface.removeEventListener("contextlost", loseCanvas);
    };
  }, []);

  return usable ? <canvas ref={canvas} className="fx-dye" role="img" aria-label={label} lang={lang} /> : null;
}
