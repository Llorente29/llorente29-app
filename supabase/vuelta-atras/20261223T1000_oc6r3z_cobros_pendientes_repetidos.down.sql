-- supabase/vuelta-atras/20261223T1000_oc6r3z_cobros_pendientes_repetidos.down.sql
--
-- Vuelta atrás de la 20261223T1000 (QBO · lo que Cobros enseñaba pendiente y no se debe): cada factura, como estaba, desde su respaldo
-- (conta_respaldo_oc6r3z_cobros), y las 279 copias, otra vez en su sitio con su mismo id. Después, fuera la tabla de respaldo.
-- PARA, sin tocar nada, si una de las que cambió tiene después un cobro apuntado (lo pendiente de antes ya no valdría), si lo pendiente ya
-- no es el que dejó la tanda (un cobro traído de ERP10 lo baja solo), si falta alguna o si a una de las 30 de 2024 se le ha cambiado el asiento.
-- Lo que otro proceso les haya puesto después (el PDF, por ejemplo) se respeta.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
alter table public.customer_invoice disable trigger trg_customer_invoice_inalterable;

do $$
declare v_n int;
begin
  if to_regclass('public.conta_respaldo_oc6r3z_cobros') is null then
    raise notice 'QBO cobros · vuelta atrás: no hay respaldo: no hay nada que deshacer.'; return;
  end if;
  if not exists (select 1 from public.conta_respaldo_oc6r3z_cobros) then raise notice 'QBO cobros · vuelta atrás: el respaldo está vacío: no hay nada que deshacer.'; return; end if;

  select count(*) into v_n from public.customer_invoice_payment p join public.conta_respaldo_oc6r3z_cobros b on b.id = p.invoice_id;
  if v_n > 0 then raise exception 'QBO cobros · vuelta atrás: % cobros apuntados después en estas facturas. No se deshace.', v_n; end if;
  select count(*) into v_n from public.conta_respaldo_oc6r3z_cobros b left join public.customer_invoice i on i.id = b.id where (b.que = 'copia') <> (i.id is null);
  if v_n > 0 then raise exception 'QBO cobros · vuelta atrás: % facturas no están como las dejó la tanda. No se deshace.', v_n; end if;
  select count(*) into v_n from public.conta_respaldo_oc6r3z_cobros b join public.customer_invoice i on i.id = b.id
    left join public.journal_entry j on j.id = i.entry_id where b.que = 'enlazada' and split_part(j.concept, '-', 1) is distinct from i.number_text;
  if v_n > 0 then raise exception 'QBO cobros · vuelta atrás: % de las 30 de 2024 ya no tienen el asiento que les puso la tanda. No se deshace.', v_n; end if;

  select count(*) into v_n from public.conta_respaldo_oc6r3z_cobros b join public.customer_invoice i on i.id = b.id
   where i.import_pending is distinct from case when b.antes->>'number_text' = '2026/1/271' then 112.11
                                                when b.que in ('enlazada', 'pendiente') then 0 else (b.antes->>'import_pending')::numeric end;
  if v_n > 0 then raise exception 'QBO cobros · vuelta atrás: lo pendiente de % facturas ha cambiado después de la tanda. No se deshace.', v_n; end if;

  -- Primero las marcas (una copia solo entra si la otra también va marcada), después las copias.
  update public.customer_invoice i set entry_id = b.entry_id, party_id = b.party_id, import_mark = b.import_mark, import_pending = b.import_pending, import_repeated = b.import_repeated,
         updated_at = b.updated_at
    from public.conta_respaldo_oc6r3z_cobros x cross join lateral jsonb_populate_record(null::public.customer_invoice, x.antes) b
   where x.que <> 'copia' and i.id = x.id;
  insert into public.customer_invoice
  select b.* from public.conta_respaldo_oc6r3z_cobros x cross join lateral jsonb_populate_record(null::public.customer_invoice, x.antes) b where x.que = 'copia';

  select count(*) into v_n from public.conta_respaldo_oc6r3z_cobros x left join public.customer_invoice i on i.id = x.id
   where i.id is null or (x.que = 'copia' and to_jsonb(i) <> x.antes)
      or exists (select 1 from unnest(array['entry_id', 'party_id', 'import_mark', 'import_pending', 'import_repeated']) k where to_jsonb(i)->k <> x.antes->k);
  if v_n > 0 then raise exception 'QBO cobros · vuelta atrás: % facturas no han quedado como estaban. No se deshace.', v_n; end if;
  raise notice 'QBO cobros · vuelta atrás: las facturas traídas, como estaban.';
end $$;

alter table public.customer_invoice enable trigger trg_customer_invoice_inalterable;

drop table if exists public.conta_respaldo_oc6r3z_cobros;
