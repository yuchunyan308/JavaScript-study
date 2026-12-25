-- 在 002_upgrade.sql 之后执行
-- 1) 多币种：行程有基准币种，预算以基准币种计；活动用自己的币种；rates 为 {"USD":7.2} = 1 单位外币折合多少基准币种
alter table trips add column currency text not null default 'CNY' check (currency ~ '^[A-Z]{3}$'),
  add column rates jsonb not null default '{}' check (jsonb_typeof(rates)='object');
alter table activities add column currency text not null default 'CNY' check (currency ~ '^[A-Z]{3}$');
grant insert(currency,rates), update(currency,rates) on trips to authenticated;

-- 复制/分享函数补上新字段（同时修正：此前复制会丢失结束时间、地址；副本的预订状态重置为未预订）
create or replace function public.copy_trip(p_trip uuid default null, p_token uuid default null) returns uuid language plpgsql security definer set search_path=public as $$
declare s trips; n uuid;
begin
  if auth.uid() is null then raise exception '请先登录'; end if;
  select * into s from trips where deleted_at is null and ((id=p_trip and can_read(id)) or (share_token=p_token and share_enabled));
  if s.id is null then raise exception '行程不存在或无权限'; end if;
  insert into trips(owner_id,title,destination,start_date,end_date,budget,currency,rates)
    values(auth.uid(),s.title||'（副本）',s.destination,s.start_date,s.end_date,s.budget,s.currency,s.rates) returning id into n;
  insert into activities(trip_id,day,position,type,title,start_time,end_time,cost,currency,lat,lng,address,note,booked)
    select n,day,position,type,title,start_time,end_time,cost,currency,lat,lng,address,note,false from activities where trip_id=s.id;
  return n;
end $$;
create or replace function public.shared_trip(p_token uuid) returns json language sql stable security definer set search_path=public as $$
  select json_build_object('trip', json_build_object('id',t.id,'title',t.title,'destination',t.destination,'start_date',t.start_date,'end_date',t.end_date,'budget',t.budget,'currency',t.currency,'rates',t.rates),
    'activities', coalesce((select json_agg(a order by day,position) from activities a where trip_id=t.id),'[]'))
  from trips t where share_token=p_token and share_enabled and deleted_at is null $$;

-- 2) 在线状态：行程频道设为私有，只有能读该行程的人才能加入并看到在线名单
create policy trip_presence_read on realtime.messages for select to authenticated using (
  case when realtime.topic() ~ '^trip-[0-9a-f-]{36}$' then public.can_read(substr(realtime.topic(), 6)::uuid) else false end);
create policy trip_presence_write on realtime.messages for insert to authenticated with check (
  case when realtime.topic() ~ '^trip-[0-9a-f-]{36}$' then public.can_read(substr(realtime.topic(), 6)::uuid) else false end);

-- 3) 回收站自动清理：超过 p_days 天的行程连同活动、协作者一并永久删除，每天凌晨执行
create function public.purge_trash(p_days int default 30) returns int language plpgsql security definer set search_path=public as $$
declare n int;
begin
  delete from trips where deleted_at < now() - make_interval(days => p_days);
  get diagnostics n = row_count;
  return n;
end $$;
revoke execute on function public.purge_trash from public, anon, authenticated;
do $$ begin
  create extension if not exists pg_cron;
  perform cron.schedule('purge-trash', '17 3 * * *', 'select public.purge_trash(30)');
exception when others then
  raise notice 'pg_cron 不可用，请在控制台启用后手动调度：%', sqlerrm;
end $$;
