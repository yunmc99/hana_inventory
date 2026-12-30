-- A line that somebody typed because the reading missed it. Reading its page again leaves it alone.
alter table invoice_line add column by_hand boolean not null default false;
