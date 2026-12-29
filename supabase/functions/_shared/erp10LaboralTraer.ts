// supabase/functions/_shared/erp10LaboralTraer.ts
//
// LAB3f · LOS TRABAJADORES DE UNA EMPRESA POR LA CONEXIÓN CON EL LABORAL DE CEGID, SOLO LEYENDO (erp10Laboral.ts).
// Llena las mismas columnas que un listado: de aquí salen filas para lab_listado_cargar, y ninguna regla nueva.
//   · Una fila por persona, con su contrato en vigor, y aparte una por contrato: el en vigor y los que ya acabaron (su historial).
//     Los que aún no han empezado y los que están en vigor a la vez que otro no se traen, y se dice.
//   · Lo que Cegid trae vacío o a CERO no se manda: va en «vacio», para enseñarlo. Un 0 de Cegid no es un dato. Lo demás que
//     hay que saber de una persona va en «avisos», y lo que impide saber si está de alta, en «aparta»: no entra sin que alguien lo diga.
//   · Las claves sin confirmar (sexo, nacionalidad, parcialidad) se guardan en columnas sin asignar: no pasan a la ficha.
//   · El número de contrato tampoco se asigna: Sumied numera los suyos 1, 2…, y sin él la base casa los contratos por su fecha y
//     avisa si ya hay otro abierto, en vez de abrir un segundo.
//   · Cada persona, con su última nómina de Cegid al lado, para comparar el sueldo y el IRPF.
//   · Si Cegid no da la lista entera o falla una ficha, se para con su motivo: nunca media empresa como si fuera toda.
// Sin dependencias de Deno. Lo prueba tests/unit/modules/conta/laboral/erp10LaboralTraer.test.ts.

import { fechaErp10 } from './erp10Empresas.ts'
import { codigoDiezNom, FalloDiezNom, rutaEmpleadosLite, type ClienteDiezNom } from './erp10Laboral.ts'

type Fila = Record<string, unknown>

/** Las columnas del lote y qué dato es cada una (los de _lab_listado_datos). Sin dato: se guarda y se enseña, no se escribe en la ficha. */
export const COLUMNAS_CONEXION = [
  ['Empresa', 'empresa_codigo'], ['Empresa · Nombre', ''], ['NIF de la empresa', 'empresa_nif'],
  ['Código', 'trabajador_codigo'], ['NIF', 'nif'], ['Nombre', 'nombre'], ['Primer apellido', 'apellido1'], ['Segundo apellido', 'apellido2'],
  ['Nacimiento', 'nacimiento'], ['Nacionalidad', 'nacionalidad'], ['Nivel formativo', 'nivel_formativo'],
  ['Afiliación', 'naf'], ['IBAN', 'iban'], ['Móvil', 'movil'], ['Teléfono', 'telefono'], ['Correo', 'email'],
  ['Domicilio', 'domicilio'], ['Código postal', 'cp'], ['Población', 'poblacion'], ['Provincia', 'provincia'],
  ['Alta', 'alta'], ['Baja', 'baja'], ['Antigüedad', 'antiguedad'],
  ['Número de contrato en Cegid', ''], ['Contrato', 'contrato_codigo'], ['Inicio del contrato', 'contrato_alta'], ['Final del contrato', 'contrato_baja'],
  ['Parcialidad', 'coef_parcial'], ['Grupo de cotización', 'grupo_cotizacion'], ['Ocupación', 'ocupacion'], ['Categoría', 'categoria'],
  ['Convenio', 'convenio'], ['Puesto', 'puesto'], ['Centro', 'centro'], ['Cuenta de cotización', 'cuenta_cotizacion'],
  ['Sexo', 'sexo'], ['IRPF del contrato (%)', ''], ['Sueldo del contrato', ''], ['Última nómina', ''], ['Vacío o a cero en Cegid', ''], ['Avisos', ''],
] as const
/** Las columnas de la hoja «contratos» del mismo lote: el contrato en vigor y los anteriores. */
export const COLUMNAS_CONTRATOS = [
  ['Empresa', 'empresa_codigo'], ['Código', 'trabajador_codigo'], ['NIF', 'nif'], ['Número de contrato', 'contrato_numero'], ['Contrato', 'contrato_codigo'],
  ['Inicio del contrato', 'contrato_alta'], ['Final del contrato', 'contrato_baja'], ['Antigüedad', 'antiguedad'], ['Grupo de cotización', 'grupo_cotizacion'],
  ['Ocupación', 'ocupacion'], ['Categoría', 'categoria'], ['Convenio', 'convenio'], ['Puesto', 'puesto'], ['Centro', 'centro'], ['Cuenta de cotización', 'cuenta_cotizacion'],
] as const
export type DatosContrato = Partial<Record<(typeof COLUMNAS_CONTRATOS)[number][0], string>>
export type ColumnaConexion = (typeof COLUMNAS_CONEXION)[number][0]
export type DatosConexion = Partial<Record<ColumnaConexion, string>>

