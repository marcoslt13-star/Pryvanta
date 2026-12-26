import { BOOT_BACKGROUND, BOOT_FOREGROUND, type ResolvedTheme } from '@/lib/pwa-theme';

export const BOOT_SPLASH_ID = 'pryvanta-boot-splash';

// How long the boot screen waits before admitting something is wrong. Long
// enough that a slow-but-working boot never shows it, short enough that a
// user staring at a hung PWA gets a way out without force-closing the app.
const SLOW_REVEAL_SECONDS = 12;
// The logo springs in, then breathes with a halo in the palette's accent.
const LOGO_IN_SECONDS = 0.7;
const BOOT_GLOW_FALLBACK = '#3b82f6';
// The arc of public/icons/pryvanta-logo-transparent.svg; BootSplash.test.tsx holds them equal.
const BOOT_LOGO_PATH =
  'M412,262 L712,262 C812,262 880,340 880,440 C880,548 804,628 705,649 L705,579 C762,562 800,508 800,442 C800,386 756,340 694,340 L506,340 C464,340 440,300 412,262 Z';
const BOOT_LOGO_BARS = [
  'M429,660 L498,608 L498,835 L429,835 Z',
  'M489,587 L589,513 L589,835 L522,835 L522,587 Z',
  'M581,492 L680,408 L680,835 L614,835 L614,492 Z',
];

export interface BootSplashStrings {
  loading: string;
  slowMessage: string;
  reload: string;
}

interface BootSplashProps {
  // The resolved theme from the pryvanta-resolved-theme cookie, or null when
  // the cookie is absent -- in which case the palette follows the system
  // preference via prefers-color-scheme.
  bootTheme: ResolvedTheme | null;
  strings: BootSplashStrings;
}

