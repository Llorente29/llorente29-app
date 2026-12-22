-- supabase/vuelta-atras/20261219T1903_bhjtkx_cb6_tipo_por_nif.down.sql
--
-- CB6 · Vuelta atrás de la tanda 4: las nueve fichas vuelven a no tener «tipo de cliente» dicho (la tanda solo lo puso donde no había).
set local lock_timeout = '20s';
update public.customer_fiscal set entity_kind = null
 where entity_kind = 'company' and party_id in (
    '063eaa18-299a-4c29-838b-87adb3ea1e89', '1e6a3ead-2c36-4b91-ba89-e818162746fc', '4f38c8eb-113c-4093-aacf-ca24e4a45870', '513d75dd-6155-4c92-b480-170f45e6153b',
    '57a6d000-01c5-48bf-814b-1793d15dbb66', '59b3766b-c3fb-4c35-b434-ae9dd6903603', '6ec6a03e-593c-45e6-9feb-0d1ab34b6a22', '954e9328-b6d7-4a28-ba10-4e06d6b20e82',
    '61a5152c-224c-41e5-931e-b6583a734dcf');
