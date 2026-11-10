// Types for imports that Vite plugins turn into data (see vite.config.ts).

// @sveltejs/enhanced-img only types imports that end in `?enhanced`; this
// covers ones with directives in front, like `?w=1920;1080&enhanced`.
declare module '*&enhanced' {
	import type { Picture } from '@sveltejs/enhanced-img';

	const value: Picture;
	export default value;
}

// YAML files are parsed at build time; the shape depends on the file.
declare module '*.yaml' {
	const value: unknown;
	export default value;
}
