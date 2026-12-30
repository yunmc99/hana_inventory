alter table supplier add column invoice_layout jsonb; -- where its invoices print the price and the amount
alter table supplier add column invoice_name text; -- what its invoices call it, when that is another name

create table invoice (
  id uuid primary key default gen_random_uuid(),
  state text not null default 'reading' check (state in ('reading', 'failed', 'checking', 'done')),
  supplier_id uuid references supplier,
  supplier_name text, -- as printed, when we do not know the company
  number text,
  number_key text,
  on_date date,
  total bigint,
  layout jsonb,
  page_count int,
  missing_pages int[] not null default '{}',
  fixed text[] not null default '{}', -- which of supplier, number, date and total a person decided. Reading a page again leaves them alone
  answers jsonb not null default '{}', -- pages, total: true. counted: whether the stock had these goods already. missing: order line -> whether it still comes
  error text,
  applied jsonb, -- what the finish changed, so that it can be taken back
  created_at timestamptz not null,
  done_at timestamptz,
  check ((state = 'done') = (done_at is not null)),
  check (state <> 'done' or supplier_id is not null)
);
create unique index on invoice (supplier_id, number_key) where state = 'done';
create index on invoice (created_at desc);

create table invoice_page (
  invoice_id uuid not null references invoice on delete cascade,
  n int not null,
  original_id uuid references file, -- the big photo or the whole PDF, until the goods are in the stock
  pdf_page int,
  file_id uuid references file, -- the page for people to look at. null: not read yet
  width int,
  height int,
  read jsonb,
  page_no int,
  fresh boolean not null default true, -- its lines still have to be made
  primary key (invoice_id, n)
);
create index on invoice_page (original_id);
create index on invoice_page (file_id);

create table invoice_line (
  id uuid primary key default gen_random_uuid(),
  invoice_id uuid not null references invoice on delete cascade,
  page int not null,
  sort int not null,
  area jsonb,
  kind text not null check (kind in ('item', 'charge')),
  code text,
  code_key text,
  name text not null default '',
  size text,
  barcode text,
  barcode_key text,
  qty numeric(10, 3),
  unit text check (unit in ('box', 'each', 'lb')),
  unit_price bigint,
  amount bigint,
  out boolean not null default false,
  unsure text[] not null default '{}',
  supplier_item_id uuid references supplier_item,
  answers jsonb not null default '{}', -- what a person said to math, free, negative and price_jump
  got numeric(10, 3), -- what really came, in `unit`. null: nobody has compared it yet
  lb_count int, -- pieces of goods that are sold by weight
  state text not null default 'open' check (state in ('open', 'later', 'drop')) -- later: not in the stock although the invoice is done. drop: no goods at all
);
create index on invoice_line (invoice_id);
create index on invoice_line (supplier_item_id);
create index on invoice_line (barcode_key) where barcode_key is not null;
