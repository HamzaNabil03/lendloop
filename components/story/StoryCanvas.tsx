"use client";

import { useEffect, useRef } from "react";
import type { Scene } from "./scene";

// These must match the queries around the story layout in globals.css. Outside
// the first one the page is the plain, unpinned version and nothing here runs.
const STORY_QUERY = "(prefers-reduced-motion: no-preference) and (min-height: 480px)";
const WIDE_QUERY = "(min-width: 760px) and (min-aspect-ratio: 1/1)";

type Point = { scroll: number; progress: number };

/** Ties the story's progress to where each step's text crosses the screen. */
function measure(story: HTMLElement): Point[] {
  const [first, second, third] = story.querySelectorAll<HTMLElement>(".steps > li");
  const focus = innerHeight * (matchMedia(WIDE_QUERY).matches ? 0.5 : 0.76);
  const top = (element: HTMLElement) => element.getBoundingClientRect().top + scrollY;
  const middle = (element: HTMLElement) => top(element) + element.offsetHeight / 2 - focus;
  return [
    { scroll: 0, progress: 0 },
    { scroll: middle(first), progress: 1 },
    { scroll: middle(second), progress: 2 },
    { scroll: top(third) - focus + innerHeight * 0.3, progress: 2.62 },
    { scroll: top(story) + story.offsetHeight - innerHeight, progress: 4 },
  ];
}

function progressAt(points: Point[], scroll: number): number {
  const next = points.findIndex((point) => point.scroll > scroll);
  if (next === 0) return 0;
  if (next === -1) return points[points.length - 1].progress;
  const [a, b] = [points[next - 1], points[next]];
  return a.progress + ((scroll - a.scroll) / (b.scroll - a.scroll)) * (b.progress - a.progress);
}

/** Asks before downloading three.js, which is of no use without a GPU. */
function hasWebGL(): boolean {
  const context = document
    .createElement("canvas")
    .getContext("webgl2", { failIfMajorPerformanceCaveat: true });
  context?.getExtension("WEBGL_lose_context")?.loseContext();
  return context !== null;
}

function isWeakDevice(): boolean {
  const { hardwareConcurrency, deviceMemory, connection } = navigator as Navigator & {
    deviceMemory?: number;
    connection?: { saveData?: boolean };
  };
  return hardwareConcurrency <= 2 || (deviceMemory ?? 8) <= 2 || connection?.saveData === true;
}

/**
 * Draws the 3D story over the illustrations, once the page is idle. If that is
 * not possible, the illustrations stay and change with the steps instead.
 */
export function StoryCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const story = canvas?.closest<HTMLElement>(".story");
    if (!canvas || !story) return;

    let stop: (() => void) | undefined;

    function start(canvas: HTMLCanvasElement, story: HTMLElement) {
      let cancelled = false;
      let scene: Scene | undefined;
      let points = measure(story);
      const getProgress = () => progressAt(points, scrollY);

      const onScroll = () => {
        story.dataset.step = String(Math.min(3, Math.round(getProgress())));
      };
      const remeasure = () => {
        points = measure(story);
        onScroll();
      };
      const sizes = new ResizeObserver(remeasure);
      sizes.observe(story);
      addEventListener("resize", remeasure);
      addEventListener("scroll", onScroll, { passive: true });
      onScroll();

      let near = true;
      const sight = new IntersectionObserver(([entry]) => {
        near = entry.isIntersecting;
        scene?.setVisible(near);
      });
      sight.observe(canvas);

      const giveUp = () => {
        delete story.dataset.mode;
        scene?.dispose();
        scene = undefined;
      };

      async function load() {
        if (!hasWebGL()) return;
        try {
          const { createScene } = await import("./scene");
          if (cancelled) return;
          const created = await createScene({
            canvas,
            getProgress,
            onFirstFrame: () => {
              story.dataset.mode = "3d";
            },
            onGiveUp: giveUp,
          });
          if (cancelled) {
            created.dispose();
            return;
          }
          scene = created;
          scene.setVisible(near);
        } catch {
          // No usable WebGL. The illustrations are already on screen.
        }
      }
      // After the page itself: text, buttons and the tool list come first.
      const timer = isWeakDevice()
        ? undefined
        : setTimeout(() => {
            if (document.readyState === "complete") void load();
            else addEventListener("load", load, { once: true });
          }, 200);

      return () => {
        cancelled = true;
        clearTimeout(timer);
        removeEventListener("load", load);
        removeEventListener("resize", remeasure);
        removeEventListener("scroll", onScroll);
        sizes.disconnect();
        sight.disconnect();
        giveUp();
        delete story.dataset.step;
      };
    }

    const allowed = matchMedia(STORY_QUERY);
    const update = () => {
      if (allowed.matches && !stop) stop = start(canvas, story);
      else if (!allowed.matches && stop) {
        stop();
        stop = undefined;
      }
    };
    update();
    allowed.addEventListener("change", update);
    return () => {
      allowed.removeEventListener("change", update);
      stop?.();
    };
  }, []);

  return <canvas ref={canvasRef} className="story-canvas" aria-hidden="true" />;
}
