-- 재고 백업 · 복원
-- · 매주 월요일 새벽 3시(한국 시간)에 자동 백업 (pg_cron)
-- · '새 엑셀 올리기' 적용 직전에 자동 백업 (화면에서 create_wine_backup 호출)
-- · 관리자: 백업 목록 보기 · 엑셀로 내려받기 · 복원 (복원 직전에도 자동 백업)
-- · 사진은 백업마다 복사하지 않고 한 번만 저장해서 같이 써요 (wine_backup_images)
-- 보관: 주간 자동 백업 12개(약 3달), 그 밖의 백업 30개
begin;

create table if not exists public.wine_backups (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  kind text not null default 'manual',          -- auto(주간) · before_sync(엑셀 올리기 전) · before_restore · manual
  reason text,
  created_by text,
  row_count integer not null default 0,
  bottle_count integer not null default 0,
  data jsonb not null default '[]'::jsonb       -- wines 줄들 (사진은 image_md5로)
);
create table if not exists public.wine_backup_images (
  md5 text primary key,
  data text not null
);

alter table public.wine_backups enable row level security;
alter table public.wine_backup_images enable row level security;
revoke all on public.wine_backups, public.wine_backup_images from anon;
drop policy if exists wine_backups_admin_read on public.wine_backups;
create policy wine_backups_admin_read on public.wine_backups for select to authenticated using ((select wine_private.is_admin()));
drop policy if exists wine_backup_images_admin_read on public.wine_backup_images;
create policy wine_backup_images_admin_read on public.wine_backup_images for select to authenticated using ((select wine_private.is_admin()));

-- 백업 만들기 (내부용: 권한 확인 없음 — 자동 백업과 아래 함수가 불러요)
create or replace function wine_private.backup_wines(p_reason text, p_by text, p_kind text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare new_id bigint;
begin
  insert into public.wine_backup_images (md5, data)
  select distinct md5(custom_image), custom_image from public.wines where custom_image is not null
  on conflict (md5) do nothing;

  insert into public.wine_backups (kind, reason, created_by, row_count, bottle_count, data)
  select p_kind, p_reason, p_by, count(*), coalesce(sum(current_qty), 0),
         coalesce(jsonb_agg((to_jsonb(w) - 'custom_image') || jsonb_build_object('image_md5', md5(w.custom_image)) order by w.id), '[]'::jsonb)
  from public.wines w
  returning id into new_id;

  delete from public.wine_backups where kind = 'auto'
    and id not in (select id from public.wine_backups where kind = 'auto' order by created_at desc limit 12);
  delete from public.wine_backups where kind <> 'auto'
    and id not in (select id from public.wine_backups where kind <> 'auto' order by created_at desc limit 30);
  delete from public.wine_backup_images i
  where not exists (select 1 from public.wine_backups b, jsonb_array_elements(b.data) e where e->>'image_md5' = i.md5)
    and not exists (select 1 from public.wines w where w.custom_image is not null and md5(w.custom_image) = i.md5);
  return new_id;
end;
$$;
revoke all on function wine_private.backup_wines(text, text, text) from public, anon, authenticated;

-- 화면에서 부르는 백업 (팀원이면 누구나: 엑셀 올리기 전 자동 백업용)
create or replace function public.create_wine_backup(p_reason text default '직접 백업', p_kind text default 'manual')
returns bigint language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if not wine_private.is_member() then raise exception '팀 계정으로 로그인해 주세요.' using errcode = '42501'; end if;
  if p_kind not in ('manual', 'before_sync', 'before_restore') then p_kind := 'manual'; end if;
  select display_name into who from public.team_members where user_id = auth.uid();
  return wine_private.backup_wines(coalesce(p_reason, '직접 백업'), coalesce(who, '팀원'), p_kind);
end;
$$;
revoke all on function public.create_wine_backup(text, text) from public, anon;
grant execute on function public.create_wine_backup(text, text) to authenticated;

-- 복원 (관리자만). 복원 직전 상태를 먼저 백업하고, 바뀌는 줄만 고쳐요 → 이력에 '백업 복원'으로 남아요.
create or replace function public.restore_wine_backup(p_backup_id bigint)
returns json language plpgsql security invoker set search_path = '' as $$
declare b public.wine_backups; pre_id bigint; n_deleted integer; n_upserted integer;
begin
  if not wine_private.is_admin() then raise exception '관리자만 복원할 수 있어요.' using errcode = '42501'; end if;
  select * into b from public.wine_backups where id = p_backup_id;
  if not found then raise exception '백업을 찾을 수 없어요. 새로고침해 주세요.'; end if;
  pre_id := public.create_wine_backup('복원 전 자동 백업 (#' || p_backup_id || ' 복원)', 'before_restore');
  perform set_config('wine.reason', '백업 복원 #' || p_backup_id, true);

  create temporary table _snap on commit drop as
  select x.*, i.data as custom_image
  from jsonb_to_recordset(b.data) as x(id bigint, country text, name text, vintage text, rack text, in_qty integer, out_qty integer,
                                        current_qty integer, status text, note text, english_name text, created_at timestamptz, image_md5 text)
  left join public.wine_backup_images i on i.md5 = x.image_md5;

  delete from public.wines w where not exists (select 1 from _snap s where s.id = w.id);
  get diagnostics n_deleted = row_count;

  insert into public.wines as w (id, country, name, vintage, rack, in_qty, out_qty, current_qty, status, note, custom_image, created_at, english_name)
  select id, country, name, vintage, rack, in_qty, out_qty, current_qty, status, note, custom_image, coalesce(created_at, now()), english_name from _snap
  on conflict (id) do update set
    country = excluded.country, name = excluded.name, vintage = excluded.vintage, rack = excluded.rack,
    in_qty = excluded.in_qty, out_qty = excluded.out_qty, current_qty = excluded.current_qty, status = excluded.status,
    note = excluded.note, custom_image = excluded.custom_image, english_name = excluded.english_name
  where (w.country, w.name, w.vintage, w.rack, w.in_qty, w.out_qty, w.current_qty, w.status, w.note, w.custom_image, w.english_name)
        is distinct from
        (excluded.country, excluded.name, excluded.vintage, excluded.rack, excluded.in_qty, excluded.out_qty, excluded.current_qty, excluded.status, excluded.note, excluded.custom_image, excluded.english_name);
  get diagnostics n_upserted = row_count;
  return json_build_object('before_backup_id', pre_id, 'deleted', n_deleted, 'changed', n_upserted);
end;
$$;
revoke all on function public.restore_wine_backup(bigint) from public, anon;
grant execute on function public.restore_wine_backup(bigint) to authenticated;

-- 매주 월요일 03:00 (한국 시간) = 일요일 18:00 UTC
create extension if not exists pg_cron with schema pg_catalog;
select cron.unschedule(jobid) from cron.job where jobname = 'wine-weekly-backup';
select cron.schedule('wine-weekly-backup', '0 18 * * 0', $cron$select wine_private.backup_wines('주간 자동 백업', '자동', 'auto')$cron$);

commit;
