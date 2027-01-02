// CRM27 · F1 · Lo que registra el NÚCLEO (y lo contratado/cobrado, hasta que Cobros tenga su carpeta): sus 5 secciones y
// las 6 cifras del diseño. Trabajadores y Próximo plazo no se registran hasta F4 y F5.
import { recibosDevueltos } from '@/modules/conta/crm/clientes/ficha/loQueDebe'
import { lazy } from 'react'
import SeccionActividad from '@/modules/conta/crm/clientes/ficha/secciones/SeccionActividad'
import { euros } from '@/modules/conta/lib/formato'
import { cobradoPorMes } from '@/modules/conta/crm/clientes/ficha/modeloCobros'
import { estadoCobros } from '@/modules/conta/crm/clientes/ficha/modeloContratado'
import { contratadoDeCtx } from '@/modules/conta/crm/clientes/ficha/v4/contratadoFicha'
import { eurV4 } from '@/modules/conta/crm/clientes/ficha/v4/modeloContratadoV4'
import { haceCuanto } from '@/modules/conta/crm/clientes/ficha/modelo'
import { esTramite, fraseTramites, tramitesDe } from '@/modules/conta/crm/clientes/ficha/modeloTramites'
import { registrarCifra, registrarSeccion } from '@/modules/conta/crm/clientes/ficha/secciones/registro'

