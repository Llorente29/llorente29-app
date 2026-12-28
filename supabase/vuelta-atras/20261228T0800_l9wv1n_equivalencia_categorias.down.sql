-- Vuelta atrás de 20261228T0800 (equivalencia de categorías): repone las dos funciones y la vista de NOM1c y quita la tabla y sus dos funciones.
-- Se para si alguien ya ha emparejado alguna categoría: no se borra lo que ha decidido una persona.
set local lock_timeout = '10s';
do $$ declare n bigint; begin
  if to_regclass('public.lab_convenio_equivalencia') is not null then
    execute 'select count(*) from public.lab_convenio_equivalencia' into n;
    if n > 0 then raise exception 'Equivalencias: hay % parejas decididas. No se quita.', n; end if;
  end if;
end $$;
select public._restaurar_funcion('public._lab_convenio_tablas(uuid,text,text,date,date)', '20261228T0800');
select public._restaurar_funcion('public.lab_convenio_comparar(uuid)', '20261228T0800');
create or replace view public.lab_convenio_vigente with (security_invoker = true) as
  with hoy as (
    select distinct on (v.account_id, v.convenio_codigo) v.id, v.account_id, v.convenio_codigo, v.hasta < (now() at time zone 'Europe/Madrid')::date as acabada
      from public.lab_convenio_version v where v.account_id is not null and v.estado = 'vigente' and v.desde <= (now() at time zone 'Europe/Madrid')::date
     order by v.account_id, v.convenio_codigo, v.desde desc
  ), filas as (
    select h.account_id, h.convenio_codigo, h.acabada, i.* from hoy h join public.lab_convenio_importe i on i.version_id = h.id where i.categoria <> '*' and i.cada_mes
    union all
    select h.account_id, h.convenio_codigo, h.acabada, i.version_id, c.categoria, c.categoria_nombre, c.grupo_profesional, c.grupo_cotizacion, i.concepto_codigo, i.concepto_nombre, i.importe, i.unidad, i.cada_mes,
           i.meses, i.modo_pago, i.pagina, i.duda
      from hoy h join public.lab_convenio_importe i on i.version_id = h.id and i.categoria = '*' and i.cada_mes
      join (select x.version_id, x.categoria, min(x.categoria_nombre) as categoria_nombre, min(x.grupo_profesional) as grupo_profesional, min(x.grupo_cotizacion) as grupo_cotizacion
              from public.lab_convenio_importe x where x.categoria <> '*' group by x.version_id, x.categoria) c on c.version_id = h.id
     where not exists (select 1 from public.lab_convenio_importe y where y.version_id = h.id and y.categoria = c.categoria and y.concepto_codigo = i.concepto_codigo)
  )
  select f.account_id, f.convenio_codigo, f.categoria, f.categoria_nombre, f.concepto_codigo, f.concepto_nombre, f.grupo_cotizacion,
         case when f.acabada then null
              when f.unidad = 'dia' then round(f.importe * 30, 2)
              when f.unidad = 'anio' then round(f.importe / (12 + (select coalesce(sum(p.dias), 0) / 30.0 from public.lab_convenio_paga p where p.version_id = f.version_id)), 2)
              when f.unidad = 'hora' then null
              else f.importe end as importe,
         coalesce(f.modo_pago, case f.unidad when 'paga' then 'Paga' end) as modo_pago, f.version_id
    from filas f;
drop function if exists public.lab_convenio_emparejar(text, jsonb);
drop function if exists public._lab_convenio_categoria(uuid, text);
drop table if exists public.lab_convenio_equivalencia;
do $$ begin if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if; end $$;
