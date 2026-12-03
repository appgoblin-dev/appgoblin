SELECT
    ac.run_id,
    ac.run_at,
    ac.pub_name,
    ac.adv_name,
    ac.pub_store_id,
    ac.adv_store_id,
    ac.host_domain,
    ac.host_domain_company_domain,
    ac.host_domain_company_name,
    ac.ad_domain,
    ac.ad_domain_company_domain,
    ac.ad_domain_company_name,
    ac.vhash,
    ac.md5_hash,
    ac.file_extension,
    ac.mmp_name,
    ac.mmp_domain,
    CASE
        WHEN ac.pub_icon_url_100 IS NOT NULL
            THEN
                CONCAT(
                    'https://media.appgoblin.info/app-icons/',
                    ac.pub_store_id,
                    '/',
                    ac.pub_icon_url_100
                )
        ELSE ac.pub_icon_url_512
    END AS pub_icon_url,
    CASE
        WHEN ac.adv_icon_url_100 IS NOT NULL
            THEN
                CONCAT(
                    'https://media.appgoblin.info/app-icons/',
                    ac.adv_store_id,
                    '/',
                    ac.adv_icon_url_100
                )
        ELSE ac.adv_icon_url_512
    END AS adv_icon_url
FROM frontend.advertiser_creatives AS ac
WHERE
    (
        (
            CAST(:publisher_country AS text) IS NULL
            AND CAST(:publisher_category AS text) IS NULL
        )
        OR EXISTS (
            SELECT 1
            FROM frontend.store_apps_overview AS pub
            LEFT JOIN countries AS pub_country ON pub.country_id = pub_country.id
            WHERE
                pub.store_id = ac.pub_store_id
                AND (
                    CAST(:publisher_country AS text) IS NULL
                    OR pub_country.alpha2 = :publisher_country
                )
                AND (
                    CAST(:publisher_category AS text) IS NULL
                    OR pub.category LIKE :publisher_category
                )
        )
    )
    AND (
        (
            CAST(:advertiser_country AS text) IS NULL
            AND CAST(:advertiser_category AS text) IS NULL
        )
        OR EXISTS (
            SELECT 1
            FROM frontend.store_apps_overview AS adv
            LEFT JOIN countries AS adv_country ON adv.country_id = adv_country.id
            WHERE
                adv.store_id = ac.adv_store_id
                AND (
                    CAST(:advertiser_country AS text) IS NULL
                    OR adv_country.alpha2 = :advertiser_country
                )
                AND (
                    CAST(:advertiser_category AS text) IS NULL
                    OR adv.category LIKE :advertiser_category
                )
        )
    )
    AND (
        CAST(:last_seen_after AS date) IS NULL
        OR ac.run_at >= CAST(:last_seen_after AS date)
    )
    AND (
        CAST(:mmp_company AS text) IS NULL
        OR ac.mmp_name ILIKE :mmp_company
        OR ac.mmp_domain ILIKE :mmp_company
    )
    AND (
        CAST(:host_company AS text) IS NULL
        OR ac.host_domain_company_name ILIKE :host_company
        OR ac.host_domain_company_domain ILIKE :host_company
        OR ac.host_domain ILIKE :host_company
    )
    AND (
        CAST(:ad_company AS text) IS NULL
        OR ac.ad_domain_company_name ILIKE :ad_company
        OR ac.ad_domain_company_domain ILIKE :ad_company
        OR ac.ad_domain ILIKE :ad_company
    )
ORDER BY ac.run_at DESC NULLS LAST
LIMIT :limit;
