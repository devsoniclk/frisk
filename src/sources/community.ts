import type { DataSource } from './base.js';
import type { Chain, CommunityEntry } from '../types.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export class CommunitySource implements DataSource {
  private entries: CommunityEntry[] = [];
  private addressMap = new Map<string, CommunityEntry[]>();
  private loaded = false;
  private readonly dataDir: string;

  constructor(dataDir: string = join(__dirname, '../../data')) {
    this.dataDir = dataDir;
    this.loadBundled();
  }

  private loadBundled(): void {
    try {
      const entries: CommunityEntry[] = JSON.parse(readFileSync(join(this.dataDir, 'community-scams.json'), 'utf-8'));
      const addressMap = new Map<string, CommunityEntry[]>();
      for (const entry of entries) {
        const key = entry.address.toLowerCase();
        const reports = addressMap.get(key) ?? [];
        reports.push(entry);
        addressMap.set(key, reports);
      }
      this.entries = entries;
      this.addressMap = addressMap;
      this.loaded = true;
    } catch {
      // Keep any list loaded earlier. Callers check isLoaded().
    }
  }

  /** True once the bundled list has been read at least once. */
  isLoaded(): boolean {
    return this.loaded;
  }

  isMatch(address: string, chain: Chain): boolean {
    return this.getMatch(address, chain) !== undefined;
  }

  getMatch(address: string, chain?: Chain): CommunityEntry | undefined {
    const reports = this.addressMap.get(address.toLowerCase());
    if (!reports) return undefined;
    if (chain === undefined) return reports[reports.length - 1];
    // Prefer the latest chain-specific report over a chain-agnostic report.
    let fallback: CommunityEntry | undefined;
    for (let i = reports.length - 1; i >= 0; i--) {
      const entry = reports[i];
      if (entry.chain === chain) return entry;
      if (!fallback && entry.chain === 'all') fallback = entry;
    }
    return fallback;
  }

  refresh(): void {
    this.loadBundled();
  }

  getName(): string {
    return 'Community Scam DB';
  }

  getEntries(): CommunityEntry[] {
    return this.entries;
  }

  getAddressCount(): number {
    return this.addressMap.size;
  }
}
