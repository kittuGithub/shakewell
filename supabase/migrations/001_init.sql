create extension if not exists postgis with schema extensions;
create extension if not exists "uuid-ossp" with schema extensions;
create extension if not exists pgcrypto with schema extensions;

create table public.profiles (
  id uuid primary key references auth.users on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  role text not null default 'explorer' check (role in ('explorer','bartender')),
  bio text not null default '' check (char_length(bio) <= 500),
  created_at timestamptz not null default now()
);
create function public.create_profile() returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into profiles(id,display_name,role) values(new.id, left(coalesce(nullif(new.raw_user_meta_data->>'display_name',''),'Explorer'),80),case when new.raw_user_meta_data->>'role'='bartender' then 'bartender' else 'explorer' end);
  return new;
end $$;
create trigger on_auth_user_created after insert on auth.users for each row execute function public.create_profile();

-- Venue coordinates and descriptive fields are supplied by the venue member.
-- Google content is returned transiently by the edge function, never copied here.
create table public.venues (
  id uuid primary key default extensions.uuid_generate_v4(),
  google_place_id text unique not null,
  name text not null check (char_length(name) between 1 and 120),
  address text not null check (char_length(address) between 1 and 300),
  location extensions.geography(Point,4326) not null,
  hours text not null default '' check (char_length(hours)<=1000),
  created_by uuid references public.profiles on delete set null,
  created_at timestamptz not null default now()
);
create index venues_location_idx on public.venues using gist(location);
create table public.bartender_venues (
  bartender_id uuid references public.profiles on delete cascade,
  venue_id uuid references public.venues on delete cascade,
  affiliation text not null default 'self_declared' check(affiliation in ('self_declared','confirmed')),
  created_at timestamptz not null default now(),
  primary key(bartender_id,venue_id)
);
create table public.drinks (
  id uuid primary key default extensions.uuid_generate_v4(),
  venue_id uuid not null references public.venues on delete cascade,
  bartender_id uuid not null references public.profiles on delete cascade,
  name text not null check(char_length(name) between 2 and 100),
  photo_path text not null,
  type text not null check(type in ('cocktail','mocktail')),
  flavor_tags text[] not null default '{}',
  glassware text not null default '' check(char_length(glassware)<=80),
  teaser text not null check(char_length(teaser) between 1 and 300),
  price_cents integer not null check(price_cents between 0 and 100000),
  currency text not null default 'USD' check(currency='USD'),
  in_stock boolean not null default true,
  average_rating numeric not null default 0,
  rating_count integer not null default 0,
  created_at timestamptz not null default now(),
  foreign key (bartender_id,venue_id) references public.bartender_venues on delete cascade
);
create index drinks_venue_idx on public.drinks(venue_id);
create table public.handshake_tokens (
  nonce uuid primary key,
  bartender_id uuid not null,
  venue_id uuid not null,
  expires_at timestamptz not null,
  foreign key(bartender_id,venue_id) references public.bartender_venues on delete cascade
);
create table public.handshake_sessions (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references public.profiles on delete cascade,
  venue_id uuid not null references public.venues on delete cascade,
  bartender_id uuid not null references public.profiles on delete cascade,
  nonce uuid not null references public.handshake_tokens on delete cascade,
  expires_at timestamptz not null default now()+interval '15 minutes',
  used_at timestamptz,
  created_at timestamptz not null default now(),
  unique(user_id,nonce)
);
create table public.verified_ratings (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references public.profiles on delete cascade,
  venue_id uuid not null references public.venues on delete cascade,
  drink_id uuid not null references public.drinks on delete cascade,
  session_id uuid not null unique references public.handshake_sessions,
  stars integer not null check(stars between 1 and 5),
  flavor_tags text[] not null default '{}',
  review text not null default '' check(char_length(review)<=500),
  created_at timestamptz not null default now()
);
create index rating_cooldown_idx on public.verified_ratings(user_id,drink_id,created_at desc);
create table public.venue_vibe_votes (
  user_id uuid references public.profiles on delete cascade,
  venue_id uuid references public.venues on delete cascade,
  vibe text not null check(vibe in ('Chill','Lively','Packed')),
  created_at timestamptz not null default now(),
  primary key(user_id,venue_id)
);
create table public.passport_stamps (
  id uuid primary key default extensions.uuid_generate_v4(),
  user_id uuid not null references public.profiles on delete cascade,
  venue_id uuid not null references public.venues on delete cascade,
  visit_day date not null default (now() at time zone 'UTC')::date,
  created_at timestamptz not null default now(),
  unique(user_id,venue_id,visit_day)
);
create table public.user_badges (
  user_id uuid references public.profiles on delete cascade,
  badge text check(badge in ('First Pour','Craft Connoisseur','Zero-Proof Explorer')),
  created_at timestamptz not null default now(),
  primary key(user_id,badge)
);
create table public.notification_preferences (
  user_id uuid primary key references public.profiles on delete cascade,
  opted_in boolean not null default false,
  push_token text,
  location extensions.geography(Point,4326),
  location_updated_at timestamptz
);
create index notification_location_idx on public.notification_preferences using gist(location) where opted_in;
create table public.nightly_drops (
  id uuid primary key default extensions.uuid_generate_v4(),
  bartender_id uuid not null references public.profiles on delete cascade,
  venue_id uuid not null references public.venues on delete cascade,
  drink_id uuid not null references public.drinks on delete cascade,
  servings integer not null check(servings between 1 and 1000),
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create table public.push_outbox (
  id uuid primary key default extensions.uuid_generate_v4(),
  drop_id uuid not null references public.nightly_drops on delete cascade,
  user_id uuid not null references public.profiles on delete cascade,
  push_token text not null,
  status text not null default 'pending' check(status in ('pending','processing','sent','failed')),
  attempts integer not null default 0,
  lease_until timestamptz,
  ticket_id text,
  error text,
  receipt_checked boolean not null default false,
  unique(drop_id,user_id)
);
create table public.rate_limits (
  user_id uuid not null references public.profiles on delete cascade,
  action text not null,
  window_start timestamptz not null,
  hits integer not null,
  primary key(user_id,action,window_start)
);
create table public.content_reports (
  id uuid primary key default extensions.uuid_generate_v4(),
  reporter_id uuid not null references public.profiles on delete cascade,
  drink_id uuid references public.drinks on delete cascade,
  rating_id uuid references public.verified_ratings on delete cascade,
  reason text not null check(char_length(reason) between 5 and 500),
  created_at timestamptz not null default now(),
  check(num_nonnulls(drink_id,rating_id)=1)
);
create table public.user_blocks (
  user_id uuid references public.profiles on delete cascade,
  blocked_id uuid references public.profiles on delete cascade,
  primary key(user_id,blocked_id), check(user_id<>blocked_id)
);

create function public.consume_rate_limit(p_user uuid,p_action text,p_limit int,p_seconds int)
returns boolean language plpgsql security definer set search_path=public as $$
declare n int; w timestamptz;
begin
  w := to_timestamp(floor(extract(epoch from now())/p_seconds)*p_seconds);
  insert into rate_limits values(p_user,p_action,w,1)
  on conflict(user_id,action,window_start) do update set hits=rate_limits.hits+1 returning hits into n;
  return n<=p_limit;
end $$;

create function public.save_profile(p_name text,p_role text,p_bio text default '') returns void
language plpgsql security definer set search_path=public as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  update profiles set display_name=trim(p_name),role=p_role,bio=p_bio where id=auth.uid();
end $$;

create function public.save_notification_preferences(p_opted_in boolean,p_token text,p_lat double precision,p_lng double precision)
returns void language plpgsql security definer set search_path=public,extensions as $$
begin
  if auth.uid() is null then raise exception 'Sign in required'; end if;
  if p_opted_in and (p_token !~ '^ExponentPushToken\[.+\]$|^ExpoPushToken\[.+\]$' or p_token is null or p_lat is null or p_lng is null or abs(p_lat)>90 or abs(p_lng)>180) then
    raise exception 'Valid token and coordinates required';
  end if;
  insert into notification_preferences(user_id,opted_in,push_token,location,location_updated_at)
  values(auth.uid(),p_opted_in,case when p_opted_in then p_token end,
    case when p_opted_in then st_setsrid(st_makepoint(p_lng,p_lat),4326)::geography end,now())
  on conflict(user_id) do update set opted_in=excluded.opted_in,push_token=excluded.push_token,location=excluded.location,location_updated_at=now();
end $$;

create function public.complete_handshake(p_user uuid,p_nonce uuid) returns jsonb
language plpgsql security definer set search_path=public as $$
declare t handshake_tokens; s handshake_sessions;
begin
  select * into t from handshake_tokens where nonce=p_nonce for share;
  if not found or t.expires_at<=clock_timestamp() then raise exception 'Code expired'; end if;
  if t.bartender_id=p_user then raise exception 'Cannot verify your own visit'; end if;
  insert into handshake_sessions(user_id,venue_id,bartender_id,nonce) values(p_user,t.venue_id,t.bartender_id,t.nonce)
  on conflict(user_id,nonce) do nothing returning * into s;
  if s.id is null then raise exception 'Code already used by this account'; end if;
  insert into passport_stamps(user_id,venue_id) values(p_user,t.venue_id) on conflict do nothing;
  return jsonb_build_object('verified_session_id',s.id,'venue_id',s.venue_id,'bartender_id',s.bartender_id,'expires_at',s.expires_at);
end $$;

create function public.guard_rating() returns trigger language plpgsql security definer set search_path=public as $$
declare s handshake_sessions; d drinks;
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text||new.drink_id::text,0));
  select * into s from handshake_sessions where id=new.session_id for update;
  select * into d from drinks where id=new.drink_id;
  if s.id is null or d.id is null or s.user_id<>new.user_id or s.venue_id<>d.venue_id or new.venue_id<>d.venue_id
     or s.bartender_id<>d.bartender_id or s.used_at is not null or s.expires_at<=clock_timestamp() or d.bartender_id=new.user_id then
    raise exception 'Valid unused handshake with this drink creator required';
  end if;
  if exists(select 1 from verified_ratings where user_id=new.user_id and drink_id=new.drink_id and created_at>now()-interval '24 hours') then
    raise exception 'You can rate this drink once every 24 hours';
  end if;
  update handshake_sessions set used_at=now() where id=s.id;
  return new;
