-- supabase/vuelta-atras/20261225T1000_em4x7z_fx24_qbo_fichas_y_conceptos.down.sql
--
-- Vuelta atrás de la 1000 (FX24): fuera los dos conceptos y las dos decisiones; el cobro de B, a la ficha de la persona; y la junta de A, deshecha.
-- De lo que reescribe la lectura de cada noche se pone antes lo que dejó la junta, para que se pueda deshacer también otro día; la noche siguiente lo
-- vuelve a leer. Si la cuota, el precio o la ficha de A han cambiado de verdad desde entonces, la junta se niega y no se deshace nada.
-- sin prueba con datos: staging no tiene a QBO y la vuelta atrás sale sin hacer nada; se ensayó en local con filas inventadas.
set local lock_timeout = '20s';
do $$
declare v_qbo constant uuid := '58e574ec-012a-4483-9f5b-3501cc023ba4'; v_union uuid; v_estado text; v_t text; r record;
begin
  if to_regclass('public.conta_fx24_respaldo') is null then return; end if;
  if not exists (select 1 from public.conta_fx24_respaldo) then drop table public.conta_fx24_respaldo; return; end if;
  perform set_config('conta.cuota_tanda', 'FX24 · vuelta atrás', true);
  perform set_config('conta_crm.sin_avisos', '1', true);

  -- 3 · Los conceptos, y las decisiones de los enlaces.
  delete from public.conta_cegid_concepto_elegido c using public.conta_fx24_respaldo b where b.momento = 'nueva' and b.tabla = 'conta_cegid_concepto_elegido' and c.id = b.clave::uuid;
  delete from public.conta_gestoria_decision c using public.conta_fx24_respaldo b where b.momento = 'nueva' and b.tabla = 'conta_gestoria_decision' and c.id = b.clave::uuid;

  -- 2 · B: solo las columnas que escribió la tanda.
  foreach v_t in array array['conta_tarifa', 'conta_mandato', 'conta_recibo_control'] loop
    execute format('update public.%I x set party_id = (b.fila ->> ''party_id'')::uuid from public.conta_fx24_respaldo b where b.momento = ''antes'' and b.tabla = %L and x.id = b.clave::uuid', v_t, v_t);
  end loop;
  update public.conta_linea x set party_id = (b.fila ->> 'party_id')::uuid, updated_at = (b.fila ->> 'updated_at')::timestamptz, updated_by_name = b.fila ->> 'updated_by_name'
    from public.conta_fx24_respaldo b where b.momento = 'antes' and b.tabla = 'conta_linea' and x.id = b.clave::uuid;
  update public.conta_gc_importacion x set party_id = (b.fila ->> 'party_id')::uuid
    from public.conta_fx24_respaldo b where b.momento = 'antes' and b.tabla = 'conta_gc_importacion' and x.company_id = v_qbo and x.suscripcion_gc_id = b.clave;
  update public.conta_gc_cliente x set party_id = (b.fila ->> 'party_id')::uuid, casado_por = b.fila ->> 'casado_por'
    from public.conta_fx24_respaldo b where b.momento = 'antes' and b.tabla = 'conta_gc_cliente' and x.company_id = v_qbo and x.gc_id = b.clave;
  update public.conta_cobro_cliente x set gc_cliente_id = b.fila ->> 'gc_cliente_id', gc_casado_por = b.fila ->> 'gc_casado_por',
         updated_at = (b.fila ->> 'updated_at')::timestamptz, updated_by_name = b.fila ->> 'updated_by_name'
    from public.conta_fx24_respaldo b where b.momento = 'antes' and b.tabla = 'conta_cobro_cliente' and x.company_id = v_qbo and x.party_id = b.clave::uuid;
  -- El enlace vuelve entero (la candidata, el porqué y quién).
  update public.conta_gc_enlace x set party_id = f.party_id, por = f.por, estado = f.estado, candidatas = f.candidatas, porque = f.porque, quien_name = f.quien_name,
         decidido_at = f.decidido_at, updated_at = f.updated_at
    from public.conta_fx24_respaldo b, jsonb_populate_record(null::public.conta_gc_enlace, b.fila) f
   where b.momento = 'antes' and b.tabla = 'conta_gc_enlace' and x.company_id = v_qbo and x.gc_cliente_id = b.clave;

  -- 1 · A: lo que la junta no pasó, a la ficha que se fue.
  update public.conta_crm_cliente_responsable x set party_id = (b.fila ->> 'party_id')::uuid
    from public.conta_fx24_respaldo b where b.momento = 'antes' and b.tabla = 'conta_crm_cliente_responsable' and x.id = b.clave::uuid;
  select clave::uuid into strict v_union from public.conta_fx24_respaldo where momento = 'junta';
  update public.conta_crm_cartera_cliente x set party_id = u.gone_party_id
    from public.conta_fx24_respaldo b, public.conta_cliente_union u
   where b.momento = 'antes' and b.tabla = 'conta_crm_cartera_cliente' and u.id = v_union and x.party_id = u.kept_party_id and x.area = b.clave;
  update public.conta_cobro_dia_cargo x set party_id = u.gone_party_id from public.conta_cliente_union u
   where u.id = v_union and x.company_id = v_qbo and x.party_id = u.kept_party_id;
  -- Lo que se cambió después de la junta o reescribe la lectura de cada noche, como lo dejó la junta.
  for r in select tabla, fila from public.conta_fx24_respaldo where momento = 'tras_junta'
              and tabla in ('conta_gc_cliente', 'conta_gc_enlace', 'conta_cobro_cliente', 'conta_gestoria_cliente') loop
    execute format('update public.%1$I x set (%2$s) = (select %2$s from jsonb_populate_record(null::public.%1$I, $1)) where (%3$s) = (select %4$s from jsonb_populate_record(null::public.%1$I, $1))',
                   r.tabla, public._conta_tabla_columnas(r.tabla), public._conta_tabla_clave(r.tabla, 'x.'), public._conta_tabla_clave(r.tabla)) using r.fila;
  end loop;
  update public.conta_gestoria_diferencia x set vigente = (b.fila ->> 'vigente')::boolean
    from public.conta_fx24_respaldo b where b.momento = 'tras_junta' and b.tabla = 'conta_gestoria_diferencia' and x.id = b.clave::uuid;
  update public.conta_recibo_control x set igualado_at = (b.fila ->> 'igualado_at')::timestamptz
    from public.conta_fx24_respaldo b where b.momento = 'tras_junta' and b.tabla = 'conta_recibo_control' and x.id = b.clave::uuid;
  -- Sus mensajes de error llevan nombres y el registro es público: solo se dice el código.
  begin
    perform public._conta_cliente_juntar_deshacer(v_union, 'FX24 · vuelta atrás');
  exception when others then
    get stacked diagnostics v_estado = returned_sqlstate;
  end;
  if v_estado is not null then raise exception 'fx24 · vuelta atrás: la junta de A no se puede deshacer (%), algo suyo ha cambiado; no se deshace nada.', v_estado; end if;
  drop table public.conta_fx24_respaldo;
end $$;
