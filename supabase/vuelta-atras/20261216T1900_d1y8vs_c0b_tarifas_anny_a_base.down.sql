-- supabase/vuelta-atras/20261216T1900_d1y8vs_c0b_tarifas_anny_a_base.down.sql
--
-- C0b · La vuelta atrás de la 1900: las tarifas, los importes propios, los servicios y los ajustes de la empresa, tal
-- como estaban (del respaldo conta_c0b_respaldo, fila a fila), y fuera el respaldo.
-- sin prueba con datos: en staging no está la empresa que cambia la 1900 (es de producción); su efecto se mide en producción en el ensayo del workflow, que aplica y revierte.
do $$
begin
  if to_regclass('public.conta_c0b_respaldo') is null then return; end if;

  update public.conta_tarifa t
     set importe = (r.fila ->> 'importe')::numeric, party_id = (r.fila ->> 'party_id')::uuid
    from public.conta_c0b_respaldo r
   where r.tabla = 'conta_tarifa' and t.id = r.clave::uuid;

  update public.conta_linea l
     set importe_propio = (r.fila ->> 'importe_propio')::numeric, party_id = (r.fila ->> 'party_id')::uuid,
         updated_at = (r.fila ->> 'updated_at')::timestamptz, updated_by_name = r.fila ->> 'updated_by_name'
    from public.conta_c0b_respaldo r
   where r.tabla = 'conta_linea' and l.id = r.clave::uuid;

  update public.conta_servicio s
     set sin_retencion = (r.fila ->> 'sin_retencion')::boolean
    from public.conta_c0b_respaldo r
   where r.tabla = 'conta_servicio' and s.id = r.clave::uuid;

  update public.conta_gestoria_ajustes a
     set precios_con_iva = (r.fila ->> 'precios_con_iva')::boolean,
         updated_at = (r.fila ->> 'updated_at')::timestamptz, updated_by_name = r.fila ->> 'updated_by_name'
    from public.conta_c0b_respaldo r
   where r.tabla = 'conta_gestoria_ajustes' and a.company_id = r.clave::uuid;

  drop table public.conta_c0b_respaldo;
end $$;
