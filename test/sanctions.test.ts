import { describe, it, expect } from 'vitest';
import { SanctionsScreener } from '../src/sanctions.js';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('SanctionsScreener', () => {
  const screener = new SanctionsScreener();

  it('detects OFAC-sanctioned ETH address', async () => {
    const result = await screener.check('0x8589427373D6D84E98730D7795D8f6f8731FDA16', 'ethereum');
    expect(result.screened).toBe(true);
    expect(result.hit).toBe(true);
    expect(result.list).toBe('OFAC SDN');
    expect(result.reason).toContain('Tornado Cash');
  });

  it('detects OFAC address case-insensitively', async () => {
    const result = await screener.check('0x8589427373d6d84e98730d7795d8f6f8731fda16', 'ethereum');
    expect(result.hit).toBe(true);
  });

  it('detects community scam address', async () => {
    const result = await screener.check('0xdead000000000000000000000000000000000000', 'ethereum');
    expect(result.screened).toBe(true);
    expect(result.hit).toBe(true);
    expect(result.list).toBe('Community');
    expect(result.reason).toContain('ransomware');
  });

  it('returns no hit for clean address', async () => {
    const result = await screener.check('0x0000000000000000000000000000000000000001', 'ethereum');
    expect(result.screened).toBe(true);
    expect(result.hit).toBe(false);
  });

  it('retains community reports for the same address on different chains', async () => {
    const dataDir = mkdtempSync(join(tmpdir(), 'frisk-'));
    const address = '0x1111111111111111111111111111111111111111';
    const reports = [
      { address, chain: 'ethereum', category: 'phishing', source: 'first', added_date: '2024-01-01' },
      { address: address.toUpperCase(), chain: 'base', category: 'scam', source: 'second', added_date: '2024-01-02' },
    ];
    try {
      writeFileSync(join(dataDir, 'ofac-eth.json'), '[]');
      writeFileSync(join(dataDir, 'ofac-sol.json'), '[]');
      writeFileSync(join(dataDir, 'community-scams.json'), JSON.stringify(reports));
      const custom = new SanctionsScreener(dataDir);
      const ethereum = await custom.check(address, 'ethereum');
      const base = await custom.check(address, 'base');
      expect(ethereum.hit).toBe(true);
      expect(ethereum.reason).toContain('first');
      expect(base.hit).toBe(true);
      expect(base.reason).toContain('second');
      expect((await custom.check(address, 'polygon')).hit).toBe(false);

      writeFileSync(join(dataDir, 'community-scams.json'), JSON.stringify([
        ...reports,
        { address, chain: 'all', category: 'fraud', source: 'fallback', added_date: '2024-01-03' },
      ]));
      custom.refresh();
      expect((await custom.check(address, 'ethereum')).reason).toContain('first');
      expect((await custom.check(address, 'polygon')).reason).toContain('fallback');
    } finally {
      rmSync(dataDir, { recursive: true, force: true });
    }
  });

  it('returns stats', () => {
    const stats = screener.getStats();
    expect(stats.ofacCount).toBeGreaterThan(0);
    expect(stats.communityCount).toBeGreaterThan(0);
  });

  it('reports not screened when the lists cannot be loaded', async () => {
    const empty = mkdtempSync(join(tmpdir(), 'frisk-'));
    const missing = new SanctionsScreener(empty);
    const result = await missing.check('0x8589427373D6D84E98730D7795D8f6f8731FDA16', 'ethereum');
    expect(result.screened).toBe(false);
    expect(result.hit).toBe(false);
    expect(result.reason).toContain('OFAC SDN');
    expect(result.reason).toContain('Community');
  });
});
