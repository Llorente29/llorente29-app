-- supabase/vuelta-atras/20261223T1900_xnb8jd_qbo_autoliquidadas_presentadas.down.sql
--
-- Vuelta atrás de la 20261223T1900 (QBO · las 85 autoliquidadas de los trimestres presentados): los apuntes y sus líneas del libro, como estaban, desde su
-- respaldo (conta_respaldo_xnb8jd_presentados); y la cadena, vuelta a encadenar desde el primer asiento que cambió, con la función de siempre.
-- Después, fuera la tabla de respaldo. PARA, sin tocar nada, si Sumied tiene presentado un 303 de esos trimestres, o si uno de esos apuntes ya no está (el
-- asiento se ha vuelto a traer de ERP10): no se sabría qué deshacer.

select pg_advisory_xact_lock(hashtextextended('conta_traer:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));
-- Las tablas antes que el número, como la 1410. Si alguien valida o cambia un asiento de QBO en ese instante, uno de los dos se corta y se deshace entero.
lock table public.journal_entry, public.journal_line in share row exclusive mode;
select pg_advisory_xact_lock(hashtextextended('journal_entry_numero:58e574ec-012a-4483-9f5b-3501cc023ba4', 0));

set constraints public.trg_journal_entry_valida_con_pdf immediate;
alter table public.journal_entry disable trigger trg_journal_entry_inalterable;
alter table public.journal_line disable trigger trg_journal_line_inalterable;

do $$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  v_seq bigint; v_prev text; v_n int; r record;
begin
  if to_regclass('public.conta_respaldo_xnb8jd_presentados') is null then
    raise notice 'QBO autoliquidadas · vuelta atrás: no hay respaldo: no hay nada que deshacer.'; return;
  end if;
  if not exists (select 1 from public.conta_respaldo_xnb8jd_presentados) then
    raise notice 'QBO autoliquidadas · vuelta atrás: el respaldo está vacío: no hay nada que deshacer.'; return;
  end if;
  if exists (select 1 from generate_series(date '2025-01-01', date '2026-07-01', interval '3 months') d where public.conta_iva_presentado(v_e, d::date) is not null) then
    raise exception 'QBO autoliquidadas · vuelta atrás: Sumied tiene presentado un 303 de esos trimestres. No se deshace.';
  end if;
  if exists (select 1 from public.conta_respaldo_xnb8jd_presentados x
              where (x.tabla = 'journal_line' and not exists (select 1 from public.journal_line l where l.id = x.fila::uuid))
                 or (x.tabla = 'vat_book_entry' and not exists (select 1 from public.vat_book_entry v where v.id = x.fila::uuid))) then
    raise exception 'QBO autoliquidadas · vuelta atrás: uno de los apuntes ya no está. No se deshace.';
  end if;

  update public.journal_line l set tax_rate_id = (x.antes->>'tax_rate_id')::uuid
    from public.conta_respaldo_xnb8jd_presentados x where x.tabla = 'journal_line' and l.id = x.fila::uuid;
  update public.vat_book_entry v set reverse_charge = (x.antes->>'reverse_charge')::boolean, operation_key = x.antes->>'operation_key', qualification = x.antes->>'qualification',
         surcharge_rate = (x.antes->>'surcharge_rate')::numeric
    from public.conta_respaldo_xnb8jd_presentados x where x.tabla = 'vat_book_entry' and v.id = x.fila::uuid;

  -- La cadena, desde el primero que cambió hasta el último.
  select min(e.chain_seq) into v_seq from public.conta_respaldo_xnb8jd_presentados x join public.journal_line l on l.id = x.fila::uuid join public.journal_entry e on e.id = l.entry_id
   where x.tabla = 'journal_line';
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev, hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  select count(*) into v_n from public.conta_respaldo_xnb8jd_presentados x join public.journal_entry e on e.id = x.fila::uuid
   where x.tabla = 'journal_entry' and e.hash is distinct from x.antes->>'hash';
  if v_n > 0 then raise warning 'QBO autoliquidadas · vuelta atrás: % huellas no son las de antes: después de la tanda se ha cambiado algún otro asiento. La cadena cuadra.', v_n; end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'QBO autoliquidadas · vuelta atrás: la cadena de huellas no cuadra. No se deshace.';
  end if;
  raise notice 'QBO autoliquidadas · vuelta atrás: los apuntes, el libro y la cadena, como estaban.';
end $$;

alter table public.journal_line enable trigger trg_journal_line_inalterable;
alter table public.journal_entry enable trigger trg_journal_entry_inalterable;
set constraints public.trg_journal_entry_valida_con_pdf deferred;

drop table if exists public.conta_respaldo_xnb8jd_presentados;
