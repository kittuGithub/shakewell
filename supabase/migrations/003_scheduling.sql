create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;

-- Configure Vault secrets shakewell_functions_url and shakewell_worker_secret
-- with the actual deployed function base URL and WORKER_SECRET before enabling delivery.
create function public.run_notification_worker() returns void
language plpgsql security definer set search_path=public,extensions as $$
declare base_url text; worker_secret text;
begin
  select decrypted_secret into base_url from vault.decrypted_secrets where name='shakewell_functions_url' limit 1;
  select decrypted_secret into worker_secret from vault.decrypted_secrets where name='shakewell_worker_secret' limit 1;
  if base_url is null or worker_secret is null then return; end if;
  perform net.http_post(
    url:=rtrim(base_url,'/')||'/deliver-notifications',
    headers:=jsonb_build_object('Content-Type','application/json','x-worker-secret',worker_secret),
    body:='{}'::jsonb,
    timeout_milliseconds:=45000
  );
end $$;
revoke all on function public.run_notification_worker() from public,anon,authenticated;
grant execute on function public.run_notification_worker() to service_role;
select cron.schedule('shakewell-notifications','* * * * *','select public.run_notification_worker()');
select cron.schedule('shakewell-retention','17 * * * *','select public.prune_private_data()');
