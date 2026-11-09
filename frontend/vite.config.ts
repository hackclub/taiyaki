import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			preprocess: vitePreprocess({ script: true }),
			adapter: adapter(),
			// adapter-node no longer reads ORIGIN at runtime, so it's baked in at
			// build time (the Dockerfile defaults it to the production origin).
			// Unset in dev, where the origin comes from the request.
			paths: { origin: process.env.ORIGIN || undefined }
		})
	]
});
