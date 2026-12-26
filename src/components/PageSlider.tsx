import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from "react";
import { cn } from "../utils/cn";

const SLIDE_MS = 340;
const IRIS_MS = 1150;
const EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
const FADE = 0.42;
const LOCK_PX = 8;
const COMMIT_RATIO = 0.18;
const COMMIT_PX = 64;
const FLICK_PX_MS = 0.45;

type Lock = "h" | "v" | null;

function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function rubber(dx: number, width: number, canPrev: boolean, canNext: boolean) {
  if ((dx > 0 && !canPrev) || (dx < 0 && !canNext)) {
    const sign = dx < 0 ? -1 : 1;
    return sign * Math.min(width * 0.28, Math.abs(dx) * 0.35);
  }
  return dx;
}

export function PageSlider({
  page,
  total,
  iris,
  onIrisEnd,
  onPageChange,
  onCoverSwipe,
  renderPage,
}: {
  page: number;
  total: number;
  iris: boolean;
  onIrisEnd: () => void;
  onPageChange: (to: number) => void;
  onCoverSwipe: () => void;
  renderPage: (index: number, active: boolean) => ReactNode;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const slideRefs = useRef<(HTMLDivElement | null)[]>([]);
  const pageRef = useRef(page);
  const visualPageRef = useRef(page);
  const dragRef = useRef(0);
  const widthRef = useRef(1);
  const lockRef = useRef<Lock>(null);
  const draggingRef = useRef(false);
  const animatingRef = useRef(false);
  const movedRef = useRef(false);
  const pointerIdRef = useRef<number | null>(null);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const lastXRef = useRef(0);
  const lastTRef = useRef(0);
  const vxRef = useRef(0);
  const irisRef = useRef(iris);
  const onPageChangeRef = useRef(onPageChange);
  const onCoverSwipeRef = useRef(onCoverSwipe);
  const onIrisEndRef = useRef(onIrisEnd);
  const settleTimerRef = useRef(0);

  pageRef.current = page;
  irisRef.current = iris;
  onPageChangeRef.current = onPageChange;
  onCoverSwipeRef.current = onCoverSwipe;
  onIrisEndRef.current = onIrisEnd;

  const visible = (() => {
    if (iris) return [0, 1];
    if (page === 0) return [0];
    const ids: number[] = [];
    for (let i = page - 1; i <= page + 1; i++) {
      if (i >= 0 && i < total) ids.push(i);
    }
    return ids;
  })();

  const place = useCallback((dragPx: number, animateMs: number) => {
    const visual = visualPageRef.current;
    const width = widthRef.current;
    const irisOn = irisRef.current;
    for (let i = 0; i < slideRefs.current.length; i++) {
      const el = slideRefs.current[i];
      if (!el) continue;
      const idx = Number(el.dataset.page);
      const fadeOn = animateMs > 0 || draggingRef.current;
      el.style.transition =
        animateMs > 0 ? `transform ${animateMs}ms ${EASE}, opacity ${animateMs}ms ${EASE}` : "none";
      el.style.willChange = fadeOn ? "transform, opacity" : "auto";
      if (irisOn) {
        el.style.transform = "";
        el.style.opacity = "";
        el.style.zIndex = idx === 1 ? "2" : "1";
        continue;
      }
      const x = (idx - visual) * width + dragPx;
      const away = Math.min(1, Math.abs(x) / width);
      el.style.transform = `translate3d(${x}px,0,0)`;
      el.style.opacity = prefersReducedMotion() ? "1" : String(1 - away * FADE);
      el.style.zIndex = idx === visual ? "2" : "1";
    }
  }, []);

  const measure = useCallback(() => {
    const w = viewportRef.current?.clientWidth || 1;
    widthRef.current = w;
    place(dragRef.current, 0);
  }, [place]);

  useLayoutEffect(() => {
    measure();
    const el = viewportRef.current;
    if (!el) return;
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [measure]);

  useEffect(() => () => window.clearTimeout(settleTimerRef.current), []);

  useLayoutEffect(() => {
    if (iris) {
      window.clearTimeout(settleTimerRef.current);
      visualPageRef.current = page;
      dragRef.current = 0;
      animatingRef.current = false;
      place(0, 0);
      return;
    }
    if (page === visualPageRef.current) {
      place(dragRef.current, 0);
      return;
    }
    // Swipe already owns the slide; page state updates at the start so the
    // destination can remount and replay its entrance animations.
    // Newly mounted neighbors still need the in-progress transform and fade.
    if (animatingRef.current) {
      for (let i = 0; i < slideRefs.current.length; i++) {
        const el = slideRefs.current[i];
        if (el && !el.style.transform) place(dragRef.current, 0);
      }
      return;
    }
    const from = visualPageRef.current;
    const reduce = prefersReducedMotion();
    const adjacent = Math.abs(page - from) === 1;
    if (!adjacent || reduce) {
      visualPageRef.current = page;
      dragRef.current = 0;
      animatingRef.current = false;
      place(0, 0);
      return;
    }
    // Keep the outgoing page as the visual anchor so arrow/dot/keyboard
    // navigation slides the same way as a swipe: next from the right,
    // previous from the left.
    const dir = page - from;
    const ms = SLIDE_MS;
    animatingRef.current = true;
    dragRef.current = 0;
    // Newly mounted neighbors start with no transform; snap them into place
    // before animating so they do not slide in from the center.
    place(0, 0);
    void viewportRef.current?.offsetWidth;
    dragRef.current = -dir * widthRef.current;
    place(dragRef.current, ms);
    window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = window.setTimeout(() => {
      visualPageRef.current = page;
      dragRef.current = 0;
      animatingRef.current = false;
      place(0, 0);
    }, ms + 20);
  }, [page, iris, place, visible.join(",")]);

  useEffect(() => {
    if (!iris) return;
    const t = window.setTimeout(() => onIrisEndRef.current(), IRIS_MS);
    return () => window.clearTimeout(t);
  }, [iris]);

  const finishDrag = useCallback(
    (commitTo: number | null) => {
      const width = widthRef.current;
      const reduce = prefersReducedMotion();
      const ms = reduce ? 0 : SLIDE_MS;
      draggingRef.current = false;
      lockRef.current = null;
      pointerIdRef.current = null;

      if (commitTo === null) {
        animatingRef.current = ms > 0;
        dragRef.current = 0;
        place(0, ms);
        window.setTimeout(() => {
          animatingRef.current = false;
          place(0, 0);
        }, ms + 40);
        return;
      }

      if (pageRef.current === 0 && commitTo === 1) {
        animatingRef.current = ms > 0;
        dragRef.current = 0;
        place(0, ms);
        window.setTimeout(() => {
          animatingRef.current = false;
          place(0, 0);
          onCoverSwipeRef.current();
        }, ms + 20);
        return;
      }

      const dir = commitTo - visualPageRef.current;
      const targetDrag = -dir * width;
      animatingRef.current = true;
      dragRef.current = targetDrag;
      onPageChangeRef.current(commitTo);
      place(targetDrag, ms);
      window.setTimeout(() => {
        visualPageRef.current = commitTo;
        dragRef.current = 0;
        animatingRef.current = false;
        place(0, 0);
      }, ms + 20);
    },
    [place]
  );

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;

    const blocked = (target: EventTarget | null) => {
      if (document.querySelector('[data-modal-open="true"]')) return true;
      const node = target as HTMLElement | null;
      return Boolean(node?.closest("input,select,textarea"));
    };

    const onDown = (e: PointerEvent) => {
      if (irisRef.current || animatingRef.current) return;
      if (e.pointerType === "mouse" && e.button !== 0) return;
      if (blocked(e.target)) return;
      pointerIdRef.current = e.pointerId;
      draggingRef.current = true;
      movedRef.current = false;
      lockRef.current = null;
      startXRef.current = e.clientX;
      startYRef.current = e.clientY;
      lastXRef.current = e.clientX;
      lastTRef.current = e.timeStamp;
      vxRef.current = 0;
      dragRef.current = 0;
    };

    const onMove = (e: PointerEvent) => {
      if (!draggingRef.current || pointerIdRef.current !== e.pointerId) return;
      const dx = e.clientX - startXRef.current;
      const dy = e.clientY - startYRef.current;
      if (!lockRef.current) {
        if (Math.abs(dx) < LOCK_PX && Math.abs(dy) < LOCK_PX) return;
        lockRef.current = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
        if (lockRef.current === "h") {
          try {
            el.setPointerCapture(e.pointerId);
          } catch {
            /* ignore */
          }
        }
      }
      if (lockRef.current !== "h") return;
      e.preventDefault();
      movedRef.current = true;
      const dt = Math.max(1, e.timeStamp - lastTRef.current);
      vxRef.current = (e.clientX - lastXRef.current) / dt;
      lastXRef.current = e.clientX;
      lastTRef.current = e.timeStamp;
      const current = visualPageRef.current;
      const canPrev = current > 0;
      const canNext = current > 0 && current < total - 1;
      dragRef.current = rubber(dx, widthRef.current, canPrev, canNext);
      place(dragRef.current, 0);
    };

    const onUp = (e: PointerEvent) => {
      if (!draggingRef.current || pointerIdRef.current !== e.pointerId) return;
      const current = visualPageRef.current;
      const dx = dragRef.current;
      const vx = vxRef.current;
      const width = widthRef.current;
      let commit: number | null = null;
      if (lockRef.current === "h" && movedRef.current) {
        const goNext = dx < -Math.max(COMMIT_PX, width * COMMIT_RATIO) || vx < -FLICK_PX_MS;
        const goPrev = dx > Math.max(COMMIT_PX, width * COMMIT_RATIO) || vx > FLICK_PX_MS;
        if (goNext && current === 0) commit = 1;
        else if (goNext && current < total - 1) commit = current + 1;
        else if (goPrev && current > 0) commit = current - 1;
      }
      finishDrag(commit);
    };

    const onCancel = (e: PointerEvent) => {
      if (!draggingRef.current || pointerIdRef.current !== e.pointerId) return;
      finishDrag(null);
    };

    const onClickCapture = (e: MouseEvent) => {
      if (!movedRef.current) return;
      e.stopPropagation();
      e.preventDefault();
      movedRef.current = false;
    };

    const onTouchMove = (e: TouchEvent) => {
      if (lockRef.current === "h") e.preventDefault();
    };

    el.addEventListener("pointerdown", onDown);
    el.addEventListener("pointermove", onMove, { passive: false });
    el.addEventListener("pointerup", onUp);
    el.addEventListener("pointercancel", onCancel);
    el.addEventListener("click", onClickCapture, true);
    el.addEventListener("touchmove", onTouchMove, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", onDown);
      el.removeEventListener("pointermove", onMove);
      el.removeEventListener("pointerup", onUp);
      el.removeEventListener("pointercancel", onCancel);
      el.removeEventListener("click", onClickCapture, true);
      el.removeEventListener("touchmove", onTouchMove);
    };
  }, [finishDrag, place, total]);

  return (
    <div
      ref={viewportRef}
      className="absolute inset-0 overflow-hidden"
      style={{ touchAction: "pan-y", userSelect: "none" }}
    >
      {visible.map((i) => {
        const active = i === page && !iris ? true : iris && i === 1;
        return (
          <div
            key={i}
            data-page={i}
            ref={(node) => {
              slideRefs.current[i] = node;
            }}
            aria-hidden={!active}
            inert={!active}
            className={cn(
              "page-slide absolute inset-0 overflow-hidden bg-navy-900",
              iris && i === 1 && "iris-enter",
              iris && i === 0 && "iris-exit",
              !active && !iris && "page-idle"
            )}
          >
            {renderPage(i, active)}
          </div>
        );
      })}
    </div>
  );
}
