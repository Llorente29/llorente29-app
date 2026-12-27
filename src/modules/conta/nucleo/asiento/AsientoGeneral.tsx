// src/modules/conta/nucleo/asiento/AsientoGeneral.tsx
//
// K12 · El asiento general, copia de ERP10 (maqueta nucleo_19, aprobada el 22/11; captura erp10/04). Sustituye a la
// ficha del asiento del núcleo (N08): con el interruptor encendido y en el ordenador. La del móvil y la del
// interruptor apagado se quedan como están (Julio, 22/11). Hecha con las piezas comunes (nucleo/piezas):
//   · la ventana «Asiento general», con la pestaña «Apuntes» abajo (sin «Analítica»: nuestra rejilla ya la lleva);
//   · la barra: guardar, cancelar, nuevo, ← →, y «Documento»;
//   · «Datos asiento»: tipo de introducción y periodo (grises: los pone el programa), documento (el número, gris), la
//     fecha y el concepto, con su ⊕ para «Otros datos» (tercero, documento externo y fecha del documento);
//   · «Apuntes», uno por fila (subcuenta y nombre, concepto, local, marca, plataforma, debe y haber), y debajo la línea
//     que se edita, con «saldo a la fecha»; Intro la sube; la nueva trae en ámbar lo que falta para cuadrar;
//   · los totales: debe, haber y descuadre. Con descuadre no se graba y el descuadre va en ámbar, sin frase;
//   · «Observaciones» y el documento a la derecha («Adjuntar el documento»), con el separador que se mueve.
// La serie es la del asiento a mano, fija (sin casilla). Uno nuevo se graba como hasta hoy (las filas y validar); uno
// validado a mano se cambia mientras el IVA de su trimestre no esté presentado (conta_asiento_modificar, el mismo
// número). Los que vienen de otro sitio (una factura, el banco, las ventas) se ven aquí y se cambian en su ficha.

import { useLeer } from '@/modules/conta/libros/contexto'
import { facturaDelAsiento } from '@/modules/conta/services/ventasService'
import { FranjaIvaPresentado } from '@/modules/conta/diseno/CandadoIva'
import { useIvaPresentado } from '@/modules/conta/hooks/useIvaPresentado'
import { candadoDelAsiento, mensajePresentado } from '@/modules/conta/lib/ivaPresentado'
import { avisoYaEnErp10 } from '@/modules/conta/erp10/salidaSola'
import { FranjaErp10 } from '@/modules/conta/nucleo/ficha/FranjaErp10'
import { useLineaErp10 } from '@/modules/conta/nucleo/ficha/useLineaErp10'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { rutaAsiento, rutaFacturaVenta, rutaLibroDiario, rutaNuevoAsiento } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { CrearDesdeBuscador } from '@/modules/conta/plan/CrearDesdeBuscador'
import { useConPropias } from '@/modules/conta/marco/nuevo/contexto'
import { useAvisoSalir } from '@/modules/conta/diseno/plantillas/avisoSalir'
import { useNombreDePestana, useSeVe } from '@/modules/conta/diseno/plantillas/pestana'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { atajoDeSubcuenta } from '@/modules/conta/lib/asientoNucleo'
import { fechaEscrita, fechaVista } from '@/modules/conta/nucleo/ficha/teclas'
import { anular, cuentasDeApunte, leerEjercicios, localesDeLaCuenta, validar, type CuentaPlan, type EjercicioLibro } from '@/modules/conta/services/diarioService'
import { asientosDeAlLado } from '@/modules/conta/services/asientoNucleoService'
import {
  SERIE_ASIENTO_GENERAL, cambiarValidado, grabarNuevo, guardarJustificante, leerAsientoGeneral, marcasDeLaCuenta, plataformasDeLaCuenta,
  saldoALaFecha, sePuedeCambiar, tercerosDeLaCuenta, type AsientoGeneral as Asiento, type Opcion,
} from '@/modules/conta/services/asientoGeneralService'
import { documentoDelAsiento } from '@/modules/conta/nucleo/listado/servicio'
import { claseDeFichero, motivoExpedida } from '@/modules/conta/lib/expedidaPdf'
import { useFicheroElegido } from '@/modules/conta/libro/ficheroElegido'
import { Barra, Bloque, BotonMas, Casilla, OtrosDatos, Ventana } from '@/modules/conta/nucleo/piezas/Ventana'
import { CasillaLupa } from '@/modules/conta/nucleo/piezas/Lupa'
import { ConDocumento, DocumentoDerecha } from '@/modules/conta/nucleo/piezas/Documento'
import { Lineas, type Columna } from '@/modules/conta/nucleo/piezas/Lineas'
import { CasillaImporte } from '@/modules/conta/nucleo/piezas/Importe'
import { formatoImporte as cifra, siguienteEscribible } from '@/modules/conta/nucleo/piezas/logica'
import { aLineas, apunteVacio, deLineas, lineaVacia, porQueNoSeGraba, problemasDeLaLinea, subirLinea, totalesDe, type ApunteEd } from './asientoGeneral'
import './asientoGeneral.css'
import { ArrowLeft, ArrowRight, BookOpen, Ban, Copy, Ellipsis, FilePlus2, FileText, Paperclip, Pencil, Plus, Save, X } from 'lucide-react'
import { useAnalitica } from '@/modules/conta/marco/nuevo/contexto'
import { NOMBRE_SERIE } from '@/modules/conta/lib/libro'
import { useAspectoNuevo } from '@/modules/conta/piel/useAspecto'
import { EnLaBarra } from '@/modules/conta/piel/barraPartida/BarraPartida'
import { BarraHerramientas, BarraTeclas, Boton, BotonBarra, Campo, Casilla as CasillaPiel, ConPdf, Fila, Recuadro, SeparadorBarra } from '@/modules/conta/piel/piezas'
import { ejesDelApunte, frasePie, fraseDePuesto, MAYOR_TECLA, type Puesto } from './asientoGeneralPiel'
import { PredefinidosYCopiar } from './PredefinidosYCopiar'
import './asientoGeneralPiel.css'

/** Lo menos que ocupa la pantalla sin plegar: lo que tiene a 1366 sin cortar ningún rótulo (la maqueta: 871 px; medido con el banco de pruebas). */
const MINIMO_PANTALLA = 860

interface Base {
  cuentas: CuentaPlan[]; ejercicios: EjercicioLibro[]
  locales: Opcion[]; marcas: Opcion[]; plataformas: Opcion[]; terceros: Opcion[]
}
type Cabecera = { fecha: string; concepto: string; notas: string; tercero: string | null; documento: string; fechaDocumento: string | null }
const cabeceraVacia = (hoy: string): Cabecera => ({ fecha: hoy, concepto: '', notas: '', tercero: null, documento: '', fechaDocumento: null })
type Aviso = { texto: string; tono: 'bien' | 'ambar' | 'gris'; id?: string }

/** Las casillas de la línea que se edita, en el orden de Intro (como ERP10). */
const EDICION = ['subcuenta', 'concepto', 'local', 'marca', 'plataforma', 'debe', 'haber'] as const
type CasillaEd = (typeof EDICION)[number]

