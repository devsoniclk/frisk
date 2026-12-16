import type { DataSource } from './base.js';
import type { Chain, OFACEntry } from '../types.js';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const __filename = fileURLToPath(import.meta.url);
const __dirname = dirname(__filename);

export function parseOFACList(data: OFACEntry[]): Set<string> {
  return new Set(data.map(e => e.address.toLowerCase()));
}

export class OFACSource implements DataSource {
  private ethAddresses = new Set<string>();
  private solAddresses = new Set<string>();
  private entries: OFACEntry[] = [];
  private loaded = false;
  private readonly dataDir: string;

  constructor(dataDir: string = join(__dirname, '../../data')) {
    this.dataDir = dataDir;
    this.loadBundled();
  }

  private loadBundled(): void {
    try {
      const dataDir = this.dataDir;
      const ethData: OFACEntry[] = JSON.parse(readFileSync(join(dataDir, 'ofac-eth.json'), 'utf-8'));
      const solData: OFACEntry[] = JSON.parse(readFileSync(join(dataDir, 'ofac-sol.json'), 'utf-8'));
      this.entries = [...ethData, ...solData];
      this.ethAddresses = parseOFACList(ethData);
      this.solAddresses = parseOFACList(solData);
      this.loaded = true;
    } catch {
      // Keep any list loaded earlier. Callers check isLoaded() so a missing
      // list never reads as "screened and clean".
    }
  }

  /** True once the bundled lists have been read at least once. */
  isLoaded(): boolean {
    return this.loaded;
  }

  isMatch(address: string, chain: Chain): boolean {
    const lower = address.toLowerCase();
    if (chain === 'solana') {
      return this.solAddresses.has(lower);
    }
    return this.ethAddresses.has(lower);
  }

  refresh(): void {
    this.loadBundled();
  }

  getName(): string {
    return 'OFAC SDN';
  }

  getEntries(): OFACEntry[] {
    return this.entries;
  }

  getAddressCount(): number {
    return this.ethAddresses.size + this.solAddresses.size;
  }
}
