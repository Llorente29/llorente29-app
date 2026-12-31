// FIC1 · Lo que Notificaciones registra en la ficha del cliente: sus cartas de Hacienda, la Seguridad Social y demás organismos.
import { lazy } from 'react'
import { registrarSeccion } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

registrarSeccion({ id: 'notificaciones', titulo: 'Notificaciones', modulo: 'despacho', roles: ['despacho', 'fiscal', 'laboral'], orden: 66, aplica: () => true,
  resumen: () => 'Las cartas de Hacienda, la Seguridad Social y otros organismos a este cliente',
  Componente: lazy(() => import('@/modules/conta/notificaciones/ficha/SeccionNotificaciones')) })
