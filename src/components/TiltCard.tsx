import { motion, useMotionTemplate, useReducedMotion, useSpring, useTransform } from "motion/react";
import type { PointerEvent, ReactNode } from "react";
import { cn } from "@/lib/utils";

const spring = { stiffness: 280, damping: 26, mass: 0.7 };

export function TiltCard({
  children,
  angle = 7,
  className,
}: {
  children: ReactNode;
  angle?: number;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const x = useSpring(0, spring);
  const y = useSpring(0, spring);
  const lift = useSpring(0, spring);
  const rotateX = useTransform(y, [-1, 1], [angle * 0.8, -angle * 0.8]);
  const rotateY = useTransform(x, [-1, 1], [-angle, angle]);
  const lightX = useTransform(x, [-1, 1], [0, 100]);
  const lightY = useTransform(y, [-1, 1], [0, 100]);
  const opacity = useTransform(lift, [-5, 0], [1, 0]);
  const sheen = useMotionTemplate`radial-gradient(ellipse at ${lightX}% ${lightY}%, rgba(177,255,251,0.16), transparent 58%)`;

  // Measure the stationary wrapper so the tilted surface cannot shift its own centre.
  function track(event: PointerEvent<HTMLDivElement>) {
    if (reduced || !event.isPrimary) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const touch = event.pointerType === "touch";
    const strength = touch ? 0.45 : 1;
    x.set((((event.clientX - rect.left) / rect.width) * 2 - 1) * strength);
    y.set((((event.clientY - rect.top) / rect.height) * 2 - 1) * strength);
    lift.set(touch ? -2 : -5);
  }

  function reset() {
    x.set(0);
    y.set(0);
    lift.set(0);
  }

  return (
    <div
      className="h-full"
      onPointerMove={(event) => {
        if (event.pointerType !== "touch" && !event.buttons) track(event);
      }}
      onPointerDown={(event) => {
        if (event.pointerType === "touch") track(event);
        else reset();
      }}
      onPointerUp={reset}
      onPointerCancel={reset}
      onPointerLeave={reset}
    >
      <motion.div
        className={cn("relative h-full rounded-2xl", className)}
        style={reduced ? undefined : { transformPerspective: 1150, rotateX, rotateY, y: lift }}
      >
        {children}
        {!reduced && (
          <motion.span
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[inherit]"
            style={{ background: sheen, opacity }}
          />
        )}
      </motion.div>
    </div>
  );
}
