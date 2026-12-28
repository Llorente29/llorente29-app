// supabase/functions/_shared/erp10LaboralTraer.ts
//
// LAB3f · LOS TRABAJADORES DE UNA EMPRESA POR LA CONEXIÓN CON EL LABORAL DE CEGID, SOLO LEYENDO (erp10Laboral.ts).
// Llena las mismas columnas que un listado: de aquí salen filas para lab_listado_cargar, y ninguna regla nueva.
//   · Una fila por persona, con su contrato en vigor. Sus otros contratos se cuentan y se dicen; no se traen.
//   · Lo que Cegid trae vacío o a CERO no se manda: va en «falta», para enseñarlo. Un 0 de Cegid no es un dato.
//   · Lo que no se sabe leer con seguridad (la clave del sexo) se guarda en una columna sin asignar y se dice.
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
  ['Número de contrato', 'contrato_numero'], ['Contrato', 'contrato_codigo'], ['Inicio del contrato', 'contrato_alta'], ['Final del contrato', 'contrato_baja'],
  ['Parcialidad', 'coef_parcial'], ['Grupo de cotización', 'grupo_cotizacion'], ['Ocupación', 'ocupacion'], ['Categoría', 'categoria'],
  ['Convenio', 'convenio'], ['Puesto', 'puesto'], ['Centro', 'centro'], ['Cuenta de cotización', 'cuenta_cotizacion'],
  ['Sexo (clave de Cegid)', ''], ['IRPF del contrato (%)', ''], ['Sueldo del contrato', ''], ['Otros contratos en Cegid', ''], ['Vacío o a cero en Cegid', ''],
] as const
export type ColumnaConexion = (typeof COLUMNAS_CONEXION)[number][0]
export type DatosConexion = Partial<Record<ColumnaConexion, string>>

export interface FilaConexion { codigo: number; datos: DatosConexion; falta: string[] }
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

/** Sigue de alta ese día: sin fecha de baja, o con una que aún no ha pasado. Una fecha que no se entiende no da de baja a nadie. */
const vivo = (baja: unknown, hoy: string): boolean => { const f = fechaErp10(baja); return f === null || f >= hoy }

/** El contrato que se trae: el último de los que siguen en vigor o, si no hay ninguno, el último de todos. */
export function contratoDe(contratos: Fila[], hoy: string): { contrato: Fila | null; vivos: number } {
  const orden = [...contratos].sort((a, b) => (fechaErp10(b.fechaAlta) ?? '').localeCompare(fechaErp10(a.fechaAlta) ?? '')
    || (ent(b.numeroContratacion) ?? 0) - (ent(a.numeroContratacion) ?? 0))
  const vivos = orden.filter((c) => vivo(c.fechaBaja, hoy))
  return { contrato: vivos[0] ?? orden[0] ?? null, vivos: vivos.length }
}

export interface ContextoEmpresa { codigo: number; nombre: string | null; nif: string | null; cuenta: string; cuentaPorCentro: boolean; centros: Map<number, Fila> }

