<script lang="ts">
	import Crown from '@lucide/svelte/icons/crown';
	import X from '@lucide/svelte/icons/x';
	import Filter from '@lucide/svelte/icons/filter';
	import Search from '@lucide/svelte/icons/search';
	import Mail from '@lucide/svelte/icons/mail';
	import Loader2 from '@lucide/svelte/icons/loader-2';
	import RotateCcw from '@lucide/svelte/icons/rotate-ccw';
	import { countryCodeToEmoji } from '#lib/utils/countryCodeToEmoji.js';
	import { applyAction, enhance } from '$app/forms';
	import { page } from '$app/state';
	import {
		Combobox,
		Portal,
		type ComboboxRootProps,
		useListCollection
	} from '@skeletonlabs/skeleton-svelte';
	import CrossfilterAppsTable from '#lib/CrossfilterAppsTable.svelte';

	import type { CatData, CrossfilterApp, Countries } from '../.././types';

	// TanStack Table Imports
	import { type SortingState } from '@tanstack/table-core';

	interface CompanyOption {
		label: string;
		value: string;
	}

	interface CountryOption {
		label: string;
		value: string;
		code: string;
		name: string;
	}

	interface CompanyDirectoryEntry {
		company_id: number;
		name: string;
		company_domain?: string;
		parent_company_domain: string | null;
		parent_company_name: string | null;
		company_logo_url: string | null;
		parent_company_logo_url: string | null;
	}

	let { data, form } = $props();

	const hasPaidAccess = $derived(data.hasPaidAccess ?? false);
	const hasB2BSdkAccess = $derived(data.hasB2BSdkAccess ?? false);

	let categories = $derived<CatData>(data.categories ?? { categories: [] });
	let rankingCountries = $derived<{ code: string; name: string }[]>(
		(() => {
			const countriesData = data.countries;

			if (!countriesData) return [];

			if (Array.isArray(countriesData)) {
				return countriesData
					.filter((country) => country?.code && country?.name)
					.map((country) => ({ code: country.code, name: country.name }))
					.sort((a, b) => a.code.localeCompare(b.code));
			}

			if (typeof countriesData === 'object') {
				return Object.entries(countriesData as Countries)
					.map(([code, value]) => ({ code, name: value.langen }))
					.sort((a, b) => a.code.localeCompare(b.code));
			}

			return [];
		})()
	);

	// Filter state
	let includeCompanyIds = $state<number[]>([]);
	let excludeCompanyIds = $state<number[]>([]);
	let companyLabelsById = $state<Record<number, string>>({});
	let requireSdkApi = $state(false);
	let requireIap = $state(false);
	let requireAds = $state(false);
	let includeRemovedApps = $state(false);
	let tvSupportedOnly = $state(false);

	let selectedCategory = $state<string>('');
	let selectedStore = $state<number | ''>('');
	let rankingFilter = $state<string[]>([]);
	const allRankingCountryItems = $derived<CountryOption[]>([
		{ label: 'Overall (ranked in at least one country)', value: 'overall', code: '', name: '' },
		...rankingCountries.map((country) => ({
			label: `${country.code} - ${country.name}`,
			value: country.code,
			code: country.code,
			name: country.name
		}))
	]);
	let rankingCountryItems = $state<CountryOption[]>([]);
	const rankingCountryCollection = $derived(
		useListCollection({
			items: rankingCountryItems,
			itemToString: (item) => item.label,
			itemToValue: (item) => item.value
		})
	);
	const onRankingOpenChange = () => {
		rankingCountryItems = allRankingCountryItems;
	};
	const onRankingInputValueChange: ComboboxRootProps['onInputValueChange'] = (event) => {
		const search = (event.inputValue ?? '').trim().toLowerCase();
		rankingCountryItems = search
			? allRankingCountryItems.filter((item) => item.label.toLowerCase().includes(search))
			: allRankingCountryItems;
	};
	let developerCountryFilter = $state<string[]>([]);
	const allDeveloperCountryItems = $derived<CountryOption[]>(
		rankingCountries.map((country) => ({
			label: `${country.code} - ${country.name}`,
			value: country.code,
			code: country.code,
			name: country.name
		}))
	);
	let developerCountryItems = $state<CountryOption[]>([]);
	const developerCountryCollection = $derived(
		useListCollection({
			items: developerCountryItems,
			itemToString: (item) => item.label,
			itemToValue: (item) => item.value
		})
	);
	const onDeveloperCountryOpenChange = () => {
		developerCountryItems = allDeveloperCountryItems;
	};
	const onDeveloperCountryInputValueChange: ComboboxRootProps['onInputValueChange'] = (event) => {
		const search = (event.inputValue ?? '').trim().toLowerCase();
		developerCountryItems = search
			? allDeveloperCountryItems.filter((item) => item.label.toLowerCase().includes(search))
			: allDeveloperCountryItems;
	};

	// Metric Filters
	let minInstalls = $state<number | null>(null);
	let maxInstalls = $state<number | null>(null);
	let minRatings = $state<number | null>(null);
	let maxRatings = $state<number | null>(null);
	let minMonthlyInstalls = $state<number | null>(null);
	let maxMonthlyInstalls = $state<number | null>(null);

	// Default to 6 months ago
	const sixMonthsAgo = new Date();
	sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
	let myDate = $state(sixMonthsAgo.toISOString().split('T')[0]);

	// Company combobox state
	let includeItems = $state<CompanyOption[]>([]);
	let excludeItems = $state<CompanyOption[]>([]);
	let companyLabelsByDomain = $state<Record<string, string>>({});
	let companyDirectory = $state<CompanyDirectoryEntry[] | null>(null);
	let isLoadingIncludeOptions = $state(false);
	let isLoadingExcludeOptions = $state(false);
	let includeRequestId = 0;
	let excludeRequestId = 0;
	let companyDirectoryRequest: Promise<CompanyDirectoryEntry[]> | null = null;

	// Results state
	let isLoading = $state(false);
	let isExporting = $state(false);
	let exportFeedback = $state('');
	let exportError = $state('');
	let sorting = $state<SortingState>([{ id: 'installs', desc: true }]);

	const exportFilename = `app-explorer-${new Date().toISOString().split('T')[0]}`;
	const formApps = $derived(() => (form?.apps ?? []) as CrossfilterApp[]);
	const formError = $derived(() => form?.error ?? '');
	const hasSearched = $derived(() => !!form?.success || !!form?.error);

	function appendFilterFields(formData: FormData) {
		formData.set('include_company_ids', JSON.stringify(hasB2BSdkAccess ? includeCompanyIds : []));
		formData.set('exclude_company_ids', JSON.stringify(hasB2BSdkAccess ? excludeCompanyIds : []));
		formData.set('require_sdk_api', requireSdkApi.toString());
		formData.set('require_iap', requireIap.toString());
		formData.set('require_ads', requireAds.toString());
		formData.set('include_removed_apps', includeRemovedApps.toString());
		formData.set('tv_supported_only', tvSupportedOnly.toString());
		formData.set('mydate', myDate);

		if (rankingFilter.length > 0) {
			formData.set('ranking_countries', JSON.stringify(rankingFilter));
		} else {
			formData.delete('ranking_countries');
		}

		if (developerCountryFilter.length > 0) {
			formData.set('developer_countries', JSON.stringify(developerCountryFilter));
		} else {
			formData.delete('developer_countries');
		}

		if (selectedCategory) {
			formData.set('category', selectedCategory);
		} else {
			formData.delete('category');
		}

		if (selectedStore) {
			formData.set('store', selectedStore.toString());
		} else {
			formData.delete('store');
		}

		if (minInstalls != null) {
			formData.set('min_installs', minInstalls.toString());
		} else {
			formData.delete('min_installs');
		}

		if (maxInstalls != null) {
			formData.set('max_installs', maxInstalls.toString());
		} else {
			formData.delete('max_installs');
		}

		if (minRatings != null) {
			formData.set('min_rating_count', minRatings.toString());
		} else {
			formData.delete('min_rating_count');
		}

		if (maxRatings != null) {
			formData.set('max_rating_count', maxRatings.toString());
		} else {
			formData.delete('max_rating_count');
		}

		if (minMonthlyInstalls != null) {
			formData.set('min_installs_d30', minMonthlyInstalls.toString());
		} else {
			formData.delete('min_installs_d30');
		}

		if (maxMonthlyInstalls != null) {
			formData.set('max_installs_d30', maxMonthlyInstalls.toString());
		} else {
			formData.delete('max_installs_d30');
		}
	}

	function getActionStringField(
		data: Record<string, unknown> | null | undefined,
		key: string
	): string {
		const value = data?.[key];
		return typeof value === 'string' ? value : '';
	}

	function updateCompanyLabels(options: CompanyOption[]) {
		if (options.length === 0) return;

		companyLabelsByDomain = {
			...companyLabelsByDomain,
			...Object.fromEntries(options.map((option) => [option.value, option.label]))
		};
	}

	function setCompanyItems(target: 'include' | 'exclude', options: CompanyOption[]) {
		updateCompanyLabels(options);
		if (target === 'include') {
			includeItems = options;
			return;
		}
		excludeItems = options;
	}

	function normalizeCompanyDirectoryEntry(
		entry: Record<string, unknown> | null | undefined
	): CompanyDirectoryEntry | null {
		const name = typeof entry?.name === 'string' ? entry.name.trim() : '';
		if (name === '') return null;
		return {
			company_id: typeof entry?.company_id === 'number' ? entry.company_id : 0,
			name,
			parent_company_domain:
				typeof entry?.parent_company_domain === 'string' &&
				entry.parent_company_domain.trim() !== ''
					? entry.parent_company_domain.trim()
					: null,
			parent_company_name:
				typeof entry?.parent_company_name === 'string' && entry.parent_company_name.trim() !== ''
					? entry.parent_company_name.trim()
					: null,
			company_logo_url:
				typeof entry?.company_logo_url === 'string' && entry.company_logo_url.trim() !== ''
					? entry.company_logo_url.trim()
					: null,
			parent_company_logo_url:
				typeof entry?.parent_company_logo_url === 'string' &&
				entry.parent_company_logo_url.trim() !== ''
					? entry.parent_company_logo_url.trim()
					: null
		};
	}

	async function ensureCompanyDirectoryLoaded(): Promise<CompanyDirectoryEntry[]> {
		if (companyDirectory) {
			return companyDirectory;
		}

		if (!companyDirectoryRequest) {
			companyDirectoryRequest = (async () => {
				const response = await fetch('/api/companies/list');
				if (!response.ok) {
					throw new Error(`Failed to load company directory: ${response.status}`);
				}

				const payload = (await response.json()) as unknown;
				const entries = Array.isArray(payload)
					? payload
							.map((entry) => normalizeCompanyDirectoryEntry(entry as Record<string, unknown>))
							.filter(
								(entry): entry is CompanyDirectoryEntry => entry != null && entry.company_id > 0
							)
					: [];

				companyDirectory = entries;
				companyLabelsById = Object.fromEntries(
					entries.map((entry) => [entry.company_id, entry.name])
				);
				updateCompanyLabels(
					entries.map((entry) => ({ label: entry.name, value: String(entry.company_id) }))
				);
				return entries;
			})();
		}

		try {
			return await companyDirectoryRequest;
		} finally {
			companyDirectoryRequest = null;
		}
	}

	function filterCompanyOptions(
		entries: CompanyDirectoryEntry[],
		searchValue: string,
		selectedIds: number[]
	): CompanyOption[] {
		const trimmedSearchValue = searchValue.trim().toLowerCase();

		return entries
			.filter((entry) => !selectedIds.includes(entry.company_id))
			.filter((entry) => {
				if (trimmedSearchValue === '') {
					return true;
				}

				return (
					entry.name.toLowerCase().includes(trimmedSearchValue) ||
					(entry.company_domain?.toLowerCase().includes(trimmedSearchValue) ?? false)
				);
			})
			.slice(0, 50)
			.map((entry) => ({
				label: entry.name,
				value: String(entry.company_id)
			}));
	}

	async function loadCompanyOptions(
		target: 'include' | 'exclude',
		searchValue: string,
		selectedIds: number[]
	) {
		const requestId = target === 'include' ? ++includeRequestId : ++excludeRequestId;
		if (target === 'include') {
			isLoadingIncludeOptions = true;
		} else {
			isLoadingExcludeOptions = true;
		}

		try {
			const entries = await ensureCompanyDirectoryLoaded();
			const options = filterCompanyOptions(entries, searchValue, selectedIds);

			if (target === 'include') {
				if (requestId !== includeRequestId) return;
			} else if (requestId !== excludeRequestId) {
				return;
			}

			setCompanyItems(target, options);
		} catch (error) {
			console.error('Failed to load App Explorer company options', error);
			if (target === 'include') {
				if (requestId !== includeRequestId) return;
				includeItems = [];
			} else {
				if (requestId !== excludeRequestId) return;
				excludeItems = [];
			}
		} finally {
			if (target === 'include') {
				if (requestId === includeRequestId) isLoadingIncludeOptions = false;
			} else if (requestId === excludeRequestId) {
				isLoadingExcludeOptions = false;
			}
		}
	}

	const includeCollection = $derived(
		useListCollection({
			items: includeItems,
			itemToString: (item) => item.label,
			itemToValue: (item) => item.value
		})
	);

	const excludeCollection = $derived(
		useListCollection({
			items: excludeItems,
			itemToString: (item) => item.label,
			itemToValue: (item) => item.value
		})
	);

	const onIncludeOpenChange = () => {
		void loadCompanyOptions('include', '', includeCompanyIds);
	};

	const onExcludeOpenChange = () => {
		void loadCompanyOptions('exclude', '', excludeCompanyIds);
	};

	const onIncludeInputValueChange: ComboboxRootProps['onInputValueChange'] = (event) => {
		void loadCompanyOptions('include', event.inputValue ?? '', includeCompanyIds);
	};

	const onExcludeInputValueChange: ComboboxRootProps['onInputValueChange'] = (event) => {
		void loadCompanyOptions('exclude', event.inputValue ?? '', excludeCompanyIds);
	};

	const onIncludeValueChange: ComboboxRootProps['onValueChange'] = (event) => {
		includeCompanyIds = (event.value as string[]).map(Number);
		void loadCompanyOptions('include', '', includeCompanyIds);
	};

	const onExcludeValueChange: ComboboxRootProps['onValueChange'] = (event) => {
		excludeCompanyIds = (event.value as string[]).map(Number);
		void loadCompanyOptions('exclude', '', excludeCompanyIds);
	};

	function removeIncludeCompany(companyId: number) {
		includeCompanyIds = includeCompanyIds.filter((id) => id !== companyId);
		void loadCompanyOptions('include', '', includeCompanyIds);
	}

	function removeExcludeCompany(companyId: number) {
		excludeCompanyIds = excludeCompanyIds.filter((id) => id !== companyId);
		void loadCompanyOptions('exclude', '', excludeCompanyIds);
	}

	function resetFilters() {
		includeCompanyIds = [];
		excludeCompanyIds = [];
		requireSdkApi = false;
		requireIap = false;
		requireAds = false;
		includeRemovedApps = false;
		tvSupportedOnly = false;
		selectedCategory = '';
		selectedStore = '';
		rankingFilter = [];
		developerCountryFilter = [];
		minInstalls = null;
		maxInstalls = null;
		minRatings = null;
		maxRatings = null;
		minMonthlyInstalls = null;
		maxMonthlyInstalls = null;
		const sixMonthsAgo = new Date();
		sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);
		myDate = sixMonthsAgo.toISOString().split('T')[0];
		isLoading = false;
		isExporting = false;
		exportFeedback = '';
		exportError = '';
		includeRequestId += 1;
		excludeRequestId += 1;
		isLoadingIncludeOptions = false;
		isLoadingExcludeOptions = false;
		includeItems = [];
		excludeItems = [];
	}

	function getCompanyName(companyId: number): string {
		return companyLabelsById[companyId] || 'Unknown';
	}