registrarSeccion({ id: 'datos', titulo: 'Datos', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'cobros', 'renta', 'despacho', 'comercial'], orden: 10, aplica: () => true,
  resumen: () => 'Pulsa un dato para cambiarlo',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionDatos')) })
registrarSeccion({ id: 'contratado', titulo: 'Contratado', modulo: 'cobros', roles: ['cobros', 'comercial'], orden: 20, aplica: () => true,
  // V2 (19/12) · La misma cifra que «Al mes» de la cabecera y que la sección (contratadoDeCtx, regla 30): ya no las cuotas.
  cuenta: (c) => contratadoDeCtx(c)?.servicios.length || null,
  resumen: (c) => { const k = contratadoDeCtx(c); return k?.alMesCent != null ? `${eurV4(k.alMesCent)}/mes · ${k.origen === 'nota' ? 'según la nota de cargo' : 'según contrato'}` : 'No tiene nada contratado' },
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionContratado')) })
registrarSeccion({ id: 'cobros', titulo: 'Cobros y facturas', modulo: 'cobros', roles: ['cobros'], orden: 30, aplica: () => true,
  // Datos reales (19/12) · Y sus cobros de los 12 meses (los recibos de «Lo que paga»).
  cuenta: (c) => (c.paga.data ? c.paga.data.cobros.length || null : null),
  resumen: (c) => { const e = estadoCobros(c.paga.data ?? null); return e ? `${e.texto} · ${c.paga.data!.cobros.length} ${c.paga.data!.cobros.length === 1 ? 'recibo' : 'recibos'} en 12 meses` : 'Cargos, recibos y cobrado por mes' },
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionCobros')) })
registrarSeccion({ id: 'tramites', titulo: 'Trámites', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'renta', 'despacho'], orden: 70, aplica: () => true,
  cuenta: (c) => c.datos.registros.filter(esTramite).length || null,
  resumen: (c) => fraseTramites(c.tramites?.lista ?? tramitesDe(c.datos.registros, [], [], c.ahora), c.ahora) ?? 'Procesos del cliente en Bitrix24 · solo lectura',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionTramites')) })
registrarSeccion({ id: 'personas', titulo: 'Personas y empresas', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'cobros', 'renta', 'despacho', 'comercial'], orden: 80, aplica: () => true,
  cuenta: (c) => c.datos.fuentes.filter((f) => !f.borrado_externo_at).length || null,
  resumen: () => 'Socios, administradores, grupo y contactos',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionPersonas')) })
registrarSeccion({ id: 'documentos', titulo: 'Documentos', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'renta', 'despacho'], orden: 90, aplica: () => true,
  resumen: () => 'Los documentos del cliente',
  Componente: lazy(() => import('@/modules/conta/crm/clientes/ficha/secciones/SeccionDocumentos')) })
registrarSeccion({ id: 'actividad', titulo: 'Actividad', modulo: 'nucleo', roles: ['fiscal', 'laboral', 'cobros', 'renta', 'despacho', 'comercial'], orden: 100, aplica: () => true,
  // D5 · La pestaña con su cuenta, como la maqueta.
  // Revisión 2 (20/12, regla 30) · Cuenta la lista que se pinta (ctx.momentos, useMomentosActividad): con facturas y notas de
  // cargo, sin los cambios técnicos. Sin ella (antes de leerla), la cuenta de la base.
  cuenta: (c) => (c.momentos ? c.momentos.length : c.datos.actividadTotal + c.datos.notas.length) || null,
  resumen: (c) => { const n = c.momentos ? c.momentos.length : c.datos.actividadTotal + c.datos.notas.length; return `${n.toLocaleString('es-ES')} ${n === 1 ? 'momento' : 'momentos'} · notas, llamadas, correos, WhatsApp y tareas` },
  // Ficha v4 · PR 2: Actividad es la primera pantalla, sin perezoso. Un lazy suspende al menos una vez aunque su código ya
  // esté bajado, y React retrasa la salida tras el «Cargando…»: ~150 ms más hasta la línea de tiempo (fichaMedir, regla 31).
  Componente: SeccionActividad })

// NC1 · «Paga al mes» y «Próximo cobro» salen de la NOTA DE CARGO, no de las suscripciones antiguas de GoCardless (que se
// pausan a partir del 4/01): pinchadas, abren su panel lateral (PanelNota.tsx), con la ficha detrás.
registrarCifra({ id: 'paga', etiqueta: 'Paga al mes', orden: 10,
  leer: (c) => {
    const n = c.nota
    if (!n?.data) return n?.isError ? { valor: 'No se ha podido leer', sub: (n.error as Error).message, vacio: true } : { valor: '…', sub: 'Cargando la nota de cargo' }
    return n.data.cifraPaga
  } })
registrarCifra({ id: 'proximo_cobro', etiqueta: 'Próximo cobro', orden: 20,
  leer: (c) => {
    const n = c.nota
    if (!n?.data) return n?.isError ? { valor: 'No se ha podido leer', sub: (n.error as Error).message, vacio: true } : { valor: '…', sub: 'Cargando la nota de cargo' }
    return n.data.cifraProximo ?? { valor: 'Sin nota de cargo', sub: 'No le cobra ninguna empresa del despacho', vacio: true }
  } })
registrarCifra({ id: 'debe', etiqueta: 'Debe', orden: 30, irA: 'cobros',
  leer: (c) => {
    const m = c.paga.data
    if (!m) return c.paga.isLoading ? { valor: '…', sub: 'Cargando' } : { valor: 'Sin cobros con el despacho', sub: '', vacio: true }
    const debe = m.fila.debeCent / 100
    const barras = cobradoPorMes(m.cobros, 8).map((x) => ({ alto: x.devuelto > 0 ? 1 : x.cobrado > 0 ? 1 : 0.3, tono: (x.devuelto > 0 ? 'mal' : x.cobrado > 0 ? 'bien' : 'neutro') as 'mal' | 'bien' | 'neutro' }))
    return { valor: euros(debe), tono: debe > 0 ? 'mal' : undefined, sub: recibosDevueltos(m).length ? `${recibosDevueltos(m).length} ${recibosDevueltos(m).length === 1 ? 'recibo devuelto' : 'recibos devueltos'}` : debe > 0 ? 'Deuda anterior' : 'Nada pendiente', barras }
  } })
// Trabajadores (F4/Laboral) y Próximo plazo (F5/Obligaciones) NO se registran hasta que exista su módulo (§4.2): la rejilla
// toma 4 columnas y el hueco no se rellena con un «—». Cada módulo registrará la suya con registrarCifra.
registrarCifra({ id: 'contacto', etiqueta: 'Último contacto', orden: 60, irA: 'actividad',
  leer: (c) => { const h = haceCuanto(c.ultimoContacto, c.ahora); return h ? { valor: h, sub: 'correo o WhatsApp' } : { valor: 'Sin conversaciones', sub: '', vacio: true } } })

