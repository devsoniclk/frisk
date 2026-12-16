import type { DataSource } from './base.js';
import type { Chain, CommunityEntry } from '../types.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export class CommunitySource implements DataSource {
  private entries: CommunityEntry[] = [];
  private addressMap = new Map<string, CommunityEntry>();
  private loaded = false;
  private readonly dataDir: string;

  constructor(dataDir: string = join(__dirname, '../../data')) {
    this.dataDir = dataDir;
    this.loadBundled();
  }

  private loadBundled(): void {
    try {
      const entries: CommunityEntry[] = JSON.parse(readFileSync(join(this.dataDir, 'community-scams.json'), 'utf-8'));
      const addressMap = new Map<string, CommunityEntry>();
      for (const entry of entries) {
        addressMap.set(entry.address.toLowerCase(), entry);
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
    const entry = this.addressMap.get(address.toLowerCase());
    if (!entry) return false;
    // Match if chain matches or entry is chain-agnostic
    return entry.chain === chain || entry.chain === 'all';
  }

  getMatch(address: string): CommunityEntry | undefined {
    return this.addressMap.get(address.toLowerCase());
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
