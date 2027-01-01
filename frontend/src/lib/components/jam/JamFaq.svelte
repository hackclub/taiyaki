<script lang="ts">
	// Questions about entering the jam, at the bottom of the "your entry" tab.
	// Drawn like the main FAQ (FAQ.svelte), but written here rather than in
	// the admin dashboard, since they're only about the jam.
	const ITEMS: { question: string; answer: string }[] = [
		{
			question: 'Which projects can I enter?',
			answer:
				"You can only enter a project that was created and worked on during the Jam. So from Kickoff (December 13, 12:00 ET) to project submissions (December 20, 12:00PM ET). Remember that there's a theme!",
		},
		{
			question: 'Do I have to wait for my ship to be approved?',
			answer:
				"No, any project that was submitted by the deadline counts! We'll be reviewing them on a rolling basis throughout the jam.",
		},
		{
			question: 'How do teams work?',
			answer:
				'You can make a game in a team with up to 3 people. If your team wins the stipend prize, it must be split amongst all of you - the $100 stipend. I recommend going solo or having a smaller team so you can log more hours to qualify.',
		},
		{
			question: 'Can I enter more than one game?',
			answer: 'No, you can only submit one game to the Taiyaki jam.',
		},
		{
			question: 'Can I change my entry before the deadline?',
			answer: 'Yes, you can make any changes or edits to your entry before the project submission deadline.',
		},
		{
			question: 'Who can vote, and when?',
			answer:
				'Voting runs from when submissions close until Dec 21, 9:00 PM ET. Anyone who submitted a game to the Taiyaki jam can vote.',
		},
	];
</script>

<!-- one dropdown per question: tap the question to show its answer -->
<div class="faq">
	{#each ITEMS as item (item.question)}
		<details>
			<summary>
				<span class="question">{item.question}</span>
				<span class="sign" aria-hidden="true"></span>
			</summary>
			<div class="answer">{item.answer}</div>
		</details>
	{/each}
</div>

<style>
	/* the same look as the main FAQ (FAQ.svelte): questions split by thin
	   lines, with the theme's drawn box turned off */
	.faq {
		width: 100%;
		border-top: 2px solid rgb(134 98 50 / 0.2);
	}

	.faq details {
		margin: 0;
		padding: 0;
		border-bottom: 2px solid rgb(134 98 50 / 0.2);
		--box-fill: none;
		--box-shadow: none;
	}

	.faq details::before {
		display: none;
	}

	.faq summary {
		display: flex;
		align-items: center;
		gap: 16px;
		padding: 14px 4px;
		list-style: none;
		color: #866232;
	}

	.faq summary::-webkit-details-marker {
		display: none;
	}

	.faq summary:hover .question,
	.faq summary:focus-visible .question {
		color: var(--ink);
	}

	.faq summary:focus-visible {
		outline: 3px dashed var(--ink-soft);
		outline-offset: 2px;
	}

	.question {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
		transition: color 120ms ease;
	}

	/* the + / ×, drawn with two bars */
	.sign {
		position: relative;
		flex: none;
		width: 16px;
		height: 16px;
		transition: transform 180ms ease;
	}

	.sign::before,
	.sign::after {
		content: '';
		position: absolute;
		left: 0;
		top: 7px;
		width: 16px;
		height: 3px;
		border-radius: 2px;
		background: currentColor;
	}

	.sign::after {
		transform: rotate(90deg);
	}

	details[open] .sign {
		transform: rotate(45deg);
	}

	.answer {
		padding: 0 36px 16px 4px;
		overflow-wrap: anywhere;
		color: #8f6c3e;
	}

	@media (max-width: 520px) {
		.faq summary {
			padding: 12px 2px;
			gap: 12px;
		}

		.answer {
			padding: 0 2px 14px;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.sign,
		.question {
			transition: none;
		}
	}
</style>
