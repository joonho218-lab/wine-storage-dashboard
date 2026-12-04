-- 박스 칸 (wines.boxes) · 박스별 입출고 · 박스 고치기 · 와인 옮기기
-- boxes: [{ "place": "3층" | "C렉 2열" | "옆 바닥" | null, "box": "180" | null, "qty": 6 | null }]
--   place = 층/렉·열/바닥, box = 박스 번호(없으면 낱개), qty = 병 수(모르면 null)
-- wines 줄 안에 두어서 이력(before/after) · 되돌리기 · 백업/복원 · 실시간이 박스까지 함께 다뤄요.
begin;

alter table public.wines add column if not exists boxes jsonb;

-- 이력에 보일 박스 글자: "3층 박스 182(6) · C렉 2열 2병"
create or replace function wine_private.boxes_text(b jsonb)
returns text language sql immutable set search_path = '' as $$
  select coalesce(string_agg(
    trim(both ' ' from concat_ws(' ', nullif(e->>'place', ''), case when nullif(e->>'box', '') is not null then '박스 ' || (e->>'box') end))
    || case when e->>'qty' is null then '' when nullif(e->>'box', '') is not null then '(' || (e->>'qty') || ')' else ' ' || (e->>'qty') || '병' end,
    ', '), '없음')
  from jsonb_array_elements(case when jsonb_typeof(b) = 'array' then b else '[]'::jsonb end) e
$$;

-- 이력 트리거: 박스 변경도 적고, wine.kind로 종류(이동 · 박스수정)를 정할 수 있게
create or replace function wine_private.audit_wine()
returns trigger language plpgsql security definer set search_path = '' as $function$
declare
  actor public.team_members;
  previous jsonb;
  next_data jsonb;
  row_data jsonb;
  old_qty integer;
  next_qty integer;
  kind text;
  description text;
  changed text[] := array[]::text[];
  field text;
begin
  select * into actor from public.team_members where user_id=auth.uid() and active and not needs_password_change
    and to_timestamp(coalesce((auth.jwt()->>'iat')::bigint,0)) > session_valid_after;
  if actor.user_id is null then raise exception '팀 계정으로 로그인해 주세요.' using errcode='42501'; end if;
  if tg_op = 'DELETE' and actor.role <> 'admin' then raise exception '삭제는 관리자만 할 수 있어요.' using errcode='42501'; end if;
  if tg_op <> 'INSERT' then previous := to_jsonb(old) - 'created_at'; end if;
  if tg_op <> 'DELETE' then next_data := to_jsonb(new) - 'created_at'; end if;
  if tg_op = 'UPDATE' and previous = next_data then return new; end if;
  row_data := coalesce(next_data,previous);
  old_qty := coalesce((previous->>'current_qty')::integer,0);
  next_qty := coalesce((next_data->>'current_qty')::integer,0);
  if tg_op='INSERT' then kind := '신규등록 (+)'; description := '와인 신규 등록';
  elsif tg_op='DELETE' then kind := '와인삭제'; description := '와인 항목 삭제';
  else
    foreach field in array array['name','vintage','rack','current_qty','in_qty','out_qty','status','note','english_name','country','custom_image','boxes'] loop
      if previous->field is distinct from next_data->field then
        changed := array_append(changed,case field
          when 'rack' then '위치: '||coalesce(previous->>field,'')||' → '||coalesce(next_data->>field,'')
          when 'current_qty' then '재고: '||old_qty||' → '||next_qty||'병'
          when 'note' then '비고: '||coalesce(previous->>field,'')||' → '||coalesce(next_data->>field,'')
          when 'vintage' then '빈티지: '||coalesce(previous->>field,'')||' → '||coalesce(next_data->>field,'')
          when 'custom_image' then '사진 변경'
          when 'english_name' then '영문명 변경'
          when 'boxes' then '박스: '||wine_private.boxes_text(previous->'boxes')||' → '||wine_private.boxes_text(next_data->'boxes')
          else field||' 변경' end);
      end if;
    end loop;
    description := array_to_string(changed,' · ');
    kind := case when next_qty>old_qty then '입고 (+)' when next_qty<old_qty then '출고 (-)'
      when previous->'rack' is distinct from next_data->'rack' then '위치이동'
      when previous->'vintage' is distinct from next_data->'vintage' then '빈티지수정'
      when previous->'note' is distinct from next_data->'note' then '비고수정'
      when previous->'boxes' is distinct from next_data->'boxes' then '박스수정' else '정보수정' end;
  end if;
  if nullif(current_setting('wine.kind',true),'') is not null and tg_op <> 'DELETE' then kind := current_setting('wine.kind',true); end if;
  if nullif(current_setting('wine.reason',true),'') is not null then
    description := left(current_setting('wine.reason',true),1000)||' · '||description;
  end if;
  if nullif(current_setting('wine.undo_of',true),'') is not null then kind := '되돌리기'; end if;
  insert into public.wine_logs(log_id,time,wine_id,name,vintage,rack,country,change_type,delta,prev_qty,new_qty,reason,created_at,actor_user_id,actor_name,before_data,after_data,undo_of)
  values(gen_random_uuid()::text,to_char(clock_timestamp() at time zone 'Asia/Seoul','YYYY-MM-DD HH24:MI:SS'),(row_data->>'id')::bigint,
    row_data->>'name',row_data->>'vintage',row_data->>'rack',row_data->>'country',kind,next_qty-old_qty,old_qty,next_qty,description,clock_timestamp(),
    actor.user_id,actor.display_name,previous,next_data,nullif(current_setting('wine.undo_of',true),''));
  if tg_op='DELETE' then return old; end if;
  return new;
