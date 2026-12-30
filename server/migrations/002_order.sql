alter table supplier add column memo text not null default '';

-- What the shop is about to order. The product is always the one the supplier item belongs to.
create table cart_line (
  supplier_item_id uuid primary key references supplier_item,
  qty int not null check (qty >= 0), -- 0: not today
  unit text not null check (unit in ('box', 'each')),
  auto boolean not null default false, -- the app chose it and nobody has touched it
  updated_at timestamptz not null
);

create table purchase_order (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references supplier,
  state text not null default 'sending' check (state in ('sending', 'sent', 'failed', 'unsure')), -- unsure: the email may have gone out
  via text not null check (via in ('email', 'copy', 'phone')),
  mail_to text,
  subject text not null default '',
  body text not null default '',
  mail_id text,
  error text,
  created_at timestamptz not null,
  tried_at timestamptz not null, -- still "sending" long after this: nobody knows whether the email went out
  sent_at timestamptz,
  check ((state = 'sent') = (sent_at is not null)),
  check (via <> 'email' or mail_to is not null)
);
create index on purchase_order (supplier_id, created_at desc);

-- One line keeps what the order said, even when the product or its price changes later.
create table order_line (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references purchase_order on delete cascade,
  sort int not null,
  supplier_item_id uuid not null references supplier_item,
  code text,
  name text not null,
  size text not null default '',
  qty int not null check (qty > 0),
  unit text not null check (unit in ('box', 'each')),
  per_box int check (per_box > 0),
  est_price bigint, -- for one box or one piece, from the last known price
  received int not null default 0 check (received >= 0), -- in `unit`
  state text not null default 'open' check (state in ('open', 'done', 'closed', 'out')),
  unique (order_id, sort)
);
create index on order_line (supplier_item_id);

-- Pieces that went into the stock before their invoice came. The invoice must not add them again.
create table pre_receipt (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references product,
  supplier_id uuid references supplier,
  count int not null check (count > 0),
  remaining int not null check (remaining between 0 and count), -- what no invoice has covered yet
  source text not null check (source in ('order', 'register')),
  line_id uuid references order_line,
  qty int check (qty > 0), -- in the unit of the order line
  added int not null, -- what really went into the stock: 0 when nobody has counted the product
  created_at timestamptz not null,
  check ((source = 'order') = (line_id is not null and qty is not null))
);
create index on pre_receipt (product_id);
create index on pre_receipt (line_id);
