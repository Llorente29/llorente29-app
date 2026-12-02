-- supabase/vuelta-atras/20261201T0615_r23u_revisadas_al_decidir_serie3.down.sql
--
-- Vuelta atrás de la 0615 (R23u): las revisiones al decidir de la serie 3 de noviembre de QBO de las cuotas de Contasimple de
-- GoCardless fuera (las escritas desde la 0610: la de la 3/54 es de la 2345 y se queda), y la de antes de cada factura otra vez
-- viva. Solo las que escribió la regla (por_decision no nulo); las de «Está bien» no se tocan.
-- sin prueba con datos: solo actúa sobre la empresa de QBO (58e574ec…), que no está en staging; la pasa el ensayo en
-- producción (la vuelta atrás automática, con la cuenta r23u-serie3-y-revision.sql antes y después).

do $vuelta$
declare
  v_e constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4';
  r record;
begin
  if not exists (select 1 from public.company where id = v_e) then return; end if;
  for r in select * from public.conta_factura_revision
            where company_id = v_e and mes = '2026-11-01' and serie = '3' and cliente <> 54 and por_decision is not null order by at desc loop
    delete from public.conta_factura_revision where id = r.id;
    update public.conta_factura_revision set sustituido_por = null, sustituido_por_id = null, sustituido_at = null
     where id = (select id from public.conta_factura_revision
                  where company_id = v_e and mes = r.mes and serie = r.serie and cliente = r.cliente and sustituido_por = 'Revisada al decidir'
                  order by sustituido_at desc limit 1)
       and not exists (select 1 from public.conta_factura_revision x where x.company_id = v_e and x.mes = r.mes and x.serie = r.serie and x.cliente = r.cliente and x.sustituido_at is null);
  end loop;
end $vuelta$;
