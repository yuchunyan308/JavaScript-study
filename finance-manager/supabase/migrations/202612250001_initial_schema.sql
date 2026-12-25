-- 简账：Supabase PostgreSQL schema
-- 金额统一以该币种的最小单位存储（BIGINT），例如 CNY 12345 = ¥123.45。

create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text,
  timezone text not null default 'Asia/Shanghai',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 60),
  account_type text not null default 'cash' check (account_type in ('cash','bank','credit','wallet','investment','other')),
  currency char(3) not null default 'CNY' check (currency ~ '^[A-Z]{3}$'),
  opening_balance_minor bigint not null default 0,
  color text not null default '#64748b',
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  kind text not null check (kind in ('income','expense')),
  icon text not null default 'circle',
  color text not null default '#64748b',
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  unique (user_id, name, kind)
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete restrict,
  category_id uuid references public.categories(id) on delete set null,
  kind text not null check (kind in ('income','expense')),
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  occurred_on date not null,
  note text not null default '' check (length(note) <= 500),
  counterparty text not null default '' check (length(counterparty) <= 120),
  source text not null default 'manual' check (source in ('manual','import')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  category_id uuid references public.categories(id) on delete cascade,
  amount_minor bigint not null check (amount_minor > 0),
  currency char(3) not null check (currency ~ '^[A-Z]{3}$'),
  period_month date not null check (extract(day from period_month) = 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_accounts_user on public.accounts(user_id);
create index if not exists idx_categories_user_kind on public.categories(user_id, kind);
create index if not exists idx_transactions_user_date on public.transactions(user_id, occurred_on desc);
create index if not exists idx_transactions_user_currency_date on public.transactions(user_id, currency, occurred_on);
create index if not exists idx_transactions_account on public.transactions(account_id);
create index if not exists idx_budgets_user_period on public.budgets(user_id, period_month desc);
create unique index if not exists idx_budgets_user_category_month_currency
  on public.budgets(user_id, category_id, period_month, currency) where category_id is not null;
create unique index if not exists idx_budgets_user_total_month_currency
  on public.budgets(user_id, period_month, currency) where category_id is null;

create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_updated_at before update on public.profiles
for each row execute function public.set_updated_at();
create trigger accounts_updated_at before update on public.accounts
for each row execute function public.set_updated_at();
create trigger transactions_updated_at before update on public.transactions
for each row execute function public.set_updated_at();
create trigger budgets_updated_at before update on public.budgets
for each row execute function public.set_updated_at();

-- 由数据库校验关联记录属于当前用户，且账单币种与账户币种一致。
create or replace function public.validate_transaction_links()
returns trigger language plpgsql as $$
declare
  account_owner uuid;
  account_currency char(3);
  category_owner uuid;
  category_kind text;
begin
  select user_id, currency into account_owner, account_currency
  from public.accounts where id = new.account_id;
  if account_owner is null or account_owner <> new.user_id then
    raise exception 'account does not belong to this user';
  end if;
  if account_currency <> new.currency then
    raise exception 'transaction currency must match account currency';
  end if;
  if new.category_id is not null then
    select user_id, kind into category_owner, category_kind
    from public.categories where id = new.category_id;
    if category_owner is null or category_owner <> new.user_id then
      raise exception 'category does not belong to this user';
    end if;
    if category_kind <> new.kind then
      raise exception 'category kind must match transaction kind';
    end if;
  end if;
  return new;
end;
$$;
create trigger transactions_validate_links before insert or update on public.transactions
for each row execute function public.validate_transaction_links();

create or replace function public.validate_budget_category()
returns trigger language plpgsql as $$
declare
  category_owner uuid;
  category_kind text;
begin
  if new.category_id is not null then
    select user_id, kind into category_owner, category_kind
    from public.categories where id = new.category_id;
    if category_owner is null or category_owner <> new.user_id or category_kind <> 'expense' then
      raise exception 'budget category must be an expense category owned by this user';
    end if;
  end if;
  return new;
end;
$$;
create trigger budgets_validate_category before insert or update on public.budgets
for each row execute function public.validate_budget_category();

-- 新用户初始化个人资料和一组常用分类。
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, display_name, timezone)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)), 'Asia/Shanghai')
  on conflict (id) do nothing;

  insert into public.categories (user_id, name, kind, icon, color, is_system) values
    (new.id, '餐饮', 'expense', 'utensils', '#f59e0b', true),
    (new.id, '交通', 'expense', 'car', '#0ea5e9', true),
    (new.id, '购物', 'expense', 'shopping-bag', '#8b5cf6', true),
    (new.id, '居住', 'expense', 'house', '#14b8a6', true),
    (new.id, '医疗', 'expense', 'heart-pulse', '#ef4444', true),
    (new.id, '娱乐', 'expense', 'clapperboard', '#ec4899', true),
    (new.id, '日用', 'expense', 'package', '#64748b', true),
    (new.id, '其他支出', 'expense', 'ellipsis', '#94a3b8', true),
    (new.id, '工资', 'income', 'wallet', '#16a34a', true),
    (new.id, '奖金', 'income', 'gift', '#0d9488', true),
    (new.id, '投资收益', 'income', 'chart-line', '#2563eb', true),
    (new.id, '其他收入', 'income', 'plus-circle', '#64748b', true)
  on conflict (user_id, name, kind) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
