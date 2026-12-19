-- supabase/migrations/20261219T1510_f4c2_ficha_sin_jit.sql
--
-- Ficha v4 · PR 2 · SOLO AÑADE una función nueva: conta_crm_ficha_primera(cuenta, party, dias), la misma lectura que
-- conta_crm_ficha_base (la 1500) pero SIN JIT. Es la que lee la pantalla.
--
-- Por qué una función nueva y no cambiar la de la 1500: la 1500 ya está de verdad en staging (desde esta rama), y cambiarla
-- sería «cambiar en caliente», que desde una rama solo va en ROLLBACK: la e2e de staging (fichaMedir, regla 31) seguiría
-- midiendo la de antes. conta_crm_ficha_base queda sin uso; se quita en su propio PR, en dos pasos (se borra solo lo que ya
-- no lee nadie).
--
-- jit = off: la consulta de vencimientos (conta_crm_obligaciones_vencen) estima un coste alto por sus funciones en lateral y
-- el JIT la compila en CADA llamada: 374 ms con JIT y 1,4 ms sin él, con cero filas; la lectura entera, de ~320 ms a ~7 ms
-- (base local de staging, 19/12). El SET vale para todo lo que se ejecuta dentro de la llamada (también
-- conta_crm_ficha_avisos y conta_crm_obligaciones_cliente) y solo durante ella.
--
-- Regla 9: todo con account_id. Regla 40: los mismos nombres que la 1500, comprobados. EXECUTE: se quita a public y anon y se
-- da a authenticated y service_role.
-- Vuelta atrás: supabase/vuelta-atras/20261219T1510_f4c2_ficha_sin_jit.down.sql

create or replace function public.conta_crm_ficha_primera(p_cuenta uuid, p_party uuid, p_dias int default 30) returns jsonb
language plpgsql stable security invoker set search_path = public set jit = off as $$
declare v_hoy date := public._conta_crm_hoy();
begin
  -- Sin el cliente en esta cuenta (o sin ser de la cuenta), la pantalla dice «no está en esta cuenta», como antes.
  if not exists (select 1 from public.party pa where pa.account_id = p_cuenta and pa.id = p_party) then
    return jsonb_build_object('party', null);
  end if;
  return jsonb_build_object(
    'party', (select jsonb_build_object('id', pa.id, 'name', pa.name, 'tax_id', pa.tax_id, 'archived_at', pa.archived_at,
                                        'created_at', pa.created_at, 'source', pa.source)
                from public.party pa where pa.account_id = p_cuenta and pa.id = p_party),
    'estado', (select jsonb_build_object('party_id', e.party_id, 'estado', e.estado, 'estimado', e.estimado, 'revisar', e.revisar,
                                         'porque', e.porque, 'cobro_al_mes', e.cobro_al_mes, 'solo_renta', e.solo_renta,
                                         'solo_renta_porque', e.solo_renta_porque, 'fuentes', e.fuentes, 'calculado_at', e.calculado_at)
                 from public.conta_crm_cliente_estado e where e.account_id = p_cuenta and e.party_id = p_party),
    'fuentes', coalesce((select jsonb_agg(jsonb_build_object('tipo', f.tipo, 'externo_id', f.externo_id, 'nombre', f.nombre, 'nif', f.nif,
                                         'correo', f.correo, 'telefono', f.telefono, 'url', f.url, 'como', f.como, 'visto_at', f.visto_at,
                                         'creado_externo', f.creado_externo, 'borrado_externo_at', f.borrado_externo_at)
                                       order by f.tipo, f.externo_id)
                          from (select * from public.conta_crm_fuente x where x.account_id = p_cuenta and x.party_id = p_party
                                 order by x.tipo, x.externo_id limit 1000) f), '[]'::jsonb),
    'duplicados', coalesce((select jsonb_agg(jsonb_build_object('id', u.id, 'clase', u.clase, 'a_party', u.a_party, 'b_party', u.b_party,
                                            'motivo', u.motivo, 'papel', u.papel))
                             from (select * from public.conta_crm_duplicado x
                                    where x.account_id = p_cuenta and x.estado = 'abierta' and x.ya_no_at is null
                                      and (x.a_party = p_party or x.b_party = p_party) limit 200) u), '[]'::jsonb),
    'notas', coalesce((select jsonb_agg(jsonb_build_object('id', n.id, 'tipo', n.tipo, 'texto', n.texto, 'fijada', n.fijada,
                                       'autor_id', n.autor_id, 'creado_at', n.creado_at, 'editado_at', n.editado_at) order by n.creado_at desc)
                        from (select * from public.conta_crm_cliente_nota x where x.account_id = p_cuenta and x.party_id = p_party
                                 and x.borrado_at is null order by x.creado_at desc limit 200) n), '[]'::jsonb),
    'tareas', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'registro_id', t.registro_id, 'titulo', t.titulo, 'vence_at', t.vence_at,
                                        'estado', t.estado, 'hecha_at', t.hecha_at, 'responsable_id', t.responsable_id,
                                        'pausa_suspension_id', t.pausa_suspension_id, 'esperando_motivo', t.esperando_motivo) order by t.creado_at desc)
                         from (select * from public.conta_crm_tarea x where x.account_id = p_cuenta and x.party_id = p_party
                                  and x.archivado_at is null order by x.creado_at desc limit 500) t), '[]'::jsonb),
    'registros', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'externo_id', r.externo_id, 'externo_url', r.externo_url,
                                           'titulo', r.titulo, 'importe', r.importe, 'paso_desde', r.paso_desde, 'creado_at', r.creado_at,
                                           'archivado_at', r.archivado_at,
                                           'embudo', case when em.id is null then null else jsonb_build_object('nombre', em.nombre) end,
                                           'paso', case when ps.id is null then null else jsonb_build_object('nombre', ps.nombre, 'orden', ps.orden, 'cierre', ps.cierre) end))
                            from (select * from public.conta_crm_registro x where x.account_id = p_cuenta and x.party_id = p_party limit 500) r
                            left join public.conta_crm_embudo em on em.id = r.embudo_id
                            left join public.conta_crm_paso ps on ps.id = r.paso_id), '[]'::jsonb),
    'avisos', public.conta_crm_ficha_avisos(p_cuenta, p_party),
    'vencimientos', coalesce((select jsonb_agg(to_jsonb(v))
                               from public.conta_crm_obligaciones_cliente(p_cuenta, p_party, coalesce(p_dias, 30)) v), '[]'::jsonb),
    'pospuestos', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'aviso_id', s.aviso_id, 'clave', s.clave, 'hasta', s.hasta,
                                            'urgente', s.urgente, 'motivo', s.motivo, 'por_nombre', s.por_nombre, 'at', s.at) order by s.hasta)
                             from public.conta_crm_ficha_aviso_pospuesto s
                            where s.account_id = p_cuenta and s.party_id = p_party and s.deshecho_at is null and s.hasta > v_hoy), '[]'::jsonb),
    'hoy', v_hoy);
end $$;

comment on function public.conta_crm_ficha_primera(uuid, uuid, int) is
  'Ficha v4 · La primera pantalla de la ficha del cliente en un solo viaje (cliente, estado, fuentes, relaciones, notas, tareas, fichas de embudo, avisos FD9, vencimientos FD12a y avisos pospuestos), sin JIT. SECURITY INVOKER: lee con la RLS de quien llama.';

revoke all on function public.conta_crm_ficha_primera(uuid, uuid, int) from public, anon;
grant execute on function public.conta_crm_ficha_primera(uuid, uuid, int) to authenticated, service_role;
