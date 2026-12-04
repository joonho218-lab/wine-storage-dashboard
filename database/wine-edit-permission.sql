-- 재고 수정 권한: 관리자 + 관리자가 허락한 팀원(team_members.can_edit)만 와인 재고를 바꿀 수 있어요.
-- 나머지 팀원은 보기만 해요 (목록 · 지도 · 이력 · 엑셀 다운로드).
-- 와인 재고를 바꾸는 모든 길(입출고 · 옮기기 · 박스 · 실사 · 되돌리기 · 엑셀 올리기 · 사진 · 복원)이
-- wines 테이블을 지나가니, 그 앞(BEFORE 트리거)에서 한 번에 막아요. 정책(RLS)도 함께 바꿔요.
begin;

alter table public.team_members add column if not exists can_edit boolean not null default false;

-- 재고를 고칠 수 있는 사람인지 (관리자는 언제나 가능)
create or replace function wine_private.can_edit()
returns boolean language sql stable security definer set search_path = '' as $$
  select auth.uid() is not null and exists (
    select 1 from public.team_members where user_id = auth.uid() and active and not needs_password_change
      and (role = 'admin' or can_edit)
      and to_timestamp(coalesce((auth.jwt()->>'iat')::bigint,0)) > session_valid_after
  );
$$;
revoke all on function wine_private.can_edit() from public, anon;
grant execute on function wine_private.can_edit() to authenticated;

-- 권한 없는 사람이 와인을 바꾸려 하면 알아듣기 쉬운 말로 막아요
create or replace function wine_private.require_editor()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not wine_private.can_edit() then
    raise exception '재고를 고칠 권한이 없어요. 관리자에게 권한을 요청해 주세요.' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end;
$$;
revoke all on function wine_private.require_editor() from public, anon, authenticated;
drop trigger if exists wine_require_editor on public.wines;
create trigger wine_require_editor before insert or update or delete on public.wines
  for each row execute function wine_private.require_editor();

-- 정책: 보기는 팀원 모두, 추가 · 수정은 권한 있는 사람만 (삭제는 예전처럼 관리자만)
alter policy team_wines_insert on public.wines with check ((select wine_private.can_edit()));
alter policy team_wines_update on public.wines using ((select wine_private.is_member())) with check ((select wine_private.can_edit()));

-- 직접 백업도 재고를 고칠 수 있는 사람만 (보기 전용 계정이 백업을 많이 만들어 오래된 백업이 밀려나지 않게)
create or replace function public.create_wine_backup(p_reason text default '직접 백업', p_kind text default 'manual')
returns bigint language plpgsql security definer set search_path = '' as $$
declare who text;
begin
  if not wine_private.is_member() then raise exception '팀 계정으로 로그인해 주세요.' using errcode = '42501'; end if;
  if not wine_private.can_edit() then raise exception '재고를 고칠 권한이 있는 사람만 백업할 수 있어요.' using errcode = '42501'; end if;
  if p_kind not in ('manual', 'before_sync', 'before_restore') then p_kind := 'manual'; end if;
  select display_name into who from public.team_members where user_id = auth.uid();
  return wine_private.backup_wines(coalesce(p_reason, '직접 백업'), coalesce(who, '팀원'), p_kind);
end;
$$;
revoke all on function public.create_wine_backup(text, text) from public, anon;
grant execute on function public.create_wine_backup(text, text) to authenticated;

commit;
