import { Injectable, Logger } from '@nestjs/common';

interface ManifestSubmission {
  submissionId: string;
  ysws: string | null;
  yswsName: string | null;
  shipStatus: 'draft' | 'shipped';
  hoursShipped: number | null;
  airtableRecord: string | null;
  approvedAt: string | null;
  shippedAt: string | null;
  createdAt: string;
}

export interface ManifestProject {
  projectId: string;
  codeUrl: string;
  createdAt: string;
  submissions: ManifestSubmission[];
  warning?: string;
}

type ShipsEntry = {
  id: string;
  ysws: string | null;
  approved_at: number | null;
  code_url: string | null;
  hours: number | null;
  slack_id?: string | null;
};

@Injectable()
export class ManifestService {
  private readonly logger = new Logger(ManifestService.name);
  private readonly baseUrl: string;
  private readonly enabled: boolean;
  private readonly cacheTtlMs: number;
  private entriesCache: { data: ShipsEntry[]; expiresAt: number } | null = null;
  private entriesInFlight: Promise<ShipsEntry[] | null> | null = null;

  constructor() {
    this.baseUrl = (
      process.env.SHIPS_BASE_URL || 'https://ships.hackclub.com'
    ).replace(/\/$/, '');
    this.enabled = process.env.SHIPS_ENABLED !== 'false';
    const ttl = Number(process.env.SHIPS_CACHE_TTL_MS || 10 * 60 * 1000);
    this.cacheTtlMs = Number.isFinite(ttl) && ttl > 0 ? ttl : 10 * 60 * 1000;

    if (!this.enabled) {
      this.logger.warn('Ships lookup disabled (SHIPS_ENABLED=false)');
    } else {
      this.logger.log(`Ships lookup enabled — base=${this.baseUrl}`);
    }
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Ships has no draft-registration endpoint; keep this as a no-op so existing
   * call sites don't need to change.
   */
  createDraft(_codeUrl: string): Promise<ManifestProject | null> {
    void _codeUrl;
    return Promise.resolve(null);
  }

  /**
   * Look up a project by its codeUrl in the Ships YSWS entries feed.
   * Returns null when no matching entry exists or on error so callers can
   * degrade gracefully.
   */
  async lookup(codeUrl: string): Promise<ManifestProject | null> {
    if (!this.enabled) return null;
    const needle = this.normalizeCodeUrl(codeUrl);
    if (!needle) return null;

    const entries = await this.getEntries();
    if (!entries) return null;

    const matches = entries.filter(
      (e) => this.normalizeCodeUrl(e.code_url) === needle,
    );
    if (matches.length === 0) return null;

    return {
      projectId: needle,
      codeUrl,
      createdAt: this.toSubmission(matches[0]).createdAt,
      submissions: matches.map((e) => this.toSubmission(e)),
    };
  }

  async lookupBySlackId(
    slackId: string,
    excludeCodeUrl?: string | null,
  ): Promise<ManifestSubmission[]> {
    if (!this.enabled) return [];
    const needle = slackId.trim();
    if (!needle) return [];
    const exclude = this.normalizeCodeUrl(excludeCodeUrl);

    const entries = await this.getEntries();
    if (!entries) return [];

    return entries
      .filter((e) => (e.slack_id ?? '').trim() === needle)
      .filter((e) => !exclude || this.normalizeCodeUrl(e.code_url) !== exclude)
      .map((e) => this.toSubmission(e))
      .sort((a, b) => {
        const ad = Date.parse(a.approvedAt ?? a.createdAt) || 0;
        const bd = Date.parse(b.approvedAt ?? b.createdAt) || 0;
        return bd - ad;
      });
  }

  private toSubmission(e: ShipsEntry): ManifestSubmission {
    const approvedMs =
      typeof e.approved_at === 'number'
        ? e.approved_at > 1e11
          ? e.approved_at
          : e.approved_at * 1000
        : null;
    const approvedAt = approvedMs ? new Date(approvedMs).toISOString() : null;
    return {
      submissionId: e.id,
      ysws: e.ysws,
      yswsName: e.ysws,
      shipStatus: approvedAt ? 'shipped' : 'draft',
      hoursShipped: e.hours,
      airtableRecord: e.id,
      approvedAt,
      shippedAt: approvedAt,
      createdAt: approvedAt ?? new Date(0).toISOString(),
    };
  }

  private normalizeCodeUrl(value?: string | null): string | null {
    const raw = (value ?? '').trim();
    if (!raw) return null;
    try {
      const url = new URL(raw);
      url.hash = '';
      url.search = '';
      const path = url.pathname.replace(/\/+$/, '').replace(/\.git$/i, '');
      return `${url.protocol.toLowerCase()}//${url.host.toLowerCase()}${path}`;
    } catch {
      return raw
        .toLowerCase()
        .replace(/\/+$/, '')
        .replace(/\.git$/i, '');
    }
  }

  private async getEntries(): Promise<ShipsEntry[] | null> {
    if (this.entriesCache && this.entriesCache.expiresAt > Date.now()) {
      return this.entriesCache.data;
    }
    if (this.entriesInFlight !== null) return this.entriesInFlight;

    const inFlight = this.fetchEntries()
      .then((data) => {
        if (data) {
          this.entriesCache = { data, expiresAt: Date.now() + this.cacheTtlMs };
        }
        return data;
      })
      .finally(() => {
        this.entriesInFlight = null;
      });

    this.entriesInFlight = inFlight;
    return inFlight;
  }

  private async fetchEntries(): Promise<ShipsEntry[] | null> {
    try {
      const response = await fetch(`${this.baseUrl}/api/v1/ysws_entries`);
      if (!response.ok) {
        this.logger.error(`Ships entries fetch failed (${response.status})`);
        return this.entriesCache?.data ?? null;
      }
      const data = (await response.json()) as unknown;
      if (!Array.isArray(data)) {
        this.logger.error('Ships entries response was not an array');
        return this.entriesCache?.data ?? null;
      }
      return data as ShipsEntry[];
    } catch (error) {
      this.logger.error('Ships entries request threw', error);
      return this.entriesCache?.data ?? null;
    }
  }
}
