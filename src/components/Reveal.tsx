import { motion, useReducedMotion } from "motion/react";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function Reveal({
  children,
  delay = 0,
  y = 24,
  className,
  immediate = false,
}: {
  children: ReactNode;
  delay?: number;
  y?: number;
  className?: string;
  /** Above-the-fold content: animate with CSS on first paint instead of waiting for hydration. */
  immediate?: boolean;
}) {
  const reduced = useReducedMotion();

  if (immediate) {
    return (
      <div className={cn("animate-rise", className)} style={{ animationDelay: `${delay}s` }}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={cn("motion-reduce:opacity-100! motion-reduce:transform-none!", className)}
      initial={{ opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: "0px 0px -20px" }}
      transition={{
        duration: reduced ? 0 : 0.65,
        delay: reduced ? 0 : delay,
        ease: [0.22, 1, 0.36, 1],
      }}
    >
      {children}
    </motion.div>
  );
}