export interface FilaConexion {
  codigo: number; datos: DatosConexion
  /** El contrato en vigor (o el último) y los que ya acabaron, del más nuevo al más antiguo. Vacío si no se sabe cuándo empezó. */
  contratos: DatosContrato[]
  /** Lo que Cegid trae vacío o a cero. */
  vacio: string[]
  avisos: string[]
  /** Por qué no se sabe si está de alta; null si se sabe. */
  aparta: string | null
}
/** La última nómina del contrato (la mensual, no la liquidación). */
export interface NominaCegid { anio: number; mes: number; devengado: number; liquido: number; irpf: number }
export interface ConceptoSueldo { codigo: number | null; nombre: string; importe: number; modalidad: number | null }

/** Las claves de nivel formativo que tiene la ficha de Sumied (laboral/ficha/campos.ts). Otra no se guarda, y se dice cuál era. */
const NIVELES = new Set(['11', '12', '22', '23', '32', '33', '51', '55', '60', '61', '80'])

const lista = (v: unknown): Fila[] =>
  (Array.isArray(v) ? v.flat(3) : [v]).filter((f): f is Fila => !!f && typeof f === 'object' && !Array.isArray(f))
/** Un texto con algo dentro. Vacío, o solo ceros y separadores: nada. */
const txt = (v: unknown): string => {
  const t = typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : ''
  return /^[0\s.,/-]*$/.test(t) ? '' : t
}
/** Un entero mayor que cero. */
const ent = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*\d+\s*$/.test(v) ? Number(v) : NaN
  return Number.isInteger(n) && n > 0 ? n : null
}
const dec = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && /^\s*-?\d+([.,]\d+)?\s*$/.test(v) ? Number(v.replace(',', '.')) : NaN
  return Number.isFinite(n) ? n : null
}

const dia = (iso: string) => iso.split('-').reverse().join('/')

/** ¿Sigue de alta? Una baja que no se entiende, o anterior al alta (¿un reingreso?), no da de baja a nadie: se aparta y se pregunta. */
export function situacion(f: Fila, hoy: string): { deAlta: boolean; baja: string | null; aparta: string | null } {
  const baja = fechaErp10(f.fechaBaja), alta = fechaErp10(f.fechaAlta)
  if (!baja) return { deAlta: true, baja: null, aparta: txt(f.fechaBaja) ? 'No se entiende su fecha de baja en Cegid: no se sabe si sigue de alta.' : null }
  if (alta && baja < alta) return { deAlta: true, baja: null, aparta: `En Cegid su baja (${dia(baja)}) es anterior a su alta (${dia(alta)}): puede ser un reingreso.` }
  return { deAlta: baja >= hoy, baja, aparta: null }
}

/** El contrato que se trae: el último de los que están en vigor hoy; si no hay, el que esté por empezar; si no, el último que acabó. */
export function contratoDe(contratos: Fila[], hoy: string): { contrato: Fila | null; estado: 'en vigor' | 'por empezar' | 'acabado'; vivos: number; futuros: Fila[] } {
  const orden = [...contratos].sort((a, b) => (fechaErp10(b.fechaAlta) ?? '').localeCompare(fechaErp10(a.fechaAlta) ?? '')
    || (ent(b.numeroContratacion) ?? 0) - (ent(a.numeroContratacion) ?? 0))
  const acabado = (c: Fila) => { const b = fechaErp10(c.fechaBaja); return b !== null && b < hoy }
  const futuros = orden.filter((c) => !acabado(c) && (fechaErp10(c.fechaAlta) ?? '') > hoy)
  const vivos = orden.filter((c) => !acabado(c) && !futuros.includes(c))
  if (vivos.length) return { contrato: vivos[0], estado: 'en vigor', vivos: vivos.length, futuros }
  if (futuros.length) return { contrato: futuros[futuros.length - 1], estado: 'por empezar', vivos: 0, futuros }
  return { contrato: orden[0] ?? null, estado: 'acabado', vivos: 0, futuros }
}

