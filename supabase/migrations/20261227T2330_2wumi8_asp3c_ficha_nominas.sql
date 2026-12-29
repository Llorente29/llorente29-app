-- supabase/migrations/20261227T2330_2wumi8_asp3c_ficha_nominas.sql
--
-- ASP3c · La pestaña «Nóminas y ausencias» de la ficha: todas las nóminas de Cegid de la persona y sus contratos.
--
--   lab_ficha_nominas(persona) → {nominas:[…], contratos:[…]}.
--   Las nóminas son las filas de la hoja «nominas» que llevan SU NIF (el código de trabajador se repite entre empresas
--   y cambia al volver a entrar), en los paquetes ya volcados de su empresa o en el paquete del que vino la persona.
--   Si un mes está en dos paquetes, manda el último subido, con todos sus recibos.
--   «otros» = devengado − Seguridad Social − IRPF − líquido: así cada fila cuadra a la vista.
--
-- Permisos: los de lab_ficha_datos (_lab_ficha_puede): permiso de Laboral Y poder ver a la persona.
--
-- SOLO AÑADE: una función nueva, de lectura. Nada en el camino del pedido.
-- Vuelta atrás: supabase/vuelta-atras/20261227T2330_2wumi8_asp3c_ficha_nominas.down.sql

create or replace function public.lab_ficha_nominas(p_employee_id uuid) returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare
  e public.employees; v_lote uuid; v_nif text;
begin
  e := public._lab_ficha_puede(p_employee_id);
  select lote_id into v_lote from public.lab_persona where employee_id = e.id and account_id = e.account_id;
  v_nif := public._lab_nif(e.dni);
  return jsonb_build_object(
    'nominas', (
      with filas as (
        select public._lab_num(f.datos ->> 'anio')::int as anio, public._lab_num(f.datos ->> 'mes')::int as mes,
               coalesce(public._lab_num(f.datos ->> 'recibo'), 1)::int as recibo,
               coalesce(public._lab_cod(f.datos ->> 'trabajador'), '') as codigo,
               f.datos as d, f.fila_n, l.id as lote, l.subido_at
          from public.lab_import_fila f
          join public.lab_import_lote l on l.id = f.lote_id and l.account_id = f.account_id
         where f.account_id = e.account_id and f.hoja = 'nominas' and f.estado in ('ok', 'aviso')
           and l.estado not in ('deshecho', 'descartado') and l.resumen ? 'volcado'
           and (l.id = v_lote or l.company_id = e.company_id)
           and v_nif is not null and public._lab_nif(f.datos ->> 'nif') = v_nif
           and public._lab_num(f.datos ->> 'anio') is not null and public._lab_num(f.datos ->> 'mes') between 1 and 12
      ), mandan as (
        select distinct on (anio, mes) anio, mes, lote from filas order by anio, mes, subido_at desc, lote
      )
      select coalesce(jsonb_agg(jsonb_build_object(
               'anio', x.anio, 'mes', x.mes, 'recibo', x.recibo, 'codigo', x.codigo,
               'dias', public._lab_num(x.d ->> 'Días'), 'devengado', public._lab_num(x.d ->> 'Devengado'),
               'base', public._lab_num(x.d ->> 'Base C.C.'), 'ss', coalesce(public._lab_num(x.d ->> 'S.S.Trab.'), 0),
               'irpf', coalesce(public._lab_num(x.d ->> 'Retención'), 0),
               'otros', public._lab_num(x.d ->> 'Devengado') - coalesce(public._lab_num(x.d ->> 'S.S.Trab.'), 0)
                        - coalesce(public._lab_num(x.d ->> 'Retención'), 0) - public._lab_num(x.d ->> 'Líquido'),
               'liquido', public._lab_num(x.d ->> 'Líquido'), 'coste', public._lab_num(x.d ->> 'Coste'))
             order by x.anio, x.mes, x.codigo, x.recibo), '[]')
        from (
          select distinct on (f.anio, f.mes, f.codigo, f.recibo) f.*
            from filas f join mandan m on m.anio = f.anio and m.mes = f.mes and m.lote = f.lote
           order by f.anio, f.mes, f.codigo, f.recibo, f.fila_n desc
        ) x),
    'contratos', (
      select coalesce(jsonb_agg(jsonb_build_object(
               'id', k.id, 'numero', k.numero, 'desde', k.fecha_alta, 'hasta', coalesce(k.fecha_baja, k.fecha_fin_prevista),
               'baja', k.fecha_baja, 'tipo', public._lab_cat('contrato', k.clave),
               'categoria', (select coalesce((select t.categoria_nombre from public.lab_convenio_tabla t
                                               where t.account_id = k.account_id and t.convenio_codigo = c.convenio_codigo and t.categoria = c.categoria limit 1),
                                             c.categoria, c.puesto)
                               from public.lab_contrato_condicion c where c.contrato_id = k.id order by c.vigente_desde desc limit 1))
             order by k.fecha_alta desc nulls last, k.numero desc), '[]')
        from public.lab_contrato k where k.employee_id = e.id and k.account_id = e.account_id));
end $$;
revoke all on function public.lab_ficha_nominas(uuid) from public, anon;
grant execute on function public.lab_ficha_nominas(uuid) to authenticated;
