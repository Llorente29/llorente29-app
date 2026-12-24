-- supabase/migrations/20261224T2000_2vxxo8_com1_iva_al_gasto.sql
-- cambia: public.conta_estimacion_traer_erp10 · prueba: supabase/staging/sql/20261224_2vxxo8_com1_iva_al_gasto_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261224_2vxxo8_com1_iva_al_gasto_prueba.sql
-- cambia: public._conta_303_caja_docs · prueba: supabase/staging/sql/20261224_2vxxo8_com1_iva_al_gasto_prueba.sql
-- cambia: public.conta_impuesto_303_calcular · prueba: supabase/staging/sql/20261224_2vxxo8_com1_iva_al_gasto_prueba.sql
-- cambia: public._conta_390_lineas · prueba: supabase/staging/sql/20261224_2vxxo8_com1_iva_al_gasto_prueba.sql
-- cambia: public._conta_alta_bloque_freno · prueba: supabase/staging/sql/20261224_2vxxo8_com1_iva_al_gasto_prueba.sql
--
-- COM1 · LAS COMPRAS CUYO I.V.A. VA AL GASTO, COMO ERP10 (REGLA 1). El alta de autónomos leyó 245 compras de 7 empresas y no las metió. Medido en
-- ERP10 el 24/12 (sonda com1, solo recuentos): ERP10 reparte cada una en el grupo de su gasto (justo la base) y el 19 «IVA soportado» (justo sus
-- cuotas, con el recargo). Los grupos suman base + I.V.A., y el control del GRP1 (los grupos suman la base) las dejaba fuera.
-- Desde esta:
--   1. La lectura (erp10EstimacionTraer.ts) quita el 19 del reparto y lo manda aparte, «iva_gasto»; aquí se guarda junto al gasto (REQ3). El control
--      del GRP1 no cambia: lo que no cuadre al céntimo sigue sin entrar.
--   2. El 303 no deduce una compra cuyo I.V.A. va al gasto (o es gasto o se deduce). Si es autoliquidada (UE o inversión del sujeto pasivo), su
--      I.V.A. se declara igual, con 0 € deducidos. El 390, lo mismo.
--   3. El grupo 19 de gastos computa en la 02 del 130 y en la Renta (0205), como en ERP10: deducible en las 20 empresas medidas el 24/12. En el
--      catálogo de Sumied (AUT1) estaba al revés. Hoy solo lo usan facturas de 2018 a 2022 de tres empresas: sus 130 presentados no se tocan.
--   4. Un alta en bloque con compras sin entrar queda en fallo (traer_recibidas_fuera, erp10AltaCausa.ts). Es de los datos de ese cliente: no para
--      el lote. Y se puede volver a traer (conta_alta_bloque_repetir): solo repite las compras y lo que falte; lo que ya entró no se repite.
--
-- AÑADE: la columna iva_gasto a conta_estimacion_erp10_tipo (sin filas), public.conta_estimacion_iva_al_gasto_erp10(uuid),
-- public._conta_alta_bloque_repetir(uuid) y public.conta_alta_bloque_repetir(uuid).
-- CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido en producción el 24/12 (cada trozo, las veces que se dicen; si no, para) y
-- con respaldo (_respaldar_funcion): conta_estimacion_traer_erp10, conta_impuesto_303_apuntes, _conta_303_caja_docs, conta_impuesto_303_calcular,
-- _conta_390_lineas y _conta_alta_bloque_freno.
-- DATOS: una fila de un catálogo (conta_grupo_estimacion, gastos 19). Ni una factura, ni un impuesto. Nada en el camino del pedido.
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261224T2000_2vxxo8_com1_iva_al_gasto.down.sql

-- 1 · La columna ──────────────────────────────────────────────────────────────────────────────────────────────────────────────
alter table public.conta_estimacion_erp10_tipo add column if not exists iva_gasto numeric(14,2);
comment on column public.conta_estimacion_erp10_tipo.iva_gasto is
  'COM1 · La parte de gasto que es el I.V.A. (y el recargo) de la recibida: ERP10 la lleva en el grupo 19. No se deduce en el 303. null = no lo lleva.';

-- 2 · Lo que lee la pantalla de los libros ────────────────────────────────────────────────────────────────────────────────────
-- Por documento de Sumied traído de ERP10 (va con conta_estimacion_gasto_erp10). Solo de una empresa de la cuenta de quien mira.
create or replace function public.conta_estimacion_iva_al_gasto_erp10(p_company uuid)
returns table (documento_id uuid, iva_gasto numeric)
language sql stable security definer set search_path = public as $$
  select x.documento_id, k.iva_gasto
    from public.company c
    join public.conta_estimacion_erp10 x on x.account_id = c.account_id and x.company_id = c.id and x.tipo = 'recibida'
    join public.conta_estimacion_erp10_tipo k on k.account_id = x.account_id and k.company_id = x.company_id and k.ejercicio = x.ejercicio
                                             and k.actividad = x.actividad and k.numero = x.numero
   where c.id = p_company and public.belongs_to_account(c.account_id)
     and k.iva_gasto is not null
