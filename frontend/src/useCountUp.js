import { useEffect, useState } from "react";

const DURATION_MS = 800;

// Animates a number from zero to its target (skipped for reduced-motion users).
export default function useCountUp(target) {
  const [value, setValue] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setValue(target);
      return undefined;
    }
    let frame;
    const start = performance.now();
    const tick = (now) => {
      const progress = Math.min(Math.max((now - start) / DURATION_MS, 0), 1);
      setValue(target * (1 - (1 - progress) ** 3));
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    // Background tabs pause animation frames; make sure the final value still lands.
    const settle = setTimeout(() => setValue(target), DURATION_MS + 100);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(settle);
    };
  }, [target]);

  return value;
}
