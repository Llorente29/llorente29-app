-- supabase/vuelta-atras/20261214T2246_act1_quitar_la_722_mal_creada.down.sql
--
-- ACT1 · La vuelta atrás de la 2246: la 722 «Gestoria» mal creada, otra vez en la ficha de la autónoma, con sus mismos datos
-- (medidos en producción el 14/12, solo lectura: CNAE 2025 sin código, sin régimen de I.V.A., quien la creó). Solo si la
-- empresa existe y la actividad no está.
insert into public.company_activity (id, account_id, company_id, kind, iae_code, cnae_version, cnae_code, description, started_on, ended_on, is_main, created_at, created_by, erp10_number)
select '717ea5fd-0428-4cc2-9b0f-b06bc6a0529a', c.account_id, c.id, 'business', '2_722', '2025', null, 'Gestoria', null, date '2026-11-06', false,
       timestamptz '2026-11-06 13:43:44.808228+00', (select id from auth.users where id = '54b95764-479c-4233-aea4-a819c9b1fdea'), null
  from public.company c
 where c.id = 'dc43e21d-2992-4eb3-a378-c867f86d6644'
   and not exists (select 1 from public.company_activity where id = '717ea5fd-0428-4cc2-9b0f-b06bc6a0529a');