/** La ficha de Cegid, en las columnas del lote, y lo que trae vacío o a cero. */
export function filaDeFicha(f: Fila, e: ContextoEmpresa, hoy: string): FilaConexion {
  const d: DatosConexion = {}
  const falta: string[] = []
  const poner = (c: ColumnaConexion, v: string | null, comoSeDice?: string) => { if (v) d[c] = v; else if (comoSeDice) falta.push(comoSeDice) }
  const fecha = (c: ColumnaConexion, v: unknown, comoSeDice: string, haceFalta: boolean) => {
    const iso = fechaErp10(v)
    if (iso) d[c] = iso
    else if (txt(v)) falta.push(`${comoSeDice} (no se entiende)`)
    else if (haceFalta) falta.push(comoSeDice)
  }

  poner('Empresa', String(e.codigo)); poner('Empresa · Nombre', e.nombre); poner('NIF de la empresa', e.nif)
  const codigo = codigoDiezNom(f.codigo) ?? 0
  poner('Código', codigo ? String(codigo) : '')
  poner('NIF', txt(f.nif), 'NIF'); poner('Nombre', txt(f.nombre), 'nombre'); poner('Primer apellido', txt(f.apellido1)); poner('Segundo apellido', txt(f.apellido2))
  fecha('Nacimiento', f.fechaNacimiento, 'fecha de nacimiento', true)
  poner('Nacionalidad', ent(f.nacionalidad) ? String(ent(f.nacionalidad)) : '', 'nacionalidad')
  const nivel = ent(f.nivelFormativo)
  poner('Nivel formativo', nivel && NIVELES.has(String(nivel)) ? String(nivel) : '', nivel ? `nivel formativo (la clave ${nivel} no está en la lista de Sumied)` : 'nivel formativo')
  poner('Sexo (clave de Cegid)', ent(f.sexo) ? String(ent(f.sexo)) : ''); falta.push(ent(f.sexo) ? `sexo (Cegid da la clave ${ent(f.sexo)} y falta confirmar cuál es)` : 'sexo')
  poner('Afiliación', txt(f.numeroAfiliacion), 'número de afiliación'); poner('IBAN', txt(f.iban), 'IBAN')
  poner('Móvil', txt(f.telefonoMovil)); poner('Teléfono', txt(f.telefonos)); if (!d['Móvil'] && !d['Teléfono']) falta.push('teléfono')
  poner('Correo', txt(f.email), 'correo')
  const via = txt(f.nombreVia)
  poner('Domicilio', via ? [f.tipoVia, via, f.numeroVia, txt(f.escalera) && `esc. ${txt(f.escalera)}`, f.piso, f.puerta].map(txt).filter(Boolean).join(' ') : '', 'domicilio')
  const cp = ent(f.codigoPostal)
  poner('Código postal', cp && cp >= 1000 && cp <= 52999 ? String(cp).padStart(5, '0') : '', 'código postal')
  poner('Población', txt(f.poblacion), 'población'); poner('Provincia', txt(f.provincia))
  fecha('Alta', f.fechaAlta, 'fecha de alta', true); fecha('Baja', f.fechaBaja, 'fecha de baja', false); fecha('Antigüedad', f.fechaAntiguedad, 'antigüedad', true)

  const contratos = lista(f.detalleContrataciones ?? [])
  const { contrato: k, vivos } = contratoDe(contratos, hoy)
  if (!k) falta.push('contrato')
  else {
    const clave = ent(k.codigoContrato) ?? ent(f.codigoContrato)
    poner('Número de contrato', ent(k.numeroContratacion) ? String(ent(k.numeroContratacion)) : '')
    poner('Contrato', clave ? String(clave).padStart(3, '0') : '', 'código de contrato')
    fecha('Inicio del contrato', k.fechaAlta, 'inicio del contrato', true); fecha('Final del contrato', k.fechaBaja, 'final del contrato', false)
    const coef = dec(k.coeficienteProporcionTiempoParcial)
    // Los contratos 1xx y 4xx son a jornada completa: ahí un 0 no esconde nada. En los demás, sí.
    poner('Parcialidad', coef ? String(coef) : '', clave && /^[14]\d\d$/.test(String(clave)) ? undefined : 'parcialidad')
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
    for (const c of conceptos) if (c.importe === 0) falta.push(`importe de «${c.nombre}»`)
    if (vivos === 0 && vivo(f.fechaBaja, hoy)) falta.push('contrato en vigor (el último ya acabó)')
    if (vivos > 1) falta.push(`un solo contrato en vigor (tiene ${vivos} y se trae el último)`)
    if (contratos.length > 1) d['Otros contratos en Cegid'] = String(contratos.length - 1)
  }
  const convenio = ent(f.convenio)
  poner('Convenio', convenio ? String(convenio) : '', 'convenio')
  const numeroCentro = ent(k?.centroTrabajo) ?? ent(f.centroTrabajo)
  const centro = numeroCentro ? e.centros.get(numeroCentro) : undefined
  poner('Centro', txt(centro?.nombreCentro) || (numeroCentro ? `Centro ${numeroCentro}` : ''), 'centro de trabajo')
  poner('Cuenta de cotización', e.cuentaPorCentro ? txt(centro?.cuentaCotizacion) : e.cuenta || txt(centro?.cuentaCotizacion), 'cuenta de cotización')
  if (falta.length) d['Vacío o a cero en Cegid'] = falta.join(', ')
  return { codigo, datos: d, falta }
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

export interface TandaConexion {
  empresa: { codigo: number; nombre: string | null; nif: string | null }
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
  const deAlta = todos.filter((t) => vivo(t.fechaBaja, o.hoy))
  const elegidos = (o.conBajas ? todos : deAlta).map((t) => codigoDiezNom(t.codigo)!)
  const avisos: string[] = []

  let emp: Fila = {}
  const centros = new Map<number, Fila>()
  const guardarCentros = (v: unknown) => { for (const c of lista(v ?? [])) { const n = ent(c.numeroCentro); if (n) centros.set(n, c) } }
  try { emp = lista((await api.get(`/api/Company/getEmpresa?empresa=${o.empresa}`)).json)[0] ?? {} } catch { /* se dice abajo */ }
  // Si contesta con otra empresa, no se sigue: serían los trabajadores de otro cliente.
  if (ent(emp.codigo) && ent(emp.codigo) !== o.empresa) throw new FalloDiezNom(`Se ha pedido la empresa ${o.empresa} y Cegid ha contestado con la ${ent(emp.codigo)}.`)
  guardarCentros(emp.centrosDeTrabajo)
  if (!centros.size) {
    try { guardarCentros((((await api.get(`/api/WorkPlace/getListado/${o.empresa}`)).json ?? {}) as Fila).datos) } catch { avisos.push('Cegid no ha dado los centros de trabajo: van con su número.') }
  }
  const nif = txt(emp.cif) || null
  if (!nif) avisos.push('Cegid no ha dado el NIF de la empresa: se casa solo por su código.')
  const ctx: ContextoEmpresa = {
    codigo: o.empresa, nombre: o.nombre ?? (txt(emp.nombre) || null), nif, cuenta: txt(emp.cuentaCotizacion), cuentaPorCentro: emp.cuentasCotizacionPorCentro === true, centros,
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
    empresa: { codigo: ctx.codigo, nombre: ctx.nombre, nif }, total: todos.length, deAlta: deAlta.length, deBaja: todos.length - deAlta.length,
    pedidos: elegidos.length, filas, sigue, avisos,
  }
}
