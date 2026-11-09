import { defineEnvVars } from '@sveltejs/kit/env';

// Unset variables become '' (callers only check truthiness / fall back).
const optional = (input: string | undefined) => input ?? '';

export const variables = defineEnvVars({
	PUBLIC_AIRTABLE_BASE_ID: { public: true, schema: optional },
	PUBLIC_AIRTABLE_TABLE_ID: { public: true, schema: optional },
	PUBLIC_AIRTABLE_VIEW_ID: { public: true, schema: optional },
	PUBLIC_API_URL: { public: true, schema: optional }
});
