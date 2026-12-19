-- supabase/vuelta-atras/20261219T1530_5umk9g_sem_sin_sociedades_b.down.sql
-- SEM parte B · vuelta atrás: la función vuelve a la de la 1500 (respaldo) y se reabren SOLO las filas que esta parte quitó: las sociedades
-- cuya ficha es de otra cuenta (las que la 1500 ya quitó, de la cuenta del despacho, se quedan como estaban).
select public._restaurar_funcion('public.conta_semaforo_desde_lista(uuid)', '20261219T1530_5umk9g_sem_sin_sociedades_b');
update public.conta_semaforo_autonomo s set quitado_en = null, quitado_motivo = null
 where s.quitado_motivo = 'no_es_autonomo' and s.tipo_contabilidad is null and s.lectura is null
   and exists (select 1 from public.conta_despacho_empresa d join public.company c on c.id = d.company_id
                where d.account_id = s.account_id and d.codigo = s.codigo and c.entity_kind = 'company' and c.account_id <> s.account_id);
