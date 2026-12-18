// FD12a/b · Lo que registra Obligaciones (§4.9): su sección, con la rejilla por modelo y periodo y su ciclo (FD12b).
import { lazy } from 'react'
import { registrarSeccion } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

registrarSeccion({ id: 'obligaciones', titulo: 'Obligaciones', modulo: 'fiscal', roles: ['fiscal', 'renta', 'despacho'], orden: 65, aplica: () => true,
  resumen: () => 'Calendario por modelo y periodo, con su estado y su plazo',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionObligaciones')) })
