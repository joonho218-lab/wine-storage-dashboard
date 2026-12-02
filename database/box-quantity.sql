-- 박스 병 수까지 함께 바꾸는 입출고 기록
-- 입고/출고 때 고른 박스의 병 수(비고 "박스 180(6)")를 수량과 같이 한 번에 바꿔요.
-- 한 번에 바꾸니 이력에도 한 줄로 남고, '되돌리기'를 누르면 박스 병 수도 같이 돌아가요.
-- Supabase SQL 편집기에서 한 번 실행하면 돼요. (실행 전에도 화면은 동작해요: 수량 기록 후 메모를 따로 고쳐요)
begin;

create or replace function public.change_wine_quantity_box(
  p_wine_id bigint,
  p_delta integer,
  p_reason text default '수동 조정',
  p_expected_note text default null,
  p_note text default null
)
returns public.wines language plpgsql security invoker set search_path = '' as $$
declare current_row public.wines; result public.wines; new_qty integer;
begin
  if not wine_private.is_member() then raise exception '팀 계정으로 로그인해 주세요.' using errcode='42501'; end if;
  if p_delta is null or p_delta=0 then raise exception '변경 수량을 입력해 주세요.'; end if;
  select * into current_row from public.wines where id=p_wine_id for update;
  if not found then raise exception '와인을 찾을 수 없어요. 새로고침해 주세요.'; end if;
  -- 화면에서 본 메모와 지금 메모가 다르면(누가 먼저 바꿨으면) 멈춰요
  if p_note is not null and coalesce(current_row.note,'') is distinct from coalesce(p_expected_note,'') then
    raise exception '다른 사람이 먼저 이 와인의 박스 메모를 바꿨어요. 새로고침 후 다시 기록해 주세요.';
  end if;
  new_qty := coalesce(current_row.current_qty,0)+p_delta;
  if p_delta<0 and new_qty<0 then raise exception '현재 재고보다 많이 출고할 수 없어요. 최신 재고를 확인해 주세요.'; end if;
  perform set_config('wine.reason',coalesce(p_reason,'수동 조정'),true);
  update public.wines set current_qty=new_qty,
    in_qty=coalesce(in_qty,0)+greatest(p_delta,0),out_qty=coalesce(out_qty,0)+greatest(-p_delta,0),
    status=case when new_qty<=0 then '재고없음' else '정상' end,
    note=coalesce(p_note,note)
  where id=p_wine_id returning * into result;
  return result;
end;
$$;

revoke all on function public.change_wine_quantity_box(bigint,integer,text,text,text) from public,anon;
grant execute on function public.change_wine_quantity_box(bigint,integer,text,text,text) to authenticated;

commit;
