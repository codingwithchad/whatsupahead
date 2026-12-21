<script lang="ts">
	import { COFFEE_URL } from './brand';
	import { track } from './track';
</script>

{#if COFFEE_URL}
	<p class="follow-line">
		Find this useful? <a
			href={COFFEE_URL}
			target="_blank"
			rel="noopener"
			onclick={() => track('coffee')}>Buy us a coffee</a
		>: it helps pay for the server and the forecasts.
	</p>
{/if}
