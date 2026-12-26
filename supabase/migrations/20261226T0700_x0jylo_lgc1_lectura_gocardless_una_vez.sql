-- supabase/migrations/20261226T0700_x0jylo_lgc1_lectura_gocardless_una_vez.sql
-- cambia: public.conta_cobro_cliente · prueba: supabase/staging/sql/20261226_lgc1_lectura_gocardless_una_vez_prueba.sql
--
-- LGC1 · La lectura de GoCardless de QBO se caía por tiempo al guardar conta_cobro_cliente (21, 24 y 26/12: «statement timeout», 8 s).
-- La lectura guarda de una vez las fichas atadas a GoCardless (368 en QBO), casi siempre SIN cambiar nada, y el disparador
-- conta_r23r_revisada_al_decidir repasaba las facturas de cada una por separado: dos veces por ficha leía todos los cobros de Contasimple de
-- la empresa (_conta_qbo_contasimple_cobros). Medido el 26/12 sin carga: 17 ms por ficha, 6,4 s de los 8. Con la base cargada, fuera.
--
-- Lo mismo, una vez por guardado en lugar de una por ficha:
--   · el disparador por ficha queda para lo que CAMBIA de verdad y para todo lo que no firma la lectura (una persona o una tanda), igual que hoy;
--   · las fichas que la lectura guarda sin cambiar su enlace ni su código se repasan juntas, con un disparador por sentencia: las mismas
--     facturas (las mandadas y las de Contasimple, este mes y el anterior), cada una una vez, con la misma _conta_factura_revisar_por_decision.
-- No escribe ninguna fila al aplicarse. No toca cobros, cuotas, importes ni clientes; no habla con GoCardless ni con Cegid. Nada en el camino del pedido.
-- Si algún día se deshace la 20261130T2340 (R23r), antes hay que deshacer ésta: usa sus funciones.
-- Vuelta atrás: supabase/vuelta-atras/20261226T0700_x0jylo_lgc1_lectura_gocardless_una_vez.down.sql

create or replace function public._conta_factura_revision_lectura_gc_tg()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_n int; v_desde text := to_char((now() at time zone 'Europe/Madrid') - interval '1 month', 'YYYY-MM');
begin
  -- Los códigos de las fichas que la lectura ha guardado sin cambiarlas (las que cambian van por el disparador de cada ficha).
  with k as materialized (
    select distinct c.company_id, c.codigo_cliente codigo
      from nuevas n
      join viejas v on v.company_id = n.company_id and v.party_id = n.party_id
      join public.conta_cobro_cliente c on c.company_id = n.company_id and c.codigo_cliente is not null
                                       and (c.party_id = n.party_id or c.codigo_cliente = n.codigo_cliente)
     where n.updated_by_name = 'GoCardless' and n.updated_at is distinct from v.updated_at  -- la lectura pone siempre la hora; otro cambio en una ficha que ya firmó, no
       and (n.gc_cliente_id, n.gc_casado_por, n.codigo_cliente) is not distinct from (v.gc_cliente_id, v.gc_casado_por, v.codigo_cliente)
  ), f as materialized (
    -- Las facturas con líneas mandadas, de los meses que aún se facturan (el de antes y éste).
    select x.company_id, x.mes, x.serie, x.cliente
      from public.conta_cegid_incidencia x join k on k.company_id = x.company_id and k.codigo = x.cliente
     where x.estado in ('mandando', 'mandada', 'facturada') and x.mes >= v_desde
    union
    -- Y las de Contasimple (serie 3) sin líneas mandadas: los cobros de la empresa se leen una vez por mes, no una por ficha.
    select e.company_id, m.mes, '3', cs.cliente
      from (select distinct company_id from k) e
     cross join (select to_char((now() at time zone 'Europe/Madrid') - (g || ' month')::interval, 'YYYY-MM') mes from generate_series(0, 1) g) m
     cross join lateral public._conta_qbo_contasimple_cobros(e.company_id, m.mes) cs
     where cs.porque is null and exists (select 1 from k where k.company_id = e.company_id and k.codigo = cs.cliente)
       and not exists (select 1 from public.conta_cegid_incidencia x where x.company_id = e.company_id and x.mes = m.mes and x.serie = '3' and x.cliente = cs.cliente
                          and x.estado in ('mandando', 'mandada', 'facturada'))
  )
  select count(public._conta_factura_revisar_por_decision(f.company_id, f.mes, f.serie, f.cliente)) into v_n from f;
  return null;
end $$;
comment on function public._conta_factura_revision_lectura_gc_tg() is
  'LGC1 · «Revisada al decidir» para las fichas que la lectura de GoCardless guarda sin cambiarlas: todas a la vez. Lo demás, _conta_factura_revision_decision_tg.';
revoke all on function public._conta_factura_revision_lectura_gc_tg() from public, anon, authenticated;

drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cobro_cliente;
create trigger conta_r23r_revisada_al_decidir after update of gc_cliente_id, gc_casado_por, codigo_cliente, party_id on public.conta_cobro_cliente
  for each row
  when (new.updated_by_name is distinct from 'GoCardless'
        or (old.gc_cliente_id, old.gc_casado_por, old.codigo_cliente, old.party_id) is distinct from (new.gc_cliente_id, new.gc_casado_por, new.codigo_cliente, new.party_id))
  execute function public._conta_factura_revision_decision_tg();
drop trigger if exists conta_lgc1_revisada_lectura on public.conta_cobro_cliente;
create trigger conta_lgc1_revisada_lectura after update on public.conta_cobro_cliente
  referencing old table as viejas new table as nuevas
  for each statement execute function public._conta_factura_revision_lectura_gc_tg();
