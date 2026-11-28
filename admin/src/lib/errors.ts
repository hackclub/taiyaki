/**
 * Human-readable text for a failed API call or a caught exception.
 *
 * The backend's global exception filter (backend/src/http-exception.filter.ts)
 * answers every error with `{ success: false, error: string | string[] }` —
 * class-validator failures arrive as an array — and openapi-fetch hands that
 * body back as `error`. So `error.error` is read first, then `.message`
 * (thrown `Error`s and any other shape), then `fallback`.
 */
export function errorMessage(error: unknown, fallback: string): string {
	if (typeof error === 'string') return error.trim() ? error : fallback;
	if (error && typeof error === 'object') {
		const body = error as { error?: unknown; message?: unknown };
		return readText(body.error) ?? readText(body.message) ?? fallback;
	}
	return fallback;
}

function readText(value: unknown): string | null {
	if (typeof value === 'string') return value.trim() ? value : null;
	if (Array.isArray(value)) {
		const parts = value.filter((v): v is string => typeof v === 'string' && v.trim() !== '');
		return parts.length > 0 ? parts.join('; ') : null;
	}
	return null;
}