export interface ContextoEmpresa { codigo: number; nombre: string | null; nif: string | null; centros: Map<number, Fila>
  /** null: no se ha podido leer (que no es lo mismo que estar vacía). */
  cuenta: string | null
  cuentaPorCentro: boolean
  /** Por «trabajador|contrato». null: no se han podido leer. */
  nominas: Map<string, NominaCegid> | null
}

/** La ficha de Cegid, en las columnas del lote, y lo que trae vacío o a cero. */
export function filaDeFicha(f: Fila, e: ContextoEmpresa, hoy: string): FilaConexion {
  const d: DatosConexion = {}
  const vacio: string[] = []
  const avisos: string[] = []
  const poner = (c: ColumnaConexion, v: string | null, comoSeDice?: string) => { if (v) d[c] = v; else if (comoSeDice) vacio.push(comoSeDice) }
  const fecha = (c: ColumnaConexion, v: unknown, comoSeDice: string, haceFalta: boolean) => {
    const iso = fechaErp10(v)
    if (iso) d[c] = iso
    else if (txt(v)) avisos.push(`No se entiende su ${comoSeDice} en Cegid.`)
    else if (haceFalta) vacio.push(comoSeDice)
  }

  poner('Empresa', String(e.codigo)); poner('Empresa · Nombre', e.nombre); poner('NIF de la empresa', e.nif)
  const codigo = codigoDiezNom(f.codigo) ?? 0
  poner('Código', codigo ? String(codigo) : '')
  poner('NIF', txt(f.nif), 'NIF'); poner('Nombre', txt(f.nombre), 'nombre'); poner('Primer apellido', txt(f.apellido1)); poner('Segundo apellido', txt(f.apellido2))
  fecha('Nacimiento', f.fechaNacimiento, 'fecha de nacimiento', true)
  poner('Nacionalidad', ent(f.nacionalidad) ? String(ent(f.nacionalidad)) : '', 'nacionalidad')
  const nivel = ent(f.nivelFormativo)
  if (nivel && !NIVELES.has(String(nivel))) avisos.push(`Su nivel formativo en Cegid (clave ${nivel}) no está en la lista de Sumied.`)
  else poner('Nivel formativo', nivel ? String(nivel) : '', 'nivel formativo')
  // Cegid da el sexo con una clave: 1 hombre, 2 mujer (comprobado con las 20 personas que Sumied ya tenía con su sexo: 20 de 20). Otra clave no se inventa.
  const sexo = ent(f.sexo)
  if (sexo && sexo !== 1 && sexo !== 2) avisos.push(`Su sexo en Cegid (clave ${sexo}) no se entiende y no se trae.`)
  else poner('Sexo', sexo === 1 ? 'Hombre' : sexo === 2 ? 'Mujer' : '', 'sexo')
  poner('Afiliación', txt(f.numeroAfiliacion), 'número de afiliación'); poner('IBAN', txt(f.iban), 'IBAN')
  poner('Móvil', txt(f.telefonoMovil)); poner('Teléfono', txt(f.telefonos)); if (!d['Móvil'] && !d['Teléfono']) vacio.push('teléfono')
  poner('Correo', txt(f.email), 'correo')
  const via = txt(f.nombreVia)
  poner('Domicilio', via ? [f.tipoVia, via, f.numeroVia, txt(f.escalera) && `esc. ${txt(f.escalera)}`, f.piso, f.puerta].map(txt).filter(Boolean).join(' ') : '', 'domicilio')
  const cp = ent(f.codigoPostal)
  poner('Código postal', cp && cp >= 1000 && cp <= 52999 ? String(cp).padStart(5, '0') : '', 'código postal')
  poner('Población', txt(f.poblacion), 'población'); poner('Provincia', txt(f.provincia))
  fecha('Alta', f.fechaAlta, 'fecha de alta', true)
  const sit = situacion(f, hoy)
  poner('Baja', sit.baja); fecha('Antigüedad', f.fechaAntiguedad, 'antigüedad', true)

  const contratos = lista(f.detalleContrataciones ?? [])
  const { contrato: k, estado, vivos, futuros } = contratoDe(contratos, hoy)
  if (!k) vacio.push('contrato')
  else {
    const clave = ent(k.codigoContrato) ?? ent(f.codigoContrato)
    poner('Número de contrato en Cegid', ent(k.numeroContratacion) ? String(ent(k.numeroContratacion)) : '')
    poner('Contrato', clave ? String(clave).padStart(3, '0') : '', 'código de contrato')
    fecha('Inicio del contrato', k.fechaAlta, 'inicio del contrato', true); fecha('Final del contrato', k.fechaBaja, 'final del contrato', false)
    const coef = dec(k.coeficienteProporcionTiempoParcial)
    // Los contratos 1xx y 4xx son a jornada completa: ahí un 0 no esconde nada. En los demás, sí.
    // Cegid la da entre 0 y 1 (0,5 = media jornada; comprobado con las 600 fichas leídas). Más de 1 no se entiende y no se trae.
    if (coef !== null && coef > 1) avisos.push(`Su parcialidad en Cegid (${coef}) no está entre 0 y 1 y no se trae.`)
    poner('Parcialidad', coef && coef <= 1 ? String(coef) : '', clave && /^[14]\d\d$/.test(String(clave)) ? undefined : 'parcialidad')
    const grupo = ent(k.grupoCotizacion)
    poner('Grupo de cotización', grupo && grupo <= 11 ? String(grupo) : '', 'grupo de cotización')
    const cno = ent(k.codigoOcupacion)
    poner('Ocupación', cno && cno >= 1000 && cno <= 9999 ? String(cno) : '', 'ocupación (CNO)')
    const categoria = ent(k.codigoCategoria) ?? ent(f.categoria)
    poner('Categoría', categoria ? String(categoria) : '', 'categoría')
    poner('Puesto', txt(k.puestoTrabajo), 'puesto')
    const irpf = dec(k.porcentajeIRPF)
    poner('IRPF del contrato (%)', irpf ? String(irpf) : '', '% de IRPF')
    const conceptos: ConceptoSueldo[] = lista(k.detalleConceptosSalariales ?? []).map((c) => ({
      codigo: ent(c.codigoConcepto), nombre: txt(c.descripcionConcepto) || `Concepto ${ent(c.codigoConcepto) ?? 'sin código'}`, importe: dec(c.imp) ?? 0, modalidad: dec(c.modalidadCobro),
    }))
    const conImporte = conceptos.filter((c) => c.importe !== 0)
    poner('Sueldo del contrato', conImporte.length ? JSON.stringify(conImporte) : '', conceptos.length ? undefined : 'conceptos del sueldo')
    for (const c of conceptos) if (c.importe === 0) vacio.push(`importe de «${c.nombre}»`)
    if (estado === 'acabado' && sit.deAlta) avisos.push('Sigue de alta, pero su último contrato en Cegid ya acabó.')
    if (estado === 'por empezar') avisos.push(`Su contrato empieza el ${dia(fechaErp10(k.fechaAlta) ?? '')}.`)
    if (estado === 'en vigor' && futuros.length) avisos.push(`Tiene otro contrato que empieza el ${dia(fechaErp10(futuros[futuros.length - 1].fechaAlta) ?? '')}: no se trae hasta entonces.`)
    if (vivos > 1) avisos.push(`Tiene ${vivos} contratos en vigor a la vez.`)
    const n = e.nominas?.get(`${codigo}|${ent(k.numeroContratacion) ?? ''}`)
    if (n) {
      d['Última nómina'] = JSON.stringify(n)
      if (irpf && n.irpf !== irpf) avisos.push(`El IRPF del contrato (${String(irpf).replace('.', ',')} %) no es el de su última nómina (${String(n.irpf).replace('.', ',')} %).`)
    }
  }
  const convenio = ent(f.convenio)
  poner('Convenio', convenio ? String(convenio) : '', 'convenio')
  let aparta = sit.aparta
  const inicioK = d['Inicio del contrato'], finalK = d['Final del contrato'] ?? (k ? d.Baja : undefined)
  if (inicioK && finalK && finalK < inicioK) {
    // Un contrato no acaba antes de empezar: el final no se manda, y lo mira una persona.
    delete d['Final del contrato']
    aparta ??= `En Cegid su contrato empieza el ${dia(inicioK)} y acaba antes, el ${dia(finalK)}.`
  }
  const numeroCentro = ent(k?.centroTrabajo) ?? ent(f.centroTrabajo)
  const centro = numeroCentro ? e.centros.get(numeroCentro) : undefined
  poner('Centro', txt(centro?.nombreCentro) || (numeroCentro ? `Centro ${numeroCentro}` : ''), 'centro de trabajo')
  poner('Cuenta de cotización', e.cuentaPorCentro ? txt(centro?.cuentaCotizacion) : e.cuenta || txt(centro?.cuentaCotizacion), e.cuenta === null ? undefined : 'cuenta de cotización')
  const { filas: historial, fuera } = k ? historialDe(k, contratos, d, e, hoy) : { filas: [], fuera: 0 }
  if (fuera) avisos.push(`${fuera === 1 ? 'Un contrato anterior no se trae' : `${fuera} contratos anteriores no se traen`}: sin fechas claras o con el mismo inicio que otro.`)
  if (vacio.length) d['Vacío o a cero en Cegid'] = vacio.join(', ')
  if (avisos.length) d.Avisos = avisos.join(' ')
  return { codigo, datos: d, contratos: historial, vacio, avisos, aparta }
}

