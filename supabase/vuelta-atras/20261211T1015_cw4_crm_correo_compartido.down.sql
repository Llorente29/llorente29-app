-- supabase/vuelta-atras/20261211T1015_cw4_crm_correo_compartido.down.sql
--
-- CW4 · La vuelta atrás del correo configurable: deja el correo como lo dejó la CW2 (un buzón por persona). Quita los
-- buzones compartidos (y sus permisos del Vault), las reglas, las columnas y funciones nuevas, devuelve el «uno por
-- persona» y las cuatro funciones cambiadas a su texto de la CW2. Los correos ya guardados se quedan (sin su buzón).
-- PARA si hay un buzón compartido conectado con correos guardados: eso es trabajo de alguien; primero se desconecta.

do $$ begin
  if exists (select 1 from public.conta_crm_canal_buzon b where b.compartido is true and b.estado = 'conectada'
              and exists (select 1 from public.conta_crm_canal_mensaje m where m.buzon_id = b.id)) then
    raise exception 'VUELTA ATRÁS CW4: hay buzones compartidos conectados con correos guardados. Desconéctalos antes.';
  end if;
end $$;

delete from vault.secrets s using public.conta_crm_canal_buzon b
 where b.compartido is true and s.name = 'crm_correo:' || b.id::text || ':renovacion';
delete from public.conta_crm_canal_buzon where compartido is true;

drop function if exists public.conta_crm_canal_reglas(uuid);
drop function if exists public.conta_crm_canal_regla_borrar(uuid);
drop function if exists public.conta_crm_canal_regla_guardar(uuid, text, text);
drop function if exists public.conta_crm_canal_buzon_ajustar(uuid, text);
drop function if exists public._conta_crm_canal_puede_buzon(public.conta_crm_canal_buzon);
drop function if exists public.conta_crm_canal_es_admin(uuid, uuid);
drop table if exists public.conta_crm_canal_correo_regla;

alter table public.conta_crm_canal_mensaje drop column if exists nuestra;
drop index if exists public.conta_crm_canal_buzon_compartido;
drop index if exists public.conta_crm_canal_buzon_personal;
alter table public.conta_crm_canal_buzon drop constraint if exists conta_crm_canal_buzon_desconocidos_check;
alter table public.conta_crm_canal_buzon drop column if exists desconocidos;
alter table public.conta_crm_canal_buzon drop column if exists compartido;
alter table public.conta_crm_canal_buzon add constraint conta_crm_canal_buzon_account_id_user_id_key unique (account_id, user_id);
comment on table public.conta_crm_canal_buzon is
  'CW2 · El Gmail de cada persona conectado al CRM (leer y enviar). El permiso, en el Vault (crm_correo:<id>:renovacion).';

-- Las cuatro de la CW2, como eran: del respaldo que guardó la 1015.
select public._restaurar_funcion('public.conta_crm_canal_buzon_conectado(uuid,text,text)', '20261211T1015_cw4_crm_correo_compartido');
select public._restaurar_funcion('public.conta_crm_canal_correo_apuntar(uuid,jsonb)', '20261211T1015_cw4_crm_correo_compartido');
select public._restaurar_funcion('public._conta_crm_mandar_correo(uuid,text,text)', '20261211T1015_cw4_crm_correo_compartido');
select public._restaurar_funcion('public.conta_crm_canal_correo_por_enviar(int)', '20261211T1015_cw4_crm_correo_compartido');