end $$;
create trigger guard_verified_rating before insert on public.verified_ratings for each row execute function public.guard_rating();
create function public.update_rating_stats() returns trigger language plpgsql security definer set search_path=public as $$
declare target uuid;
begin
  target:=coalesce(new.drink_id,old.drink_id);
  -- Serialize aggregates across different reviewers, including account deletion.
  perform 1 from drinks where id=target for no key update;
  update drinks set average_rating=coalesce((select avg(stars) from verified_ratings where drink_id=target),0),
    rating_count=(select count(*) from verified_ratings where drink_id=target) where id=target;
  return null;
end $$;
create trigger update_drink_stats after insert or delete or update on public.verified_ratings for each row execute function public.update_rating_stats();
create function public.evaluate_badges() returns trigger language plpgsql security definer set search_path=public as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text,1));
  if exists(select 1 from passport_stamps where user_id=new.user_id) then
    insert into user_badges values(new.user_id,'First Pour',now()) on conflict do nothing;
  end if;
  if (select count(distinct venue_id) from passport_stamps where user_id=new.user_id)>=5 then
    insert into user_badges values(new.user_id,'Craft Connoisseur',now()) on conflict do nothing;
  end if;
  if (select count(distinct r.drink_id) from verified_ratings r join drinks d on d.id=r.drink_id where r.user_id=new.user_id and d.type='mocktail')>=3 then
    insert into user_badges values(new.user_id,'Zero-Proof Explorer',now()) on conflict do nothing;
  end if;
  return null;
