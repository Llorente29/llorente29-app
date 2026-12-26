-- supabase/vuelta-atras/20261226T0700_x0jylo_lgc1_lectura_gocardless_una_vez.down.sql
-- LGC1 · Vuelta atrás: el disparador de conta_cobro_cliente, por ficha y sin condición, como lo dejó la 20261130T2340.
drop trigger if exists conta_lgc1_revisada_lectura on public.conta_cobro_cliente;
drop trigger if exists conta_r23r_revisada_al_decidir on public.conta_cobro_cliente;
create trigger conta_r23r_revisada_al_decidir after update of gc_cliente_id, gc_casado_por, codigo_cliente, party_id on public.conta_cobro_cliente
  for each row execute function public._conta_factura_revision_decision_tg();
drop function if exists public._conta_factura_revision_lectura_gc_tg();
