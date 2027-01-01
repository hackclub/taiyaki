import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

interface GitHubCommit {
  sha: string;
  message: string;
  authorName: string;
  authorLogin: string;
  date: string;
  url: string;
  additions: number;
  deletions: number;
}

export interface GitHubRepoInfo {
  name: string;
  fullName: string;
  description: string | null;
  language: string | null;
  license: string | null;
  stars: number;
  forks: number;
  openIssues: number;
  pullRequests: number;
  createdAt: string;
  pushedAt: string;
  commits: GitHubCommit[];
}

type CommitStats = { additions?: number; deletions?: number } | null;

const GH_PROXY_BASE_URL = 'https://gh-proxy.hackclub.com/gh';
const GITHUB_API_BASE_URL = 'https://api.github.com';

/**
 * Talks to GitHub through Hack Club's gh-proxy (https://gh-proxy.hackclub.com),
 * which forwards to api.github.com with a pool of donated tokens and caches
 * GETs for 5 minutes. It limits each key to 10 requests a second, so every call
 * here is spaced to stay under that, and a 429 is retried after its
 * Retry-After.
 */
@Injectable()
export class GitHubService implements OnModuleInit {
  private readonly logger = new Logger(GitHubService.name);
  private apiKey: string | null = null;

  /**
   * Most pages of commits (100 each) read from one repo. `repoUrl` is whatever
   * the student typed, so without a cap a link to a huge repo (the Linux
   * kernel has over a million commits) would hold thousands of pages in memory
   * and queue every other reviewer's GitHub lookup behind it.
   */
  private readonly MAX_COMMIT_PAGES = 10;
  /** Only the newest commits get +/- stats: each one is its own request. */
  private readonly COMMIT_STATS_LIMIT = 100;
  private readonly COMMIT_STATS_BATCH_SIZE = 8;
  /** gh-proxy allows 10 req/s per key; leave a little headroom. */
  private readonly MIN_REQUEST_INTERVAL_MS = 110;
  private readonly MAX_RETRIES = 3;
  private nextSlot = 0;

  constructor(private configService: ConfigService) {}

  onModuleInit() {
    this.apiKey = this.configService.get<string>('GH_PROXY_API_KEY') || null;
    if (!this.apiKey) {
      this.logger.warn(
        'No GH_PROXY_API_KEY configured — GitHub API calls go straight to api.github.com unauthenticated (60 req/hr)',
      );
    }
  }

  /** Wait for the next free request slot, to stay under the proxy's per-key limit */
  private async waitForSlot(): Promise<void> {
    const now = Date.now();
    const slot = Math.max(now, this.nextSlot);
    this.nextSlot = slot + this.MIN_REQUEST_INTERVAL_MS;
    if (slot > now) await new Promise((r) => setTimeout(r, slot - now));
  }

