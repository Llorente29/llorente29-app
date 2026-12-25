-- supabase/vuelta-atras/20261225T2000_ohtu1m_espj3_sin_usuario.down.sql
-- sin prueba con datos: solo devuelve cuatro funciones a como estaban, del respaldo; la ensaya la tanda, que la pasa entera en cada ensayo.
-- Vuelta atrás de ESPJ3. Se niega si hay una copia en marcha con alguien sin usuario: lo suyo volvería a firmarse como «Sumied».
do $$ begin
  if exists (select 1 from public.conta_crm_tarea_espejo e, unnest(e.gente) g where e.encendido and public._conta_crm_usuario_de_bitrix(e.account_id, g) is null) then
    raise exception 'ESPJ3 vuelta atrás: hay una copia en marcha con alguien sin usuario en Sumied. Se para antes desde su ficha.';
  end if;
end $$;
select public._restaurar_funcion('public.conta_crm_tarea_espejo_crear(uuid,text[])', '20261225T2000_ohtu1m');
select public._restaurar_funcion('public.conta_crm_tarea_espejo_leer(uuid)', '20261225T2000_ohtu1m');
select public._restaurar_funcion('public.conta_crm_tarea_espejo_aplicar(uuid,jsonb)', '20261225T2000_ohtu1m');
select public._restaurar_funcion('public._conta_crm_persona_nombre(uuid,uuid)', '20261225T2000_ohtu1m');
drop function if exists public._conta_crm_bitrix_nombre(uuid, text);
