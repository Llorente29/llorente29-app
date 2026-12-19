// src/modules/conta/gestoria/r21/pagina.tsx
//
// R21 · «Facturar el mes» con sus datos. No hay motor nuevo: lee lo mismo que «Facturas del mes» (Q10) —lo cobrado por
// GoCardless (q10/datos.ts), lo leído de Cegid (leerGuardadoCegid), lo mandado (leerMandadoCegid) y lo cobrado por el
// banco y con tarjeta (leerBancoCegid, solo lee)— y lo ordena en cinco pasos (_shared/factura/facturarMes.ts) y en casos
// (armar.ts). Cada botón escribe donde escribe hoy «Facturas del mes»: atarFichaCegid, decidirBancoCegid y
// elegirConceptoCegid. F3b-2 · Ya no hay «Añadir» ni «Mandar a Cegid»: desde diciembre lo decidido entra solo en lo que se emite
// (conta-f3-apuntar) y esta pantalla ya no llama a conta-cegid-mandar para mandar nada. El paso 5 comprueba contra
// conta_cegid_factura, después de leer de Cegid otra vez (solo lee).
// «Dejar para después» y el visto bueno de QBO se ven en la pantalla, pero aún no se guardan: se guardarán con sus dos
// tablas, en su PR con tanda (orden de Julio del 27/11). La pantalla lo dice cada vez (regla 8).

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { rutaClienteGestoria, rutaFacturarMes } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer, useLeerConservando } from '@/modules/conta/libros/contexto'
import { ErrorConReintento, TarjetaCargando } from '@/modules/conta/ui/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { apuntarMesF3, atarFichaCegid, cambiarClienteCegid, leerCuentas555, simplificadaBanco, suplidoRecibidoBanco, decidirBancoCegid, elegirConceptoCegid, leerBancoCegid, leerGuardadoCegid, leerMandadoCegid, leerTodoCegid, partirCobroBanco, repartirCobroCegid } from '@/modules/conta/services/cegidService'
import { leerGocardless } from '@/modules/conta/services/gestoriaService'
import { conceptoDeCodigo, cuotasSinHasta, mesDelCobro, planMandar, proponerAtado, retencionesDe2026, tablaDeEmpresa, type CobroParaMandar } from '../../../../../supabase/functions/_shared/cegidMandar'
import { cuadreVias, esCobroDeCliente, planCobro } from '../../../../../supabase/functions/_shared/cegidBanco'
import { propuestaDeSuFactura } from '../../../../../supabase/functions/_shared/factura/partirCobro'
import { cobrosDeNotaDelMes, partirPorNota } from '../../../../../supabase/functions/_shared/factura/cobrosDeNota'
import { casosDelMes, cuadreDelMes, euros, mesLargo, pasoCinco, pasoCuatro, pasosDelMes, type MandadoCegid, type PendienteGuardado } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import { facturasDelMes } from '../q10/facturasDelMes'
import { leerFacturasDelMes } from '../q10/datos'
import { codigosCegid } from '../q10/equivalencias'
import { retieneQ10 } from '../q10/serie'
import { armarCasos, CONCEPTOS, conceptosParaElegir, enPalabrasDeQbo, explicarDiferencia, mesesDelSelector, type Accion } from './armar'
import { aceptarRetencion, darVistoBueno, dejarParaDespues, leerRetencionesAceptadas, deshacerPendiente, leerPendientes, leerPrevistoGc, leerResueltosEnElMes, leerVistoBueno, resolverPendiente } from './datos'
import { FacturarMes, type CasoVista, type Frase } from './FacturarMes'
import { fraseConcepto, textoAGuardar, textoFacturaDe } from './textoFactura'
import { armarRevision, COLUMNAS_EXCEL_CON_NUMERO, filasExcelConNumero } from '../r22/borradores'
import { conNombresPropios } from '../r22/nombresPropios'
import { bajarBytes, emisorQbo, pdfDeTodas } from '../r22/pdf'
import { RevisarFacturas } from '../r22/RevisarFacturas'
import { contarCorreccionesDe, deshacerCorreccion, deshacerSuplido, guardarCorreccion, leerCorrecciones, leerClientesQueRetienen, leerIncluye, leerLogoEmpresa, leerRevisiones, leerSuplidos, leerTrabajadoresDeClientes, marcarSuplido, revisarFactura, todoCorrecto } from '../r22/datos'
import { contarCorrecciones, type NoSeFactura } from '../r22/correcciones'
import { mesDelServicio } from '../r22/lineas'
import { datosDeLaRevision } from '../r22/deLaPagina'
import { exportarTabla } from '@/modules/conta/ui/tabla/exportar'
import { EmitirQbo } from '../r23/EmitirQbo'
import { RelacionDelMes } from '../r23/RelacionDelMes'
import { EnviarFacturas } from '../r23i/EnviarFacturas'
import { ResumenDelMes } from '../r23n/ResumenDelMes'
import { leerAvanceEmision, leerCobrosFacturados, leerContasimple, leerEmitidasQbo, leerSimplificadas } from '@/modules/conta/services/emitirQboService'
import { mesSinCegid, soloLoNuevo } from '../r23/lote'
import { borradoresContasimple, borradoresSimplificadas, datosDeLaVista, desglose, emitidasPorClave, notasDeSimplificadas, revisionesDeSimplificadas } from '../r23u/otrasSeries'
import { sinRevisar } from '../r22/revision'
import { leerNumeracionSumied } from '@/modules/conta/services/facturarSumiedService'
import { diaYHora } from '@/lib/fechas'
import { loCobrado, porQueNoEmitir } from '../f3/loCobrado'
import { MarcoTresPasos, type PasoF3 } from '../f3/LoCobrado'
import { deshacerConceptoGc, deshacerDecisionBanco, deshacerSuplidoBanco, leerBaseDePropuestas, leerClasesFichas, leerCodigosErp10, leerEmisionDelMes, leerUltimaLectura } from '../f3/datos'
import { conLoQueFalta, hacenFaltaClases } from '../f3/completarFicha'
import { RevisarYEmitir } from '../f3/RevisarYEmitir'
import { ListoFacturar } from './ListoFacturar'
import { estadoDe } from '../r22/revision'
import { avisoErp10, fraseLecturas, fraseSinCodigo, type Lectura } from '../f3/lecturas'
import { conceptosDelCliente, faltaDecidir, type CasoF3, type FacturaAntes } from '../f3/faltaDecidir'
import { FaltaDecidir, type DecididoF3, type QueF3 } from '../f3/FaltaDecidir'

const VIVAS = ['mandando', 'mandada', 'facturada']
/** R23t · Lo guardó Sumied solo en Pendientes porque quedó fuera de lo mandado (no lo dejó nadie a propósito). */
const esFueraDeLoMandado = (motivo: string) => motivo.includes('Quedó fuera de lo mandado a Cegid')
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e))
/** F3b-2 · Cómo se deshace una decisión tomada en esta visita (en «Decidido hoy»). */
type ComoSeDeshace = { que: 'banco' } | { que: 'suplido' } | { que: 'concepto'; elegir: { que: 'cobro' | 'suscripcion'; gcId: string } } | { que: 'ficha' }
interface Resuelto { caso: CasoVista; frase: string; deshacer?: ComoSeDeshace | null }