end;
$function$;

-- 되돌리기: 박스 칸이 생기기 전 기록도 되돌릴 수 있게 (그 기록엔 boxes가 없어요)
create or replace function public.undo_wine_change(p_log_id text)
returns void language plpgsql set search_path = '' as $function$
declare entry public.wine_logs; current_row public.wines; restore public.wines; cur jsonb;
begin
  if not wine_private.is_member() then raise exception '팀 계정으로 로그인해 주세요.' using errcode='42501'; end if;
  select * into entry from public.wine_logs where log_id=p_log_id;
  if not found or entry.before_data is null or entry.after_data is null then raise exception '이 기록은 자동으로 되돌릴 수 없어요. 직접 수정해 주세요.'; end if;
  if exists(select 1 from public.wine_logs where undo_of=p_log_id) then raise exception '이미 되돌린 기록이에요.'; end if;
  select * into current_row from public.wines where id=entry.wine_id for update;
  if not found then raise exception '이후 다른 수정이 있어 되돌릴 수 없어요. 최신 재고를 확인하고 직접 수정해 주세요.'; end if;
  cur := to_jsonb(current_row) - 'created_at';
  if not (entry.after_data ? 'boxes') then cur := cur - 'boxes'; end if;
  if cur is distinct from entry.after_data then
    raise exception '이후 다른 수정이 있어 되돌릴 수 없어요. 최신 재고를 확인하고 직접 수정해 주세요.';
  end if;
  restore := jsonb_populate_record(null::public.wines,entry.before_data);
  perform set_config('wine.undo_of',p_log_id,true);
  perform set_config('wine.reason','기록 되돌리기: '||p_log_id,true);
  update public.wines set country=restore.country,name=restore.name,vintage=restore.vintage,rack=restore.rack,
    in_qty=restore.in_qty,out_qty=restore.out_qty,current_qty=restore.current_qty,status=restore.status,note=restore.note,
    custom_image=restore.custom_image,english_name=restore.english_name,
    boxes=case when entry.before_data ? 'boxes' then restore.boxes else boxes end
  where id=entry.wine_id;
end;
$function$;

-- 입출고 + 박스 병 수를 한 번에 (이력 한 줄)
create or replace function public.change_wine_quantity_boxes(
  p_wine_id bigint, p_delta integer, p_reason text default '수동 조정',
  p_expected_boxes jsonb default null, p_boxes jsonb default null, p_note text default null
)
returns public.wines language plpgsql security invoker set search_path = '' as $$
declare cur public.wines; result public.wines; new_qty integer;
begin
  if not wine_private.is_member() then raise exception '팀 계정으로 로그인해 주세요.' using errcode='42501'; end if;
  if p_delta is null or p_delta = 0 then raise exception '변경 수량을 입력해 주세요.'; end if;
  select * into cur from public.wines where id = p_wine_id for update;
  if not found then raise exception '와인을 찾을 수 없어요. 새로고침해 주세요.'; end if;
  -- JSON null은 '박스 칸 없음'으로 봐요
  if cur.boxes is distinct from nullif(p_expected_boxes, 'null'::jsonb) then
    raise exception '다른 사람이 먼저 이 와인의 박스를 바꿨어요. 새로고침 후 다시 기록해 주세요.';
  end if;
  new_qty := coalesce(cur.current_qty, 0) + p_delta;
  if new_qty < 0 then raise exception '현재 재고보다 많이 출고할 수 없어요. 최신 재고를 확인해 주세요.'; end if;
  perform set_config('wine.reason', coalesce(p_reason, '수동 조정'), true);
  update public.wines set current_qty = new_qty,
    in_qty = coalesce(in_qty, 0) + greatest(p_delta, 0), out_qty = coalesce(out_qty, 0) + greatest(-p_delta, 0),
    status = case when new_qty <= 0 then '재고없음' else '정상' end,
    boxes = nullif(p_boxes, 'null'::jsonb), note = coalesce(p_note, note)
  where id = p_wine_id returning * into result;
  return result;