end $$;
create trigger stamp_badges after insert on public.passport_stamps for each row execute function public.evaluate_badges();
create trigger rating_badges after insert on public.verified_ratings for each row execute function public.evaluate_badges();

create function public.get_nearby_venues_with_drinks(lat double precision,lng double precision,radius_meters double precision,filter_type text default null)
returns table(id uuid,name text,address text,latitude double precision,longitude double precision,distance_meters double precision,drinks jsonb,vibe text)
language sql stable security invoker set search_path=public,extensions as $$
  select v.id,v.name,v.address,st_y(v.location::geometry),st_x(v.location::geometry),
    st_distance(v.location,st_setsrid(st_makepoint(lng,lat),4326)::geography),
    coalesce((select jsonb_agg(to_jsonb(d)) from drinks d where d.venue_id=v.id and d.in_stock and (filter_type is null or d.type=filter_type)
      and not exists(select 1 from user_blocks b where b.user_id=auth.uid() and b.blocked_id=d.bartender_id)),'[]'::jsonb),
    (select vv.vibe from venue_vibe_votes vv where vv.venue_id=v.id and vv.created_at>now()-interval '1 hour' group by vv.vibe order by count(*) desc,max(vv.created_at) desc limit 1)
  from venues v where abs(lat)<=90 and abs(lng)<=180 and radius_meters between 100 and 50000
    and st_dwithin(v.location,st_setsrid(st_makepoint(lng,lat),4326)::geography,radius_meters)
    and exists(select 1 from drinks d where d.venue_id=v.id and d.in_stock and (filter_type is null or d.type=filter_type)
      and not exists(select 1 from user_blocks b where b.user_id=auth.uid() and b.blocked_id=d.bartender_id))
  order by st_distance(v.location,st_setsrid(st_makepoint(lng,lat),4326)::geography) limit 100;
