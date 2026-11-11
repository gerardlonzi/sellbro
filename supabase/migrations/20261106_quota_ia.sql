create index if not exists ia_appels_log_user_capacite_idx on ia_appels_log (user_id, capacite, created_at desc);

create or replace function mon_usage_ia()
returns json
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  pid text;
  debut timestamptz := date_trunc('month', now());
  q_scan integer;
  q_vocal integer;
  n_scan integer;
  n_vocal integer;
begin
  if uid is null then
    return null;
  end if;

  select plan_id into pid from plan_utilisateur where user_id = uid;
  pid := coalesce(pid, 'gratuit');

  if pid = 'gratuit' then
    if exists (select 1 from essais_gratuits where user_id = uid and date_fin > now()) then
      pid := 'premium';
    end if;
  end if;

  select quota_scan, quota_vocal into q_scan, q_vocal from plans where id = pid;

  select count(*) into n_scan from document_scans
    where user_id = uid and status <> 'echouee' and created_at >= debut;

  select count(*) into n_vocal from ia_appels_log
    where user_id = uid and capacite = 'audio' and ok = true and created_at >= debut;

  return json_build_object(
    'plan_id', pid,
    'quota_scan', coalesce(q_scan, 0),
    'quota_vocal', coalesce(q_vocal, 0),
    'scans_utilises', n_scan,
    'vocaux_utilises', n_vocal
  );
end;
$$;

revoke all on function mon_usage_ia() from public;
grant execute on function mon_usage_ia() to authenticated;