end;
$$;
revoke all on function public.change_wine_quantity_boxes(bigint, integer, text, jsonb, jsonb, text) from public, anon;
grant execute on function public.change_wine_quantity_boxes(bigint, integer, text, jsonb, jsonb, text) to authenticated;

-- 박스 칸 고치기 (여러 줄 한 번에: 메모 → 박스 칸 옮기기, 박스 고치기 창)
-- p_items: [{ "id": 1, "expected_boxes": null, "boxes": [...], "expected_note": "...", "note": "..." }]
create or replace function public.set_wine_boxes(p_items jsonb, p_reason text default '박스 정보 수정')
returns json language plpgsql security invoker set search_path = '' as $$
declare it jsonb; cur public.wines; n_ok integer := 0; skipped text[] := array[]::text[];
begin
  if not wine_private.is_member() then raise exception '팀 계정으로 로그인해 주세요.' using errcode='42501'; end if;
  perform set_config('wine.reason', coalesce(p_reason, '박스 정보 수정'), true);
  perform set_config('wine.kind', '박스수정', true);
  for it in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    select * into cur from public.wines where id = (it->>'id')::bigint for update;
    if not found
       or cur.boxes is distinct from (case when it->'expected_boxes' is null or jsonb_typeof(it->'expected_boxes') = 'null' then null else it->'expected_boxes' end)
       or (it ? 'expected_note' and coalesce(cur.note, '') is distinct from coalesce(it->>'expected_note', '')) then
      skipped := array_append(skipped, it->>'id');
      continue;
    end if;
    update public.wines set
      boxes = case when jsonb_typeof(it->'boxes') = 'array' then it->'boxes' else null end,
      note = case when it ? 'note' then it->>'note' else note end
    where id = cur.id;
    n_ok := n_ok + 1;
  end loop;
  perform set_config('wine.kind', '', true);
  return json_build_object('updated', n_ok, 'skipped', skipped);
end;
$$;
revoke all on function public.set_wine_boxes(jsonb, text) from public, anon;
grant execute on function public.set_wine_boxes(jsonb, text) to authenticated;

