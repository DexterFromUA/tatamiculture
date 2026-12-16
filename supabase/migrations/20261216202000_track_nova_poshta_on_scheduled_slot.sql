begin;

alter table public.nova_poshta_tracking_schedule add column cron_anchor_at timestamptz;

create or replace function public.update_nova_poshta_tracking_cron()
returns void language plpgsql security definer set search_path = '' as $$
declare
  interval_minutes integer;
  anchor_at timestamptz;
  next_schedule text := '* * * * *';
  tracking_job record;
begin
  select jobid, schedule into tracking_job from cron.job
  where jobname = 'tatami-nova-poshta-tracking' and username = current_user;
  if not found then return; end if;

  select coalesce((select s.nova_poshta_tracking_interval_minutes from public.delivery_settings s limit 1), 120),
    date_trunc('minute', coalesce(s.last_dispatched_at, statement_timestamp()))
  into interval_minutes, anchor_at
  from public.nova_poshta_tracking_schedule s where s.singleton for update;
  if not found then return; end if;

  if current_setting('cron.timezone', true) in ('GMT', 'UTC', 'Etc/UTC') then
    next_schedule := public.nova_poshta_tracking_cron(interval_minutes, anchor_at at time zone 'UTC');
  end if;
  if next_schedule is distinct from tracking_job.schedule then
    perform cron.alter_job(tracking_job.jobid, schedule := next_schedule);
  end if;
  update public.nova_poshta_tracking_schedule
  set cron_anchor_at = case when next_schedule <> '* * * * *' then anchor_at end
  where singleton;
end;
$$;

create or replace function public.run_nova_poshta_tracking_job() returns bigint
language plpgsql security definer set search_path = '' as $$
declare
  schedule_row public.nova_poshta_tracking_schedule%rowtype;
  observed_at timestamptz := date_trunc('minute', statement_timestamp());
  frequency interval;
  slot_at timestamptz;
begin
  select * into schedule_row from public.nova_poshta_tracking_schedule where singleton for update;
  if not found or schedule_row.project_url is null then return null; end if;

  frequency := make_interval(mins => coalesce(
    (select nova_poshta_tracking_interval_minutes from public.delivery_settings limit 1), 120
  ));
  slot_at := observed_at;
  if schedule_row.cron_anchor_at is not null then
    slot_at := date_bin(frequency, observed_at, schedule_row.cron_anchor_at);
  end if;
  if schedule_row.last_dispatched_at + frequency > slot_at then return null; end if;

  update public.nova_poshta_tracking_schedule set last_dispatched_at = slot_at where singleton;
  return net.http_post(
    url := schedule_row.project_url || '/functions/v1/nova-poshta-track-ttn',
    headers := jsonb_build_object('Content-Type', 'application/json', 'X-Tracking-Job', schedule_row.token),
    body := '{}'::jsonb,
    timeout_milliseconds := 120000
  );
end;
$$;

select public.update_nova_poshta_tracking_cron();

commit;
