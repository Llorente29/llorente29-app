// Sumied (21/12) · Lo que registra Contabilidad en la ficha del cliente, que es la del CRM (Julio, 21/12: una sola ficha).
// La ficha no se toca: una línea en secciones/indice.ts. Su pestaña, en v4/modeloV4.ts.
import { lazy } from 'react'
import { registrarSeccion } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

registrarSeccion({ id: 'contabilidad', titulo: 'Contabilidad', modulo: 'fiscal', roles: ['fiscal', 'despacho'], orden: 64, aplica: () => true,
  resumen: () => 'Lo hecho por Sumied, lo que espera tu sí, bancos, deudas e impuesto',
  Componente: lazy(() => import('@/modules/conta/fichaCliente/SeccionContabilidad')) })
