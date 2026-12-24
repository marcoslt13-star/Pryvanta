import { test, expect } from '../fixtures';

// Pairs of header controls whose boxes intersect. Only what is drawn counts,
// and a box that holds the other (the user's name inside the settings button)
// is not a collision. Runs in the page.
function collisions(row: Element): string[] {
  const drawn = [...row.querySelectorAll('button, a, button > span')].filter(
    (el) => {
      const box = el.getBoundingClientRect();
      return (
        box.width > 1 &&
        box.height > 1 &&
        el.checkVisibility({ opacityProperty: true, visibilityProperty: true })
      );
    },
  );
  const label = (el: Element) =>
    el.getAttribute('aria-label') || el.textContent?.trim() || el.tagName;
  const found: string[] = [];
  drawn.forEach((first, index) => {
    for (const second of drawn.slice(index + 1)) {
      if (first.contains(second) || second.contains(first)) continue;
      const a = first.getBoundingClientRect();
      const b = second.getBoundingClientRect();
      const x = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const y = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      // Half a pixel is layout rounding, not an overlap.
      if (x > 0.5 && y > 0.5) {
        found.push(`${label(first)} / ${label(second)}: ${x.toFixed(1)}px`);
      }
    }
  });
  return found;
}

// The header clips what overflows it instead of scrolling, so a control pushed
// past the right edge cannot be clicked. 1280px is the narrowest width that
// draws the full navigation, and the admin has the most links in it. Which
// spacing is drawn is measured, so it is checked across widths.
test.describe('Header layout', () => {
  for (const width of [1280, 1536, 1680, 1920, 2560]) {
    test(`keeps Settings and Log out on screen at ${width}px`, async ({
      adminPage: page,
      adminUser,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto('/accounts');

      const header = page.getByRole('banner');
      await expect(
        header.getByRole('button', { name: 'Admin', exact: true }),
      ).toBeVisible();
      // The settings button is named by the user's name where the header has
      // room to show it, and by its title where the name is hidden.
      const settings = header
        .getByRole('button', { name: 'Settings', exact: true })
        .or(
          header.getByRole('button', {
            name: adminUser.firstName,
            exact: true,
          }),
        );
      const logout = header.getByRole('button', {
        name: 'Logout',
        exact: true,
      });
      const search = header.getByRole('button', {
        name: 'Search or jump to',
        exact: true,
      });
      const notifications = header.getByRole('button', {
        name: 'Notifications',
        exact: true,
      });
      const help = header.getByRole('button', { name: 'Help', exact: true });
      // All present before measuring, so the overlap check cannot pass by
      // looking at a header that has not finished drawing.
      for (const control of [search, notifications, help, settings, logout]) {
        await expect(control).toBeInViewport({ ratio: 1 });
      }
      await expect
        .poll(() => header.locator('[data-header-row]').evaluate(collisions))
        .toEqual([]);

      // Nothing spills: neither the row as a whole nor the wordmark into the nav.
      const spill = await header.evaluate((el) => {
        const wordmark = el.querySelector('.ui-wordmark') as HTMLElement;
        return {
          header: el.scrollWidth - el.clientWidth,
          wordmark: wordmark.scrollWidth - wordmark.clientWidth,
        };
      });
      expect(spill).toEqual({ header: 0, wordmark: 0 });
    });
  }

  test('uses the full spacing where there is room for it', async ({
    adminPage: page,
  }) => {
    await page.setViewportSize({ width: 2560, height: 900 });
    await page.goto('/accounts');
    await expect(page.getByRole('banner')).toHaveAttribute('data-roomy', '');
  });
});
