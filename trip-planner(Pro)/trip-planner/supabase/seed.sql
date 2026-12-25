-- 先在应用里注册一个账号，再执行本文件
do $$
declare u uuid; t uuid;
begin
  select id into u from public.users order by email limit 1;
  if u is null then raise exception '请先注册账号'; end if;
  insert into trips(owner_id,title,destination,start_date,end_date,budget)
    values(u,'京都三日','日本京都',current_date+30,current_date+32,3000) returning id into t;
  insert into activities(trip_id,day,position,type,title,start_time,cost,lat,lng) values
    (t,0,0,'transport','关西机场到京都站','10:00',180,34.9858,135.7588),
    (t,0,1,'hotel','京都站附近酒店','15:00',700,34.9875,135.7595),
    (t,1,0,'sight','清水寺','09:00',25,34.9949,135.7850),
    (t,1,1,'food','锦市场午餐','12:30',150,35.0050,135.7648),
    (t,2,0,'sight','伏见稻荷大社','08:30',0,34.9671,135.7727);
end $$;
