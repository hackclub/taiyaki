import { api, type components } from '#lib/api/index.ts';

type UrlCheckResponse = components['schemas']['UrlCheckResponse'];
export type UrlCheckType = 'url' | 'repo';

const RESULT_TTL_MS = 30_000;
const inFlightChecks = new Map<string, Promise<UrlCheckResponse | null>>();
const recentChecks = new Map<
	string,
	{ result: UrlCheckResponse | null; expiresAt: number }
>();

/** Share concurrent and recent checks across UserInfo, the iframe, and checklist. */
export function checkUrl(url: string, type: UrlCheckType = 'url') {
	const key = `${type}:${url}`;
	const recent = recentChecks.get(key);
	if (recent && recent.expiresAt > Date.now()) return Promise.resolve(recent.result);

	const inFlight = inFlightChecks.get(key);
	if (inFlight) return inFlight;

	const request = api
		.GET('/api/utils/check-url', {
			params: { query: { url, type } },
			cache: 'no-store',
		})
		.then(({ data, error }) => (error ? null : (data ?? null)))
		.catch(() => null)
		.then((result) => {
			recentChecks.set(key, { result, expiresAt: Date.now() + RESULT_TTL_MS });
			return result;
		})
		.finally(() => inFlightChecks.delete(key));

	inFlightChecks.set(key, request);
	return request;
}