/**
 * El contrato de ahora, los que ya acabaron y, si Cegid tiene otro sin cerrar, también. Dos con el mismo inicio serían el mismo para la base: entra uno (el que está en
 * vigor o el de número mayor). De un contrato anterior se dice solo lo suyo: ni el convenio ni el centro de ahora se le ponen.
 */
function historialDe(k: Fila, contratos: Fila[], d: DatosConexion, e: ContextoEmpresa, hoy: string): { filas: DatosContrato[]; fuera: number } {
  const inicio = d['Inicio del contrato'] ?? d.Alta
  if (!inicio) return { filas: [], fuera: contratos.length - 1 }
  const final = d['Final del contrato'] ?? d.Baja
  const quien: DatosContrato = { Empresa: d.Empresa, 'Código': d['Código'], NIF: d.NIF }
  const limpia = (x: DatosContrato) => Object.fromEntries(Object.entries(x).filter(([, v]) => v)) as DatosContrato
  const filas: DatosContrato[] = [limpia({
    ...quien, 'Número de contrato': d['Número de contrato en Cegid'], Contrato: d.Contrato, 'Inicio del contrato': inicio, 'Final del contrato': final && final >= inicio ? final : '',
    'Antigüedad': d['Antigüedad'], 'Grupo de cotización': d['Grupo de cotización'], 'Ocupación': d['Ocupación'], 'Categoría': d['Categoría'], Convenio: d.Convenio, Puesto: d.Puesto,
    Centro: d.Centro, 'Cuenta de cotización': d['Cuenta de cotización'],
  })]
  const inicios = new Set([inicio])
  const numeros = new Set([ent(k.numeroContratacion)])
  let fuera = 0
  // Los que ya acabaron y, si hay otro sin cerrar, también: sin su final, o con el de la baja de la persona.
  const empezado = (c: Fila) => (fechaErp10(c.fechaAlta) ?? '9') <= hoy
  const otros = contratos.filter((c) => c !== k && (txt(c.fechaBaja) ? (fechaErp10(c.fechaBaja) ?? '') < hoy || empezado(c) : empezado(c)))
    .sort((a, b) => (fechaErp10(b.fechaAlta) ?? '').localeCompare(fechaErp10(a.fechaAlta) ?? '') || (ent(b.numeroContratacion) ?? 0) - (ent(a.numeroContratacion) ?? 0))
  for (const c of otros) {
    const alta = fechaErp10(c.fechaAlta), baja = txt(c.fechaBaja) ? fechaErp10(c.fechaBaja) : d.Baja ?? '', numero = ent(c.numeroContratacion)
    if (!alta || baja === null || (baja && baja < alta) || inicios.has(alta)) { fuera++; continue }
    inicios.add(alta)
    const grupo = ent(c.grupoCotizacion), cno = ent(c.codigoOcupacion), clave = ent(c.codigoContrato)
    const numeroCentro = ent(c.centroTrabajo), centro = numeroCentro ? e.centros.get(numeroCentro) : undefined
    filas.push(limpia({
      ...quien, 'Número de contrato': numero && !numeros.has(numero) ? String(numero) : '', Contrato: clave ? String(clave).padStart(3, '0') : '', 'Inicio del contrato': alta, 'Final del contrato': baja,
      'Grupo de cotización': grupo && grupo <= 11 ? String(grupo) : '', 'Ocupación': cno && cno >= 1000 && cno <= 9999 ? String(cno) : '', 'Categoría': ent(c.codigoCategoria) ? String(ent(c.codigoCategoria)) : '',
      Puesto: txt(c.puestoTrabajo), Centro: txt(centro?.nombreCentro) || (numeroCentro ? `Centro ${numeroCentro}` : ''), 'Cuenta de cotización': e.cuentaPorCentro ? txt(centro?.cuentaCotizacion) : '',
    }))
    numeros.add(numero)
  }
  return { filas, fuera }
}

