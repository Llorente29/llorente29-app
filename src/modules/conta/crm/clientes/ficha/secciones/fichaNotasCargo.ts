// C7b · La sección «Notas de cargo» se apunta en el registro de la ficha (no se toca SeccionCobros ni fichaNucleo).
import { lazy } from 'react'
import { registrarSeccion } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

registrarSeccion({ id: 'notas_cargo', titulo: 'Notas de cargo', modulo: 'cobros', roles: ['cobros'], orden: 35, aplica: () => true,
  // Datos reales (19/12) · La pestaña Cobros cuenta sus notas de cargo (las canceladas no): antes no contaba nada.
  cuenta: (c) => (c.nota?.data ? c.nota.data.notas.filter((n) => n.estado !== 'cancelado').length || null : null),
  resumen: () => 'Cada nota con su cargo, su estado y su factura',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionNotasCargo')) })
