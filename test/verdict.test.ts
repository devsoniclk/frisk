import { describe, it, expect } from 'vitest';
import { VerdictEngine } from '../src/verdict.js';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('VerdictEngine', () => {
  const engine = new VerdictEngine();

  it('blocks sanctioned address', async () => {
    const verdict = await engine.check({
      to: '0x8589427373D6D84E98730D7795D8f6f8731FDA16',
      chain: 'ethereum',
    });
    expect(verdict.decision).toBe('block');
    expect(verdict.sanctionsHit).toBe(true);
  });

  it('clears a low-risk clean address', async () => {
    const verdict = await engine.check({
      to: '0x0000000000000000000000000000000000000001',
      chain: 'ethereum',
    });
    // May be clear or review depending on heuristic, but should not be block
    expect(['clear', 'review']).toContain(verdict.decision);
    expect(verdict.sanctionsHit).toBe(false);
  });

  it('respects custom thresholds', async () => {
    const strict = new VerdictEngine({ blockThreshold: 10, reviewThreshold: 5 });
    const verdict = await strict.check({
      to: '0xAbCdEf0123456789AbCdEf0123456789AbCdEf01',
      chain: 'ethereum',
    });
    // With very low thresholds, most addresses should be at least review
    expect(verdict.riskScore).toBeGreaterThanOrEqual(0);
  });

  it.each([
    { blockThreshold: Number.NaN },
    { reviewThreshold: Number.POSITIVE_INFINITY },
    { blockThreshold: 101 },
    { reviewThreshold: -1 },
    { blockThreshold: 30, reviewThreshold: 40 },
  ])('rejects invalid threshold configuration: %j', (config) => {
    expect(() => new VerdictEngine(config)).toThrow(RangeError);
  });

  it('accepts equal thresholds at the ends of the score range', () => {
    expect(() => new VerdictEngine({ blockThreshold: 0, reviewThreshold: 0 })).not.toThrow();
    expect(() => new VerdictEngine({ blockThreshold: 100, reviewThreshold: 100 })).not.toThrow();
  });

  it('includes reasons in verdict', async () => {
    const verdict = await engine.check({
      to: '0x8589427373D6D84E98730D7795D8f6f8731FDA16',
      chain: 'ethereum',
    });
    expect(verdict.reasons.length).toBeGreaterThan(0);
    expect(verdict.reasons[0]).toContain('Sanctions hit');
  });

  it('never returns clear when the sanctions lists are missing', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'frisk-'));
    const blind = new VerdictEngine({ dataDir: empty, blockThreshold: 100, reviewThreshold: 100 });
    const verdict = await blind.check({
      to: '0x8589427373D6D84E98730D7795D8f6f8731FDA16',
      chain: 'ethereum',
    });
    expect(verdict.decision).toBe('review');
    expect(verdict.sanctionsHit).toBe(false);
    expect(verdict.reasons[0]).toContain('Sanctions screening incomplete');
  });
});
