// src/modules/conta/nucleo/emitida/ModificarEmitida.tsx
//
// E8 · La ficha de la factura emitida de Facturación, en consulta y en «Modificar» (Julio, 09/12 y 11/12; maqueta E8
// aprobada, cinco estados, calcada de ERP10 sobre la piel de la recibida):
//   · Consulta: la barra (Documento, Ficha cliente, Copiar; Imprimir, Enviar al cliente y «Modificar»), la línea de las tres
//     condiciones (no enviada a VeriFactu, trimestre sin presentar, no enviada al cliente), «Modificada el … por …» y si
//     pasó a ERP10; la factura (tipo, periodo, serie, número, fecha, tipo de operación; cliente, nombre, NIF, saldo a la
//     fecha; dirección, CP, población y concepto del asiento), los conceptos por línea, los importes, el cobro (forma de pago,
//     subcuenta de cobro, cobros enlazados con su fecha y el pagador de GoCardless), el asiento con sus cobros, y a la
//     derecha el documento y el historial. Si no se puede modificar, el aviso con su porqué y «Hacer la rectificativa».
//   · Modificar: la franja azul (el número no cambia); lo que se puede tocar en blanco, lo fijo con candado, lo calculado en
//     gris; lo cambiado en naranja con «antes: …»; el asiento que se genera en vivo (también los apuntes de los cobros, con la
//     430 nueva); la vista previa del PDF, que es EL PDF que se guardará (pdfDeLaFactura); «Deshacer» (Esc) y «Guardar» (F2),
//     que abre el cuadro de confirmar (antes → después, las cuotas que pasan, lo que hará Sumied, ERP10 si aplica, la casilla).
// La base manda: conta_venta_se_puede_modificar y conta_venta_modificar_emitida comprueban lo mismo y rehacen el asiento con
// la misma pieza que emitir (_conta_venta_apuntes); aquí se enseña en vivo lo que va a salir.

import { FranjaErp10 } from '@/modules/conta/nucleo/ficha/FranjaErp10'
import { useLineaErp10 } from '@/modules/conta/nucleo/ficha/useLineaErp10'
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, ArrowRight, CheckCircle2, Copy, ExternalLink, FileClock, FilePlus2, FileText, History, Info, Lock, Mail, Pencil, Plus, Printer, RotateCcw, Save, Search, Trash2, UserRound, X } from 'lucide-react'
import { rutaAsiento, rutaConta, rutaFacturaVenta, rutaNuevaFacturaVenta, CONTA } from '@/config/navegacion'
import { useLeer } from '@/modules/conta/libros/contexto'
import { tabla } from '@/modules/conta/services/bd'
import { hacerPdfs } from '@/modules/conta/services/pdfsQueFaltanService'
import { borrarBorrador, cobrarFactura, pdfDeLaEmitida, corregirFactura, enviarPorCorreo, urlDelPdf } from '@/modules/conta/services/ventasService'
import { DialogoClienteNuevo, DialogoCobro, DialogoCorregir, DialogoEnviar, DialogoTexto } from '@/modules/conta/ventas/FacturaVentaBloques'
import { useEnvioDiez } from '@/modules/conta/services/envioDiezService'
import { MENCION_SIN_IVA, opcionesSinIva, porqueNoVale, zonaDelCliente, type PorqueSinIva as PorqueSinIvaCodigo } from '@/modules/conta/lib/ventasSinIva'
import { BarraDocumento, EnLaBarra, PanelDelDocumento } from '@/modules/conta/piel/barraPartida/BarraPartida'
import { ConPdf } from '@/modules/conta/piel/piezas'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { leerEjercicios } from '@/modules/conta/services/diarioService'
import { SelectorPeriodo } from '../piezas/SelectorPeriodo'
import { Lupa } from '../piezas/Lupa'
import { deLaEmpresa } from './servicio'
import { BarraHerramientas, BarraTeclas, Boton, BotonBarra, Fila, Recuadro, SeparadorBarra } from '@/modules/conta/piel/piezas'
import { hoyEnMadrid } from '@/modules/conta/lib/formato'
import { localesDeLaCuenta } from '@/modules/conta/services/diarioService'
import { HaciendaDeFactura } from '@/modules/conta/verifactu/HaciendaDeFactura'
import { BandaPruebas } from '@/modules/conta/verifactu/BandaPruebas'
import { PapelPdf } from '@/modules/conta/documentos/PapelPdf'
import { Ventana } from '../piezas/Ventana'
import { cifra } from '../ficha/textos'
import {
  asientoDiferencia, asientoEnVivo, baseEIva, buscarClientes, cifras, clientePorId, conCondiciones, condicionesDelCliente, datoEnPalabras, deLaFicha, emitidaNueva, emitirNueva, faltaEnSuplidos, guardarNueva, sinLasVacias, erp10YaCambiada, seriesParaEmitir, vecinasDeLaSerie, guardarModificacion, historialDe, importeLinea, leerCatalogos, leerEmitida, loQueCambia,
  redondear, ROTULO_CAMPO, vistaPreviaPdf, type Apunte, type Cliente, type Cuota, type DatosNueva, type Emitida, type Evento, type Linea, type SePuede, type Suplido,
} from './modificar'
import { corregirTexto, lineasParaTexto, sePuedeCorregirTexto } from './modificar'
import { fechaFueraDeOrden, serieInicial, seriesElegibles } from './serieAlEmitir'
import { teclaEnLista } from './teclaEnLista'
import './modificar.css'

const fecha = (iso: string | null | undefined) => (iso ? iso.slice(0, 10).split('-').reverse().join('/') : '')
const fechaHora = (iso: string) => { const d = new Date(iso); return `${d.toLocaleDateString('es-ES', { timeZone: 'Europe/Madrid' })} ${d.toLocaleTimeString('es-ES', { timeZone: 'Europe/Madrid', hour: '2-digit', minute: '2-digit' })}` }
const euros = (x: number) => `${cifra(x)} €`
const Ok = () => <CheckCircle2 aria-hidden="true" />
const textoCuota = (q: Cuota) => `${[q.servicio, q.detalle].filter(Boolean).join(' · ') || 'Cuota'}${q.importe !== null ? ` · ${cifra(q.importe)} €${q.periodo === 'anio' ? '/año' : q.periodo === 'mes' ? '/mes' : ''}` : ''}`

// ── La línea de las tres condiciones, o el aviso de «no se puede» ───────────────────────────────────────────────────────
export function CondicionesEmitida({ se, alVerHistorial, alRectificar, rectificando }: {
  se: SePuede; alVerHistorial: () => void; alRectificar: () => void; rectificando: boolean
}) {
  const c = se.condiciones
  const tres: [string, boolean, string, string][] = [['verifactu', c.verifactu.ok, 'No enviada a VeriFactu', 'Enviada a VeriFactu'], ['trimestre', c.trimestre.ok, 'Trimestre sin presentar', 'Trimestre presentado'],
    ['enviada', c.enviada.ok, 'No enviada al cliente', 'Enviada al cliente']]
  return (
    <>
      <div className="e8-cond" data-prueba="e8-condiciones" data-puede={se.puede ? 'si' : 'no'}>
        <span>Se puede modificar:</span>
        {/* DESB1 · «Enviada al cliente» ya no impide (Julio, 21/12): se dice como aviso, no como fallo. */}
        {tres.map(([k, ok, si, no], i) => {
          const aviso = !ok && k === 'enviada'
          return (
            <span key={k} style={{ display: 'contents' }}>{i > 0 && <span aria-hidden="true">·</span>}<span className={ok ? 'e8-ok' : aviso ? 'e8-erp' : 'e8-no'}>{ok ? <Ok /> : aviso ? <Info size={12} aria-hidden="true" /> : <AlertTriangle aria-hidden="true" />}{ok ? si : aviso ? `${no}: al modificarla, mándale la nueva` : no}</span></span>)
        })}
        <span className="e8-der">
          {se.modificada && <span className="e8-mdf" data-prueba="e8-modificada"><Pencil size={12} aria-hidden="true" />Modificada el {fecha(se.modificada.cuando)} por {se.modificada.quien} · <button type="button" onClick={alVerHistorial}>Historial</button></span>}
          {se.erp10PorCambiar && <span className="e8-no"><AlertTriangle aria-hidden="true" />Falta cambiarla en ERP10</span>}
          {se.erp10 && !se.erp10PorCambiar && <span className="e8-erp"><ExternalLink size={12} aria-hidden="true" />Pasada a ERP10</span>}
        </span>
      </div>
      {!se.puede && se.porque && (
        <div className="e8-aviso-no" role="status" data-prueba="e8-no-se-puede" data-motivo={se.motivo ?? ''}>
          <span className="e8-ico"><Info size={17} aria-hidden="true" /></span>
          <span><b>{se.porque}</b>{se.rectificativa && <small>Para corregirla hay que hacer una factura rectificativa.</small>}</span>
          {se.rectificativa && <Boton tipo="primario" data-boton="hacer-rectificativa" disabled={rectificando} onClick={alRectificar}>{rectificando ? 'Preparándola…' : 'Hacer la rectificativa'}</Boton>}
        </div>
      )}
    </>
  )
}

// ── El historial ────────────────────────────────────────────────────────────────────────────────────────────────────
export function HistorialEmitida({ accountId, facturaId, vuelta, quien, alCambiar }: { accountId: string; facturaId: string; vuelta: number; quien: string | null; alCambiar: () => void }) {
  const h = useLeer(() => historialDe(accountId, facturaId), `${accountId}:${facturaId}:e8-historial:${vuelta}`)
  const [haciendo, setHaciendo] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const eventos = h.datos ?? []
  const cambiadaEn = eventos.find((e) => e.tipo === 'erp10_cambiada')?.cuando ?? null
  return (
    <div className="e8-hist" data-prueba="e8-historial">
      <div className="e8-hist-cab"><History size={14} aria-hidden="true" />Historial de la factura</div>
      {h.error && <p className="e8-error">{h.error}</p>}
      {!h.datos && !h.error && <p className="e8-quien" style={{ padding: '0 12px' }} aria-busy="true">Leyendo…</p>}
      <ol>
        {eventos.map((e: Evento, i) => {
          const abierto = e.tipo === 'modificada' && i === eventos.findIndex((x) => x.tipo === 'modificada')
          const pendiente = e.tipo === 'modificada' && e.erp10 && !(cambiadaEn && cambiadaEn >= e.cuando)
          return (
            <li key={`${e.cuando}:${i}`} data-abierto={abierto ? 'si' : undefined} data-tipo={e.tipo}>
              <div className="e8-h-t"><span className="e8-pt" aria-hidden="true" /><b>{e.tipo === 'modificada' ? 'Modificada' : e.tipo === 'emitida' ? 'Emitida' : e.tipo === 'creada' ? 'Creada' : e.tipo === 'cobro' ? 'Cobro' : e.tipo === 'erp10_cambiada' ? 'Cambiada en ERP10' : e.tipo}</b>
                <span className="e8-cuando">{fechaHora(e.cuando)}</span></div>
              <div className="e8-quien">{e.quien}{e.tipo !== 'modificada' ? ` · ${e.texto}` : ''}</div>
              {e.tipo === 'modificada' && e.cambios.length > 0 && (
                <div className="e8-cmb">
                  {e.cambios.map((c, k) => (
                    <div key={k}><div className="e8-k">{ROTULO_CAMPO[c.campo] ?? c.campo}</div>
                      <div className="e8-a">{datoEnPalabras(c.campo, c.antes)}</div><div className="e8-d">{datoEnPalabras(c.campo, c.ahora)}</div></div>))}
                </div>
              )}
              {pendiente && (
                <div className="e8-pend" data-prueba="e8-falta-erp10"><AlertTriangle size={12} aria-hidden="true" />Falta cambiarla en ERP10
                  <Boton data-boton="ya-cambiada" disabled={haciendo} onClick={() => { setHaciendo(true); setFallo(null); erp10YaCambiada(facturaId, quien).then(() => alCambiar(), (x: unknown) => setFallo(x instanceof Error ? x.message : String(x))).finally(() => setHaciendo(false)) }}>Ya está cambiada</Boton></div>
              )}
              {e.tipo === 'modificada' && e.erp10 && !pendiente && <div className="e8-hecho"><CheckCircle2 size={12} aria-hidden="true" />Cambiada también en ERP10</div>}
            </li>
          )
        })}
      </ol>
      {fallo && <p className="e8-error" role="alert">{fallo}</p>}
    </div>
  )
}

// ── La ficha ────────────────────────────────────────────────────────────────────────────────────────────────────────
type Estado = { cliente: Cliente; fecha: string; lineas: Linea[]; suplidos: Suplido[]; retencionId: string | null; formaCobroId: string | null; porque?: PorqueSinIvaCodigo | null; recargo?: boolean; motivo?: string
  vence: string | null; notas: string | null; localId: string | null; correo: string | null
  /** ha8in7 · La serie elegida en una factura nueva (sin tocar: la que trae). */
  serie?: string | null
  /** btgor2 · La fecha de operación, si no es la de la factura (null = la de la factura). */
  fechaOperacion?: string | null }