$$;
create function public.get_venue(p_id uuid) returns jsonb language sql stable security invoker set search_path=public,extensions as $$
 select to_jsonb(v)-'location'||jsonb_build_object('latitude',st_y(v.location::geometry),'longitude',st_x(v.location::geometry)) from venues v where id=p_id;
$$;
create function public.cast_vibe(p_venue uuid,p_vibe text) returns void language plpgsql security definer set search_path=public as $$
begin
  if not exists(select 1 from handshake_sessions where user_id=auth.uid() and venue_id=p_venue and expires_at>now()) then raise exception 'Verify your visit first'; end if;
  insert into venue_vibe_votes values(auth.uid(),p_venue,p_vibe,now()) on conflict(user_id,venue_id) do update set vibe=excluded.vibe,created_at=now();
end $$;
create function public.create_drop(p_user uuid,p_drink uuid,p_servings int,p_minutes int) returns uuid
language plpgsql security definer set search_path=public,extensions as $$
declare d drinks; drop_id uuid;
begin
  select * into d from drinks where id=p_drink and bartender_id=p_user and in_stock for share;
  if d.id is null or p_minutes not between 15 and 120 then raise exception 'Active drink and 15–120 minutes required'; end if;
  perform pg_advisory_xact_lock(hashtextextended(d.venue_id::text,2));
  if exists(select 1 from nightly_drops where venue_id=d.venue_id and created_at>now()-interval '1 hour') then raise exception 'One drop per venue per hour'; end if;
  insert into nightly_drops(bartender_id,venue_id,drink_id,servings,expires_at) values(p_user,d.venue_id,d.id,p_servings,now()+make_interval(mins=>p_minutes)) returning id into drop_id;
  insert into push_outbox(drop_id,user_id,push_token)
    select drop_id,n.user_id,n.push_token from notification_preferences n join venues v on v.id=d.venue_id
    where n.opted_in and n.push_token is not null and n.location_updated_at>now()-interval '24 hours' and n.user_id<>p_user
      and st_dwithin(n.location,v.location,3218.688)
      and not exists(select 1 from user_blocks b where b.user_id=n.user_id and b.blocked_id=p_user);
  return drop_id;
