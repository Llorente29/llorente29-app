-- LAB3i · La lectura de nóminas de Cegid cede el paso a la entrada de sociedades: con las dos a la vez, Cegid falla.
-- La espera ya existía para la lectura de trabajadores (_lab_nominas_cegid_ocupado, 20261228T1600); aquí se añade la de sociedades. Se mira antes de
-- cada empresa, así que lo que esté en marcha acaba la suya y para. Sigue sola cuando las sociedades terminan. No toca ninguna fila ni ningún ajuste.
-- cambia: _lab_nominas_cegid_ocupado · prueba: supabase/staging/sql/20261228_4y92tj_nominas_cegid_ceden_prueba.sql
set local lock_timeout = '10s';
do $$ begin
  if to_regprocedure('public._lab_nominas_cegid_ocupado()') is null then raise exception 'LAB3i necesita antes LAB3h.'; end if;
end $$;
select public._respaldar_funcion('public._lab_nominas_cegid_ocupado()', '20261228T1800');

-- Hay sociedad entrando, o su turno de noche (desde las 19:00 de Madrid, con cinco minutos de margen, hasta las 2:45) y alguna a la que le toca ya.
-- Las que están frenadas no cuentan: no van a entrar y dejarían las nóminas paradas. Las mismas condiciones que conta_alta_sociedad_despertar.
create or replace function public._lab_nominas_cegid_sociedades(p_ahora timestamptz default now()) returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v_hora time := (p_ahora at time zone 'Europe/Madrid')::time;
begin
  if to_regclass('public.conta_alta_sociedad') is null then return false; end if;
  if exists (select 1 from public.conta_alta_sociedad where estado = 'en_curso' and reservada_en > p_ahora - interval '5 minutes') then return true; end if;
  if v_hora >= '02:45' and v_hora < '18:55' then return false; end if;
  return exists (select 1 from public.conta_alta_sociedad s
                  where (s.estado = 'en_curso' or (s.estado = 'pendiente' and (s.siguiente_intento is null or s.siguiente_intento <= p_ahora + interval '10 minutes')))
                    and public._conta_alta_sociedad_frenada(s.account_id) is null and public.cuenta_puede_salir(s.account_id));
end $$;

create or replace function public._lab_nominas_cegid_ocupado() returns boolean
language plpgsql stable security definer set search_path = public as $$
declare v boolean;
begin
  if public._lab_nominas_cegid_sociedades() then return true; end if;
  if to_regclass('public.lab_cegid_vuelta') is null then return false; end if;
  execute 'select exists (select 1 from public.lab_cegid_vuelta where turno_en > now() - interval ''4 minutes'')' into v;
  return v;
end $$;

revoke all on function public._lab_nominas_cegid_sociedades(timestamptz), public._lab_nominas_cegid_ocupado() from public, anon, authenticated;
grant execute on function public._lab_nominas_cegid_sociedades(timestamptz), public._lab_nominas_cegid_ocupado() to service_role;
