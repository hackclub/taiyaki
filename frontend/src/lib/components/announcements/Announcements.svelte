<script lang="ts">
	import { onMount } from 'svelte';
	import { announcements, unreadCount } from '#lib/store/announcementsCache.ts';
	import Markdown from './Markdown.svelte';

	onMount(() => {
		announcements.load();
	});

	// Opening an announcement marks it read.
	function onToggle(e: Event, id: number, isRead: boolean) {
		if ((e.currentTarget as HTMLDetailsElement).open && !isRead) announcements.markRead(id);
	}
</script>

{#if $announcements.items.length > 0}
	<section class="tk-card tk-card--grass" style:margin-bottom="40px">
		<h2>
			Announcements
			{#if $unreadCount > 0}<span class="tk-tag tk-tag--grass">{$unreadCount} new</span>{/if}
		</h2>
		<ul class="tk-list">
			{#each $announcements.items as a (a.announcementId)}
				<li style:display="block">
					<details
						open={a.showOnOpen && !a.isRead}
						ontoggle={(e) => onToggle(e, a.announcementId, a.isRead)}
					>
						<summary>
							{a.isRead ? '' : '(new) '}{a.title}, {new Date(a.createdAt).toLocaleDateString()}
						</summary>
						<p>{a.previewText}</p>
						<Markdown source={a.body} />
					</details>
				</li>
			{/each}
		</ul>
	</section>
{/if}
