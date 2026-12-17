// FD12a · Lo que registra Obligaciones (§4.9): su sección, solo lectura, con lo próximo que vence. La rejilla y el ciclo, FD12b.
import { lazy } from 'react'
import { registrarSeccion } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

registrarSeccion({ id: 'obligaciones', titulo: 'Obligaciones', modulo: 'fiscal', roles: ['fiscal', 'renta', 'despacho'], orden: 65, aplica: () => true,
  resumen: () => 'Modelos que presenta y lo próximo que vence · solo lectura',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionObligaciones')) })
