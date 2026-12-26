-- supabase/vuelta-atras/20261226T1300_d5szpu_soc4_cuatro_emitidas_1502.down.sql
-- SOC4 · La 1502 como la dejó el alta: las cuatro emitidas fuera, con su aviso.
-- sin prueba con datos: son cuatro facturas de una sociedad que solo está en producción; la ensaya el ensayo de la tanda, con su vuelta atrás.
do $$
declare c constant uuid := '8119e801-23b1-4962-aaf6-a802824024db'; v_run constant uuid := 'dfd982e8-6c91-4d2f-bee7-8c9b9e939a54'; v_n integer;
begin
  if exists (select 1 from public.customer_invoice_payment p where p.invoice_id::text like '50c40000-0000-4000-8000-00000000010_') then raise exception 'SOC4: alguna de las cuatro ya tiene un cobro: no se quita.'; end if;
  delete from public.customer_invoice where company_id = c and id::text like '50c40000-0000-4000-8000-00000000010_';
  get diagnostics v_n = row_count;
  if v_n = 0 then return; end if;
  update public.import_run set counts = counts || '{"facturas_emitidas": 2, "mirar": 4}', detail = (detail - 'mirar_antes_soc4') || jsonb_build_object('mirar', detail->'mirar_antes_soc4') where id = v_run;
  update public.conta_alta_sociedad set comprobacion = jsonb_set(jsonb_set(comprobacion, '{dentro,facturas}', '20'), '{dentro,facturas_fuera}',
    '[{"n": 4, "motivo": "Es emitida y su número está repetido en ERP10."}]') where company_id = c and codigo = '1502';
end $$;
