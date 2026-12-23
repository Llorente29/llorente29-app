-- supabase/migrations/20261223T1400_1udvoo_esp7c_mientras_sale.sql
--
-- ESP7c · IGUALAR NO ESPERA A QUE ACABE DE SALIR TODO (22/12). Mientras salía cualquier asiento de Sumied a ERP10, no se igualaba nada. Con los cobros
-- saliendo uno detrás de otro (#1565), siempre hay alguno saliendo, y no se igualaba nunca: los 11 de QBO, pedidos a las 23:25, seguían igual a las 00:13.
-- Ahora solo espera lo que podría ser eso mismo que está saliendo: algo que falta en Sumied (tipo «nuevo»), de esa semana.
-- Cambia una función. No escribe en ninguna fila.
--
-- cambia: public.conta_erp10_cambios_pendientes · prueba: supabase/staging/sql/20261223_1udvoo_esp7c_mientras_sale_prueba.sql
-- Vuelta atrás: supabase/vuelta-atras/20261223T1400_1udvoo_esp7c_mientras_sale.down.sql

select public._respaldar_funcion('public.conta_erp10_cambios_pendientes(uuid, boolean)', '20261223T1400_1udvoo_esp7c_mientras_sale');

create or replace function public.conta_erp10_cambios_pendientes(p_company uuid, p_igualar boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare c_golpe constant int := 10; v_n int; v_inicio date := public.conta_dia_de_inicio(p_company); v_igualar jsonb := '[]';
begin
  -- Un sí dado con el mes abierto, y que ya no lo está: se vuelve a preguntar.
  if p_igualar then
    update public.conta_erp10_cambio c set pedido_en = null, pedido_por = null where c.company_id = p_company and c.estado = 'consultar' and c.pedido_en is not null and not c.se_puede and not c.con_permiso;
  end if;
  if p_igualar and exists (select 1 from public._conta_erp10_cambios_vivas() t where t.company_id = p_company) then
    -- Los que ya se intentaron y no se pudo tienen su motivo, y no cuentan.
    select count(*) into v_n from public.conta_erp10_cambio c where c.company_id = p_company and c.estado in ('visto', 'consultar') and c.se_puede and c.pedido_en is null and (c.frenado or c.mirado_en is null);
    if v_n > c_golpe then
      update public.conta_erp10_cambio c set frenado = true, estado = 'consultar', consultado_en = coalesce(consultado_en, now()),
             motivo = format('Hay %s cambios de golpe en ERP10: no se toca ninguno hasta que alguien diga que sí.', v_n)
       where c.company_id = p_company and c.estado in ('visto', 'consultar') and c.se_puede and c.pedido_en is null and c.mirado_en is null and not c.buscar;
    end if;
    select coalesce(jsonb_agg(jsonb_build_object('clave', q.clave, 'tipo', q.tipo)), '[]') into v_igualar from (
      select c.clave, c.tipo from public.conta_erp10_cambio c
       where c.company_id = p_company and c.estado in ('visto', 'consultar') and not c.buscar
         -- Lo que se puede, o lo que alguien ha dicho que sí (conta_erp10_cambio_decidir no deja decirlo de lo demás). Lo nuevo, solo con ese sí.
         and ((c.pedido_en is not null and (c.se_puede or c.con_permiso)) or (c.se_puede and c.tipo in ('cambiado', 'borrado')))
         and c.primero_en < now() - interval '8 minutes' and (c.pedido_en is not null or not c.frenado)
         and (c.mirado_en is null or c.mirado_en < now() - interval '3 hours' or c.pedido_en > c.mirado_en)
         -- Algo de Sumied que está saliendo a ERP10 ya está allí y aquí aún no tiene su número: lo que falta de esos días puede ser eso. Lo cambiado y lo
         -- borrado ya se conocían por su número, y no esperan. La semana es la misma que mira _conta_erp10_parecido.
         and (c.tipo <> 'nuevo' or not exists (select 1 from public.conta_erp10_envio v join public.journal_entry j on j.id = v.entry_id
                                                where v.company_id = p_company and v.estado = 'enviando' and v.cambiado_en > now() - interval '30 minutes'
                                                  and j.entry_date between c.fecha - 7 and c.fecha + 7))
       order by c.pedido_en nulls last, c.tipo, c.fecha, c.clave limit 10) q;
  end if;
  return jsonb_build_object('igualar', v_igualar,
    'buscar', coalesce((select jsonb_agg(q.clave) from (select c.clave from public.conta_erp10_cambio c where c.company_id = p_company and c.buscar and c.estado in ('visto', 'consultar', 'aceptado')
                                                         order by c.visto_en, c.clave limit 15) q), '[]'),
    -- Las facturas traídas desde el día de inicio, cada una una vez al día.
    'facturas', coalesce((select jsonb_agg(q.clave) from (
        select j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number as clave, f.mirada_en
          from public.journal_entry j
          left join public.conta_erp10_cambio_factura f on f.company_id = j.company_id and f.clave = j.external_year || '|' || btrim(j.external_series) || '|' || j.external_number
         where j.company_id = p_company and j.external_program = 'ERP10' and j.status = 'validado' and v_inicio is not null and j.entry_date >= v_inicio
           and public._conta_erp10_cambio_fecha_cerrada(p_company, j.entry_date) is null
           and (exists (select 1 from public.supplier_invoice s where s.journal_entry_id = j.id and s.source = 'traida') or exists (select 1 from public.customer_invoice c where c.entry_id = j.id and c.origin = 'traida'))
           and (f.mirada_en is null or f.mirada_en < now() - interval '24 hours')
         order by f.mirada_en nulls first, 1 limit 5) q), '[]'));
end $$;
revoke all on function public.conta_erp10_cambios_pendientes(uuid, boolean) from public, anon, authenticated;
grant execute on function public.conta_erp10_cambios_pendientes(uuid, boolean) to service_role;
