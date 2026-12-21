-- The dark roast is sold by its place, like the others: Espresso becomes Nekemte.
-- Runs once. Each field changes only while it still holds the seeded value, so anything staff
-- wrote stays. Prices, stock, roast and past orders are untouched. Nothing to do on a new shop
-- (seeded with Nekemte) or where the coffee was already renamed.
UPDATE "products" SET
  "name" = 'Nekemte',
  "slug" = 'nekemte',
  "region" = CASE WHEN "region" = 'House blend' THEN 'East Wollega Zone, Nekemte' ELSE "region" END,
  "variety" = CASE WHEN "variety" = 'Heirloom blend' THEN 'Heirloom' ELSE "variety" END,
  "updated_at" = now()
WHERE "slug" = 'espresso' AND "name" = 'Espresso'
  AND NOT EXISTS (SELECT 1 FROM "products" WHERE "slug" = 'nekemte');--> statement-breakpoint
-- Stock codes follow the web address, as they do when staff save a coffee.
UPDATE "product_variants" v SET "sku" = 'NEKEMTE-' || v."size_grams"
FROM "products" p
WHERE p."id" = v."product_id" AND p."slug" = 'nekemte' AND v."sku" = 'ESPRESSO-' || v."size_grams"
  AND NOT EXISTS (SELECT 1 FROM "product_variants" x WHERE x."sku" = 'NEKEMTE-' || v."size_grams");--> statement-breakpoint
-- Sections that pick this coffee or link to its page.
UPDATE "page_sections" SET
  "content" = replace(replace("content"::text, '"espresso"', '"nekemte"'), '"/beans/espresso"', '"/beans/nekemte"')::jsonb,
  "draft_content" = replace(replace("draft_content"::text, '"espresso"', '"nekemte"'), '"/beans/espresso"', '"/beans/nekemte"')::jsonb
WHERE EXISTS (SELECT 1 FROM "products" WHERE "slug" = 'nekemte')
  AND NOT EXISTS (SELECT 1 FROM "products" WHERE "slug" = 'espresso')
  AND ("content"::text ~ '"(/beans/)?espresso"' OR "draft_content"::text ~ '"(/beans/)?espresso"');
