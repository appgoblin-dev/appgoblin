<script lang="ts">
	import { applyAction, enhance } from '$app/forms';
	import Filter from '@lucide/svelte/icons/filter';
	import Loader2 from '@lucide/svelte/icons/loader-2';
	import Mail from '@lucide/svelte/icons/mail';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import Search from '@lucide/svelte/icons/search';
	import type { ActionData, PageData } from './$types';
	import type { CatData, Countries } from '../../types';
	import { countryCodeToEmoji } from '#lib/utils/countryCodeToEmoji.js';

	interface AdExplorerCreative {
		run_id: number | string | null;
		run_at: string | null;
		pub_name: string | null;
		adv_name: string | null;
		pub_store_id: string | null;
		adv_store_id: string | null;
		host_domain: string | null;
		host_domain_company_domain: string | null;
		host_domain_company_name: string | null;
		ad_domain: string | null;
		ad_domain_company_domain: string | null;
		ad_domain_company_name: string | null;
		vhash: string | null;
		md5_hash: string | null;
		file_extension: string | null;
		mmp_name: string | null;
		mmp_domain: string | null;
		pub_icon_url: string | null;
		adv_icon_url: string | null;
	}

	let { data, form }: { data: PageData; form: ActionData } = $props();
	let isLoading = $state(false);
	let isExporting = $state(false);
	let exportFeedback = $state('');
	let exportError = $state('');
	const hasB2BAccess = $derived(data.hasB2BAccess ?? false);
	let categories = $derived<CatData>(data.categories ?? { categories: [] });
	let countryOptions = $derived(
		Object.entries((data.countries ?? {}) as Countries)
			.map(([code, country]) => ({ code, name: country.langen }))
			.sort((a, b) => a.code.localeCompare(b.code))
	);
	let creatives = $derived((form?.creatives ?? []) as AdExplorerCreative[]);
	let hasSearched = $derived(!!form?.success || !!form?.error);

	function getCreativeThumbUrl(md5Hash: string | null): string | null {
		return md5Hash ? `https://media.appgoblin.info/creatives/thumbs/${md5Hash}.jpg` : null;
	}

	function getCreativeUrl(creative: AdExplorerCreative): string | null {
		if (!creative.md5_hash || !creative.file_extension) return null;
		const prefix = creative.md5_hash.substring(0, 3);
		return `https://media.appgoblin.info/creatives/raw/${prefix}/${creative.md5_hash}.${creative.file_extension}`;
	}

	function companyLabel(name: string | null, companyDomain: string | null, domain: string | null) {
		return name || companyDomain || domain || '-';
	}

	function getActionStringField(actionData: Record<string, unknown>, key: string): string {
		const value = actionData[key];
		return typeof value === 'string' ? value : '';
	}
</script>

<svelte:head>
	<title>Ad Explorer - AppGoblin</title>
	<meta
		name="description"
		content="Explore advertising creatives by publisher, advertiser, date, and company."
	/>
	<meta property="og:title" content="Ad Explorer - AppGoblin" />
	<meta
		property="og:description"
		content="Explore advertising creatives by publisher, advertiser, date, and company."
	/>
	<link rel="canonical" href="https://appgoblin.info/ad-explorer" />
</svelte:head>

