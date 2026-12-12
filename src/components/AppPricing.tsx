import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "motion/react";
import { ArrowRight, Check, ChevronDown } from "lucide-react";
import { plans, addOns, faqs } from "@/data/pricing";
import { planService } from "@/data/brief";

export function AppPricing() {
  const reduced = useReducedMotion();
  const [monthly, setMonthly] = useState(false);
  const [selected, setSelected] = useState<string | null>(plans[0].id);
  return (
    <section className="app-page">
      <h1>Pricing</h1>
      <div className="app-options" role="group" aria-label="Billing period">
        {["Per video", "Monthly"].map((label, i) => (
          <button
            key={label}
            type="button"
            onClick={() => setMonthly(i === 1)}
            aria-pressed={monthly === (i === 1)}
          >
            {monthly === (i === 1) && (
              <motion.span
                className="app-choice"
                layoutId="app-billing"
                transition={{ type: "spring", stiffness: 410, damping: 34 }}
              />
            )}
            {label}
          </button>
        ))}
      </div>
      <div className="space-y-3">
        {plans.map((plan) => {
          const open = selected === plan.id;
          return (
            <article key={plan.id} className="app-plan glass" data-open={open}>
              <h2>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setSelected(open ? null : plan.id)}
                >
                  <span>{plan.name}</span>
                  <strong>{monthly ? plan.monthly : plan.perVideo}</strong>
                  <ChevronDown size={16} aria-hidden="true" />
                </button>
              </h2>
              <motion.div
                inert={!open}
                initial={false}
                animate={{ height: open ? "auto" : 0, opacity: open ? 1 : 0 }}
                transition={{ duration: reduced ? 0 : 0.3, ease: [0.22, 1, 0.36, 1] }}
                className="overflow-hidden"
              >
                <div className="app-plan-detail">
                  {monthly && <p className="mb-2 font-semibold text-primary">{plan.monthlyNote}</p>}
                  <ul className="grid gap-1.5">
                    {plan.features.map((feature) => (
                      <li key={feature} className="flex items-center gap-2">
                        <Check size={14} className="shrink-0 text-primary" />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  <Link
                    to="/start"
                    search={{
                      service: planService[plan.id],
                      ...(monthly ? { monthly: true } : {}),
                    }}
                    className="app-primary mt-4"
                  >
                    Start a project <ArrowRight size={16} />
                  </Link>
                </div>
              </motion.div>
            </article>
          );
        })}
      </div>
      <details className="app-disclosure">
        <summary>Optional extras</summary>
        {addOns.map((extra) => (
          <div key={extra.name} className="flex justify-between gap-3 py-2 text-sm">
            {extra.name}
            <strong>{extra.price}</strong>
          </div>
        ))}
      </details>
      <details className="app-disclosure">
        <summary>FAQs</summary>
        {faqs.map((item) => (
          <details key={item.q}>
            <summary className="text-sm">{item.q}</summary>
            <p className="pb-3 text-sm leading-relaxed text-muted-foreground">{item.a}</p>
          </details>
        ))}
      </details>
    </section>
  );
}
