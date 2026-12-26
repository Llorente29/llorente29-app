-- scripts/conta/produccion/cuentas/lse1b-pantallas-por-empresa.sql
--
-- LSE1b · LO QUE CUENTA LA TANDA, antes y después. SOLO LEE. Persona a persona (regla 31): si cada una «trabaja en Folvy»,
-- con la función de antes y con la nueva tiene que dar lo mismo. La tanda no toca datos.
select 'trabaja en Folvy · ' || p.user_id as clave, public._acc_trabaja_en_folvy(p.user_id)::text as valor -- quieta: un alta de usuario, de local o de trabajador no pasa en los minutos del ensayo
  from (select distinct user_id from public.user_profiles where active) p
 order by 1;
