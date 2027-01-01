import type { Chain, SanctionsResult } from './types.js';
import { OFACSource } from './sources/ofac.js';
import { CommunitySource } from './sources/community.js';

export class SanctionsScreener {
  private ofac: OFACSource;
  private community: CommunitySource;

  /** @param dataDir Folder holding the bundled lists. Defaults to the package's `data` folder. */
  constructor(dataDir?: string) {
    this.ofac = new OFACSource(dataDir);
    this.community = new CommunitySource(dataDir);
  }

  async check(address: string, chain: Chain): Promise<SanctionsResult> {
    const normalized = address.toLowerCase();

    // Check OFAC first (higher priority)
    if (this.ofac.isMatch(normalized, chain)) {
      const entry = this.ofac.getEntries().find(e => e.address.toLowerCase() === normalized);
      return {
        screened: true,
        hit: true,
        list: 'OFAC SDN',
        reason: entry?.reason ?? 'Listed on OFAC SDN list',
      };
    }

    // Check community scam database
    if (this.community.isMatch(normalized, chain)) {
      const match = this.community.getMatch(normalized, chain);
      return {
        screened: true,
        hit: true,
        list: 'Community',
        reason: `Category: ${match?.category ?? 'unknown'} (source: ${match?.source ?? 'unknown'})`,
      };
    }

    // A list that could not be read is not a clean result.
    const missing = [
      ...(this.ofac.isLoaded() ? [] : ['OFAC SDN']),
      ...(this.community.isLoaded() ? [] : ['Community']),
    ];
    if (missing.length > 0) {
      return {
        screened: false,
        hit: false,
        reason: `Could not load sanctions list: ${missing.join(', ')}`,
      };
    }

    return { screened: true, hit: false };
  }

  refresh(): void {
    this.ofac.refresh();
    this.community.refresh();
  }

  getStats(): { ofacCount: number; communityCount: number } {
    return {
      ofacCount: this.ofac.getAddressCount(),
      communityCount: this.community.getAddressCount(),
    };
  }
}