type Como = 'ver' | 'libre' | 'fijo' | 'calc'
/** Lo menos que ocupa la ficha junto al documento sin cortar nada. */
const MINIMO_FICHA = 860
/** La fecha de operación que se guarda: solo si no es la de la factura (btgor2). Lo escrito se ve siempre. */
const operacionDe = (x: { fecha: string; fechaOperacion?: string | null }): string | null => (x.fechaOperacion && x.fechaOperacion !== x.fecha ? x.fechaOperacion : null)

function Campo({ rotulo, para, como, cambio, antes, children, nota, lupa }: {
  rotulo: ReactNode; para?: string; como: Como; cambio?: boolean; antes?: string | null; children: ReactNode; nota?: ReactNode; lupa?: () => void
}) {
  return (
    <div>
      <div className="pl-campo">
        <label className="pl-rotulo" htmlFor={para}>{rotulo}</label>
        <span className="pl-caja" data-e8={como} data-e8-cambio={cambio ? 'si' : undefined}>{children}
          {como === 'fijo' && <span className="e8-candado" title="No se cambia: el número y su serie se quedan"><Lock aria-hidden="true" /></span>}
          {lupa && como !== 'ver' && <button type="button" className="e8-lupa" tabIndex={-1} aria-label="Buscar" onClick={lupa}><Search aria-hidden="true" /></button>}
        </span>
      </div>
      {cambio && antes !== undefined ? <span className="e8-antes" data-prueba="e8-antes">antes: {antes || '—'}</span> : nota ?? null}
    </div>
  )
}