/** La lista corta ENTERA de la empresa, sin repetidos. Si no llegan todos los que dice Cegid, falla. */
export async function listaDeTrabajadores(api: ClienteDiezNom, empresa: number): Promise<Fila[]> {
  const pagina = async (extra: string): Promise<{ filas: Fila[]; total: number | null }> => {
    const r = await api.get(`${rutaEmpleadosLite(empresa)}${extra}`)
    if (r.status === 204) return { filas: [], total: 0 }
    const j = r.json as Fila | null
    if (!j || typeof j !== 'object' || !('datos' in j)) throw new FalloDiezNom('Cegid ha contestado, pero no con una lista de trabajadores.', r.status)
    const total = typeof j.resultadosTotales === 'number' && Number.isFinite(j.resultadosTotales) ? j.resultadosTotales : null
    return { filas: lista(j.datos ?? []), total }
  }
  const primera = await pagina('')
  const total = primera.total
  let filas = primera.filas
  if (total === null) throw new FalloDiezNom('Cegid no dice cuántos trabajadores tiene la empresa: no se puede saber si la lista está entera.')
  if (filas.length < total) {
    // Por páginas y con orden: sin él, Cegid repite unos y se deja otros.
    filas = []
    while (filas.length < total) {
      const p = await pagina(`&$orderby=codigo&$skip=${filas.length}`)
      if (!p.filas.length) break
      filas.push(...p.filas)
    }
  }
  const porCodigo = new Map<number, Fila>()
  for (const f of filas) { const c = codigoDiezNom(f.codigo); if (c !== null) porCodigo.set(c, f) }
  if (porCodigo.size !== total) throw new FalloDiezNom(`Cegid dice que hay ${total} trabajadores y ha dado ${porCodigo.size}. No se trae una lista a medias: prueba otra vez.`)
  return [...porCodigo].sort((a, b) => a[0] - b[0]).map(([, f]) => f)
}

