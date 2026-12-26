-- supabase/vuelta-atras/20261226T2100_3b4gtr_alta_del_cliente_ganado.down.sql
-- Vuelta atrás del alta del cliente ganado. Se niega si algún cliente ha mandado ya su identificación o hay una cuota puesta por aquí: eso no se
-- borra con una vuelta atrás. Las altas vacías se van; los clientes y las tareas que crearon se quedan.
-- El almacén «conta-identificacion»: fuera su política y, si está vacío, el almacén (como en la REN14).
do $$ begin
  if exists (select 1 from public.conta_alta where datos is not null or cuota_at is not null and jsonb_array_length(cuota) > 0) or exists (select 1 from public.conta_alta_papel) then
    raise exception 'ALTA: hay clientes que ya se han identificado, o cuotas puestas. No se quita.';
  end if;
end $$;
drop trigger if exists conta_alta_al_presupuesto on public.conta_crm_presupuesto;
do $$
begin
  if to_regclass('storage.objects') is null then return; end if;
  drop policy if exists conta_alta_papel_leer on storage.objects;
  if exists (select 1 from storage.objects where bucket_id = 'conta-identificacion') then
    raise notice 'ALTA vuelta atrás: el almacén conta-identificacion tiene ficheros y se queda (sin política). Se vacía con la API de storage.';
  else
    perform set_config('storage.allow_delete_query', 'true', true);
    delete from storage.buckets where id = 'conta-identificacion';
    perform set_config('storage.allow_delete_query', 'false', true);
  end if;
end $$;
drop function if exists public.conta_alta_enlace_nuevo(uuid);
drop function if exists public.conta_alta_cuota(uuid, boolean);
drop function if exists public.conta_alta_decidir(uuid, text, jsonb);
drop function if exists public.conta_alta_comprobar(uuid, text, text);
drop function if exists public.conta_alta_papel_visto(uuid);
drop function if exists public.conta_alta_de_cliente(uuid, uuid);
drop function if exists public._conta_alta_suya(uuid);
drop function if exists public.conta_alta_enviar(uuid, jsonb, text, boolean, text, text);
drop function if exists public.conta_alta_papel_quitar(uuid, uuid);
drop function if exists public.conta_alta_papel_subido(uuid, uuid, text, bigint);
drop function if exists public.conta_alta_papel_de(uuid, uuid);
drop function if exists public.conta_alta_papel_pedir(uuid, text, text, text, bigint);
drop function if exists public._conta_alta_viva(uuid);
drop function if exists public.conta_alta_entrar(text);
drop function if exists public.conta_alta_enlace_de(text);
drop function if exists public._conta_alta_al_presupuesto();
drop function if exists public._conta_alta_empezar(uuid);
drop function if exists public._conta_alta_cuota_poner(uuid);
drop function if exists public._conta_alta_tareas_seguir(uuid, boolean);
drop function if exists public._conta_alta_tareas(uuid);
drop function if exists public._conta_alta_lineas(uuid, date);
drop function if exists public._conta_alta_apuntar(uuid, text);
drop function if exists public._conta_alta_cuentas();
drop function if exists public._conta_alta_puedo(uuid);
drop table if exists public.conta_alta_papel;
drop table if exists public.conta_alta;
do $$ begin
  if to_regclass('public.conta_acceso_recurso') is not null then delete from public.conta_acceso_recurso where recurso ~ '^conta_alta($|_(papel|entrar|enviar|enlace_de|enlace_nuevo|de_cliente|comprobar|decidir|cuota)($|_))'; end if;
end $$;
-- La función de antes, tal como estaba (20261224T1100, EMB9).
create or replace function public.conta_crm_presupuesto_preparar_lineas(p_registro uuid, p_empresa uuid, p_concepto text, p_lineas jsonb, p_forma text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x jsonb; r jsonb; v_l jsonb := '[]'; v_total bigint; v_n text;
begin
  if jsonb_typeof(p_lineas) is distinct from 'array' or jsonb_array_length(p_lineas) not between 1 and 30 then raise exception 'Un presupuesto lleva de 1 a 30 líneas.' using errcode = '22023'; end if;
  for x in select y from jsonb_array_elements(p_lineas) y loop
    v_n := btrim(coalesce(x ->> 'nombre', ''));
    if length(v_n) not between 1 and 200 then raise exception 'A una línea le falta qué es.' using errcode = '22023'; end if;
    if length(coalesce(x ->> 'detalle', '')) > 500 then raise exception 'La explicación de «%» es demasiado larga.', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'cantidad', '') !~ '^[0-9]{1,4}(\.[0-9]{1,2})?$' or (x ->> 'cantidad')::numeric = 0 then raise exception 'Revisa la cantidad de «%».', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'precio_cent', '') !~ '^[0-9]{1,8}$' then raise exception 'Pon el precio de «%».', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'descuento', '0') !~ '^[0-9]{1,3}(\.[0-9]{1,2})?$' or coalesce(x ->> 'descuento', '0')::numeric > 100 then raise exception 'El descuento de «%» va de 0 a 100.', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'iva', '21') not in ('0', '4', '10', '21') then raise exception 'Revisa el IVA de «%».', v_n using errcode = '22023'; end if;
    if coalesce(x ->> 'periodo', 'vez') not in ('vez', 'mes', 'anio') then raise exception 'Di si «%» es al mes, al año o una vez.', v_n using errcode = '22023'; end if;
    v_l := v_l || jsonb_build_array(jsonb_build_object('nombre', v_n, 'detalle', nullif(btrim(coalesce(x ->> 'detalle', '')), ''), 'cantidad', (x ->> 'cantidad')::numeric, 'precio_cent', (x ->> 'precio_cent')::int,
             'con_iva', coalesce((x ->> 'con_iva')::boolean, false), 'iva', coalesce(x ->> 'iva', '21')::int, 'descuento', coalesce(x ->> 'descuento', '0')::numeric, 'periodo', coalesce(x ->> 'periodo', 'vez')));
  end loop;
  v_total := public._emb9_total(v_l);
  if v_total not between 50 and 10000000 then raise exception 'El total va de 0,50 € a 100.000 €.' using errcode = '22023'; end if;
  -- Quién puede, de qué ficha y con qué empresa lo mira ella.
  r := public.conta_crm_presupuesto_preparar(p_registro, p_empresa, p_concepto, v_total::int, p_forma);
  update public.conta_crm_presupuesto set lineas = v_l where id = (r ->> 'id')::uuid;
  return r || jsonb_build_object('importe_cent', v_total);
end $$;
