-- EMC1 · La tabla que une la emitida del despacho con la recibida del cliente: existe, con RLS y sin acceso desde la app. En ROLLBACK.
do $$ begin
  if not (select relrowsecurity from pg_class where oid = 'public.conta_emitida_a_cliente'::regclass) then raise exception 'EMC1: sin RLS'; end if;
  if has_table_privilege('authenticated', 'public.conta_emitida_a_cliente', 'select') then raise exception 'EMC1: la app la lee'; end if;
end $$;
