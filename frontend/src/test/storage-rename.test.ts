import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, it } from 'vitest';
import { STORAGE_RENAME_SCRIPT } from '@/lib/storage-rename';

const run = () => runInNewContext(STORAGE_RENAME_SCRIPT, { window, document });

describe('STORAGE_RENAME_SCRIPT', () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.sessionStorage.clear();
    for (const entry of document.cookie.split('; ').filter(Boolean)) {
      document.cookie = `${entry.split('=')[0]}=; Path=/; Max-Age=0`;
    }
  });

  it('moves saved values and cookies to the new names', () => {
    window.localStorage.setItem('monize-theme', 'dark');
    window.localStorage.setItem('monize.push.promptDismissed', '1');
    window.sessionStorage.setItem('monize:logout-incomplete', 'yes');
    document.cookie = 'monize-resolved-theme=dark; Path=/';

    run();

    expect(window.localStorage.getItem('pryvanta-theme')).toBe('dark');
    expect(window.localStorage.getItem('pryvanta.push.promptDismissed')).toBe('1');
    expect(window.sessionStorage.getItem('pryvanta:logout-incomplete')).toBe('yes');
    expect(window.localStorage.getItem('monize-theme')).toBeNull();
    expect(document.cookie).toContain('pryvanta-resolved-theme=dark');
    expect(document.cookie).not.toContain('monize-resolved-theme');
  });

  it('keeps a value already saved under the new name and leaves other keys alone', () => {
    window.localStorage.setItem('monize-density', 'compact');
    window.localStorage.setItem('pryvanta-density', 'normal');
    window.localStorage.setItem('unrelated-monize-key', 'x');

    run();
    run();

    expect(window.localStorage.getItem('pryvanta-density')).toBe('normal');
    expect(window.localStorage.getItem('monize-density')).toBeNull();
    expect(window.localStorage.getItem('unrelated-monize-key')).toBe('x');
  });
});
