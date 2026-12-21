import * as dotenv from 'dotenv';
import * as path from 'path';
import { ROBERT_API_VERSION } from './robert-config';

// Load .env from backend root before anything else
dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const BASE_URL = (
  process.env.ROBERT_API_BASE_URL || 'https://telescreen.hackclub.com'
).replace(/\/+$/, '');
const API_KEY = process.env.ROBERT_API_KEY || '';
const API = `${BASE_URL}/api/v1/ysws`;

function headers() {
  return {
    Authorization: `Bearer ${API_KEY}`,
    'Robert-Version': ROBERT_API_VERSION,
    'Content-Type': 'application/json',
  };
}

/**
 * Integration tests for Robert, Telescreen's YSWS review API.
 * These hit the real API with the event key in backend/.env — run manually,
 * not in CI. The project they create is deleted at the end (an unreviewed
 * project can be withdrawn). Skipped when ROBERT_API_KEY is unset.
 *
 * Usage: pnpm --filter backend test fraud-review.integration --runInBand
 */
const describeIfConfigured = API_KEY ? describe : describe.skip;

describeIfConfigured('Robert fraud review API (integration)', () => {
  let robertProjectId: string;
  const externalId = `integration-test-${Date.now()}`;

  it('submits a project and gets an id back', async () => {
    const response = await fetch(`${API}/projects`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        name: 'evangan.com',
        kind: 'hackatime',
        codeUrl: 'https://github.com/evan-gan/evangan.com',
        demoUrl: 'https://evangan.com',
        submitter: { slackId: 'U05D1G4H754' },
        hackatimeProjects: ['evangan.com'],
        externalId,
      }),
    });
    const data = (await response.json()) as {
      id: string;
      state: string;
      created: boolean;
    };

    expect(response.status).toBe(201);
    expect(data.created).toBe(true);
    expect(data.state).toBe('awaiting_review');
    robertProjectId = data.id;
  });

  it('returns the same project when the externalId is sent again', async () => {
    const response = await fetch(`${API}/projects`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({
        name: 'evangan.com',
        kind: 'hackatime',
        codeUrl: 'https://github.com/evan-gan/evangan.com',
        submitter: { slackId: 'U05D1G4H754' },
        hackatimeProjects: ['evangan.com'],
        externalId,
      }),
    });
    const data = (await response.json()) as { id: string; created: boolean };

    expect(response.status).toBe(200);
    expect(data.created).toBe(false);
    expect(data.id).toBe(robertProjectId);
  });

  it('lists it under awaiting_review and reads it back', async () => {
    const list = await fetch(
      `${API}/projects?state=awaiting_review&limit=100`,
      { headers: headers() },
    );
    expect(list.ok).toBe(true);
    const listData = (await list.json()) as {
      projects: Array<{ id: string; externalId: string | null }>;
    };
    expect(listData.projects.some((p) => p.id === robertProjectId)).toBe(true);

    const read = await fetch(`${API}/projects/${robertProjectId}`, {
      headers: headers(),
    });
    expect(read.ok).toBe(true);
    const readData = (await read.json()) as {
      project: { externalId: string; state: string };
    };
    expect(readData.project.externalId).toBe(externalId);
    expect(readData.project.state).toBe('awaiting_review');
  });

  it('refuses an outcome before fraud review', async () => {
    const response = await fetch(`${API}/projects/${robertProjectId}/outcome`, {
      method: 'POST',
      headers: headers(),
      body: JSON.stringify({ status: 'approved' }),
    });
    expect(response.status).toBe(409);
  });

  it('withdraws the unreviewed project', async () => {
    const response = await fetch(`${API}/projects/${robertProjectId}`, {
      method: 'DELETE',
      headers: headers(),
      body: JSON.stringify({ signedOffBy: 'Taiyaki integration test' }),
    });
    expect(response.ok).toBe(true);
  });
});
