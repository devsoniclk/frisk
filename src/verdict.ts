import type { Chain, Decision, Verdict } from './types.js';
import { SanctionsScreener } from './sanctions.js';
import { WalletRiskScorer } from './risk.js';

export interface VerdictConfig {
  blockThreshold: number;
  reviewThreshold: number;
  /** Folder holding the bundled sanctions lists. Defaults to the package's `data` folder. */
  dataDir?: string;
}

const SUPPORTED_CHAINS = new Set<Chain>(['ethereum', 'base', 'arbitrum', 'optimism', 'polygon', 'solana']);

const DEFAULT_CONFIG: VerdictConfig = {
  blockThreshold: 70,
  reviewThreshold: 40,
};

export interface CheckParams {
  to: string;
  amount?: number;
  token?: string;
  chain: Chain;
}

export class VerdictEngine {
  private sanctions: SanctionsScreener;
  private riskScorer: WalletRiskScorer;
  private config: VerdictConfig;

  constructor(config?: Partial<VerdictConfig>) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    const { blockThreshold, reviewThreshold } = this.config;
    if (
      !Number.isFinite(blockThreshold) ||
      !Number.isFinite(reviewThreshold) ||
      reviewThreshold < 0 ||
      blockThreshold > 100 ||
      reviewThreshold > blockThreshold
    ) {
      throw new RangeError('Thresholds must satisfy 0 <= reviewThreshold <= blockThreshold <= 100');
    }
    this.sanctions = new SanctionsScreener(this.config.dataDir);
    this.riskScorer = new WalletRiskScorer();
  }

  async check({ to, chain }: CheckParams): Promise<Verdict> {
    if (!SUPPORTED_CHAINS.has(chain)) {
      throw new TypeError('Unsupported screening chain');
    }
    if (
      typeof to !== 'string' || to.length === 0 ||
      (chain !== 'solana' && (to.length !== 42 || !/^0x[0-9a-fA-F]{40}$/.test(to)))
    ) {
      throw new TypeError('Invalid recipient address');
    }

    const reasons: string[] = [];
    let sanctionsHit = false;

    // Sanctions screening
    const sanctionsResult = await this.sanctions.check(to, chain);
    if (sanctionsResult.hit) {
      sanctionsHit = true;
      reasons.push(`Sanctions hit: [${sanctionsResult.list}] ${sanctionsResult.reason}`);
    }

    // Risk scoring
    const riskResult = await this.riskScorer.score(to, chain);
    for (const factor of riskResult.factors) {
      if (factor.score > 50) {
        reasons.push(`Risk factor [${factor.name}]: ${factor.detail} (score: ${factor.score})`);
      }
    }

    // Decision logic
    let decision: Decision = 'clear';
    if (sanctionsHit) {
      decision = 'block';
    } else if (riskResult.score > this.config.blockThreshold) {
      decision = 'block';
      reasons.unshift(`Risk score ${riskResult.score} exceeds block threshold ${this.config.blockThreshold}`);
    } else if (riskResult.score > this.config.reviewThreshold) {
      decision = 'review';
      reasons.unshift(`Risk score ${riskResult.score} exceeds review threshold ${this.config.reviewThreshold}`);
    }

    // Fail closed: without the sanctions lists the address cannot be called clear.
    if (!sanctionsResult.screened) {
      if (decision === 'clear') decision = 'review';
      reasons.unshift(`Sanctions screening incomplete: ${sanctionsResult.reason ?? 'lists unavailable'}`);
    }

    return {
      decision,
      reasons,
      riskScore: riskResult.score,
      sanctionsHit,
    };
  }

  refresh(): void {
    this.sanctions.refresh();
  }
}
