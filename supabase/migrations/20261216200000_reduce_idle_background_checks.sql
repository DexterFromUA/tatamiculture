begin;

create function public.set_customer_delivery_job_cadence(p_channel text, p_wake boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  job_name text;
  next_schedule text;
  pending boolean;
begin
  if p_channel not in ('sms', 'push') or p_channel is null then
    raise invalid_parameter_value;
  end if;
  job_name := 'tatami-customer-' || p_channel;

  -- Serialize a job going idle with inserts that wake it. Both channels use
  -- the same lock because one order can enqueue both types in a transaction.
  perform pg_advisory_xact_lock(1952088412, 1);

  if p_wake then
    pending := true;
  elsif p_channel = 'sms' then
    select exists (
      select 1 from public.customer_sms_deliveries d
      join public.shop_settings s on s.id = d.store_id
      where d.claimed_at is null and d.created_at > now() - interval '1 day'
        and (d.topic <> 'order' or s.order_sms_enabled)
        and (d.topic <> 'restock' or s.restock_sms_enabled)
    ) into pending;
  else
    select exists (
      select 1 from public.customer_push_deliveries d
      where d.attempts < 4 and d.created_at > now() - interval '1 day'
    ) into pending;
  end if;

  next_schedule := case when pending then '* * * * *' else '*/15 * * * *' end;
  perform cron.alter_job(j.jobid, schedule := next_schedule)
  from cron.job j
  where j.jobname = job_name and j.username = current_user and j.active
    and j.schedule <> next_schedule;
end;
$$;

create function public.wake_customer_delivery_job()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from queued_deliveries) then
    perform public.set_customer_delivery_job_cadence(tg_argv[0], true);
  end if;
  return null;
exception when others then
  -- The periodic scan still sees queued rows if the wake-up fails. Keep a
  -- temporary scheduler failure from rolling back a checkout or stock update.
  raise warning 'Could not wake customer delivery job (SQLSTATE %)', sqlstate;
  return null;
end;
$$;

create trigger wake_customer_sms_job after insert on public.customer_sms_deliveries
  referencing new table as queued_deliveries for each statement
  execute function public.wake_customer_delivery_job('sms');

create trigger wake_customer_push_job after insert on public.customer_push_deliveries
  referencing new table as queued_deliveries for each statement
  execute function public.wake_customer_delivery_job('push');

-- Check both queues on the same quarter-hour boundaries when idle. Keep a
-- minute cadence while batches are pending, including future push retries.
select cron.alter_job(j.jobid, command :=
  'select public.run_customer_sms_job(); select public.set_customer_delivery_job_cadence(''sms'');')
from cron.job j where j.jobname = 'tatami-customer-sms' and j.username = current_user;

select cron.alter_job(j.jobid, command :=
  'select public.run_customer_push_job(); select public.set_customer_delivery_job_cadence(''push'');')
from cron.job j where j.jobname = 'tatami-customer-push' and j.username = current_user;

select public.set_customer_delivery_job_cadence('sms');
select public.set_customer_delivery_job_cadence('push');

-- Keep the phase of the previous dispatch. Cron can represent intervals that
-- divide an hour or a day evenly; other intervals retain the due-time check.
create function public.nova_poshta_tracking_cron(p_minutes integer, p_last_run timestamp without time zone)
returns text language plpgsql immutable strict set search_path = '' as $$
declare
  minute_of_hour integer := extract(minute from p_last_run)::integer;
  hour_of_day integer := extract(hour from p_last_run)::integer;
  interval_hours integer;
begin
  if p_minutes between 2 and 59 and mod(60, p_minutes) = 0 then
    return format('%s-59/%s * * * *', mod(minute_of_hour, p_minutes), p_minutes);
  end if;
  if p_minutes = 60 then
    return format('%s * * * *', minute_of_hour);
  end if;
  if p_minutes = 1440 then
    return format('%s %s * * *', minute_of_hour, hour_of_day);
  end if;
  if p_minutes between 61 and 1439 and mod(p_minutes, 60) = 0 then
    interval_hours := p_minutes / 60;
    if mod(24, interval_hours) = 0 then
      return format('%s %s-23/%s * * *', minute_of_hour, mod(hour_of_day, interval_hours), interval_hours);
    end if;
  end if;
  return '* * * * *';
end;
$$;

create function public.update_nova_poshta_tracking_cron()
returns void language plpgsql security definer set search_path = '' as $$
declare
  interval_minutes integer;
  last_run timestamptz;
  next_schedule text := '* * * * *';
begin
  select coalesce((select s.nova_poshta_tracking_interval_minutes from public.delivery_settings s limit 1), 120),
    (select s.last_dispatched_at from public.nova_poshta_tracking_schedule s where s.singleton)
  into interval_minutes, last_run;

  -- The due-time check uses elapsed UTC time; other cron time zones may have
  -- clock changes that would make a wall-time schedule skip a dispatch.
  if current_setting('cron.timezone', true) in ('GMT', 'UTC', 'Etc/UTC') then
    next_schedule := public.nova_poshta_tracking_cron(interval_minutes, coalesce(last_run, now()) at time zone 'UTC');
  end if;
  perform cron.alter_job(j.jobid, schedule := next_schedule)
  from cron.job j
  where j.jobname = 'tatami-nova-poshta-tracking' and j.username = current_user
    and j.schedule <> next_schedule;
end;
$$;

create function public.sync_nova_poshta_tracking_cron()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.nova_poshta_tracking_interval_minutes is not distinct from old.nova_poshta_tracking_interval_minutes then
    return null;
  end if;
  perform public.update_nova_poshta_tracking_cron();
  return null;
end;
$$;

create trigger sync_nova_poshta_tracking_cron
  after insert or update of nova_poshta_tracking_interval_minutes or delete on public.delivery_settings
  for each row execute function public.sync_nova_poshta_tracking_cron();

select public.update_nova_poshta_tracking_cron();

revoke all on function public.set_customer_delivery_job_cadence(text, boolean), public.wake_customer_delivery_job(),
  public.nova_poshta_tracking_cron(integer, timestamp without time zone), public.update_nova_poshta_tracking_cron(),
  public.sync_nova_poshta_tracking_cron() from public, anon, authenticated, service_role;

commit;
