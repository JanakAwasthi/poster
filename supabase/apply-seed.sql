-- ============================================================================
-- seed.sql (demo data + demo auth users)
-- Run ONLY after apply-migrations.sql succeeds.
-- ============================================================================

-- ============================================================================
-- Poster - seed.sql
-- Realistic demo data for a Nepali hyperlocal feed.
--
-- * Idempotent: every statement is guarded, so running it twice is safe.
-- * Run AFTER all migrations, from the Supabase SQL editor.
-- * Every id below is a fixed, readable UUID so re-runs and debugging are easy.
--
-- DEMO CREDENTIALS (development only - never reuse this password anywhere real)
--   sita.shrestha@example.com      /  PosterDemo!2026
--   ram.thapa@example.com          /  PosterDemo!2026
--   aayush.gurung@example.com      /  PosterDemo!2026
--   maya.karki@example.com         /  PosterDemo!2026
--   nabin.rai@example.com          /  PosterDemo!2026
--   notices@poster.example.com     /  PosterDemo!2026   (admin)
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. Demo accounts
--    auth.users insert fires on_auth_user_created -> profiles + preferences.
-- ---------------------------------------------------------------------------
insert into auth.users (
  instance_id, id, aud, role, email, encrypted_password,
  email_confirmed_at, confirmation_sent_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data
) values
  ('00000000-0000-0000-0000-000000000000',
   'a1000000-0000-4000-8000-000000000001',
   'authenticated','authenticated','sita.shrestha@example.com',
   extensions.crypt('PosterDemo!2026', extensions.gen_salt('bf')),
   now(), now(), now() - interval '14 months', now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Sita Shrestha","user_name":"sita_shrestha"}'),

  ('00000000-0000-0000-0000-000000000000',
   'a1000000-0000-4000-8000-000000000002',
   'authenticated','authenticated','ram.thapa@example.com',
   extensions.crypt('PosterDemo!2026', extensions.gen_salt('bf')),
   now(), now(), now() - interval '9 months', now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Ram Thapa","user_name":"ram_thapa"}'),

  ('00000000-0000-0000-0000-000000000000',
   'a1000000-0000-4000-8000-000000000003',
   'authenticated','authenticated','aayush.gurung@example.com',
   extensions.crypt('PosterDemo!2026', extensions.gen_salt('bf')),
   now(), now(), now() - interval '5 months', now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Aayush Gurung","user_name":"aayush_gurung"}'),

  ('00000000-0000-0000-0000-000000000000',
   'a1000000-0000-4000-8000-000000000004',
   'authenticated','authenticated','maya.karki@example.com',
   extensions.crypt('PosterDemo!2026', extensions.gen_salt('bf')),
   now(), now(), now() - interval '3 months', now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Maya Karki","user_name":"maya_karki"}'),

  ('00000000-0000-0000-0000-000000000000',
   'a1000000-0000-4000-8000-000000000005',
   'authenticated','authenticated','nabin.rai@example.com',
   extensions.crypt('PosterDemo!2026', extensions.gen_salt('bf')),
   now(), now(), now() - interval '6 weeks', now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Nabin Rai","user_name":"nabin_rai"}'),

  ('00000000-0000-0000-0000-000000000000',
   'a1000000-0000-4000-8000-000000000006',
   'authenticated','authenticated','notices@poster.example.com',
   extensions.crypt('PosterDemo!2026', extensions.gen_salt('bf')),
   now(), now(), now() - interval '1 year', now(),
   '{"provider":"email","providers":["email"]}',
   '{"full_name":"Poster Notices","user_name":"poster_notices"}')
on conflict (id) do nothing;

-- GoTrue scans these token columns into non-nullable Go strings and always
-- writes an empty string, never NULL. Rows inserted directly by this seed
-- would leave them NULL, which makes grant_type=password fail with a 500
-- during user lookup (before the password is checked).
update auth.users
set confirmation_token         = coalesce(confirmation_token, ''),
    recovery_token             = coalesce(recovery_token, ''),
    email_change               = coalesce(email_change, ''),
    email_change_token_new     = coalesce(email_change_token_new, ''),
    email_change_token_current = coalesce(email_change_token_current, ''),
    reauthentication_token     = coalesce(reauthentication_token, ''),
    phone_change               = coalesce(phone_change, ''),
    phone_change_token         = coalesce(phone_change_token, '')
where instance_id = '00000000-0000-0000-0000-000000000000'
  and (email like '%@example.com' or email like '%@poster.example.com')
  and (
    confirmation_token is null
    or recovery_token is null
    or email_change is null
    or email_change_token_new is null
    or email_change_token_current is null
    or reauthentication_token is null
    or phone_change is null
    or phone_change_token is null
  );

-- ---------------------------------------------------------------------------
-- 2. Profile enrichment (the trigger above already created the rows)
-- ---------------------------------------------------------------------------
update public.profiles p
set city         = v.city,
    municipality = v.municipality,
    area         = v.area,
    bio          = v.bio,
    role         = v.role::public.user_role,
    is_verified  = v.verified
from (values
  ('a1000000-0000-4000-8000-000000000001'::uuid, 'Kathmandu', 'Kathmandu Metropolitan City', 'Putalisadak', 'Community organiser. I post verified job openings and room listings around the valley.', 'user',   true),
  ('a1000000-0000-4000-8000-000000000002'::uuid, 'Pokhara',   'Pokhara Metropolitan City',   'Lakeside',    'Teacher and tutor. Sharing SEE and class 11-12 tuition, plus local events in Kaski.', 'user', true),
  ('a1000000-0000-4000-8000-000000000003'::uuid, 'Lalitpur',  'Lalitpur Metropolitan City',  'Jhamsikhel',  'Electrician by trade. Happy to help with small repairs in Lalitpur.', 'user', false),
  ('a1000000-0000-4000-8000-000000000004'::uuid, 'Bhaktapur', 'Bhaktapur Metropolitan City', 'Suryamandala','Ward volunteer. Clean-up drives, lost & found, and local notices for Bhaktapur.', 'user', false),
  ('a1000000-0000-4000-8000-000000000005'::uuid, 'Biratnagar','Biratnagar Metropolitan City','Golchha',     'Small business owner. Food, vehicles and community help in Morang.', 'user', false),
  ('a1000000-0000-4000-8000-000000000006'::uuid, 'Kathmandu', 'Kathmandu Metropolitan City', 'Ward 32',     'Official notices from the Poster team.', 'admin', true)
) as v(id, city, municipality, area, bio, role, verified)
where p.id = v.id;

update public.user_preferences up
set city = v.city, municipality = v.municipality, area = v.area
from (values
  ('a1000000-0000-4000-8000-000000000001'::uuid, 'Kathmandu', 'Kathmandu Metropolitan City', 'Putalisadak'),
  ('a1000000-0000-4000-8000-000000000002'::uuid, 'Pokhara',   'Pokhara Metropolitan City',   'Lakeside'),
  ('a1000000-0000-4000-8000-000000000003'::uuid, 'Lalitpur',  'Lalitpur Metropolitan City',  'Jhamsikhel'),
  ('a1000000-0000-4000-8000-000000000004'::uuid, 'Bhaktapur', 'Bhaktapur Metropolitan City', 'Suryamandala'),
  ('a1000000-0000-4000-8000-000000000005'::uuid, 'Biratnagar','Biratnagar Metropolitan City','Golchha'),
  ('a1000000-0000-4000-8000-000000000006'::uuid, 'Kathmandu', 'Kathmandu Metropolitan City', 'Ward 32')
) as v(id, city, municipality, area)
where up.user_id = v.id;

-- ---------------------------------------------------------------------------
-- 3. Approved contributor profiles (required to publish as a normal user)
-- ---------------------------------------------------------------------------
insert into public.poster_profiles (
  user_id, display_name, city, municipality, organization, occupation,
  verified, trust_score, joined_at
)
select * from (values
  ('a1000000-0000-4000-8000-000000000001'::uuid, 'Sita Shrestha',   'Kathmandu', 'Kathmandu Metropolitan City', 'Kathmandu Job Network',     'Community organiser', true,  8.50, now() - interval '14 months'),
  ('a1000000-0000-4000-8000-000000000002'::uuid, 'Ram Thapa',       'Pokhara',   'Pokhara Metropolitan City',   'Kaski Learning Centre',     'Teacher',              true,  7.20, now() - interval '9 months'),
  ('a1000000-0000-4000-8000-000000000003'::uuid, 'Aayush Gurung',   'Lalitpur',  'Lalitpur Metropolitan City',  null,                       'Electrician',          false, 3.10, now() - interval '5 months'),
  ('a1000000-0000-4000-8000-000000000004'::uuid, 'Maya Karki',      'Bhaktapur', 'Bhaktapur Metropolitan City', 'Bhaktapur Ward Volunteers','Ward volunteer',       false, 4.65, now() - interval '3 months'),
  ('a1000000-0000-4000-8000-000000000005'::uuid, 'Nabin Rai',       'Biratnagar','Biratnagar Metropolitan City',null,                       'Business owner',       false, 2.40, now() - interval '6 weeks')
) as v(user_id, display_name, city, municipality, organization, occupation, verified, trust_score, joined_at)
where not exists (
  select 1 from public.poster_profiles pp where pp.user_id = v.user_id
);

-- ---------------------------------------------------------------------------
-- 4. Posters
--    lat/lng below are the TRUE points; the before-insert trigger stores them
--    in poster_locations and publishes the redacted copy on public.posters.
-- ---------------------------------------------------------------------------
insert into public.posters (
  id, creator_id, title, description, category_id, tags,
  lat, lng, location_label, location_privacy, city, municipality, area,
  contact_phone, contact_whatsapp, contact_url,
  status, visibility, published_at, expires_at, created_at, updated_at
)
select
  v.id, v.creator_id, v.title, v.description,
  (select c.id from public.categories c where c.slug = v.category_slug),
  v.tags, v.lat, v.lng, v.location_label, v.location_privacy::public.location_privacy,
  v.city, v.municipality, v.area,
  v.contact_phone, v.contact_whatsapp, v.contact_url,
  'active', 'public', v.created_at, v.created_at + interval '30 days',
  v.created_at, v.created_at
from (values
  ('a2000000-0000-4000-8000-000000000001'::uuid,
   'a1000000-0000-4000-8000-000000000001'::uuid,
   'Frontend Developer (React) - Kathmandu fintech',
   'We are a small Kathmandu-based fintech team hiring a frontend developer comfortable with React and TypeScript. Hybrid schedule, three days in the office near Putalisadak. Salary range NPR 80,000 - 120,000 per month depending on experience. Please send a short note plus a GitHub link through the message button - no agencies.',
   'jobs', '{react,typescript,hiring,hybrid}'::text[],
   27.7050, 85.3150, 'Putalisadak, Kathmandu', 'exact',
   'Kathmandu', 'Kathmandu Metropolitan City', 'Putalisadak',
   '+977-1-4412345', '+977-9801111111', 'https://example.com/careers',
   now() - interval '2 days'),

  ('a2000000-0000-4000-8000-000000000002'::uuid,
   'a1000000-0000-4000-8000-000000000001'::uuid,
   '1BHK room for rent near Putalisadak',
   'Bright 1BHK on the second floor, five minutes walk from Putalisadak chowk. Attached bathroom, western toilet, water tank and inverter included. Ideal for one working professional. Rent NPR 16,500 per month, two months advance. No brokerage. Available from the 1st of next month.',
   'rooms-flats', '{rent,1bhk,putalisadak,no-brokerage}'::text[],
   27.7062, 85.3141, 'Putalisadak, Kathmandu', 'approximate',
   'Kathmandu', 'Kathmandu Metropolitan City', 'Putalisadak',
   '+977-1-4412346', '+977-9801111111', null,
   now() - interval '5 days'),

  ('a2000000-0000-4000-8000-000000000003'::uuid,
   'a1000000-0000-4000-8000-000000000002'::uuid,
   'SEE 2082 preparation tuition - Maths and Science',
   'Daily tuition for class 10 students preparing for SEE, covering Compulsory Maths and Science. Batches of at most 12 students, morning and evening slots available. taught by a licensed secondary teacher. Trial class is free - message me to reserve a seat.',
   'tuition', '{see,class-10,maths,science,pokhara}'::text[],
   28.2096, 83.9556, 'Lakeside, Pokhara', 'exact',
   'Pokhara', 'Pokhara Metropolitan City', 'Lakeside',
   '+977-61-460111', '+977-9802222222', null,
   now() - interval '1 day'),

  ('a2000000-0000-4000-8000-000000000004'::uuid,
   'a1000000-0000-4000-8000-000000000002'::uuid,
   'Sunday farmers market at Ratna Mandir',
   'Weekly farmers market every Sunday from 7:00 to 11:00 am behind Ratna Mandir. Local growers bring seasonal vegetables, hill citrus, honey and yak cheese. Bring your own bag - single use plastic is not allowed inside the market area.',
   'events', '{market,sunday,local-farmers,pokhara}'::text[],
   28.2110, 83.9590, 'Ratna Mandir, Pokhara', 'area',
   'Pokhara', 'Pokhara Metropolitan City', 'Ratna Mandir',
   null, '+977-9802222222', null,
   now() - interval '3 days'),

  ('a2000000-0000-4000-8000-000000000005'::uuid,
   'a1000000-0000-4000-8000-000000000003'::uuid,
   'Lost: black bicycle near Ratnapark',
   'Black mountain bike with a red bottle cage, left unlocked outside the Ratnapark bus stop on Tuesday evening around 7 pm. Rear brake is slightly loose. Small reward for whoever finds it - message with a photo and I will confirm the details.',
   'lost-found', '{lost,bicycle,ratnapark,lalitpur}'::text[],
   27.6790, 85.3170, 'Ratnapark, Lalitpur', 'exact',
   'Lalitpur', 'Lalitpur Metropolitan City', 'Jhamsikhel',
   '+977-1-5512345', '+977-9803333333', null,
   now() - interval '6 hours'),

  ('a2000000-0000-4000-8000-000000000006'::uuid,
   'a1000000-0000-4000-8000-000000000003'::uuid,
   'House wiring and electrical repair - Lalitpur',
   'Licensed electrician available for house wiring, fan and light installation, MCB replacement and inverter setup across Lalitpur. Same day visit for urgent faults. Free quote before any work starts - send a photo of the problem and your ward number.',
   'services', '{electrician,repair,lalitpur,home-services}'::text[],
   27.6740, 85.3230, 'Jhamsikhel, Lalitpur', 'exact',
   'Lalitpur', 'Lalitpur Metropolitan City', 'Jhamsikhel',
   '+977-1-5512346', '+977-9803333333', null,
   now() - interval '4 days'),

  ('a2000000-0000-4000-8000-000000000007'::uuid,
   'a1000000-0000-4000-8000-000000000004'::uuid,
   'Neighbourhood clean-up drive in Suryamandala',
   'Monthly clean-up of the Suryamandala pond area this Saturday from 6:30 am. Gloves and sacks are provided; please bring a water bottle. We will sort waste at the collection point and hand over recyclables to the ward office. Volunteers of all ages welcome.',
   'community', '{volunteer,cleanup,bhaktapur,environment}'::text[],
   27.6710, 85.4298, 'Suryamandala, Bhaktapur', 'area',
   'Bhaktapur', 'Bhaktapur Metropolitan City', 'Suryamandala',
   null, '+977-9804444444', null,
   now() - interval '2 days'),

  ('a2000000-0000-4000-8000-000000000008'::uuid,
   'a1000000-0000-4000-8000-000000000004'::uuid,
   'Used Honda Activa 2019 for sale',
   'Honda Activa 2019 model, single owner, all service records available. New tyres fitted last month, insurance valid until Baisakh. Odometer reads 21,400 km. Asking NPR 145,000 - slightly negotiable after inspection. Test ride possible in Bhaktapur on weekends.',
   'vehicles', '{activa,scooter,used,bhaktapur}'::text[],
   27.6730, 85.4270, 'Kamal Vinyak, Bhaktapur', 'exact',
   'Bhaktapur', 'Bhaktapur Metropolitan City', 'Suryamandala',
   '+977-1-6612345', '+977-9804444444', null,
   now() - interval '8 days'),

  ('a2000000-0000-4000-8000-000000000009'::uuid,
   'a1000000-0000-4000-8000-000000000005'::uuid,
   'Home-made momo delivery in Biratnagar',
   'Steamed chicken and buff momo, prepared fresh every evening in Golchha. Minimum order 20 pieces, free delivery within three kilometres. Jhol and tomato achar included. Halal meat only. Order before 4 pm for dinner delivery.',
   'food', '{momo,delivery,biratnagar,halal}'::text[],
   26.4670, 87.2730, 'Golchha, Biratnagar', 'exact',
   'Biratnagar', 'Biratnagar Metropolitan City', 'Golchha',
   '+977-21-470111', '+977-9805555555', null,
   now() - interval '12 hours'),

  ('a2000000-0000-4000-8000-000000000010'::uuid,
   'a1000000-0000-4000-8000-000000000005'::uuid,
   'Blood donation camp at BIR Hospital - this Friday',
   'Voluntary blood donation camp this Friday from 9:00 am to 2:00 pm in the BIR Hospital auditorium, organised with the Nepal Red Cross. Anyone aged 18 to 60 in good health may donate. Bring a photo ID and eat a light meal beforehand.',
   'emergency', '{blood-donation,red-cross,biratnagar}'::text[],
   26.4700, 87.2760, 'BIR Hospital, Biratnagar', 'area',
   'Biratnagar', 'Biratnagar Metropolitan City', 'Golchha',
   null, null, null,
   now() - interval '1 day'),

  ('a2000000-0000-4000-8000-000000000011'::uuid,
   'a1000000-0000-4000-8000-000000000006'::uuid,
   'Ward office closed on Friday for Dashain preparation',
   'The ward service counter will remain closed this Friday while the compound is prepared for the Dashain programme. Birth registration, citizenship assistance and file collection resume Saturday morning at 10:00. Emergency contacts are available through the ward helpline.',
   'government', '{notice,closure,dashain,kathmandu}'::text[],
   27.7215, 85.3620, 'Ward 32 Office, Kathmandu', 'area',
   'Kathmandu', 'Kathmandu Metropolitan City', 'Ward 32',
   null, null, 'https://example.com/notices',
   now() - interval '18 hours')
) as v(
  id, creator_id, title, description, category_slug, tags,
  lat, lng, location_label, location_privacy, city, municipality, area,
  contact_phone, contact_whatsapp, contact_url, created_at
)
where not exists (select 1 from public.posters p where p.id = v.id);

-- ---------------------------------------------------------------------------
-- 5. Likes (counters + notification + interaction rows come from triggers)
-- ---------------------------------------------------------------------------
insert into public.poster_likes (poster_id, user_id, created_at)
select p.poster_id, p.user_id, now() - (p.ago || ' minutes')::interval
from (values
  ('a2000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,1800),
  ('a2000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,1620),
  ('a2000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,1440),
  ('a2000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,1500),
  ('a2000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,900),
  ('a2000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,700),
  ('a2000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,640),
  ('a2000000-0000-4000-8000-000000000004'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,520),
  ('a2000000-0000-4000-8000-000000000005'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,300),
  ('a2000000-0000-4000-8000-000000000005'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,240),
  ('a2000000-0000-4000-8000-000000000005'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,200),
  ('a2000000-0000-4000-8000-000000000006'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,2100),
  ('a2000000-0000-4000-8000-000000000006'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,1980),
  ('a2000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,1200),
  ('a2000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,1150),
  ('a2000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,1100),
  ('a2000000-0000-4000-8000-000000000008'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,400),
  ('a2000000-0000-4000-8000-000000000009'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,350),
  ('a2000000-0000-4000-8000-000000000009'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,320),
  ('a2000000-0000-4000-8000-000000000010'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,260),
  ('a2000000-0000-4000-8000-000000000010'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,250),
  ('a2000000-0000-4000-8000-000000000011'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,120)
) as p(poster_id, user_id, ago)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 6. Saves
-- ---------------------------------------------------------------------------
insert into public.saved_posters (poster_id, user_id, created_at)
select p.poster_id, p.user_id, now() - (p.ago || ' hours')::interval
from (values
  ('a2000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,30),
  ('a2000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,26),
  ('a2000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,20),
  ('a2000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,14),
  ('a2000000-0000-4000-8000-000000000008'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,9),
  ('a2000000-0000-4000-8000-000000000010'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,5)
) as p(poster_id, user_id, ago)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 7. Comments (including one nested reply)
-- ---------------------------------------------------------------------------
insert into public.comments (id, poster_id, user_id, parent_id, body, created_at, updated_at)
select v.id, v.poster_id, v.user_id, v.parent_id, v.body, now() - (v.ago || ' minutes')::interval, now()
from (values
  ('a3000000-0000-4000-8000-000000000001'::uuid,'a2000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,null::uuid,'Is the role hybrid all week or only two days in office?',300),
  ('a3000000-0000-4000-8000-000000000002'::uuid,'a2000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid','a3000000-0000-4000-8000-000000000001'::uuid','Three days in office, Tuesday to Thursday. The other two are work from home.',260),
  ('a3000000-0000-4000-8000-000000000003'::uuid,'a2000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,null::uuid,'Is the inverter included in the rent or is it separate?',900),
  ('a3000000-0000-4000-8000-000000000004'::uuid,'a2000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,null::uuid,'Do you have an evening batch after 6 pm?',540),
  ('a3000000-0000-4000-8000-000000000005'::uuid,'a2000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,null::uuid,'Yes, 6:15 pm to 7:45 pm on weekdays. Weekend revision is optional.',500),
  ('a3000000-0000-4000-8000-000000000006'::uuid,'a2000000-0000-4000-8000-000000000004'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,null::uuid,'Is the market moving indoors if it rains?',780),
  ('a3000000-0000-4000-8000-000000000007'::uuid,'a2000000-0000-4000-8000-000000000005'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,null::uuid,'Was there a blue lock on it? I saw one chained to the same post.',120),
  ('a3000000-0000-4000-8000-000000000008'::uuid,'a2000000-0000-4000-8000-000000000005'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,null::uuid,'Red bottle cage, no lock attached. Please send a photo before we go further.',95),
  ('a3000000-0000-4000-8000-000000000009'::uuid,'a2000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,null::uuid,'Count me in. Should we bring our own gloves anyway?',600),
  ('a3000000-0000-4000-8000-000000000010'::uuid,'a2000000-0000-4000-8000-000000000009'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,null::uuid,'Do you deliver to Ranipokhari as well?',210),
  ('a3000000-0000-4000-8000-000000000011'::uuid,'a2000000-0000-4000-8000-000000000010'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,null::uuid,'Is the camp open to first time donors?',180),
  ('a3000000-0000-4000-8000-000000000012'::uuid,'a2000000-0000-4000-8000-000000000006'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,null::uuid,'Do you cover Baneshwor as well, or only Lalitpur?',420)
) as v(id, poster_id, user_id, parent_id, body, ago)
where not exists (select 1 from public.comments c where c.id = v.id);

-- A few comment likes
insert into public.comment_likes (comment_id, user_id)
select * from (values
  ('a3000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid),
  ('a3000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid),
  ('a3000000-0000-4000-8000-000000000009'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid)
) as v(comment_id, user_id)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 8. Follows
-- ---------------------------------------------------------------------------
insert into public.follows (follower_id, followee_id, created_at)
select v.follower_id, v.followee_id, now() - (v.days || ' days')::interval
from (values
  ('a1000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,40),
  ('a1000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,38),
  ('a1000000-0000-4000-8000-000000000004'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,30),
  ('a1000000-0000-4000-8000-000000000005'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,25),
  ('a1000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,44),
  ('a1000000-0000-4000-8000-000000000004'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,28),
  ('a1000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,35),
  ('a1000000-0000-4000-8000-000000000004'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,33),
  ('a1000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,22),
  ('a1000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,21),
  ('a1000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,17),
  ('a1000000-0000-4000-8000-000000000006'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,15),
  ('a1000000-0000-4000-8000-000000000006'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,15),
  ('a1000000-0000-4000-8000-000000000006'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,15)
) as v(follower_id, followee_id, days)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 9. Views (deduped per poster / viewer / fixed day -> idempotent)
-- ---------------------------------------------------------------------------
insert into public.poster_views (poster_id, viewer_id, viewer_hash, day, created_at)
select v.poster_id, v.viewer_id, v.viewer_hash, '2026-09-20'::date,
       now() - (v.ago || ' hours')::interval
from (values
  ('a2000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,'seed-v1',30),
  ('a2000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,'seed-v2',28),
  ('a2000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,'seed-v3',27),
  ('a2000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,'seed-v4',25),
  ('a2000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,'seed-v5',22),
  ('a2000000-0000-4000-8000-000000000005'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,'seed-v6',20),
  ('a2000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000005'::uuid,'seed-v7',18),
  ('a2000000-0000-4000-8000-000000000007'::uuid,'a1000000-0000-4000-8000-000000000006'::uuid,'seed-v8',16),
  ('a2000000-0000-4000-8000-000000000009'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,'seed-v9',12),
  ('a2000000-0000-4000-8000-000000000010'::uuid,'a1000000-0000-4000-8000-000000000004'::uuid,'seed-v10',10),
  ('a2000000-0000-4000-8000-000000000011'::uuid,'a1000000-0000-4000-8000-000000000003'::uuid,'seed-v11',4)
) as v(poster_id, viewer_id, viewer_hash, ago)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 10. A 1:1 conversation about the room listing, with three messages
--     user_a must sort before user_b (constraint conversation_pair_ordered),
--     so the pair is Sita (…0001) < Ram (…0002).
-- ---------------------------------------------------------------------------
insert into public.conversations (id, user_a, user_b, subject_poster_id, last_message_at, created_at)
select 'a4000000-0000-4000-8000-000000000001'::uuid,
       'a1000000-0000-4000-8000-000000000001'::uuid,
       'a1000000-0000-4000-8000-000000000002'::uuid,
       'a2000000-0000-4000-8000-000000000002'::uuid,
       now() - interval '20 minutes',
       now() - interval '3 hours'
where not exists (select 1 from public.conversations where id = 'a4000000-0000-4000-8000-000000000001');

-- Messages are inserted before participants so the unread counters below are
-- written explicitly instead of being double counted by trg_message_after_insert.
insert into public.messages (id, conversation_id, sender_id, body, kind, created_at)
select v.id, 'a4000000-0000-4000-8000-000000000001'::uuid, v.sender_id, v.body, 'text',
       now() - (v.ago || ' minutes')::interval
from (values
  ('a5000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,'Namaste, is the room still available from the 1st?',180),
  ('a5000000-0000-4000-8000-000000000002'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,'Yes it is. Would you like to see it this evening around 5?',150),
  ('a5000000-0000-4000-8000-000000000003'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,'That works. Please share the exact location on the map.',20)
) as v(id, sender_id, body, ago)
where not exists (select 1 from public.messages m where m.id = v.id);

insert into public.conversation_participants (conversation_id, user_id, last_read_at, unread_count, joined_at)
select v.conversation_id, v.user_id, v.last_read_at, v.unread_count, now() - interval '3 hours'
from (values
  ('a4000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000001'::uuid,now() - interval '100 minutes',1),
  ('a4000000-0000-4000-8000-000000000001'::uuid,'a1000000-0000-4000-8000-000000000002'::uuid,now() - interval '15 minutes',0)
) as v(conversation_id, user_id, last_read_at, unread_count)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 11. An open report for the moderation queue
-- ---------------------------------------------------------------------------
insert into public.reports (
  id, reporter_id, target_type, target_id, reason, details, status, created_at
)
select 'a6000000-0000-4000-8000-000000000001'::uuid,
       'a1000000-0000-4000-8000-000000000005'::uuid,
       'poster',
       'a2000000-0000-4000-8000-000000000008'::uuid,
       'fake_information',
       'The odometer reading in the photos does not match the listing. Two different readings are visible in the last two images.',
       'open',
       now() - interval '1 day'
where not exists (select 1 from public.reports where id = 'a6000000-0000-4000-8000-000000000001');

-- ---------------------------------------------------------------------------
-- 12. Badges
-- ---------------------------------------------------------------------------
insert into public.user_badges (user_id, badge_key, awarded_at, reason)
select v.user_id, v.badge_key, now() - (v.days || ' days')::interval, v.reason
from (values
  ('a1000000-0000-4000-8000-000000000001'::uuid,'first_poster'::text,400,'Published the first poster on Poster'),
  ('a1000000-0000-4000-8000-000000000001'::uuid,'community_helper'::text,200,'Consistently answered questions in the comments'),
  ('a1000000-0000-4000-8000-000000000001'::uuid,'trusted_poster'::text,120,'Verified contributor with no upheld reports'),
  ('a1000000-0000-4000-8000-000000000002'::uuid,'local_contributor'::text,180,'Regularly posts local events in Kaski'),
  ('a1000000-0000-4000-8000-000000000004'::uuid,'eco_hero'::text,60,'Organised neighbourhood clean-up drives'),
  ('a1000000-0000-4000-8000-000000000005'::uuid,'first_poster'::text,45,'Published the first poster on Poster')
) as v(user_id, badge_key, days, reason)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- 13. Recent searches + a couple of moderation actions for the audit log
-- ---------------------------------------------------------------------------
insert into public.recent_searches (user_id, query, created_at)
select v.user_id, v.query, now() - (v.ago || ' hours')::interval
from (values
  ('a1000000-0000-4000-8000-000000000002'::uuid,'room near lakeside',18),
  ('a1000000-0000-4000-8000-000000000003'::uuid,'electrician',12),
  ('a1000000-0000-4000-8000-000000000005'::uuid,'blood donation',6)
) as v(user_id, query, ago)
on conflict do nothing;

insert into public.moderation_actions (
  id, moderator_id, action, target_type, target_id, reason, metadata, created_at
)
select v.id, v.moderator_id, v.action, v.target_type, v.target_id, v.reason, v.metadata,
       now() - (v.hours || ' hours')::interval
from (values
  ('a7000000-0000-4000-8000-000000000001'::uuid,
   'a1000000-0000-4000-8000-000000000006'::uuid,
   'note'::text,'poster','a2000000-0000-4000-8000-000000000008'::uuid,
   'Awaiting seller response to the report'::text,
   '{"source":"seed"}'::jsonb, 20),
  ('a7000000-0000-4000-8000-000000000002'::uuid,
   'a1000000-0000-4000-8000-000000000006'::uuid,
   'approved_application'::text,'user','a1000000-0000-4000-8000-000000000001'::uuid,
   'Verified contributor application'::text,
   '{"source":"seed"}'::jsonb, 300)
) as v(id, moderator_id, action, target_type, target_id, reason, metadata, hours)
where not exists (select 1 from public.moderation_actions m where m.id = v.id);
