import { afterEach, describe, expect, it, vi } from 'vitest';
import { VerdictCache } from '../src/cache.js';
import type { Verdict } from '../src/types.js';

const address = '0x0000000000000000000000000000000000000001';
const verdict: Verdict = { decision: 'clear', reasons: [], riskScore: 0, sanctionsHit: false };

describe('VerdictCache', () => {
  afterEach(() => vi.useRealTimers());

  it.each([NaN, Infinity, -Infinity, -1])('rejects invalid TTL %s', (ttl) => {
    const cache = new VerdictCache();
    expect(() => cache.set(address, verdict, ttl)).toThrow(RangeError);
    expect(cache.size()).toBe(0);
  });

  it('expires a cached verdict at the exact expiry time', () => {
    vi.useFakeTimers();
    const cache = new VerdictCache();
    cache.set(address, verdict, 100);
    vi.advanceTimersByTime(99);
    expect(cache.get(address)).toEqual(verdict);
    vi.advanceTimersByTime(1);
    expect(cache.get(address)).toBeNull();
    expect(cache.size()).toBe(0);
  });

  it('isolates the cached verdict from mutations of the input and returned value', () => {
    const cache = new VerdictCache();
    const blocked: Verdict = { decision: 'block', reasons: ['synthetic hit'], riskScore: 90, sanctionsHit: true };
    cache.set(address, blocked);
    blocked.decision = 'clear';
    blocked.reasons.length = 0;
    const first = cache.get(address)!;
    expect(first.decision).toBe('block');
    expect(first.reasons).toEqual(['synthetic hit']);
    first.decision = 'clear';
    first.reasons.push('untrusted');
    expect(cache.get(address)).toEqual({
      decision: 'block', reasons: ['synthetic hit'], riskScore: 90, sanctionsHit: true,
    });
  });

  it('removes expired entries at the deadline without removing fresh ones', () => {
    vi.useFakeTimers();
    const cache = new VerdictCache();
    cache.set(address, verdict, 0);
    cache.set('other', verdict, 100);
    expect(cache.cleanup()).toBe(1);
    expect(cache.get(address)).toBeNull();
    expect(cache.get('other')).toEqual(verdict);
  });
});
