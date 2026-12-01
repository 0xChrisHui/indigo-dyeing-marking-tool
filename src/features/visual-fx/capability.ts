import { useEffect, useState } from "react";

type Device = Navigator & {
  deviceMemory?: number;
  connection?: EventTarget & { saveData?: boolean };
};

export function useEffectsAvailable() {
  const [available, setAvailable] = useState(false);

  useEffect(() => {
    const motion = matchMedia("(prefers-reduced-motion: reduce)");
    const device: Device = navigator;
    let webgl: boolean | undefined;

    function check() {
      if (motion.matches || device.connection?.saveData ||
        (device.deviceMemory ?? Infinity) <= 2 || (device.hardwareConcurrency ?? Infinity) <= 2) {
        setAvailable(false);
        return;
      }

      if (webgl === undefined) {
        try {
          webgl = Boolean(document.createElement("canvas").getContext("webgl2", { powerPreference: "low-power" }));
        } catch {
          webgl = false;
        }
      }
      setAvailable(webgl);
    }

    function schedule() {
      if (document.readyState !== "complete") return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(check);
    }

    let frame = 0;
    if (document.readyState === "complete") schedule();
    else window.addEventListener("load", schedule, { once: true });
    motion.addEventListener("change", schedule);
    device.connection?.addEventListener("change", schedule);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("load", schedule);
      motion.removeEventListener("change", schedule);
      device.connection?.removeEventListener("change", schedule);
    };
  }, []);

  return available;
}
