-- supabase/migrations/20261226T1540_d5szpu_soc4_dos_veces_en_erp10.sql
-- cambia: public._conta_traer_seguir(uuid,timestamptz), public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean) · prueba: supabase/staging/sql/20261226_d5szpu_soc4_dos_veces_en_erp10_prueba.sql
--
-- SOC4 · LA COMPRA QUE ERP10 TIENE DOS VECES ENTRA LAS DOS VECES, COMO ALLÍ, CON SU AVISO.
-- Dos asientos tecleados con la misma factura, o la misma en la contabilidad de dos clientes. Al dar de alta la sociedad entraban los dos asientos y sus dos líneas
-- del libro de I.V.A., pero solo una factura, y el cuadre de cada noche la daba por distinta. Ahora entra también la factura, marcada «ERP10 la tiene dos veces» (así
-- no salta el freno de repetidas) y con su frase en los avisos de la carga, para poder mirarla en ERP10.
-- Si las dos están en la misma sociedad, la segunda entra sin nada pendiente: no se debe dos veces, no sale en Pagos y el pago casa con la primera.
-- SOLO mientras se da de alta esa sociedad (conta_alta_sociedad, en curso) y SOLO si la otra también vino de ERP10. La que ya está por otro camino (Drive, bandeja, QBO,
-- Anny) sigue sin entrar otra vez, y la traída de cada día y las cargas a mano siguen exactamente igual. No contabiliza nada: los asientos ya entraban.
-- No toca filas. Vuelta atrás: supabase/vuelta-atras/20261226T1540_d5szpu_soc4_dos_veces_en_erp10.down.sql

create or replace function public._conta_alta_sociedad_doble(p_company uuid, p_supplier uuid, p_numero text, p_total numeric)
returns boolean language sql stable security invoker set search_path to 'public' as $f$
  -- SOC4 · ¿Es una compra que ERP10 tiene dos veces? Se está dando de alta esa sociedad, y todas las que hay iguales vinieron también de ERP10.
  select exists (select 1 from public.conta_alta_sociedad s where s.company_id = p_company and s.estado = 'en_curso')
     and coalesce((select bool_and(i.source = 'traida') from public.supplier_invoice i
                    where i.account_id = (select c.account_id from public.company c where c.id = p_company) and i.supplier_id = p_supplier
                      and public.conta_clave_numero(i.invoice_number) = public.conta_clave_numero(p_numero)
                      and round(i.grand_total * 100) = p_total and i.status not in ('anulada', 'descartada')), false);
$f$;
create or replace function public._conta_alta_sociedad_doble_aqui(p_company uuid, p_supplier uuid, p_numero text, p_total numeric)
returns boolean language sql stable security invoker set search_path to 'public' as $f$
  -- SOC4 · Y además, ¿ya hay una en esta misma sociedad? Entonces la segunda no se debe.
  select public._conta_alta_sociedad_doble(p_company, p_supplier, p_numero, p_total)
     and exists (select 1 from public.supplier_invoice i where i.company_id = p_company and i.supplier_id = p_supplier and public.conta_clave_numero(i.invoice_number) = public.conta_clave_numero(p_numero)
                    and round(i.grand_total * 100) = p_total and i.status not in ('anulada', 'descartada'));
$f$;
revoke all on function public._conta_alta_sociedad_doble(uuid, uuid, text, numeric), public._conta_alta_sociedad_doble_aqui(uuid, uuid, text, numeric) from public, anon, authenticated;
grant execute on function public._conta_alta_sociedad_doble(uuid, uuid, text, numeric), public._conta_alta_sociedad_doble_aqui(uuid, uuid, text, numeric) to service_role;

do $$
declare
  m constant text := '20261226T1540_d5szpu_soc4_dos_veces_en_erp10';
  c record; k record; v_def text;
begin
  for c in select * from (values ('public._conta_traer_seguir(uuid,timestamptz)', 'v_company'), ('public._conta_traer_lo_nuevo(uuid,date,date,jsonb,text,boolean)', 'p_company')) t(f, empresa) loop
    v_def := pg_get_functiondef(c.f::regprocedure);
    if strpos(v_def, '_conta_alta_sociedad_doble(') > 0 then continue; end if;   -- ya pasó
    perform public._respaldar_funcion(c.f, m);
    for k in select * from (values
      ('if exists (select 1 from public.supplier_invoice i where i.account_id = v_cuenta and i.supplier_id = v_sup',
       format('if not public._conta_alta_sociedad_doble(%s, v_sup, f->>''numero'', (f->>''total'')::numeric)   -- SOC4 · la que ERP10 tiene dos veces sí entra', c.empresa)
         || E'\n         and exists (select 1 from public.supplier_invoice i where i.account_id = v_cuenta and i.supplier_id = v_sup'),
      ('issuer_name, issuer_tax_id, import_run_id, import_mark, import_pending)',
       'issuer_name, issuer_tax_id, import_run_id, import_mark, import_pending, not_duplicate_confirmed_at, not_duplicate_confirmed_by_name)'),
      ('case when (f->>''pendiente'')::numeric = 0 then ''pagada'' else ''aprobada'' end, ''traida'',',
       format('case when (f->>''pendiente'')::numeric = 0 or public._conta_alta_sociedad_doble_aqui(%s, v_sup, f->>''numero'', (f->>''total'')::numeric) then ''pagada'' else ''aprobada'' end, ''traida'',', c.empresa)),
      (E'(f->>''pendiente'')::numeric / 100)\n',
       format(E'case when public._conta_alta_sociedad_doble_aqui(%s, v_sup, f->>''numero'', (f->>''total'')::numeric) then 0 else (f->>''pendiente'')::numeric / 100 end,\n', c.empresa) || format(E'                case when public._conta_alta_sociedad_doble(%1$s, v_sup, f->>''numero'', (f->>''total'')::numeric) then now() end,\n'
         || E'                case when public._conta_alta_sociedad_doble(%1$s, v_sup, f->>''numero'', (f->>''total'')::numeric) then ''ERP10 la tiene dos veces'' end)\n', c.empresa)),
      (E'      n_rec := n_rec + 1;\n',
       E'      n_rec := n_rec + 1;\n      if (select y.not_duplicate_confirmed_at is not null from public.supplier_invoice y where y.id = v_fac) then\n'
         || E'        v_mirar := v_mirar || jsonb_build_object(''que'', ''factura'', ''frase'', format(''La factura %s de %s está dos veces en ERP10: ha entrado también aquí. Hay que mirar allí cuál sobra.'', f->>''numero'', f->>''nombre''));\n      end if;\n')
    ) t(viejo, nuevo) loop
      if (length(v_def) - length(replace(v_def, k.viejo, ''))) / length(k.viejo) <> 1 then raise exception 'SOC4: % no es la medida («%»): no se toca.', c.f, left(k.viejo, 60); end if;
      v_def := replace(v_def, k.viejo, k.nuevo);
    end loop;
    execute v_def;
  end loop;
end $$;
