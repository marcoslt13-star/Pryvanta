import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { GET } from './route';

vi.mock('next/headers', () => ({
  cookies: async () => ({ get: () => undefined }),
}));

vi.mock('next-intl/server', () => ({
  getTranslations: async (namespace: string) => (key: string) =>
    `${namespace}.${key} translated`,
}));

describe('GET /manifest.webmanifest', () => {
  it('serves the description in the request locale', async () => {
    const response = await GET(
      new NextRequest('http://localhost/manifest.webmanifest'),
    );

    const manifest = await response.json();
    expect(manifest.description).toBe('common.appDescription translated');
  });
});
