// supabase/functions/_shared/cobro/datos.ts
//
// G05 · Tarea 3 (09/11/2026). DE LAS FILAS DE LA BASE AL CATÁLOGO Y LAS
// ASIGNACIONES del cálculo del precio (_shared/tarifa/precio.ts). Era del G04
// (src/modules/conta/gestoria/g04/modelo.ts) y pasa aquí sin cambiar nada,
// para que el recibo lo calcule el SERVIDOR con el mismo código que la
// pantalla: lo que se cobra no puede venir del navegador. Puro.
//
// Lo prueban, como antes, tests/unit/modules/conta/gestoria/g04/modelo.test.ts
// y modeloTarifa.test.ts.

import { claveDe, type Asignacion, type Catalogo, type FiscalDeCobro, type Forma, type Objetivo, type Precio, type Trabajador } from '../tarifa/precio.ts'

type Fila = Record<string, unknown>

/** Lo que hace falta leer de la base (las mismas filas que lee la pantalla de Clientes). */
export interface FilasDeLaTarifa {
  servicios: Fila[]
  precios: Fila[]
  asignaciones: Fila[]
  niveles: Fila[]
  paquetes: Fila[]
  lineasDePaquete: Fila[]
  ajustes: Fila[]
  /**
   * C0 · Lo fiscal del cobro (conta_fiscal_del_cobro / _conta_fiscal_del_cobro): { empresas, retienen,
   * servicios_sin_retencion }. Sin ello, el precio es lo que se cobra (como hasta el C0).
   */
  fiscal?: unknown
}

/** C0 · De lo que devuelve conta_fiscal_del_cobro a lo fiscal del cálculo. Null si no viene (o viene vacío). */
export function fiscalDe(x: unknown): FiscalDeCobro | null {
  if (!x || typeof x !== 'object') return null
  const f = x as Fila
  const lista = (v: unknown): Fila[] => (Array.isArray(v) ? (v as Fila[]) : [])
  const empresas = new Map(lista(f.empresas).map((e) => [String(e.company_id), {
    preciosConIva: e.precios_con_iva !== false, ivaPct: Number(e.iva_pct ?? 21), retienePorCliente: e.retiene_por_cliente === true,
  }]))
  if (!empresas.size) return null
  return {
    empresas,
    retencionDe: new Map(lista(f.retienen).map((r) => [String(r.party_id), Number(r.pct)])),
    serviciosSinRetencion: new Set((Array.isArray(f.servicios_sin_retencion) ? f.servicios_sin_retencion : []).map(String)),
  }
}

const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)
const cent = (v: unknown): number => Math.round(Number(v ?? 0) * 100)
const mesDe = (d: unknown): string => String(d ?? '').slice(0, 7)

function formaDe(p: Fila): Forma {
  const imp = cent(p.importe)
  const tramos = Array.isArray(p.tramos) ? (p.tramos as Fila[]).map((t) => ({ desde: Number(t.desde), hasta: t.hasta == null ? null : Number(t.hasta), importeCent: cent(t.importe), porUnidad: !!t.porUnidad })) : []
  switch (p.forma) {
    case 'por_trabajador': return { tipo: 'por_trabajador', importeCent: imp }
    case 'tramos': return { tipo: 'tramos', tramos }
    case 'tramo_y_por_trabajador': return { tipo: 'tramo_y_por_trabajador', tramos }
    default: return { tipo: 'fijo', periodo: p.periodo === 'anio' ? 'anio' : p.periodo === 'vez' ? 'vez' : 'mes', importeCent: imp }
  }
}

function objetivoDe(x: Fila): Objetivo | null {
  if (x.paquete_id) return { tipo: 'paquete', paqueteId: String(x.paquete_id) }
  if (x.nivel_id) return { tipo: 'nivel', servicioId: String(x.servicio_id), nivelId: String(x.nivel_id) }
  if (x.servicio_id) return { tipo: 'servicio', servicioId: String(x.servicio_id) }
  return null
}

const masMeses = (mes: string, n: number): string => {
  const x = Number(mes.slice(0, 4)) * 12 + Number(mes.slice(5, 7)) - 1 + n
  return `${Math.floor(x / 12)}-${String((x % 12) + 1).padStart(2, '0')}`
}

/** Un precio puesto a una cuota para unos meses (conta_linea_precio_mes); «hasta» null: en adelante. */
export interface PrecioDeMeses { id: string; desde: string; hasta: string | null; importeCent: number; motivo: string; por: string | null }

/** Los precios por meses de una cuota (la columna precios_mes de conta_consulta_asignacion), en orden. */
export function preciosDeMeses(a: Fila): PrecioDeMeses[] {
  return (Array.isArray(a.precios_mes) ? (a.precios_mes as Fila[]) : [])
    .map((m) => ({ id: String(m.id), desde: mesDe(m.desde), hasta: m.hasta ? mesDe(m.hasta) : null, importeCent: cent(m.importe), motivo: String(m.motivo ?? ''), por: str(m.por) }))
    .sort((x, y) => x.desde.localeCompare(y.desde))
}