export function AsientoGeneral({ entryId, alCompleta }: { entryId?: string; alCompleta?: () => void }) {
  const { accountId, cargando, userId, userName } = useCuentaConta()
  const { activa } = useEmpresas()
  const navegar = useNavigate()
  const location = useLocation()
  const seVe = useSeVe()
  useConPropias()
  const hoy = hoyEnMadrid()
  // D2c · La piel nueva (el interruptor de cada persona): otra cara, la misma lógica. Sin él, lo de hoy tal cual.
  const pielNueva = useAspectoNuevo()
  const analitica = useAnalitica()
  const ficheroPiel = useRef<HTMLInputElement>(null)
  const [filaPiel, setFilaPiel] = useState<number | null>(null)
  // D4a · «Predefinidos» y «Copiar» (solo con la piel, en uno nuevo): cuál está abierto.
  const [eligiendo, setEligiendo] = useState<'predefinido' | 'copiar' | null>(null)

  const [base, setBase] = useState<Base | null>(null)
  const [existente, setExistente] = useState<Asiento | null | 'no'>(entryId ? null : 'no')
  const [puedeLeido, setPuede] = useState<{ id: string; puede: boolean; porque: string | null } | null>(null)
  const [fallo, setFallo] = useState<string | null>(null)
  const [aviso, setAviso] = useState<Aviso | null>((location.state as { aviso?: Aviso } | null)?.aviso ?? null)
  const [vuelta, setVuelta] = useState(0)

  useEffect(() => {
    if (cargando || !accountId || !activa) return
    let vivo = true
    Promise.all([
      cuentasDeApunte(accountId, activa.id), leerEjercicios(accountId, activa.id), localesDeLaCuenta(accountId),
      marcasDeLaCuenta(accountId), plataformasDeLaCuenta(accountId), tercerosDeLaCuenta(accountId),
      entryId ? leerAsientoGeneral(accountId, activa.id, entryId) : Promise.resolve(null),
    ]).then(([cuentas, ejercicios, locales, marcas, plataformas, terceros, a]) => {
      if (!vivo) return
      const locs: Opcion[] = [...locales.map((l, i) => ({ id: l.id, codigo: String(i + 1), descripcion: l.nombre })), { id: 'comun', codigo: 'C', descripcion: 'Común a todos los locales' }]
      setBase({ cuentas, ejercicios, locales: locs, marcas, plataformas, terceros })
      setExistente(entryId ? a ?? 'no' : 'no')
    }, (e: unknown) => { if (vivo) setFallo(e instanceof Error ? e.message : String(e)) })
    return () => { vivo = false }
  }, [accountId, activa, cargando, entryId, vuelta])

  const asiento = existente && existente !== 'no' ? existente : null
  const aMano = !!asiento && asiento.estado === 'validado' && asiento.origen === 'manual'
  useEffect(() => {
    if (!asiento || !aMano) return
    let vivo = true
    const id = asiento.id
    sePuedeCambiar(id).then((x) => { if (vivo) setPuede({ id, ...x }) }, (e: unknown) => { if (vivo) setPuede({ id, puede: false, porque: e instanceof Error ? e.message : String(e) }) })
    return () => { vivo = false }
  }, [asiento, aMano])
  const puede = aMano && puedeLeido?.id === asiento?.id ? puedeLeido : null

  /** Qué se puede hacer: escribir uno nuevo, cambiar uno validado a mano, validar uno propuesto, o solo verlo. */
  const modo: 'nuevo' | 'cambiar' | 'validar' | 'ver' = !entryId ? 'nuevo'
    : !asiento ? 'ver'
      : asiento.estado === 'validado' && asiento.origen === 'manual' && puede?.puede ? 'cambiar'
        : asiento.estado === 'propuesto' || asiento.estado === 'borrador' ? 'validar' : 'ver'
  const escribe = modo === 'nuevo' || modo === 'cambiar'

  // ── Lo que se escribe ──
  const [cab, setCab] = useState<Cabecera>(cabeceraVacia(hoy))
  const [fechaTexto, setFechaTexto] = useState<string | null>(null)
  const [apuntes, setApuntes] = useState<ApunteEd[]>([])
  const [ed, setEd] = useState<ApunteEd>(apunteVacio())
  const [en, setEn] = useState<number | null>(null)
  const [propuesto, setPropuesto] = useState<'debe' | 'haber' | null>(null)
  const [otros, setOtros] = useState(false)
  const [intentado, setIntentado] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [pdf, elegirPdf] = useFicheroElegido()
  const [adjuntando, setAdjuntando] = useState(false)
  const [original, setOriginal] = useState<string>('')

  // Lo guardado, a la pantalla (al abrir uno y al volver a leerlo): al pintar, en cuanto llega otro.
  const [puesto, setPuesto] = useState<Asiento | null>(null)
  if (asiento && puesto !== asiento) {
    setPuesto(asiento)
    setCab({ ...asiento.cabecera })
    setApuntes(deLineas(asiento.lineas))
    setEd(apunteVacio(asiento.cabecera.concepto)); setEn(null); setPropuesto(null); setIntentado(false)
    setOriginal(JSON.stringify({ c: asiento.cabecera, l: deLineas(asiento.lineas) }))
  }

  const porCodigo = useMemo(() => new Map((base?.cuentas ?? []).map((c) => [c.code, c])), [base])
  const porId = useMemo(() => new Map((base?.cuentas ?? []).map((c) => [c.id, c])), [base])
  const digitos = base?.cuentas[0]?.code.length ?? 8
  const plan = useMemo(() => (base?.cuentas ?? []).map((c) => ({ code: c.code, nombre: c.oficial })), [base])
  const registrosCuenta = useMemo(() => (base?.cuentas ?? []).map((c) => ({ id: c.id, codigo: c.code, descripcion: c.oficial })), [base])
  /**
   * X21 · «No está: crear la …» en la lupa de la cuenta (F4): las dos casillas de «Añadir subcuenta» sin salir del asiento.
   * La creada entra en la lista de esta pantalla y queda elegida en el apunte (se había perdido con el asiento de ERP10, K12).
   */
  const crearCuenta = (q: string, elegir: (r: { id: string; codigo: string; descripcion: string }) => void) => (activa
    ? <CrearDesdeBuscador accountId={accountId} companyId={activa.id} q={q} quien={userName ?? null}
        alCrear={(c) => {
          setBase((x) => (x && !x.cuentas.some((y) => y.id === c.id)
            ? { ...x, cuentas: [...x.cuentas, { id: c.id, code: c.code, nombre: c.name, oficial: c.name }].sort((a, b) => a.code.localeCompare(b.code)) } : x))
          elegir({ id: c.id, codigo: c.code, descripcion: c.name })
        }} />
    : null)
  const nombreDe = (lista: readonly Opcion[] | undefined, id: string | null) => (id ? lista?.find((o) => o.id === id)?.descripcion ?? '' : '')

  const t = totalesDe(apuntes)
  const ejercicio = base?.ejercicios.find((e) => cab.fecha >= e.inicio && cab.fecha <= e.fin) ?? null
  const hayCambios = modo === 'nuevo' ? (cab.concepto.trim() !== '' || apuntes.length > 0)
    : modo === 'cambiar' && JSON.stringify({ c: cab, l: apuntes }) !== original

  // El saldo a la fecha de la subcuenta de la línea que se edita.
  const [saldoLeido, setSaldo] = useState<{ clave: string; valor: number | null } | null>(null)
  const claveSaldo = `${ed.cuentaId}:${cab.fecha}`
  useEffect(() => {
    if (!accountId || !activa || !ed.cuentaId) return
    let vivo = true
    const clave = `${ed.cuentaId}:${cab.fecha}`
    saldoALaFecha(accountId, activa.id, ed.cuentaId, cab.fecha).then((x) => { if (vivo) setSaldo({ clave, valor: x }) }, () => { if (vivo) setSaldo({ clave, valor: null }) })
    return () => { vivo = false }
  }, [accountId, activa, ed.cuentaId, cab.fecha])
  const saldo = ed.cuentaId && saldoLeido?.clave === claveSaldo ? saldoLeido.valor : null

  // El documento: el guardado del asiento, o el elegido para uno nuevo.
  type Doc = { url: string; foto: boolean; titulo: string }
  const [docLeido, setDoc] = useState<{ clave: string; doc: Doc | null } | null>(null)
  const claveDoc = `${entryId}:${vuelta}`
  useEffect(() => {
    if (!accountId || !entryId) return
    let vivo = true
    const clave = `${entryId}:${vuelta}`
    documentoDelAsiento(accountId, entryId).then((d) => { if (vivo) setDoc({ clave, doc: d }) }, () => { if (vivo) setDoc({ clave, doc: null }) })
    return () => { vivo = false }
  }, [accountId, entryId, vuelta])
  const doc: Doc | null | undefined = !entryId ? null : docLeido?.clave === claveDoc ? docLeido.doc : docLeido?.doc ?? undefined
  const documento = pdf ? { url: pdf.url, foto: !!claseDeFichero(pdf.fichero.name, pdf.fichero.type)?.startsWith('image/'), titulo: pdf.fichero.name } : doc

  const limpiar = () => {
    setCab(cabeceraVacia(hoy)); setFechaTexto(null); setApuntes([]); setEd(apunteVacio()); setEn(null); setPropuesto(null)
    setIntentado(false); setFallo(null); elegirPdf(null); setOtros(false)
  }
  const { pedirSalir, aviso: dialogoSalir } = useAvisoSalir({
    hay: hayCambios, cambios: hayCambios ? [{ campo: 'asiento', etiqueta: 'El asiento', antes: '', ahora: cab.concepto || 'sin concepto' }] : [],
    donde: cab.concepto ? `Asiento · ${cab.concepto}` : 'Asiento nuevo',
    onGuardar: async () => (await guardar()) ? true : (fallo ?? 'No se ha guardado.'),
    onDescartar: () => { if (modo === 'nuevo') limpiar(); else setVuelta((v) => v + 1) },
  })
  useNombreDePestana(asiento ? `Asiento · ${asiento.numero ? `${asiento.serie} / ${asiento.numero}` : asiento.cabecera.concepto}` : cab.concepto ? `Asiento · ${cab.concepto}` : 'Asiento nuevo')

  // ← →: el de antes y el de después.
  const [lado, setLado] = useState<{ antes: string | null; despues: string | null }>({ antes: null, despues: null })
  useEffect(() => {
    if (!accountId || !activa || existente === null) return
    let vivo = true
    asientosDeAlLado(accountId, activa.id, asiento ? { id: asiento.id, fecha: asiento.cabecera.fecha } : null).then((x) => { if (vivo) setLado(x) }, () => undefined)
    return () => { vivo = false }
  }, [accountId, activa, existente, asiento])
  const ir = (id: string | null) => { if (id) pedirSalir(() => navegar(rutaAsiento(id))) }

  // ── El foco y el teclado ──
  const ventana = useRef<HTMLDivElement>(null)
  // El foco va ya si la casilla existe (las teclas pueden llegar seguidas: la siguiente tiene que caer en la nueva); si
  // aún no está pintada («Otros datos» al abrirse), en cuanto se pinte.
  const enfocar = (sel: string) => {
    const el = ventana.current?.querySelector<HTMLElement>(sel)
    if (el) el.focus(); else window.setTimeout(() => ventana.current?.querySelector<HTMLElement>(sel)?.focus(), 0)
  }
  const enfocarEd = (c: CasillaEd) => enfocar(`#ag-ed-${c}`)
  useEffect(() => { if (modo === 'nuevo' && base) enfocar('#ag-fecha') }, [modo, base])

  function subir(): boolean {
    if (problemasDeLaLinea(ed).length) { enfocarEd(ed.cuentaId ? 'debe' : 'subcuenta'); return false }
    const r = subirLinea(apuntes, ed, en)
    setApuntes(r.apuntes); setEd(r.nueva); setPropuesto(r.propuesto); setEn(null)
    enfocarEd('subcuenta')
    return true
  }
  function siguienteEd(c: CasillaEd) {
    if (c === 'debe' && ed.debe.trim() && !(propuesto === 'debe' && !ed.cuentaId)) { subir(); return }
    // D2c · Con la piel, la analítica apagada no se pinta: Intro salta lo que no está (sin la piel, está todo).
    const i = siguienteEscribible(EDICION.map((x) => ({ escribible: !pielNueva || !!ventana.current?.querySelector(`#ag-ed-${x}`) })), EDICION.indexOf(c))
    if (i === 'fin') { subir(); return }
    enfocarEd(EDICION[i])
  }
  const teclaEd = (c: CasillaEd, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return
    e.preventDefault()
    // En la subcuenta, con la línea vacía: guarda si cuadra (como ERP10); si no, el descuadre ya está en ámbar.
    if (c === 'subcuenta' && lineaVacia(ed, propuesto)) { if (en === null) void guardarYSiguiente(); return }
    siguienteEd(c)
  }
  const cambiaEd = (x: Partial<ApunteEd>) => {
    setEd((a) => ({ ...a, ...x }))
    if (propuesto && (x.debe !== undefined || x.haber !== undefined)) setPropuesto(null)
  }
  const elegirFila = (i: number) => {
    if (!escribe) return
    setEn(i); setEd({ ...apuntes[i] }); setPropuesto(null); enfocarEd('subcuenta')
  }
  const quitarFila = (i: number) => {
    setApuntes((ls) => ls.filter((_, j) => j !== i))
    if (en === i) { setEn(null); setEd(apunteVacio(cab.concepto)) }
  }
  const teclaCabecera = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key !== 'Enter' || e.ctrlKey || e.altKey || e.metaKey) return
    const campos = [...ventana.current!.querySelectorAll<HTMLInputElement>('[data-cab]')].filter((x) => !x.readOnly)
    const k = campos.indexOf(e.target as HTMLInputElement)
    if (k < 0) return
    e.preventDefault()
    if (k < campos.length - 1) campos[k + 1].focus(); else enfocarEd('subcuenta')
  }

  // ── Guardar ──
  async function guardar(): Promise<{ id: string; texto: string; validado: boolean } | false> {
    setIntentado(true); setFallo(null)
    if (!accountId || !activa || !base || !escribe) return false
    // Lo que quedó escrito abajo sin subir, sube antes de guardar (si está completo).
    let lista = apuntes
    // K12b · Lo escrito abajo con un problema (un importe dudoso, sin subcuenta) no se deja atrás: no se guarda nada.
    if (!lineaVacia(ed, propuesto) && problemasDeLaLinea(ed).length) { enfocarEd(ed.cuentaId ? (ed.debe.trim() ? 'debe' : 'haber') : 'subcuenta'); return false }
    if (!lineaVacia(ed, propuesto) && !problemasDeLaLinea(ed).length) { const r = subirLinea(apuntes, ed, en); lista = r.apuntes; setApuntes(lista); setEd(r.nueva); setEn(null); setPropuesto(r.propuesto) }
    const no = porQueNoSeGraba(cab, lista)
    if (no.length) { if (no[0] === 'concepto') enfocar('#ag-concepto'); else if (no[0] === 'fecha') enfocar('#ag-fecha'); return false }
    if (!ejercicio) { setFallo(`No hay ejercicio para el ${fechaVista(cab.fecha)}: ábrelo en Ajustes › Ejercicio.`); return false }
    setOcupado(true)
    try {
      if (modo === 'cambiar' && asiento) {
        const r = await cambiarValidado(asiento.id, cab, aLineas(lista), userName)
        const x = { id: asiento.id, texto: r.texto, validado: true }
        setAviso({ texto: r.texto, tono: r.cambiado ? 'bien' : 'gris', id: asiento.id })
        setVuelta((v) => v + 1)
        return x
      }
      const r = await grabarNuevo(accountId, activa.id, ejercicio.id, cab, aLineas(lista), userName)
      let texto = r.validado
        ? `Guardado y validado: ${r.serie} / ${String(r.numero).padStart(4, '0')} · ${cab.concepto.trim()} · ${cifra(totalesDe(lista).debe)} al debe y al haber.`
        : `Guardado como borrador, sin validar: ${r.porque}`
      if (pdf && r.validado) {
        try { const j = await guardarJustificante(accountId, r.id, pdf.fichero, userName); texto += ` Justificante adjunto: ${j.nombre}.` }
        catch (e) { texto += ` El justificante no se ha adjuntado: ${motivoExpedida(e instanceof Error ? e.message : String(e))}.` }
      }
      setAviso({ texto, tono: r.validado ? 'bien' : 'ambar', id: r.id })
      return { id: r.id, texto, validado: r.validado }
    } catch (e) { setFallo(e instanceof Error ? e.message : 'No se ha guardado.'); return false }
    finally { setOcupado(false) }
  }
  async function guardarYSiguiente() {
    if (modo === 'validar') { await validarPropuesto(); return }
    const r = await guardar()
    if (!r || modo !== 'nuevo') return
    if (r.validado) { limpiar(); enfocar('#ag-fecha'); return }
    limpiar()
    navegar(rutaAsiento(r.id), { state: { aviso: { texto: r.texto, tono: 'ambar', id: r.id } } })
  }
  async function validarPropuesto() {
    if (!asiento) return
    setOcupado(true); setFallo(null)
    try {
      const v = await validar(asiento.id, userName)
      const a: Aviso = { texto: `Validado: ${v.serie} / ${String(v.numero).padStart(4, '0')} · ${asiento.cabecera.concepto} · ${cifra(t.debe)} al debe y al haber.`, tono: 'bien', id: asiento.id }
      setAviso(a)
      if (lado.despues) navegar(rutaAsiento(lado.despues), { state: { aviso: a } }); else setVuelta((x) => x + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : 'No se ha validado.') }
    finally { setOcupado(false) }
  }
  async function adjuntar(f: File) {
    if (modo === 'nuevo') { elegirPdf(f); return }
    if (!accountId || !asiento) return
    setAdjuntando(true); setFallo(null)
    try {
      const j = await guardarJustificante(accountId, asiento.id, f, userName)
      setAviso({ texto: j.yaEstaba ? `Ese justificante ya estaba adjunto: ${j.nombre}.` : `Justificante adjunto: ${j.nombre}.`, tono: 'bien', id: asiento.id })
      setVuelta((v) => v + 1)
    } catch (e) { setFallo(`El justificante no se ha adjuntado: ${motivoExpedida(e instanceof Error ? e.message : String(e))}.`) }
    finally { setAdjuntando(false) }
  }
  const [anulando, setAnulando] = useState(false)
  // X10f · Si ha salido a ERP10, y lo que se avisa al anular algo que ya está allí.
  const erp10 = useLineaErp10({ accountId, companyId: activa?.id ?? null, entryId: asiento?.id ?? null, validado: asiento?.estado === 'validado', fecha: asiento?.cabecera.fecha ?? null })
  // V01 · El asiento de una factura emitida no se anula aquí: se corrige desde ella. Ni el que ya es un contraasiento.
  const deFactura = !!asiento && (asiento.origen === 'customer_invoice' || asiento.origen === 'sales_day')
  const suFactura = useLeer(accountId && asiento && deFactura ? async () => ({ f: await facturaDelAsiento(accountId, asiento.id) }) : null, `${asiento?.id}:su-factura`)
  const facturaDe = suFactura.datos?.f && !suFactura.datos.f.cobro ? suFactura.datos.f : null
  // V04 · El candado del IVA: con el de su periodo presentado no se anula ni se cambia, y se dice.
  const iva = useIvaPresentado(activa?.id, asiento ? [Number(asiento.cabecera.fecha.slice(0, 4))] : [])
  const candado = asiento ? candadoDelAsiento({ fecha: asiento.cabecera.fecha, origen: asiento.origen, apuntes: asiento.lineas.map((l) => ({ cuenta: l.codigo, iva: null })) }, iva.presentados) : null
  const sePuedeAnular = asiento?.estado === 'validado' && !candado && asiento.origen !== 'reversal' && (!deFactura || (!!suFactura.datos && !facturaDe))
  const yaEnErp10 = erp10.datos ? avisoYaEnErp10(erp10.datos) : null
  const [motivo, setMotivo] = useState('')
  async function hacerAnular() {
    if (!asiento || !motivo.trim()) return
    setOcupado(true); setFallo(null)
    try {
      const r = await anular(asiento.id, motivo.trim(), null, userName)
      setAviso({ texto: `Anulado con el contraasiento ${r.serie} / ${String(r.numero).padStart(4, '0')} del ${fechaVista(r.fecha)}.`, tono: 'bien', id: r.contraasiento })
      setAnulando(false); setVuelta((x) => x + 1)
    } catch (e) { setFallo(e instanceof Error ? e.message : 'No se ha anulado.') }
    finally { setOcupado(false) }
  }

  // Esc: dejarlo sin guardar (con la pregunta si hay cambios). Intro fuera de una casilla: guardar o validar.
  const teclas = useRef<(e: globalThis.KeyboardEvent) => void>(() => undefined)
  useEffect(() => {
    teclas.current = (e) => {
      if (!seVe() || e.defaultPrevented) return
      const enCasilla = (e.target as HTMLElement)?.closest?.('input, select, textarea, button, [role="dialog"], tr[tabindex]')
      // Esc con «Otros datos» abierto lo cierra (aunque el foco esté fuera de la hoja); si no, deja el asiento.
      if (e.key === 'Escape' && otros) { e.preventDefault(); setOtros(false); return }
      if (e.key === 'Escape' && !anulando) { e.preventDefault(); pedirSalir(() => { limpiar(); navegar(rutaLibroDiario()) }); return }
      if (e.key === 'Enter' && !enCasilla && !e.altKey && !e.shiftKey && (modo === 'validar' || escribe)) { e.preventDefault(); void guardarYSiguiente() }
    }
  })
  useEffect(() => {
    const f = (e: globalThis.KeyboardEvent) => teclas.current(e)
    window.addEventListener('keydown', f)
    return () => window.removeEventListener('keydown', f)
  }, [])

  if (fallo && !base) return <div className="kp-ventana"><p className="kp-aviso" data-tono="ambar" role="alert">{fallo}</p></div>
  if (!base || existente === null) return <div className="kp-ventana" aria-busy="true" aria-label="Cargando el asiento"><p className="ag-cargando">Abriendo el asiento…</p></div>
  if (entryId && !asiento) return <div className="kp-ventana"><p className="kp-aviso" data-tono="ambar" role="alert">Ese asiento no existe o no es de esta empresa. <Link to={rutaNuevoAsiento()}>Escribir uno nuevo</Link></p></div>

  const estado = !asiento ? null
    : modo === 'validar' ? { texto: asiento.estado === 'propuesto' ? 'Propuesto: Intro lo valida.' : 'Borrador: Intro lo valida.', tono: 'ambar' as const }
      : asiento.estado === 'anulado' ? { texto: 'Anulado.', tono: 'gris' as const }
        : asiento.origen !== 'manual' ? { texto: 'Viene de su ficha: se cambia allí.', tono: 'gris' as const }
          : puede && !puede.puede ? { texto: puede.porque ?? 'No se puede cambiar.', tono: 'gris' as const } : null
  const descuadre = t.descuadre !== 0
  const ed1 = ed.cuentaId ? porId.get(ed.cuentaId) ?? null : null
  const cuentaDeFila = (a: ApunteEd) => (a.cuentaId ? porId.get(a.cuentaId) ?? porCodigo.get(a.codigo) : porCodigo.get(a.codigo)) ?? null

  const columnas: Columna[] = [
    { clave: 'subcuenta', titulo: <span className="ag-con-lupa-cabeza"><svg viewBox="0 0 24 24" width="12" height="12" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5" fill="none" stroke="currentColor" strokeWidth="2.6" /><path d="M15.5 15.5l5 5" stroke="currentColor" strokeWidth="2.8" strokeLinecap="round" /></svg>Subcuenta</span>, ancho: '92px' },
    { clave: 'nombre', titulo: '', ancho: '19%' },
    { clave: 'concepto', titulo: 'Concepto', ancho: '22%' },
    { clave: 'local', titulo: 'Local', ancho: '10%' },
    { clave: 'marca', titulo: 'Marca', ancho: '8%' },
    { clave: 'plataforma', titulo: 'Plataforma', ancho: '11%' },
    { clave: 'debe', titulo: 'Debe', cifra: true, ancho: '9%' },
    { clave: 'haber', titulo: 'Haber', cifra: true, ancho: '9%' },
  ]
  const celda = (a: ApunteEd, c: string, i: number) => {
    switch (c) {
      case 'subcuenta': return <span data-cuenta={cuentaDeFila(a)?.code}>{a.codigo}</span>
      case 'nombre': return cuentaDeFila(a)?.oficial ?? ''
      case 'concepto': return a.concepto
      case 'local': return nombreDe(base.locales, a.local)
      case 'marca': return nombreDe(base.marcas, a.marca)
      case 'plataforma': return nombreDe(base.plataformas, a.plataforma)
      case 'debe': return a.debe
      case 'haber': return <span className="ag-haber">{a.haber}{escribe && <button type="button" className="ag-quitar" aria-label={`Quitar la línea ${i + 1}`} tabIndex={-1} onClick={(e) => { e.stopPropagation(); quitarFila(i) }}>×</button>}</span>
      default: return null
    }
  }

  const dialogoAnular = anulando && asiento && (
    <div className="kp-lupa-velo" role="dialog" aria-modal="true" aria-labelledby="ag-anular">
      <div className="kp-lupa ag-confirmar">
        <header className="kp-lupa-titulo"><strong id="ag-anular">Anular el asiento {asiento.serie} / {String(asiento.numero ?? '').padStart(4, '0')}</strong></header>
        <div className="ag-confirmar-cuerpo">
          {yaEnErp10 && <p className="kp-aviso" data-tono="ambar" data-prueba="ya-en-erp10">{yaEnErp10}</p>}
          <Casilla rotulo="Por qué" htmlFor="ag-motivo"><input id="ag-motivo" autoFocus value={motivo} onChange={(e) => setMotivo(e.target.value)} /></Casilla>
          <div className="ag-confirmar-botones">
            <button type="button" className="kp-barra-mas" disabled={!motivo.trim() || ocupado} onClick={() => void hacerAnular()}>Anular</button>
            <button type="button" className="kp-barra-mas" onClick={() => setAnulando(false)}>Todavía no</button>
          </div>
        </div>
      </div>
    </div>
  )

  /**
   * D2c · La cara nueva (la pestaña «Asiento manual» de la maqueta aprobada el 06/12): «Introducción de asientos»; la
   * barra con guardar, cancelar, nuevo, ← →, el documento, Predefinidos y Copiar (D4a: en uno nuevo, ponen sus apuntes) y
   * Mayor (F5); el recuadro «Asiento» (tipo F8, periodo, serie, documento, fecha, concepto, documento externo y
   * observaciones); los apuntes a todo el alto; la línea que se edita abajo (cuenta con lupa, nombre, saldo, concepto,
   * la analítica encendida, debe, haber y «Añadir ↵»); los totales con el descuadre; y las teclas. La misma lógica: lo
   * que hace cada botón y cada tecla es lo de la cara de hoy.
   */
  function pintarConPiel() {
    const ejes = ejesDelApunte(analitica)
    const registrosEje = (e: 'local' | 'marca' | 'plataforma') => (e === 'local' ? base!.locales : e === 'marca' ? base!.marcas : base!.plataformas)
    const frase = escribe ? frasePie(t.descuadre, apuntes.length) : null
    const numero = asiento?.numero ? String(asiento.numero) : 'nuevo'
    const serie = asiento?.serie ?? SERIE_ASIENTO_GENERAL
    const nombreSerie = NOMBRE_SERIE[serie as keyof typeof NOMBRE_SERIE] ?? ''
    const cuentaMayor = ed1?.code ?? (filaPiel !== null && apuntes[filaPiel] ? cuentaDeFila(apuntes[filaPiel])?.code : undefined)
    const puedeAdjuntar = modo === 'nuevo' || (asiento?.origen === 'manual' && asiento.estado === 'validado')
    const columnasEd = `minmax(96px, 118px) minmax(90px, 1.1fr) minmax(76px, 96px) minmax(110px, 1fr)${ejes.map(() => ' minmax(84px, 118px)').join('')} minmax(84px, 104px) minmax(84px, 104px) 96px`
    const fecha = (x: string) => { const f = fechaEscrita(x, hoy); if (f) setCab((c) => ({ ...c, fecha: f })); setFechaTexto(null) }
    const avisos = estado || aviso || fallo
    const filaDe = (t: EventTarget): number | null => { const tr = (t as HTMLElement).closest<HTMLElement>('tr[data-fila]'); return tr ? Number(tr.dataset.fila) : null }

    const cuerpo = (
      <div className="agp-cuerpo">
        <Recuadro nombre="Asiento">
          <div onKeyDown={teclaCabecera} className="agp-cabecera">
            <Fila columnas="150px 88px 230px 92px 106px minmax(0, 1fr)">
              <Campo rotulo="Tipo de introducción"><CasillaPiel id="ag-tipo" readOnly tabIndex={-1} value="Asiento general" unidad="F8" title="F8 cambia a factura recibida o emitida" /></Campo>
              <Campo rotulo="Periodo"><CasillaPiel id="ag-periodo" codigo readOnly tabIndex={-1} value={ejercicio?.code ?? ''} title={ejercicio ? `Ejercicio ${ejercicio.code}` : 'Sin ejercicio'} /></Campo>
              <Campo rotulo="Serie">
                <span className="agp-serie"><CasillaPiel id="ag-serie" codigo readOnly tabIndex={-1} value={String(serie)} title="La serie del asiento a mano: fija" />
                  <CasillaPiel readOnly tabIndex={-1} aria-label="Nombre de la serie" value={nombreSerie} /></span>
              </Campo>
              <Campo rotulo="Documento"><CasillaPiel id="ag-documento" codigo readOnly tabIndex={-1} value={numero} /></Campo>
              <Campo rotulo="Fecha">
                <CasillaPiel id="ag-fecha" data-cab codigo readOnly={!escribe} viene={intentado && !/^\d{4}-\d{2}-\d{2}$/.test(cab.fecha) ? 'falta' : undefined}
                  value={fechaTexto ?? fechaVista(cab.fecha)} onChange={(e) => setFechaTexto(e.target.value)}
                  onBlur={() => { if (fechaTexto !== null) fecha(fechaTexto) }}
                  onKeyDown={(e) => { if (e.key === 'Enter' && fechaTexto !== null) fecha(fechaTexto) }} />
              </Campo>
              <span />
            </Fila>
            <Fila columnas="minmax(240px, 1fr) 150px minmax(180px, 1fr) auto">
              <Campo rotulo="Concepto del asiento">
                <CasillaPiel id="ag-concepto" data-cab readOnly={!escribe} viene={intentado && !cab.concepto.trim() ? 'falta' : undefined} value={cab.concepto}
                  onChange={(e) => {
                    const v = e.target.value
                    setEd((a) => (a.concepto === cab.concepto || !a.concepto.trim() ? { ...a, concepto: v } : a))
                    setCab((c) => ({ ...c, concepto: v }))
                  }} />
              </Campo>
              <Campo rotulo="Documento externo">
                <CasillaPiel id="ag-doc-externo" data-cab codigo readOnly={!escribe} value={cab.documento} onChange={(e) => setCab((c) => ({ ...c, documento: e.target.value }))} />
              </Campo>
              <Campo rotulo="Observaciones">
                <CasillaPiel id="ag-observaciones" data-cab readOnly={!escribe} placeholder={escribe ? 'opcional' : undefined} value={cab.notas} onChange={(e) => setCab((c) => ({ ...c, notas: e.target.value }))} />
              </Campo>
              <span className="agp-otros">
                <BotonMas etiqueta="Otros datos: tercero y fecha del documento" abierto={otros} hacer={() => setOtros((x) => !x)} />
                {otros && (
                  <OtrosDatos alCerrar={() => { setOtros(false); enfocar('#ag-concepto') }}>
                    <Casilla rotulo="Tercero" htmlFor="ag-tercero" gris={!escribe} className="kp-ancha">
                      <CasillaLupa id="ag-tercero" etiqueta="Tercero" registros={base!.terceros} valor={cab.tercero} gris={!escribe}
                        vista={(r) => r.descripcion} poner={(r) => setCab((c) => ({ ...c, tercero: r?.id ?? null }))} alIntro={() => enfocar('#ag-fecha-doc')} />
                    </Casilla>
                    <Casilla rotulo="Fecha del documento" htmlFor="ag-fecha-doc" gris={!escribe}>
                      <FechaLibre id="ag-fecha-doc" iso={cab.fechaDocumento} hoy={hoy} gris={!escribe} poner={(f) => setCab((c) => ({ ...c, fechaDocumento: f }))}
                        alIntro={() => { setOtros(false); enfocarEd('subcuenta') }} />
                    </Casilla>
                  </OtrosDatos>
                )}
              </span>
            </Fila>
          </div>
        </Recuadro>

        <section className="agp-apuntes" aria-label="Apuntes">
          <header className="agp-apuntes-cabeza">
            <h3>Apuntes</h3>
            {escribe && <span className="agp-pista">Intro en la línea de abajo la añade · doble clic en un apunte para corregirlo · Supr lo quita</span>}
          </header>
          <div className="agp-rejilla">
            <table className="agp-tabla" aria-label="Apuntes del asiento">
              <colgroup>
                <col style={{ width: 34 }} /><col style={{ width: 96 }} /><col /><col style={{ width: ejes.length > 1 ? '20%' : '28%' }} />
                {ejes.map((x) => <col key={x.eje} style={{ width: ejes.length > 1 ? 100 : 120 }} />)}
                <col style={{ width: 110 }} /><col style={{ width: 110 }} />{escribe && <col style={{ width: 28 }} />}
              </colgroup>
              <thead>
                <tr>
                  <th scope="col">#</th><th scope="col">Cuenta</th><th scope="col">Nombre</th><th scope="col">Concepto</th>
                  {ejes.map((x) => <th key={x.eje} scope="col">{x.nombre}</th>)}
                  <th scope="col" data-numero="si">Debe</th><th scope="col" data-numero="si">Haber</th>{escribe && <th scope="col"><span className="cx-oculto">Quitar</span></th>}
                </tr>
              </thead>
              <tbody onClick={(e) => {
                const q = (e.target as HTMLElement).closest<HTMLElement>('[data-quitar]')
                if (q) { quitarFila(Number(q.dataset.quitar)); setFilaPiel(null); return }
                const i = filaDe(e.target); if (i !== null) setFilaPiel(i)
              }}
                onDoubleClick={(e) => { const i = filaDe(e.target); if (i !== null) elegirFila(i) }}
                onKeyDown={(e) => {
                  const i = filaDe(e.target)
                  if (i === null || !(e.target as HTMLElement).matches('tr')) return
                  if (e.key === 'Enter' && !e.ctrlKey) { e.preventDefault(); elegirFila(i) }
                  else if (e.key === 'Delete' && escribe) { e.preventDefault(); quitarFila(i); setFilaPiel(null) }
                  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    const j = Math.max(0, Math.min(apuntes.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1)))
                    setFilaPiel(j); (e.currentTarget.children[j] as HTMLElement | undefined)?.focus()
                  }
                }}>
                {apuntes.map((a, i) => (
                  <tr key={i} data-fila={i} data-cuenta={cuentaDeFila(a)?.code} aria-selected={filaPiel === i || en === i || undefined} data-corrigiendo={en === i ? 'si' : undefined}
                    tabIndex={0} title={escribe ? 'Doble clic o Intro: corregirlo · Supr: quitarlo' : undefined}>
                    <td className="agp-n">{i + 1}</td>
                    <td data-mono="si">{a.codigo}</td>
                    <td className="agp-corta" title={cuentaDeFila(a)?.oficial}>{cuentaDeFila(a)?.oficial ?? ''}</td>
                    <td className="agp-corta" title={a.concepto}>{a.concepto}</td>
                    {ejes.map((x) => <td key={x.eje} className="agp-corta">{nombreDe(registrosEje(x.eje), a[x.eje]) || <span className="agp-raya">—</span>}</td>)}
                    <td data-mono="si" data-numero="si">{a.debe}</td>
                    <td data-mono="si" data-numero="si">{a.haber}</td>
                    {escribe && <td className="agp-td-quitar"><button type="button" className="agp-quitar" data-quitar={i} aria-label={`Quitar la línea ${i + 1}`} title="Quitar (Supr)" tabIndex={-1}><X size={13} aria-hidden="true" /></button></td>}
                  </tr>
                ))}
                {apuntes.length === 0 && <tr><td className="agp-vacia" colSpan={6 + ejes.length + (escribe ? 1 : 0)}>{escribe ? 'Escribe el primer apunte en la línea de abajo: la cuenta (F4 la busca), el concepto y el importe.' : 'Sin apuntes.'}</td></tr>}
              </tbody>
            </table>
          </div>
          {escribe && (
            <div className="agp-linea" data-cuenta={ed1?.code} aria-label={en === null ? 'El apunte nuevo' : `Corrigiendo el apunte ${en + 1}`} role="group">
              <div className="agp-linea-fila" style={{ gridTemplateColumns: columnasEd }}>
                <label className="agp-rotulo" htmlFor="ag-ed-subcuenta">Cuenta</label><span className="agp-rotulo">Nombre</span>
                <span className="agp-rotulo" data-numero="si">Saldo</span><label className="agp-rotulo" htmlFor="ag-ed-concepto">Concepto</label>
                {ejes.map((x) => <label key={x.eje} className="agp-rotulo" htmlFor={`ag-ed-${x.eje}`}>{x.nombre}</label>)}
                <label className="agp-rotulo" htmlFor="ag-ed-debe" data-numero="si">Debe</label><label className="agp-rotulo" htmlFor="ag-ed-haber" data-numero="si">Haber</label><span />
                <span className="agp-caja agp-con-lupa">
                  <CasillaLupa id="ag-ed-subcuenta" etiqueta="Cuenta" registros={registrosCuenta} valor={ed.cuentaId}
                    resolver={(texto) => { const a = atajoDeSubcuenta(texto, digitos, plan); const c = a.codigo ? registrosCuenta.find((r) => r.codigo === a.codigo) ?? null : null; return { registro: c, abrir: !c } }}
                    poner={(r) => cambiaEd({ cuentaId: r?.id ?? null, codigo: r?.codigo ?? '' })} alIntro={() => siguienteEd('subcuenta')}
                    crear={crearCuenta}
                    teclas={(e) => teclaEd('subcuenta', e)} />
                </span>
                <CasillaPiel id="ag-ed-nombre" readOnly tabIndex={-1} aria-label="Nombre de la cuenta" value={ed1?.oficial ?? ''} title={ed1?.oficial} />
                <CasillaPiel id="ag-ed-saldo" numero readOnly tabIndex={-1} aria-label="Saldo a la fecha" value={saldo === null ? '' : cifra(saldo)} />
                <CasillaPiel id="ag-ed-concepto" data-ed="concepto" value={ed.concepto} onChange={(e) => cambiaEd({ concepto: e.target.value })} onKeyDown={(e) => teclaEd('concepto', e)} />
                {ejes.map((x) => (
                  <span key={x.eje} className="agp-caja agp-con-lupa">
                    <CasillaLupa id={`ag-ed-${x.eje}`} etiqueta={x.nombre} registros={registrosEje(x.eje)} valor={ed[x.eje]} vista={(r) => r.descripcion}
                      poner={(r) => cambiaEd({ [x.eje]: r?.id ?? null })} alIntro={() => siguienteEd(x.eje)} teclas={(e) => teclaEd(x.eje, e)} />
                  </span>
                ))}
                <span className="agp-caja" data-viene={propuesto === 'debe' ? 'propuesto' : undefined} title={propuesto === 'debe' ? 'Lo que falta para cuadrar: lo propone Sumied' : undefined}>
                  <CasillaImporte id="ag-ed-debe" valor={ed.debe} poner={(v) => cambiaEd({ debe: v })} teclas={(e) => teclaEd('debe', e)} />
                </span>
                <span className="agp-caja" data-viene={propuesto === 'haber' ? 'propuesto' : undefined} title={propuesto === 'haber' ? 'Lo que falta para cuadrar: lo propone Sumied' : undefined}>
                  <CasillaImporte id="ag-ed-haber" valor={ed.haber} poner={(v) => cambiaEd({ haber: v })} teclas={(e) => teclaEd('haber', e)} />
                </span>
                <Boton icono={<Plus />} tecla="↵" onClick={() => { subir() }} title={en === null ? 'Añadir el apunte (Intro)' : 'Cambiar el apunte (Intro)'}>{en === null ? 'Añadir' : 'Cambiar'}</Boton>
              </div>
            </div>
          )}
          <footer className="agp-pie" aria-label="Totales">
            <span className="agp-frase" data-tono={frase?.tono}>{frase?.texto}</span>
            <span className="agp-total">Total debe<b id="ag-total-debe">{cifra(t.debe)}</b></span>
            <span className="agp-total">Total haber<b id="ag-total-haber">{cifra(t.haber)}</b></span>
            <span className="agp-descuadre" data-tono={descuadre ? 'falta' : 'cuadra'}>Descuadre<b id="ag-descuadre">{cifra(t.descuadre)}</b></span>
          </footer>
        </section>
      </div>
    )

    return (
      <div className="ag agp" ref={ventana} onKeyDown={(e) => { if (e.key === 'Enter' && e.ctrlKey && !e.defaultPrevented && (escribe || modo === 'validar')) { e.preventDefault(); void guardarYSiguiente() } }}>
        <Ventana id="ag" titulo="Introducción de asientos" etiqueta={<><Pencil size={12} aria-hidden="true" />Asiento manual</>} pestanas={[]}
          alCerrar={() => pedirSalir(() => { limpiar(); navegar(rutaLibroDiario()) })}>
          <BarraHerramientas etiqueta="Barra del asiento" derecha={<>
            {puedeAdjuntar && <>
              <Boton icono={<Paperclip />} disabled={adjuntando} onClick={() => ficheroPiel.current?.click()}>{documento ? 'Cambiar justificante' : 'Adjuntar justificante'}</Boton>
              <input ref={ficheroPiel} type="file" hidden accept="application/pdf,image/jpeg,image/png" aria-label="Justificante"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) void adjuntar(f); e.target.value = '' }} />
            </>}
            {(escribe || modo === 'validar') && (
              <EnLaBarra hueco="accion"><Boton tipo="primario" tecla="Ctrl ↵" disabled={ocupado} onClick={() => void guardarYSiguiente()}>
                {modo === 'validar' ? 'Validar' : modo === 'cambiar' ? 'Guardar los cambios' : 'Contabilizar y nuevo'}
              </Boton></EnLaBarra>
            )}
          </>}>
            <BotonBarra icono={<Save />} etiqueta={modo === 'validar' ? 'Validar' : 'Guardar'} tecla="Intro" destacado disabled={!(escribe || modo === 'validar') || ocupado} onClick={() => void guardarYSiguiente()} />
            <BotonBarra icono={<X />} etiqueta="Cancelar lo escrito" disabled={!(escribe && hayCambios)} onClick={() => { if (modo === 'nuevo') limpiar(); else setVuelta((v) => v + 1) }} />
            <BotonBarra icono={<FilePlus2 />} etiqueta="Nuevo asiento" onClick={() => pedirSalir(() => { limpiar(); navegar(rutaNuevoAsiento()) })} />
            <SeparadorBarra />
            <BotonBarra icono={<ArrowLeft />} etiqueta="El asiento de antes" disabled={!lado.antes} onClick={() => ir(lado.antes)} />
            <BotonBarra icono={<ArrowRight />} etiqueta="El asiento de después" disabled={!lado.despues} onClick={() => ir(lado.despues)} />
            <SeparadorBarra />
            <span className="agp-documento"><span>Documento</span><CasillaPiel codigo readOnly tabIndex={-1} aria-label="Documento" value={numero} /></span>
            <BotonBarra icono={<FileText />} etiqueta={modo === 'nuevo' ? 'Asientos predefinidos: pone sus apuntes' : 'Asientos predefinidos: en un asiento nuevo'} texto="Predefinidos"
              disabled={modo !== 'nuevo'} onClick={() => setEligiendo('predefinido')} />
            <BotonBarra icono={<Copy />} etiqueta={modo === 'nuevo' ? 'Copiar de otro asiento: pone sus apuntes' : 'Copiar de otro asiento: en un asiento nuevo'} texto="Copiar"
              disabled={modo !== 'nuevo'} onClick={() => setEligiendo('copiar')} />
            <BotonBarra icono={<BookOpen />} etiqueta="Mayor de la cuenta de la línea" tecla={MAYOR_TECLA} texto="Mayor" data-cuenta={cuentaMayor} disabled={!cuentaMayor}
              onClick={(e) => { const b = e.currentTarget; b.focus(); b.dispatchEvent(new KeyboardEvent('keydown', { key: MAYOR_TECLA, bubbles: true })) }} />
            {/* 26/12 · «Anular», a la izquierda: lejos de la acción principal, que está arriba a la derecha. */}
            {sePuedeAnular && <><SeparadorBarra /><BotonBarra icono={<Ban />} etiqueta="Anular el asiento" texto="Anular" onClick={() => setAnulando(true)} /></>}
            {facturaDe && <><SeparadorBarra /><Link className="agp-enlace" to={rutaFacturaVenta(facturaDe.id)} title="Se corrige desde la factura" data-prueba="ir-a-la-factura">Ir a la factura {facturaDe.numero ?? ''}</Link></>}
            {alCompleta && <><SeparadorBarra /><BotonBarra icono={<Ellipsis />} etiqueta="La ficha completa: corregir, descartar, su contraasiento y su envío" texto="Ficha completa" onClick={() => pedirSalir(alCompleta)} /></>}
          </BarraHerramientas>
          {avisos && (
            <div className="agp-avisos">
              {estado && <span className="kp-aviso" data-tono={estado.tono} role="status" title={estado.texto}>{estado.texto}</span>}
              {aviso && <span className="kp-aviso" data-tono={aviso.tono} role="status" title={aviso.texto}>{aviso.texto}{aviso.id && <> <Link to={rutaAsiento(aviso.id)}>Verlo</Link></>}</span>}
              {fallo && <span className="kp-aviso" data-tono="ambar" role="alert" title={fallo}>{fallo}</span>}
            </div>
          )}
          {candado && asiento?.estado !== 'anulado' && <div className="agp-candado"><FranjaIvaPresentado texto={mensajePresentado(candado, modo === 'validar' ? 'factura' : 'corregir')} /></div>}
          <FranjaErp10 linea={erp10.linea} companyId={activa?.id ?? null} entryId={asiento?.id ?? null} fecha={asiento?.cabecera.fecha ?? null} quien={userName ?? null} releer={erp10.releer} />
          {documento
            ? <ConPdf persona={accountId && userId ? { cuenta: accountId, usuario: userId } : null} minimo={MINIMO_PANTALLA} ficha={cuerpo}
              pdf={<DocumentoDerecha documento={documento} adjuntando={adjuntando} alAdjuntar={puedeAdjuntar ? (f) => void adjuntar(f) : undefined} acepta="application/pdf,image/jpeg,image/png" />} />
            : cuerpo}
          <BarraTeclas teclas={[['Intro', 'añade la línea'], ['F4', 'lupa'], ['F5', 'mayor'], ['F8', 'asiento ↔ factura'], ['Ctrl ↵', 'contabilizar']]}
            derecha={`Periodo ${ejercicio?.code ?? '—'} · Serie ${serie} ${nombreSerie} · Documento ${numero}`} />
        </Ventana>
        {dialogoAnular}
        {dialogoSalir}
        {eligiendo && accountId && activa && (
          <PredefinidosYCopiar que={eligiendo} accountId={accountId} companyId={activa.id} codigoDe={new Map((base?.cuentas ?? []).map((c) => [c.id, c.code]))}
            alCerrar={() => { setEligiendo(null); enfocar('#ag-concepto') }} alPoner={poner} />
        )}
      </div>
    )
  }

  /** D4a · Lo elegido en «Predefinidos» o «Copiar», al asiento nuevo: sus apuntes y su concepto (si aún no tiene). */
  function poner(p: Puesto, que: string) {
    setApuntes(p.apuntes); setEd(apunteVacio(cab.concepto.trim() ? cab.concepto : p.concepto)); setEn(null); setPropuesto(null); setFilaPiel(null)
    if (!cab.concepto.trim()) setCab((c) => ({ ...c, concepto: p.concepto }))
    setAviso({ texto: fraseDePuesto(que, p), tono: p.sinCuenta || p.sinImporte ? 'ambar' : 'bien' })
    setEligiendo(null)
    enfocar('#ag-fecha')
  }

  if (pielNueva) return pintarConPiel()

  const izquierda = (
    <div className="ag-pantalla">
      <Barra
        guardar={{ hacer: () => void guardarYSiguiente(), puede: (escribe || modo === 'validar') && !ocupado, titulo: modo === 'validar' ? 'Validar (Intro)' : 'Guardar (Intro)' }}
        cancelar={{ hacer: () => { if (modo === 'nuevo') limpiar(); else setVuelta((v) => v + 1) }, puede: escribe && !!hayCambios, titulo: 'Cancelar lo escrito' }}
        nuevo={{ hacer: () => pedirSalir(() => { limpiar(); navegar(rutaNuevoAsiento()) }), titulo: 'Nuevo asiento' }}
        anterior={{ hacer: () => ir(lado.antes), puede: !!lado.antes, titulo: 'El asiento de antes' }}
        siguiente={{ hacer: () => ir(lado.despues), puede: !!lado.despues, titulo: 'El asiento de después' }}
        documento={{ hacer: () => enfocar('.kp-documento-barra button'), hay: !!documento, titulo: documento ? documento.titulo : 'Sin documento' }}
        extra={sePuedeAnular ? <button type="button" className="kp-barra-mas ag-anular" onClick={() => setAnulando(true)}>Anular</button> : undefined}
        aviso={<>
          {estado && <span className="kp-aviso" data-tono={estado.tono} role="status" title={estado.texto}>{estado.texto}</span>}
          {aviso && <span className="kp-aviso" data-tono={aviso.tono} role="status" title={aviso.texto}>{aviso.texto}{aviso.id && <> <Link to={rutaAsiento(aviso.id)}>Verlo</Link></>}</span>}
          {fallo && <span className="kp-aviso" data-tono="ambar" role="alert" title={fallo}>{fallo}</span>}
        </>}
      />
      <div className="ag-cuerpo">
        <Bloque titulo="Datos asiento" className="ag-datos">
          <div className="ag-fila-datos" onKeyDown={teclaCabecera}>
            <Casilla rotulo="Tipo de introducción" htmlFor="ag-tipo" gris><input id="ag-tipo" readOnly value="Asiento general" title="F8 cambia a factura recibida o emitida" /></Casilla>
            <Casilla rotulo="Periodo contable" htmlFor="ag-periodo" gris className="ag-periodo">
              <input id="ag-periodo" readOnly value={ejercicio?.code ?? ''} /><input readOnly aria-label="Ejercicio" value={ejercicio ? `Ejercicio ${ejercicio.code}` : 'Sin ejercicio'} />
            </Casilla>
            <Casilla rotulo="Documento" htmlFor="ag-documento" gris><input id="ag-documento" readOnly value={asiento?.numero ? String(asiento.numero) : ''} title={`Serie ${asiento?.serie ?? SERIE_ASIENTO_GENERAL}`} /></Casilla>
            <Casilla rotulo="Fecha" htmlFor="ag-fecha" gris={!escribe} ambar={intentado && !/^\d{4}-\d{2}-\d{2}$/.test(cab.fecha)}>
              <input id="ag-fecha" data-cab readOnly={!escribe} value={fechaTexto ?? fechaVista(cab.fecha)}
                onChange={(e) => setFechaTexto(e.target.value)}
                onBlur={() => { if (fechaTexto !== null) { const f = fechaEscrita(fechaTexto, hoy); if (f) setCab((c) => ({ ...c, fecha: f })); setFechaTexto(null) } }}
                onKeyDown={(e) => { if (e.key === 'Enter' && fechaTexto !== null) { const f = fechaEscrita(fechaTexto, hoy); if (f) setCab((c) => ({ ...c, fecha: f })); setFechaTexto(null) } }} />
            </Casilla>
          </div>
          <div className="ag-fila-concepto" onKeyDown={teclaCabecera}>
            <Casilla rotulo="Concepto asiento" htmlFor="ag-concepto" gris={!escribe} ambar={intentado && !cab.concepto.trim()}>
              <input id="ag-concepto" data-cab readOnly={!escribe} value={cab.concepto}
                onChange={(e) => {
                  const v = e.target.value
                  // El concepto de la cabecera pasa a la línea que se edita si llevaba el de antes (o nada).
                  setEd((a) => (a.concepto === cab.concepto || !a.concepto.trim() ? { ...a, concepto: v } : a))
                  setCab((c) => ({ ...c, concepto: v }))
                }} />
            </Casilla>
            <BotonMas etiqueta="Otros datos" abierto={otros} hacer={() => setOtros((x) => !x)} />
            {otros && (
              <OtrosDatos alCerrar={() => { setOtros(false); enfocar('#ag-concepto') }}>
                <Casilla rotulo="Tercero" htmlFor="ag-tercero" gris={!escribe} className="kp-ancha">
                  <CasillaLupa id="ag-tercero" etiqueta="Tercero" registros={base.terceros} valor={cab.tercero} gris={!escribe}
                    vista={(r) => r.descripcion} poner={(r) => setCab((c) => ({ ...c, tercero: r?.id ?? null }))} alIntro={() => enfocar('#ag-doc-externo')} />
                </Casilla>
                <Casilla rotulo="Documento externo" htmlFor="ag-doc-externo" gris={!escribe}>
                  <input id="ag-doc-externo" readOnly={!escribe} value={cab.documento} onChange={(e) => setCab((c) => ({ ...c, documento: e.target.value }))}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); enfocar('#ag-fecha-doc') } }} />
                </Casilla>
                <Casilla rotulo="Fecha del documento" htmlFor="ag-fecha-doc" gris={!escribe}>
                  <FechaLibre id="ag-fecha-doc" iso={cab.fechaDocumento} hoy={hoy} gris={!escribe} poner={(f) => setCab((c) => ({ ...c, fechaDocumento: f }))}
                    alIntro={() => { setOtros(false); enfocarEd('subcuenta') }} />
                </Casilla>
              </OtrosDatos>
            )}
          </div>
        </Bloque>

        <Bloque titulo="Apuntes" crece className="ag-apuntes">
          <Lineas etiqueta="Apuntes" columnas={columnas} filas={apuntes} celda={celda} elegida={en} alElegir={escribe ? elegirFila : undefined}
            otra={escribe ? () => { setEn(null); setEd(apunteVacio(cab.concepto)); setPropuesto(null); enfocarEd('subcuenta') } : undefined}
            edicion={escribe ? (
              <div className="ag-edicion" data-cuenta={ed1?.code}>
                <Casilla rotulo="Subcuenta" htmlFor="ag-ed-subcuenta">
                  <CasillaLupa id="ag-ed-subcuenta" etiqueta="Subcuenta" registros={registrosCuenta} valor={ed.cuentaId}
                    resolver={(texto) => { const a = atajoDeSubcuenta(texto, digitos, plan); const c = a.codigo ? registrosCuenta.find((r) => r.codigo === a.codigo) ?? null : null; return { registro: c, abrir: !c } }}
                    poner={(r) => cambiaEd({ cuentaId: r?.id ?? null, codigo: r?.codigo ?? '' })} alIntro={() => siguienteEd('subcuenta')}
                    crear={crearCuenta}
                    teclas={(e) => teclaEd('subcuenta', e)} />
                </Casilla>
                <Casilla rotulo="" htmlFor="ag-ed-nombre" gris><input id="ag-ed-nombre" readOnly tabIndex={-1} aria-label="Nombre de la subcuenta" value={ed1?.oficial ?? ''} /></Casilla>
                <Casilla rotulo="Saldo a la fecha" htmlFor="ag-ed-saldo" gris><input id="ag-ed-saldo" className="kp-num" readOnly tabIndex={-1} value={saldo === null ? '' : cifra(saldo)} /></Casilla>
                <Casilla rotulo="Concepto" htmlFor="ag-ed-concepto">
                  <input id="ag-ed-concepto" data-ed="concepto" value={ed.concepto} onChange={(e) => cambiaEd({ concepto: e.target.value })} onKeyDown={(e) => teclaEd('concepto', e)} />
                </Casilla>
                <Casilla rotulo="Local" htmlFor="ag-ed-local">
                  <CasillaLupa id="ag-ed-local" etiqueta="Local" registros={base.locales} valor={ed.local} vista={(r) => r.descripcion}
                    poner={(r) => cambiaEd({ local: r?.id ?? null })} alIntro={() => siguienteEd('local')} teclas={(e) => teclaEd('local', e)} />
                </Casilla>
                <Casilla rotulo="Marca" htmlFor="ag-ed-marca">
                  <CasillaLupa id="ag-ed-marca" etiqueta="Marca" registros={base.marcas} valor={ed.marca} vista={(r) => r.descripcion}
                    poner={(r) => cambiaEd({ marca: r?.id ?? null })} alIntro={() => siguienteEd('marca')} teclas={(e) => teclaEd('marca', e)} />
                </Casilla>
                <Casilla rotulo="Plataforma" htmlFor="ag-ed-plataforma">
                  <CasillaLupa id="ag-ed-plataforma" etiqueta="Plataforma" registros={base.plataformas} valor={ed.plataforma} vista={(r) => r.descripcion}
                    poner={(r) => cambiaEd({ plataforma: r?.id ?? null })} alIntro={() => siguienteEd('plataforma')} teclas={(e) => teclaEd('plataforma', e)} />
                </Casilla>
                <Casilla rotulo="Debe" htmlFor="ag-ed-debe" ambar={propuesto === 'debe'}>
                  <CasillaImporte id="ag-ed-debe" valor={ed.debe} poner={(v) => cambiaEd({ debe: v })} teclas={(e) => teclaEd('debe', e)} />
                </Casilla>
                <Casilla rotulo="Haber" htmlFor="ag-ed-haber" ambar={propuesto === 'haber'}>
                  <CasillaImporte id="ag-ed-haber" valor={ed.haber} poner={(v) => cambiaEd({ haber: v })} teclas={(e) => teclaEd('haber', e)} />
                </Casilla>
              </div>
            ) : undefined}
            suma={(
              <div className="ag-totales" aria-label="Totales">
                <Casilla rotulo="Total debe" htmlFor="ag-total-debe" gris><input id="ag-total-debe" className="kp-num" readOnly value={cifra(t.debe)} /></Casilla>
                <Casilla rotulo="Total haber" htmlFor="ag-total-haber" gris><input id="ag-total-haber" className="kp-num" readOnly value={cifra(t.haber)} /></Casilla>
                <Casilla rotulo="Descuadre" htmlFor="ag-descuadre" gris ambar={descuadre}><input id="ag-descuadre" className="kp-num" readOnly value={cifra(t.descuadre)} data-ambar={descuadre ? 'si' : undefined} /></Casilla>
              </div>
            )} />
        </Bloque>

        <Bloque titulo="Observaciones" className="ag-observaciones">
          <input aria-label="Observaciones" readOnly={!escribe} value={cab.notas} onChange={(e) => setCab((c) => ({ ...c, notas: e.target.value }))} />
        </Bloque>
      </div>
    </div>
  )

  return (
    <div className="ag" ref={ventana}>
      <Ventana id="ag" titulo="Asiento general" pestanas={['Apuntes']} alCerrar={() => pedirSalir(() => { limpiar(); navegar(rutaLibroDiario()) })}>
        <ConDocumento minimo={MINIMO_PANTALLA} persona={accountId && userId ? { cuenta: accountId, usuario: userId } : null}
          izquierda={izquierda}
          derecha={<DocumentoDerecha documento={documento} adjuntando={adjuntando}
            alAdjuntar={modo === 'nuevo' || (asiento?.origen === 'manual' && asiento.estado === 'validado') ? (f) => void adjuntar(f) : undefined}
            acepta="application/pdf,image/jpeg,image/png" />} />
      </Ventana>
      {dialogoAnular}
      {dialogoSalir}
    </div>
  )
}

/** Una fecha que se escribe como en ERP10 (12112026, 12/11, 12-11-26…) y se puede dejar vacía. */
function FechaLibre({ id, iso, hoy, poner, gris, alIntro }: { id: string; iso: string | null; hoy: string; poner: (f: string | null) => void; gris: boolean; alIntro: () => void }) {
  const [texto, setTexto] = useState<string | null>(null)
  const fijar = () => { if (texto !== null) { poner(texto.trim() ? fechaEscrita(texto, hoy) : null); setTexto(null) } }
  return (
    <input id={id} readOnly={gris} value={texto ?? (iso ? fechaVista(iso) : '')} onChange={(e) => setTexto(e.target.value)} onBlur={fijar}
      onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); fijar(); alIntro() } }} />
  )
}
