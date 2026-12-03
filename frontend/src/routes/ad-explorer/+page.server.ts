import type { PageServerLoad } from './$types';
import { createApiClient } from '#lib/server/api.js';
import { getAppCategories } from '#lib/server/appCategories.js';
import { requireAuthOr401 } from '#lib/server/auth/auth.js';
import { userHasTierAccess } from '#lib/server/subscription.js';
import { getCachedData } from '../../hooks.server';

interface AdExplorerPayload {
	publisher_country: string | null;
	publisher_category: string | null;
	advertiser_country: string | null;
	advertiser_category: string | null;
	last_seen_after: string | null;
	mmp_company: string | null;
	host_company: string | null;
	ad_company: string | null;
}

function buildAdExplorerPayload(data: FormData): AdExplorerPayload {
	return {
		publisher_country: data.get('publisher_country')?.toString() || null,
		publisher_category: data.get('publisher_category')?.toString() || null,
		advertiser_country: data.get('advertiser_country')?.toString() || null,
		advertiser_category: data.get('advertiser_category')?.toString() || null,
		last_seen_after: data.get('last_seen_after')?.toString() || null,
		mmp_company: data.get('mmp_company')?.toString() || null,
		host_company: data.get('host_company')?.toString() || null,
		ad_company: data.get('ad_company')?.toString() || null
	};
}

function hasExportFilters(payload: AdExplorerPayload): boolean {
	return Object.values(payload).some((value) => value != null && value.trim() !== '');
}

export const load: PageServerLoad = async ({ locals }) => {
	const [{ countries }, categories, hasB2BAccess] = await Promise.all([
		getCachedData(),
		getAppCategories(),
		locals.user
			? userHasTierAccess(locals.user.id, 'b2b_sdk', 'b2b_premium')
			: Promise.resolve(false)
	]);
	const defaultLastSeenAfter = new Date();
	defaultLastSeenAfter.setMonth(defaultLastSeenAfter.getMonth() - 6);

	return {
		countries,
		categories: categories ?? { categories: [] },
		hasB2BAccess,
		defaultLastSeenAfter: defaultLastSeenAfter.toISOString().split('T')[0]
	};
};

export const actions = {
	search: async ({ request, fetch, locals }) => {
		if (!locals.user || !(await userHasTierAccess(locals.user.id, 'b2b_sdk', 'b2b_premium'))) {
			return {
				success: false,
				error: 'Ad Explorer is available to B2B paid subscribers.',
				creatives: []
			};
		}

		const data = await request.formData();
		const api = createApiClient(fetch);
		const payload = buildAdExplorerPayload(data);

		try {
			const response = await api.post('/creatives/explore', payload, 'Ad Explorer Search');
			return { success: true, creatives: response.creatives };
		} catch (error) {
			console.error('Ad Explorer Search Error:', error);
			return { success: false, error: 'Failed to fetch ad creatives', creatives: [] };
		}
	},
	emailCsv: async (event) => {
		const { user } = requireAuthOr401(event);
		if (!(await userHasTierAccess(user.id, 'b2b_sdk', 'b2b_premium'))) {
			return {
				success: false,
				error: 'A B2B paid subscription is required to generate Ad Explorer reports.',
				creatives: []
			};
		}

		const { request, fetch } = event;
		const data = await request.formData();
		const payload = buildAdExplorerPayload(data);
		if (!hasExportFilters(payload)) {
			return {
				success: false,
				error: 'Set at least one filter before generating a report.',
				creatives: []
			};
		}

		const api = createApiClient(fetch);
		try {
			const exportResponse = await api.post(
				'/creatives/explore/export',
				{ ...payload, recipient_email: user.email, user_id: user.id },
				'Ad Explorer Export'
			);
			return {
				success: true,
				exportMessage:
					'Report queued. When it is ready, a download link will be emailed and saved in your Account Reports.',
				reportId: exportResponse.report_id
			};
		} catch (error) {
			console.error('Ad Explorer Export Error:', error);
			return {
				success: false,
				error: 'Failed to queue Ad Explorer report',
				creatives: []
			};
		}
	}
};
