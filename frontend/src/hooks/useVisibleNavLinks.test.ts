import { describe, it, expect } from 'vitest';
import { renderHook } from '@/test/render';
import { usePreferencesStore } from '@/store/preferencesStore';
import { useVisibleNavLinks } from './useVisibleNavLinks';

function securitiesLinks(brazilMarketEnabled: boolean) {
  usePreferencesStore.setState({ preferences: { brazilMarketEnabled } as never, isLoaded: true });
  const { result } = renderHook(() => useVisibleNavLinks());
  return result.current.visibleToolsLinks
    .filter((l) => l.href === '/securities' || l.href === '/br-investments/assets')
    .map((l) => [l.href, l.group?.itemLabelKey ?? null]);
}

describe('useVisibleNavLinks, Securities menu', () => {
  it('is one entry with the Brazilian market off', () => {
    expect(securitiesLinks(false)).toEqual([['/securities', null]]);
  });

  it('splits into two grouped entries with the market on', () => {
    expect(securitiesLinks(true)).toEqual([
      ['/securities', 'securitiesStocks'],
      ['/br-investments/assets', 'securitiesBrazil'],
    ]);
  });
});