/** Las nóminas del último mes que tenga alguna (hasta cuatro atrás), por «trabajador|contrato». null si Cegid no las da. */
async function ultimasNominas(api: ClienteDiezNom, empresa: number, hoy: string): Promise<Map<string, NominaCegid> | null> {
  const m = new Map<string, NominaCegid>()
  try {
    for (let i = 0; i < 4 && !m.size; i++) {
      const d = new Date(Date.UTC(Number(hoy.slice(0, 4)), Number(hoy.slice(5, 7)) - 1 - i, 1))
      const anio = d.getUTCFullYear(), mes = d.getUTCMonth() + 1
      const r = await api.get(`/api/Payroll/getListadoNominas/${empresa}/${anio}/${mes}`)
      if (r.status === 204) continue
      for (const n of lista((r.json as Fila | null)?.datos ?? r.json ?? [])) {
        const t = ent(n.codigoTrabajador), devengado = dec(n.totalDevengado)
        if (!t || !devengado || n.liquidacion === true) continue
        m.set(`${t}|${ent(n.codigoContratacionTrabajador) ?? ''}`, { anio, mes, devengado, liquido: dec(n.importeLiquido) ?? 0, irpf: dec(n.porcIrpf) ?? 0 })
      }
    }
    return m
  } catch { return null }
}

export interface TandaConexion {
  empresa: { codigo: number; nombre: string | null; nif: string | null }
  /** false: Cegid no ha dado la ficha de la empresa (sin su NIF, sus centros ni su cuenta de cotización). */
  empresaLeida: boolean
  /** En Cegid: total = deAlta + deBaja. */
  total: number; deAlta: number; deBaja: number
  /** Cuántos se piden en total, y los de esta tanda. */
  pedidos: number; filas: FilaConexion[]
  /** El último código leído, para seguir desde ahí; null si ya están todos. */
  sigue: number | null
  avisos: string[]
}

