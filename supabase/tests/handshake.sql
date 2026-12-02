create extension if not exists pgtap with schema extensions;
begin;
select plan(10);
insert into auth.users(id,email,raw_user_meta_data) values
('10000000-0000-4000-8000-000000000001','explorer-one@test.invalid','{}'),
('10000000-0000-4000-8000-000000000002','explorer-two@test.invalid','{}'),
('10000000-0000-4000-8000-000000000003','bartender@test.invalid','{"role":"bartender"}');
insert into public.venues(id,google_place_id,name,address,location) values
('20000000-0000-4000-8000-000000000001','test-place','Test Venue','Test address',extensions.st_setsrid(extensions.st_makepoint(-74,40.7),4326)::extensions.geography);
insert into public.bartender_venues(bartender_id,venue_id) values
('10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001');
insert into public.drinks(id,venue_id,bartender_id,name,photo_path,type,teaser,price_cents) values
('30000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','Test Drink','test.jpg','mocktail','Herbal',1000);
insert into public.handshake_tokens(nonce,bartender_id,venue_id,expires_at) values
('40000000-0000-4000-8000-000000000001','10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',now()+interval '60 seconds'),
('40000000-0000-4000-8000-000000000002','10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',now()+interval '60 seconds'),
('40000000-0000-4000-8000-000000000003','10000000-0000-4000-8000-000000000003','20000000-0000-4000-8000-000000000001',now()-interval '1 second');
select lives_ok($$select public.complete_handshake('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001')$$,'First visit unlocks');
select throws_ok($$select public.complete_handshake('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000001')$$,'P0001','Code already used by this account','Nonce replay rejected');
select throws_ok($$select public.complete_handshake('10000000-0000-4000-8000-000000000003','40000000-0000-4000-8000-000000000001')$$,'P0001','Cannot verify your own visit','Self-verification rejected');
select throws_ok($$select public.complete_handshake('10000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000003')$$,'P0001','Code expired','Expired nonce rejected');
select lives_ok($$select public.complete_handshake('10000000-0000-4000-8000-000000000002','40000000-0000-4000-8000-000000000001')$$,'A second customer can use the shared bartender code');
select lives_ok($$insert into public.verified_ratings(user_id,venue_id,drink_id,session_id,stars)
select '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',id,5 from public.handshake_sessions where user_id='10000000-0000-4000-8000-000000000001'$$,'Valid rating consumes session');
select ok((select used_at is not null from public.handshake_sessions where user_id='10000000-0000-4000-8000-000000000001'),'Session marked used');
select is((select rating_count from public.drinks where id='30000000-0000-4000-8000-000000000001'),1,'Rating aggregate updated');
select public.complete_handshake('10000000-0000-4000-8000-000000000001','40000000-0000-4000-8000-000000000002');
select throws_ok($$insert into public.verified_ratings(user_id,venue_id,drink_id,session_id,stars)
select '10000000-0000-4000-8000-000000000001','20000000-0000-4000-8000-000000000001','30000000-0000-4000-8000-000000000001',id,4 from public.handshake_sessions where user_id='10000000-0000-4000-8000-000000000001' and used_at is null$$,'P0001','You can rate this drink once every 24 hours','Fresh code cannot bypass rolling rating limit');
select is((select count(*)::int from public.passport_stamps where user_id='10000000-0000-4000-8000-000000000001'),1,'Repeated same-day visits award one stamp');
select * from finish();
rollback;
