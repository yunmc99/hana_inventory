-- Money is bigint, 1 dollar = 10000.

create table store (
  id int primary key default 1 check (id = 1),
  name text not null,
  email text not null,
  password_hash text not null,
  failed int not null default 0,
  locked_until timestamptz,
  greeting text not null,
  closing text not null
);

create table session (
  token_hash text primary key,
  created_at timestamptz not null,
  expires_at timestamptz not null
);

create table reset_token (
  token_hash text primary key,
  expires_at timestamptz not null,
  used_at timestamptz
);

create table file (
  id uuid primary key default gen_random_uuid(),
  mime text not null,
  bytes bytea not null,
  sha256 text not null,
  created_at timestamptz not null default now()
);

create table category (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,
  art text not null,
  sort int not null,
  subs text[] not null default '{}'
);

create table product (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  search_key text not null default '',
  size text not null default '',
  category_id uuid references category,
  sub text not null default '',
  price bigint check (price >= 0),
  stock int check (stock >= 0), -- null: nobody has counted it yet
  counted_at timestamptz,
  per_box int check (per_box > 0),
  photo_id uuid references file,
  status text not null default 'active' check (status in ('active', 'stopped', 'merged')),
  merged_into uuid references product,
  stopped_at timestamptz,
  created_at timestamptz not null default now(),
  check ((status = 'merged') = (merged_into is not null))
);
create index on product (category_id) where status = 'active';
create index on product (merged_into) where merged_into is not null;

create table barcode (
  key text primary key,
  raw text not null,
  product_id uuid not null references product
);
create index on barcode (product_id);
-- A case and the piece inside it differ only in the first and the last digit.
create index on barcode (substr(key, 2, 12));

create table supplier (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text not null unique,
  email text,
  phone text,
  min_order bigint,
  ship_fee bigint,
  email_lang text not null default 'ko' check (email_lang in ('ko', 'en')),
  status text not null default 'active' check (status in ('active', 'stopped'))
);

create table supplier_item (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references supplier,
  code text,
  code_key text,
  name text not null,
  name_en text,
  size text not null default '',
  per_box int check (per_box > 0),
  per_box_ok boolean not null default false,
  product_id uuid references product,
  supply boolean not null default false,
  unique (supplier_id, code_key)
);
create index on supplier_item (product_id);

create table price_history (
  id uuid primary key default gen_random_uuid(),
  supplier_item_id uuid not null references supplier_item,
  unit text not null check (unit in ('box', 'each', 'lb')),
  unit_price bigint not null,
  each_price bigint,
  on_date date, -- null: the price is known, the day is not
  source text not null check (source in ('import', 'manual', 'invoice')),
  source_id uuid,
  created_at timestamptz not null default now()
);
create index on price_history (supplier_item_id, on_date desc nulls last, created_at desc);

-- One row for every change to product.stock. A null count means "nobody has counted it".
create table stock_movement (
  id bigserial primary key,
  product_id uuid not null references product,
  before int,
  delta int not null,
  after int,
  reason text not null,
  ref uuid,
  created_at timestamptz not null,
  check (delta = coalesce(after, 0) - coalesce(before, 0))
);
create index on stock_movement (product_id, id);
create index on stock_movement (ref) where ref is not null;

-- The database itself refuses a stock number that has no matching movement.
create function check_stock() returns trigger language plpgsql as $$
begin
  if exists (
    select 1 from product p
    where p.id = new.id and p.stock is distinct from
      (select m.after from stock_movement m where m.product_id = p.id order by m.id desc limit 1)
  ) then
    raise exception 'stock of product % does not match its last movement', new.id;
  end if;
  return null;
end $$;
create constraint trigger stock_has_movement after insert or update of stock on product
  deferrable initially deferred for each row execute function check_stock();

create table merge_log (
  id uuid primary key default gen_random_uuid(),
  keep_id uuid not null references product,
  moved jsonb not null,
  created_at timestamptz not null default now(),
  undone_at timestamptz
);

create table group_suggestion (
  id uuid primary key default gen_random_uuid(),
  key text unique, -- where it came from, so that importing again does not ask again
  product_ids uuid[] not null,
  state text not null default 'open' check (state in ('open', 'merged', 'separate')),
  sort int not null
);

create table request_log (
  id uuid primary key,
  body jsonb not null,
  created_at timestamptz not null default now()
);
create index on request_log (created_at);