<div class="container mx-auto px-2 py-4 md:px-4 md:py-8">
	<div class="mb-6">
		<h1 class="text-2xl font-bold md:text-3xl">Ad Explorer</h1>
		<p class="mt-2 text-sm">
			Search ad creatives by publisher apps, advertiser apps, and the companies involved in their
			delivery.
		</p>
	</div>

	<div class="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)] md:gap-6">
		<aside
			class="space-y-5 rounded-lg border border-surface-300-700 p-4 lg:sticky lg:top-4 lg:self-start"
		>
			<div class="flex items-center gap-2">
				<Filter size={20} />
				<h2 class="text-lg font-semibold">Filters</h2>
			</div>

			{#if !hasB2BAccess}
				<div class="rounded-lg border border-primary-500/40 bg-primary-500/10 p-3 text-sm">
					<p class="font-semibold">B2B paid access required</p>
					<p class="mt-1">Ad Explorer and report generation are available on B2B plans.</p>
					<a href="/pricing" class="mt-2 inline-block underline">View pricing plans</a>
				</div>
			{/if}

			<form
				method="POST"
				action="?/search"
				use:enhance={hasB2BAccess
					? ({ submitter }) => {
							const intent = submitter?.getAttribute('data-intent') ?? 'search';
							exportFeedback = '';
							exportError = '';
							isLoading = intent === 'search';
							isExporting = intent === 'email-export';

							return async ({ result, update }) => {
								if (intent === 'email-export') {
									if (result.type === 'redirect' || result.type === 'error') {
										await applyAction(result);
									} else if (result.type === 'success') {
										const actionData = result.data as Record<string, unknown>;
										exportFeedback = getActionStringField(actionData, 'exportMessage');
										exportError = getActionStringField(actionData, 'error');
									} else if (result.type === 'failure') {
										const actionData = result.data as Record<string, unknown>;
										exportError =
											getActionStringField(actionData, 'error') ||
											'Failed to queue report generation';
									}
								} else {
									await update({ reset: false });
								}
								isLoading = false;
								isExporting = false;
							};
						}
					: undefined}
				class="space-y-5"
			>
				<fieldset disabled={!hasB2BAccess} class="space-y-4">
					<section class="space-y-3 rounded-lg border border-surface-300-700 p-4">
						<h2 class="font-semibold text-sm uppercase tracking-wide">Publisher App</h2>
						<div class="space-y-2">
							<label class="label text-sm" for="publisher-country">Country</label>
							<select class="select text-sm" id="publisher-country" name="publisher_country">
								<option value="">Any country</option>
								{#each countryOptions as country (country.code)}
									<option value={country.code}
										>{countryCodeToEmoji(country.code)} {country.code} - {country.name}</option
									>
								{/each}
							</select>
						</div>
						<div class="space-y-2">
							<label class="label text-sm" for="publisher-category">App category</label>
							<select class="select text-sm" id="publisher-category" name="publisher_category">
								<option value="">Any category</option>
								{#each categories.categories as category (category.id)}
									<option value={category.id}>{category.name}</option>
								{/each}
							</select>
						</div>
					</section>

					<section class="space-y-3 rounded-lg border border-surface-300-700 p-4">
						<h2 class="font-semibold text-sm uppercase tracking-wide">Advertiser App</h2>
						<div class="space-y-2">
							<label class="label text-sm" for="advertiser-country">Country</label>
							<select class="select text-sm" id="advertiser-country" name="advertiser_country">
								<option value="">Any country</option>
								{#each countryOptions as country (country.code)}
									<option value={country.code}
										>{countryCodeToEmoji(country.code)} {country.code} - {country.name}</option
									>
								{/each}
							</select>
						</div>
						<div class="space-y-2">
							<label class="label text-sm" for="advertiser-category">App category</label>
							<select class="select text-sm" id="advertiser-category" name="advertiser_category">
								<option value="">Any category</option>
								{#each categories.categories as category (category.id)}
									<option value={category.id}>{category.name}</option>
								{/each}
							</select>
						</div>
					</section>

					<section class="space-y-3 rounded-lg border border-surface-300-700 p-4">
						<h2 class="font-semibold text-sm uppercase tracking-wide">Seen Date</h2>
						<div class="space-y-2">
							<label class="label text-sm" for="last-seen-after">Last seen advertising after</label>
							<input
								class="input text-sm"
								type="date"
								id="last-seen-after"
								name="last_seen_after"
								value={data.defaultLastSeenAfter}
							/>
							<p class="text-xs opacity-70">Filters on the last advertising scan date.</p>
						</div>
					</section>

					<section class="space-y-3 rounded-lg border border-surface-300-700 p-4">
						<h2 class="font-semibold text-sm uppercase tracking-wide">Companies</h2>
						<div class="space-y-2">
							<label class="label text-sm" for="mmp-company">MMP company</label>
							<input
								class="input text-sm"
								type="search"
								id="mmp-company"
								name="mmp_company"
								placeholder="Name or domain"
							/>
						</div>
						<div class="space-y-2">
							<label class="label text-sm" for="host-company">Host company</label>
							<input
								class="input text-sm"
								type="search"
								id="host-company"
								name="host_company"
								placeholder="Name or domain hosting the ad"
							/>
						</div>
						<div class="space-y-2">
							<label class="label text-sm" for="ad-company">Ad company</label>
							<input
								class="input text-sm"
								type="search"
								id="ad-company"
								name="ad_company"
								placeholder="Name or domain initiating the ad"
							/>
						</div>
					</section>
				</fieldset>

				<div class="space-y-2">
					<button
						type="submit"
						data-intent="search"
						class="btn preset-filled-primary-500 flex w-full items-center justify-center gap-2"
						disabled={!hasB2BAccess || isLoading || isExporting}
					>
						{#if isLoading}
							<Loader2 size={18} class="animate-spin" />
							Searching...
						{:else}
							<Search size={18} />
							Search Creatives
						{/if}
					</button>

					<button
						type="submit"
						data-intent="email-export"
						formaction="?/emailCsv"
						class="btn preset-tonal-primary flex w-full items-center justify-center gap-2"
						disabled={!hasB2BAccess || isLoading || isExporting}
						data-umami-event="paid-report-generate"
						data-umami-event-source="ad-explorer"
						data-umami-event-report="ad-explorer-csv"
						data-umami-event-userid={data.user?.id}
					>
						{#if isExporting}
							<Loader2 size={16} class="animate-spin" />
							Queueing CSV Email...
						{:else}
							<Mail size={16} />
							Generate & Email Report
						{/if}
					</button>

					<button
						type="reset"
						class="btn preset-tonal flex w-full items-center justify-center gap-2"
						disabled={isLoading || isExporting}
					>
						<RotateCcw size={16} />
						Reset Filters
					</button>
				</div>

				{#if exportFeedback}
					<p class="text-center text-sm text-success-900-100">
						{exportFeedback}
						<a href="/account/reports" class="underline hover:text-primary-600-400">
							View Generated Reports
						</a>
					</p>
				{/if}
				{#if exportError}
					<p class="text-center text-sm text-error-900-100">{exportError}</p>
				{/if}
			</form>
		</aside>

		<main class="min-w-0 overflow-hidden p-4">
			{#if !hasB2BAccess}
				<div class="relative py-10">
					<div class="absolute inset-0 flex items-start justify-center pt-8 opacity-10">
						<Filter size={120} class="text-surface-500" />
					</div>
					<div class="relative mx-auto max-w-3xl">
						<p class="mb-3 text-center text-lg font-medium">Ad Explorer is a B2B feature</p>
						<p class="mb-6 text-center text-sm">
							Filter advertiser creatives by publisher and advertiser app details, last-seen date,
							and the companies involved in ad delivery.
						</p>
						<div class="rounded-lg border border-surface-300-700 p-4 text-center">
							<p class="mb-3 text-sm">
								<strong>Access required:</strong> Ad Explorer is available to B2B paid subscribers.
							</p>
							<a
								href="/pricing"
								class="btn preset-filled-primary-500 inline-flex items-center gap-2"
							>
								View Pricing Plans
							</a>
						</div>
					</div>
				</div>
			{:else if form?.error}
				<p class="mt-6 rounded-lg border border-error-500 p-4 text-error-700-300">{form.error}</p>
			{:else if !hasSearched}
				<div class="py-16 text-center text-surface-500">
					<Filter size={48} class="mx-auto mb-4 opacity-50" />
					<p class="text-lg font-medium">Configure your filters</p>
					<p class="mt-2 text-sm">
						Choose publisher and advertiser app details or search for a company, then click "Search
						Creatives".
					</p>
				</div>
			{:else if isLoading}
				<div class="py-16 text-center">
					<Loader2 size={48} class="mx-auto mb-4 animate-spin text-primary-500" />
					<p class="text-lg font-medium">Searching ad creatives...</p>
				</div>
			{:else if hasSearched}
				<section class="mt-8 space-y-4">
					<div>
						<h2 class="text-xl font-semibold">Ad Creatives</h2>
						<p class="text-sm opacity-70">
							Showing up to 100 of the most recently seen matching creative records.
						</p>
					</div>
					{#if creatives.length === 0}
						<p class="rounded-lg border border-surface-300-700 p-8 text-center text-sm opacity-70">
							No ad creatives match these filters.
						</p>
					{:else}
						<div class="overflow-x-auto rounded-lg border border-surface-300-700">
							<table class="table min-w-full whitespace-nowrap">
								<thead>
									<tr>
										<th class="px-3 py-3 text-left">Creative</th>
										<th class="px-3 py-3 text-left">Publisher app</th>
										<th class="px-3 py-3 text-left">Advertiser app</th>
										<th class="px-3 py-3 text-left">Host company</th>
										<th class="px-3 py-3 text-left">Ad company</th>
										<th class="px-3 py-3 text-left">MMP company</th>
										<th class="px-3 py-3 text-left">Last seen</th>
									</tr>
								</thead>
								<tbody>
									{#each creatives as creative}
										<tr class="border-t border-surface-300-700">
											<td class="px-3 py-3">
												{#if getCreativeThumbUrl(creative.md5_hash)}
													<a
														href={getCreativeUrl(creative) ?? '#'}
														target="_blank"
														rel="noreferrer"
														aria-label="Open creative media"
													>
														<img
															src={getCreativeThumbUrl(creative.md5_hash) ?? ''}
															alt={creative.vhash ?? 'Ad creative'}
															class="h-16 w-16 rounded border border-surface-300-700 object-cover"
															loading="lazy"
														/>
													</a>
												{:else}
													<span class="text-sm opacity-60">-</span>
												{/if}
											</td>
											<td class="px-3 py-3">
												<div class="flex items-center gap-2">
													{#if creative.pub_icon_url}
														<img
															src={creative.pub_icon_url}
															alt=""
															class="h-8 w-8 rounded"
															loading="lazy"
														/>
													{/if}
													{#if creative.pub_store_id}
														<a
															class="hover:text-primary-500"
															href={`/apps/${creative.pub_store_id}`}
														>
															{creative.pub_name ?? creative.pub_store_id}
														</a>
													{:else}
														<span>{creative.pub_name ?? '-'}</span>
													{/if}
												</div>
											</td>
											<td class="px-3 py-3">
												<div class="flex items-center gap-2">
													{#if creative.adv_icon_url}
														<img
															src={creative.adv_icon_url}
															alt=""
															class="h-8 w-8 rounded"
															loading="lazy"
														/>
													{/if}
													{#if creative.adv_store_id}
														<a
															class="hover:text-primary-500"
															href={`/apps/${creative.adv_store_id}`}
														>
															{creative.adv_name ?? creative.adv_store_id}
														</a>
													{:else}
														<span>{creative.adv_name ?? '-'}</span>
													{/if}
												</div>
											</td>
											<td class="px-3 py-3">
												{companyLabel(
													creative.host_domain_company_name,
													creative.host_domain_company_domain,
													creative.host_domain
												)}
											</td>
											<td class="px-3 py-3">
												{companyLabel(
													creative.ad_domain_company_name,
													creative.ad_domain_company_domain,
													creative.ad_domain
												)}
											</td>
											<td class="px-3 py-3">
												{creative.mmp_name ?? creative.mmp_domain ?? '-'}
											</td>
											<td class="px-3 py-3">{creative.run_at?.split('T')[0] ?? '-'}</td>
										</tr>
									{/each}
								</tbody>
							</table>
						</div>
					{/if}
				</section>
			{/if}
		</main>
	</div>
</div>
