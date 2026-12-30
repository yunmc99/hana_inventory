-- Supabase lets some roles read this schema that a key can use over the internet. Only our own server may read it.
do $$
declare
  open text;
begin
  for open in select rolname from pg_roles where rolname in ('anon', 'authenticated', 'service_role') loop
    execute format('revoke all on schema public from public, %I', open);
  end loop;
end $$;
