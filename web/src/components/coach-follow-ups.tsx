"use client";

import { type CSSProperties, useEffect, useRef, useState } from "react";

/**
 * The Coach's suggested next questions: one row of chips that scrolls
 * sideways, its edges fading where there is more to see. A tap asks.
 */
export function FollowUps({ questions, onAsk, disabled }: { questions: string[]; onAsk: (q: string) => void; disabled?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: false, end: false });

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => {
      const start = el.scrollLeft > 2;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
      setEdges((prev) => (prev.start === start && prev.end === end ? prev : { start, end }));
    };
    // Fires once on observe too, which sets the first state.
    const ro = new ResizeObserver(update);
    ro.observe(el);
    el.addEventListener("scroll", update, { passive: true });
    return () => {
      ro.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, []);

  return (
    <div
      ref={ref}
      className="followups"
      role="group"
      aria-label="Pertanyaan lanjutan"
      data-start={edges.start || undefined}
      data-end={edges.end || undefined}
    >
      {questions.map((q, i) => (
        <button key={q} className="chip followup-in" type="button" disabled={disabled} style={{ "--i": i } as CSSProperties} onClick={() => onAsk(q)}>
          {q}
        </button>
      ))}
    </div>
  );
}
