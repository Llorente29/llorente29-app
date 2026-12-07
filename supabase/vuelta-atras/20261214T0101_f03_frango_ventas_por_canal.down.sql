-- supabase/vuelta-atras/20261214T0101_f03_frango_ventas_por_canal.down.sql
--
-- Vuelta atrás de la 0101 (F03 · FRANGO): las facturas del día de octubre, con sus líneas de ventas de antes (las del
-- respaldo, con su id y su posición), la cadena de huellas vuelta a encadenar y comprobada; fuera las cuentas de canal
-- de FRANGO, el respaldo y las subcuentas 70500002–04 que no use nadie. Antes de la vuelta atrás de la 0100.

do $$
declare
  v_company constant uuid := 'bd73d3ae-2a43-4896-a70a-73f92b62c065';
  r record; v_desde bigint; v_prev text; v_n int := 0;
begin
  if to_regclass('public.conta_tpv_ventas_rehecha') is null or not exists (select 1 from public.company where id = v_company) then
    raise notice 'F03 vuelta atrás · FRANGO: nada que deshacer.'; return;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_company, 0));
  select min(e.chain_seq) into v_desde from public.journal_entry e join public.conta_tpv_ventas_rehecha x on x.entry_id = e.id where x.company_id = v_company;

  alter table public.journal_line disable trigger trg_journal_line_inalterable;
  for r in select x.entry_id, x.lineas_antes from public.conta_tpv_ventas_rehecha x where x.company_id = v_company order by x.created_at desc loop
    delete from public.journal_line j using public.company_account a
     where j.entry_id = r.entry_id and a.id = j.company_account_id and a.code like '7%';
    insert into public.journal_line select (jsonb_populate_record(null::public.journal_line, l)).* from jsonb_array_elements(r.lineas_antes) l;
    v_n := v_n + 1;
  end loop;
  alter table public.journal_line enable trigger trg_journal_line_inalterable;

  if v_desde is not null then
    set constraints public.trg_journal_entry_valida_con_pdf immediate;
    alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
    select hash into v_prev from public.journal_entry where company_id = v_company and chain_seq is not null and chain_seq < v_desde order by chain_seq desc limit 1;
    for r in select o.id from public.journal_entry o where o.company_id = v_company and o.chain_seq >= v_desde order by o.chain_seq loop
      update public.journal_entry set prev_hash = v_prev where id = r.id;
      update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
    end loop;
    alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
    set constraints public.trg_journal_entry_valida_con_pdf deferred;
  end if;
  if public._conta_cadena_rota(v_company) <> 0 then
    raise exception 'F03 vuelta atrás: la cadena de huellas no cuadra: no se cambia nada.';
  end if;

  delete from public.conta_tpv_ventas_rehecha where company_id = v_company;
  delete from public.conta_tpv_canal_cuenta where company_id = v_company;
  delete from public.company_account a
   where a.company_id = v_company and a.code in ('70500002', '70500003', '70500004') and a.created_by_name = 'ERP10 (tanda F03)'
     and not exists (select 1 from public.journal_line l where l.company_account_id = a.id)
     and not exists (select 1 from public.company_account_link k where k.company_account_id = a.id);
  raise notice 'F03 vuelta atrás · FRANGO: % facturas del día como estaban.', v_n;
end $$;