</script>

<svelte:head>
	<title>App Explorer - AppGoblin</title>
	<meta
		name="description"
		content="Powerful app discovery tool for sales teams. Find apps using specific SDKs, ad networks, and monetization strategies."
	/>
	<meta
		name="keywords"
		content="app discovery, sdk search, app explorer, mobile app sales, lead generation, ad network app finder, appgoblin"
	/>
	<meta property="og:title" content="App Explorer - AppGoblin" />
	<meta
		property="og:description"
		content="Discover and filter mobile apps by SDKs, ad networks, IAP, and monetization signals for sales prospecting and competitive research."
	/>
	<meta property="og:image" content="https://appgoblin.info/goblin_purple_hat_250.png" />
	<meta property="og:url" content="https://appgoblin.info/app-explorer" />
	<meta property="og:type" content="website" />
	<meta name="twitter:card" content="summary_large_image" />
	<meta name="twitter:title" content="App Explorer - AppGoblin" />
	<meta
		name="twitter:description"
		content="Discover and filter mobile apps by SDKs, ad networks, IAP, and monetization signals."
	/>
	<meta name="twitter:image" content="https://appgoblin.info/goblin_purple_hat_250.png" />
	<meta name="robots" content="index, follow" />
	<link rel="canonical" href="https://appgoblin.info/app-explorer" />