$$;
revoke all on function public.conta_estimacion_iva_al_gasto_erp10(uuid) from public, anon;
grant execute on function public.conta_estimacion_iva_al_gasto_erp10(uuid) to authenticated, service_role;

-- 3 · Las funciones que cambian ───────────────────────────────────────────────────────────────────────────────────────────────
create or replace function pg_temp.com1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; v_veces int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'COM1: no está %.', p_firma; end if;
  if strpos(v_def, 'COM1') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_veces := p_cambios[i][3]::int;
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> v_veces then
      raise exception 'COM1: % no es la medida («%» sale % veces, y eran %): no se toca.', p_firma, p_cambios[i][1], v_n, v_veces;
    end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261224T2000_2vxxo8_com1_iva_al_gasto');
  execute v_def;
end $$;

-- 3a · Traer de ERP10: el I.V.A. que va al gasto, junto al gasto (también de las ya traídas, al volver a traer).
select pg_temp.com1_cambiar('public.conta_estimacion_traer_erp10(uuid,jsonb,jsonb,jsonb,boolean,text)', array[
  array['criterio_caja /* CAJ1 */)', 'criterio_caja /* CAJ1 */, iva_gasto /* COM1 */)', '1'],
  array['coalesce((r->>''criterio_caja'')::boolean, false))',
        'coalesce((r->>''criterio_caja'')::boolean, false), case when (r->>''iva_gasto'') ~ ''^-?[0-9]{1,11}(\.[0-9]{1,2})?$'' then (r->>''iva_gasto'')::numeric end)', '1'],
  array['criterio_caja = excluded.criterio_caja, medido_en', 'criterio_caja = excluded.criterio_caja, iva_gasto = excluded.iva_gasto, medido_en', '1'],
  array['public.conta_estimacion_erp10_tipo.criterio_caja)', 'public.conta_estimacion_erp10_tipo.criterio_caja, public.conta_estimacion_erp10_tipo.iva_gasto)', '1'],
  array['excluded.prorrata, excluded.criterio_caja);', 'excluded.prorrata, excluded.criterio_caja, excluded.iva_gasto);', '1']
]);

-- 3b · Los apuntes del 303: deducible 0, con su motivo. conta_impuesto_303_cajas ya deja fuera la recibida con I.V.A. y deducible 0 (D07), y la
-- autoliquidada va a sus cuatro casillas: lo devengado entero y lo deducible, 0.
select pg_temp.com1_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['limit 1), false) as recargo_eq,' || chr(10),
        'limit 1), false) as recargo_eq,' || chr(10) ||
        '                        -- COM1 · ERP10 lleva su I.V.A. al gasto (grupo 19): no se deduce.' || chr(10) ||
        '                        coalesce((select k.iva_gasto is not null from public.conta_estimacion_erp10 x' || chr(10) ||
        '                                    join public.conta_estimacion_erp10_tipo k on k.company_id = x.company_id and k.ejercicio = x.ejercicio' || chr(10) ||
        '                                                                             and k.actividad = x.actividad and k.numero = x.numero' || chr(10) ||
        '                                   where x.account_id = si.account_id and x.company_id = si.company_id and x.tipo = ''recibida''' || chr(10) ||
        '                                     and x.documento_id = si.id order by x.ejercicio desc, x.numero limit 1), false) as iva_gasto,' || chr(10), '1'],
  array['case when coalesce(si.id = any (v_caja), false) then 0 when pp.pct', 'case when coalesce(si.id = any (v_caja), false) or tp.iva_gasto then 0 when pp.pct', '1'],
  array['when tp.recargo_eq then ''recargo_equivalencia'' when', 'when tp.recargo_eq then ''recargo_equivalencia'' when tp.iva_gasto then ''iva_al_gasto'' when', '1'],
  array['case when v_pp is null or tp.recargo_eq then null', 'case when v_pp is null or tp.recargo_eq or tp.iva_gasto then null', '1']
]);

-- 3c · El criterio de caja: tampoco es suya una que no se deduce (como la de recargo).
select pg_temp.com1_cambiar('public._conta_303_caja_docs(uuid)', array[
  array['(array_agg(k.recargo_eq order by', '(array_agg(k.recargo_eq or k.iva_gasto is not null /* COM1 */ order by', '1']
]);
select pg_temp.com1_cambiar('public.conta_impuesto_303_calcular(uuid,integer,text)', array[
  array['not coalesce(k.recargo_eq, false)', 'not coalesce(k.recargo_eq or k.iva_gasto is not null /* COM1 */, false)', '1']
]);

-- 3d · El 390 deduce lo mismo que el 303: 0 en la autoliquidada que lleva su I.V.A. al gasto.
select pg_temp.com1_cambiar('public._conta_390_lineas(uuid,integer,jsonb,boolean,jsonb)', array[
  array['in (''prorrata'', ''deducible_propio'')', 'in (''prorrata'', ''deducible_propio'', ''iva_al_gasto'' /* COM1 */)', '1']
]);

