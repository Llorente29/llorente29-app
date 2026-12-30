-- supabase/vuelta-atras/20261230T1840_nqf35m_gasto_comun_del_despacho.down.sql
--
-- Vuelta atrás de la 20261230T1840: el gasto del despacho deja de ser común en esa ficha. Lo ya apuntado se queda.
update public.supplier set default_common = false where id = '16a82fdd-1e97-4dc9-98ca-c0407aa1b42b' and account_id = '51ad1792-6629-4ef7-833a-b57b09a86710';
