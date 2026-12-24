import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook } from '@/test/render';
import { useHeaderFit } from './useHeaderFit';

/** The widths that decide the fit, in pixels, as the test wants them. */
interface Layout {
  row: number;
  full: number;
}

const box = (left: number, right: number) =>
  ({ left, right }) as unknown as DOMRect;

/**
 * A header whose right-hand controls end at `layout.full` with full spacing and
 * 200px earlier when compact, as a narrower layout would.
 */
function buildHeader(layout: Layout) {
  const header = document.createElement('header');
  header.innerHTML =
    '<div data-header-row><nav class="ui-nav"><a>one</a></nav><div data-header-actions></div></div>';
  const end = () => layout.full - (header.hasAttribute('data-roomy') ? 0 : 200);
  const row = header.querySelector('[data-header-row]')!;
  const actions = header.querySelector('[data-header-actions]')!;
  const navItem = header.querySelector('a')!;
  row.getBoundingClientRect = () => box(0, layout.row);
  actions.getBoundingClientRect = () => box(end() - 100, end());
  navItem.getBoundingClientRect = () => box(0, 100);
  document.body.append(header);
  return { header, navItem };
}

const observers: { callback: () => void; disconnect: () => void }[] = [];

describe('useHeaderFit', () => {
  beforeEach(() => {
    observers.length = 0;
    vi.stubGlobal(
      'ResizeObserver',
      class {
        disconnect = vi.fn();
        observe = vi.fn();
        unobserve = vi.fn();
        constructor(callback: () => void) {
          observers.push({ callback, disconnect: this.disconnect });
        }
      },
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    document.body.innerHTML = '';
  });

  const resize = () => observers[0].callback();

  it('gives full spacing when the full layout fits', () => {
    const { header } = buildHeader({ row: 1000, full: 900 });
    renderHook(() => useHeaderFit({ current: header }));
    expect(header).toHaveAttribute('data-roomy');
  });

  it('stays compact when the full layout does not fit', () => {
    const { header } = buildHeader({ row: 1000, full: 1100 });
    renderHook(() => useHeaderFit({ current: header }));
    expect(header).not.toHaveAttribute('data-roomy');
  });

  it('stays compact when the navigation would run into the controls', () => {
    const { header, navItem } = buildHeader({ row: 1000, full: 900 });
    navItem.getBoundingClientRect = () => box(0, 850);
    renderHook(() => useHeaderFit({ current: header }));
    expect(header).not.toHaveAttribute('data-roomy');
  });

  it('follows a resize both ways and holds still at the limit', () => {
    const layout = { row: 1000, full: 900 };
    const { header } = buildHeader(layout);
    renderHook(() => useHeaderFit({ current: header }));

    layout.row = 899;
    resize();
    expect(header).not.toHaveAttribute('data-roomy');
    // The compact layout would fit here; the answer must not flip back.
    resize();
    expect(header).not.toHaveAttribute('data-roomy');

    layout.row = 900;
    resize();
    resize();
    expect(header).toHaveAttribute('data-roomy');
  });

  it('measures again when the content changes', async () => {
    const layout = { row: 1000, full: 900 };
    const { header, navItem } = buildHeader(layout);
    renderHook(() => useHeaderFit({ current: header }));

    layout.full = 1100;
    navItem.textContent = 'a much longer label';
    await vi.waitFor(() => expect(header).not.toHaveAttribute('data-roomy'));
  });

  it('observes nothing while disabled', () => {
    const { header } = buildHeader({ row: 1000, full: 900 });
    renderHook(() => useHeaderFit({ current: header }, false));
    expect(observers).toHaveLength(0);
    expect(header).not.toHaveAttribute('data-roomy');
  });

  it('disconnects its observers and listeners on unmount', async () => {
    const fonts = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    Object.defineProperty(document, 'fonts', {
      configurable: true,
      value: fonts,
    });
    const layout = { row: 1000, full: 900 };
    const { header, navItem } = buildHeader(layout);
    const { unmount } = renderHook(() => useHeaderFit({ current: header }));
    const listener = fonts.addEventListener.mock.calls[0][1];
    unmount();

    expect(observers[0].disconnect).toHaveBeenCalled();
    expect(fonts.removeEventListener).toHaveBeenCalledWith(
      'loadingdone',
      listener,
    );
    // Cleared on the way out, and a later change does not measure it back.
    expect(header).not.toHaveAttribute('data-roomy');
    navItem.textContent = 'changed after unmount';
    await Promise.resolve();
    expect(header).not.toHaveAttribute('data-roomy');
    Reflect.deleteProperty(document, 'fonts');
  });
});