-- 3e · El freno del lote: una compra que no entra es de los datos de ese cliente, no un fallo del sistema.
select pg_temp.com1_cambiar('public._conta_alta_bloque_freno(uuid)', array[
  array['public._conta_alta_bloque_clase(i.causa) = ''fallo''', 'public._conta_alta_bloque_clase(i.causa) = ''fallo'' and i.causa <> ''traer_recibidas_fuera'' /* COM1 */', '1']
]);

-- 3f · Volver a traer las compras de un alta que no quedó completa (o de una en prueba). Solo pone el ítem otra vez en la cola: lo hace la misma
-- función del alta, que se salta lo ya hecho. La factura que ya está en Sumied no entra dos veces (conta_estimacion_traer_erp10).
create or replace function public._conta_alta_bloque_repetir(p_item uuid) returns public.conta_alta_bloque_item
language plpgsql security definer set search_path = public as $$
declare v_it public.conta_alta_bloque_item; v_b public.conta_alta_bloque;
begin
  select b.* into v_b from public.conta_alta_bloque b join public.conta_alta_bloque_item i on i.lote_id = b.id where i.id = p_item for update of b;
  if not found then raise exception 'Ese ítem no existe.' using errcode = '22023'; end if;
  select * into v_it from public.conta_alta_bloque_item where id = p_item for update;
  if v_it.estado not in ('fallo', 'en_prueba') or v_it.company_id is null then
    raise exception 'Solo se vuelve a traer un alta con su empresa creada, en fallo o en prueba (el código % está %).', v_it.codigo, v_it.estado using errcode = '55006';
  end if;
  if v_b.estado not in ('esperando', 'en_marcha', 'acabado') then
    raise exception 'El lote está %: antes hay que seguirlo.', v_b.estado using errcode = '55006';
  end if;
  if exists (select 1 from public.conta_alta_bloque b where b.account_id = v_b.account_id and b.id <> v_b.id and b.estado in ('esperando', 'en_marcha', 'frenado')) then
    raise exception 'Hay otro lote de altas abierto: cuando acabe, vuelve a traer este.' using errcode = '55006';
  end if;
  if exists (select 1 from public.conta_alta_bloque_item i where i.account_id = v_it.account_id and i.codigo = v_it.codigo and i.id <> v_it.id and i.estado in ('pendiente', 'en_curso')) then
    raise exception 'El código % ya está en la cola.', v_it.codigo using errcode = '55006';
  end if;
  update public.conta_alta_bloque_item
     set estado = 'pendiente', pasos = jsonb_set(pasos, '{recibidas}', '{"ok": false, "n": 0}'), intentos = 0, reservado_desde = null, siguiente_intento = null,
         causa = null, causa_texto = null, cuadre_id = null, cuadre_estado = null, cuadre_diferencias = null, actualizado_en = now()
   where id = p_item returning * into v_it;
  update public.conta_alta_bloque set estado = 'en_marcha', acabado_en = null where id = v_b.id and estado = 'acabado';
  return v_it;
end $$;
revoke all on function public._conta_alta_bloque_repetir(uuid) from public, anon, authenticated, service_role;

create or replace function public.conta_alta_bloque_repetir(p_item uuid) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_it public.conta_alta_bloque_item; v_nombre text; v_texto text;
begin
  select * into v_it from public.conta_alta_bloque_item where id = p_item;
  if not found then raise exception 'Ese ítem no existe.' using errcode = '22023'; end if;
  v_nombre := public._conta_alta_bloque_admin(v_it.account_id);
  v_it := public._conta_alta_bloque_repetir(p_item);
  v_texto := format('Volver a traer las compras del código %s.', v_it.codigo);
  insert into public.conta_alta_bloque_ok (lote_id, que, por, por_nombre, texto) values (v_it.lote_id, 'seguir', auth.uid(), v_nombre, v_texto);
  return jsonb_build_object('item_id', p_item, 'texto', format('El código %s vuelve a la cola: se traen sus compras de ERP10 en las próximas horas de alta. Lo que ya está en Sumied no se repite.', v_it.codigo));
end $$;
revoke all on function public.conta_alta_bloque_repetir(uuid) from public, anon;
grant execute on function public.conta_alta_bloque_repetir(uuid) to authenticated, service_role;

-- 4 · El catálogo: el 19 de gastos computa en la 02, como en ERP10 ───────────────────────────────────────────────────────────
update public.conta_grupo_estimacion set casilla_130 = '02', no_computa = false
 where tipo = 'gastos' and codigo = '19' and (casilla_130 is distinct from '02' or no_computa);

do $$ begin
  if (select count(*) from public.conta_grupo_estimacion where tipo = 'gastos' and codigo = '19' and casilla_130 = '02' and not no_computa) <> 1 then
    raise exception 'COM1: el grupo 19 de gastos no ha quedado en la 02.';
  end if;
end $$;
