-- 在 init.sql 之后执行
alter table activities add column end_time time, add column address text,
  add column booked boolean not null default false, add column updated_at timestamptz not null default now(),
  add constraint time_order check (end_time is null or start_time is null or end_time >= start_time);
alter table trips add column deleted_at timestamptz;

-- 仅当内容字段变化时更新版本时间；拖拽（day/position）不算修改，避免误触发编辑冲突
create function public.touch() returns trigger language plpgsql as $$
begin
  if (to_jsonb(new) - '{day,position,updated_at}'::text[]) is distinct from (to_jsonb(old) - '{day,position,updated_at}'::text[])
  then new.updated_at := now(); end if;
  return new;
end $$;
create trigger touch before update on activities for each row execute function touch();

-- 一次调用、一个事务内完成跨天移动：p_moves = [{"day":1,"ids":[...]},{"day":0,"ids":[...]}]
create function public.move_activities(p_moves jsonb) returns void language sql as $$
  update activities a set day=m.day, position=x.ord-1
  from jsonb_to_recordset(p_moves) m(day int, ids uuid[]), unnest(m.ids) with ordinality x(id,ord)
  where a.id=x.id $$;

-- 回收站：删除时同时关闭分享
create function public.trash_trip(p_trip uuid, p_on boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_owner(p_trip) then raise exception '只有创建者可以删除或恢复'; end if;
  update trips set deleted_at=case when p_on then now() end, share_enabled=share_enabled and not p_on where id=p_trip;
end $$;
revoke execute on function move_activities,trash_trip from public,anon;
grant execute on function move_activities,trash_trip to authenticated;