  /**
   * GET a GitHub REST path (e.g. `/repos/o/r`) through gh-proxy, or straight
   * from api.github.com when no proxy key is set. The path is always appended
   * to a fixed host, so nothing here can be pointed elsewhere.
   */
  private async githubFetch(path: string): Promise<Response> {
    if (!path.startsWith('/')) throw new Error(`Bad GitHub path: ${path}`);
    const base = this.apiKey ? GH_PROXY_BASE_URL : GITHUB_API_BASE_URL;
    const target = new URL(base + path);
    if (target.protocol !== 'https:' || target.host !== new URL(base).host) {
      throw new Error(`Refusing to fetch non-GitHub URL: ${target.host}`);
    }

    const headers: Record<string, string> = {
      Accept: 'application/vnd.github+json',
      'User-Agent': 'Taiyaki-Review-Bot',
    };
    if (this.apiKey) headers['X-API-Key'] = this.apiKey;

    for (let attempt = 0; ; attempt++) {
      await this.waitForSlot();
      const res = await fetch(target, { headers });
      if (res.status !== 429 || attempt >= this.MAX_RETRIES) return res;

      const retryAfter = Number(res.headers.get('retry-after'));
      const delayMs =
        Number.isFinite(retryAfter) && retryAfter > 0
          ? retryAfter * 1000
          : 500 * 2 ** attempt;
      this.logger.warn(
        `GitHub request rate limited (429), retrying in ${delayMs}ms: ${path}`,
      );
      await res.body?.cancel();
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }

  /**
   * Parse owner/repo from a GitHub URL. Returns null if invalid.
   * Both parts are checked against GitHub's own name rules, since they end up
   * in request URLs: nothing that could change the path or host gets through.
   */
  private parseRepoUrl(
    repoUrl: string,
  ): { owner: string; repo: string } | null {
    const match = repoUrl.match(/github\.com\/([^/?#]+)\/([^/?#]+)/);
    if (!match) return null;
    const owner = match[1];
    const repo = match[2].replace(/\.git$/, '');
    if (!/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/.test(owner)) return null;
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(repo) || /^\.+$/.test(repo)) {
      return null;
    }
    return {
      owner: encodeURIComponent(owner),
      repo: encodeURIComponent(repo),
    };
  }

  /** Fetch full repo info including stats, commits, and line diffs. */
  async getRepoInfo(
    repoUrl: string,
  ): Promise<{ data: GitHubRepoInfo | null; error?: string }> {
    const parsed = this.parseRepoUrl(repoUrl);
    if (!parsed) return { data: null, error: 'Invalid GitHub URL' };
    const { owner, repo } = parsed;

    try {
      const repoPath = `/repos/${owner}/${repo}`;
      const [repoRes, pullsRes] = await Promise.all([
        this.githubFetch(repoPath),
        this.githubFetch(`${repoPath}/pulls?state=open&per_page=1`),
      ]);

      const repoData = await repoRes.json().catch(() => ({}));
      if (!repoRes.ok) {
        const errorMsg = this.describeApiError(repoRes, repoData);
        this.logger.error(
          `GitHub repo API error (${repoRes.status}): ${JSON.stringify(repoData)}`,
        );
        return { data: null, error: errorMsg };
      }

      const pullsData = await pullsRes.json().catch(() => null);
      if (!pullsRes.ok) {
        this.logger.warn(
          `GitHub pulls API error (${pullsRes.status}): ${JSON.stringify(pullsData)}`,
        );
      }

      const allCommitsRaw = await this.fetchAllCommits(owner, repo);
      const commits = await this.fetchCommitStats(owner, repo, allCommitsRaw);

      return {
        data: {
          name: repoData.name,
          fullName: repoData.full_name,
          description: repoData.description,
          language: repoData.language,
          license: repoData.license?.spdx_id ?? null,
          stars: repoData.stargazers_count ?? 0,
          forks: repoData.forks_count ?? 0,
          openIssues: repoData.open_issues_count ?? 0,
          pullRequests: Array.isArray(pullsData) ? pullsData.length : 0,
          createdAt: repoData.created_at,
          pushedAt: repoData.pushed_at,
          commits,
        },
      };
    } catch (error) {
      this.logger.error(`GitHub repo fetch failed for ${repoUrl}: ${error}`);
      return { data: null, error: 'Failed to reach GitHub API' };
    }
  }

  /**
   * Turn an error response into a human-readable message. gh-proxy's own
   * errors look like `{ error: { code, message } }`; anything else is GitHub's.
   */
  private describeApiError(
    response: Response,
    body: { message?: string; error?: { code?: string; message?: string } },
  ): string {
    const proxyError = body?.error;
    if (proxyError?.code) {
      if (proxyError.code === 'RATE_LIMIT_EXCEEDED') {
        return 'GitHub proxy is busy — try again in a moment';
      }
      return `GitHub proxy error (${proxyError.code}): ${proxyError.message ?? 'unknown'}`;
    }
    if (response.status === 403 || response.status === 429) {
      const resetHeader = response.headers.get('x-ratelimit-reset');
      if (resetHeader) {
        const resetDate = new Date(Number(resetHeader) * 1000);
        return `GitHub rate limit exceeded — resets at ${resetDate.toLocaleTimeString()}`;
      }
      return 'GitHub rate limit exceeded';
    }
    if (response.status === 404) {
      return 'Repository not found (404)';
    }
    const msg = typeof body?.message === 'string' ? body.message : 'unknown';
    return `GitHub API error ${response.status}: ${msg}`;
  }

  /**
   * Paginate through the commits on the default branch (newest first), up to
   * MAX_COMMIT_PAGES pages. Older commits than that are left out.
   */
  private async fetchAllCommits(owner: string, repo: string): Promise<any[]> {
    const allCommits: any[] = [];
    const perPage = 100;

    for (let page = 1; ; page++) {
      if (page > this.MAX_COMMIT_PAGES) {
        this.logger.warn(
          `${owner}/${repo} has more than ${allCommits.length} commits; showing only the newest`,
        );
        break;
      }
      const response = await this.githubFetch(
        `/repos/${owner}/${repo}/commits?per_page=${perPage}&page=${page}`,
      );
      if (!response.ok) {
        const errorBody: unknown = await response.json().catch(() => null);
        this.logger.error(
          `GitHub commits API error (${response.status}) for ${owner}/${repo} page ${page}: ${JSON.stringify(errorBody)}`,
        );
        break;
      }

      const pageData = await response.json();
      if (!Array.isArray(pageData) || pageData.length === 0) break;

      allCommits.push(...pageData);
      if (pageData.length < perPage) break;
    }

    return allCommits;
  }

  /** Fetch one commit's additions/deletions, or null if it can't be had */
  private async fetchOneCommitStats(
    owner: string,
    repo: string,
    sha: string,
  ): Promise<CommitStats> {
    if (!/^[0-9a-f]{7,64}$/i.test(sha)) return null;
    try {
      const r = await this.githubFetch(
        `/repos/${owner}/${repo}/commits/${sha}`,
      );
      if (!r.ok) {
        this.logger.warn(`GitHub commit stats error (${r.status}) for ${sha}`);
        await r.body?.cancel();
        return null;
      }
      const detail = await r.json();
      return detail?.stats ?? null;
    } catch (err) {
      this.logger.warn(`GitHub commit stats fetch failed: ${err}`);
      return null;
    }
  }

  /**
   * Attach +/- line stats to the newest COMMIT_STATS_LIMIT commits. Each one
   * is a separate request, so older commits are listed without stats rather
   * than spending minutes of the proxy's rate limit on a long history.
   */
  private async fetchCommitStats(
    owner: string,
    repo: string,
    commits: any[],
  ): Promise<GitHubCommit[]> {
    const stats = new Array<CommitStats>(commits.length).fill(null);
    const withStats = Math.min(commits.length, this.COMMIT_STATS_LIMIT);

    for (
      let start = 0;
      start < withStats;
      start += this.COMMIT_STATS_BATCH_SIZE
    ) {
      const end = Math.min(start + this.COMMIT_STATS_BATCH_SIZE, withStats);
      const batch = await Promise.all(
        commits
          .slice(start, end)
          .map((c) => this.fetchOneCommitStats(owner, repo, String(c.sha))),
      );
      batch.forEach((s, i) => (stats[start + i] = s));
    }

    return commits.map((c, i) => ({
      sha: c.sha,
      message: c.commit?.message?.split('\n')[0] ?? '',
      authorName: c.commit?.author?.name ?? 'Unknown',
      authorLogin: c.author?.login ?? c.commit?.author?.name ?? 'unknown',
      date: c.commit?.author?.date ?? '',
      url: c.html_url ?? '',
      additions: stats[i]?.additions ?? 0,
      deletions: stats[i]?.deletions ?? 0,
    }));
  }

  /**
   * Fetch raw README content from a repo. Asks GitHub's README endpoint first
   * (it knows the default branch and any filename), then falls back to
   * raw.githubusercontent.com across common branch names and casings.
   */
  async getReadmeContent(repoUrl: string): Promise<string | null> {
    const parsed = this.parseRepoUrl(repoUrl);
    if (!parsed) return null;
    const { owner, repo } = parsed;

    try {
      const res = await this.githubFetch(`/repos/${owner}/${repo}/readme`);
      if (res.ok) {
        const body = await res.json();
        if (typeof body?.content === 'string' && body.encoding === 'base64') {
          return Buffer.from(body.content, 'base64').toString('utf8');
        }
      } else {
        await res.body?.cancel();
      }
    } catch (err) {
      this.logger.warn(`GitHub README API fetch failed for ${repoUrl}: ${err}`);
    }

    const branches = ['main', 'master'];
    const filenames = ['README.md', 'readme.md', 'Readme.md'];

    for (const branch of branches) {
      for (const filename of filenames) {
        try {
          const url = new URL(
            `/${owner}/${repo}/refs/heads/${branch}/${filename}`,
            'https://raw.githubusercontent.com',
          );
          if (url.host !== 'raw.githubusercontent.com') continue;
          const response = await fetch(url);
          if (response.ok) return response.text();
        } catch {
          // Try next combination
        }
      }
    }

    return null;
  }
}