/** Lee a los trabajadores de la empresa, de uno en uno y por su código, hasta acabar o agotar el tiempo. */
export async function leerTrabajadores(api: ClienteDiezNom, o: {
  empresa: number; nombre: string | null; conBajas: boolean; desde: number; hoy: string; queda: () => boolean
}): Promise<TandaConexion> {
  const todos = await listaDeTrabajadores(api, o.empresa)
  if (todos.some((t) => !('fechaBaja' in t))) throw new FalloDiezNom('Cegid no dice quién está de baja en la lista de trabajadores: no se puede separar a los de alta.')
  const deAlta = todos.filter((t) => situacion(t, o.hoy).deAlta)
  const elegidos = (o.conBajas ? todos : deAlta).map((t) => codigoDiezNom(t.codigo)!)
  const avisos: string[] = []
  // Sin nadie que leer no se pide nada más: al mirar todas las empresas, la mayoría no tiene laboral.
  if (!elegidos.length) {
    return { empresa: { codigo: o.empresa, nombre: o.nombre, nif: null }, empresaLeida: true, total: todos.length, deAlta: deAlta.length, deBaja: todos.length - deAlta.length, pedidos: 0, filas: [], sigue: null, avisos }
  }

  let emp: Fila | null = null
  const centros = new Map<number, Fila>()
  const guardarCentros = (v: unknown) => { for (const c of lista(v ?? [])) { const n = ent(c.numeroCentro); if (n) centros.set(n, c) } }
  try { emp = lista((await api.get(`/api/Company/getEmpresa?empresa=${o.empresa}`)).json)[0] ?? null } catch { /* se dice abajo */ }
  // Si contesta con otra empresa, no se sigue: serían los trabajadores de otro cliente.
  if (emp && ent(emp.codigo) && ent(emp.codigo) !== o.empresa) throw new FalloDiezNom(`Se ha pedido la empresa ${o.empresa} y Cegid ha contestado con la ${ent(emp.codigo)}.`)
  guardarCentros(emp?.centrosDeTrabajo)
  if (!centros.size) {
    try { guardarCentros((((await api.get(`/api/WorkPlace/getListado/${o.empresa}`)).json ?? {}) as Fila).datos) } catch { avisos.push('Cegid no ha dado los centros de trabajo: van con su número.') }
  }
  const nif = txt(emp?.cif) || null
  if (!emp) avisos.push('No se ha podido leer la ficha de la empresa en Cegid: va sin su NIF ni su cuenta de cotización, y se casa solo por su código.')
  else if (!nif) avisos.push('La empresa no tiene NIF en Cegid: se casa solo por su código.')
  const nominas = await ultimasNominas(api, o.empresa, o.hoy)
  if (!nominas) avisos.push('No se han podido leer las nóminas de Cegid: no se compara el sueldo.')
  else if (!nominas.size) avisos.push('En Cegid no hay ninguna nómina de los últimos cuatro meses con la que comparar.')
  const ctx: ContextoEmpresa = {
    codigo: o.empresa, nombre: o.nombre ?? (txt(emp?.nombre) || null), nif, cuenta: emp ? txt(emp.cuentaCotizacion) : null, cuentaPorCentro: emp?.cuentasCotizacionPorCentro === true, centros, nominas,
  }

  const filas: FilaConexion[] = []
  let sigue: number | null = null
  for (const codigo of elegidos.filter((c) => c > o.desde)) {
    if (filas.length && !o.queda()) { sigue = filas[filas.length - 1].codigo; break }
    const r = await api.get(`/api/Employees/getEmpleado?empresa=${o.empresa}&codigoTrabajador=${codigo}`)
    const f = r.status === 204 ? undefined : lista(r.json)[0]
    if (!f || codigoDiezNom(f.codigo) !== codigo) throw new FalloDiezNom(`Cegid no ha dado la ficha del trabajador ${codigo}. No se trae la empresa a medias: prueba otra vez.`)
    filas.push(filaDeFicha(f, ctx, o.hoy))
  }
  return {
    empresa: { codigo: ctx.codigo, nombre: ctx.nombre, nif }, empresaLeida: !!emp, total: todos.length, deAlta: deAlta.length, deBaja: todos.length - deAlta.length,
    pedidos: elegidos.length, filas, sigue, avisos,
  }
}
