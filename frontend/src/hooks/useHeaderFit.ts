'use client';

import { useLayoutEffect, type RefObject } from 'react';

/** Set on the header while its full-spacing layout fits; absent means compact. */
const ROOMY = 'data-roomy';
/** Subpixel layout rounding that does not count as an overflow. */
const TOLERANCE = 0.5;

/**
 * Whether the header, as currently laid out, keeps every control on the row and
 * the navigation clear of the right-hand controls. Boxes are compared rather
 * than `scrollWidth`, which an open dropdown would widen.
 */
function fits(header: HTMLElement): boolean {
  const row = header.querySelector('[data-header-row]');
  const actions = header.querySelector('[data-header-actions]');
  if (!row || !actions) return false;
  const actionsBox = actions.getBoundingClientRect();
  if (actionsBox.right > row.getBoundingClientRect().right + TOLERANCE) {
    return false;
  }
  const lastNavItem = header.querySelector('.ui-nav')?.lastElementChild;
  return (
    !lastNavItem ||
    lastNavItem.getBoundingClientRect().right <= actionsBox.left + TOLERANCE
  );
}

/**
 * The decision is always taken against the full layout, never against the one
 * on screen, so a given width and content have one answer and the header cannot
 * flip back and forth. Both steps run before the browser paints.
 */
function measure(header: HTMLElement): void {
  header.setAttribute(ROOMY, '');
  if (!fits(header)) header.removeAttribute(ROOMY);
}

/**
 * Gives the header its full spacing whenever it fits the space there is, and
 * leaves it compact (the server-rendered state) otherwise. It measures again
 * when the header is resized, its content or UI style changes, or a font loads.
 * Below `xl` the row has one layout, so the caller passes `enabled` false and
 * nothing is observed.
 */
export function useHeaderFit(
  ref: RefObject<HTMLElement | null>,
  enabled = true,
): void {
  useLayoutEffect(() => {
    const header = ref.current;
    if (!header || !enabled) return;
    const update = () => measure(header);
    update();

    // The header's own box does not change with the layout chosen (full width,
    // fixed height), so this cannot feed itself.
    const resizes = new ResizeObserver(update);
    resizes.observe(header);

    // `data-roomy` is left out of both filters for the same reason.
    const content = new MutationObserver(update);
    content.observe(header, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ['class'],
    });
    content.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-ui-style', 'lang'],
    });

    const fonts: FontFaceSet | undefined = document.fonts;
    fonts?.addEventListener('loadingdone', update);

    return () => {
      resizes.disconnect();
      content.disconnect();
      fonts?.removeEventListener('loadingdone', update);
      // A stale answer must not outlive the watching, e.g. below `xl`.
      header.removeAttribute(ROOMY);
    };
  }, [ref, enabled]);
}
