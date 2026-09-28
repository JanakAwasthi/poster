-- =============================================================================
-- Poster - 0012_news_category.sql
-- News: a twenty-fourth category for reported local news — ward updates,
-- city-hall notices, service disruptions. sort_order 0 pins it to the head
-- of the rail; the crimson swatch keeps it on the departure-board palette.
-- =============================================================================

insert into public.categories (slug, name, name_ne, icon, color, sort_order)
values ('news', 'News', 'समाचार', 'newspaper', '#b91c1c', 0)
on conflict (slug) do nothing;
