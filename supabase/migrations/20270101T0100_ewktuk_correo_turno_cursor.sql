-- 1/01/2027 · Correo del CRM (conta-crm-correo-gmail): un buzón sin historyId releía los mismos 200 correos cada 5 minutos (~12 s de base) porque,
-- con más de 200 en 30 días, nunca guardaba dónde se había quedado; y dos ejecuciones a la vez sobre el mismo buzón se pisaban al apuntar (un 500 a los ~2 s).
-- SOLO AÑADE: tres columnas nulas en conta_crm_canal_buzon y dos funciones que solo llama el servidor. No cambia ninguna fila ni ninguna función que existe.
--   · sincro_cursor: el segundo (época) hasta el que está leído el correo, mientras un buzón sin historyId se pone al día de 200 en 200.
--   · sincro_hasta: el historyId de la primera vuelta de esa puesta al día: con él se acaba (así entra también lo que llega durante la puesta al día).
--   · sincro_turno_hasta: el turno del buzón. Lo toma una ejecución (conta_crm_canal_buzon_turno) y caduca solo si esa ejecución se cae.
-- La edge function conta-crm-correo-gmail que las usa se publica al fusionar; esta base se aplica antes.
-- Vuelta atrás: supabase/vuelta-atras/20270101T0100_ewktuk_correo_turno_cursor.down.sql

set local lock_timeout = '10s';

alter table public.conta_crm_canal_buzon add column if not exists sincro_cursor bigint;
alter table public.conta_crm_canal_buzon add column if not exists sincro_hasta text;
alter table public.conta_crm_canal_buzon add column if not exists sincro_turno_hasta timestamptz;
comment on column public.conta_crm_canal_buzon.sincro_cursor is
  '1/01/2027 · Mientras el buzón se pone al día sin historyId: el segundo (época) del último correo leído. Se borra al terminar, cuando se guarda el historyId.';
comment on column public.conta_crm_canal_buzon.sincro_hasta is
  '1/01/2027 · Mientras el buzón se pone al día sin historyId: el historyId de Gmail de la PRIMERA vuelta. Al terminar pasa a history_id y se borra.';
comment on column public.conta_crm_canal_buzon.sincro_turno_hasta is
  '1/01/2027 · El turno de lectura del buzón: una ejecución lo toma hasta esa hora y lo suelta al acabar; si se cae, caduca solo.';

-- Toma el turno de un buzón. Devuelve su marca (la hora hasta la que es suyo) o null si otra ejecución lo tiene y aún no ha caducado.
create or replace function public.conta_crm_canal_buzon_turno(p_buzon uuid, p_segundos integer)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare v_marca timestamptz;
begin
  update public.conta_crm_canal_buzon
     set sincro_turno_hasta = clock_timestamp() + make_interval(secs => greatest(coalesce(p_segundos, 60), 10))
   where id = p_buzon and (sincro_turno_hasta is null or sincro_turno_hasta < clock_timestamp())
  returning sincro_turno_hasta into v_marca;
  return v_marca;
end $$;

-- Suelta el turno, solo si sigue siendo el de esa marca (si caducó y lo tomó otra ejecución, no se lo quita).
create or replace function public.conta_crm_canal_buzon_soltar(p_buzon uuid, p_marca timestamptz)
returns void language sql security definer set search_path = public as $$
  update public.conta_crm_canal_buzon set sincro_turno_hasta = null where id = p_buzon and sincro_turno_hasta = p_marca
$$;

revoke all on function public.conta_crm_canal_buzon_turno(uuid, integer) from public, anon, authenticated;
revoke all on function public.conta_crm_canal_buzon_soltar(uuid, timestamptz) from public, anon, authenticated;
grant execute on function public.conta_crm_canal_buzon_turno(uuid, integer) to service_role;
grant execute on function public.conta_crm_canal_buzon_soltar(uuid, timestamptz) to service_role;
comment on function public.conta_crm_canal_buzon_turno(uuid, integer) is '1/01/2027 · Turno de lectura de un buzón de correo: solo el servidor; caduca solo.';
comment on function public.conta_crm_canal_buzon_soltar(uuid, timestamptz) is '1/01/2027 · Suelta el turno de lectura de un buzón de correo: solo el servidor.';
