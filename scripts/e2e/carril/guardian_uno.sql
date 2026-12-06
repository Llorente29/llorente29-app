-- scripts/e2e/carril/guardian_uno.sql — el guardián de UN carril concreto (:uno).
-- Lo corre carril.sh en segundo plano: al cogerlo (coger, tras ver en
-- e2e_carril.dueno que está libre) y al rehacerlo si se cae su conexión
-- (vigilar). No espera: si el cerrojo (4203, :uno) lo tiene otro, dice
-- «carril 0» y carril.sh no lo usa. Mientras viva esta conexión, las e2e de las
-- ramas sin e2e_carril.dueno ven el carril cogido.
-- Supavisor no pasa el application_name: se pone aquí, para saber de quién es.
set application_name = :'quien';
set statement_timeout = 0;
select 'pid ' || pg_backend_pid();
select 'carril ' || case when pg_try_advisory_lock(4203, :'uno'::int) then :'uno'::int else 0 end;
-- Y aquí se queda: carril.sh le añade latido.sql, tramos de 20 s durante
-- dos horas. A tramos y no de un tirón porque, con el pooler de Supabase, si
-- el cliente muere la consulta en marcha SIGUE en el servidor (medido el 16/10:
-- un pg_sleep(7200) huérfano con los cerrojos cogidos); con tramos, como mucho
-- uno.
