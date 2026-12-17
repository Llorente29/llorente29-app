// CRM27 · F1 · Lo que registra el NÚCLEO (y lo contratado/cobrado, hasta que Cobros tenga su carpeta): sus 5 secciones y
// las 6 cifras del diseño. Trabajadores y Próximo plazo no se registran hasta F4 y F5.
import { lazy } from 'react'
import { euros } from '@/modules/conta/lib/formato'
import { cobradoPorMes, diaCorto } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { estadoCobros, resumenContratado } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { haceCuanto } from '@/modules/conta/crm/clientes/ficha/modelo'
import { esTramite, fraseTramites, tramitesDe } from '@/modules/conta/crm/clientes/ficha/modeloTramites'
import { registrarCifra, registrarSeccion } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

registrarSeccion({ id: 'datos', titulo: 'Datos', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'cobros', 'renta', 'despacho', 'comercial'], orden: 10, aplica: () => true,
  resumen: () => 'Pulsa un dato para cambiarlo',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionDatos')) })
registrarSeccion({ id: 'contratado', titulo: 'Contratado', modulo: 'cobros', roles: ['cobros', 'comercial'], orden: 20, aplica: () => true,
  cuenta: (c) => c.resumen?.activas || null,
  resumen: (c) => resumenContratado(c.cobros) ?? 'No tiene cuotas',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionContratado')) })
registrarSeccion({ id: 'cobros', titulo: 'Cobros y facturas', modulo: 'cobros', roles: ['cobros'], orden: 30, aplica: () => true,
  resumen: (c) => { const e = estadoCobros(c.paga.data ?? null); return e ? `${e.texto} · ${c.paga.data!.cobros.length} ${c.paga.data!.cobros.length === 1 ? 'recibo' : 'recibos'} en 12 meses` : 'Cargos, recibos y cobrado por mes' },
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionCobros')) })
registrarSeccion({ id: 'tramites', titulo: 'Trámites', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'renta', 'despacho'], orden: 70, aplica: () => true,
  cuenta: (c) => c.datos.registros.filter(esTramite).length || null,
  resumen: (c) => fraseTramites(tramitesDe(c.datos.registros, [], [], c.ahora), c.ahora) ?? 'Procesos del cliente en Bitrix24 · solo lectura',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionTramites')) })
registrarSeccion({ id: 'personas', titulo: 'Personas y empresas', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'cobros', 'renta', 'despacho', 'comercial'], orden: 80, aplica: () => true,
  cuenta: (c) => c.datos.fuentes.filter((f) => !f.borrado_externo_at).length || null,
  resumen: () => 'Relaciones y fichas de Bitrix24',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionPersonas')) })
registrarSeccion({ id: 'documentos', titulo: 'Documentos', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'renta', 'despacho'], orden: 90, aplica: () => true,
  resumen: () => 'Los documentos del cliente',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionDocumentos')) })
registrarSeccion({ id: 'actividad', titulo: 'Actividad', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'cobros', 'renta', 'despacho', 'comercial'], orden: 100, aplica: () => true,
  resumen: (c) => { const n = c.datos.actividadTotal + c.datos.notas.length; return `${n.toLocaleString('es-ES')} ${n === 1 ? 'momento' : 'momentos'} · notas, llamadas, correos, WhatsApp y tareas` },
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionActividad')) })

registrarCifra({ id: 'paga', etiqueta: 'Paga al mes', orden: 10, irA: 'contratado',
  leer: (c) => (c.resumen?.pagaAlMes != null ? { valor: euros(c.resumen.pagaAlMes), tono: 'bien', sub: `${c.resumen.activas} ${c.resumen.activas === 1 ? 'suscripción' : 'suscripciones'} · IVA incl.` } : { valor: 'Sin cobro activo', sub: '', vacio: true }) })
registrarCifra({ id: 'proximo_cobro', etiqueta: 'Próximo cobro', orden: 20, irA: 'cobros',
  leer: (c) => {
    const p = c.resumen?.proximo
    if (!p) return { valor: 'Nada programado', sub: '', vacio: true }
    return { valor: `${diaCorto(p.fecha)} · ${euros(p.importe)}`, sub: p.siguiente ? `y ${euros(p.siguiente.importe)} el ${diaCorto(p.siguiente.fecha)}` : `${p.cuantos} ${p.cuantos === 1 ? 'cargo' : 'cargos'} ese día` }
  } })
registrarCifra({ id: 'debe', etiqueta: 'Debe', orden: 30, irA: 'cobros',
  leer: (c) => {
    const m = c.paga.data
    if (!m) return c.paga.isLoading ? { valor: '…', sub: 'Cargando' } : { valor: 'Sin cobros con el despacho', sub: '', vacio: true }
    const debe = m.fila.debeCent / 100
    const barras = cobradoPorMes(m.cobros, 8).map((x) => ({ alto: x.devuelto > 0 ? 1 : x.cobrado > 0 ? 1 : 0.3, tono: (x.devuelto > 0 ? 'mal' : x.cobrado > 0 ? 'bien' : 'neutro') as 'mal' | 'bien' | 'neutro' }))
    return { valor: euros(debe), tono: debe > 0 ? 'mal' : undefined, sub: m.fila.devueltos.length ? `${m.fila.devueltos.length} ${m.fila.devueltos.length === 1 ? 'recibo devuelto' : 'recibos devueltos'}` : 'Nada pendiente', barras }
  } })
// Trabajadores (F4/Laboral) y Próximo plazo (F5/Obligaciones) NO se registran hasta que exista su módulo (§4.2): la rejilla
// toma 4 columnas y el hueco no se rellena con un «—». Cada módulo registrará la suya con registrarCifra.
registrarCifra({ id: 'contacto', etiqueta: 'Último contacto', orden: 60, irA: 'actividad',
  leer: (c) => { const h = haceCuanto(c.ultimoContacto, c.ahora); return h ? { valor: h, sub: 'correo o WhatsApp' } : { valor: 'Sin conversaciones', sub: '', vacio: true } } })

