// FD15 · Lo que registra Despacho/Certificados en la ficha del cliente (§4.13). La ficha no se toca: una línea en indice.ts.
import { lazy } from 'react'
import { registrarSeccion } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

registrarSeccion({ id: 'certificados', titulo: 'Certificados y notificaciones', modulo: 'despacho', roles: ['despacho', 'fiscal'], orden: 67, aplica: () => true,
  resumen: () => 'Si el despacho puede actuar por el cliente y si se vigilan sus buzones',
  Componente: lazy(() => import('@/modules/conta/certificados/ficha/SeccionCertificados')) })
