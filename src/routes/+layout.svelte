<script lang="ts">
	import { page } from '$app/state';
	import { afterNavigate } from '$app/navigation';
	import { track, trackView } from '../lib/track';
	import favicon from '../lib/assets/favicon.svg';
	import '../app.css';
	import {
		APP_NAME,
		COFFEE_URL,
		FACEBOOK_URL,
		INSTAGRAM_URL,
		REPO_URL,
		TAGLINE,
		WHERE
	} from '../lib/brand';
	import OfflineBanner from '../lib/OfflineBanner.svelte';
	import { breadcrumbData, jsonLd, websiteData } from '../lib/seo';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
	// Count each page once it has shown in a browser (the first page with the site that sent it, later ones with
	// the page before). A change that only moves within the page (a #part) is not a new page.
	afterNavigate((nav) => {
		const to = nav.to?.url;
		if (!to) return;
		const from = nav.from?.url;
		if (from && from.pathname === to.pathname && from.search === to.search) return;
		const first = nav.type === 'enter';
		trackView(to, first ? document.referrer || null : (from?.href ?? null), first);
	});
	// Shared links (Facebook, messages, Reddit) show this. Pages with their own picture (a camera, a place, a
	// drive, a list) set `share` in their data; every other page shows the app's general card.
	const share = $derived(page.data.share);
	const title = $derived(share?.title ?? APP_NAME);
	const description = $derived(
		share?.description ??
			page.data.description ??
			`${TAGLINE} ${WHERE} Free, no accounts. Works on any phone.`
	);
	const image = $derived(`${page.url.origin}${share?.image ?? '/og-image.png'}`);
</script>

<svelte:head>
	<link rel="icon" href={favicon} />
	<meta name="viewport" content="width=device-width, initial-scale=1" />
	<meta name="theme-color" content="#0b2540" />
	<meta name="description" content={description} />
	<!-- Typed searches and unknown places are one-off pages: kept out of search results. -->
	{#if page.data.noindex}<meta name="robots" content="noindex" />{/if}
	{#if page.url.pathname === '/'}{@html jsonLd(websiteData(page.url.origin))}{/if}
	{#if page.data.crumbs}{@html jsonLd(breadcrumbData(page.url.origin, page.data.crumbs))}{/if}
	{#if page.data.canonical}<link
			rel="canonical"
			href="{page.url.origin}{page.data.canonical}"
		/>{/if}
	<meta property="og:site_name" content={APP_NAME} />
	<meta property="og:type" content="website" />
	<meta property="og:title" content={title} />
	<meta property="og:description" content={description} />
	<meta property="og:url" content={page.url.href} />
	<meta property="og:image" content={image} />
	<meta property="og:image:width" content="1200" />
	<meta property="og:image:height" content="630" />
	{#if share?.imageAlt}<meta property="og:image:alt" content={share.imageAlt} />{/if}
	<meta name="twitter:card" content="summary_large_image" />
</svelte:head>

<OfflineBanner />
{@render children()}

<footer class="site-footer">
	<nav aria-label="About">
		<a href="/about">About</a>
		<a href="/passes">Passes</a>
		<a href="/drives">Popular drives</a>
		<a href="/tires">Tires and chains</a>
		<a href="/contribute">Add a camera</a>
		<a href="{REPO_URL}/blob/main/docs/sources.md" target="_blank" rel="noopener">Sources</a>
		<a href={FACEBOOK_URL} target="_blank" rel="noopener" onclick={() => track('follow-facebook')}
			>Facebook</a
		>
		<a href={INSTAGRAM_URL} target="_blank" rel="noopener" onclick={() => track('follow-instagram')}
			>Instagram</a
		>
		<a href={REPO_URL} target="_blank" rel="noopener">Open source</a>
		<!-- Not on drive pages: Follow mode is read in a moving car. -->
		{#if COFFEE_URL && page.url.pathname !== '/trip'}
			<a href={COFFEE_URL} target="_blank" rel="noopener" onclick={() => track('coffee')}
				>Buy us a coffee</a
			>
		{/if}
	</nav>
	<p>
		Independent project, not affiliated with any transportation department or agency. Check official
		sources before you travel.
	</p>
</footer>