export function FacturarMesPage() {
  const { accountId, cargando, userName } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const [params] = useSearchParams()
  const ir = useNavigate()
  const empresa = empresas.find((e) => e.id === params.get('empresa')) ?? activa
  const hoy = hoyEnMadrid()
  const meses = mesesDelSelector(hoy)
  const pedido = params.get('mes') ?? ''
  const mes = meses.some((m) => m.valor === pedido) ? pedido : meses.some((m) => m.valor === hoy.slice(0, 7)) ? hoy.slice(0, 7) : meses[0].valor
  const anio = Number(mes.slice(0, 4))
  const listo = !cargando && accountId && empresa
  const d = useLeer(listo ? () => leerFacturasDelMes(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:r21`)
  const cg = useLeer(listo ? () => leerGuardadoCegid(empresa.id, anio) : null, `${empresa?.id}:${anio}:r21-cegid`)
  // F3b-1 · Desde diciembre de 2026, lo listo de GoCardless y lo decidido del banco y la tarjeta entran solos en lo que se emite
  // (conta-f3-apuntar), sin «Añadir»: antes de leer lo mandado. Si falla, la página sigue y lo dice arriba.
  const sinCegid = mesSinCegid(mes)
  const ad = useLeer(listo && sinCegid ? () => apuntarMesF3(empresa.id, mes) : null, `${empresa?.id}:${mes}:f3b1-al-dia`)
  const apuntado = !sinCegid || !!ad.datos || !!ad.error
  // R23k · Conservando: al volver a leer lo mandado (después de «Cambiar el cliente» o «Repartir») la revisión no se cierra.
  const md = useLeerConservando(listo && apuntado ? () => leerMandadoCegid(empresa.id, mes) : null, `${empresa?.id}:${mes}:${apuntado ? 'apuntado' : 'apuntando'}:r21-mandado`, `${empresa?.id}:${mes}`)
  const bk = useLeer(listo ? () => leerBancoCegid(empresa.id, mes) : null, `${empresa?.id}:${mes}:r21-banco`)
  // R21 · la 1826: lo dejado para después (de todos los meses), lo de antes resuelto este mes y el visto bueno de QBO.
  const pd = useLeer(listo ? () => leerPendientes(empresa.id) : null, `${empresa?.id}:r21-pendientes`)
  // R23m · Las 555 de la empresa, para «Es un suplido recibido» (en Pendientes y en «Revisar las facturas › No se factura»).
  const c555 = useLeer(listo ? () => leerCuentas555(empresa.id) : null, `${empresa?.id}:r23m-555`)
  const rs = useLeer(listo ? () => leerResueltosEnElMes(empresa.id, mes) : null, `${empresa?.id}:${mes}:r21-resueltos`)
  // A07 · «Está bien así, facturar»: la retención aceptada de cada cobro (solo la empresa que retiene).
  const ra = useLeer(listo && tablaDeEmpresa(empresa.id).retiene ? () => leerRetencionesAceptadas(empresa.id) : null, `${empresa?.id}:${tablaDeEmpresa(empresa?.id).retiene ? 'retiene' : 'no'}:a07-aceptadas`)
  // RET1 · La empresa que retiene: qué clientes llevan en su ficha la retención del 15 % (la revisión los compara con lo cobrado).
  const rtc = useLeer(listo && tablaDeEmpresa(empresa.id).retiene ? () => leerClientesQueRetienen(accountId, empresa.id) : null, `${accountId}:${empresa?.id}:${tablaDeEmpresa(empresa?.id).retiene ? 'retiene' : 'no'}:ret1-clientes`)
  const vbL = useLeer(listo ? () => leerVistoBueno(empresa.id, mes) : null, `${empresa?.id}:${mes}:r21-visto-bueno`)
  // R21e · Lo que GoCardless tiene previsto cobrar en el mes, para el mes que aún no tiene cobros.
  const pv = useLeer(listo ? () => leerPrevistoGc(empresa.id, mes) : null, `${empresa?.id}:${mes}:r21-previsto`)
  // R22a · «Revisar las N facturas» del paso 4. De enero a marzo, los tres meses de antes son también del año anterior.
  const [revisando, setRevisando] = useState<string | null>(null)
  // R23 · PR 3 · «Emitir las facturas» (con «Facturar con Sumied» encendido): usa la misma revisión de QBO.
  const [emitiendo, setEmitiendo] = useState<string | null>(null)
  // R23f · «Cobros y facturas del mes».
  const [viendoRelacion, setViendoRelacion] = useState<string | null>(null)
  // R23i · «Enviar las facturas» emitidas a los clientes.
  const [enviando, setEnviando] = useState<string | null>(null)
  // A32 (Julio, 06/12) · Desde diciembre de 2026, «Emitir lo nuevo»: las líneas cuyo cobro ya está en una factura no se vuelven a
  // revisar ni a emitir. Se lee qué cobros del mes ya tienen factura (otra vez al abrir y al volver de revisar o emitir).
  const clavesMes = useMemo(() => (md.datos ?? []).map((x) => x.gcCobroId), [md.datos])
  const abierto = revisando ?? emitiendo
  const ns = useLeer(listo ? () => leerNumeracionSumied(empresa.id) : null, `${empresa?.id}:r23-numeracion:${emitiendo ? 'emitiendo' : 'no'}`)
  // R23o · «Facturar con Sumied» encendido y el mes es el de su fecha «desde» o posterior: los pasos 3 a 5 son los de
  // Sumied (revisar, emitir y comprobar), sin «Mandar a Cegid». Apagado, o un mes de antes, los de Cegid, como siempre.
  const mesSumied = !!ns.datos?.encendido && !!ns.datos.desde && mes >= ns.datos.desde.slice(0, 7)
  // A32 · Qué cobros del mes ya tienen factura. F3 · También con «Facturar con Sumied»: es el «Facturado» del paso 1.
  const fc = useLeer(listo && (sinCegid || mesSumied) && md.datos ? () => leerCobrosFacturados(empresa.id, clavesMes) : null,
    `${empresa?.id}:${mes}:${clavesMes.length}:${revisando ?? ''}:${emitiendo ?? ''}:${mesSumied ? 's' : 'c'}:a32-facturados`)
  // F3 · La hora de la última lectura (la de esta noche o la de «Volver a leer»), para «Leído hoy a las HH:MM».
  const ul = useLeer(listo && mesSumied ? () => leerUltimaLectura(empresa.id) : null, `${empresa?.id}:${mesSumied ? 's' : 'c'}:f3-leido`)
  // F3c-1 · Lo que lee el paso 2 para proponer (el motor del cobro, las decisiones de antes y las negociaciones de Bitrix).
  const bp = useLeer(listo && mesSumied ? () => leerBaseDePropuestas(accountId, empresa.id, mes) : null, `${accountId}:${empresa?.id}:${mes}:${mesSumied ? 's' : 'c'}:f3c-propuestas`)
  const [pasoF3, setPasoF3] = useState<{ clave: string; paso: PasoF3 }>({ clave: '', paso: 1 })
  // F3b-2 · Al volver de «Completar la ficha», el paso de donde se salió (?paso=2).
  const pasoDeLaUrl = ((n) => (n === 2 || n === 3 ? n : 1))(Number(params.get('paso'))) as PasoF3
  const pasoVisto = pasoF3.clave === `${empresa?.id}:${mes}` ? pasoF3.paso : pasoDeLaUrl
  // F3b-2 · El paso 3 «Revisar y emitir» (desde diciembre) enseña las facturas como saldrán: lee lo mismo que la revisión.
  const leeRevision = !!abierto || (sinCegid && pasoVisto === 3)
  // F3b-2 · Por qué no entra cada cobro (lo guardó la base al apuntar el mes) y, si hace falta, las clases de las fichas sin número.
  const emi = useLeerConservando(listo && sinCegid && apuntado ? () => leerEmisionDelMes(accountId, empresa.id, mes) : null,
    `${accountId}:${empresa?.id}:${mes}:${apuntado ? 'apuntado' : 'apuntando'}:f3b2-emision`, `${empresa?.id}:${mes}`)
  const faltanClases = !!emi.datos && hacenFaltaClases(emi.datos)
  const cls = useLeer(listo && faltanClases ? () => leerClasesFichas(empresa.id) : null, `${empresa?.id}:${faltanClases ? 'si' : 'no'}:f3b2-clases`)
  // R23o · Lo emitido del mes (si la emisión ha acabado, cuántas y cuántas sin PDF), para los pasos 4 y 5 de Sumied.
  const em = useLeer(listo && mesSumied ? () => Promise.all([leerAvanceEmision(empresa.id, mes), leerEmitidasQbo(empresa.id, mes)])
    .then(([a, e]) => ({ emitido: a.estado === 'hecho', emitidas: e.filter((x) => !x.prueba).length, sinPdf: e.filter((x) => !x.prueba && !x.conPdf).length }))
    : null, `${empresa?.id}:${mes}:${mesSumied ? 'sumied' : 'cegid'}:${emitiendo ? 'emitiendo' : 'no'}:r23o-emitidas`)
  // R22b · Lo revisado de cada factura (también fuera de la revisión: los errores salen en Pendientes), la factura con
  // la que se abre la revisión desde Pendientes y el logo de la empresa (Ajustes) para la factura.
  const rv = useLeerConservando(listo ? () => leerRevisiones(empresa.id, mes) : null, `${empresa?.id}:${mes}:r22-revisiones`, `${empresa?.id}:${mes}`)
  // R23u · Con «Facturar con Sumied», se revisan también Contasimple (serie 3, con la 3/54 del banco) y las simplificadas
  // (serie S): las dos las arma la base. Lo revisado de las simplificadas es su decisión (la tomó una persona).
  const cs3 = useLeerConservando(listo && mesSumied ? () => leerContasimple(empresa.id, mes) : null, `${empresa?.id}:${mes}:${mesSumied ? 'sumied' : 'cegid'}:r23u-contasimple`, `${empresa?.id}:${mes}`)
  const sS = useLeerConservando(listo && mesSumied ? () => leerSimplificadas(empresa.id, mes) : null, `${empresa?.id}:${mes}:${mesSumied ? 'sumied' : 'cegid'}:r23u-simplificadas`, `${empresa?.id}:${mes}`)
  const otras = useMemo(() => {
    if (!mesSumied) return null
    const c = borradoresContasimple(cs3.datos?.facturas ?? [], cg.datos?.clientes ?? [])
    const s = borradoresSimplificadas(sS.datos)
    return { contasimple: c, simplificadas: s, facturas: [...c, ...s], notas: notasDeSimplificadas(sS.datos) }
  }, [mesSumied, cs3.datos, sS.datos, cg.datos])
  const revisiones = useMemo(() => new Map([...(rv.datos ?? new Map()), ...revisionesDeSimplificadas(mesSumied ? sS.datos : null)]), [rv.datos, sS.datos, mesSumied])
  const [revisarDesde, setRevisarDesde] = useState<string | null>(null)
  // La clave lleva si se está revisando: useLeer solo vuelve a leer cuando cambia la clave, no cuando la lectura deja de
  // ser null (sin esto, al abrir la revisión no leía nunca y la pantalla se quedaba cargando).
  const lg = useLeer(listo && leeRevision ? () => leerLogoEmpresa(accountId, empresa.id).then((logo) => ({ logo })) : null, `${accountId}:${empresa?.id}:${leeRevision ? 'revisando' : 'no'}:r22-logo`)
  const anioAntes = Number(mes.slice(5, 7)) <= 3
  // R22c · El «Qué incluye» de «Tarifa y paquetes», para la explicación de cada línea de la factura.
  const inc = useLeer(listo && leeRevision ? () => leerIncluye(empresa.id) : null, `${empresa?.id}:${leeRevision ? 'revisando' : 'no'}:r22-incluye`)
  // R22e · Los suplidos marcados en las líneas de las facturas del mes (vivos y deshechos).
  const sp = useLeerConservando(listo ? () => leerSuplidos(empresa.id, mes) : null, `${empresa?.id}:${mes}:r22-suplidos`, `${empresa?.id}:${mes}`)
  // R22f · Las correcciones de las líneas del mes (vivas y deshechas), las del mes de antes (para «Correcciones este mes»)
  // y los trabajadores que Sumied ya tiene de cada cliente (para proponerlos al corregir).
  const cr = useLeerConservando(listo ? () => leerCorrecciones(empresa.id, mes) : null, `${empresa?.id}:${mes}:r22-correcciones`, `${empresa?.id}:${mes}`)
  const crAntes = useLeer(listo && abierto ? () => contarCorreccionesDe(empresa.id, mesDelServicio(mes)).then((n) => ({ n })) : null, `${empresa?.id}:${mes}:${abierto ? 'revisando' : 'no'}:r22-correcciones-antes`)
  const tw = useLeer(listo && abierto ? () => leerTrabajadoresDeClientes(empresa.id, mesDelServicio(mes)) : null, `${empresa?.id}:${mes}:${abierto ? 'revisando' : 'no'}:r22-trabajadores`)
  const cgAntes = useLeer(listo && anioAntes && leeRevision ? () => leerGuardadoCegid(empresa.id, anio - 1) : null, `${empresa?.id}:${anio - 1}:${leeRevision ? 'revisando' : 'no'}:r22-cegid-antes`)

  // Lo de esta visita (aún no se guarda: ver arriba).
  const clave = `${empresa?.id}:${mes}`
  const [resueltos, setResueltos] = useState<{ clave: string; casos: Map<string, Resuelto> }>({ clave: '', casos: new Map() })
  const [comprobado, setComprobado] = useState<string | null>(null)
  const [frases, setFrases] = useState<Record<string, Frase>>({})
  const [ocupado, setOcupado] = useState<string | null>(null)
  const misDejados = useMemo(() => (pd.datos ?? []).filter((p) => p.mes <= mes), [pd.datos, mes])
  const misResueltos = useMemo(() => (resueltos.clave === clave ? resueltos.casos : new Map<string, Resuelto>()), [resueltos, clave])
  const frase = (k: string, f: Frase | null) => setFrases((x) => { const y = { ...x }; if (f) y[`${clave}|${k}`] = f; else delete y[`${clave}|${k}`]; return y })
  const fraseDe = (k: string) => frases[`${clave}|${k}`] ?? null

  // Lo mismo que «Facturas del mes»: la ficha de cada cobro, su código de Cegid y el plan de lo que sale.
  const base = useMemo(() => {
    if (!d.datos || !empresa) return null
    return facturasDelMes({ mes, empresa: { id: empresa.id, nombre: empresa.nombre, retiene: false }, cobros: d.datos.cobros, suscripciones: d.datos.suscripciones,
      mandatos: d.datos.mandatos, enlaces: d.datos.enlaces, fichas: d.datos.fichas, retenciones: new Map(), cobroCliente: d.datos.cobroCliente })
  }, [d.datos, empresa, mes])
  const cegid = useMemo(() => {
    if (!d.datos || !base || !cg.datos || !cg.datos.clientes.length) return null
    const conCobro = new Map([...base.facturas.map((f) => f.ficha), ...base.pendientes.map((p) => p.ficha).filter((f): f is NonNullable<typeof f> => !!f)].map((f) => [f.partyId, f]))
    const fichas = [...conCobro.values()].map((f) => ({ partyId: f.partyId, nif: f.nif, cuenta430: d.datos!.cuentas.get(f.partyId) ?? null, codigo: d.datos!.codigoCliente.get(f.partyId) ?? null }))
    const codigos = codigosCegid(fichas, cg.datos.clientes)
    const atables = cg.datos.clientes.map((c) => ({ codigo: c.codigo, nombre: c.nombre, nif: c.nif, email: c.email ?? null }))
    const sinCodigo = [...codigos].filter(([, c]) => c.codigo === null).map(([partyId, c]) => ({ partyId, nombre: conCobro.get(partyId)?.nombre ?? '', nif: conCobro.get(partyId)?.nif ?? null,
      porque: c.porque, propuestas: proponerAtado(conCobro.get(partyId)?.nombre ?? null, d.datos!.correos.get(partyId) ?? [], atables),
      // F3e · No está en la lista de ERP10 leída: se dice con su fecha y qué hacer (sin «430» ni «NIF»). Si su NIF está en varios, se deja su porqué.
      falta: c.como === 'sin' && !c.porque.startsWith('Su NIF está en') ? fraseSinCodigo(cg.datos!.leidoAt, empresa?.nombre) : undefined }))
    return { codigos, sinCodigo }
  }, [d.datos, base, cg.datos, empresa?.nombre])
  const cobrosMesTodos = useMemo<CobroParaMandar[] | null>(() => {
    if (!d.datos || !base || !cegid) return null
    const sus = new Map(d.datos.suscripciones.map((s) => [s.gcId, s]))
    const fichaDe = new Map([...base.facturas.map((f) => [f.cobro.gcId, f.ficha] as const), ...base.pendientes.filter((p) => p.ficha).map((p) => [p.cobro.gcId, p.ficha!] as const),
      ...base.sinFactura.filter((x) => x.ficha).map((x) => [x.cobro.gcId, x.ficha!] as const)])
    // NC5a · Sin los cargos de una nota de cargo: los factura la nota (van aparte, en «Los factura la nota»).
    return d.datos.cobros.filter((c) => mesDelCobro(c) === mes).map((c) => {
      const f = fichaDe.get(c.gcId) ?? null
      return { gcId: c.gcId, estado: c.estado, fecha: c.fecha, importe: c.importe, ...(c.mesFactura ? { mesFactura: c.mesFactura } : {}), concepto: (c.suscripcionId ? sus.get(c.suscripcionId)?.nombre : null) ?? null,
        suscripcionId: c.suscripcionId, descripcion: c.descripcion,
        elegido: (c.suscripcionId ? d.datos!.elegidos.get(`suscripcion:${c.suscripcionId}`) : d.datos!.elegidos.get(`cobro:${c.gcId}`)) ?? null,
        partyId: f?.partyId ?? null, nombre: f?.nombre ?? null, codigoCegid: f ? cegid.codigos.get(f.partyId)?.codigo ?? null : null }
    })
  }, [d.datos, base, cegid, mes])
  const cobrosMes = useMemo(() => cobrosMesTodos && d.datos ? partirPorNota(cobrosMesTodos, d.datos.notas).sinNota : null, [cobrosMesTodos, d.datos])
  const deNota = useMemo(() => cobrosMesTodos && d.datos ? cobrosDeNotaDelMes(mes, cobrosMesTodos, d.datos.notas) : [], [cobrosMesTodos, d.datos, mes])
  const vivas = useMemo(() => (md.datos ?? []).filter((x) => VIVAS.includes(x.estado)), [md.datos])
  // A01 · Con los conceptos de la empresa que se factura (los de QBO, o los de la autónoma con su retención).
  const tabla = tablaDeEmpresa(empresa?.id)
  // A01 · Y, con retención, la de la última factura de 2026 de cada cliente y concepto (lo leído de Cegid de 2026).
  const plan = useMemo(() => cobrosMes && (!tabla.retiene || ra.datos) && planMandar(mes, cobrosMes, new Set(vivas.map((x) => x.gcCobroId)), cuotasSinHasta(cg.datos?.clientes ?? [], cg.datos?.revisados ?? []), tabla,
    tabla.retiene && anio === 2026 ? retencionesDe2026(cg.datos?.facturas ?? []) : new Map(), ra.datos ?? new Map()),
    [cobrosMes, vivas, mes, cg.datos, tabla, anio, ra.datos])
  const facturasCruce = useMemo(() => {
    const nombres = new Map((cg.datos?.clientes ?? []).map((c) => [c.codigo, c.nombre]))
    return (cg.datos?.facturas ?? []).map((f) => ({ ejercicio: f.ejercicio, serie: f.serie, codigo: f.codigo, cliente: f.cliente, total: f.total, fecha: f.fecha, nombre: f.cliente != null ? nombres.get(f.cliente) ?? null : null }))
  }, [cg.datos])
  const planesBanco = useMemo(() => {
    if (!bk.datos) return null
    const v = new Set(vivas.map((m) => m.gcCobroId))
    return bk.datos.cobros.filter((c) => esCobroDeCliente(c.via)).map((c) => planCobro(mes, c, (cli, m) => (bk.datos!.facturados[String(cli)] ?? []).includes(m), v, tabla))
  }, [bk.datos, vivas, mes, tabla])

  const todo = useMemo(() => {
    if (!d.datos || !base || !cg.datos || !md.datos || !planesBanco || !plan || !cobrosMes) return null
    // R21c · El nombre de GoCardless de cada cobro (por su mandato), para el cobro que no tiene ficha.
    const clienteDelMandato = new Map(d.datos.mandatos.map((m) => [m.gcId, m.gcClienteId]))
    const nombresGc = new Map(d.datos.cobros.flatMap((c) => {
      const n = c.mandatoId ? d.datos!.nombresGc.get(clienteDelMandato.get(c.mandatoId) ?? '') : undefined
      return n ? [[c.gcId, n] as const] : []
    }))
    const enCegid = new Set([...vivas.map((x) => x.gcCobroId), ...plan.vueltas['1'].listos.flatMap((k) => k.lineas.map((l) => l.gcId)), ...plan.vueltas['3'].listos.flatMap((k) => k.lineas.map((l) => l.gcId))])
    const entradas = armarCasos({ mes, plan, cobrosGc: d.datos.cobros.filter((c) => !enCegid.has(c.gcId) && !d.datos!.notas.has(c.gcId)).map((c) => ({ gcId: c.gcId, partyId: base.facturas.find((f) => f.cobro.gcId === c.gcId)?.ficha.partyId
        ?? base.pendientes.find((p) => p.cobro.gcId === c.gcId)?.ficha?.partyId ?? null, nombre: null, importe: c.importe, fecha: c.fecha, mesFactura: c.mesFactura ?? null, estado: c.estado, devueltoEl: c.devueltoEl ?? null })),
      // Una ficha sin NIF no se puede facturar aunque se una a Cegid: sale una vez, como «Cliente sin datos».
      sinCodigo: (cegid?.sinCodigo ?? []).filter((f) => !base.pendientes.some((p) => p.motivo === 'sin_nif' && p.ficha?.partyId === f.partyId)),
      sinNif: base.pendientes.filter((p) => p.motivo === 'sin_nif' && p.ficha && !enCegid.has(p.cobro.gcId) && !d.datos!.notas.has(p.cobro.gcId)).map((p) => ({ gcId: p.cobro.gcId, partyId: p.ficha!.partyId, nombre: p.ficha!.nombre, importe: p.cobro.importe, fecha: p.cobro.fecha })),
      clientesCegid: cg.datos.clientes.map((c) => ({ codigo: c.codigo, nombre: c.nombre, nif: c.nif })), planesBanco, facturasCegid: facturasCruce, nombresGc, tabla,
      // F3b-2 · «Se pregunta a …», «Pedir los datos a …»: el despacho de la cuenta (como el pie del envío), no un nombre escrito a mano.
      despacho: empresa?.nombre ?? null })
      .map((c) => ({ ...c, decidido: misResueltos.has(c.clave) }))
    // A un cliente cuya ficha de Cegid no tiene un NIF válido no se le manda nada: Verifactu no dejaría emitir su factura.
    // Queda en su caso (y en Pendientes, si se deja), no en lo que se manda.
    const sinNifCegid = new Set(entradas.filter((c) => c.tipo === 'falta_dato_cegid' && !c.decidido).map((c) => Number(c.clave.slice(6))))
    const listos1 = plan.vueltas['1'].listos.filter((k) => !sinNifCegid.has(k.codigo))
    const cobrosPorMandar = listos1.reduce((t, k) => t + k.lineas.length, 0) + planesBanco.filter((x) => x.estado === 'listo').length
    // Lo mandado antes de esta pantalla: lo que quedó fuera ya es un pendiente (no entró en lo mandado).
    const yaMandado = vivas.length > 0 && cobrosPorMandar === 0
    // R23t · Lo que guardó Sumied solo (quedó fuera de lo que ya está en las facturas) no está dejado a propósito: nadie lo ha
    // visto. Cuenta como nuevo hasta que alguien lo resuelva o lo deje para después.
    const dejadosVivos = misDejados.filter((p) => !misResueltos.has(p.clave)).map((p) => ({ ...p, aProposito: !esFueraDeLoMandado(p.motivo) }))
    const dejadas = new Set(dejadosVivos.map((p) => p.clave))
    const fuera: PendienteGuardado[] = yaMandado ? entradas.filter((c) => !c.decidido && !dejadas.has(c.clave)).map((c) => ({ id: `fuera:${c.clave}`, clave: c.clave, tipo: c.tipo, mes,
      cliente: c.cliente, importeCent: c.importeCent, motivo: `${c.frase} Quedó fuera de lo mandado a Cegid.`, dejadoPor: null as unknown as string, dejadoAt: '', aProposito: false })) : []
    const pendientes = [...dejadosVivos, ...fuera]
    const casos = casosDelMes(mes, entradas, pendientes)
    // R23n · Cada línea viva con «No se factura» va a su fila (suplido recibido, paga una factura que ya existía o no es un
    // cliente), no a «Se manda a Cegid».
    const noSeFactura = new Map((cr.datos ?? []).filter((x) => x.tipo === 'no_se_factura' && !x.deshechoAt)
      .map((x) => [x.clave, (x.datos as NoSeFactura).motivo] as const))
    // NC5a · Con los de nota: ya están en lo cobrado (en notaCent); un pendiente suyo resuelto no cuenta dos veces.
    const deEsteMes = new Set((cobrosMesTodos ?? cobrosMes).map((c) => c.gcId))
    const cv = cuadreVias(mes, cobrosMes, planesBanco, vivas.map((m) => ({ clave: m.gcCobroId, cliente: m.cliente, totalCent: Math.round(m.total * 100) })), noSeFactura)
    // Antes de mandar, «Mandado a Cegid» es lo que quedará mandado: lo vivo más lo listo (así, «Mandar» se abre solo si,
    // mandándolo, la diferencia es 0,00 €).
    const porMandarCent = listos1.reduce((t, k) => t + k.totalCent, 0) + planesBanco.filter((x) => x.estado === 'listo').reduce((t, x) => t + x.lineas.reduce((u, l) => u + l.totalCent, 0), 0)
    // R21c · Cada cobro en una sola fila: la serie 3 (Contasimple) va aparte, los pendientes cuentan lo que está dentro de
    // lo cobrado (un pago con tarjeta sin abono en el banco aún no es cobrado), y lo que no está en ninguna fila se dice.
    const serie3 = new Map(plan.vueltas['3'].listos.flatMap((k) => k.lineas.map((l) => [l.gcId, l.totalCent] as const)))
    const ex = explicarDiferencia({ mes, gc: cobrosMes, planes: planesBanco,
      mandadas: new Map(vivas.map((m) => [m.gcCobroId, Math.round(m.total * 100)])),
      porMandarGc: new Set(listos1.flatMap((k) => k.lineas.map((l) => l.gcId))), serie3, pendientes, nombresGc,
      nombresCegid: new Map(cg.datos.clientes.map((c) => [c.codigo, c.nombre])) })
    const cuadre = cuadreDelMes(mes, { cobradoCent: cv.total.cobradoCent, noEsCobroCent: cv.total.noCobroCent, mandadoCent: cv.total.mandadoCent + porMandarCent, pagaFacturasCent: cv.total.pagaFacturaCent, suplidoRecibidoCent: cv.total.suplidoRecibidoCent, simplificadaCent: cv.total.simplificadaCent,
      despuesCent: ex.despuesCent, pendientesCent: ex.pendientesCent, sinExplicar: ex.sinExplicar, notaCent: deNota.reduce((t, x) => t + x.cent, 0),
      // Lo de meses de antes resuelto este mes se factura ahora: cuenta como cobrado del mes. A08 · Salvo el cobro de
      // GoCardless que ya es de este mes por mesDelCobro (un cobro de antes, A05): ya está en lo cobrado; no cuenta dos veces.
      deAntesResueltosCent: (rs.datos ?? []).filter((x) => !(x.clave.startsWith('gc:') && deEsteMes.has(x.clave.slice(3)))).reduce((t, x) => t + x.importeCent, 0) }, pendientes)
    const nombres = new Map(cg.datos.clientes.map((c) => [c.codigo, c.nombre]))
    // A20h (03/12) · Facturando con Sumied, las facturas del mes son lo que se factura: sin las líneas con «No se factura» (un
    // suplido recibido, un pago de una factura que ya existía…). Así el visto bueno de QBO es el mismo lote que emite «Emitir»
    // (conta_qbo_emitir tampoco las cuenta), y un cliente cuya única línea no se factura no tiene factura.
    const mandado: MandadoCegid[] = (md.datos ?? []).filter((x) => !(mesSumied && noSeFactura.has(x.gcCobroId)))
      .map((x) => ({ cliente: x.cliente, nombre: nombres.get(x.cliente) ?? null, serie: x.serie, totalCent: Math.round(x.total * 100), estado: x.estado }))
    const paso4 = vivas.length ? pasoCuatro(mandado) : null
    const paso5 = paso4 && comprobado === clave ? pasoCinco(mes, paso4, cg.datos.facturas.map((f) => {
      const m = `${String(f.fecha).slice(0, 4)}-${String(f.fecha).slice(4, 6)}`
      // Cegid puede fechar la factura de un mes en el mes siguiente: cuenta para este mes lo fechado en él o después.
      return { serie: f.serie, codigo: f.codigo, cliente: f.cliente, totalCent: Math.round(Number(f.total ?? 0) * 100), mes: m >= mes ? mes : m }
    })) : null
    const vb = vbL.datos ?? null
    // R23t · «Pendiente de decidir»: solo lo que de verdad hay que decidir (ni lo dejado a propósito ni lo que espera al banco).
    const preparado = { cobradoCent: cuadre.cobradoCent, listos: cobrosPorMandar + vivas.length, casos: casos.filter((c) => c.estado === 'por_resolver' || c.estado === 'nuevo').length }
    const estado = { preparado, casos, cuadre, porMandar: cobrosPorMandar, mandados: vivas.length, paso4, vistoBueno: vb, paso5,
      sumied: mesSumied ? em.datos ?? { emitido: false, emitidas: 0, sinPdf: 0 } : null }
    // R23p · Los cobros ya resueltos que aún no están en una factura (los de «Añadir N cobros a las facturas»): en «Lo que se
    // factura en <mes>» van en su fila del cuadre, aparte de los pendientes de verdad.
    const porAnadir = { cobros: cobrosPorMandar, claves: [...listos1.flatMap((k) => k.lineas.map((l) => l.gcId)),
      ...planesBanco.filter((x) => x.estado === 'listo').flatMap((x) => x.lineas.map((l) => l.clave))] }
    // F3 · El paso 1 «Lo cobrado», con lo mismo que el cuadre de aquí arriba (cuadreVias, lo mandado, las «No se factura», lo
    // listo para añadir y la serie 3) y lo ya facturado en Sumied. Solo con «Facturar con Sumied».
    const facturaDe = new Map((cr.datos ?? []).filter((x) => x.tipo === 'no_se_factura' && !x.deshechoAt && (x.datos as NoSeFactura).motivo === 'ya_facturado')
      .map((x) => [x.clave, (x.datos as Extract<NoSeFactura, { motivo: 'ya_facturado' }>).factura] as const))
    const lo = mesSumied && fc.datos ? loCobrado({ mes, gc: cobrosMes, planes: planesBanco, mandadas: vivas.map((m) => ({ clave: m.gcCobroId, cliente: m.cliente, totalCent: Math.round(m.total * 100) })),
      noSeFactura, facturaDe, facturados: fc.datos, porMandarGc: new Set(listos1.flatMap((k) => k.lineas.map((l) => l.gcId))), serie3: new Set(serie3.keys()), nombresGc, nombresCegid: nombres }) : null
    return { casos, pendientes, cuadre, paso4, paso5, pasos: pasosDelMes(estado), cobrosPorMandar, porAnadir, listos1, lo, acciones: new Map(entradas.map((c) => [c.clave, c.acciones])) }
  }, [d.datos, base, cg.datos, md.datos, planesBanco, plan, cobrosMes, cobrosMesTodos, deNota, cegid, vivas, mes, facturasCruce, misDejados, misResueltos, vbL.datos, rs.datos, comprobado, clave, cr.datos, mesSumied, em.datos, tabla, fc.datos, empresa?.nombre])

  // R21e · Lo que quedó fuera de lo mandado se guarda en Pendientes (con su mes), una vez: así sale el primero en el mes
  // siguiente y no depende de volver a abrir este. El guardado no repite: la base no deja dos pendientes vivos de un caso.
  const guardados = useRef<Set<string>>(new Set())
  const recargarPendientes = pd.recargar
  useEffect(() => {
    if (!todo || !empresa) return
    const nuevos = todo.pendientes.filter((p) => p.id.startsWith('fuera:') && !guardados.current.has(`${empresa.id}|${p.clave}`))
    if (!nuevos.length) return
    for (const p of nuevos) guardados.current.add(`${empresa.id}|${p.clave}`)
    void (async () => {
      for (const p of nuevos) {
        try { await dejarParaDespues({ empresa: empresa.id, clave: p.clave, tipo: p.tipo, mes: p.mes, cliente: p.cliente, importeCent: p.importeCent, motivo: p.motivo }) }
        catch { /* ya estaba, o sin permiso: se queda como está y se vuelve a intentar al abrir otra vez */ }
      }
      recargarPendientes()
    })()
  }, [todo, empresa, recargarPendientes])

  // R23 · Sin lo mandado a Cegid no se sigue: ni retirar, ni volver a mandar, ni emitir (nunca en silencio).
  // R23o · Ni sin saber si factura Sumied (con él, «Mandar a Cegid» no sale), ni sin lo emitido del mes.
  const error = d.error ?? cg.error ?? md.error ?? bk.error ?? pd.error ?? rs.error ?? vbL.error ?? rv.error ?? ns.error ?? em.error ?? ra.error ?? rtc.error
  if (error) return <ErrorConReintento mensaje={`No se ha podido leer lo del mes: ${error}`} reintentar={() => { d.recargar(); cg.recargar(); md.recargar(); bk.recargar(); pd.recargar(); rs.recargar(); vbL.recargar(); rv.recargar(); ns.recargar(); em.recargar(); ra.recargar(); rtc.recargar() }} />
  // R21i → A01 (Julio, 01/12) · Una persona física con su tabla de conceptos (tablaDeEmpresa) se factura como QBO, con sus
  // conceptos y su retención. La que aún no la tiene sigue «en preparación»: no se le enseñan propuestas que no le valen.
  if (empresa && d.datos && retieneQ10(d.datos.empresa.tax_id) && !tabla.retiene) return (
    <section className="r21" data-prueba="en-preparacion" style={{ maxWidth: 760, margin: '32px auto', padding: '0 20px' }}>
      <div style={{ fontSize: 14, color: '#5b6475' }}>Clientes › Facturar el mes · {empresa.nombre}</div>
      <h1 style={{ margin: '6px 0 0', fontSize: 30 }}>Facturar el mes: en preparación</h1>
      <p style={{ fontSize: 16, lineHeight: 1.55, color: '#334155' }}>
        Sumied ya lee el GoCardless, el banco y las fichas de {empresa.nombre}. Falta configurar dos cosas antes de facturar desde aquí:
        sus propios conceptos y la retención del 15 % de sus facturas. Mientras tanto, este mes se factura como hasta ahora.</p>
    </section>
  )
  // R21e · Una empresa sin nada leído de Cegid (por ejemplo, la que aún no está conectada) no se queda cargando: lo dice.
  if (empresa && cg.datos && !cg.datos.clientes.length) return <ErrorConReintento mensaje={`${empresa.nombre} aún no tiene nada leído de Cegid. Léelo en «Facturas del mes» (Volver a leer de Cegid) y vuelve aquí; si no está conectada a Cegid, hay que conectarla primero.`} reintentar={() => cg.recargar()} />
  if (!empresa || !todo || !plan || !pd.datos || !rs.datos || !ns.datos || (mesSumied && !em.datos)) return <TarjetaCargando />
  // F3 · Con «Facturar con Sumied», sin saber qué cobros ya tienen factura no se pinta el paso 1 (lo diría mal).
  if (mesSumied && (fc.error || ul.error)) return <ErrorConReintento mensaje={`No se ha podido leer lo cobrado del mes: ${msg(fc.error ?? ul.error)}`} reintentar={() => { fc.recargar(); ul.recargar() }} />
  if (mesSumied && (!todo.lo || !ul.datos)) return <TarjetaCargando />

  const recargar = () => { d.recargar(); cg.recargar(); if (sinCegid) ad.recargar(); else md.recargar(); bk.recargar(); pd.recargar(); rs.recargar(); ra.recargar(); fc.recargar(); ul.recargar(); vbL.recargar() }

  // R23f · «Cobros y facturas del mes»: lo lee todo la base (conta_qbo_relacion_del_mes), no hace falta nada de lo de aquí.
  // R23i · «Enviar las facturas»: lo lee todo la base (conta_envio_facturas_del_mes).
  if (enviando === clave) return <EnviarFacturas empresa={{ id: empresa.id, nombre: empresa.nombre }} mes={mes} quien={userName ?? null} alVolver={() => setEnviando(null)} />
  if (viendoRelacion === clave) return <RelacionDelMes empresa={{ id: empresa.id, nombre: empresa.nombre }} mes={mes} alVolver={() => setViendoRelacion(null)} />

  // R23v · La revisión de la serie 1 (la de «Revisar las facturas»), armada con lo leído; null si aún falta algo. La usan la
  // revisión, la emisión y, desde el paso 3, el PDF de las facturas y el Excel para QBO.
  const armarLaRevision = (incluye: ReadonlyMap<string, string>, anterioresAntes: readonly { serie: string; cliente: number | null; fecha: number | null; total: number | null }[]) => {
    if (!d.datos || !md.datos || !cg.datos || !sp.datos || !cr.datos) return null
    // A32 · Desde diciembre de 2026, solo lo nuevo: sin las líneas ya facturadas (sin saber cuáles son, no se arma).
    if (sinCegid && !fc.datos) return null
    // RET1 · En la empresa que retiene, sin saber qué clientes llevan retención en su ficha no se arma (la lista a bajar saldría vacía).
    if (tabla.retiene && !rtc.datos) return null
    const lineasMes = sinCegid ? soloLoNuevo(md.datos, fc.datos!) : md.datos
    const de = datosDeLaRevision(d.datos, bk.datos?.cobros ?? [])
    const revision = armarRevision({ mes, serie: '1',
      mandado: lineasMes.map((x) => ({ gcCobroId: x.gcCobroId, cliente: x.cliente, serie: x.serie, estado: x.estado, concepto: x.concepto ?? null, texto: x.texto ?? null, base: x.base ?? null, total: x.total, origen: x.origen ?? null,
        // A09 · Una línea partida como Cegid, con su cantidad, su precio y su retención.
        cantidad: x.cantidad ?? null, precio: x.precio ?? null, retencionCent: x.retencionCent ?? null,
        // R21t · El «Texto en la factura» elegido con el concepto (una parte repartida, el de su línea: textoFacturaDe).
        textoFactura: textoFacturaDe(md.datos!, x.gcCobroId),
        fecha: de.fecha(x.gcCobroId, x.origen ?? null), cuenta: x.origen ? null : de.cuenta(x.gcCobroId) })),
      clientes: cg.datos.clientes, conceptos: cg.datos.conceptos, anteriores: [...cg.datos.facturas, ...anterioresAntes], incluye, suplidos: sp.datos, correcciones: cr.datos,
      // A01 · La autónoma: cada línea con su retención.
      retiene: tabla.retiene,
      // A02 · Con sus propios conceptos (la autónoma), sus líneas con los nombres de QBO: la factura, igual que la de QBO.
      comoQbo: tabla.comoQbo ? { conceptos: tabla.comoQbo, nombres: tabla.cegid } : null,
      // A10 · Sin ser QBO (la autónoma), cada línea con el nombre de SU concepto, como en sus facturas de Cegid.
      nombresPropios: conNombresPropios(empresa.id),
      // RET1 · La retención de la ficha de cada cliente, y los conceptos que nunca la llevan (Contasimple, la vigilancia).
      retencionCliente: tabla.retiene && rtc.datos ? { clientes: rtc.datos, conceptosSin: new Set(Object.entries(tabla.cegid).filter(([, c]) => c.retencion === 'no').map(([k]) => k)) } : null })
    return { de, revision }
  }
  // R23v · El PDF con todas las facturas (el de «Revisar las facturas»): una ya emitida, con su número y su fecha; las demás, como borrador.
  const nombreFicheroFacturas = `Facturas ${mes} ${empresa.nombre} borrador`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9 -]+/g, ' ').replace(/\s+/g, '-').replace(/^-|-$/g, '')
  // R23u · Las ya emitidas de todas las series, por la clave de su factura en la revisión (la simplificada, por su cobro).
  // A32 · Desde diciembre de 2026 la revisión es solo lo nuevo (sin factura todavía): ninguna de sus facturas lleva número; el de
  // otra factura del mismo cliente no es el suyo.
  const emitidasDeTodas = async () => emitidasPorClave(sinCegid ? [] : await leerEmitidasQbo(empresa.id, mes), mesSumied ? sS.datos : null)
  // R23u · Todas las facturas que se revisan, en el orden de la revisión: la serie 1 (las que se emiten), Contasimple y las
  // simplificadas.
  const todasDeLaRevision = (revision: ReturnType<typeof armarRevision>) => [...revision.facturas.filter((f) => f.lineas.length), ...(otras?.facturas ?? [])]
  const bajarPdfFacturas = async (revision: ReturnType<typeof armarRevision>, de: ReturnType<typeof datosDeLaRevision>, emisor: ReturnType<typeof emisorQbo>) => {
    const todas = todasDeLaRevision(revision)
    // Se deja pintar «Preparando…» antes de hacer el PDF, que con 212 facturas tarda unos segundos.
    await new Promise((r) => setTimeout(r, 30))
    const em = await emitidasDeTodas()
    const bytes = pdfDeTodas(todas.map((f) => {
      const e = em.get(f.clave)
      const dd = datosDeLaVista(f, emisor, de.direcciones.get(f.cliente.codigo) ?? [])
      return e?.numero && e.fecha ? { ...dd, numero: e.numero, fecha: e.fecha } : dd
    }))
    bajarBytes(bytes, `${nombreFicheroFacturas}.pdf`)
    const n1 = todas.filter((f) => f.serie === '1').length
    const sinEmitir = revision.facturas.length - n1
    const cuantas = otras?.facturas.length ? ` (${desglose(n1, otras.contasimple.length, otras.simplificadas.length)})` : ''
    return `Bajado: ${nombreFicheroFacturas}.pdf, con ${todas.length} ${todas.length === 1 ? 'factura' : 'facturas'}${cuantas}${revision.noCuadran.length ? `, sin las ${revision.noCuadran.length} que no cuadran` : ''}${sinEmitir ? `; ${sinEmitir === 1 ? '1 no se emite' : `${sinEmitir} no se emiten`}: ninguna de sus líneas se factura` : ''}.`
  }
  // R23v · Lo de QBO desde el paso 3 (y desde «Revisar las facturas»): lo que aún no se ha leído (el logo, el «Qué incluye» y, de
  // enero a marzo, las facturas del año anterior) se lee al pulsar.
  const revisionAlPulsar = async () => {
    const [incluye, logo, antes] = await Promise.all([inc.datos ?? leerIncluye(empresa.id), lg.datos ? lg.datos.logo : accountId ? leerLogoEmpresa(accountId, empresa.id) : null,
      anioAntes ? (cgAntes.datos ?? leerGuardadoCegid(empresa.id, anio - 1)) : null])
    const x = armarLaRevision(incluye, antes?.facturas ?? [])
    return x ? { ...x, emisor: emisorQbo(d.datos!.empresa, logo ?? null) } : null
  }
  // A11 · El logo de la empresa para el resumen en PDF y el Excel: el ya leído o, si no, se lee al pulsar.
  const logoAlPulsar = async () => (lg.datos ? lg.datos.logo : accountId ? leerLogoEmpresa(accountId, empresa.id) : null)
  const paraQbo = {
    facturas: async () => {
      const x = await revisionAlPulsar()
      if (!x) return null
      const fechas = new Map((md.datos ?? []).map((m) => [m.gcCobroId, x.de.fecha(m.gcCobroId, m.origen ?? null)] as const))
      // R23u · Las de todas las series (la 1, Contasimple y las simplificadas), con su base y su IVA, y lo revisado de cada una.
      for (const f of otras?.facturas ?? []) for (const l of f.lineas) if (!fechas.has(l.gcCobroId)) fechas.set(l.gcCobroId, f.pagadoEl)
      return { facturas: todasDeLaRevision(x.revision), revisiones, fechas, emitidas: await emitidasDeTodas() }
    },
    alBajarPdfFacturas: async () => {
      const x = await revisionAlPulsar()
      if (!x) return 'Aún se están leyendo las facturas: vuelve a pulsar en unos segundos.'
      return bajarPdfFacturas(x.revision, x.de, x.emisor)
    },
  }

  // R22a · La revisión de las facturas del paso 4 (serie 1), con el modelo de Sumied. Solo lee: no manda nada a Cegid.
  // R23 · «Emitir las facturas» usa la misma revisión (las mismas facturas, correcciones y suplidos que ve QBO).
  if ((revisando === clave || emitiendo === clave) && todo.paso4 && cg.datos && md.datos) {
    if (anioAntes && !cgAntes.datos && !cgAntes.error) return <TarjetaCargando />
    // R22b · El logo de Ajustes; si no se puede leer, sin logo (la factura se revisa igual). R22c · Y el «Qué incluye».
    if ((!lg.datos && !lg.error) || (!inc.datos && !inc.error)) return <TarjetaCargando />
    // R22e · Sin los suplidos no se pinta: una factura sin ellos daría la base mal. Si no se pueden leer, lo dice.
    if (sp.error) return <ErrorConReintento mensaje={`No se han podido leer los suplidos: ${msg(sp.error)}`} reintentar={() => sp.recargar()} />
    if (!sp.datos) return <TarjetaCargando />
    // R22f · Sin las correcciones tampoco: la factura saldría como viene. Si no se pueden leer, lo dice.
    if (cr.error) return <ErrorConReintento mensaje={`No se han podido leer las correcciones: ${msg(cr.error)}`} reintentar={() => cr.recargar()} />
    if (!cr.datos) return <TarjetaCargando />
    // A32 · Desde diciembre de 2026, sin saber qué cobros ya tienen factura no se revisa ni se emite: lo dice.
    if (sinCegid && fc.error) return <ErrorConReintento mensaje={`No se ha podido leer qué cobros ya tienen factura: ${msg(fc.error)}`} reintentar={() => fc.recargar()} />
    if (sinCegid && !fc.datos) return <TarjetaCargando />
    // R22c · De cada línea, el día de su cobro y la cuenta de su mandato; de cada cliente, la dirección de su ficha.
    const { de, revision } = armarLaRevision(inc.datos ?? new Map(), cgAntes.datos?.facturas ?? [])!
    // R22f · Los trabajadores de cada cliente, por su código de Cegid. Si no se pueden leer, no se proponen (se escriben).
    const trabajadores = new Map<number, string[]>()
    for (const [party, codigo] of d.datos!.codigoCliente) { const ts = tw.datos?.get(party); if (ts?.length) trabajadores.set(codigo, [...(trabajadores.get(codigo) ?? []), ...ts]) }
    const emisor = emisorQbo(d.datos!.empresa, lg.datos?.logo ?? null)
    // R23u · Todas las facturas del mes que se revisan (la serie 1, Contasimple y las simplificadas) y las que faltan.
    const todasRevisar = [...revision.facturas, ...(otras?.facturas ?? [])]
    const faltan = sinRevisar(todasRevisar, revisiones).length
    const desgloseTexto = desglose(revision.facturas.length, otras?.contasimple.length ?? 0, otras?.simplificadas.length ?? 0)
    if (emitiendo === clave) return (
      <EmitirQbo empresa={{ id: empresa.id, nombre: empresa.nombre }} accountId={accountId!} mes={mes} serie="1" revision={revision} emisor={emisor}
        direcciones={de.direcciones} quien={userName ?? null} sinRevisar={mesSumied ? { faltan, de: todasRevisar.length } : null}
        alVolver={() => { setEmitiendo(null); recargar() }} />
    )
    return (
      <RevisarFacturas empresa={empresa.nombre} mes={mes} emisor={emisor} revision={revision} direcciones={de.direcciones} cuentas555={c555.datos ?? null}
        resumen={<ResumenDelMes empresa={{ id: empresa.id, nombre: empresa.nombre }} mes={mes} porAnadir={todo.porAnadir} paraQbo={paraQbo} logo={logoAlPulsar} retiene={tabla.retiene} />}
        otras={otras ? { facturas: otras.facturas, notas: otras.notas, desglose: desgloseTexto } : null}
        paso4={{ totalCent: todo.paso4.serie1.totalCent, facturas: todo.paso4.serie1.facturas }}
        alVolver={() => { setRevisando(null); setRevisarDesde(null) }}
        revisiones={revisiones} vistoBueno={vbL.datos ? { quien: vbL.datos.quien, at: vbL.datos.at } : null} inicial={revisarDesde}
        alRevisar={async (f, estado, texto) => {
          // R23u · Una simplificada la decidió una persona en Pendientes: ya está revisada al decidir, no se apunta aquí.
          if (f.serie === 'S') throw new Error('Esta factura simplificada ya está revisada: la decidió una persona en Pendientes. Si está mal, se cambia allí.')
          const dicho = await revisarFactura(empresa.id, mes, f.serie, f.cliente.codigo, f.mandadoCent, estado, texto); rv.recargar(); return dicho
        }}
        alSuplido={async (f, linea, cent, texto) => { const dicho = await marcarSuplido(empresa.id, mes, f.serie, f.cliente.codigo, linea, cent, texto); sp.recargar(); return dicho }}
        alQuitarSuplido={async (f, linea) => { const dicho = await deshacerSuplido(empresa.id, mes, f.serie, f.cliente.codigo, linea); sp.recargar(); return dicho }}
        alCorregir={async (f, linea, c) => { const dicho = await guardarCorreccion(empresa.id, mes, f.serie, f.cliente.codigo, linea, c); cr.recargar(); return dicho }}
        alDeshacer={async (f, linea, tipo) => { const dicho = await deshacerCorreccion(empresa.id, mes, f.serie, f.cliente.codigo, linea, tipo); cr.recargar(); return dicho }}
        trabajadores={trabajadores}
        clientes={cg.datos.clientes.map((c) => ({ codigo: c.codigo, nombre: c.nombre }))}
        alCambiarCliente={async (f, a) => { const dicho = await cambiarClienteCegid(empresa.id, mes, f.serie, f.cliente.codigo, a); md.recargar(); cr.recargar(); sp.recargar(); rv.recargar(); vbL.recargar(); return dicho }}
        alRepartir={async (_f, linea, a, cent) => { const dicho = await repartirCobroCegid(empresa.id, mes, linea, a, cent); md.recargar(); rv.recargar(); vbL.recargar(); return dicho }}
        correccionesMes={{ este: contarCorrecciones(cr.datos, sp.datos), antes: crAntes.datos?.n ?? null }}
        alTodoCorrecto={async () => {
          // El mismo visto bueno del paso 4 (conta_factura_visto_bueno), con el total y las facturas del paso 4.
          const dicho = await todoCorrecto(empresa.id, mes, '1', todo.paso4!.serie1.totalCent, todo.paso4!.serie1.facturas)
          // R23u · Y el de Contasimple (serie 3), con sus facturas revisadas: el mismo que pide «Emitir» para la serie 3.
          const c3 = otras?.contasimple ?? []
          const dicho3 = c3.length ? await todoCorrecto(empresa.id, mes, '3', c3.reduce((t, x) => t + x.totalCent, 0), c3.length) : null
          const todoDicho = dicho3 ? `${dicho} Contasimple (serie 3): ${dicho3}` : dicho
          frase('vb', { estado: 'bien', frase: todoDicho }); vbL.recargar()
          return todoDicho
        }}
        alBajarPdf={() => bajarPdfFacturas(revision, de, emisor)}
        alBajarExcel={async () => {
          // R23f · Con el número y la fecha de cada factura emitida delante («Por emitir» si aún no lo está). R23u · Las 212.
          const em = await emitidasDeTodas()
          const todas = todasDeLaRevision(revision)
          const filas = filasExcelConNumero(todas, em)
          const f = exportarTabla('xlsx', { nombre: nombreFicheroFacturas, titulo: em.size ? 'Facturas' : 'Facturas borrador', subtitulo: `${empresa.nombre} · ${mesLargo(mes)}`,
            columnas: COLUMNAS_EXCEL_CON_NUMERO.map((t) => ({ titulo: t, cifra: ['Base', 'IVA %', 'IVA', 'Retención', 'Suplido', 'Total'].includes(t) })), filas })
          return f ? `Bajado: ${f}, ${filas.length} líneas de ${todas.length} facturas${em.size ? `, ${em.size} ya con su número y su fecha` : ''}.` : 'No había nada que bajar.'
        }} />
    )
  }
  const resolver = (c: CasoVista, f: string, deshacer: ComoSeDeshace | null = null) =>
    setResueltos((r) => ({ clave, casos: new Map(r.clave === clave ? r.casos : []).set(c.clave, { caso: { ...c, resuelto: true, hecho: f, acciones: [] }, frase: f, deshacer }) }))
  // «Dejar para después» se guarda (conta_factura_dejar, la 1826) con el mes que se está facturando.
  const dejar = (c: { clave: string; tipo: CasoVista['tipo']; cliente: string | null; importeCent: number }, motivo: string) =>
    dejarParaDespues({ empresa: empresa.id, clave: c.clave, tipo: c.tipo, mes, cliente: c.cliente, importeCent: c.importeCent, motivo })
  const guardadoDe = (k: string) => misDejados.find((p) => p.clave === k) ?? null
  // R23t · «Dejar para después» de un caso nuevo que Sumied ya guardó solo: se quita lo guardado por Sumied y se deja a
  // propósito, con el motivo de quien lo deja (la base no deja dos pendientes vivos de un mismo caso).
  const dejarAProposito = async (c: { clave: string; tipo: CasoVista['tipo']; cliente: string | null; importeCent: number }, motivo: string) => {
    const g = guardadoDe(c.clave)
    if (g && esFueraDeLoMandado(g.motivo)) await deshacerPendiente(g.id)
    return dejar(c, motivo)
  }
  const vista = (c: (typeof todo.casos)[number]): CasoVista => {
    const acciones = armarAcciones(c.clave)
    const aMano = acciones.some((a) => a.efecto.que === 'facturar_a_mano' && a.efecto.cliente == null) ? 'concepto_cliente' as const
      : acciones.some((a) => a.efecto.que === 'facturar_a_mano' || a.efecto.que === 'concepto_a_mano') ? 'concepto' as const
      : acciones.some((a) => a.efecto.que === 'atar_a_mano') ? 'cliente' as const : null
    const g = guardadoDe(c.clave)
    // R21f · Lo que quedó fuera de lo mandado lo guarda Sumied, no una persona: no se dice «dejado por» ni se deshace.
    const fueraDeLoMandado = !!g && esFueraDeLoMandado(g.motivo)
    // R23t · Lo que espera al banco no tiene botones: no hay nada que decidir hasta que entre el abono.
    if (c.estado === 'esperando') return { ...c, acciones: [], resuelto: false, aMano: null, deshacer: false, hecho: null }
    return { ...c, acciones, resuelto: false, aMano, deshacer: !!g && !fueraDeLoMandado,
      hecho: c.estado === 'pendiente' && g ? `En Pendientes: lo dejó ${g.dejadoPor ?? 'alguien'} el ${diaYHora(g.dejadoAt)}.` : null }
  }
  const armarAcciones = (k: string) => todo.acciones.get(k) ?? []

  // R23t · Con «Facturar con Sumied», las frases de los casos sin «Cegid» (enPalabrasDeQbo): los conceptos y los clientes son de QBO.
  const palabras = (c: CasoVista): CasoVista => (mesSumied ? { ...c, tipoTexto: enPalabrasDeQbo(c.tipoTexto), frase: enPalabrasDeQbo(c.frase), propuesta: enPalabrasDeQbo(c.propuesta),
    falta: enPalabrasDeQbo(c.falta), hecho: enPalabrasDeQbo(c.hecho), acciones: c.acciones.map((a) => ({ ...a, texto: enPalabrasDeQbo(a.texto) })) } : c)
  const casosVista: CasoVista[] = [...todo.casos.map(vista), ...[...misResueltos.values()].map((x) => x.caso)].map(palabras)
  // R23t · «Otro concepto»: todos los conceptos de QBO leídos, los más usados en las facturas del año primero.
  // A01 · Los de la empresa que se factura (su ficha de conceptos y sus facturas), con la serie de su tabla.
  const conceptos = cg.datos?.conceptos.length ? conceptosParaElegir(cg.datos.conceptos, cg.datos.facturas, tabla) : tabla.retiene ? [] : CONCEPTOS
  // A09 · «Repartir» un cobro del banco en varias líneas: la propuesta sale de su última factura de 2026 de Cegid (lo leído), y la
  // retención de cada servicio, de sus facturas de 2026 (la última línea de ese concepto) o de su concepto.
  const facturasLeidas = cg.datos?.facturas ?? []
  const repartir = {
    retiene: tabla.retiene,
    propuesta: (cliente: number, cobroCent: number) => propuestaDeSuFactura(facturasLeidas, cliente, cobroCent, tabla.retiene),
    retencionHabitual: (cliente: number, concepto: string) => {
      if (!tabla.retiene) return false
      const ls = retencionesDe2026(facturasLeidas.filter((f) => f.cliente === cliente)).get(`${cliente}|${concepto}`)
      return ls?.length ? ls[ls.length - 1].con : conceptoDeCodigo(concepto, tabla)?.retencion === 'segun_cobro' ? true : null
    },
    nuncaRetiene: (concepto: string) => !tabla.retiene || conceptoDeCodigo(concepto, tabla)?.retencion === 'no',
  }
  /** R21t · Elegir el concepto con su «Texto en la factura», y decirlo con contenido: concepto, texto e importe. */
  const elegirConTexto = async (c: CasoVista, que: 'cobro' | 'suscripcion', gcId: string, concepto: string, textoFactura: string | undefined) => {
    const t = textoAGuardar(textoFactura)
    await elegirConceptoCegid(empresa.id, que, gcId, concepto, t)
    // El nombre de la tabla de la empresa («Otros trámites y gestiones»); si no lo tiene, el de su ficha de conceptos.
    const nombre = tabla.cegid[concepto]?.nombre ?? conceptos.find((o) => o.codigo === concepto)?.nombre ?? null
    return fraseConcepto(concepto, nombre, t, c.importeCent)
  }
  const alAccion = async (k: string, a: Accion, aMano?: { concepto?: string; cliente?: number; titular?: string; cuenta?: string; texto?: string; nota?: string; textoFactura?: string }) => {
    const c = casosVista.find((x) => x.clave === k)
    if (!c) return
    const e = a.efecto
    if (e.que === 'dejar') {
      setOcupado(k); frase(k, { estado: 'trabajando', frase: 'Guardando…' })
      try { const r = await dejarAProposito(c, e.motivo); frase(k, { estado: 'bien', frase: r.frase }); pd.recargar() }
      catch (er) { frase(k, { estado: 'mal', frase: msg(er) }) } finally { setOcupado(null) }
      return
    }
    const hacer = async (): Promise<string> => {
      switch (e.que) {
        case 'atar': return atarFichaCegid(empresa.id, e.partyId, e.codigo, e.como)
        case 'atar_a_mano': if (!aMano?.cliente) throw new Error('Escribe el código del cliente.'); return atarFichaCegid(empresa.id, e.partyId, aMano.cliente, 'a_mano')
        case 'paga_factura': return decidirBancoCegid(empresa.id, e.clave, 'paga_factura', null, e.cliente, null, e.factura, sinCegid)
        case 'facturar': return decidirBancoCegid(empresa.id, e.clave, 'facturar', e.concepto, e.cliente, null, null, sinCegid)
        case 'facturar_a_mano': {
          const cli = aMano?.cliente ?? e.cliente
          if (!aMano?.concepto || !cli) throw new Error('Para facturar, elige el concepto y escribe el código del cliente.')
          return decidirBancoCegid(empresa.id, e.clave, 'facturar', aMano.concepto, cli, null, null, sinCegid)
        }
        case 'concepto': return elegirConTexto(c, e.elegir.que, e.elegir.gcId, e.concepto, aMano?.textoFactura ?? e.texto)
        case 'concepto_a_mano': if (!aMano?.concepto) throw new Error('Elige el concepto.'); return elegirConTexto(c, e.elegir.que, e.elegir.gcId, aMano.concepto, aMano.textoFactura ?? e.texto)
        case 'releer': return leerTodoCegid(empresa.id, anio, (f) => frase(k, { estado: 'trabajando', frase: f }))
        case 'suplido_recibido': {
          const t = (aMano?.titular ?? '').trim()
          if (!t) throw new Error('Escribe a nombre de quién es el suplido: el cliente o la sociedad para la que es el trámite.')
          return suplidoRecibidoBanco(empresa.id, e.clave, t, aMano?.cuenta || null)
        }
        case 'aceptar_retencion': return aceptarRetencion(empresa.id, e.gcId, e.con, e.baseCent)
        // A09 · Un cobro del banco repartido en varias líneas (como su factura de Cegid, o a mano).
        case 'partir': return partirCobroBanco(empresa.id, e.clave, e.cliente, e.lineas)
        case 'no_es_cobro': return decidirBancoCegid(empresa.id, e.clave, 'no_es_cobro', null, null, null, null, sinCegid)
        case 'simplificada': {
          const t = (aMano?.texto ?? '').trim()
          if (!t) throw new Error('Escribe qué se cobró: es lo que sale en la línea de la factura simplificada.')
          return simplificadaBanco(empresa.id, e.clave, t, (aMano?.nota ?? '').trim() || null)
        }
      }
    }
    setOcupado(k); frase(k, { estado: 'trabajando', frase: 'Apuntando…' })
    try {
      const f = await hacer()
      // Si estaba en Pendientes, sale de ahí y se factura en este mes (conta_factura_resolver_pendiente).
      const g = guardadoDe(k)
      // R23m · «Es un suplido recibido» ya lo saca de Pendientes en el servidor (y abre su 555, si es nueva).
      // R23n · «Factura simplificada», igual: la base ya lo saca de Pendientes.
      const f2 = g && e.que !== 'suplido_recibido' && e.que !== 'simplificada' ? `${f} ${await resolverPendiente(g.id, mes)}` : f
      if (e.que === 'suplido_recibido') { c555.recargar(); pd.recargar() }
      if (e.que === 'simplificada') pd.recargar()
      frase(k, null)
      // F3b-2 · Cómo se deshace lo decidido (en «Decidido hoy»): la decisión del banco, el suplido del banco o el concepto de GoCardless.
      resolver(c, f2, ['facturar', 'facturar_a_mano', 'paga_factura', 'no_es_cobro', 'partir'].includes(e.que) ? { que: 'banco' }
        : e.que === 'suplido_recibido' ? { que: 'suplido' }
        : e.que === 'concepto' || e.que === 'concepto_a_mano' ? { que: 'concepto', elegir: e.elegir }
        : e.que === 'atar' || e.que === 'atar_a_mano' ? { que: 'ficha' } : null)
      recargar()
    } catch (er) { frase(k, { estado: 'mal', frase: msg(er) }) } finally { setOcupado(null) }
  }
  const dejarTodos = async () => {
    const quedan = todo.casos.filter((c) => c.estado === 'por_resolver' || c.estado === 'nuevo')
    let hechos = 0
    setOcupado('casos')
    try {
      for (const c of quedan) { await dejarAProposito(c, c.frase); hechos += 1 }
      frase('casos', { estado: 'bien', frase: `Dejados para después ${hechos} ${hechos === 1 ? 'caso' : 'casos'}: quedan en «Pendientes», fuera de esta factura.` })
    } catch (er) { frase('casos', { estado: 'mal', frase: `Dejados ${hechos} de ${quedan.length}. Se ha parado: ${msg(er)}` }) } finally { setOcupado(null); pd.recargar() }
  }
  // F3e · «Volver a leer»: GoCardless y ERP10, cada uno por su lado (si uno falla, el otro sigue), y la frase dice cómo ha ido
  // cada uno, también el banco y la tarjeta (se leen solos cada hora). El 12/12 un fallo de GoCardless dejó ERP10 sin leer.
  const leerErp10 = async (avance: (x: string) => void): Promise<Lectura> => {
    const antes = new Set((cg.datos?.clientes ?? []).map((c) => c.codigo))
    try {
      await leerTodoCegid(empresa.id, anio, avance)
      if (!accountId) throw new Error('Sin cuenta.')
      const ahora = await leerCodigosErp10(accountId, empresa.id)
      return { que: 'erp10', bien: true, nuevos: [...ahora].filter((c) => !antes.has(c)).length }
    } catch (er) { return { que: 'erp10', bien: false, porque: msg(er) } }
  }
  const preparar = async () => {
    const trabajando = (x: string) => frase('preparar', { estado: 'trabajando', frase: x })
    trabajando('Leyendo GoCardless…')
    const gc: Lectura = await leerGocardless(empresa.id).then(() => ({ que: 'gocardless', bien: true }) as const, (er) => ({ que: 'gocardless', bien: false, porque: msg(er) }) as const)
    const erp = await leerErp10(trabajando)
    const banco: Lectura = { que: 'banco', at: await leerUltimaLectura(empresa.id).then((x) => x.bancoAt, () => null) }
    frase('preparar', fraseLecturas([gc, erp, banco]))
    recargar()
  }
  const releerErp10 = async () => {
    frase('preparar', { estado: 'trabajando', frase: 'Leyendo ERP10…' })
    frase('preparar', fraseLecturas([await leerErp10((x) => frase('preparar', { estado: 'trabajando', frase: x }))]))
    recargar()
  }
  const coincide = () => {
    if (!todo.paso4) return
    const s = todo.paso4.serie1
    frase('vb', { estado: 'trabajando', frase: 'Apuntando el visto bueno…' })
    // El visto bueno se guarda (conta_factura_visto_bueno_dar): uno vivo por mes y serie; el de antes queda guardado.
    darVistoBueno(empresa.id, mes, '1', s.totalCent, s.facturas)
      .then((f) => { frase('vb', { estado: 'bien', frase: `${f} Manda tú el listado en PDF a QBO: Sumied no manda correos.` }); vbL.recargar() })
      .catch((er: unknown) => frase('vb', { estado: 'mal', frase: msg(er) }))
  }
  const comprobar = async () => {
    frase('comprobar', { estado: 'trabajando', frase: 'Leyendo de Cegid las facturas emitidas…' })
    try {
      await leerTodoCegid(empresa.id, anio, (x) => frase('comprobar', { estado: 'trabajando', frase: x }))
      setComprobado(clave)
      frase('comprobar', null)
    } catch (er) { frase('comprobar', { estado: 'mal', frase: `No se ha podido leer de Cegid: ${msg(er)}` }) } finally { cg.recargar() }
  }
  // R21e · El mes aún sin cobros (diciembre antes del 4): se dice lo que GoCardless tiene previsto y se abre en el paso 1.
  const nombreDelMes = mesLargo(mes).split(' de ')[0]
  const sinCobros = todo.cuadre.cobradoCent === 0 && !todo.paso4
    ? `${nombreDelMes[0].toUpperCase()}${nombreDelMes.slice(1)} aún no tiene cobros.${pv.datos && pv.datos.cargos
      ? ` GoCardless tiene previsto cobrar ${euros(pv.datos.cent)} en ${pv.datos.cargos} ${pv.datos.cargos === 1 ? 'cargo' : 'cargos'}${pv.datos.primero ? `, el primero el ${pv.datos.primero.slice(8, 10)}/${pv.datos.primero.slice(5, 7)}` : ''}.` : ''} Cuando cobre, empieza por el paso 1.`
    : null
  // R23o · El visto bueno de QBO, en una frase, para el paso 3 de Sumied: dado (de estas mismas facturas), de otras cifras
  // (se dio antes de un cambio: hay que volver a darlo) o falta.
  const fraseVistoBueno = (): Frase => {
    const vb = vbL.datos
    const s1 = todo.paso4?.serie1 ?? null
    if (!vb) return { estado: 'mal', frase: 'Falta el visto bueno de QBO: se da en «Revisar las facturas», con «Todo correcto».' }
    if (s1 && vb.totalCent === s1.totalCent && vb.facturas === s1.facturas) {
      return { estado: 'bien', frase: `QBO ha dado el visto bueno${vb.quien ? ` (${vb.quien})` : ''}: ${vb.facturas} ${vb.facturas === 1 ? 'factura' : 'facturas'}, ${euros(vb.totalCent)}.` }
    }
    return { estado: 'mal', frase: `El visto bueno de QBO era de ${vb.facturas} ${vb.facturas === 1 ? 'factura' : 'facturas'} y ${euros(vb.totalCent)}, y ahora son ${s1?.facturas ?? 0} y ${euros(s1?.totalCent ?? 0)}: hay que volver a darlo en «Revisar las facturas».` }
  }
  const paso5Frase: Frase | null = fraseDe('comprobar') ?? (todo.paso5 ? (todo.paso5.faltan.length
    ? { estado: 'mal', frase: `Están ${todo.paso5.estan} facturas y faltan ${todo.paso5.faltan.length}: estas no están en Cegid con su cliente, su serie y su importe.` }
    : { estado: 'bien', frase: `Están las ${todo.paso5.estan} facturas en Cegid, cada una con su cliente, su serie y su importe.` }) : null)

  const paso = pasoVisto
  const lo = todo.lo
  const bloqueoEmitir = lo ? porQueNoEmitir(lo, euros) : null
  const pantalla = (
    <FacturarMes empresa={empresa.nombre} mes={mes} meses={meses} alCambiarMes={(m) => ir(rutaFacturarMes(params.get('empresa'), m))}
      soloPasos={lo ? (paso === 2 ? [2] : [3, 4, 5]) : null} bloqueoEmitir={bloqueoEmitir}
      sinCobros={sinCobros}
      revisar={todo.paso4 ? { facturas: todo.paso4.serie1.facturas + (otras?.facturas.length ?? 0),
        desglose: otras?.facturas.length ? desglose(todo.paso4.serie1.facturas, otras.contasimple.length, otras.simplificadas.length) : null,
        alAbrir: () => { setRevisando(clave); window.scrollTo({ top: 0 }) } } : null}
      pasos={todo.pasos} preparar={{ frase: fraseDe('preparar'), alPulsar: () => void preparar() }}
      casos={casosVista} ocupado={ocupado} frases={Object.fromEntries(Object.entries(frases).filter(([k]) => k.startsWith(`${clave}|`))
        .map(([k, v]) => [k.slice(clave.length + 1), mesSumied ? { ...v, frase: enPalabrasDeQbo(v.frase) } : v]))}
      conceptos={conceptos} alAccion={(k, a, x) => void alAccion(k, a, x)} cuentas555={c555.datos ?? null}
      repartir={repartir}
      alDeshacer={(k) => {
        const g = guardadoDe(k)
        if (!g) return
        setOcupado(k)
        deshacerPendiente(g.id).then((f) => { frase(k, { estado: 'bien', frase: f }); pd.recargar() })
          .catch((er: unknown) => frase(k, { estado: 'mal', frase: msg(er) })).finally(() => setOcupado(null))
      }}
      alDejarTodos={() => void dejarTodos()}
      cuadre={todo.cuadre} sinLinea={todo.cobrosPorMandar}
      serie1={todo.paso4?.serie1 ?? null} vistoBueno={fraseDe('vb')} alCoincide={coincide}
      serie3={todo.paso4?.serie3 ?? null}
      contasimple={{ cuotas: plan.vueltas['3'].lineas, cent: plan.vueltas['3'].cent }}
      comprobar={{ frase: paso5Frase, faltan: todo.paso5?.faltan ?? null, alPulsar: () => void comprobar() }}
      pendientes={todo.pendientes.map((p) => ({ clave: p.clave, mes: p.mes, cliente: p.cliente, importeCent: p.importeCent,
        // R21h · El motivo, con las palabras de hoy de su tarjeta (sin el texto técnico que se guardó) y sin repetir «Quedó fuera…».
        motivo: ((m: string) => (mesSumied ? enPalabrasDeQbo(m) : m))([todo.casos.find((c) => c.clave === p.clave)?.frase ?? p.motivo, todo.casos.find((c) => c.clave === p.clave)?.falta ?? '']
          .join(' ').replace(/\s*Quedó fuera de lo mandado a Cegid\.?/g, '').trim()) }))}
      conError={[...(rv.datos?.values() ?? [])].filter((x) => x.estado === 'error').map((x) => ({ clave: `${x.serie}|${x.cliente}`,
        cliente: `${cg.datos?.clientes.find((c) => c.codigo === x.cliente)?.nombre ?? `Cliente ${x.cliente} de Cegid`} (${x.cliente})`, importeCent: x.totalCent,
        frase: x.frase ?? '', quien: x.quien }))}
      alVerFactura={(k) => { setRevisarDesde(k); setRevisando(clave); window.scrollTo({ top: 0 }) }}
      sumied={mesSumied ? { alEmitir: () => { setEmitiendo(clave); window.scrollTo({ top: 0 }) } } : null}
      relacion={mesSumied ? { alAbrir: () => { setViendoRelacion(clave); window.scrollTo({ top: 0 }) } } : null}
      envio={mesSumied ? { alAbrir: () => { setEnviando(clave); window.scrollTo({ top: 0 }) } } : null}
      conSumied={mesSumied && em.datos ? { vistoBueno: fraseVistoBueno(), emitidas: em.datos.emitidas, sinPdf: em.datos.sinPdf,
        resumen: <ResumenDelMes empresa={{ id: empresa.id, nombre: empresa.nombre }} mes={mes} porAnadir={todo.porAnadir} paraQbo={paraQbo} logo={logoAlPulsar} retiene={tabla.retiene} compacto /> } : null}
      alResolverPendiente={(k) => { setPasoF3({ clave, paso: 2 }); setTimeout(() => document.getElementById(`r21-caso-${k}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }), 50) }} />
  )
  // Apagado (meses de Cegid), la pantalla de siempre.
  if (!lo) return pantalla
  // F3c-1 · El paso 2: los cobros de «Falta decidir» del paso 1, cada uno en su caso de r21, con su propuesta y su porqué.
  const fechaCegid = (n: number | null) => (n == null ? null : `${String(n).slice(0, 4)}-${String(n).slice(4, 6)}-${String(n).slice(6, 8)}`)
  const facturasAntes: FacturaAntes[] = (cg.datos?.facturas ?? []).map((f) => ({ cliente: f.cliente, fecha: fechaCegid(f.fecha), totalCent: Math.round(Number(f.total ?? 0) * 100),
    conceptos: [...new Set((f.lineas ?? []).map((l) => String(l.codigoConcepto ?? '').trim()).filter(Boolean))] }))
  const motor = bp.datos?.motor ?? new Map<string, { porque: string | null; ordenante: string | null; fecha: string }>()
  const partyDeGc = new Map<string, string>([...(base?.facturas ?? []).map((f) => [f.cobro.gcId, f.ficha.partyId] as const),
    ...(base?.pendientes ?? []).filter((x) => x.ficha).map((x) => [x.cobro.gcId, x.ficha!.partyId] as const),
    ...(base?.sinFactura ?? []).filter((x) => x.ficha).map((x) => [x.cobro.gcId, x.ficha!.partyId] as const)])
  const f2 = faltaDecidir({ lo, casos: todo.casos.map((c) => ({ clave: c.clave, tipo: c.tipo, cliente: c.cliente, frase: enPalabrasDeQbo(c.frase) ?? c.frase, falta: enPalabrasDeQbo(c.falta),
      propuesta: enPalabrasDeQbo(c.propuesta) })), partyDeGc,
    banco: (planesBanco ?? []).map((x) => ({ clave: x.cobro.clave, fecha: x.cobro.fecha, cent: Math.round(x.cobro.importe * 100), codigo: x.cobro.codigo, texto: x.cobro.texto,
      porque: motor.get(x.cobro.clave)?.porque ?? null, ordenante: motor.get(x.cobro.clave)?.ordenante ?? null })),
    decisionesAntes: (bp.datos?.decisiones ?? []).flatMap((d) => { const m = motor.get(d.clave); return m ? [{ ...d, ordenante: m.ordenante, fecha: m.fecha }] : [] }),
    facturas: facturasAntes, bitrix: bp.datos?.bitrix ?? [], nombresCegid: new Map((cg.datos?.clientes ?? []).map((c) => [c.codigo, c.nombre])), conceptos, tabla })
  const esBanco = (k: string) => /^(mov|tpv):/.test(k)
  const principal = (k: string) => armarAcciones(k).find((a) => a.principal && a.efecto.que !== 'dejar' && a.efecto.que !== 'atar_a_mano' && a.efecto.que !== 'facturar_a_mano' && a.efecto.que !== 'concepto_a_mano') ?? null
  const accionDe = (k: string, que: string) => armarAcciones(k).find((a) => a.efecto.que === que) ?? null
  const puede = (c: CasoF3) => {
    const p = c.propuesta
    return { aceptar: !!(esBanco(c.clave) && p?.cliente != null && p.concepto) || (!esBanco(c.clave) && !!principal(c.clave)),
      otroCliente: esBanco(c.clave) ? c.tipo != null && c.tipo !== 'paga_factura_antes' || p?.cliente != null : !!accionDe(c.clave, 'atar_a_mano'),
      otroServicio: esBanco(c.clave) ? p?.cliente != null : !!accionDe(c.clave, 'concepto_a_mano'),
      noEsCliente: esBanco(c.clave) && c.tipo != null,
      // F3b-2 · «Es un suplido recibido»: del banco y con tarjeta (conta_banco_suplido_recibido). De GoCardless aún no lo admite la base.
      suplido: esBanco(c.clave) && c.tipo != null }
  }
  const hacerF3 = (c: CasoF3, q: QueF3) => {
    const p = c.propuesta
    const k = c.clave
    if (!casosVista.some((x) => x.clave === k)) { frase(k, { estado: 'mal', frase: 'Este cobro aún no tiene caso en Sumied: vuelve a leer y, si sigue, avísanos.' }); return }
    const fallo = (t: string) => frase(k, { estado: 'mal', frase: t })
    if (q.que === 'dejar') {
      const a = accionDe(k, 'dejar') ?? { id: 'dejar', texto: 'Dejar para después', principal: false, efecto: { que: 'dejar' as const, motivo: `${c.quien}: ${euros(c.cent)} del ${c.fecha.slice(8, 10)}/${c.fecha.slice(5, 7)}, sin decidir.` } }
      return void alAccion(k, a)
    }
    if (q.que === 'no_es_cliente') return void alAccion(k, { id: 'no_es_cobro', texto: 'No es de un cliente', principal: false, efecto: { que: 'no_es_cobro', clave: k } })
    if (q.que === 'suplido') {
      if (!esBanco(k)) return fallo('Un suplido de GoCardless aún no se puede apuntar desde aquí: déjalo para después.')
      return void alAccion(k, { id: 'suplido', texto: 'Es un suplido recibido', principal: false, efecto: { que: 'suplido_recibido', clave: k, titular: q.titular } }, { titular: q.titular, cuenta: q.cuenta ?? undefined })
    }
    if (esBanco(k)) {
      if (q.que === 'aceptar') {
        if (p?.cliente == null || !p.concepto) return fallo('Falta el cliente o el servicio: elige en «Cambiar».')
        return void alAccion(k, { id: 'f3-aceptar', texto: 'Aceptar', principal: true, efecto: { que: 'facturar', clave: k, cliente: p.cliente, concepto: p.concepto } })
      }
      const cliente = q.que === 'otro_cliente' ? q.cliente : p?.cliente ?? null
      const concepto = q.que === 'otro_servicio' ? q.concepto : p?.concepto ?? null
      if (!cliente) return fallo('Elige antes el cliente («Otro cliente…»).')
      if (!concepto) return fallo('Ahora elige el servicio («Otro servicio…»).')
      return void alAccion(k, { id: 'f3-cambiar', texto: 'Facturar', principal: true, efecto: { que: 'facturar_a_mano', clave: k, cliente, concepto } }, { cliente, concepto })
    }
    if (q.que === 'aceptar') { const a = principal(k); return a ? void alAccion(k, a) : fallo('No hay nada que aceptar: elige en «Cambiar».') }
    if (q.que === 'otro_cliente') { const a = accionDe(k, 'atar_a_mano'); return a ? void alAccion(k, a, { cliente: q.cliente }) : fallo('Aquí no se puede cambiar el cliente.') }
    if (q.que === 'otro_servicio') { const a = accionDe(k, 'concepto_a_mano'); return a ? void alAccion(k, a, { concepto: q.concepto, textoFactura: q.texto ?? undefined }) : fallo('Aquí no se puede cambiar el servicio.') }
  }
  // F3b-2 · «Deshacer» también para GoCardless: el concepto elegido (desde diciembre, conta_gc_concepto_deshacer). Lo que no se deshace
  // aquí (unir una ficha a un cliente) dice dónde se cambia.
  const puedeDeshacerla = (x: Resuelto) => !!x.deshacer && (x.deshacer.que === 'banco' || x.deshacer.que === 'suplido' || (x.deshacer.que === 'concepto' && sinCegid))
  const decididos: DecididoF3[] = [...misResueltos.values()].map((x) => ({ clave: x.caso.clave, fecha: x.caso.fecha, cent: x.caso.importeCent, frase: enPalabrasDeQbo(x.frase) ?? x.frase,
    concepto: x.caso.cliente ?? '', puedeDeshacer: puedeDeshacerla(x),
    dondeDeshacer: x.deshacer?.que === 'ficha' ? 'Se cambia en la ficha del cliente' : x.deshacer?.que === 'concepto' ? 'Se cambia eligiendo otro concepto' : undefined }))
  const deshacerF3 = (d: DecididoF3) => {
    const x = misResueltos.get(d.clave)
    const como = x?.deshacer
    if (!como) return
    setOcupado(d.clave); frase(`hecho|${d.clave}`, { estado: 'trabajando', frase: 'Deshaciendo…' })
    const hacer = como.que === 'concepto' ? deshacerConceptoGc(empresa.id, como.elegir.que, como.elegir.gcId, mes)
      : como.que === 'suplido' ? deshacerSuplidoBanco(empresa.id, d.clave)
      : deshacerDecisionBanco(empresa.id, d.clave)
    hacer.then((f) => { frase(`hecho|${d.clave}`, null); setResueltos((r) => { const m = new Map(r.casos); m.delete(d.clave); return { clave: r.clave, casos: m } }); frase(d.clave, { estado: 'bien', frase: f }); recargar() })
      .catch((er: unknown) => frase(`hecho|${d.clave}`, { estado: 'mal', frase: msg(er) })).finally(() => setOcupado(null))
  }
  // F3b-2 · «Completar la ficha»: la ficha del cliente, en sus datos de contacto; al volver (a este paso), el mes se apunta otra vez solo.
  const completarFicha = (c: CasoF3) => {
    const party = c.ficha?.partyId
    if (!party) { const a = principal(c.clave) ?? accionDe(c.clave, 'dejar'); if (a) void alAccion(c.clave, a); return }
    const volver = `${rutaFacturarMes(empresa.id, mes)}&paso=2`
    ir(`${rutaClienteGestoria(party, empresa.id)}&pestana=contacto&volver=${encodeURIComponent(volver)}`)
  }
  // F3b-2 · «Es el cliente N»: la ficha sin número es el cliente N de Cegid (conta_cegid_atar); el mes se vuelve a apuntar.
  const esElCliente = (c: CasoF3, n: number) => {
    const party = c.ficha?.partyId
    if (!party) return
    setOcupado(c.clave); frase(c.clave, { estado: 'trabajando', frase: 'Apuntando…' })
    atarFichaCegid(empresa.id, party, n, 'a_mano')
      .then((f) => { frase(c.clave, { estado: 'bien', frase: f }); recargar() })
      .catch((er: unknown) => frase(c.clave, { estado: 'mal', frase: msg(er) })).finally(() => setOcupado(null))
  }
  const aceptarTodos = async (cs: readonly CasoF3[]) => { for (const c of cs) { hacerF3(c, { que: 'aceptar' }); await new Promise((r) => setTimeout(r, 0)) } }
  const frasesF3 = Object.fromEntries(Object.entries(frases).filter(([k]) => k.startsWith(`${clave}|`)).map(([k, v]) => [k.slice(clave.length + 1), { ...v, frase: enPalabrasDeQbo(v.frase) ?? v.frase }]))
  const paso2 = (
    <FaltaDecidir nombreMes={mesLargo(mes).split(' de ')[0].toLowerCase()} casos={conLoQueFalta(f2.casos, emi.datos ?? new Map(), cls.datos ?? new Map())} cobrosMes={lo.total.cobros} decididos={decididos} frases={frasesF3} ocupado={ocupado}
      puede={puede} conceptosDe={(c) => conceptosDelCliente(c.propuesta?.cliente ?? null, facturasAntes, conceptos.map((x) => ({ codigo: x.codigo, nombre: x.nombre })))}
      alHacer={hacerF3} alAceptarTodos={(cs) => void aceptarTodos(cs)} alDeshacer={deshacerF3}
      textoDato={(c) => principal(c.clave)?.texto ?? accionDe(c.clave, 'dejar')?.texto ?? null}
      alCompletarFicha={completarFicha} alEsElCliente={esElCliente} cuentas555={c555.datos ?? null}
      alSeguir={() => { setPasoF3({ clave, paso: 3 }); window.scrollTo({ top: 0 }) }} />
  )
  // F3b-2 · El paso 3 «Revisar y emitir» desde diciembre: lo que se va a emitir ya, con su visto bueno, y después enviarlo. Hasta
  // noviembre, lo de antes (pantalla, con sus pasos 3 a 5).
  const bajarExcelFacturas = async (revision: ReturnType<typeof armarRevision>) => {
    const emitidasYa = await emitidasDeTodas()
    const todas = todasDeLaRevision(revision)
    const filas = filasExcelConNumero(todas, emitidasYa)
    const f = exportarTabla('xlsx', { nombre: nombreFicheroFacturas, titulo: emitidasYa.size ? 'Facturas' : 'Facturas borrador', subtitulo: `${empresa.nombre} · ${mesLargo(mes)}`,
      columnas: COLUMNAS_EXCEL_CON_NUMERO.map((t) => ({ titulo: t, cifra: ['Base', 'IVA %', 'IVA', 'Retención', 'Suplido', 'Total'].includes(t) })), filas })
    return f ? `Bajado: ${f}, ${filas.length} líneas de ${todas.length} facturas.` : 'No había nada que bajar.'
  }
  const paso3 = (() => {
    if (!sinCegid) return null
    if (sp.error || cr.error || fc.error || inc.error) return <div className="f3-aviso" data-tono="mal" role="alert" data-prueba="paso3-error" style={{ marginTop: 14 }}>No se puede leer lo que se va a emitir: {msg(sp.error ?? cr.error ?? fc.error ?? inc.error)}</div>
    const x = !lg.datos && !lg.error ? null : armarLaRevision(inc.datos ?? new Map(), cgAntes.datos?.facturas ?? [])
    if (!x || !inc.datos || (anioAntes && !cgAntes.datos && !cgAntes.error)) return <div className="f3-caja f3e-cargando" role="status" data-prueba="paso3-leyendo">Leyendo lo que se va a emitir…</div>
    const emisor = emisorQbo(d.datos!.empresa, lg.datos?.logo ?? null)
    const conError = x.revision.facturas.filter((f) => f.lineas.length && estadoDe(f, revisiones).que === 'error')
    const bloqueo = bloqueoEmitir ?? (conError.length ? `${conError.length === 1 ? 'Hay 1 factura marcada' : `Hay ${conError.length} facturas marcadas`} con «Hay un error» (${conError.map((f) => f.cliente.nombre).slice(0, 3).join(', ')}${conError.length > 3 ? '…' : ''}): ábrela${conError.length === 1 ? '' : 's'} con «Ver» y corrígela${conError.length === 1 ? '' : 's'}.` : null)
    const fechaGc = new Map((d.datos?.cobros ?? []).map((c) => [c.gcId, c.fecha] as const))
    return (
      <RevisarYEmitir key={clave} empresa={{ id: empresa.id, nombre: empresa.nombre }} accountId={accountId!} mes={mes} nombreMes={mesLargo(mes).split(' de ')[0].toLowerCase()}
        revision={x.revision} emisor={emisor} quien={userName ?? null} bloqueo={bloqueo}
        vistoBueno={vbL.datos ?? null}
        alVistoBueno={async (cent, n) => { const f = await darVistoBueno(empresa.id, mes, '1', cent, n); vbL.recargar(); return f }}
        alVer={(k) => { setRevisarDesde(k); setRevisando(clave); window.scrollTo({ top: 0 }) }}
        alBajarPdf={() => bajarPdfFacturas(x.revision, x.de, emisor)} alBajarExcel={() => bajarExcelFacturas(x.revision)}
        fechaCobro={(g) => fechaGc.get(g) ?? null}
        alCompletarCorreos={() => { setEnviando(clave); window.scrollTo({ top: 0 }) }}
        alEmitido={recargar} />
    )
  })()
  // F3 · Con «Facturar con Sumied», el marco de 3 pasos: el 1 «Lo cobrado»; el 2 y el 3, lo de hoy hasta sus PR.
  return (
    <>
    {mesSinCegid(mes) && <ListoFacturar company={empresa.id} mes={mes} />}
    <MarcoTresPasos mes={mes} nombreMes={mesLargo(mes).split(' de ')[0].toLowerCase()} meses={meses} alCambiarMes={(m) => ir(rutaFacturarMes(params.get('empresa'), m))}
      paso={paso} alPaso={(x) => { setPasoF3({ clave, paso: x }); window.scrollTo({ top: 0 }) }} lo={lo} deNota={deNota}
      facturas={todo.paso4 ? todo.paso4.serie1.facturas + (otras?.facturas.length ?? 0) : null}
      leidoAt={ul.datos?.at ?? null}
      // F3b-1 · Si no se ha podido apuntar lo cobrado en lo que se emite, se dice aquí (regla 8); «Volver a leer» lo intenta otra vez.
      volverALeer={{ frase: fraseDe('preparar') ?? (ad.error ? { estado: 'mal', frase: `No se ha podido apuntar lo cobrado en lo que se emite: ${ad.error}` } : null), alPulsar: () => void preparar() }}
      avisoErp10={cg.datos ? avisoErp10(cg.datos.leidoAt) : null} alLeerErp10={() => void releerErp10()}
      alDeshacer={async (a) => {
        const r = a.deshacer.que === 'correccion' ? await deshacerCorreccion(empresa.id, mes, '1', a.deshacer.cliente, a.deshacer.clave, 'no_se_factura')
          : a.deshacer.que === 'suplido_banco' ? await deshacerSuplidoBanco(empresa.id, a.deshacer.clave)
          // F3b-2 · «No es de un cliente» del banco sí se deshace: con la decisión del banco (vuelve a «Falta decidir»).
          : await deshacerDecisionBanco(empresa.id, a.deshacer.clave)
        cr.recargar(); recargar()
        return r
      }}
      otroPaso={pantalla} paso2={paso2} paso3={paso3} />
    </>
  )
}