/** Un precio sin los meses que tapan otros: los trozos que quedan (los precios por meses no se pisan entre sí). */
function sinEsosMeses(p: Precio, tapan: readonly PrecioDeMeses[]): Precio[] {
  const quedan: Precio[] = []
  let desde: string | null = p.desde
  for (const t of tapan) {
    if (desde === null || (t.hasta !== null && t.hasta < desde) || (p.hasta !== null && t.desde > p.hasta)) continue
    if (t.desde > desde) quedan.push({ ...p, id: `${p.id}@${desde}`, desde, hasta: masMeses(t.desde, -1) })
    desde = t.hasta === null ? null : masMeses(t.hasta, 1)
  }
  if (desde !== null && (p.hasta === null || desde <= p.hasta)) quedan.push({ ...p, id: `${p.id}@${desde}`, desde })
  return quedan
}

/**
 * El catálogo y lo que tiene cada cliente, para el cálculo. Las líneas de
 * trabajadores del mismo servicio se juntan en una asignación (sus
 * trabajadores). Una línea con su propio importe (importada así de GoCardless)
 * lleva su precio propio, solo para ella.
 */
export function catalogoYAsignaciones(d: FilasDeLaTarifa, o: { conSueltos?: boolean } = {}): { catalogo: Catalogo; asignaciones: Asignacion[] } {
  const servicios = d.servicios.map((s) => ({ id: String(s.id), empresaId: String(s.company_id), nombre: String(s.nombre) }))
  const precios: Precio[] = d.precios.map((p) => ({ id: String(p.id), empresaId: String(p.empresa_id), objetivo: objetivoDe(p)!, clienteId: str(p.cliente_id),
    forma: formaDe(p), desde: mesDe(p.desde), hasta: p.hasta ? mesDe(p.hasta) : null })).filter((p) => p.objetivo)
  const formaDelServicio = new Map(d.servicios.map((s) => [String(s.id), String(s.forma)]))
  const asignaciones: Asignacion[] = []
  const grupos = new Map<string, Asignacion>()
  for (const a of d.asignaciones) {
    // nº 71 · Un trabajo suelto «sumado al recibo»: su mes, con su concepto y su importe, una vez. Solo
    // para el recibo (conSueltos): la cuota al mes de la pantalla y de la pestaña no lo cuenta.
    if (a.tipo === 'suelto') {
      if (!o.conSueltos || a.importe_propio == null) continue
      const mes = mesDe(a.desde)
      const sid = `${String(a.servicio_id)}#${String(a.id)}`
      const empresaId = String(a.empresa_id)
      servicios.push({ id: sid, empresaId, nombre: str(a.detalle) ?? servicios.find((s) => s.id === String(a.servicio_id))?.nombre ?? 'Trabajo suelto' })
      precios.push({ id: `suelto:${String(a.id)}`, empresaId, objetivo: { tipo: 'servicio', servicioId: sid }, clienteId: String(a.cliente_id),
        forma: { tipo: 'fijo', periodo: 'vez', importeCent: cent(a.importe_propio) }, desde: mes, hasta: mes })
      asignaciones.push({ id: String(a.id), clienteId: String(a.cliente_id), empresaId, desde: mes, hasta: mes, altaEl: null, bajaEl: null, objetivo: { tipo: 'servicio', servicioId: sid } })
      continue
    }
    if (a.tipo !== 'cuota') continue
    const objetivo = objetivoDe(a)
    if (!objetivo) continue
    const base = { clienteId: String(a.cliente_id), empresaId: String(a.empresa_id), desde: mesDe(a.desde), hasta: a.hasta ? mesDe(a.hasta) : null,
      altaEl: str(a.alta_el), bajaEl: str(a.baja_el) }
    const deMeses = preciosDeMeses(a)
    if (a.importe_propio != null) {
      // Su precio, solo para ella: un objetivo propio con el nombre del servicio.
      const sid = `${String(a.servicio_id)}#${String(a.id)}`
      const nombre = servicios.find((s) => s.id === String(a.servicio_id))?.nombre ?? 'Servicio'
      servicios.push({ id: sid, empresaId: base.empresaId, nombre })
      const porTrabajador = formaDelServicio.get(String(a.servicio_id)) === 'por_empleado'
      const forma = (importeCent: number): Forma => (porTrabajador ? { tipo: 'por_trabajador', importeCent } : { tipo: 'fijo', periodo: a.periodo === 'anio' ? 'anio' : 'mes', importeCent })
      const propio: Precio = { id: `propio:${String(a.id)}`, empresaId: base.empresaId, objetivo: { tipo: 'servicio', servicioId: sid }, clienteId: base.clienteId,
        forma: forma(cent(a.importe_propio)), desde: base.desde, hasta: base.hasta }
      precios.push(...(deMeses.length ? [...sinEsosMeses(propio, deMeses), ...deMeses.map((m) => ({ ...propio, id: `mes:${m.id}`, forma: forma(m.importeCent), desde: m.desde, hasta: m.hasta }))] : [propio]))
      asignaciones.push({ id: String(a.id), ...base, objetivo: { tipo: 'servicio', servicioId: sid },
        ...(a.empleado_nombre ? { trabajadores: [{ nombre: String(a.empleado_nombre), desde: base.desde, hasta: base.hasta, altaEl: base.altaEl, bajaEl: base.bajaEl }] } : {}) })
      continue
    }
    if (deMeses.length && !a.empleado_nombre && objetivo.tipo !== 'paquete') {
      // Una cuota de la tarifa con un precio puesto para unos meses: esos meses, el suyo; los demás, el de la tarifa (o el especial
      // del cliente), copiado a un objetivo propio para que solo cambie esta cuota.
      const sid = `${objetivo.servicioId}#${String(a.id)}`
      const suyo: Objetivo = { tipo: 'servicio', servicioId: sid }
      const servicio = servicios.find((s) => s.id === objetivo.servicioId)?.nombre ?? 'Servicio'
      const nivel = objetivo.tipo === 'nivel' ? d.niveles.find((n) => String(n.id) === objetivo.nivelId)?.nombre : null
      servicios.push({ id: sid, empresaId: base.empresaId, nombre: nivel ? `${servicio} · ${String(nivel)}` : servicio })
      const clave = claveDe(objetivo)
      const deTarifa = precios.filter((p) => p.empresaId === base.empresaId && claveDe(p.objetivo) === clave && (p.clienteId === null || p.clienteId === base.clienteId))
        .map((p) => ({ ...p, id: `${p.id}#${String(a.id)}`, objetivo: suyo }))
      precios.push(...deTarifa.flatMap((p) => (p.clienteId === null ? [p] : sinEsosMeses(p, deMeses))),
        ...deMeses.map((m): Precio => ({ id: `mes:${m.id}`, empresaId: base.empresaId, objetivo: suyo, clienteId: base.clienteId, forma: { tipo: 'fijo', periodo: 'mes', importeCent: m.importeCent }, desde: m.desde, hasta: m.hasta })))
      asignaciones.push({ id: String(a.id), ...base, objetivo: suyo })
      continue
    }
    if (a.empleado_nombre) {
      const k = `${base.clienteId}|${base.empresaId}|${JSON.stringify(objetivo)}`
      const t: Trabajador = { nombre: String(a.empleado_nombre), desde: base.desde, hasta: base.hasta, altaEl: base.altaEl, bajaEl: base.bajaEl, lineaId: String(a.id).replace(/^linea:/, '') }
      const g = grupos.get(k)
      if (g) {
        g.trabajadores!.push(t)
        if (t.desde < g.desde) g.desde = t.desde
        if (g.hasta !== null && (t.hasta === null || t.hasta > g.hasta)) g.hasta = t.hasta
      } else {
        const nueva: Asignacion = { id: String(a.id), ...base, objetivo, trabajadores: [t] }
        grupos.set(k, nueva)
        asignaciones.push(nueva)
      }
      continue
    }
    asignaciones.push({ id: String(a.id), ...base, objetivo })
  }
  const ajustes = d.ajustes[0]
  const fiscal = fiscalDe(d.fiscal)
  return {
    catalogo: {
      servicios,
      niveles: d.niveles.map((n) => ({ id: String(n.id), servicioId: String(n.servicio_id), nombre: String(n.nombre), orden: Number(n.orden ?? 1), incluye: (n.incluye as string[]) ?? [], masElegido: !!n.mas_elegido })),
      paquetes: d.paquetes.map((p) => ({ id: String(p.id), empresaId: String(p.company_id), nombre: String(p.nombre), descripcion: str(p.descripcion),
        excesoPorTrabajadorCent: p.exceso_por_trabajador == null ? null : cent(p.exceso_por_trabajador),
        lineas: d.lineasDePaquete.filter((l) => l.paquete_id === p.id).map((l) => ({
          objetivo: (l.nivel_id ? { tipo: 'nivel', servicioId: String(l.servicio_id), nivelId: String(l.nivel_id) } : { tipo: 'servicio', servicioId: String(l.servicio_id) }) as Extract<Objetivo, { tipo: 'servicio' | 'nivel' }>,
          limiteTrabajadores: l.limite_trabajadores == null ? null : Number(l.limite_trabajadores) })) })),
      precios,
      ajustes: { mitadDeMes: ajustes?.mitad_de_mes === 'proporcional' ? 'proporcional' : 'mes_entero' },
      ...(fiscal ? { fiscal } : {}),
    },
    asignaciones,
  }
}
