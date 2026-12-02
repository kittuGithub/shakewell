create function public.link_venue(p_user uuid,p_place text,p_name text,p_address text,p_hours text,p_lat double precision,p_lng double precision)
returns uuid language plpgsql security definer set search_path=public,extensions as $$
declare result uuid;
begin
  if not exists(select 1 from profiles where id=p_user and role='bartender') then raise exception 'Bartender role required'; end if;
  insert into venues(google_place_id,name,address,hours,location,created_by)
  values(p_place,p_name,p_address,p_hours,st_setsrid(st_makepoint(p_lng,p_lat),4326)::geography,p_user)
  on conflict(google_place_id) do nothing returning id into result;
  if result is null then select id into result from venues where google_place_id=p_place; end if;
  insert into bartender_venues(bartender_id,venue_id) values(p_user,result) on conflict do nothing;
  return result;
end $$;
revoke all on function public.link_venue(uuid,text,text,text,text,double precision,double precision) from public,anon,authenticated;
grant execute on function public.link_venue(uuid,text,text,text,text,double precision,double precision) to service_role;

create function public.prune_private_data() returns void language plpgsql security definer set search_path=public as $$
begin
  update notification_preferences set location=null,location_updated_at=null where location_updated_at<now()-interval '24 hours';
  delete from rate_limits where window_start<now()-interval '1 day';
  delete from handshake_sessions where created_at<now()-interval '1 day' and not exists(select 1 from verified_ratings r where r.session_id=handshake_sessions.id);
  delete from handshake_tokens where expires_at<now()-interval '1 day' and not exists(select 1 from handshake_sessions s where s.nonce=handshake_tokens.nonce);
  update push_outbox set status='failed',error='Retry limit reached' where attempts>=5 and (status='pending' or (status='processing' and lease_until<now()));
  update push_outbox set status='failed',error='Drop expired' where status='pending' and drop_id in(select id from nightly_drops where expires_at<now());
  delete from nightly_drops where expires_at<now()-interval '7 days';
end $$;
revoke all on function public.prune_private_data() from public,anon,authenticated;
grant execute on function public.prune_private_data() to service_role;
