"use client";

/**
 * @author: @dorianbaffier
 * @description: Stack Panel
 * @version: 1.0.0
 * @date: 2026-10-16
 * @license: MIT
 * @website: https://kokonutui.com
 * @github: https://github.com/kokonut-labs/kokonutui
 *
 * Adapted for Financer: app colour tokens, 16px rows with icon tiles, link
 * rows (downloads, mailto), and the phone's back button closes a sub-page
 * (each push adds a history entry, so Android's back gesture pops it).
 */

import { Check, ChevronLeft, ChevronRight } from "lucide-react";
import {
  AnimatePresence,
  animate,
  MotionConfig,
  motion,
  type PanInfo,
  useAnimate,
  useMotionValue,
  useReducedMotion,
  useTransform,
} from "motion/react";
import {
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { cn } from "@/lib/utils";

export interface StackRow {
  id: string;
  label: string;
  /** Small icon drawn in a tile before the label. */
  icon?: ReactNode;
  /** Grey text on the right, like the current value of a setting. */
  detail?: string;
  /** Id of the page this row opens. */
  to?: string;
  /** Makes the row a link, e.g. a file download or a mailto: address. */
  href?: string;
  /** With href: download the file instead of opening it. */
  download?: boolean;
  /** Anything else on the right: a switch, a badge. */
  trailing?: ReactNode;
  onSelect?: () => void;
  /** Shows a check, for rows that pick one option of a section. */
  selected?: boolean;
  /** Shows a switch in this state, for rows that turn something on. */
  checked?: boolean;
  tone?: "default" | "danger";
}

export interface StackSection {
  title?: string;
  rows: StackRow[];
  /** Small print under the section. */
  footer?: string;
}

export interface StackPage {
  title: string;
  sections: StackSection[];
}

export interface StackPanelProps {
  pages: Record<string, StackPage>;
  /** The page the panel starts on. */
  root: string;
  /** Key under which the open pages are kept in the history entry. */
  historyKey?: string;
  className?: string;
}

// iOS pushes with a curve close to this; the page settles without bounce.
const PUSH = { type: "spring", duration: 0.42, bounce: 0 } as const;
const HEIGHT = { type: "spring", duration: 0.38, bounce: 0 } as const;
const EASE_OUT = [0.23, 1, 0.32, 1] as const;
// The page underneath moves a third as far as the one on top.
const PARALLAX = 0.3;
// Let go past this share of the width, or flick faster, and the page pops.
const POP_DISTANCE = 0.35;
const POP_VELOCITY = 500;

interface Origin {
  /** The tapped row's label, relative to the panel. */
  left: number;
  top: number;
  height: number;
  fontSize: number;
}

/** The pages this panel had open in a history entry, if any. */
function stackIn(state: unknown, key: string): string[] | null {
  const v = (state as Record<string, unknown> | null)?.[key];
  return Array.isArray(v) && v.every((p) => typeof p === "string")
    ? (v as string[])
    : null;
}

/**
 * The header title. Pushed in from a row, it flies from that row's label
 * up into the header; otherwise it slides a little and fades.
 */
function Title({
  text,
  origin,
  direction,
  panel,
}: {
  text: string;
  origin: Origin | null;
  direction: 1 | -1;
  panel: RefObject<HTMLDivElement | null>;
}) {
  const [scope, run] = useAnimate<HTMLSpanElement>();
  const reduced = useReducedMotion();

  useLayoutEffect(() => {
    const el = scope.current;
    const box = panel.current?.getBoundingClientRect();
    if (!(el && box)) {
      return;
    }
    if (!origin || reduced) {
      run(
        el,
        { opacity: [0, 1], x: [direction * 24, 0] },
        { duration: reduced ? 0 : 0.28, ease: EASE_OUT }
      );
      return;
    }
    const own = el.getBoundingClientRect();
    const fontSize = Number.parseFloat(getComputedStyle(el).fontSize);
    const scale = origin.fontSize / fontSize;
    const dx = origin.left - (own.left - box.left);
    const dy =
      origin.top + origin.height / 2 - (own.top - box.top + own.height / 2);
    // Placed at the row before the first frame, so it never flashes in the
    // header first.
    // eslint-disable-next-line react-hooks/immutability -- a DOM node, placed before the first frame
    el.style.transform = `translateX(${dx}px) translateY(${dy}px) scale(${scale})`;
    run(
      el,
      { x: [dx, 0], y: [dy, 0], scale: [scale, 1], opacity: [1, 1] },
      PUSH
    );
  }, [scope, run, origin, direction, panel, reduced]);

  return (
    <motion.span
      className="absolute inset-x-0 top-1/2 mx-auto w-fit max-w-[52%] -translate-y-1/2 truncate font-bold text-[16px] text-[var(--ink)]"
      exit={{
        opacity: 0,
        x: direction * -40,
        transition: { duration: 0.18, ease: EASE_OUT },
      }}
      ref={scope}
      style={{ transformOrigin: "left center" }}
    >
      {text}
    </motion.span>
  );
}

function Page({
  page,
  onOpen,
  measureRef,
}: {
  page: StackPage;
  onOpen: (row: StackRow, label: HTMLElement) => void;
  measureRef?: (el: HTMLDivElement | null) => void;
}) {
  return (
    <div className="flex flex-col" ref={measureRef}>
      {page.sections.map((section, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: sections are a fixed, ordered list
        <section
          className={cn(index > 0 && "border-[var(--line)] border-t-[6px]")}
          key={index}
        >
          {section.title && (
            <h3 className="m-0 px-[14px] pt-3 pb-1 font-bold text-[12px] text-[var(--mut)] uppercase tracking-[0.07em]">
              {section.title}
            </h3>
          )}
          <ul className="m-0 list-none p-0">
            {section.rows.map((row, i) => (
              <li
                className={cn(i > 0 && "border-[var(--line)] border-t")}
                key={row.id}
              >
                <RowView onOpen={onOpen} row={row} />
              </li>
            ))}
          </ul>
          {section.footer && (
            <p className="m-0 px-[14px] pt-1 pb-3 text-[13px] text-[var(--mut)] leading-5">
              {section.footer}
            </p>
          )}
        </section>
      ))}
    </div>
  );
}

function RowView({
  row,
  onOpen,
}: {
  row: StackRow;
  onOpen: (row: StackRow, label: HTMLElement) => void;
}) {
  const labelRef = useRef<HTMLSpanElement>(null);
  const interactive = Boolean(row.to || row.onSelect || row.href);
  const danger = row.tone === "danger";
  const content = (
    <>
      {row.icon && (
        <span
          aria-hidden="true"
          className={cn(
            "grid size-10 flex-none place-items-center rounded-[12px]",
            danger
              ? "bg-[var(--reds)] text-[var(--red)]"
              : "bg-[var(--sf2)] text-[var(--ink)]"
          )}
        >
          {row.icon}
        </span>
      )}
      <span
        className={cn(
          "min-w-0 flex-1 truncate text-left text-[16px]",
          danger ? "text-[var(--red)]" : "text-[var(--ink)]"
        )}
        ref={labelRef}
      >
        {row.label}
      </span>
      {row.detail && (
        <span className="num max-w-[48%] shrink-0 truncate text-[14px] text-[var(--mut)]">
          {row.detail}
        </span>
      )}
      {row.trailing}
      {row.checked !== undefined && <Toggle on={row.checked} />}
      {row.selected !== undefined && (
        <Check
          aria-hidden="true"
          className={cn(
            "size-5 shrink-0 text-[var(--pri)]",
            !row.selected && "invisible"
          )}
        />
      )}
      {row.to && (
        <ChevronRight
          aria-hidden="true"
          className="-mr-1 size-[18px] shrink-0 text-[var(--mut)]"
        />
      )}
    </>
  );
  const base = cn(
    "flex w-full items-center gap-3 px-[14px] py-2.5",
    row.icon ? "min-h-[60px]" : "min-h-[52px]"
  );
  if (!interactive) {
    return <div className={base}>{content}</div>;
  }
  // The app's global :focus-visible outline marks keyboard focus; drawn
  // inside so the panel's rounded clip doesn't cut it.
  const className = cn(
    base,
    "cursor-pointer border-0 bg-transparent font-[inherit] text-inherit no-underline outline-offset-[-3px] transition-colors duration-150 hover:bg-[color-mix(in_srgb,var(--sf2)_55%,transparent)] active:bg-[color-mix(in_srgb,var(--sf2)_55%,transparent)]"
  );
  const onClick = () => {
    if (labelRef.current) {
      onOpen(row, labelRef.current);
    }
  };
  if (row.href) {
    return (
      <a
        className={className}
        data-row={row.id}
        download={row.download || undefined}
        href={row.href}
        onClick={row.onSelect}
      >
        {content}
      </a>
    );
  }
  if (row.checked !== undefined) {
    return (
      <button
        aria-checked={row.checked}
        className={className}
        data-row={row.id}
        onClick={onClick}
        role="switch"
        type="button"
      >
        {content}
      </button>
    );
  }
  return (
    <button
      aria-pressed={row.selected}
      className={className}
      data-row={row.id}
      onClick={onClick}
      type="button"
    >
      {content}
    </button>
  );
}

/**
 * A panel that drills into pages, like settings on a phone. A row opens its
 * page from the right while its label flies up to become the title; swipe
 * the page right, or press Back, Escape or the phone's back button, to return.
 */
export function StackPanel({
  pages,
  root,
  historyKey = "stackPanel",
  className,
}: StackPanelProps) {
  const [stack, setStack] = useState<string[]>([root]);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [direction, setDirection] = useState<1 | -1>(1);
  // "auto" until the first page is measured, so the server render has a
  // height too.
  const [height, setHeight] = useState<number | "auto">("auto");
  const [busy, setBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const observer = useRef<ResizeObserver | null>(null);
  // The row that opened each page, so Back can hand focus to it again.
  const openers = useRef<string[]>([]);
  // The top page's offset; the page underneath is derived from it, so a
  // push, a pop and a swipe all move both pages together.
  const x = useMotionValue(0);
  const [width, setWidth] = useState(360);
  const underX = useTransform(x, (v) => -PARALLAX * (width - v));
  const shade = useTransform(x, [0, width], [0.08, 0]);

  const top = stack.at(-1) ?? root;
  const under = stack.length > 1 ? stack.at(-2) : undefined;
  const parent = under ? pages[under] : undefined;

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) {
      return;
    }
    const watch = new ResizeObserver(() => setWidth(body.clientWidth));
    watch.observe(body);
    return () => {
      watch.disconnect();
      observer.current?.disconnect();
    };
  }, []);

  // The panel's height follows the page on top.
  const measure = (el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) {
      return;
    }
    observer.current = new ResizeObserver(() => setHeight(el.offsetHeight));
    observer.current.observe(el);
  };

  const push = (row: StackRow, label: HTMLElement) => {
    row.onSelect?.();
    if (!(row.to && pages[row.to]) || busy) {
      return;
    }
    const box = panelRef.current?.getBoundingClientRect();
    const rect = label.getBoundingClientRect();
    setOrigin(
      box
        ? {
            left: rect.left - box.left,
            top: rect.top - box.top,
            height: rect.height,
            fontSize: Number.parseFloat(getComputedStyle(label).fontSize),
          }
        : null
    );
    setDirection(1);
    setBusy(true);
    x.set(width);
    const next = [...stack, row.to];
    openers.current.push(row.id);
    flushSync(() => setStack(next));
    // Its own history entry, so the phone's back button closes this page
    // instead of leaving the screen. Next.js keeps its own state in the same
    // object, so that is copied over.
    window.history.pushState(
      { ...window.history.state, [historyKey]: next },
      ""
    );
    animate(x, 0, PUSH).then(() => setBusy(false));
    backRef.current?.focus({ preventScroll: true });
  };

  /** Slides the top page away and shows `to`. */
  const popNow = (to: string[]) => {
    setOrigin(null);
    setDirection(-1);
    setBusy(true);
    const opener = openers.current.pop();
    const hadFocus = panelRef.current?.contains(document.activeElement);
    animate(x, width, { ...PUSH, duration: 0.34 }).then(() => {
      // Both in one frame: the old top unmounts as the offset resets.
      flushSync(() => setStack(to));
      x.set(0);
      setBusy(false);
      // The focused Back button or row just unmounted; land on the row that
      // opened the page instead of dropping focus to the document.
      if (hadFocus && opener) {
        const rows = bodyRef.current?.querySelectorAll<HTMLElement>(
          `[data-row="${CSS.escape(opener)}"]`
        );
        const row = [...(rows ?? [])].find((el) => !el.closest("[inert]"));
        row?.focus({ preventScroll: true });
      }
    });
  };

  /** Back button, swipe and Escape go through history, like the phone's back. */
  const pop = () => {
    if (stack.length < 2 || busy) {
      return;
    }
    if (stackIn(window.history.state, historyKey)?.length === stack.length) {
      window.history.back();
    } else {
      popNow(stack.slice(0, -1));
    }
  };

  // Moving through history shows the pages that entry had open: the phone's
  // back button closes a sub-page, and coming back to this screen from
  // another one reopens where the user was. Read through a ref so the
  // listener always sees this render's pages, stack and width.
  const follow = (state: unknown, animated: boolean) => {
    const saved = stackIn(state, historyKey);
    const to =
      saved && saved[0] === root && saved.every((p) => pages[p])
        ? saved
        : [root];
    if (to.join("/") === stack.join("/")) {
      return;
    }
    if (animated && to.length === stack.length - 1 && !busy) {
      popNow(to);
      return;
    }
    openers.current = openers.current.slice(0, to.length - 1);
    x.set(0);
    setOrigin(null);
    setBusy(false);
    setStack(to);
  };
  const followRef = useRef(follow);
  useLayoutEffect(() => {
    followRef.current = follow;
  });
  useEffect(() => {
    followRef.current(window.history.state, false);
    const onPop = (e: PopStateEvent) => followRef.current(e.state, true);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const onDragEnd = (_: unknown, info: PanInfo) => {
    if (x.get() > width * POP_DISTANCE || info.velocity.x > POP_VELOCITY) {
      pop();
    } else {
      animate(x, 0, PUSH);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === "Escape" && stack.length > 1) {
      event.preventDefault();
      pop();
    }
  };

  return (
    <MotionConfig reducedMotion="user">
      {/* biome-ignore lint/a11y/noStaticElementInteractions lint/a11y/noNoninteractiveElementInteractions: Escape is a shortcut for the Back button */}
      <div
        className={cn(
          "relative w-full overflow-hidden rounded-[18px] border border-[var(--line)] bg-[var(--sf)] shadow-[var(--shadow)]",
          className
        )}
        onKeyDown={onKeyDown}
        ref={panelRef}
      >
        <div
          aria-live="polite"
          className="relative z-10 flex h-[52px] items-center border-[var(--line)] border-b bg-[var(--sf)] px-1.5"
        >
          <AnimatePresence initial={false}>
            {parent && (
              <motion.button
                animate={{ opacity: 1 }}
                className="relative z-10 flex min-h-11 max-w-[30%] cursor-pointer items-center rounded-[12px] border-0 bg-transparent py-1.5 pr-2 pl-1 font-[inherit] text-[14px] text-[var(--pri)] transition-colors duration-150 hover:bg-[var(--sf2)]"
                exit={{ opacity: 0 }}
                initial={{ opacity: 0 }}
                key="back"
                onClick={pop}
                aria-label={`Kembali ke ${parent.title}`}
                ref={backRef}
                transition={{ duration: 0.18 }}
                type="button"
              >
                <ChevronLeft aria-hidden="true" className="size-5 shrink-0" />
                <span className="truncate">Kembali</span>
              </motion.button>
            )}
          </AnimatePresence>
          <AnimatePresence initial={false}>
            <Title
              direction={direction}
              key={`${top}-${stack.length}`}
              origin={origin}
              panel={panelRef}
              text={pages[top]?.title ?? ""}
            />
          </AnimatePresence>
        </div>

        <motion.div
          animate={{ height }}
          className="relative"
          ref={bodyRef}
          transition={HEIGHT}
        >
          {under && pages[under] && (
            <motion.div
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-0 top-0"
              inert
              key={`${under}-${stack.length - 1}`}
              style={{ x: underX }}
            >
              <Page onOpen={() => undefined} page={pages[under]} />
              <motion.div
                className="absolute inset-0 bg-black"
                style={{ opacity: shade }}
              />
            </motion.div>
          )}
          {pages[top] && (
            <motion.div
              className="relative bg-[var(--sf)]"
              drag={stack.length > 1 && !busy ? "x" : false}
              dragConstraints={{ left: 0, right: 0 }}
              dragDirectionLock
              dragElastic={{ left: 0, right: 1 }}
              dragMomentum={false}
              key={`${top}-${stack.length}`}
              onDragEnd={onDragEnd}
              style={{
                x,
                boxShadow:
                  stack.length > 1 ? "-8px 0 24px -12px rgb(0 0 0 / 0.18)" : "",
              }}
            >
              <Page measureRef={measure} onOpen={push} page={pages[top]} />
            </motion.div>
          )}
        </motion.div>
      </div>
    </MotionConfig>
  );
}

function Toggle({ on }: { on: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative h-[26px] w-11 shrink-0 rounded-full transition-colors duration-200",
        on ? "bg-[var(--pri)]" : "bg-[var(--ctl)]"
      )}
    >
      <span
        className={cn(
          "absolute top-[3px] left-[3px] size-5 rounded-full bg-white shadow-sm transition-transform duration-200 ease-[cubic-bezier(0.23,1,0.32,1)]",
          on && "translate-x-[18px]"
        )}
      />
    </span>
  );
}
