-- supabase/migrations/20261226T0900_5mwsfb_permiso_trimestre_pasado.sql
-- cambia: public.conta_erp10_traida_libros_reservar · prueba: supabase/staging/sql/20261226_5mwsfb_permiso_trimestre_pasado_prueba.sql
-- cambia: public.conta_erp10_traida_libros_meter · prueba: supabase/staging/sql/20261226_5mwsfb_permiso_trimestre_pasado_prueba.sql
-- cambia: public.conta_erp10_traida_libros_acabar · prueba: supabase/staging/sql/20261226_5mwsfb_permiso_trimestre_pasado_prueba.sql
-- cambia: public._conta_traida_libros_mal_casado · prueba: supabase/staging/sql/20261226_5mwsfb_permiso_trimestre_pasado_prueba.sql
-- cambia: public.conta_impuesto_303_apuntes · prueba: supabase/staging/sql/20261226_5mwsfb_permiso_trimestre_pasado_prueba.sql
--
-- PER1 · COPIAR EN SUMIED LO QUE ERP10 YA TIENE DE UN TRIMESTRE PASADO. La traída sola (TLA1) no mira 2025 ni mete nada de un trimestre con el plazo
-- pasado, y así debe seguir. Pero el alta de algunos autónomos dejó emitidas sin meter (las anuladas a 0 € y las del suplido que no computa, DIF10), y
-- la única forma de traerlas era entrar en cada empresa y pulsar «Traer de ERP10». Desde esta:
--   1. public.conta_erp10_traida_libros_permiso dice qué libros de qué trimestre de qué empresa se pueden copiar (por defecto, solo las emitidas), por
--      quién, por qué y hasta cuándo (caduca solo).
--      Con él, la traída sola mira ese ejercicio y mete lo que falte de ESE trimestre y ESE libro, con la misma función del botón y los mismos frenos
--      contra lo repetido. Si Sumied tiene presentado su 303 o su 111/115, o el 130/131 de ese trimestre o de uno posterior del año (acumulan), no
--      entra ni con permiso.
--   2. ERP10 solo se lee. Nada sale de Sumied: es copiar aquí lo que allí ya está.
--   3. ALT8e · El 303 de Sumied lleva las recibidas 8 y 11 de ERP10 (bien de inversión intracomunitario, y con inversión del sujeto pasivo) como la 3 y
--      la 7. Son seis, todas de 2025; hasta ahora iban por el país del proveedor. El resultado del 303 no cambia: solo la casilla. En producción el
--      26/12: las seis llevan cuota, su total es la base y tienen ficha de bien de inversión.
--
-- AÑADE la tabla (vacía) y public._conta_traida_libros_permiso(uuid,date,text). CAMBIA en caliente, misma firma (regla 2), por sustitución de texto medido en
-- producción el 26/12 y con respaldo (_respaldar_funcion), las cinco de arriba. Ninguna factura ni impuesto se mueve aquí. Nada en el camino del pedido.
-- Se puede pasar dos veces. Vuelta atrás: supabase/vuelta-atras/20261226T0900_5mwsfb_permiso_trimestre_pasado.down.sql

create table if not exists public.conta_erp10_traida_libros_permiso (
  company_id uuid not null references public.company(id) on delete cascade,
  account_id uuid not null references public.accounts(id) on delete cascade,
  ejercicio int not null check (ejercicio between 2020 and 2100),
  trimestre int not null check (trimestre between 1 and 4),
  tipos text[] not null default array['emitida'] check (cardinality(tipos) > 0 and tipos <@ array['emitida', 'recibida', 'otro_ingreso', 'otro_gasto']),
  quien_nombre text not null, motivo text not null,
  creado_en timestamptz not null default now(),
  hasta timestamptz not null default now() + interval '10 days',
  primary key (company_id, ejercicio, trimestre)
);
comment on table public.conta_erp10_traida_libros_permiso is 'PER1 · Trimestres pasados de un autónomo que la traída sola de ERP10 puede copiar en Sumied. Caduca en «hasta». ERP10 solo se lee.';
alter table public.conta_erp10_traida_libros_permiso enable row level security;
revoke all on public.conta_erp10_traida_libros_permiso from public, anon, authenticated;

