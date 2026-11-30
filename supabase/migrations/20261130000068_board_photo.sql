-- Board page: a full group photo at the top. The Chairman uploads it in
-- Portal → Site (stored in the public "site" bucket); shown once published.
insert into public.site_sections (key, owner_kind, title, body, is_published)
values ('board_photo', null, 'Board group photo', '{}'::jsonb, false)
on conflict (key) do nothing;
