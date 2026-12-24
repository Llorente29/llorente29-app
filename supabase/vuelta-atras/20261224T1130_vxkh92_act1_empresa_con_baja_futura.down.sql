-- supabase/vuelta-atras/20261224T1130_vxkh92_act1_empresa_con_baja_futura.down.sql
-- ACT1 · la empresa del código 711, otra vez no activa, y sin el apunte de su activación.
update public.company set is_active = false
 where id = 'a4966052-1d1d-42f6-ba90-783d1ff68eed'
   and exists (select 1 from public.conta_empresa_activada x where x.company_id = 'a4966052-1d1d-42f6-ba90-783d1ff68eed' and x.activada_por is null);
delete from public.conta_empresa_activada where company_id = 'a4966052-1d1d-42f6-ba90-783d1ff68eed' and activada_por is null;