-- ¿Se puede copiar un documento de ese libro y ese día? Con permiso vivo, y sin nada presentado en Sumied a lo que afecte.
create or replace function public._conta_traida_libros_permiso(p_company uuid, p_fecha date, p_tipo text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.conta_erp10_traida_libros_permiso x where x.company_id = p_company and x.hasta > now()
                    and x.ejercicio = extract(year from p_fecha)::int and x.trimestre = extract(quarter from p_fecha)::int and p_tipo = any (x.tipos))
     and public.conta_iva_presentado(p_company, p_fecha) is null
     and public._conta_retenciones_presentado(p_company, p_fecha) is null
     and not exists (select 1 from public.conta_modelo_fraccionado m where m.company_id = p_company and m.modelo in ('130', '131') and m.estado = 'presentado'
                        and m.ejercicio = extract(year from p_fecha)::int and m.trimestre >= extract(quarter from p_fecha)::int)
$$;
revoke all on function public._conta_traida_libros_permiso(uuid, date, text) from public, anon, authenticated, service_role;

create or replace function pg_temp.per1_cambiar(p_firma text, p_cambios text[][]) returns void language plpgsql as $$
declare v_def text; v_n int; i int;
begin
  v_def := pg_get_functiondef(to_regprocedure(p_firma));
  if v_def is null then raise exception 'PER1: no está %.', p_firma; end if;
  if strpos(v_def, '/* PER1 */') > 0 then return; end if;   -- ya pasó
  for i in 1 .. array_length(p_cambios, 1) loop
    v_n := (length(v_def) - length(replace(v_def, p_cambios[i][1], ''))) / length(p_cambios[i][1]);
    if v_n <> 1 then raise exception 'PER1: % no es la medida («%» sale % veces, y era 1): no se toca.', p_firma, p_cambios[i][1], v_n; end if;
    v_def := replace(v_def, p_cambios[i][1], p_cambios[i][2]);
  end loop;
  perform public._respaldar_funcion(p_firma, '20261226T0900_5mwsfb_permiso_trimestre_pasado');
  execute v_def;
end $$;

-- La reserva dice a la función qué trimestres pasados mirar.
select pg_temp.per1_cambiar('public.conta_erp10_traida_libros_reservar()', array[
  array['''firmas'', v.firmas,', '''firmas'', v.firmas, ''permisos'', (select coalesce(jsonb_agg(jsonb_build_object(''ejercicio'', x.ejercicio, ''trimestre'', x.trimestre, ''tipos'', x.tipos) order by x.ejercicio, x.trimestre), ''[]''::jsonb) from public.conta_erp10_traida_libros_permiso x where x.company_id = v_c and x.hasta > now()) /* PER1 */,']
]);
-- Lo de un trimestre con permiso no se aparta por el plazo ni por el año; lo demás se comprueba igual.
select pg_temp.per1_cambiar('public.conta_erp10_traida_libros_meter(uuid,text,jsonb,jsonb,text[])', array[
  array['coalesce(public._conta_traida_libros_presentado(p_company, v_doc.fecha),', 'coalesce(case when not public._conta_traida_libros_permiso(p_company, v_doc.fecha, v_tipo) /* PER1 */ then public._conta_traida_libros_presentado(p_company, v_doc.fecha) end,']
]);
select pg_temp.per1_cambiar('public._conta_traida_libros_mal_casado(uuid,text,date,uuid)', array[
  array['v_motivo := public._conta_traida_libros_presentado(p_company, v_fecha);', 'v_motivo := case when not public._conta_traida_libros_permiso(p_company, v_fecha, split_part(p_clave, ''|'', 1)) /* PER1 */ then public._conta_traida_libros_presentado(p_company, v_fecha) end;']
]);
-- Lo que espera de un ejercicio que ya no se mira se aparta, salvo con permiso.
select pg_temp.per1_cambiar('public.conta_erp10_traida_libros_acabar(uuid,text,text[],text[],jsonb,boolean,jsonb)', array[
  array['split_part(d.clave, ''|'', 2)::int < public._conta_traida_libros_desde();', 'split_part(d.clave, ''|'', 2)::int < public._conta_traida_libros_desde() and not public._conta_traida_libros_permiso(p_company, d.fecha, d.tipo) /* PER1 */;']
]);
-- ALT8e · La casilla de la 8 y la 11.
select pg_temp.per1_cambiar('public.conta_impuesto_303_apuntes(uuid,integer,text)', array[
  array['(coalesce(tp.tipo_propio, -1) in (3, 5, 7)', '(coalesce(tp.tipo_propio, -1) in (3, 5, 7, 8, 11) /* PER1 */'],
  array['case when tp.tipo_propio in (3, 5) then true when tp.tipo_propio = 7 then false end', 'case when tp.tipo_propio in (3, 5, 8) then true when tp.tipo_propio in (7, 11) then false end']
]);
