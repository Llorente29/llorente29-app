-- A21d · vuelta atrás de la 2200: los dos asientos, otra vez en la carga, tal como estaban.
do $$
declare v_f record;
begin
  for v_f in select * from public.conta_traer_fuera where quien = 'Julio Gª Colón (A21d)' loop
    insert into public.journal_entry select * from jsonb_populate_record(null::public.journal_entry, v_f.asiento);
    insert into public.journal_line select * from jsonb_populate_recordset(null::public.journal_line, v_f.lineas);
  end loop;
end $$;
drop table if exists public.conta_traer_fuera;
