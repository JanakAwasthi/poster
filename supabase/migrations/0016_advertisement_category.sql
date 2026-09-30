-- =============================================================================
-- Poster - 0016_advertisement_category.sql
-- Advertisement: a twenty-fifth category for paid/promoted postings and
-- business ads — distinct from Offers (discounts) and Announcements
-- (community notices). The amber-700 swatch sits apart from the crimson
-- emergency family and the yellow offers chip; sort_order 24 slots it
-- right before Other. `icon: ad` matches the lucide `Ad` glyph wired in
-- src/components/category-icon.tsx.
-- =============================================================================

insert into public.categories (slug, name, name_ne, icon, color, sort_order)
values ('advertisement', 'Advertisement', 'विज्ञापन', 'ad', '#b45309', 24)
on conflict (slug) do nothing;