export function FichaFacturaEmitida({ accountId, facturaId, quien, se, modo, vuelta, aviso, verHistorial, alModificar, alSalir, alRectificar, rectificando, alCerrar, alAviso, alVerHistorial,
  nueva: datosNueva, alAbrir, alIr, alEmitida }: {
  accountId: string; facturaId: string; quien: string | null; se: SePuede; modo: 'ver' | 'mod' | 'nueva'; vuelta: number
  /** E8c · Modo nueva: de qué empresa y de cuál se copia (null: en blanco); E8d: o el borrador guardado que se sigue. */
  nueva?: { companyId: string; copiaDe: string | null; borradorId?: string | null; /** Desde la ficha de un cliente: con él puesto. */ clienteId?: string | null }
  /** Abrir otra ficha en su ventana (factura nueva, copiar) y en esta misma (anterior y siguiente). */
  alAbrir: (ruta: string) => void; alIr: (ruta: string) => void
  alEmitida?: (id: string, texto: string) => void
  aviso: { tono: 'ok' | 'falta' | 'mal'; texto: string } | null; verHistorial: boolean
  alModificar: () => void; alSalir: (r: { guardada: boolean; texto?: string; tono?: 'ok' | 'mal' }) => void
  alRectificar: () => void; rectificando: boolean; alCerrar: () => void; alAviso: (a: { tono: 'ok' | 'mal'; texto: string }) => void; alVerHistorial: (si: boolean) => void
}) {
  const hoy = hoyEnMadrid()
  // Se escribe en Modificar y en la nueva; lo cambiado (naranja, «antes: …») solo tiene sentido en Modificar.
  const esNueva = modo === 'nueva'
  const mod = modo !== 'ver'
  const cmp = modo === 'mod'
  const f = useLeer(() => (esNueva && datosNueva ? emitidaNueva(accountId, datosNueva.companyId, datosNueva.copiaDe, hoy, datosNueva.borradorId, datosNueva.clienteId) : leerEmitida(accountId, facturaId)),
    `${accountId}:${facturaId}:${modo}:${datosNueva?.copiaDe ?? datosNueva?.clienteId ?? ''}:e8-emitida:${vuelta}`)
  const vecinas = useLeer(!esNueva && facturaId ? () => vecinasDeLaSerie(accountId, facturaId) : null, `${accountId}:${facturaId}:e8-vecinas:${vuelta}`).datos
  const antes = f.datos
  const cat = useLeer(antes ? () => leerCatalogos(accountId, antes.companyId, antes.fecha) : null, `${accountId}:${antes?.companyId}:e8-catalogos`).datos
  const cobrosIds = se.cobros.map((c) => c.asiento)
  const asientos = useLeer(antes ? () => apuntesDe(accountId, [antes.entryId, ...cobrosIds].filter(Boolean) as string[]) : null, `${accountId}:${facturaId}:${antes ? antes.entryId : '-'}:${cobrosIds.join(',')}:e8-apuntes:${vuelta}`).datos
  const ficha = useLeer(antes && (!esNueva || antes.cliente.id) ? () => deLaFicha(accountId, antes, cobrosIds, hoy) : null, `${accountId}:${facturaId}:${antes ? antes.cliente.id || 'si' : 'no'}:e8-ficha:${vuelta}`).datos
  // X10f · Si su asiento ha salido a ERP10, o por qué no (solo en empresas conectadas).
  const erp10 = useLineaErp10({ accountId, companyId: antes?.companyId ?? null, entryId: esNueva ? null : antes?.entryId ?? null, validado: !!ficha?.asiento?.validado, fecha: ficha?.asiento?.fecha ?? null })
  const doc = useLeer(antes && !esNueva ? () => documentoGuardado(accountId, facturaId) : null, `${accountId}:${facturaId}:${antes ? 'si' : 'no'}:e8-doc:${vuelta}`)
  // TXT1 · ¿Se puede corregir solo el texto (aunque ya esté enviada)?
  const texto = useLeer(antes && !esNueva && antes.estado === 'emitida' ? () => sePuedeCorregirTexto(facturaId) : null, `${accountId}:${facturaId}:${antes ? 'si' : 'no'}:txt1:${vuelta}`).datos
  const lineasTxt = useLeer(texto?.puede ? () => lineasParaTexto(accountId, facturaId) : null, `${accountId}:${facturaId}:txt1-lineas:${vuelta}`).datos
  // Lo escrito; sin tocar nada (o deshecho), la factura tal como está.
  const [editado, setE] = useState<Estado | null>(null)
  const e: Estado | null = useMemo(() => editado ?? (antes ? { cliente: antes.cliente, fecha: antes.fecha, lineas: antes.lineas.length || !cat ? antes.lineas
    : [{ concepto: '', cantidad: 1, precio: 0, descuento: 0, tipoId: cat.tipos.find((t) => t.pct === 21)?.id ?? cat.tipos[0]?.id ?? '', pct: 21, cuentaId: cat.cuentasVenta[0]?.id ?? '', retencionId: null }],
    suplidos: antes.suplidos, retencionId: antes.retencionId, formaCobroId: antes.formaCobroId, porque: antes.porque ?? null, recargo: antes.recargo ?? false, motivo: antes.rectifica?.motivo ?? '',
    vence: antes.vence ?? null, notas: antes.notas ?? null, localId: antes.localId ?? null, correo: antes.correo ?? null, fechaOperacion: antes.fechaOperacion ?? null } : null), [editado, antes, cat])
  // ha8in7 · Las series de Numeración que se pueden elegir en una nueva, con el número que saldría en el año de su fecha.
  const anioSeries = Number((e?.fecha ?? hoy).slice(0, 4))
  const series = useLeer(esNueva && datosNueva ? () => seriesParaEmitir(datosNueva.companyId, anioSeries) : null, `${datosNueva?.companyId}:${anioSeries}:e8-series:${vuelta}`).datos
  const [buscando, setBuscando] = useState<string | null>(null)
  const [candidatos, setCandidatos] = useState<Cliente[]>([])
  const [marcado, setMarcado] = useState(-1)
  // De qué texto son los candidatos: mientras llega la búsqueda nueva, el teclado no elige de la anterior.
  const [candidatosDe, setCandidatosDe] = useState<string | null>(null)
  const [nuevoCli, setNuevoCli] = useState<{ saldo: number | null } | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [pagador, setPagador] = useState(true)
  const [guardando, setGuardando] = useState(false)
  const [enviando, setEnviando] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  /** EMI2 · Por dónde va mientras se emite (Julio, 30/12: «Emitiendo…» sin decir nada más). */
  const [avance, setAvance] = useState<string | null>(null)
  const [vista, setVista] = useState<{ clave: string; url: string | null; fallo: string | null } | null>(null)
  const locales = useLeer(() => localesDeLaCuenta(accountId, antes?.companyId ?? null), `${accountId}:${antes?.companyId}:e8-locales`).datos ?? []
  // Quitado el recargo, la casilla sigue a la vista para volver a ponerlo.
  const [recargoDelCliente, setRecargoDelCliente] = useState(false)
  const [enviarAlEmitir, setEnviarAlEmitir] = useState(false)
  const yaGuardada = useRef<string | null>(null)
  const [dialogo, setDialogo] = useState<'rectificar' | 'cobro' | 'cliente' | 'borrar' | 'texto' | 'enviar' | null>(null)
  const cuentaConta = useCuentaConta()
  // «Periodo» se elige en una nueva (Julio, 1/01): los ejercicios de la empresa.
  const ejercicios = useLeer(esNueva && antes ? () => leerEjercicios(accountId, antes.companyId) : null, `${accountId}:${antes?.companyId}:e8-ejercicios`).datos ?? []
  /** La lupa del cliente: la ventana con todos los de la empresa. */
  const [lupaCliente, setLupaCliente] = useState(false)
  const suyos = useLeer(lupaCliente && antes ? () => deLaEmpresa(accountId, antes.companyId, hoy) : null, `${accountId}:${antes?.companyId}:${lupaCliente}:e8-lupa-clientes`)
  const diezMensual = useEnvioDiez(accountId, antes?.companyId ?? datosNueva?.companyId).envio?.mensual === true

  useEffect(() => {
    if (buscando === null || !antes) return
    let vivo = true
    const t = setTimeout(() => { buscarClientes(accountId, antes.companyId, buscando).then((r) => { if (vivo) { setCandidatos(r); setCandidatosDe(buscando); setMarcado(-1) } }, () => { if (vivo) { setCandidatos([]); setMarcado(-1) } }) }, 220)
    return () => { vivo = false; clearTimeout(t) }
  }, [buscando, accountId, antes])

  const retPct = useCallback((id: string | null) => (id ? cat?.retenciones.find((r) => r.id === id)?.pct ?? 0 : 0), [cat])
  const c = useMemo(() => (e && cat ? cifras(e.lineas, e.suplidos, e.retencionId ? retPct(e.retencionId) : null, (id) => retPct(id), cat, e.recargo) : null), [e, cat, retPct])
  const nombreForma = useCallback((id: string | null) => (id ? cat?.formas.find((x) => x.id === id)?.nombre ?? '—' : 'Sin forma de pago'), [cat])

  // La vista previa del PDF con los cambios: EL PDF que se guardará, rehecho al parar de teclear.
  const hayCambio = !!editado
  // Sin su PDF guardado (aún por hacer o por rehacer), la consulta enseña el que sale con sus datos, con la misma pieza.
  const sinPdf = !mod && !!doc.datos && !doc.datos.url
  const claveVista = ((mod && (hayCambio || esNueva)) || sinPdf) && e && c ? JSON.stringify([e.cliente.id, e.fecha, operacionDe(e), e.lineas, e.formaCobroId, c.total, modo]) : null
  useEffect(() => {
    if (!claveVista || !e || !c || !cat) return
    let vivo = true; let url: string | null = null
    const t = setTimeout(() => {
      vistaPreviaPdf(accountId, esNueva ? datosNueva?.copiaDe ?? datosNueva?.borradorId ?? null : facturaId, { cliente: e.cliente, fecha: e.fecha, fechaOperacion: operacionDe(e), lineas: e.lineas, c, recargo: e.recargo, tipos: cat.tipos, forma: e.formaCobroId ? nombreForma(e.formaCobroId) : null,
        nueva: esNueva, companyId: datosNueva?.companyId })
        .then((u) => { url = u; if (vivo) setVista({ clave: claveVista, url: u, fallo: null }); else URL.revokeObjectURL(u) },
          (x: unknown) => { if (vivo) setVista({ clave: claveVista, url: null, fallo: x instanceof Error ? x.message : String(x) }) })
    }, 600)
    return () => { vivo = false; clearTimeout(t); if (url) URL.revokeObjectURL(url) }
  }, [claveVista]) // eslint-disable-line react-hooks/exhaustive-deps -- claveVista resume lo que cambia el PDF

  if (f.error) return <div className="kf-ficha"><p className="kf-aviso" data-tono="mal" role="alert">{f.error}</p></div>
  if (!antes || !e || !cat || !c || !asientos) return <div className="kf-ficha" data-prueba="ficha-emitida-nucleo" aria-busy="true"><p className="kf-aviso" data-tono="ok">Abriendo la factura…</p></div>

  const cuenta430 = e.cliente.cuenta ?? (e.cliente.id ? '430 nueva' : '')
  const cambiaCliente = e.cliente.id !== antes.cliente.id
  const nombreRet = (id: string | null) => (id ? cat.retenciones.find((x) => x.id === id)?.nombre ?? '—' : 'Sin retención')
  const cambios = loQueCambia(antes, e, c.total, { forma: nombreForma, retencion: nombreRet })
  const nombreLocal = (id: string | null) => (id ? locales.find((l) => l.id === id)?.nombre ?? '—' : 'Común')
  for (const [k, rot, a, d] of [['vence', 'Vencimiento', fecha(antes.vence) || '—', fecha(e.vence) || '—'], ['notas', 'Notas', antes.notas ?? '—', e.notas ?? '—'],
    ['local', 'Local', nombreLocal(antes.localId ?? null), nombreLocal(e.localId)], ['correo', 'Correo del cliente', antes.correo ?? '—', e.correo ?? '—']] as const) {
    if (a !== d) cambios.push({ campo: k, rotulo: rot, antes: a, despues: d })
  }
  const lineasBien = e.lineas.length > 0 && e.lineas.every((l) => l.concepto.trim() && l.tipoId && l.cuentaId) && c.total > 0
  const rect = antes.rectifica ?? null
  // E8e · Una rectificativa: lo de la factura que corrige, lo que debe ser y la diferencia (que es lo que lleva esta factura).
  const ahoraRect = rect ? (rect.tipo === 'anular' ? [] : rect.tipo === 'datos' ? rect.lineas : e.lineas) : []
  const dif = rect ? (() => { const a = baseEIva(rect.lineas, cat, e.recargo); const d = baseEIva(ahoraRect, cat, e.recargo); return { antes: a, ahora: d, base: redondear(d.base - a.base), iva: redondear(d.iva - a.iva), recargo: redondear(d.recargo - a.recargo), total: redondear(d.base + d.iva + d.recargo - a.base - a.iva - a.recargo) } })() : null
  const hayExenta = e.lineas.some((l) => cat.tipos.find((t) => t.id === l.tipoId)?.exento)
  // ha8in7 · En una nueva (no rectificativa), la serie se elige entre las de Numeración; sin lista, la de siempre, fija.
  const elegibles = esNueva && !rect ? seriesElegibles(series ?? []) : []
  const conLista = elegibles.length > 0
  const serieElegida = conLista ? e.serie ?? serieInicial(elegibles, antes.serie ?? null) : antes.serie ?? null
  const laSerie = conLista ? elegibles.find((x) => x.serie === serieElegida) ?? null : null
  const fueraDeOrden = laSerie ? fechaFueraDeOrden(e.fecha, laSerie) : null
  // btgor2 · La fecha de operación se elige en una nueva (no en una rectificativa); en las demás, se enseña la que tiene.
  const conOperacion = esNueva && !rect
  const opMal = conOperacion && e.fechaOperacion && e.fechaOperacion > e.fecha ? 'La fecha de operación no puede ser posterior a la de la factura' : null
  // V03 E2 · Lo que se puede elegir depende de dónde está el cliente; la rectificativa hereda el porqué de la que corrige.
  const zona = zonaDelCliente(e.cliente.pais)
  const porqueMal = hayExenta && !rect ? porqueNoVale(e.porque ?? null, zona) : null
  const faltaNueva = !e.cliente.id ? 'Elige el cliente' : fueraDeOrden ? fueraDeOrden : opMal ? opMal : rect && !(e.motivo ?? '').trim() ? 'Escribe el motivo de la rectificación' : !rect && !lineasBien ? 'Cada concepto lleva su texto, su IVA y su cuenta, y el total va en positivo'
    : hayExenta && !e.porque ? 'Di por qué va sin IVA' : porqueMal
  const hay = esNueva ? !faltaNueva : mod && cambios.length > 0
  const codigoDe = (id: string) => cat.cuentasVenta.find((x) => x.id === id)?.codigo ?? cat.cuentasSuplido.find((x) => x.id === id)?.codigo ?? ''
  const nombreDe = (cod: string) => cat.nombres.get(cod) ?? ''
  const cuenta477 = (pct: number) => asientos.factura.find((l) => l.cuenta.startsWith('477') && l.pct === pct)?.cuenta
    ?? [...cat.nombres.keys()].find((k) => k.startsWith('477') && k !== '47700000' && (cat.nombres.get(k) ?? '').includes(String(pct))) ?? '477…'
  const cuenta473 = asientos.factura.find((l) => l.cuenta.startsWith('473'))?.cuenta ?? null
  const antes430 = asientos.factura.find((l) => l.cuenta.startsWith('43'))?.cuenta ?? null
  // En consulta, el asiento guardado; en Modificar, el que se genera con la MISMA regla que la base (una 70x por cuenta).
  const filasFactura: Apunte[] = !mod ? asientos.factura : esNueva ? !e.cliente.id ? [] : asientoEnVivo({ numero: 'nueva', cuenta430, nombreCliente: e.cliente.nombre, lineas: e.lineas, suplidos: e.suplidos, c, codigoDe, nombreDe, cuenta477, cuenta473 }) : rect ? asientoDiferencia({ numero: antes.numero, cuenta430, nombreCliente: e.cliente.nombre, antes: rect.lineas, ahora: ahoraRect, cat, recargo: !!e.recargo, codigoDe, nombreDe, cuenta477 }) : asientoEnVivo({ numero: antes.numero, cuenta430, nombreCliente: e.cliente.nombre, lineas: e.lineas, suplidos: e.suplidos, c, codigoDe, nombreDe, cuenta477, cuenta473 })
    .map((l, i) => {
      const v = asientos.factura[i]
      const cambio = !v || v.cuenta !== l.cuenta || redondear(v.debe) !== redondear(l.debe) || redondear(v.haber) !== redondear(l.haber)
      return { ...l, antes: cambio ? (v && v.cuenta !== l.cuenta ? v.cuenta : v ? cifra(v.debe || v.haber) : 'nuevo') : null }
    })
  const filasCobros = asientos.cobros.flatMap((a) => a.lineas.map((l) => {
    const pasa = mod && cambiaCliente && l.cuenta === antes430
    return { ...l, cuenta: pasa ? cuenta430 : l.cuenta, nombre: pasa ? e.cliente.nombre : l.nombre, antes: pasa ? l.cuenta : null, grupo: a.grupo }
  }))
  const debe = redondear(filasFactura.reduce((a, x) => a + x.debe, 0))
  const haber = redondear(filasFactura.reduce((a, x) => a + x.haber, 0))
  const cobrado = redondear(se.cobros.reduce((a, x) => a + x.importe, 0))
  const deshacer = () => { setE(null); setVista(null) }
  const ponerLinea = (i: number, l: Partial<Linea>) => setE({ ...e, lineas: e.lineas.map((x, k) => (k === i ? { ...x, ...l } : x)) })
  const pagadorNombre = se.pagador.map((p) => p.nombre).filter(Boolean).join(', ')
  const como = (x: 'libre' | 'fijo' | 'calc'): Como => (mod ? x : 'ver')
  const lineasFijas = !!rect && rect.tipo !== 'importes'
  const saldo = cambiaCliente ? nuevoCli?.saldo ?? null : ficha?.saldo ?? null
  const docUrl = (mod && (hayCambio || esNueva)) || sinPdf ? (vista && vista.clave === claveVista ? vista.url : null) : doc.datos?.url ?? null
  const cuadreTexto = se.cobros.length ? `${se.cobros.length} cobro${se.cobros.length === 1 ? '' : 's'} aparte, ${cobrado === redondear(antes.total) ? 'cuadrados' : `${euros(cobrado)} de ${euros(antes.total)}`}` : 'sin cobros enlazados'

  const pendienteCobro = redondear(antes.total - se.cobros.reduce((a, x) => a + x.importe, 0))
  async function hacerElPdf() {
    setGuardando(true)
    try { const p = await hacerPdfs(accountId, antes!.companyId, [facturaId], () => undefined); if (!p.hechas) throw new Error(p.fallos[0]?.motivo ?? 'sin motivo'); alAviso({ tono: 'ok', texto: `Hecho el PDF de la ${antes!.numero}.` }); alSalir({ guardada: true }) }
    catch (x) { alAviso({ tono: 'mal', texto: `No se ha podido hacer el PDF: ${x instanceof Error ? x.message : String(x)}` }) }
    finally { setGuardando(false) }
  }
  /** Lo escrito, como se guarda. Lo que ya se guardó en un intento de antes se sigue: no se hace otra factura. */
  const loEscrito = (nueva: NonNullable<typeof datosNueva>, x: Estado, a: Emitida): DatosNueva => ({ companyId: nueva.companyId, copiaDe: nueva.copiaDe, borradorId: nueva.borradorId ?? yaGuardada.current, serie: serieElegida,
    fechaOperacion: conOperacion ? operacionDe(x) : null, cliente: x.cliente, fecha: x.fecha, lineas: x.lineas, formaCobroId: x.formaCobroId, retencionId: x.retencionId, suplidos: x.suplidos, recargo: !!x.recargo,
    porque: hayExenta ? x.porque ?? null : undefined, antes: a, motivo: x.motivo ?? null, quien, vence: x.vence, notas: x.notas, localId: x.localId, correo: x.correo, alGuardarse: (id) => { yaGuardada.current = id } })
  async function guardarBorrador() {
    if (!e || !antes || !datosNueva) return
    const suplidos = sinLasVacias(e.suplidos, (x) => x.importe)
    const falta = faltaEnSuplidos(suplidos)
    if (falta) { setFallo(`No se ha guardado. ${falta}.`); return }
    setGuardando(true); setFallo(null)
    try {
      const r = await guardarNueva({ ...loEscrito(datosNueva, e, antes), lineas: sinLasVacias(e.lineas, (x) => x.precio), suplidos })
      setE(null)
      alEmitida?.(r.id, 'Guardada en borrador, sin número y sin asiento. Está en Facturas emitidas, para seguirla y emitirla cuando quieras.')
    } catch (x) {
      setFallo(`No se ha guardado. ${x instanceof Error ? x.message : String(x)}`)
    } finally { setGuardando(false) }
  }
  async function emitir() {
    if (!e || !antes || !datosNueva) return
    setGuardando(true); setFallo(null)
    try {
      const r = await emitirNueva({ ...loEscrito(datosNueva, e, antes), accountId, leerErp10: laSerie?.leerErp10 ?? false, avance: setAvance })
      setAvance(`Emitida la ${r.numero}. Haciendo su PDF…`)
      let pdf = ' PDF hecho.'
      try { await pdfDeLaEmitida(accountId, datosNueva.companyId, r.id) }
      catch (x) { pdf = ` El PDF no se ha podido hacer (${x instanceof Error ? x.message : String(x)}): pulsa «Hacer el PDF».` }
      let envio = ''
      if (enviarAlEmitir && e.correo) { setAvance(`Emitida la ${r.numero}. Mandándola a ${e.correo}…`); const k = await enviarPorCorreo(r.id, e.correo, quien); envio = ` ${k.texto}` }
      alEmitida?.(r.id, `Emitida con el nº ${r.numero}.${pdf}${r.pasos.length ? ` ${r.pasos.join(' ')}` : ''}${envio}`)
    } catch (x) {
      setFallo(x instanceof Error ? x.message : String(x))
    } finally { setGuardando(false); setAvance(null) }
  }
  async function guardar() {
    if (!e || !antes) return
    setGuardando(true); setFallo(null)
    try {
      const r = await guardarModificacion({ facturaId, antes, cliente: e.cliente, fecha: e.fecha, lineas: e.lineas, suplidos: e.suplidos, retencionId: e.retencionId, formaCobroId: e.formaCobroId, pagador: cambiaCliente && pagador, quien,
        otros: { vence: e.vence, notas: e.notas, localId: e.localId, correo: e.correo } })
      if (r.nada) { alSalir({ guardada: false, texto: r.texto, tono: 'ok' }); return }
      let pdf: string; let bien = true
      try {
        const p = await hacerPdfs(accountId, antes.companyId, [facturaId], () => undefined)
        bien = p.hechas > 0
        pdf = bien ? ' PDF rehecho.' : ` El PDF no se ha podido rehacer (${p.fallos[0]?.motivo ?? 'sin motivo'}): pulsa «Hacer los PDF que faltan».`
      } catch (x) {
        bien = false
        pdf = ` El PDF no se ha podido rehacer (${x instanceof Error ? x.message : String(x)}): pulsa «Hacer los PDF que faltan».`
      }
      setE(null); setVista(null); setConfirmar(false)
      alSalir({ guardada: true, texto: `${r.texto}${pdf}`, tono: bien ? 'ok' : 'mal' })
    } catch (x) {
      setFallo(x instanceof Error ? x.message : String(x))
    } finally { setGuardando(false) }
  }
  const imprimir = () => { if (doc.datos?.url) window.open(doc.datos.url, '_blank', 'noopener') }
  const enviar = () => setDialogo('enviar')
  const salirSiHay = (hacer: () => void) => { if (!hayCambio || window.confirm('Lo escrito no se ha guardado. ¿Salir sin guardarlo?')) hacer() }
  const nuevaFactura = () => salirSiHay(() => alAbrir(rutaNuevaFacturaVenta()))
  const copiar = () => salirSiHay(() => alAbrir(`${rutaNuevaFacturaVenta()}?copia=${encodeURIComponent(antes.id)}`))
  const irA = (v: { id: string } | null | undefined) => { if (v) salirSiHay(() => alIr(rutaFacturaVenta(v.id))) }
  const alTeclear = (k: KeyboardEvent) => {
    if (k.key === 'F6') { k.preventDefault(); document.getElementById('e8-ficha-cliente')?.click() }
    if (!mod) {
      if ((k.ctrlKey || k.metaKey) && k.key.toLowerCase() === 'p') { k.preventDefault(); imprimir() }
      if (k.key === 'PageUp') { k.preventDefault(); irA(vecinas?.antes) }
      if (k.key === 'PageDown') { k.preventDefault(); irA(vecinas?.despues) }
      return
    }
    if (k.key === 'F2') { k.preventDefault(); if (hay && !guardando) { if (esNueva) void emitir(); else setConfirmar(true) } }
    if (k.key === 'Escape' && !confirmar && buscando === null) { k.preventDefault(); if (hayCambio) deshacer(); else if (!esNueva) alSalir({ guardada: false }) }
  }
  // La nueva trae las condiciones de la ficha del cliente: su retención, vencimiento, forma de pago, correo y recargo.
  const conLoSuyo = (k: Cliente) => {
    if (!esNueva || rect || !k.id) return
    void condicionesDelCliente(accountId, antes.companyId || datosNueva?.companyId || '', k.id)
      .then((x) => setE((y) => (y && y.cliente.id === k.id ? { ...y, ...conCondiciones(y, x) } : y)), (x: unknown) => setFallo(x instanceof Error ? x.message : String(x)))
  }
  const elegirCliente = (k: Cliente) => {
    setRecargoDelCliente(false); setE({ ...e, cliente: k }); setBuscando(null); setNuevoCli(null); setMarcado(-1); conLoSuyo(k)
    void saldoDe(k.cuenta, antes.companyId, hoy).then((sx) => setNuevoCli({ saldo: sx }))
  }
  // AUD1 · El cliente, también con el teclado: Flechas para moverse, Intro para elegir (sin marcar, el único que hay), Escape cierra.
  const teclaCliente = (k: KeyboardEvent<HTMLInputElement>) => {
    if (k.key === 'F4') { k.preventDefault(); setLupaCliente(true); return }
    const r = teclaEnLista({ tecla: k.key, marcado, cuantos: buscando !== null && buscando.trim().length >= 2 && candidatosDe === buscando ? candidatos.length : 0 })
    if (k.key === 'Escape' && buscando !== null) { k.preventDefault(); k.stopPropagation(); setBuscando(null); return }
    if (!r) return
    k.preventDefault()
    if ('elige' in r) elegirCliente(candidatos[r.elige]); else setMarcado(r.marca)
  }
  const lineaCambia = (i: number) => cmp && JSON.stringify(e.lineas[i]) !== JSON.stringify(antes.lineas[i])
  const ivaUnico = c.porTipo.length === 1 ? c.porTipo[0] : null
  const chip = esNueva ? <span className="e8-chip" data-tono="azul" data-prueba="e8-chip">{datosNueva?.borradorId ? 'Borrador' : datosNueva?.copiaDe ? 'Nueva, copiada' : 'Nueva'}</span>
    : mod ? <span className="e8-chip" data-prueba="e8-chip">Modificando</span>
    : se.modificada ? <span className="e8-chip" data-tono="azul" data-prueba="e8-chip">Modificada</span>
      : <span className="e8-chip" data-tono="verde" data-prueba="e8-chip">Contabilizada</span>

  return (
    <div className="kf-ficha kf-emitida pl-exp-ficha e8-ficha" data-prueba={esNueva ? 'e8-nueva' : mod ? 'e8-modificando' : 'ficha-emitida-nucleo'} data-e8-modo={modo} data-piel="nueva" onKeyDown={alTeclear}>
      <Ventana id={esNueva ? 'ke8n' : mod ? 'ke8m' : 'ke8'} titulo={esNueva ? 'Factura nueva' : `Factura emitida ${antes.numero}`} etiqueta={chip} pestanas={[]} alCerrar={mod && !esNueva ? () => alSalir({ guardada: false }) : alCerrar}>
        <BarraHerramientas etiqueta="La barra"
          derecha={esNueva ? <>
            {!rect && <Boton data-boton="cliente-nuevo" onClick={() => setDialogo('cliente')}>Cliente nuevo</Boton>}
            <Boton icono={<RotateCcw size={15} aria-hidden="true" />} tecla="Esc" data-boton="deshacer" disabled={!hayCambio} onClick={deshacer}>Deshacer</Boton>
            <Boton icono={<FileClock size={15} aria-hidden="true" />} data-boton="guardar-borrador" disabled={guardando || !(hayCambio || datosNueva?.copiaDe)} onClick={() => void guardarBorrador()}
              title="Guardarla sin emitirla: sin número y sin asiento, para seguir otro día">Guardar borrador</Boton>
            <label className="e8-al-emitir" title={e.correo ? `Al emitirla, se manda a ${e.correo}` : 'Escribe el correo del cliente (en Cobro) para mandarla al emitir'}>
              <input type="checkbox" data-prueba="e8-enviar-al-emitir" checked={enviarAlEmitir && !!e.correo} disabled={!e.correo} onChange={(x) => setEnviarAlEmitir(x.target.checked)} />Enviar por correo al emitir</label>
            <EnLaBarra hueco="accion"><Boton tipo="primario" icono={<Save size={15} aria-hidden="true" />} tecla="F2" data-boton="emitir" disabled={!hay || guardando} onClick={() => void emitir()}
              title={faltaNueva ?? 'Emitirla: el número lo pone su serie'}>{guardando ? 'Emitiendo…' : 'Emitir'}</Boton></EnLaBarra>
          </> : mod ? <>
            <Boton icono={<RotateCcw size={15} aria-hidden="true" />} tecla="Esc" data-boton="deshacer" onClick={() => (hayCambio ? deshacer() : alSalir({ guardada: false }))}>{hayCambio ? 'Deshacer' : 'Salir'}</Boton>
            <EnLaBarra hueco="accion"><Boton tipo="primario" icono={<Save size={15} aria-hidden="true" />} tecla="F2" data-boton="guardar-modificar" disabled={!hay || guardando} onClick={() => setConfirmar(true)}>Guardar</Boton></EnLaBarra>
          </> : <>
            {antes.estado === 'emitida' && !rect && <Boton data-boton="rectificar" onClick={() => setDialogo('rectificar')} title="Una factura rectificativa de esta (importes, anularla o los datos del cliente)">Rectificar</Boton>}
            {antes.estado === 'emitida' && !rect && pendienteCobro > 0.004 && <Boton data-boton="registrar-cobro" onClick={() => setDialogo('cobro')}>Registrar cobro</Boton>}
            {doc.datos && !doc.datos.url && <Boton data-boton="hacer-pdf" disabled={guardando} onClick={() => void hacerElPdf()}>Hacer el PDF</Boton>}
            <Boton icono={<Printer size={15} aria-hidden="true" />} data-boton="imprimir" disabled={!doc.datos?.url} onClick={imprimir}>Imprimir</Boton>
            {texto?.puede && <Boton data-boton="corregir-texto" onClick={() => setDialogo('texto')} title="Cambiar solo el texto de los conceptos, sin rectificativa: importes, IVA, cliente y fechas no cambian">Corregir texto</Boton>}
            <Boton icono={<Mail size={15} aria-hidden="true" />} data-boton="enviar-cliente" disabled={enviando || (!se.condiciones.enviada.ok && !doc.datos?.url)} onClick={enviar}>{enviando ? 'Enviando…' : !se.condiciones.enviada.ok ? 'Reenviar al cliente' : 'Enviar al cliente'}</Boton>
            {se.puede && <EnLaBarra hueco="accion"><Boton tipo="primario" icono={<Pencil size={15} aria-hidden="true" />} data-boton="modificar" onClick={alModificar} title="Corregir esta factura sin rectificativa: el número no cambia">Modificar</Boton></EnLaBarra>}
          </>}>
          <BotonBarra icono={<Save aria-hidden="true" />} etiqueta={esNueva ? 'Emitir (F2)' : mod ? 'Guardar (F2)' : 'Guardar: en consulta no hay nada que guardar'} disabled={!hay} onClick={() => (esNueva ? void emitir() : setConfirmar(true))} />
          <BotonBarra icono={<X aria-hidden="true" />} etiqueta={mod ? 'Deshacer lo escrito' : 'Cerrar'} onClick={mod ? deshacer : alCerrar} />
          <BotonBarra icono={<FilePlus2 aria-hidden="true" />} etiqueta="Factura nueva" data-boton="nueva" onClick={nuevaFactura} />
          <SeparadorBarra />
          <BotonBarra icono={<ArrowLeft aria-hidden="true" />} data-boton="anterior" disabled={mod || !vecinas?.antes} onClick={() => irA(vecinas?.antes)}
            etiqueta={mod ? 'Anterior: guarda o deshaz antes' : vecinas?.antes ? `La anterior de la serie: ${vecinas.antes.numero} (Re Pág)` : vecinas ? 'Es la primera de su serie este año' : 'Anterior'} />
          <BotonBarra icono={<ArrowRight aria-hidden="true" />} data-boton="siguiente" disabled={mod || !vecinas?.despues} onClick={() => irA(vecinas?.despues)}
            etiqueta={mod ? 'Siguiente: guarda o deshaz antes' : vecinas?.despues ? `La siguiente de la serie: ${vecinas.despues.numero} (Av Pág)` : vecinas ? 'Es la última de su serie este año' : 'Siguiente'} />
          <SeparadorBarra />
          <span className="e8-doc-barra"><span className="e8-gris">Documento</span><span className="pl-caja" data-e8="ver"><input className="pl-codigo" readOnly tabIndex={-1} aria-label="Documento" value={esNueva ? 'nueva' : antes.numero.split('/').pop() ?? antes.numero} /></span></span>
          {e.cliente.id ? <Link id="e8-ficha-cliente" className="pl-exp-enlace-barra" to={rutaConta(CONTA.rutas.tercero, { partyId: e.cliente.id })} data-prueba="ficha-cliente"><UserRound size={16} aria-hidden="true" />Ficha cliente</Link>
            : <span className="pl-exp-enlace-barra" aria-disabled="true" title="Elige el cliente"><UserRound size={16} aria-hidden="true" />Ficha cliente</span>}
          <button type="button" className="pl-exp-enlace-barra" data-boton="copiar" disabled={esNueva} onClick={copiar}
            title={esNueva ? 'Emítela antes de copiarla' : 'Una factura nueva igual a esta, con fecha de hoy; el número lo pone su serie al emitirla'}><Copy size={16} aria-hidden="true" />Copiar</button>
          {esNueva && datosNueva?.borradorId && <button type="button" className="pl-exp-enlace-barra" data-boton="borrar-borrador" onClick={() => setDialogo('borrar')}><Trash2 size={16} aria-hidden="true" />Borrar el borrador</button>}
        </BarraHerramientas>
        {!mod && <BandaPruebas />}
        {!esNueva && <FranjaErp10 linea={erp10.linea} companyId={antes.companyId} entryId={antes.entryId} fecha={ficha?.asiento?.fecha ?? null} quien={quien} releer={erp10.releer} />}
        {esNueva
          ? <div className="e8-franja" role="status" data-prueba="e8-franja-nueva"><FilePlus2 aria-hidden="true" />{datosNueva?.borradorId ? 'Factura guardada en borrador' : datosNueva?.copiaDe ? 'Factura nueva, copiada' : 'Factura nueva'}: aún no está emitida. El número lo pone su serie al pulsar «Emitir».
              <span className="e8-der">Fecha de hoy · revisa y emite</span></div>
          : mod
          ? <div className="e8-franja" role="status"><Pencil aria-hidden="true" />Estás modificando la factura <b>{antes.numero}</b>. El número no cambia.
              <span className="e8-der">Los campos en blanco se pueden cambiar · los grises con candado, no</span></div>
          : <CondicionesEmitida se={se} rectificando={rectificando} alRectificar={alRectificar} alVerHistorial={() => alVerHistorial(true)} />}
        {rect && (
          <div className="e8-rect" data-prueba="e8-rectifica">
            <span>Rectificativa de la <Link to={rutaFacturaVenta(rect.id)}>{rect.numero || 'factura de origen'}</Link> · {rect.tipo === 'anular' ? 'la anula entera' : rect.tipo === 'datos' ? 'corrige los datos del cliente' : 'corrige los importes'}</span>
            {esNueva ? <label className="e8-motivo">Motivo <input data-prueba="e8-motivo" value={e.motivo ?? ''} placeholder="Sale en la factura" onChange={(x) => setE({ ...e, motivo: x.target.value })} /></label>
              : <span className="e8-gris">· {rect.motivo}</span>}
          </div>
        )}
        {esNueva && !rect && e.recargo !== undefined && (e.recargo || recargoDelCliente) && (
          <div className="e8-rect" data-prueba="e8-recargo">
            <label className="e8-al-emitir"><input type="checkbox" checked={!!e.recargo} onChange={(x) => { setRecargoDelCliente(true); setE({ ...e, recargo: x.target.checked }) }} /> Con recargo de equivalencia</label>
            <span className="e8-gris">El cliente está en ese régimen (su ficha): sus compras de bienes lo llevan; los servicios, no.</span>
          </div>
        )}
        {!esNueva && hayExenta && antes.porque && <div className="e8-rect" data-prueba="porque-sin-iva-leer"><span>Sin IVA: {MENCION_SIN_IVA[antes.porque]}</span></div>}
        {esNueva && hayExenta && (
          <div className="e8-rect" data-prueba="e8-porque">
            <span>{zona === 'fuera' ? 'El cliente está fuera de la UE y hay conceptos sin IVA: ¿qué le has vendido?' : zona === 'ue' ? 'El cliente es de otro país de la UE y hay conceptos sin IVA: ¿qué le has vendido?' : 'Hay conceptos sin IVA: ¿por qué?'}</span>
            <select aria-label="Por qué va sin IVA" value={e.porque ?? ''} onChange={(x) => setE({ ...e, porque: (x.target.value || null) as PorqueSinIvaCodigo | null })}>
              <option value="">Elige…</option>
              {opcionesSinIva(zona).map((o) => <option key={o.codigo} value={o.codigo}>{o.titulo}: {o.texto}</option>)}
              {e.porque && !opcionesSinIva(zona).some((o) => o.codigo === e.porque) && <option value={e.porque}>{MENCION_SIN_IVA[e.porque]}</option>}
            </select>
            {porqueMal && <span className="e8-porque-mal" role="alert">{porqueMal}</span>}
          </div>
        )}
        {(!mod || esNueva) && aviso && <p className="pl-exp-aviso-linea" data-tono={aviso.tono} role={aviso.tono === 'ok' ? 'status' : 'alert'} data-prueba="aviso-ficha" title={aviso.texto}>{aviso.texto}</p>}
        {avance && <p className="pl-exp-aviso-linea" role="status" data-prueba="avance-emitir">{avance}</p>}
        {fallo && <p className="pl-exp-aviso-linea" data-tono="mal" role="alert" data-prueba="aviso-ficha">{fallo}</p>}
        <div className="e8-cuerpo">
          <ConPdf persona={cuentaConta.userId ? { cuenta: accountId, usuario: cuentaConta.userId } : null} minimo={MINIMO_FICHA} ficha={<div className="e8-izq">
            <Recuadro nombre="Factura">
              <Fila columnas="minmax(110px,0.9fr) 70px minmax(150px,1.3fr) 120px 120px 120px minmax(150px,1.1fr)" estrechas="110px 60px minmax(0,1.3fr) 92px 112px 112px minmax(0,1fr)">
                <Campo rotulo="Tipo de introducción" como={como('fijo')}><input readOnly tabIndex={-1} value="Factura emitida" /></Campo>
                {esNueva && !rect && ejercicios.length > 0
                  ? <Campo rotulo="Periodo" para="e8-periodo" como="libre"><SelectorPeriodo id="e8-periodo" fecha={e.fecha} ejercicios={ejercicios} hoy={hoy} poner={(x) => setE({ ...e, fecha: x })} /></Campo>
                  : <Campo rotulo="Periodo" como={como('fijo')}><input readOnly tabIndex={-1} value={antes.fecha.slice(0, 4)} /></Campo>}
                {conLista
                  ? <Campo rotulo="Serie" para="e8-serie" como={como('libre')}>
                      <select id="e8-serie" data-prueba="e8-serie" value={serieElegida ?? ''} title="Las series de Numeración de la empresa" onChange={(x) => setE({ ...e, serie: x.target.value })}>
                        {elegibles.map((s) => <option key={s.serie} value={s.serie}>{`${s.serie} · ${s.nombre}`}</option>)}
                      </select>
                    </Campo>
                  : <Campo rotulo="Serie" como={como('fijo')}><input readOnly tabIndex={-1} value={`${antes.serie ?? se.asiento.serie ?? 1} · ${antes.serieNombre ?? (antes.rectifica ? 'Rectificativas' : 'Facturas emitidas')}`} /></Campo>}
                <Campo rotulo="Nº factura" como={como('fijo')}><input className="pl-codigo" readOnly tabIndex={-1} value={esNueva ? '' : antes.numero} placeholder={esNueva ? laSerie ? laSerie.siguienteTexto : 'al emitir' : undefined} data-prueba="e8-numero"
                  title={laSerie ? `Saldrá la ${laSerie.siguienteTexto} si nadie emite antes en la serie ${laSerie.serie}${laSerie.leerErp10 ? '; antes de numerarla, Sumied comprueba el número en ERP10' : ''}. El número lo pone la serie al pulsar «Emitir».` : undefined} /></Campo>
                <Campo rotulo="F. factura" para="e8-fecha" como={como('libre')} cambio={cmp && e.fecha !== antes.fecha} antes={fecha(antes.fecha)}
                  nota={fueraDeOrden ? <span className="e8-antes" role="alert" data-prueba="e8-fecha-orden">{fueraDeOrden}</span> : undefined}>
                  {mod ? <input id="e8-fecha" type="date" className="pl-codigo" value={e.fecha} min={esNueva ? laSerie?.ultimaFecha ?? undefined : `${antes.fecha.slice(0, 4)}-01-01`} max={esNueva ? undefined : `${antes.fecha.slice(0, 4)}-12-31`} onChange={(x) => { if (x.target.value) setE({ ...e, fecha: x.target.value }) }} />
                    : <input id="e8-fecha" className="pl-codigo" readOnly tabIndex={-1} value={fecha(antes.fecha)} />}
                </Campo>
                {/* btgor2 · La fecha de operación (RD 1619/2012, art. 6.1.f): solo si no es la de la factura. Va en el PDF, el libro
                    de IVA (el 303 la cuenta en su periodo), VeriFactu y la salida a ERP10. Vacía = la de la factura. */}
                <Campo rotulo="F. operación" para="e8-fecha-op" como={como(conOperacion ? 'libre' : 'fijo')}
                  nota={opMal ? <span className="e8-antes" role="alert" data-prueba="e8-fecha-op-mal">{opMal}</span> : undefined}>
                  {mod && conOperacion
                    ? <input id="e8-fecha-op" type="date" className="pl-codigo" value={e.fechaOperacion ?? ''} max={e.fecha} data-prueba="e8-fecha-op"
                        title="Solo si la operación (la venta o el servicio) fue otro día que la factura. Vacía: la de la factura."
                        onChange={(x) => setE({ ...e, fechaOperacion: x.target.value || null })} />
                    : <input id="e8-fecha-op" className="pl-codigo" readOnly tabIndex={-1} value={antes.fechaOperacion ? fecha(antes.fechaOperacion) : ''} placeholder="la de la factura" data-prueba="e8-fecha-op" />}
                </Campo>
                <Campo rotulo="Tipo de operación" como={como('calc')}><input readOnly tabIndex={-1} value={ficha?.operacion ?? ''} title="De la ficha del cliente" /></Campo>
              </Fila>
              <Fila columnas="130px minmax(0,1fr) 120px 110px auto">
                <Campo rotulo="Cliente" para="e8-cliente" como={como('libre')} cambio={cmp && cambiaCliente} antes={antes.cliente.cuenta ?? ''} lupa={() => { setBuscando(null); setLupaCliente(true) }}>
                  {mod ? <input id="e8-cliente" className="pl-codigo" aria-label="Cliente: escribe su nombre o su NIF" placeholder="Nombre o NIF" value={buscando ?? e.cliente.cuenta ?? ''}
                    onFocus={() => setBuscando('')} onChange={(x) => { setBuscando(x.target.value); setMarcado(-1) }} onKeyDown={teclaCliente}
                    role="combobox" aria-autocomplete="list" aria-expanded={buscando !== null} aria-controls="e8-clientes" aria-activedescendant={buscando !== null && candidatos[marcado] ? `e8-cliente-${marcado}` : undefined} onBlur={() => setTimeout(() => setBuscando(null), 180)} data-prueba="e8-cliente" />
                    : <input id="e8-cliente" className="pl-codigo" readOnly tabIndex={-1} value={antes.cliente.cuenta ?? ''} />}
                </Campo>
                <Campo rotulo="Nombre" como={como('calc')} cambio={cmp && cambiaCliente} antes={antes.cliente.nombre}><input readOnly tabIndex={-1} value={e.cliente.nombre} data-prueba="e8-nombre" /></Campo>
                <Campo rotulo="N.I.F." como={como('calc')} cambio={cmp && cambiaCliente} antes={antes.cliente.nif}><input className="pl-codigo" readOnly tabIndex={-1} value={e.cliente.nif} /></Campo>
                <Campo rotulo="Saldo a la fecha" como={como('calc')}><input className="pl-num" readOnly tabIndex={-1} value={saldo === null ? '' : cifra(saldo)} data-prueba="e8-saldo" /></Campo>
                <div className="e8-ficha-cli">{e.cliente.id ? <Link to={rutaConta(CONTA.rutas.tercero, { partyId: e.cliente.id })}><UserRound size={13} aria-hidden="true" />Ficha del cliente</Link>
                  : <span aria-disabled="true" title="Elige el cliente"><UserRound size={13} aria-hidden="true" />Ficha del cliente</span>}</div>
              </Fila>
              {mod && buscando !== null && (
                <ul id="e8-clientes" className="e8-lista" role="listbox" aria-label="Clientes" data-prueba="e8-clientes">
                  {buscando.trim().length < 2 ? <li className="e8-gris">Escribe dos letras del nombre o del NIF.</li>
                    : candidatos.length === 0 ? <li className="e8-gris">Ningún cliente encaja con lo que buscas. Si es nuevo aquí, escribe su NIF entero o dalo de alta.</li>
                    : candidatos.map((k, i) => (
                      <li key={k.id} id={`e8-cliente-${i}`} role="option" aria-selected={marcado >= 0 ? i === marcado : k.id === e.cliente.id} data-marcado={i === marcado ? '' : undefined}
                        ref={i === marcado ? (li) => li?.scrollIntoView({ block: 'nearest' }) : undefined}
                        onMouseDown={(x) => { x.preventDefault(); elegirCliente(k) }}>
                        <b className="pl-codigo">{k.cuenta ?? 'sin 430'}</b> · {k.nombre} · <span className="pl-codigo">{k.nif || 'sin NIF'}</span>{k.deOtra ? ' · nuevo en esta empresa' : ''}</li>))}
                </ul>
              )}
              <Fila columnas="minmax(0,1.3fr) 80px minmax(0,0.8fr) minmax(0,1.6fr)">
                <Campo rotulo="Dirección fiscal" como={como('calc')} cambio={cmp && cambiaCliente && e.cliente.calle !== antes.cliente.calle} antes={antes.cliente.calle}><input readOnly tabIndex={-1} value={e.cliente.calle} /></Campo>
                <Campo rotulo="C.P." como={como('calc')} cambio={cmp && cambiaCliente && e.cliente.cp !== antes.cliente.cp} antes={antes.cliente.cp}><input className="pl-codigo" readOnly tabIndex={-1} value={e.cliente.cp} /></Campo>
                <Campo rotulo="Población" como={como('calc')} cambio={cmp && cambiaCliente && e.cliente.ciudad !== antes.cliente.ciudad} antes={antes.cliente.ciudad}><input readOnly tabIndex={-1} value={e.cliente.ciudad} /></Campo>
                <Campo rotulo="Concepto del asiento" como={como('calc')} cambio={cmp && cambiaCliente} antes={ficha?.asiento?.concepto ?? ''}>
                  <input readOnly tabIndex={-1} data-prueba="e8-concepto-asiento" value={esNueva ? (e.cliente.id ? `Factura (su número al emitir) · ${e.cliente.nombre}` : '') : cmp && cambiaCliente && ficha?.asiento ? ficha.asiento.concepto.replace(antes.cliente.nombre, e.cliente.nombre) : ficha?.asiento?.concepto ?? ''} /></Campo>
              </Fila>
              {mod && <span className="e8-nota"><Info aria-hidden="true" />{esNueva && !e.cliente.id ? 'Escribe el nombre o el NIF del cliente. ' : ''}El nombre, el NIF y la dirección salen de la ficha del cliente, como al hacer una factura: se cambian en su ficha.</span>}
            </Recuadro>

            <Recuadro nombre="Conceptos">
              <div className="e8-lineas" data-prueba="e8-lineas" data-modo={modo}>
                <span className="pl-rotulo">Concepto (sale en la factura)</span><span className="pl-rotulo">Subcuenta de ingreso</span><span className="pl-rotulo">Nombre</span>
                <span className="pl-rotulo">% IVA</span><span className="pl-rotulo" style={{ textAlign: 'right' }}>{rect ? 'Debe ser' : 'Base'}</span><span />
                {e.lineas.map((l, i) => {
                  const v = antes.lineas[i]
                  const cambia = lineaCambia(i)
                  const cuentaL = cat.cuentasVenta.find((k) => k.id === l.cuentaId)
                  return [
                    <div key={`c${i}`}><span className="pl-caja" data-e8={como('libre')} data-e8-cambio={cambia && l.concepto !== v?.concepto ? 'si' : undefined}>
                      <input aria-label={`Concepto ${i + 1}`} readOnly={!mod || lineasFijas} tabIndex={mod && !lineasFijas ? undefined : -1} value={l.concepto} onChange={(x) => ponerLinea(i, { concepto: x.target.value })} /></span>
                      {cambia && v && l.concepto !== v.concepto ? <span className="e8-antes">antes: {v.concepto}</span> : null}</div>,
                    <span key={`k${i}`} className="pl-caja" data-e8={como('libre')} data-e8-cambio={cambia && l.cuentaId !== v?.cuentaId ? 'si' : undefined}>
                      {mod ? <select aria-label={`Subcuenta de ingreso ${i + 1}`} value={l.cuentaId} onChange={(x) => ponerLinea(i, { cuentaId: x.target.value })}>
                        {cat.cuentasVenta.map((k) => <option key={k.id} value={k.id}>{k.codigo}</option>)}</select>
                        : <input className="pl-codigo" readOnly tabIndex={-1} aria-label={`Subcuenta de ingreso ${i + 1}`} value={cuentaL?.codigo ?? ''} />}</span>,
                    <span key={`n${i}`} className="pl-caja" data-e8={como('calc')}><input readOnly tabIndex={-1} value={cuentaL?.nombre ?? ''} /></span>,
                    <span key={`t${i}`} className="pl-caja" data-e8={como('libre')} data-e8-cambio={cambia && l.tipoId !== v?.tipoId ? 'si' : undefined}>
                      {mod ? <select aria-label={`% IVA ${i + 1}`} value={l.tipoId} onChange={(x) => ponerLinea(i, { tipoId: x.target.value, pct: cat.tipos.find((t) => t.id === x.target.value)?.pct ?? 0 })}>
                        {cat.tipos.map((t) => <option key={t.id} value={t.id}>{t.exento ? 'Exento' : `${t.pct} %`}</option>)}</select>
                        : <input className="pl-num" readOnly tabIndex={-1} aria-label={`% IVA ${i + 1}`} value={cat.tipos.find((t) => t.id === l.tipoId)?.exento ? 'Exento' : `${l.pct} %`} />}</span>,
                    <div key={`b${i}`}><span className="pl-caja" data-e8={como('libre')} data-e8-cambio={cambia && (!v || importeLinea(l) !== importeLinea(v)) ? 'si' : undefined}>
                      <input className="pl-num" aria-label={`Base ${i + 1}`} inputMode="decimal" readOnly={!mod || lineasFijas} tabIndex={mod && !lineasFijas ? undefined : -1} defaultValue={cifra(importeLinea(l))} key={`${modo}:${i}:${importeLinea(l)}`}
                        onBlur={(x) => { if (!mod || lineasFijas) return; const z = Number(x.target.value.replace(/\./g, '').replace(',', '.')); if (Number.isFinite(z) && redondear(z) !== importeLinea(l)) ponerLinea(i, { cantidad: 1, precio: redondear(z), descuento: 0 }) }} /></span>
                      {cambia && v && importeLinea(l) !== importeLinea(v) ? <span className="e8-antes">antes: {cifra(importeLinea(v))}</span> : null}</div>,
                    mod ? <button key={`x${i}`} type="button" className="e8-papelera" aria-label={`Quitar el concepto ${i + 1}`} disabled={e.lineas.length < 2}
                      onClick={() => setE({ ...e, lineas: e.lineas.filter((_, k) => k !== i) })}><Trash2 aria-hidden="true" /></button> : <span key={`x${i}`} />,
                  ]
                })}
              </div>
              {mod && !lineasFijas && <button type="button" className="e8-mas" data-boton="otro-concepto" onClick={() => setE({ ...e, lineas: [...e.lineas, { ...(e.lineas[e.lineas.length - 1] ?? antes.lineas[0]), concepto: '', cantidad: 1, precio: 0, descuento: 0, retencionId: null }] })}>
                <Plus size={13} aria-hidden="true" />Otro concepto</button>}
            </Recuadro>

            {rect && dif && (
              <Recuadro nombre="Qué corrige">
                <table className="e8-corrige" data-prueba="e8-corrige">
                  <thead><tr><th>Concepto</th><th className="e8-num">En la {rect.numero}</th><th className="e8-num">Debe ser</th><th className="e8-num">Diferencia</th></tr></thead>
                  <tbody>
                    {Array.from({ length: Math.max(rect.lineas.length, ahoraRect.length) }, (_, i) => {
                      const a = rect.lineas[i] ? importeLinea(rect.lineas[i]) : 0; const d = ahoraRect[i] ? importeLinea(ahoraRect[i]) : 0
                      return <tr key={i} data-cambia={a !== d ? 'si' : undefined}><td>{ahoraRect[i]?.concepto ?? rect.lineas[i]?.concepto}</td><td className="e8-num">{cifra(a)}</td><td className="e8-num">{cifra(d)}</td><td className="e8-num">{cifra(redondear(d - a))}</td></tr>
                    })}
                  </tbody>
                  <tfoot>
                    <tr><td>Base</td><td className="e8-num">{cifra(dif.antes.base)}</td><td className="e8-num">{cifra(dif.ahora.base)}</td><td className="e8-num">{cifra(dif.base)}</td></tr>
                    <tr><td>IVA</td><td className="e8-num">{cifra(dif.antes.iva)}</td><td className="e8-num">{cifra(dif.ahora.iva)}</td><td className="e8-num">{cifra(dif.iva)}</td></tr>
                    {e.recargo && <tr><td>Recargo de equivalencia</td><td className="e8-num">{cifra(dif.antes.recargo)}</td><td className="e8-num">{cifra(dif.ahora.recargo)}</td><td className="e8-num">{cifra(dif.recargo)}</td></tr>}
                    <tr><td><b>Total</b></td><td className="e8-num">{cifra(redondear(dif.antes.base + dif.antes.iva + dif.antes.recargo))}</td><td className="e8-num">{cifra(redondear(dif.ahora.base + dif.ahora.iva + dif.ahora.recargo))}</td><td className="e8-num"><b>{cifra(dif.total)}</b></td></tr>
                  </tfoot>
                </table>
                <p className="e8-nota e8-gris">{rect.tipo === 'anular' ? 'La anula entera: todo vuelve a cero.' : rect.tipo === 'datos' ? 'Corrige los datos del cliente: los importes no cambian.' : 'Esta factura lleva solo la diferencia: es lo que suma o resta a la que corrige.'}</p>
              </Recuadro>
            )}

            <Recuadro nombre="Importes">
              <Fila columnas="100px 60px 90px 60px 76px minmax(110px,1fr) 56px 80px 90px minmax(110px,0.9fr)" estrechas="78px 48px 72px 58px 56px minmax(92px,1fr) 52px 62px 68px minmax(104px,1.1fr)">
                <Campo rotulo="Base imponible" como={como('calc')} cambio={cmp && c.base !== redondear(antes.lineas.reduce((a, l) => a + importeLinea(l), 0))}><input className="pl-num" readOnly tabIndex={-1} value={euros(dif ? dif.base : c.base)} /></Campo>
                <Campo rotulo="% IVA" como={como('calc')}><input className="pl-num" readOnly tabIndex={-1} value={ivaUnico ? `${ivaUnico.pct} %` : c.porTipo.length ? 'varios' : ''} /></Campo>
                <Campo rotulo="Cuota" como={como('calc')}><input className="pl-num" readOnly tabIndex={-1} value={cifra(dif ? dif.iva : c.iva)} /></Campo>
                <Campo rotulo="% Rec." como={como('calc')}><input className="pl-num" readOnly tabIndex={-1} value={!e.recargo ? '0 %' : ivaUnico ? `${(cat.tipos.find((t) => t.pct === ivaUnico.pct && !t.exento)?.recargo ?? 0).toLocaleString('es-ES')} %` : 'varios'} /></Campo>
                <Campo rotulo="Recargo" como={como('calc')}><input className="pl-num" readOnly tabIndex={-1} aria-label="Cuota del recargo de equivalencia" value={e.recargo ? cifra(dif ? dif.recargo : c.recargo) : ''} /></Campo>
                <Campo rotulo="Retención" para="e8-ret" como={como('libre')} cambio={cmp && e.retencionId !== antes.retencionId} antes={nombreRet(antes.retencionId)}>
                  {mod ? <select id="e8-ret" value={e.retencionId ?? ''} onChange={(x) => setE({ ...e, retencionId: x.target.value || null })}>
                    <option value="">Sin retención</option>{cat.retenciones.map((r) => <option key={r.id} value={r.id}>{r.nombre}</option>)}</select>
                    : <input id="e8-ret" readOnly tabIndex={-1} value={nombreRet(antes.retencionId)} />}</Campo>
                <Campo rotulo="%" como={como('calc')}><input className="pl-num" readOnly tabIndex={-1} value={e.retencionId ? `${retPct(e.retencionId)} %` : ''} /></Campo>
                <Campo rotulo="Cuota" como={como('calc')}><input className="pl-num" readOnly tabIndex={-1} value={c.retencion ? cifra(c.retencion) : ''} /></Campo>
                <Campo rotulo="Suplidos" como={como('calc')} cambio={cmp && c.suplidos !== redondear(antes.suplidos.reduce((a, x) => a + x.importe, 0))}><input className="pl-num" readOnly tabIndex={-1} value={euros(c.suplidos)} /></Campo>
                <div className="e8-total" data-e8-cambio={cmp && redondear(c.total) !== redondear(antes.total) ? 'si' : undefined} data-prueba="e8-total">
                  <small>{rect ? 'Total de la rectificativa' : 'Total factura'}</small><b data-prueba="e8-total-cifra">{cifra(dif ? dif.total : c.total)}</b>
                  {rect && <span className="e8-antes" style={{ color: 'var(--g-5b6675, #5B6675)' }}>la diferencia con la {rect.numero}</span>}
                  {cmp && redondear(c.total) !== redondear(antes.total) && <span className="e8-antes">antes: {cifra(antes.total)}</span>}</div>
              </Fila>
              {e.suplidos.map((x, i) => (
                <Fila key={i} columnas="minmax(0,2fr) 140px 120px 26px">
                  <Campo rotulo={`Suplido ${i + 1}`} como={como('libre')}><input aria-label={`Suplido ${i + 1}`} readOnly={!mod} value={x.concepto} onChange={(y) => setE({ ...e, suplidos: e.suplidos.map((z, k) => (k === i ? { ...z, concepto: y.target.value } : z)) })} /></Campo>
                  <Campo rotulo="Cuenta" como={como('libre')}>{mod ? <select aria-label={`Cuenta del suplido ${i + 1}`} value={x.cuentaId} onChange={(y) => setE({ ...e, suplidos: e.suplidos.map((z, k) => (k === i ? { ...z, cuentaId: y.target.value } : z)) })}>
                    {cat.cuentasSuplido.map((k) => <option key={k.id} value={k.id}>{k.codigo} · {k.nombre}</option>)}</select> : <input className="pl-codigo" readOnly tabIndex={-1} value={codigoDe(x.cuentaId)} />}</Campo>
                  <Campo rotulo="Importe" como={como('libre')} cambio={cmp && x.importe !== antes.suplidos[i]?.importe} antes={antes.suplidos[i] ? cifra(antes.suplidos[i].importe) : 'nuevo'}>
                    <input className="pl-num" aria-label={`Importe del suplido ${i + 1}`} inputMode="decimal" readOnly={!mod} defaultValue={cifra(x.importe)} onBlur={(y) => { if (!mod) return; const z = Number(y.target.value.replace(/\./g, '').replace(',', '.')); if (Number.isFinite(z) && z > 0) setE({ ...e, suplidos: e.suplidos.map((w, k) => (k === i ? { ...w, importe: redondear(z) } : w)) }) }} /></Campo>
                  {mod ? <button type="button" className="e8-papelera" style={{ alignSelf: 'end' }} aria-label={`Quitar el suplido ${i + 1}`} onClick={() => setE({ ...e, suplidos: e.suplidos.filter((_, k) => k !== i) })}><Trash2 aria-hidden="true" /></button> : <span />}
                </Fila>
              ))}
              {mod && !rect && cat.cuentasSuplido.length > 0 && <button type="button" className="e8-mas" data-boton="otro-suplido"
                onClick={() => setE({ ...e, suplidos: [...e.suplidos, { concepto: '', importe: 0, cuentaId: cat.cuentasSuplido.find((k) => k.codigo.startsWith('55'))?.id ?? cat.cuentasSuplido[0].id }] })}><Plus size={13} aria-hidden="true" />Suplido</button>}
              {mod && cobrado > c.total + 0.005 && <p className="e8-error" role="alert">Tiene {euros(cobrado)} cobrados: el total no puede quedar por debajo.</p>}
            </Recuadro>

            <Recuadro nombre="Otros datos">
              <Fila columnas={`120px minmax(0,1fr) ${locales.length ? 'minmax(140px,0.8fr) ' : ''}minmax(0,1.4fr)`}>
                <Campo rotulo="Vencimiento" para="e8-vence" como={como('libre')} cambio={cmp && e.vence !== (antes.vence ?? null)} antes={fecha(antes.vence)}>
                  {mod ? <input id="e8-vence" type="date" className="pl-codigo" value={e.vence ?? ''} onChange={(x) => setE({ ...e, vence: x.target.value || null })} />
                    : <input id="e8-vence" className="pl-codigo" readOnly tabIndex={-1} value={fecha(antes.vence)} />}</Campo>
                <Campo rotulo="Correo del cliente" para="e8-correo" como={como('libre')} cambio={cmp && e.correo !== (antes.correo ?? null)} antes={antes.correo ?? ''}>
                  <input id="e8-correo" type="email" readOnly={!mod} tabIndex={mod ? undefined : -1} value={e.correo ?? ''} placeholder={mod ? 'a quién se le manda' : ''} onChange={(x) => setE({ ...e, correo: x.target.value.trim() || null })} /></Campo>
                {locales.length > 0 && <Campo rotulo="Local" para="e8-local" como={como('libre')} cambio={cmp && e.localId !== (antes.localId ?? null)} antes={nombreLocal(antes.localId ?? null)}>
                  {mod ? <select id="e8-local" value={e.localId ?? ''} onChange={(x) => setE({ ...e, localId: x.target.value || null })}><option value="">Común</option>{locales.map((l) => <option key={l.id} value={l.id}>{l.nombre}</option>)}</select>
                    : <input id="e8-local" readOnly tabIndex={-1} value={nombreLocal(antes.localId ?? null)} />}</Campo>}
                <Campo rotulo="Notas (salen en la factura)" para="e8-notas" como={como('libre')} cambio={cmp && e.notas !== (antes.notas ?? null)} antes={antes.notas ?? ''}>
                  <input id="e8-notas" readOnly={!mod} tabIndex={mod ? undefined : -1} value={e.notas ?? ''} onChange={(x) => setE({ ...e, notas: x.target.value || null })} /></Campo>
              </Fila>
            </Recuadro>

            <Recuadro nombre="Cobro">
              <Fila columnas="minmax(130px,0.9fr) 110px minmax(90px,0.8fr) minmax(190px,1.3fr) minmax(0,1.1fr)">
                <Campo rotulo="Forma de pago" para="e8-forma" como={como('libre')} cambio={cmp && e.formaCobroId !== antes.formaCobroId} antes={nombreForma(antes.formaCobroId)}>
                  {mod ? <select id="e8-forma" value={e.formaCobroId ?? ''} onChange={(x) => setE({ ...e, formaCobroId: x.target.value || null })}>
                    <option value="">Sin forma de pago</option>{cat.formas.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}</select>
                    : <input id="e8-forma" readOnly tabIndex={-1} value={nombreForma(antes.formaCobroId)} />}</Campo>
                <Campo rotulo="Subcuenta de cobro" como={como('calc')}><input className="pl-codigo" readOnly tabIndex={-1} value={ficha?.cobro?.cuenta ?? ''} placeholder="pendiente" /></Campo>
                <Campo rotulo="Nombre" como={como('calc')}><input readOnly tabIndex={-1} value={ficha?.cobro?.nombre ?? ''} /></Campo>
                <div><div className="pl-campo"><span className="pl-rotulo">Cobros enlazados {se.cobros.length > 0 && cobrado >= antes.total - 0.005 && <span className="e8-cobrada">cobrada</span>}</span>
                  <span className="e8-cobros" data-prueba="e8-cobros">{se.cobros.length ? se.cobros.map((k) => <span key={k.asiento} className="e8-cobro"><CheckCircle2 aria-hidden="true" />{fecha(k.fecha).slice(0, 5)} {cifra(k.importe)}</span>) : <span className="e8-gris" style={{ fontSize: 12 }}>Ninguno: pendiente de cobrar</span>}</span></div>
                  {mod && se.cobros.length > 0 && <span className="e8-nota e8-gris">siguen enlazados al guardar</span>}</div>
                <Campo rotulo="Pagador en GoCardless" como={como('calc')} nota={mod && cambiaCliente && se.pagador.length ? <span className="e8-nota"><Info aria-hidden="true" />Al guardar te propongo pasarlo a {e.cliente.nombre}</span> : undefined}>
                  <input readOnly tabIndex={-1} value={pagadorNombre || '—'} /></Campo>
              </Fila>
            </Recuadro>

            <div className="e8-asiento" data-prueba="e8-asiento">
              <div className="e8-asiento-cab">{esNueva ? <>El asiento que se genera <span className="e8-vivo">● al emitirla, con su número</span></> : mod ? <>El asiento que se genera <span className="e8-vivo">● se rehace al teclear</span><span className="e8-der">Lo marcado en naranja es lo que cambia</span></>
                : <>El asiento <span className="e8-gris" style={{ fontWeight: 400 }}>Serie {ficha?.asiento?.serie ?? se.asiento.serie ?? ''} · asiento {ficha?.asiento?.numero ?? se.asiento.numero ?? ''} · {fecha(ficha?.asiento?.fecha ?? antes.fecha)}</span>
                  {antes.entryId && <Link className="e8-der e8-boton-enlace" to={rutaAsiento(antes.entryId)}><FileText size={14} aria-hidden="true" />Ver en el diario</Link>}</>}</div>
              <table>
                <thead><tr><th>Asiento</th><th>Cuenta</th><th>Nombre</th><th>Concepto</th><th className="e8-num">Debe</th><th className="e8-num">Haber</th></tr></thead>
                <tbody>
                  {esNueva && !e.cliente.id && <tr><td colSpan={6} className="e8-gris" data-prueba="e8-asiento-vacio">Elige el cliente y sale su asiento.</td></tr>}
                  {filasFactura.map((l, i) => (
                    <tr key={`f${i}`} data-e8-cambio={l.antes ? 'si' : undefined}>
                      <td className="e8-grupo">{i === 0 ? (esNueva ? 'Factura · nueva' : `Factura · ${antes.numero.split('/').pop()}`) : ''}</td><td className="e8-cod">{l.cuenta}</td>
                      <td>{l.nombre}{l.antes && <span className="e8-antes-t">antes {l.antes}</span>}</td><td>{l.concepto}</td>
                      <td className="e8-num">{l.debe ? cifra(l.debe) : ''}</td><td className="e8-num">{l.haber ? cifra(l.haber) : ''}</td></tr>))}
                  {filasCobros.map((l, i) => (
                    <tr key={`c${i}`} data-e8-cambio={l.antes ? 'si' : undefined}>
                      <td className="e8-grupo">{i === 0 || filasCobros[i - 1].grupo !== l.grupo ? l.grupo : ''}</td><td className="e8-cod">{l.cuenta}</td>
                      <td>{l.nombre}{l.antes && <span className="e8-antes-t">antes {l.antes}</span>}</td><td>{l.concepto}</td>
                      <td className="e8-num">{l.debe ? cifra(l.debe) : ''}</td><td className="e8-num">{l.haber ? cifra(l.haber) : ''}</td></tr>))}
                </tbody>
              </table>
              <div className="e8-asiento-pie"><span>{fecha(e.fecha)} · {filasFactura.length} apuntes · {cuadreTexto}</span>
                <span>Total debe <b>{cifra(debe)}</b></span><span>Total haber <b>{cifra(haber)}</b></span>
                <span className="e8-cuadre" data-tono={debe === haber ? 'bien' : 'mal'}>Descuadre {cifra(redondear(debe - haber))}</span></div>
              {mod && <p className="e8-nota e8-gris" style={{ padding: '0 10px 6px' }}>Una 70x por cuenta de ingreso, como guarda el asiento al emitir.</p>}
            </div>
            {!mod && antes.estado !== 'borrador' && (
              <div className="e8-hacienda" data-prueba="e8-hacienda">
                <HaciendaDeFactura accountId={accountId} quien={quien}
                  factura={{ id: facturaId, numero: antes.numero, emitidaEl: antes.fecha, porque: antes.porque ?? null, sinIva: antes.lineas.some((l) => !l.pct), pais: antes.cliente.pais ?? null, anulada: antes.estado === 'anulada' }}
                  alRectificar={antes.estado === 'emitida' && !rect ? () => setDialogo('rectificar') : null} alCambiar={(texto) => alSalir({ guardada: true, texto })} />
              </div>
            )}
          </div>} pdf={<PanelDelDocumento className="e8-der-panel">
            <BarraDocumento ver={verHistorial ? 'historial' : 'documento'} alVer={(id) => alVerHistorial(id === 'historial')}
              pestanas={[{ id: 'documento', nombre: 'Documento' }, { id: 'historial', nombre: 'Historial', apagada: esNueva, numero: ficha?.eventos }]}
              completa={docUrl && !verHistorial ? () => window.open(docUrl, '_blank', 'noopener') : null} />
            {verHistorial && !esNueva ? <HistorialEmitida accountId={accountId} facturaId={facturaId} vuelta={vuelta} quien={quien} alCambiar={() => alSalir({ guardada: true })} />
              : (
                <div className="e8-doc" data-prueba="e8-documento">
                  <div className="e8-doc-cab"><b>{esNueva ? 'Factura nueva (sin emitir)' : `Factura ${antes.numero.replace(/\//g, '-')}.pdf`}</b></div>
                  {esNueva && <p className="e8-doc-nota"><Info aria-hidden="true" />Vista previa: así saldrá el PDF; el número lo pone su serie al emitirla.</p>}
                  {cmp && hayCambio && <p className="e8-doc-nota"><Info aria-hidden="true" />Vista previa con los cambios: así quedará el PDF al guardar.</p>}
                  {sinPdf && <p className="e8-doc-nota"><Info aria-hidden="true" />Aún no tiene su PDF guardado: así sale con sus datos.</p>}
                  {docUrl ? <div className="e8-pdf" data-prueba="e8-pdf"><PapelPdf key={docUrl} url={docUrl} titulo={`La factura ${antes.numero}`} /></div>
                    : <p className="e8-gris" style={{ padding: 12, fontSize: 12 }}>
                        {vista?.fallo ? `No se ha podido hacer la vista previa: ${vista.fallo}` : (mod && (hayCambio || esNueva)) || sinPdf ? 'Haciendo el PDF…' : doc.error ? doc.error : doc.datos === null ? 'Leyendo el documento…' : 'Esta factura aún no tiene su PDF.'}</p>}
                </div>
              )}
          </PanelDelDocumento>} />
        </div>
        <BarraTeclas teclas={esNueva ? [['F2', 'emitir'], ['Esc', 'deshacer'], ['Tab / Intro', 'siguiente campo'], ['F6', 'ficha cliente']] : mod ? [['F2', 'guardar'], ['Esc', 'deshacer'], ['Tab / Intro', 'siguiente campo'], ['F4', 'lupa'], ['F6', 'ficha cliente']] : [['F6', 'ficha cliente'], ['Re Pág / Av Pág', 'anterior / siguiente'], ['Ctrl P', 'imprimir']]}
          derecha={`Periodo ${e.fecha.slice(0, 4)} · Serie ${antes.serie ?? se.asiento.serie ?? 1} ${antes.serieNombre ?? (antes.rectifica ? 'Rectificativas' : 'Facturas emitidas')} · ${esNueva ? 'nueva' : antes.numero}`} />
      </Ventana>

      {lupaCliente && (
        <Lupa titulo="Clientes" cargando={!suyos.datos && !suyos.error}
          registros={(suyos.datos?.clientes ?? []).filter((k) => !k.deOtra).map((k) => ({ id: k.id, codigo: k.subcuenta?.codigo ?? '', descripcion: k.nombre, nif: k.nif ?? '' }))}
          alElegir={(r) => { setLupaCliente(false); void clientePorId(accountId, antes.companyId, r.id).then(elegirCliente, (x: unknown) => setFallo(x instanceof Error ? x.message : String(x))) }}
          alCerrar={() => setLupaCliente(false)} />
      )}
      {suyos.error && lupaCliente && <p className="pl-exp-aviso-linea" data-tono="mal" role="alert">No he podido leer los clientes: {suyos.error}</p>}
      {confirmar && (
        <div className="e8-velo" role="presentation" onKeyDown={(k) => { if (k.key === 'Escape') { k.stopPropagation(); setConfirmar(false) } }}>
          <div className="e8-dlg" role="dialog" aria-modal="true" aria-labelledby="e8-dlg-t" data-prueba="e8-confirmar">
            <header><FileText aria-hidden="true" /><h2 id="e8-dlg-t">Guardar los cambios de la factura {antes.numero}</h2><span className="e8-nchip">El número no cambia</span></header>
            <div className="e8-dlg-c">
              <h3>Lo que cambia</h3>
              <table className="e8-ad"><thead><tr><th /><th>Antes</th><th /><th>Después</th></tr></thead>
                <tbody>{cambios.map((k) => (
                  <tr key={k.campo}><td>{k.rotulo}</td><td className="e8-viejo">{k.antes}{k.antesDetalle ? <small>{k.antesDetalle}</small> : null}</td>
                    <td className="e8-fl"><ArrowRight size={14} aria-hidden="true" /></td><td className="e8-nuevo">{k.despues}{k.despuesDetalle ? <small>{k.despuesDetalle}</small> : null}</td></tr>))}</tbody></table>
              <p className="e8-igual"><CheckCircle2 size={12} aria-hidden="true" />Queda igual: el número {antes.numero}, la serie{cambios.some((k) => k.campo === 'fecha') ? '' : ', la fecha'}{cambios.some((k) => k.campo === 'total') ? '' : ' y el total'}.</p>
              <h3>Lo que hará Sumied</h3>
              <ul className="e8-hara">
                <li><CheckCircle2 aria-hidden="true" /><span>Rehacer su asiento con el <b>mismo número</b>{se.asiento.numero ? ` (${se.asiento.serie ?? 1} / ${se.asiento.numero})` : ''}{cambiaCliente ? <>, con la <b>{cuenta430}</b> del cliente nuevo</> : null}.</span></li>
                {cambiaCliente && se.cobros.length > 0 && <li><CheckCircle2 aria-hidden="true" /><span>Los {se.cobros.length} cobros siguen enlazados y sus apuntes pasan a la <b>{cuenta430}</b>.</span></li>}
                {cambiaCliente && se.recibo && <li><CheckCircle2 aria-hidden="true" /><span>Su recibo de {se.recibo.mes} pasa también a {e.cliente.nombre}.</span></li>}
                <li><CheckCircle2 aria-hidden="true" /><span>Rehacer la huella de la factura{cambios.some((k) => k.campo === 'fecha' || k.campo === 'total') ? ' y la de las que van detrás' : ''} y volver a encadenar los asientos.</span></li>
                <li><CheckCircle2 aria-hidden="true" /><span>Rehacer el PDF y apuntarlo todo en su historial.</span></li>
                {(se.erp10 || se.diez) && <li data-aviso="si" data-prueba="e8-aviso-erp10"><AlertTriangle aria-hidden="true" /><span>Esta factura ya salió a {se.erp10 ? 'ERP10' : 'Diez'}: <b>cámbiala también allí</b>. La conexión solo da de alta; no puede cambiarla sola.</span></li>}
              </ul>
              {cambiaCliente && (se.pagador.length > 0 || se.cuotas.length > 0) && (
                <>
                  <label className="e8-casilla" data-prueba="e8-pagador"><input type="checkbox" checked={pagador} onChange={(x) => setPagador(x.target.checked)} />
                    <span>Pasar a <b>{e.cliente.nombre}</b> lo que se le cobra cada mes{se.pagador.length ? <> y el pagador de GoCardless «{pagadorNombre}»</> : null}
                      <small>Así sus próximas facturas y cobros ya van a este cliente.</small></span></label>
                  {se.cuotas.length > 0 && (
                    <table className="e8-ad" data-prueba="e8-cuotas"><thead><tr><th>Cuota</th><th>Antes</th><th /><th>Después</th></tr></thead>
                      <tbody>{se.cuotas.map((q) => (
                        <tr key={q.id}><td className="e8-cuota">{textoCuota(q)}</td><td className="e8-viejo">{antes.cliente.nombre}</td>
                          <td className="e8-fl"><ArrowRight size={14} aria-hidden="true" /></td><td className={pagador ? 'e8-nuevo' : undefined}>{pagador ? e.cliente.nombre : `se queda en ${antes.cliente.nombre}`}</td></tr>))}</tbody></table>
                  )}
                </>
              )}
              {fallo && <p className="e8-error" role="alert">{fallo}</p>}
            </div>
            <footer>
              <Boton data-boton="volver" onClick={() => setConfirmar(false)}>Volver</Boton>
              <Boton tipo="primario" data-boton="guardar-los-cambios" disabled={guardando} onClick={() => void guardar()}>{guardando ? 'Guardando…' : 'Guardar los cambios'}</Boton>
            </footer>
          </div>
        </div>
      )}
      {dialogo === 'rectificar' && (
        <DialogoCorregir numero={antes.numero} sinDatos={antes.origen === 'cierre_dia'} traspaso={diezMensual ? 'en el traspaso de su mes' : null} alCerrar={() => setDialogo(null)}
          alCorregir={async (tipo, motivo) => {
            try { const r = await corregirFactura(facturaId, tipo, motivo, quien); setDialogo(null); alAbrir(rutaFacturaVenta(r.id)); return null }
            catch (x) { return x instanceof Error ? x.message : String(x) }
          }} />
      )}
      {dialogo === 'texto' && lineasTxt && (
        <DialogoTexto numero={antes.numero} enviada={!!texto?.enviada} lineas={lineasTxt} alCerrar={() => setDialogo(null)}
          alGuardar={async (cambios, motivo) => {
            try {
              const r = await corregirTexto(facturaId, cambios, motivo, quien)
              if (r.nada) { setDialogo(null); alAviso({ tono: 'ok', texto: r.texto }); return null }
              let pdf = ' PDF rehecho.'
              try { const p = await hacerPdfs(accountId, antes.companyId, [facturaId], () => undefined); if (!p.hechas) throw new Error(p.fallos[0]?.motivo ?? 'sin motivo') }
              catch (x) { pdf = ` El PDF no se ha podido rehacer (${x instanceof Error ? x.message : String(x)}): pulsa «Hacer el PDF».` }
              setDialogo(null)
              alSalir({ guardada: true, texto: `${r.texto}${pdf}${texto?.enviada ? ' Ya estaba enviada: pulsa «Reenviar al cliente».' : ''}`, tono: 'ok' })
              return null
            } catch (x) { return x instanceof Error ? x.message : String(x) }
          }} />
      )}
      {dialogo === 'enviar' && (
        <DialogoEnviar numero={antes.numero} reenvio={!se.condiciones.enviada.ok} correo={ficha?.correo ?? ''} alCerrar={() => setDialogo(null)}
          alEnviar={async (para, mensaje) => {
            setEnviando(true)
            try {
              const r = await enviarPorCorreo(facturaId, para, quien, mensaje)
              if (!r.enviado) return r.texto
              setDialogo(null); alAviso({ tono: 'ok', texto: r.texto }); alSalir({ guardada: true, texto: r.texto, tono: 'ok' }); return null
            } finally { setEnviando(false) }
          }} />
      )}
      {dialogo === 'cobro' && (
        <DialogoCobro numero={antes.numero} queda={pendienteCobro} hoy={hoy} formas={cat.formas} alCerrar={() => setDialogo(null)}
          alCobrar={async (k) => {
            try {
              const r = await cobrarFactura(facturaId, k.fecha, k.importe, k.forma, k.nota, quien)
              setDialogo(null)
              alAviso({ tono: 'ok', texto: `Cobro registrado: ${euros(k.importe)}${r.numeroAsiento ? `, en efectivo, con su asiento nº ${r.numeroAsiento.toLocaleString('es-ES')} (570 a 430)` : ''}. ${r.queda > 0 ? `Quedan ${euros(r.queda)}.` : 'Cobrada entera.'}` })
              alSalir({ guardada: true }); return null
            } catch (x) { return x instanceof Error ? x.message : String(x) }
          }} />
      )}
      {dialogo === 'cliente' && (
        <DialogoClienteNuevo accountId={accountId} companyId={antes.companyId || datosNueva?.companyId || ''} quien={quien} alCerrar={() => setDialogo(null)}
          alGuardar={(id) => { setDialogo(null); void clientePorId(accountId, antes.companyId || datosNueva?.companyId || '', id).then((k) => { setE({ ...e, cliente: k }); conLoSuyo(k) }, (x: unknown) => setFallo(x instanceof Error ? x.message : String(x))) }} />
      )}
      {dialogo === 'borrar' && datosNueva?.borradorId && (
        <div className="e8-velo" role="presentation"><div className="e8-dlg" role="dialog" aria-modal="true" aria-label="Borrar el borrador">
          <header><Trash2 aria-hidden="true" /><h2>Borrar el borrador</h2></header>
          <div className="e8-dlg-c"><p>Se borra esta factura sin emitir. No tiene número ni asiento: no se pierde nada emitido.</p></div>
          <footer><Boton onClick={() => setDialogo(null)}>Cancelar</Boton>
            <Boton tipo="primario" data-boton="borrar-si" onClick={() => { void borrarBorrador(datosNueva.borradorId!).then(() => { setDialogo(null); alCerrar() }, (x: unknown) => { setDialogo(null); setFallo(x instanceof Error ? x.message : String(x)) }) }}>Borrar</Boton></footer>
        </div></div>
      )}
    </div>
  )
}

