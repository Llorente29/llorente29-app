// FD15 · Lo que registra el módulo Renta en la ficha del cliente (§4.12). La ficha no se toca: una línea en indice.ts.
import { lazy } from 'react'
import { registrarSeccion } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

registrarSeccion({ id: 'renta', titulo: 'Renta', modulo: 'renta', roles: ['renta', 'despacho'], orden: 66, aplica: () => true,
  resumen: () => 'De sus socios y administradores',
  Componente: lazy(() => import('@/modules/conta/renta/ficha/SeccionRenta')) })
