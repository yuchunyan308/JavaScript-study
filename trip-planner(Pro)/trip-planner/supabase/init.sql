create table public.users(id uuid primary key references auth.users on delete cascade, email text unique not null);
create table public.trips(
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.users on delete cascade,
  title text not null, destination text not null default '',
  start_date date not null, end_date date not null check (end_date >= start_date),
  budget numeric(12,2) not null default 0 check (budget >= 0),
  share_token uuid not null unique default gen_random_uuid(),
  share_enabled boolean not null default false);
create table public.activities(
  id uuid primary key default gen_random_uuid(),
  trip_id uuid not null references public.trips on delete cascade,
  day int not null check (day >= 0), position int not null default 0,
  type text not null check (type in ('sight','food','hotel','transport')),
  title text not null, start_time time,
  cost numeric(12,2) not null default 0 check (cost >= 0),
  lat double precision check (lat between -90 and 90),
  lng double precision check (lng between -180 and 180), note text);
create table public.collaborators(
  trip_id uuid references public.trips on delete cascade,
  user_id uuid references public.users on delete cascade,
  role text not null check (role in ('editor','viewer')),
  primary key (trip_id,user_id));
create index on public.activities(trip_id,day,position);
create index on public.collaborators(user_id);

create function public.on_signup() returns trigger language plpgsql security definer set search_path=public as $$
begin insert into users values(new.id, lower(new.email)); return new; end $$;
create trigger on_signup after insert on auth.users for each row execute function public.on_signup();
insert into public.users select id, lower(email) from auth.users where email is not null;

-- security definer 避免 RLS 策略互相递归
create function public.is_owner(t uuid) returns boolean language sql stable security definer set search_path=public as
$$ select exists(select 1 from trips where id=t and owner_id=auth.uid()) $$;
create function public.can_read(t uuid) returns boolean language sql stable security definer set search_path=public as
$$ select is_owner(t) or exists(select 1 from collaborators where trip_id=t and user_id=auth.uid()) $$;
create function public.can_edit(t uuid) returns boolean language sql stable security definer set search_path=public as
$$ select is_owner(t) or exists(select 1 from collaborators where trip_id=t and user_id=auth.uid() and role='editor') $$;

alter table users enable row level security;
alter table trips enable row level security;
alter table activities enable row level security;
alter table collaborators enable row level security;
create policy u_read on users for select using (id=auth.uid() or exists(
  select 1 from collaborators c where (c.user_id=users.id and can_read(c.trip_id)) or (c.user_id=auth.uid() and exists(select 1 from trips t where t.id=c.trip_id and t.owner_id=users.id))));
create policy t_read on trips for select using (owner_id=auth.uid() or can_read(id));
create policy t_add on trips for insert with check (owner_id=auth.uid());
create policy t_edit on trips for update using (can_edit(id)) with check (can_edit(id));
create policy t_del on trips for delete using (owner_id=auth.uid());
create policy a_read on activities for select using (can_read(trip_id));
create policy a_write on activities for all using (can_edit(trip_id)) with check (can_edit(trip_id));
create policy c_read on collaborators for select using (can_read(trip_id));
create policy c_del on collaborators for delete using (is_owner(trip_id) or user_id=auth.uid());

revoke all on users,trips,activities,collaborators from anon,authenticated;
grant select on users,trips,activities,collaborators to authenticated;
grant insert(title,destination,start_date,end_date,budget), update(title,destination,start_date,end_date,budget), delete on trips to authenticated;
grant insert, update, delete on activities to authenticated;
grant delete on collaborators to authenticated;

create function public.invite(p_trip uuid, p_email text, p_role text) returns void language plpgsql security definer set search_path=public as $$
declare u uuid;
begin
  if not is_owner(p_trip) then raise exception '只有创建者可以邀请'; end if;
  select id into u from users where email=lower(trim(p_email));
  if u is null then raise exception '该邮箱尚未注册'; end if;
  if u=auth.uid() then raise exception '不能邀请自己'; end if;
  insert into collaborators values(p_trip,u,p_role) on conflict(trip_id,user_id) do update set role=excluded.role;
end $$;
create function public.set_share(p_trip uuid, p_on boolean) returns void language plpgsql security definer set search_path=public as $$
begin
  if not is_owner(p_trip) then raise exception '只有创建者可以分享'; end if;
  -- 关闭分享时轮换令牌，旧链接永久失效
  update trips set share_enabled=p_on, share_token=case when p_on then share_token else gen_random_uuid() end where id=p_trip;
end $$;
create function public.shared_trip(p_token uuid) returns json language sql stable security definer set search_path=public as $$
  select json_build_object('trip', json_build_object('id',t.id,'title',t.title,'destination',t.destination,'start_date',t.start_date,'end_date',t.end_date,'budget',t.budget),
    'activities', coalesce((select json_agg(a order by day,position) from activities a where trip_id=t.id),'[]'))
  from trips t where share_token=p_token and share_enabled $$;
create function public.copy_trip(p_trip uuid default null, p_token uuid default null) returns uuid language plpgsql security definer set search_path=public as $$
declare s trips; n uuid;
begin
  if auth.uid() is null then raise exception '请先登录'; end if;
  select * into s from trips where (id=p_trip and can_read(id)) or (share_token=p_token and share_enabled);
  if s.id is null then raise exception '行程不存在或无权限'; end if;
  insert into trips(owner_id,title,destination,start_date,end_date,budget)
    values(auth.uid(),s.title||'（副本）',s.destination,s.start_date,s.end_date,s.budget) returning id into n;
  insert into activities(trip_id,day,position,type,title,start_time,cost,lat,lng,note)
    select n,day,position,type,title,start_time,cost,lat,lng,note from activities where trip_id=s.id;
  return n;
end $$;
-- security invoker：仍受 RLS 约束；单事务更新顺序
create function public.reorder(p_day int, p_ids uuid[]) returns void language sql as $$
  update activities a set day=p_day, position=x.ord-1 from unnest(p_ids) with ordinality x(id,ord) where a.id=x.id $$;

revoke execute on function invite,set_share,shared_trip,copy_trip,reorder from public,anon;
grant execute on function invite,set_share,copy_trip,reorder to authenticated;
grant execute on function shared_trip to anon,authenticated;

alter publication supabase_realtime add table trips,activities,collaborators;
