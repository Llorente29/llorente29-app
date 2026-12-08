-- supabase/vuelta-atras/20261216T0300_foodint_contraasientos_misma_fecha.down.sql
--
-- Vuelta atrás de la 0300: los dos contraasientos del banco de Foodint vuelven a su fecha de antes (13/11 y 19/11), desde el
-- respaldo; la cadena de huellas se rehace desde el primero con la función de siempre (sale la misma huella de antes en cada
-- asiento del respaldo: se comprueba); después, fuera la tabla de respaldo. PARA si alguno de los dos ya no lleva la fecha
-- que le puso la 0300 (alguien lo ha cambiado después).

set local lock_timeout = '5s';

alter table public.journal_entry disable trigger trg_journal_entry_inalterable;

do $$
declare v_e uuid; v_seq bigint; v_prev text; v_n int; r record;
begin
  if to_regclass('public.conta_respaldo_contraasientos_fecha') is null
     or not exists (select 1 from public.conta_respaldo_contraasientos_fecha) then
    raise notice 'Foodint · vuelta atrás de la 0300: el respaldo está vacío: no hay nada que deshacer.'; return;
  end if;
  select e.company_id into v_e from public.journal_entry e join public.conta_respaldo_contraasientos_fecha x on x.entry_id = e.id where x.de_la_tanda limit 1;
  perform pg_advisory_xact_lock(hashtextextended('journal_entry_numero:' || v_e, 0));

  -- Los dos siguen con la fecha de su anulado (la que les puso la 0300).
  select count(*) into v_n from public.conta_respaldo_contraasientos_fecha x
    join public.journal_entry c on c.id = x.entry_id join public.journal_entry a on a.id = c.reverses_entry_id
   where x.de_la_tanda and c.entry_date = a.entry_date and c.status = 'validado';
  if v_n <> 2 or (select count(*) from public.conta_respaldo_contraasientos_fecha where de_la_tanda) <> 2 then
    raise exception 'Foodint · vuelta atrás de la 0300: los dos contraasientos ya no están como los dejó la 0300 (% de 2). No se deshace.', v_n;
  end if;

  -- Su fecha de antes y, desde el primero del respaldo, la cadena con la función de siempre.
  update public.journal_entry e set entry_date = (x.antes->>'entry_date')::date, updated_at = now()
    from public.conta_respaldo_contraasientos_fecha x
   where x.de_la_tanda and e.id = x.entry_id;
  select min((x.antes->>'chain_seq')::bigint) into v_seq from public.conta_respaldo_contraasientos_fecha x;
  select hash into v_prev from public.journal_entry where company_id = v_e and chain_seq is not null and chain_seq < v_seq order by chain_seq desc limit 1;
  for r in select e.id from public.journal_entry e where e.company_id = v_e and e.chain_seq >= v_seq order by e.chain_seq loop
    update public.journal_entry set prev_hash = v_prev where id = r.id;
    update public.journal_entry set hash = public.journal_huella(v_prev, public.journal_entry_canonico(r.id)) where id = r.id returning hash into v_prev;
  end loop;
  if exists (select 1 from public.journal_entry e join public.conta_respaldo_contraasientos_fecha x on x.entry_id = e.id
              where e.hash is distinct from x.antes->>'hash' or e.prev_hash is distinct from x.antes->>'prev_hash'
                 or e.entry_date is distinct from (x.antes->>'entry_date')::date) then
    raise exception 'Foodint · vuelta atrás de la 0300: la cadena rehecha no da las huellas de antes. No se deshace.';
  end if;
  if public._conta_cadena_rota(v_e) <> 0 then
    raise exception 'Foodint · vuelta atrás de la 0300: la cadena de huellas no cuadra. No se deshace.';
  end if;
  raise notice 'Foodint · vuelta atrás de la 0300: los 2 contraasientos, otra vez al 13/11 y al 19/11; la cadena, con las huellas de antes.';
end $$;

alter table public.journal_entry enable trigger trg_journal_entry_inalterable;

drop table if exists public.conta_respaldo_contraasientos_fecha;