end $$;
create function public.claim_push_batch() returns setof public.push_outbox language sql security definer set search_path=public as $$
  update push_outbox set status='processing',lease_until=now()+interval '2 minutes',attempts=attempts+1 where id in (
    select o.id from push_outbox o join nightly_drops d on d.id=o.drop_id
    where (o.status='pending' or (o.status='processing' and o.lease_until<now())) and o.attempts<5 and d.expires_at>now()
    order by d.created_at for update of o skip locked limit 100
  ) returning *;
$$;

-- Default-deny writes. API handlers use a verified JWT and narrowly scoped RPCs.
do $$ declare t text; begin
  foreach t in array array['profiles','venues','bartender_venues','drinks','handshake_tokens','handshake_sessions','verified_ratings','venue_vibe_votes','passport_stamps','user_badges','notification_preferences','nightly_drops','push_outbox','rate_limits','content_reports','user_blocks'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from anon,authenticated',t);
    execute format('grant all on public.%I to service_role',t);
  end loop;
end $$;
grant select on public.profiles,public.venues,public.bartender_venues,public.drinks,public.verified_ratings,public.venue_vibe_votes,public.nightly_drops to anon,authenticated;
create policy profiles_read on public.profiles for select using(true);
create policy venues_read on public.venues for select using(true);
create policy links_read on public.bartender_venues for select using(true);
create policy drinks_read on public.drinks for select using(true);
create policy ratings_read on public.verified_ratings for select using(true);
create policy vibes_read on public.venue_vibe_votes for select using(true);
create policy drops_read on public.nightly_drops for select using(true);
grant select on public.handshake_sessions,public.passport_stamps,public.user_badges,public.notification_preferences,public.user_blocks to authenticated;
create policy sessions_own on public.handshake_sessions for select to authenticated using(user_id=auth.uid());
create policy stamps_own on public.passport_stamps for select to authenticated using(user_id=auth.uid());
create policy badges_own on public.user_badges for select to authenticated using(user_id=auth.uid());
create policy notification_own on public.notification_preferences for select to authenticated using(user_id=auth.uid());
create policy blocks_own on public.user_blocks for select to authenticated using(user_id=auth.uid());
grant select on public.user_blocks to anon;
grant insert on public.content_reports,public.user_blocks to authenticated;
grant delete on public.user_blocks to authenticated;
create policy reports_create on public.content_reports for insert to authenticated with check(reporter_id=auth.uid());
create policy blocks_create on public.user_blocks for insert to authenticated with check(user_id=auth.uid());
create policy blocks_delete on public.user_blocks for delete to authenticated using(user_id=auth.uid());
-- Defense in depth if insert privileges are deliberately granted in a future release.
create policy ratings_verified_insert on public.verified_ratings for insert to authenticated with check(
 user_id=auth.uid() and exists(select 1 from handshake_sessions s where s.id=session_id and s.user_id=auth.uid() and s.venue_id=verified_ratings.venue_id and s.expires_at>now() and s.used_at is null));

revoke execute on all functions in schema public from public,anon,authenticated;
grant execute on all functions in schema public to service_role;
grant execute on function public.get_nearby_venues_with_drinks(double precision,double precision,double precision,text),public.get_venue(uuid) to anon,authenticated;
grant execute on function public.save_profile(text,text,text),public.save_notification_preferences(boolean,text,double precision,double precision),public.cast_vibe(uuid,text) to authenticated;

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('drink-photos','drink-photos',true,5242880,array['image/jpeg']) on conflict do nothing;
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values('drink-uploads','drink-uploads',false,5242880,array['image/jpeg']) on conflict do nothing;
create policy photo_read on storage.objects for select using(bucket_id='drink-photos');
create policy photo_upload on storage.objects for insert to authenticated with check(bucket_id='drink-uploads' and (storage.foldername(name))[1]=auth.uid()::text);
create policy photo_delete on storage.objects for delete to authenticated using(bucket_id='drink-uploads' and (storage.foldername(name))[1]=auth.uid()::text);
alter publication supabase_realtime add table public.verified_ratings,public.drinks;
