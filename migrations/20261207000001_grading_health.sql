-- Operational timings only. Student answers and account identifiers are excluded.
begin;
create table if not exists public.grading_health_events (
    id uuid primary key,
    observed_at timestamptz not null,
    mode text not null check (mode in ('practice','homework','livebee')),
    operation text not null check (operation in ('grading','coaching')),
    source text not null check (source in ('local','deepseek','fallback','failure')),
    code text not null,
    elapsed_ms integer not null check (elapsed_ms between 0 and 120000)
);
create index if not exists grading_health_recent on public.grading_health_events(observed_at);
alter table public.grading_health_events enable row level security;
revoke all on public.grading_health_events from public, anon, authenticated;

create or replace function public.record_grading_health(p_events jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
    if auth.uid() is null then raise exception 'Sign in required'; end if;
    if jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) > 25 then
        raise exception 'Invalid batch';
    end if;
    if not (select allowed from public.consume_security_rate_limit(
        'grading-health',auth.uid()::text,720,3600)) then raise exception 'Too many requests'; end if;

    delete from public.grading_health_events where observed_at < now() - interval '30 days';
    insert into public.grading_health_events (id, observed_at, mode, operation, source, code, elapsed_ms)
    select e.id, least(e.time, now()), e.mode, e.operation, e.source, e.code, e.elapsed_ms
    from jsonb_to_recordset(p_events) as e(id uuid, time timestamptz, mode text,
        operation text, source text, code text, elapsed_ms integer)
    where e.time between now() - interval '30 days' and now() + interval '1 day'
      and (e.code in ('','OTHER','AUTH_REQUIRED','AUTH_UNAVAILABLE','ACCESS_DENIED','QUOTA_EXCEEDED',
        'SERVICE_UNAVAILABLE','HOMEWORK_REVIEW','AI_UNAVAILABLE','GRADE_TIMEOUT','INVALID_GRADE','PROVIDER_TIMEOUT',
        'PROVIDER_NOT_CONFIGURED','PROVIDER_INVALID_JSON','PROVIDER_NETWORK') or e.code ~ '^PROVIDER_HTTP_[1-5][0-9]{2}$')
    on conflict (id) do nothing;
end;
$$;
revoke all on function public.record_grading_health(jsonb) from public, anon;
grant execute on function public.record_grading_health(jsonb) to authenticated;

create or replace view public.grading_health_week with (security_invoker = true) as
select mode, operation, source, code, count(*) as checks, sum(elapsed_ms) as elapsed_ms
from public.grading_health_events where observed_at >= now() - interval '7 days'
group by mode, operation, source, code;
revoke all on public.grading_health_week from public, anon, authenticated;
grant select on public.grading_health_week, public.grading_health_events to service_role;
commit;
