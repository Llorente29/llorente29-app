-- EMC2 · La tabla de lo visto y escrito en ERP10: con RLS, sin acceso desde la app. En ROLLBACK.
do $$ begin
  if not (select relrowsecurity from pg_class where oid = 'public.conta_emitida_a_erp10'::regclass) then raise exception 'EMC2: sin RLS'; end if;
  if has_table_privilege('authenticated', 'public.conta_emitida_a_erp10', 'select') then raise exception 'EMC2: la app la lee'; end if;
end $$;
