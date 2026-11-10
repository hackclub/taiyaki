import adapter from '@sveltejs/adapter-node';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import { enhancedImages } from '@sveltejs/enhanced-img';
import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig, type Plugin } from 'vite';
import yaml from 'js-yaml';

// Turns `import data from './file.yaml'` into the parsed data at build time,
// so the YAML parser never ships to the browser.
function yamlData(): Plugin {
	return {
		name: 'taiyaki:yaml-data',
		transform: {
			filter: { id: /\.ya?ml$/ },
			handler(code) {
				return { code: `export default ${JSON.stringify(yaml.load(code) ?? null)};`, map: null };
			}
		}
	};
}

export default defineConfig({
	plugins: [
		tailwindcss(),
		yamlData(),
		// <enhanced:img> → AVIF/WebP at several widths; has to come before sveltekit()
		enhancedImages(),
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
