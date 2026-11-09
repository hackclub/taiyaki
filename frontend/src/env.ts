import { defineEnvVars } from '@sveltejs/kit/env';

// Unset variables become '' (callers only compare to 'true' / fall back).
const optional = (input: string | undefined) => input ?? '';

export const variables = defineEnvVars({
	PUBLIC_ENABLE_ONBOARDING: { public: true, schema: optional },
	PUBLIC_API_URL: { public: true, schema: optional }
});
