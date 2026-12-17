-- supabase/vuelta-atras/20261217T0920_02yr8f_c7a_embudo_cobros.down.sql
--
-- Vuelta atrás de la 0920 (C7a): fuera los disparadores que mueven las tarjetas, el candado de la tarjeta, las funciones
-- y el ajuste por empresa. Lo que nació con la 0920 se borra (tarjetas de nota, sus tareas del devuelto y el objeto
-- «Cobro» con su embudo y pasos): sin la 0920 no lo mueve nadie. Ninguna nota, cargo, aviso ni suspensión se toca.

drop trigger if exists conta_recibo_crm_cobros on public.conta_recibo;
drop trigger if exists conta_recibo_evento_crm_cobros on public.conta_recibo_evento;
drop trigger if exists conta_recobro_aviso_crm_cobros on public.conta_recobro_aviso;
drop trigger if exists conta_cliente_suspension_crm_cobros on public.conta_cliente_suspension;
drop trigger if exists conta_crm_registro_cobros_guarda on public.conta_crm_registro;

-- Como conta_crm_purgar: el historial de esas tarjetas se va con ellas.
select set_config('conta_crm.purga', 'si', true);
delete from public.conta_crm_tarea t
 where 'cobro_devuelto' = any (t.etiquetas)
   and exists (select 1 from public.conta_crm_registro r where r.id = t.registro_id and r.externo_crm = 'sumied_cobros');
delete from public.conta_crm_registro where externo_crm = 'sumied_cobros';
delete from public.conta_crm_objeto o
 where o.clave = 'cobro' and o.modulo = 'cobros'
   and not exists (select 1 from public.conta_crm_registro r where r.objeto_id = o.id);
select set_config('conta_crm.purga', '', true);

drop index if exists public.conta_crm_registro_cobro_nota_key;
drop function if exists public.conta_crm_cobro_ajuste_guardar(uuid, jsonb);
drop function if exists public.conta_crm_cobro_ajuste_leer(uuid);
drop function if exists public._conta_crm_cobro_guarda();
drop function if exists public._conta_crm_cobro_t_suspension();
drop function if exists public._conta_crm_cobro_t_aviso();
drop function if exists public._conta_crm_cobro_cliente(uuid, uuid);
drop function if exists public._conta_crm_cobro_t_evento();
drop function if exists public._conta_crm_cobro_t_recibo();
drop function if exists public._conta_crm_cobro_sincronizar_seguro(uuid);
drop function if exists public._conta_crm_cobro_sincronizar(uuid);
drop function if exists public._conta_crm_cobro_vence(int);
drop function if exists public._conta_crm_cobro_paso(uuid);
drop function if exists public._conta_crm_cobros_preparar(uuid);
drop function if exists public._conta_crm_cobros_pasos();
drop table if exists public.conta_crm_cobro_ajuste;
