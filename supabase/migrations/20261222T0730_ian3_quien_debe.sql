-- supabase/migrations/20261222T0730_ian3_quien_debe.sql
--
-- IAN3 · QUÉ CLIENTES DEBEN, DE TODO EL DESPACHO O LOS QUE LLEVA UNA PERSONA (Julio, 22/12: «dame una lista de lo que deben los clientes
-- a anny»). El conector de la IA solo miraba cliente a cliente. Solo AÑADE una función, conta_cobro_conector_deudores: SOLO LEE y
-- SECURITY INVOKER (cada persona, con su RLS y sus empresas). Los clientes que lleva alguien salen de conta_crm_cartera_de, la misma de
-- las tareas de cobranza; la deuda, de conta_impagados, la de «Te deben». Las cuentas las hace el servidor (_shared/conector/respuestas.ts).
-- No toca ninguna fila, tabla ni función que exista.
-- Vuelta atrás: supabase/vuelta-atras/20261222T0730_ian3_quien_debe.down.sql

create or replace function public.conta_cobro_conector_deudores(p_cuenta uuid, p_persona text default null) returns jsonb
language plpgsql stable security invoker set search_path = public as $$
declare v_palabras text[]; v_ids uuid[]; v_nombres text[]; v_cartera uuid[]; v_e record; v_i jsonb; v_cuotas jsonb; v_empresas jsonb := '[]';
begin
  if p_cuenta is null or p_cuenta is distinct from public._cuenta_activa() then raise exception 'IAN3: ese despacho no es el que tienes abierto.' using errcode = '42501'; end if;
  if nullif(btrim(p_persona), '') is not null then
    v_palabras := array(select x from regexp_split_to_table(lower(public.unaccent(left(p_persona, 100))), '[^a-z0-9]+') x where x <> '');
    if cardinality(v_palabras) = 0 or length(array_to_string(v_palabras, '')) < 2 then raise exception 'Escribe al menos dos letras del nombre.' using errcode = '22023'; end if;
    select array_agg(q.user_id order by q.nombre, q.user_id), array_agg(q.nombre order by q.nombre, q.user_id) into v_ids, v_nombres
      from (select distinct on (p.user_id) p.user_id, btrim(p.nombre) nombre from public.conta_crm_personas(p_cuenta) p
             where p.user_id is not null and p.nombre is not null
               and not exists (select 1 from unnest(v_palabras) w where strpos(lower(public.unaccent(p.nombre)), w) = 0)
             order by p.user_id) q;
    -- Ninguna o varias: se devuelven los nombres para que la persona elija, sin adivinar.
    if coalesce(cardinality(v_ids), 0) <> 1 then
      return jsonb_build_object('persona', null, 'varias', coalesce(cardinality(v_ids), 0) > 1, 'empresas', '[]'::jsonb,
        'candidatos', coalesce(to_jsonb(v_nombres), (select to_jsonb(array_agg(distinct btrim(p.nombre) order by btrim(p.nombre))) from public.conta_crm_personas(p_cuenta) p
                                                       where p.user_id is not null and nullif(btrim(p.nombre), '') is not null and p.grupo = 'equipo'), '[]'::jsonb));
    end if;
    v_cartera := array(select c from public.conta_crm_cartera_de(p_cuenta, v_ids[1]) c);
  end if;
  for v_e in
    select c.id from public.company c
     where c.account_id = p_cuenta and public._acc_empresa_ok(c.id)
       and (exists (select 1 from public.conta_recibo_control r where r.company_id = c.id) or exists (select 1 from public.conta_deuda_anterior d where d.company_id = c.id))
     order by c.id
  loop
    v_i := public.conta_impagados(v_e.id, null);
    v_cuotas := coalesce((select jsonb_agg(q) from jsonb_array_elements(v_i -> 'cuotas') q where v_cartera is null or (q ->> 'party_id')::uuid = any (v_cartera)), '[]');
    v_empresas := v_empresas || jsonb_build_array(jsonb_build_object('company_id', v_e.id, 'empresa', v_i -> 'empresa', 'hoy', v_i -> 'hoy', 'desde', v_i -> 'desde', 'ajustes', v_i -> 'ajustes', 'cuotas', v_cuotas,
      'cobros_sin_cuota', coalesce((select jsonb_agg(s) from jsonb_array_elements(v_i -> 'cobros_sin_cuota') s where v_cartera is null or (s ->> 'party_id')::uuid = any (v_cartera)), '[]')));
  end loop;
  return jsonb_build_object('persona', v_nombres[1], 'cartera', cardinality(v_cartera), 'empresas', v_empresas);
end $$;
revoke all on function public.conta_cobro_conector_deudores(uuid, text) from public, anon;
grant execute on function public.conta_cobro_conector_deudores(uuid, text) to authenticated;

-- Encaje con los permisos (la puerta de la API), como las demás tandas
do $$ begin
  if to_regprocedure('public._acc_clasificar()') is not null then perform public._acc_clasificar(); end if;
end $$;