// ── Lecturas de la ficha ────────────────────────────────────────────────────────────────────────────────────────────
type ApunteLeido = Apunte & { pct: number | null }
async function apuntesDe(accountId: string, ids: string[]): Promise<{ factura: ApunteLeido[]; cobros: { grupo: string; lineas: Apunte[] }[] }> {
  if (!ids.length) return { factura: [], cobros: [] }
  const [{ data, error }, cab] = await Promise.all([
    tabla('journal_line').select('entry_id, position, debit, credit, concept, company_account:company_account_id(code, name), tax_rate:tax_rate_id(rate)')
      .eq('account_id', accountId).in('entry_id', ids).order('position'),
    tabla('journal_entry').select('id, entry_date, series').eq('account_id', accountId).in('id', ids),
  ])
  if (error || cab.error) throw new Error('No he podido leer los apuntes de la factura y sus cobros.')
  const cabeza = new Map(((cab.data ?? []) as Record<string, unknown>[]).map((x) => [String(x.id), x]))
  const de = (id: string): ApunteLeido[] => ((data ?? []) as Record<string, unknown>[]).filter((x) => x.entry_id === id).map((x) => {
    const a = (x.company_account ?? {}) as Record<string, unknown>
    return { cuenta: String(a.code ?? ''), nombre: String(a.name ?? ''), concepto: String(x.concept ?? ''), debe: Number(x.debit ?? 0), haber: Number(x.credit ?? 0),
      pct: x.tax_rate ? Number((x.tax_rate as Record<string, unknown>).rate) : null }
  })
  return { factura: de(ids[0]), cobros: ids.slice(1).map((id) => ({ grupo: `Cobro · ${fecha(String(cabeza.get(id)?.entry_date ?? '')).slice(0, 5)}`, lineas: de(id) })) }
}

/** El PDF guardado de la factura (su dirección firmada), o { url: null } si aún no tiene. */
async function documentoGuardado(accountId: string, facturaId: string): Promise<{ url: string | null }> {
  const { data } = await tabla('customer_invoice').select('pdf_path').eq('account_id', accountId).eq('id', facturaId).maybeSingle()
  const ruta = (data as Record<string, unknown> | null)?.pdf_path
  return { url: ruta ? await urlDelPdf(String(ruta)) : null }
}

async function saldoDe(cuenta: string | null, companyId: string, hoy: string): Promise<number | null> {
  if (!cuenta) return null
  const { data } = await tabla('company_account').select('id').eq('company_id', companyId).eq('code', cuenta).maybeSingle()
  const id = (data as Record<string, unknown> | null)?.id
  if (!id) return null
  const { data: l } = await tabla('journal_line').select('debit, credit, journal_entry!inner(status, entry_date)').eq('company_account_id', String(id))
    .eq('journal_entry.status', 'validado').lte('journal_entry.entry_date', hoy)
  return redondear(((l ?? []) as Record<string, unknown>[]).reduce((a, x) => a + Number(x.debit ?? 0) - Number(x.credit ?? 0), 0))
}