-- 와인 옮기기: 같은 보관위치 안에서 박스만 옮기거나, 다른 보관위치로 옮겨요 (입고·출고 수에는 안 잡혀요)
-- 박스 계산은 화면에서 하고, 여기서는 그사이 바뀐 게 없는지 확인한 뒤 한 번에 저장해요. 이력 종류는 '이동'.
create or replace function public.move_wine_bottles(
  p_from_id bigint, p_qty integer, p_to_rack text,
  p_src_expected jsonb, p_src_boxes jsonb,
  p_dst_id bigint, p_dst_expected jsonb, p_dst_boxes jsonb,
  p_reason text default '이동'
)
returns json language plpgsql security invoker set search_path = '' as $$
declare src public.wines; dst public.wines; new_id bigint; src_qty integer;
begin
  if not wine_private.is_member() then raise exception '팀 계정으로 로그인해 주세요.' using errcode='42501'; end if;
  if p_qty is null or p_qty < 1 then raise exception '옮길 병 수를 1병 이상으로 적어 주세요.'; end if;
  if nullif(trim(coalesce(p_to_rack, '')), '') is null then raise exception '옮길 보관위치를 골라 주세요.'; end if;
  select * into src from public.wines where id = p_from_id for update;
  if not found then raise exception '와인을 찾을 수 없어요. 새로고침해 주세요.'; end if;
  if src.boxes is distinct from nullif(p_src_expected, 'null'::jsonb) then raise exception '다른 사람이 먼저 이 와인을 바꿨어요. 새로고침 후 다시 해 주세요.'; end if;
  if p_qty > coalesce(src.current_qty, 0) then raise exception '지금 재고(%병)보다 많이 옮길 수 없어요.', coalesce(src.current_qty, 0); end if;
  perform set_config('wine.reason', coalesce(p_reason, '이동'), true);
  perform set_config('wine.kind', '이동', true);

  if trim(p_to_rack) = src.rack then
    update public.wines set boxes = nullif(p_src_boxes, 'null'::jsonb) where id = src.id;
    perform set_config('wine.kind', '', true);
    return json_build_object('from_id', src.id, 'to_id', src.id);
  end if;

  src_qty := coalesce(src.current_qty, 0) - p_qty;
  update public.wines set current_qty = src_qty, boxes = nullif(p_src_boxes, 'null'::jsonb),
    status = case when src_qty <= 0 then '재고없음' else '정상' end
  where id = src.id;

  if p_dst_id is not null then
    select * into dst from public.wines where id = p_dst_id for update;
    if not found or dst.name is distinct from src.name or dst.vintage is distinct from src.vintage or dst.rack is distinct from trim(p_to_rack) then
      raise exception '옮길 곳의 와인이 맞지 않아요. 새로고침 후 다시 해 주세요.';
    end if;
    if dst.boxes is distinct from nullif(p_dst_expected, 'null'::jsonb) then raise exception '다른 사람이 먼저 옮길 곳의 와인을 바꿨어요. 새로고침 후 다시 해 주세요.'; end if;
    update public.wines set current_qty = coalesce(current_qty, 0) + p_qty, boxes = nullif(p_dst_boxes, 'null'::jsonb), status = '정상' where id = dst.id;
    new_id := dst.id;
  else
    new_id := (extract(epoch from clock_timestamp()) * 1000000)::bigint;
    insert into public.wines (id, country, name, vintage, rack, in_qty, out_qty, current_qty, status, note, custom_image, english_name, boxes)
    values (new_id, src.country, src.name, src.vintage, trim(p_to_rack), p_qty, 0, p_qty, '정상', '', src.custom_image, src.english_name, nullif(p_dst_boxes, 'null'::jsonb));
  end if;
  perform set_config('wine.kind', '', true);
  return json_build_object('from_id', src.id, 'to_id', new_id);
end;
$$;
revoke all on function public.move_wine_bottles(bigint, integer, text, jsonb, jsonb, bigint, jsonb, jsonb, text) from public, anon;
grant execute on function public.move_wine_bottles(bigint, integer, text, jsonb, jsonb, bigint, jsonb, jsonb, text) to authenticated;

-- 백업 복원에 박스 칸 포함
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
                                        current_qty integer, status text, note text, english_name text, created_at timestamptz, image_md5 text, boxes jsonb)
  left join public.wine_backup_images i on i.md5 = x.image_md5;

  delete from public.wines w where not exists (select 1 from _snap s where s.id = w.id);
  get diagnostics n_deleted = row_count;

  insert into public.wines as w (id, country, name, vintage, rack, in_qty, out_qty, current_qty, status, note, custom_image, created_at, english_name, boxes)
  select id, country, name, vintage, rack, in_qty, out_qty, current_qty, status, note, custom_image, coalesce(created_at, now()), english_name, boxes from _snap
  on conflict (id) do update set
    country = excluded.country, name = excluded.name, vintage = excluded.vintage, rack = excluded.rack,
    in_qty = excluded.in_qty, out_qty = excluded.out_qty, current_qty = excluded.current_qty, status = excluded.status,
    note = excluded.note, custom_image = excluded.custom_image, english_name = excluded.english_name, boxes = excluded.boxes
  where (w.country, w.name, w.vintage, w.rack, w.in_qty, w.out_qty, w.current_qty, w.status, w.note, w.custom_image, w.english_name, w.boxes)
        is distinct from
        (excluded.country, excluded.name, excluded.vintage, excluded.rack, excluded.in_qty, excluded.out_qty, excluded.current_qty, excluded.status, excluded.note, excluded.custom_image, excluded.english_name, excluded.boxes);
  get diagnostics n_upserted = row_count;
  return json_build_object('before_backup_id', pre_id, 'deleted', n_deleted, 'changed', n_upserted);
end;
$$;

commit;