// The first thing the server paints, rendered in the root layout *outside*
// ThemeProvider. ThemeProvider returns null until it has read localStorage,
// so everything inside it ships as an empty body and nothing paints until
// the full JS bundle has loaded, hydrated and mounted -- on a flaky network
// that is an indefinite blank screen, which in the installed PWA is
// indistinguishable from being stuck on the OS splash. This overlay paints
// immediately with zero JS, and after SLOW_REVEAL_SECONDS a pure-CSS delayed
// animation reveals a reload link so a hung boot always leaves the user an
// exit that is not force-closing the app. BootSplashHider hides it (never
// detaches it -- this node is React-owned) once the app tree has actually
// mounted.
//
// Everything here is self-contained (inline styles, no app CSS, no JS) so it
// still works when static assets are unreachable. The colours read the
// palette tokens (layout.tsx stamps data-theme from the cookie, so the
// active colour theme's ramp is live before hydration) and fall back to the
// stock palette when the app stylesheet never arrived.
export function BootSplash({ bootTheme, strings }: BootSplashProps) {
  const darkRules =
    `background: var(--color-gray-900, ${BOOT_BACKGROUND.dark}); ` +
    `color: var(--color-gray-100, ${BOOT_FOREGROUND.dark});`;
  const css = `
#${BOOT_SPLASH_ID} {
  position: fixed;
  inset: 0;
  z-index: 2147483000;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 20px;
  padding: calc(env(safe-area-inset-top) + 16px) 24px calc(env(safe-area-inset-bottom) + 16px);
  text-align: center;
  font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
  background: var(--color-gray-50, ${BOOT_BACKGROUND.light});
  color: var(--color-gray-900, ${BOOT_FOREGROUND.light});
}
html.dark #${BOOT_SPLASH_ID} { ${darkRules} }
@media (prefers-color-scheme: dark) {
  #${BOOT_SPLASH_ID}[data-boot-theme='system'] { ${darkRules} }
}
#${BOOT_SPLASH_ID} .boot-splash-mark { position: relative; display: flex; width: 72px; height: 72px; }
#${BOOT_SPLASH_ID} .boot-splash-logo { position: relative; width: 72px; height: 72px; }
#${BOOT_SPLASH_ID} .boot-splash-mark::before {
  content: '';
  position: absolute;
  inset: -36px;
  border-radius: 9999px;
  background: radial-gradient(circle, color-mix(in srgb, var(--color-blue-500, ${BOOT_GLOW_FALLBACK}) 30%, transparent), transparent 68%);
  opacity: 0;
}
html[data-theme='midnight'] #${BOOT_SPLASH_ID} .boot-splash-mark::before,
html[data-theme='highcontrast'] #${BOOT_SPLASH_ID} .boot-splash-mark::before { display: none; }
#${BOOT_SPLASH_ID} .boot-splash-spinner {
  width: 28px;
  height: 28px;
  border-radius: 9999px;
  border: 3px solid currentColor;
  border-top-color: transparent;
  opacity: 0.4;
  animation: pryvanta-boot-spin 0.9s linear infinite;
}
#${BOOT_SPLASH_ID} .boot-splash-slow {
  position: absolute;
  left: 24px;
  right: 24px;
  bottom: calc(env(safe-area-inset-bottom) + 48px);
  font-size: 14px;
  line-height: 1.5;
  opacity: 0;
  visibility: hidden;
  animation: pryvanta-boot-reveal 0.4s ease-out ${SLOW_REVEAL_SECONDS}s forwards;
}
#${BOOT_SPLASH_ID} .boot-splash-slow a {
  color: inherit;
  font-weight: 600;
  text-decoration: underline;
}
@keyframes pryvanta-boot-spin { to { transform: rotate(360deg); } }
@keyframes pryvanta-boot-reveal { to { opacity: 1; visibility: visible; } }
@keyframes pryvanta-boot-logo-in { from { opacity: 0; transform: scale(0.72); } }
@keyframes pryvanta-boot-logo-breathe { 50% { transform: scale(1.06); } }
@keyframes pryvanta-boot-halo { 50% { opacity: 1; } }
@media (prefers-reduced-motion: no-preference) {
  #${BOOT_SPLASH_ID} .boot-splash-logo {
    animation:
      pryvanta-boot-logo-in ${LOGO_IN_SECONDS}s cubic-bezier(0.34, 1.56, 0.64, 1) both,
      pryvanta-boot-logo-breathe 2.4s ease-in-out ${LOGO_IN_SECONDS}s infinite;
  }
  #${BOOT_SPLASH_ID} .boot-splash-mark::before {
    animation: pryvanta-boot-halo 2.4s ease-in-out ${LOGO_IN_SECONDS}s infinite;
  }
}
@media (prefers-reduced-motion: reduce) {
  #${BOOT_SPLASH_ID} .boot-splash-spinner { display: none; }
}
`;

  return (
    <div
      id={BOOT_SPLASH_ID}
      data-boot-theme={bootTheme ?? 'system'}
      role="status"
      aria-label={strings.loading}
    >
      <style>{css}</style>
      <div className="boot-splash-mark">
        {/* Inline, not an <img>: a file would still be downloading on a slow
            connection while the halo and spinner, which arrive with the HTML,
            are already on screen. */}
        <svg
          className="boot-splash-logo"
          viewBox="266 168.5 760 760"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="pryvanta-silver" gradientUnits="userSpaceOnUse" x1="560" y1="262" x2="820" y2="650">
              <stop offset="0" stopColor="#F7F8F9" />
              <stop offset="1" stopColor="#CDD1D6" />
            </linearGradient>
            <linearGradient id="pryvanta-teal" gradientUnits="userSpaceOnUse" x1="0" y1="408" x2="0" y2="835">
              <stop offset="0" stopColor="#8FD9D8" />
              <stop offset="0.5" stopColor="#3599AE" />
              <stop offset="1" stopColor="#06385F" />
            </linearGradient>
          </defs>
          <rect x="266" y="168.5" width="760" height="760" rx="168" fill="#0B1830" />
          <path fill="url(#pryvanta-silver)" d={BOOT_LOGO_PATH} />
          {BOOT_LOGO_BARS.map((bar) => (
            <path key={bar} fill="url(#pryvanta-teal)" d={bar} />
          ))}
        </svg>
      </div>
      <div className="boot-splash-spinner" aria-hidden="true" />
      <p className="boot-splash-slow">
        {strings.slowMessage}{' '}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- a
            plain anchor is the point: this link exists for when the JS
            runtime never arrived, so it cannot depend on next/link */}
        <a href="/">{strings.reload}</a>
      </p>
    </div>
  );
}
