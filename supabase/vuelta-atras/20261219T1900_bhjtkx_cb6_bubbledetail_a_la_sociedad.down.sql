-- supabase/vuelta-atras/20261219T1900_bhjtkx_cb6_bubbledetail_a_la_sociedad.down.sql
--
-- CB6 · Vuelta atrás de la tanda 1: las 15 cuotas vuelven a la ficha del administrador, los 10 precios fijados vuelven a seguir la tarifa
-- y se borra el «paga por» que guardó la tanda. Solo toca esas 15 líneas (por su id) y solo si siguen donde la tanda las dejó.
-- (Las notas de cargo preparadas sin número que la función descartó se rehacen al volver a preparar el cobro.)
set local lock_timeout = '20s';
update public.conta_linea set party_id = 'f15f44e5-264b-40af-8403-eda8e178dd62', updated_at = now(), updated_by_name = 'Sumied · CB6 (vuelta atrás)'
 where party_id = '61a5152c-224c-41e5-931e-b6583a734dcf' and id in (
    '0dd53dce-5036-4c08-a23d-e3acdfd7f0a1',
    '14f78455-3066-4b66-b0e2-41b4e50ba095',
    '2a41895d-cb7c-4366-939e-267b51aa216a',
    '7f9930ae-cb2c-4892-af71-17c564fcc202',
    '868d8825-d73b-4c86-b0a5-7ed6d61fb4c2',
    '9a417c19-73e5-4aaf-abe6-9a4037eec292',
    '9dbffb34-da3e-43bc-a3a0-c303ec8df4c3',
    '9fcc58c7-e043-43ed-86e5-c17c1ee00db4',
    'b0fd8d85-dd87-46bc-a108-569d6fd26944',
    'bb0fd4be-b6c0-4e74-b50e-3d6a44733970',
    'c56ca12a-ea8c-4909-8659-298aff6e948b',
    'cecc37f5-4992-45e5-93bb-5a6a1e6bdd3b',
    'd96d7390-b491-4002-8aeb-08c2944a7407',
    'eb2b8f65-206c-4f26-843e-4aa43fe3639b',
    'fd628e3a-63c7-47c0-9208-0ae76b1b0300');
update public.conta_linea set importe_propio = null, updated_at = now(), updated_by_name = 'Sumied · CB6 (vuelta atrás)'
 where party_id = 'f15f44e5-264b-40af-8403-eda8e178dd62' and importe_propio is not null and id in (
    '14f78455-3066-4b66-b0e2-41b4e50ba095',
    '2a41895d-cb7c-4366-939e-267b51aa216a',
    '7f9930ae-cb2c-4892-af71-17c564fcc202',
    '9a417c19-73e5-4aaf-abe6-9a4037eec292',
    '9dbffb34-da3e-43bc-a3a0-c303ec8df4c3',
    '9fcc58c7-e043-43ed-86e5-c17c1ee00db4',
    'c56ca12a-ea8c-4909-8659-298aff6e948b',
    'd96d7390-b491-4002-8aeb-08c2944a7407',
    'eb2b8f65-206c-4f26-843e-4aa43fe3639b',
    'fd628e3a-63c7-47c0-9208-0ae76b1b0300');
delete from public.conta_cobro_paga_por
 where company_id = 'dc43e21d-2992-4eb3-a378-c867f86d6644' and party_id = 'f15f44e5-264b-40af-8403-eda8e178dd62'
   and paga_party_id = '61a5152c-224c-41e5-931e-b6583a734dcf' and tipo = 'pasadas';