</svelte:head>

<div class="container mx-auto px-2 md:px-4 py-4 md:py-8">
	<div class="mb-6">
		<h1 class="text-2xl md:text-3xl font-bold">App Explorer</h1>
		<p class="text-sm mt-2">
			Powerful app discovery and filtering tool for sales teams, market researchers, and app
			developers.
		</p>
	</div>

	<div class="grid grid-cols-2 lg:grid-cols-[320px_1fr] gap-4 md:gap-6">
		<!-- Sidebar Filters -->
		<aside class="p-4 space-y-5 lg:sticky lg:top-20 overflow-y-auto">
			{#if !hasPaidAccess}
				<div class="mb-4 p-3 bg-warning-50-950/20 rounded-lg border border-warning-800-200">
					<p class="text-sm text-warning-950-50 flex items-center gap-2">
						<svg
							xmlns="http://www.w3.org/2000/svg"
							width="16"
							height="16"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
						>
							<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
							<path d="M7 11V7a5 5 0 0 1 10 0v4" />
						</svg>
						Filters are disabled. Upgrade to unlock.
					</p>
				</div>
			{/if}

			<div class="flex items-center gap-2 pb-3 border-b border-surface-300-700">
				<Filter size={20} class="text-primary-500" />
				<h2 class="text-lg font-semibold">Filters</h2>
			</div>

			<form
				method="POST"
				action="?/search"
				use:enhance={hasPaidAccess
					? ({ formData, submitter }) => {
							appendFilterFields(formData);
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
										exportFeedback =
											getActionStringField(actionData, 'exportMessage') ||
											'Generate & Email Report queued.';
										exportError = getActionStringField(actionData, 'error');
									} else if (result.type === 'failure') {
										const actionData = result.data as Record<string, unknown>;
										exportError =
											getActionStringField(actionData, 'error') ||
											'Failed to queue report generation';
									}
								} else {
									await update({ reset: false }); // Don't reset form fields
								}
								isLoading = false;
								isExporting = false;
							};
						}
					: undefined}
				class="space-y-5"
			>
				<div class="space-y-4 p-3 rounded-lg border border-surface-300-700">
					<h3 class="font-semibold text-sm uppercase tracking-wide">App Details & Metrics</h3>

					<!-- App Details -->
					<div class="space-y-2">
						<label class="label text-xs" for="store-select">Store</label>
						<select class="select text-sm" id="store-select" bind:value={selectedStore}>
							<option value="">Any Store</option>
							<option value="1">Google Play</option>
							<option value="2">Apple App Store</option>
						</select>

						<label class="label text-xs mt-2" for="category-select">Category</label>
						<select class="select text-sm" id="category-select" bind:value={selectedCategory}>
							<option value="">Any Category</option>
							{#each categories.categories as cat}
								<option value={cat.id}>{cat.name}</option>
							{/each}
						</select>
					</div>

					<div class="space-y-2">
						<label class="flex items-center gap-2 cursor-pointer">
							<input type="checkbox" class="checkbox" bind:checked={includeRemovedApps} />
							<span class="text-sm">Include Removed Apps</span>
						</label>
						<label class="flex items-center gap-2 cursor-pointer">
							<input type="checkbox" class="checkbox" bind:checked={tvSupportedOnly} />
							<span class="text-sm">TV Supported Only</span>
						</label>
					</div>

					<!-- Metrics -->
					<div class="space-y-3">
						<span class="label font-medium text-sm">Metrics</span>

						<!-- Installs -->
						<div class="grid grid-cols-2 gap-2">
							<div class="space-y-1">
								<label class="text-xs" for="min-installs">Min Installs</label>
								<input
									type="number"
									id="min-installs"
									class="input text-sm px-2 py-1"
									placeholder="0"
									bind:value={minInstalls}
								/>
							</div>
							<div class="space-y-1">
								<label class="text-xs" for="max-installs">Max Installs</label>
								<input
									type="number"
									id="max-installs"
									class="input text-sm px-2 py-1"
									placeholder="NO MAX"
									bind:value={maxInstalls}
								/>
							</div>
						</div>

						<!-- Monthly Installs -->
						<div class="grid grid-cols-2 gap-2">
							<div class="space-y-1">
								<label class="text-xs" for="min-monthly">Min Monthly Installs</label>
								<input
									type="number"
									id="min-monthly"
									class="input text-sm px-2 py-1"
									placeholder="0"
									bind:value={minMonthlyInstalls}
								/>
							</div>
							<div class="space-y-1">
								<label class="text-xs" for="max-monthly">Max Monthly Installs</label>
								<input
									type="number"
									id="max-monthly"
									class="input text-sm px-2 py-1"
									placeholder="NO MAX"
									bind:value={maxMonthlyInstalls}
								/>
							</div>
						</div>

						<!-- Ratings -->
						<div class="grid grid-cols-2 gap-2">
							<div class="space-y-1">
								<label class="text-xs" for="min-ratings">Min Ratings</label>
								<input
									type="number"
									id="min-ratings"
									class="input text-sm px-2 py-1"
									placeholder="0"
									bind:value={minRatings}
								/>
							</div>
							<div class="space-y-1">
								<label class="text-xs" for="max-ratings">Max Ratings</label>
								<input
									type="number"
									id="max-ratings"
									class="input text-sm px-2 py-1"
									placeholder="NO MAX"
									bind:value={maxRatings}
								/>
							</div>
						</div>
					</div>

					<!-- Monetization Filters -->
					<div class="space-y-2">
						<span class="label font-medium text-sm">Monetization</span>
						<label class="flex items-center gap-2 cursor-pointer">
							<input type="checkbox" class="checkbox" bind:checked={requireIap} />
							<span class="text-sm">Has In-App Purchases</span>
						</label>
						<label class="flex items-center gap-2 cursor-pointer">
							<input type="checkbox" class="checkbox" bind:checked={requireAds} />
							<span class="text-sm">Has Ads</span>
						</label>
					</div>

					<!-- Date Filter -->
					<div class="space-y-2">
						<label class="label font-medium text-sm" for="date-filter">Last Updated After</label>
						<input type="date" id="date-filter" class="input text-sm" bind:value={myDate} />
					</div>
				</div>

				<div class="space-y-4 p-3 rounded-lg border border-surface-300-700">
					<h3 class="font-semibold text-sm uppercase tracking-wide">App Store Ranks</h3>
					<div class="space-y-2">
						<label class="label font-medium text-sm" for="ranking-filter">Ranking Countries</label>
						<p class="text-xs">
							Leave unset for all apps, or select one or more ranking countries. Overall includes
							apps ranked in at least one country.
						</p>
						<Combobox
							placeholder="Search countries"
							collection={rankingCountryCollection}
							onOpenChange={onRankingOpenChange}
							onInputValueChange={onRankingInputValueChange}
							value={rankingFilter}
							onValueChange={(event) => (rankingFilter = event.value as string[])}
							class="w-full"
							multiple
						>
							<Combobox.Control>
								<Combobox.Input id="ranking-filter" />
								<Combobox.Trigger />
							</Combobox.Control>
							<Portal>
								<Combobox.Positioner>
									<Combobox.Content
										class="bg-surface-50-950 border border-surface-300-700 shadow-lg p-1 w-[min(22rem,calc(100vw-2rem))] max-h-64 overflow-y-auto"
									>
										{#if rankingCountryItems.length > 0}
											{#each rankingCountryItems as item (item.value)}
												<Combobox.Item
													{item}
													class="flex justify-between items-center rounded px-3 py-2 text-sm hover:bg-surface-200-800"
												>
													<div class="min-w-0">
														<Combobox.ItemText>
															{#if item.code}
																{countryCodeToEmoji(item.code)}
															{/if}
															{item.label}
														</Combobox.ItemText>
													</div>
													<Combobox.ItemIndicator />
												</Combobox.Item>
											{/each}
										{:else}
											<p class="px-3 py-2 text-sm opacity-70">No matching countries</p>
										{/if}
									</Combobox.Content>
								</Combobox.Positioner>
							</Portal>
						</Combobox>
						{#if rankingFilter.length > 0}
							<div class="flex flex-wrap gap-1 mt-2">
								{#each rankingFilter as countryCode (countryCode)}
									{@const country = rankingCountries.find((item) => item.code === countryCode)}
									<span
										class="badge preset-outlined-primary-200-800 text-xs flex items-center gap-1 px-2 py-1"
									>
										{#if countryCode !== 'overall'}
											{countryCodeToEmoji(countryCode)}
											{countryCode}
											{country ? `- ${country.name}` : ''}
										{:else}
											Overall
										{/if}
										<button
											type="button"
											aria-label={`Remove ${country?.name ?? countryCode} ranking filter`}
											onclick={() =>
												(rankingFilter = rankingFilter.filter((code) => code !== countryCode))}
											class="ml-1"
										>
											<X size={12} />
										</button>
									</span>
								{/each}
							</div>
						{/if}
					</div>
				</div>

				<div class="space-y-4 p-3 rounded-lg border border-surface-300-700">
					<h3 class="font-semibold text-sm uppercase tracking-wide">Developer Address Country</h3>
					<div class="space-y-2">
						<label class="label font-medium text-sm" for="developer-country-filter">
							App Store Developer Country
						</label>
						<p class="text-xs">
							Filters by the country of the developer address listed in the app store. Not all apps
							have a developer address; apps without one are excluded when a country is selected.
						</p>
						<Combobox
							placeholder="Search countries"
							collection={developerCountryCollection}
							onOpenChange={onDeveloperCountryOpenChange}
							onInputValueChange={onDeveloperCountryInputValueChange}
							value={developerCountryFilter}
							onValueChange={(event) => (developerCountryFilter = event.value as string[])}
							class="w-full"
							multiple
						>
							<Combobox.Control>
								<Combobox.Input id="developer-country-filter" />
								<Combobox.Trigger />
							</Combobox.Control>
							<Portal>
								<Combobox.Positioner>
									<Combobox.Content
										class="bg-surface-50-950 border border-surface-300-700 shadow-lg p-1 w-[min(22rem,calc(100vw-2rem))] max-h-64 overflow-y-auto"
									>
										{#if developerCountryItems.length > 0}
											{#each developerCountryItems as item (item.value)}
												<Combobox.Item
													{item}
													class="flex justify-between items-center rounded px-3 py-2 text-sm hover:bg-surface-200-800"
												>
													<div class="min-w-0">
														<Combobox.ItemText>
															{countryCodeToEmoji(item.code)}
															{item.label}
														</Combobox.ItemText>
													</div>
													<Combobox.ItemIndicator />
												</Combobox.Item>
											{/each}
										{:else}
											<p class="px-3 py-2 text-sm opacity-70">No matching countries</p>
										{/if}
									</Combobox.Content>
								</Combobox.Positioner>
							</Portal>
						</Combobox>
						{#if developerCountryFilter.length > 0}
							<div class="flex flex-wrap gap-1 mt-2">
								{#each developerCountryFilter as countryCode (countryCode)}
									{@const country = rankingCountries.find((item) => item.code === countryCode)}
									<span
										class="badge preset-outlined-primary-200-800 text-xs flex items-center gap-1 px-2 py-1"
									>
										{countryCodeToEmoji(countryCode)}
										{countryCode}
										{country ? `- ${country.name}` : ''}
										<button
											type="button"
											aria-label={`Remove ${country?.name ?? countryCode} developer country filter`}
											onclick={() =>
												(developerCountryFilter = developerCountryFilter.filter(
													(code) => code !== countryCode
												))}
											class="ml-1"
										>
											<X size={12} />
										</button>
									</span>
								{/each}
							</div>
						{/if}
					</div>
				</div>

				<div class="space-y-4 p-3 rounded-lg border border-surface-300-700">
					<h3 class="font-semibold text-sm uppercase tracking-wide">Company Filters</h3>

					{#if !hasB2BSdkAccess}
						<div class="p-3 rounded-lg border border-warning-500 bg-warning-50-950/20">
							<p class="text-xs text-warning-900-100">
								Company include/exclude filters are available on the <Crown
									class="inline w-3 h-3 mr-0.5 -mt-0.5 text-primary-900-100"
									aria-hidden="true"
								/>B2B SDK tier.
								<a href="/pricing" class="underline hover:text-primary-600-400">Upgrade</a>
								to unlock.
							</p>
						</div>
					{/if}

					<!-- Include Companies -->
					<div class="space-y-2">
						<label class="label font-medium text-sm" for="include-search">Include Companies</label>
						<p class="text-xs">Apps must use ALL selected SDKs/companies</p>
						<Combobox
							placeholder="Search companies..."
							collection={includeCollection}
							onOpenChange={onIncludeOpenChange}
							onInputValueChange={onIncludeInputValueChange}
							value={includeCompanyIds.map(String)}
							onValueChange={onIncludeValueChange}
							class="w-full"
							multiple
						>
							<Combobox.Control>
								<Combobox.Input id="include-search" />
								<Combobox.Trigger />
							</Combobox.Control>
							<Portal>
								<Combobox.Positioner>
									<Combobox.Content
										class="bg-surface-50-950 border border-surface-300-700 rounded-lg shadow-lg p-1 w-[min(22rem,calc(100vw-2rem))] max-h-48 lg:max-h-92 overflow-y-auto"
									>
										{#if isLoadingIncludeOptions && includeItems.length === 0}
											<p class="px-3 py-2 text-sm opacity-70">Loading companies...</p>
										{:else if includeItems.length > 0}
											{#each includeItems as item (item.value)}
												<Combobox.Item
													{item}
													class="flex justify-between items-center rounded px-3 py-2 text-sm hover:bg-surface-200-800"
												>
													<div class="min-w-0">
														<Combobox.ItemText>{item.label}</Combobox.ItemText>
													</div>
													<Combobox.ItemIndicator />
												</Combobox.Item>
											{/each}
										{:else}
											<p class="px-3 py-2 text-sm opacity-70">No matching companies</p>
										{/if}
									</Combobox.Content>
								</Combobox.Positioner>
							</Portal>
						</Combobox>

						{#if includeCompanyIds.length > 0}
							<div class="flex flex-wrap gap-1 mt-2">
								{#each includeCompanyIds as companyId}
									<span
										class="badge preset-outlined-primary-200-800 text-xs flex items-center gap-1 px-2 py-1"
									>
										{getCompanyName(companyId)}
										<button
											type="button"
											onclick={() => removeIncludeCompany(companyId)}
											class="ml-1"
										>
											<X size={12} />
										</button>
									</span>
								{/each}
							</div>
						{/if}
					</div>

					<!-- Exclude Companies -->
					<div class="space-y-2">
						<label class="label font-medium text-sm" for="exclude-search">Exclude Companies</label>
						<p class="text-xs">Apps must NOT use any of these</p>
						<Combobox
							placeholder="Search companies to exclude..."
							collection={excludeCollection}
							onOpenChange={onExcludeOpenChange}
							onInputValueChange={onExcludeInputValueChange}
							value={excludeCompanyIds.map(String)}
							onValueChange={onExcludeValueChange}
							class="w-full"
							multiple
						>
							<Combobox.Control>
								<Combobox.Input id="exclude-search" />
								<Combobox.Trigger />
							</Combobox.Control>
							<Portal>
								<Combobox.Positioner>
									<Combobox.Content
										class="bg-surface-50-950 border border-surface-300-700 rounded-lg shadow-lg p-1 w-[min(22rem,calc(100vw-2rem))] max-h-48 overflow-y-auto"
									>
										{#if isLoadingExcludeOptions && excludeItems.length === 0}
											<p class="px-3 py-2 text-sm opacity-70">Loading companies...</p>
										{:else if excludeItems.length > 0}
											{#each excludeItems as item (item.value)}
												<Combobox.Item
													{item}
													class="flex justify-between items-center rounded px-3 py-2 text-sm hover:bg-surface-200-800"
												>
													<div class="min-w-0">
														<Combobox.ItemText>{item.label}</Combobox.ItemText>
													</div>
													<Combobox.ItemIndicator />
												</Combobox.Item>
											{/each}
										{:else}
											<p class="px-3 py-2 text-sm opacity-70">No matching companies</p>
										{/if}
									</Combobox.Content>
								</Combobox.Positioner>
							</Portal>
						</Combobox>
						{#if excludeCompanyIds.length > 0}
							<div class="flex flex-wrap gap-1 mt-2">
								{#each excludeCompanyIds as companyId}
									<span
										class="badge preset-outlined-primary-200-800 text-xs flex items-center gap-1 px-2 py-1"
									>
										{getCompanyName(companyId)}
										<button
											type="button"
											onclick={() => removeExcludeCompany(companyId)}
											class="ml-1"
										>
											<X size={12} />
										</button>
									</span>
								{/each}
							</div>
						{/if}
					</div>
					<!-- Detection Type -->
					<div class="space-y-2">
						<span class="label font-medium text-sm">Detection Requirements</span>
						<label class="flex items-center gap-2 cursor-pointer">
							<input type="checkbox" class="checkbox" bind:checked={requireSdkApi} />
							<span class="text-sm">Require SDK or API detection</span>
						</label>
					</div>
				</div>

				<!-- Action Buttons -->
				<div class="space-y-2">
					<button
						type="submit"
						data-intent="search"
						class="btn preset-filled-primary-500 w-full flex items-center justify-center gap-2"
						disabled={!hasPaidAccess || isLoading || isExporting}
					>
						{#if !hasPaidAccess}
							<svg
								xmlns="http://www.w3.org/2000/svg"
								width="18"
								height="18"
								viewBox="0 0 24 24"
								fill="none"
								stroke="currentColor"
								stroke-width="2"
								stroke-linecap="round"
								stroke-linejoin="round"
							>
								<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
								<path d="M7 11V7a5 5 0 0 1 10 0v4" />
							</svg>
							Locked - Upgrade Required
						{:else if isLoading}
							<Loader2 size={18} class="animate-spin" />
							Searching...
						{:else}
							<Search size={18} />
							Find Apps
						{/if}
					</button>

					<button
						type="submit"
						data-intent="email-export"
						formaction="?/emailCsv"
						class="btn preset-tonal-primary w-full flex items-center justify-center gap-2 text-sm"
						disabled={!hasPaidAccess || isLoading || isExporting}
						data-umami-event="paid-report-generate"
						data-umami-event-source="app-explorer"
						data-umami-event-report="app-explorer-csv"
						data-umami-event-userid={page.data.user?.id}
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
						type="button"
						class="btn preset-tonal w-full flex items-center justify-center gap-2 text-sm"
						onclick={resetFilters}
						disabled={isLoading || isExporting}
					>
						<RotateCcw size={16} />
						Reset Filters
					</button>
				</div>
			</form>

			{#if exportFeedback}
				<p class="text-success-900-100 text-sm text-center">
					{exportFeedback}
					<a href="/account/reports" class="underline hover:text-primary-600-400">
						View Generated Reports
					</a>
				</p>
			{/if}

			{#if exportError}
				<p class="text-error-900-100 text-sm text-center">{exportError}</p>
			{/if}

			{#if formError()}
				<p class="text-error-900-100 text-sm text-center">{formError()}</p>
			{/if}

			<!-- Filter Summary -->
			{#if includeCompanyIds.length > 0}
				<div class="text-xs pt-2 border-t border-surface-300-700">
					<p>
						<strong>Query:</strong> Apps using {includeCompanyIds.length} selected SDK{includeCompanyIds.length >
						1
							? 's'
							: ''}
						{excludeCompanyIds.length > 0 ? `, excluding ${excludeCompanyIds.length}` : ''}
					</p>
				</div>
			{/if}
		</aside>

		<!-- Results Table -->
		<main class="p-4 overflow-hidden">
			{#if !hasPaidAccess}
				<div class="py-10 relative">
					<div class="absolute inset-0 flex items-start justify-center opacity-10 pt-8">
						<Filter size={120} class="text-surface-500" />
					</div>
					<div class="relative max-w-3xl mx-auto">
						<svg
							xmlns="http://www.w3.org/2000/svg"
							width="64"
							height="64"
							viewBox="0 0 24 24"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							stroke-linecap="round"
							stroke-linejoin="round"
							class="mx-auto mb-4 text-surface-500"
						>
							<rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
							<path d="M7 11V7a5 5 0 0 1 10 0v4" />
						</svg>
						<p class="text-lg font-medium mb-3 text-center">Results Area Locked</p>
						<p class="text-sm mb-6 text-center">
							Explore all apps. Discover and filter mobile apps with advanced filters and
							dimensions.
						</p>

						<div class="space-y-6">
							<div>
								<h3 class="font-semibold text-lg mb-2">Key Features</h3>
								<ul class="list-disc list-inside space-y-2 text-sm">
									<li>
										<strong>SDK & Company Filtering:</strong> Find apps using specific SDKs and companies.
									</li>
									<li>
										<strong>Monetization Filters:</strong> Filter by in-app purchases, ads, and detection
										requirements.
									</li>
									<li>
										<strong>Store & Category:</strong> Narrow down by Google Play / Apple App Store and
										category.
									</li>
									<li>
										<strong>Metrics Filtering:</strong> Filter installs, ratings, and monthly installs
										ranges.
									</li>
									<li>
										<strong>Date & Rankings:</strong> Filter by recent updates and current store ranking
										status.
									</li>
								</ul>
							</div>

							<div>
								<h3 class="font-semibold text-lg mb-2">Use Cases</h3>
								<ul class="list-disc list-inside space-y-2 text-sm">
									<li>
										<strong>Sales Teams:</strong> Identify potential customers using competitor SDKs.
									</li>
									<li>
										<strong>Market Research:</strong> Analyze ecosystems by monetization strategy.
									</li>
									<li>
										<strong>Competitive Analysis:</strong> Discover peers in your category and store.
									</li>
									<li>
										<strong>Partnership Discovery:</strong> Find apps likely to benefit from your SDK.
									</li>
								</ul>
							</div>
						</div>

						<div class="mt-6 p-4 rounded-lg border border-surface-300-700 text-center">
							<p class="text-sm mb-3">
								<strong>Access Required:</strong> App Explorer is available to paid subscribers.
							</p>
							<a
								href="/pricing"
								class="btn preset-filled-primary-500 inline-flex items-center gap-2"
							>
								<span class="inline"> View Pricing Plans</span>
							</a>
						</div>
					</div>
				</div>
			{:else if !hasSearched()}
				<div class="text-center py-16 text-surface-500">
					<Filter size={48} class="mx-auto mb-4 opacity-50" />
					<p class="text-lg font-medium">Configure your filters</p>
					<p class="text-sm mt-2">
						Select companies to include, set your preferences, and click "Find Apps" to see results.
					</p>
				</div>
			{:else if isLoading}
				<div class="text-center py-16">
					<Loader2 size={48} class="mx-auto mb-4 animate-spin text-primary-500" />
					<p class="text-lg font-medium">Searching apps...</p>
				</div>
			{:else if form?.success && formApps().length === 0}
				<div class="text-center py-16 text-surface-500">
					<X size={48} class="mx-auto mb-4 opacity-50" />
					<p class="text-lg font-medium">No apps found</p>
					<p class="text-sm mt-2">Try adjusting your filters to find more apps.</p>
				</div>
			{:else}
				<div class="mb-4 flex items-center justify-between flex-wrap gap-2">
					<p class="text-sm">
						Found <strong>{formApps().length}</strong> apps matching your criteria
					</p>
				</div>
				{#if form?.success}
					<CrossfilterAppsTable apps={formApps()} filename={exportFilename} bind:sorting />
				{/if}
			{/if}
		</main>
	</div>
</div>