for each row execute procedure public.handle_new_user();

-- 若迁移执行前已经存在 Auth 用户，也为其补齐 profile 与默认分类。
insert into public.profiles (id, display_name, timezone)
select id, coalesce(raw_user_meta_data ->> 'display_name', nullif(split_part(coalesce(email, ''), '@', 1), ''), 'User'), 'Asia/Shanghai'
from auth.users
on conflict (id) do nothing;

insert into public.categories (user_id, name, kind, icon, color, is_system)
select u.id, c.name, c.kind, c.icon, c.color, true
from auth.users u
cross join (values
  ('餐饮', 'expense', 'utensils', '#f59e0b'),
  ('交通', 'expense', 'car', '#0ea5e9'),
  ('购物', 'expense', 'shopping-bag', '#8b5cf6'),
  ('居住', 'expense', 'house', '#14b8a6'),
  ('医疗', 'expense', 'heart-pulse', '#ef4444'),
  ('娱乐', 'expense', 'clapperboard', '#ec4899'),
  ('日用', 'expense', 'package', '#64748b'),
  ('其他支出', 'expense', 'ellipsis', '#94a3b8'),
  ('工资', 'income', 'wallet', '#16a34a'),
  ('奖金', 'income', 'gift', '#0d9488'),
  ('投资收益', 'income', 'chart-line', '#2563eb'),
  ('其他收入', 'income', 'plus-circle', '#64748b')
) as c(name, kind, icon, color)
on conflict (user_id, name, kind) do nothing;

alter table public.profiles enable row level security;
alter table public.accounts enable row level security;
alter table public.categories enable row level security;
alter table public.transactions enable row level security;
alter table public.budgets enable row level security;

create policy "profiles_select_own" on public.profiles for select to authenticated using (id = auth.uid());
create policy "profiles_insert_own" on public.profiles for insert to authenticated with check (id = auth.uid());
create policy "profiles_update_own" on public.profiles for update to authenticated using (id = auth.uid()) with check (id = auth.uid());

create policy "accounts_select_own" on public.accounts for select to authenticated using (user_id = auth.uid());
create policy "accounts_insert_own" on public.accounts for insert to authenticated with check (user_id = auth.uid());
create policy "accounts_update_own" on public.accounts for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "accounts_delete_own" on public.accounts for delete to authenticated using (user_id = auth.uid());

create policy "categories_select_own" on public.categories for select to authenticated using (user_id = auth.uid());
create policy "categories_insert_own" on public.categories for insert to authenticated with check (user_id = auth.uid());
create policy "categories_update_own" on public.categories for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "categories_delete_own" on public.categories for delete to authenticated using (user_id = auth.uid() and is_system = false);

create policy "transactions_select_own" on public.transactions for select to authenticated using (user_id = auth.uid());
create policy "transactions_insert_own" on public.transactions for insert to authenticated with check (user_id = auth.uid());
create policy "transactions_update_own" on public.transactions for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "transactions_delete_own" on public.transactions for delete to authenticated using (user_id = auth.uid());

create policy "budgets_select_own" on public.budgets for select to authenticated using (user_id = auth.uid());
create policy "budgets_insert_own" on public.budgets for insert to authenticated with check (user_id = auth.uid());
create policy "budgets_update_own" on public.budgets for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "budgets_delete_own" on public.budgets for delete to authenticated using (user_id = auth.uid());

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.profiles, public.accounts, public.categories, public.transactions, public.budgets to authenticated;
