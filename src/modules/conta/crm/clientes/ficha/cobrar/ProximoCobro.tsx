// src/modules/conta/crm/clientes/ficha/cobrar/ProximoCobro.tsx
//
// Lo primero de la pestaña Cobros: qué se le va a cobrar, qué día y con qué líneas (la nota de cargo del mes, preparada o
// estimada: notaDeCargo/datosNota.ts; si lo cobra GoCardless, sus cargos de allí: cobroDeGocardless.ts), y lo que se puede hacer con ello: añadir un cobro puntual, dejar el mes sin cobrar e
// ir a aprobarlo. Aquí no se cobra nada: el cargo sale con los cerrojos de siempre.
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { AlertTriangle, Plus } from 'lucide-react'
import { CONTA, rutaCobroGestoria, rutaConta } from '@/config/navegacion'
import { Chip, type TonoChip } from '@/modules/conta/crm/piel/Piel'
import { Esqueleto, Tarjeta, useAviso } from '@/modules/conta/crm/clientes/ficha/piezas'
import CuotaAprobada from '@/modules/conta/crm/clientes/ficha/CuotaAprobada'
import { diaLargoDe } from '@/modules/conta/crm/clientes/ficha/v4/modeloV4'
import { dejarFueraDelMes, volverAIncluirEnElMes } from '@/modules/conta/gestoria/cuotas/datos'
import { useFueraDelMes, useRefrescarCobro } from '@/modules/conta/crm/clientes/ficha/cobrar/datosCobrar'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import type { NotaDeEmpresa } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/datosNota'
import { ORIGEN_EN_PALABRAS, type AvisoNota, type NotaPanel, type OrigenLinea, type Tono } from '@/modules/conta/crm/clientes/ficha/notaDeCargo/modeloNota'

const TONO: Record<Tono, TonoChip> = { bien: 'verde', aviso: 'ambar', mal: 'rojo', neutro: 'gris' }
const TONO_ORIGEN: Record<OrigenLinea, TonoChip> = { cuota: 'azul', suelto: 'cielo', laboral: 'violeta' }
const soloMes = (mesTexto: string) => mesTexto.replace(/ de \d{4}$/, '')
/** «Cambiar» está en cada servicio de «Su tarifa», en la misma pestaña: se lleva allí y se deja listo el primero. */
const irASuTarifa = () => {
  const t = document.getElementById('su-tarifa')
  t?.scrollIntoView({ block: 'center' })
  t?.querySelector<HTMLButtonElement>('.f4-prox-lineas button')?.focus()
}
const conMayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

function Avisos({ avisos }: { avisos: readonly AvisoNota[] }) {
  // Primero lo que puede cobrar mal; después lo que solo hay que saber.
  return <>{[...avisos].sort((a, b) => Number(b.tono === 'rojo') - Number(a.tono === 'rojo')).map((a) => (
    <div key={a.id} className={`f4-aviso f4-aviso-${a.tono}`} role={a.tono === 'rojo' ? 'alert' : 'status'}>
      <AlertTriangle size={15} aria-hidden /><span><b>{a.titulo}.</b> {a.texto}</span>
    </div>
  ))}</>
}

function Lineas({ n }: { n: NotaPanel }) {
  return (
    <>
      <ul className="f4-prox-lineas" aria-label="Lo que se le cobra">
        {n.lineas.map((l) => (
          <li key={l.clave}>
            <span>
              <span className="f4-prox-concepto">{l.texto}<Chip tono={TONO_ORIGEN[l.origen]}>{ORIGEN_EN_PALABRAS[l.origen]}</Chip></span>
              {l.cuenta && <small>{l.cuenta}</small>}
              {l.trabajadores.length > 0 && <small>{l.trabajadores.map((t) => (t.alta ? `${t.nombre} (alta el ${t.alta})` : t.nombre)).join(', ')}</small>}
            </span>
            <b className={l.sinPrecio ? 'f4-rojo' : undefined}>{l.importe}</b>
          </li>
        ))}
      </ul>
      {n.cifras ? (
        <dl className="f4-prox-suma">
          {n.cifras.base && <div><dt>Base</dt><dd>{n.cifras.base}</dd></div>}
          {n.cifras.iva && <div><dt>IVA</dt><dd>{n.cifras.iva}</dd></div>}
          {n.cifras.retencion && <div><dt>Retención</dt><dd>{n.cifras.retencion}</dd></div>}
          <div className="f4-prox-total"><dt>Se le cobrará</dt><dd>{n.cifras.total}</dd></div>
        </dl>
      ) : <p className="f4-tenue">Mientras esté parado no hay base, IVA ni total.</p>}
      {n.cambios.length > 0 ? <ul className="f4-prox-cambios" aria-label="Cambios frente al mes anterior">{n.cambios.map((c, i) => <li key={i}>{c.texto}</li>)}</ul>
        : n.anterior && <p className="f4-tenue">Igual que el mes pasado.</p>}
      {n.anterior && !n.cambios.some((c) => c.texto.includes(n.anterior!)) && <p className="f4-tenue">{n.anterior}.</p>}
    </>
  )
}

function DeEmpresa({ e, ctx, varias, alAnadir }: { e: NotaDeEmpresa; ctx: ContextoFicha; varias: boolean; alAnadir: () => void }) {
  const avisar = useAviso()
  const refrescar = useRefrescarCobro(ctx.cuenta)
  const mes = e.proximo.hay ? e.proximo.nota.mes : e.proximo.mes
  const mesTexto = soloMes(e.proximo.hay ? e.proximo.nota.mesTexto : e.proximo.mesTexto)
  const fuera = useFueraDelMes(ctx.cuenta, e.empresaId, mes, ctx.partyId)
  const [porque, setPorque] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)
  const n = e.proximo.hay ? e.proximo.nota : null
  const hacer = async (f: () => Promise<string>) => {
    setOcupado(true); setFallo(null)
    try { avisar(await f()); setPorque(null); await refrescar() } catch (x) { setFallo((x as Error).message) } finally { setOcupado(false) }
  }
  // Lo cobra GoCardless: dejarlo fuera del mes en Sumied no para su cargo, así que ni se ofrece ni lo tapa (el aviso lo dice).
  const deGc = n?.modo === 'gocardless'
  const estaFuera = deGc ? null : fuera.data
  const titulo = n && !estaFuera ? `Próximo cobro: ${diaLargoDe(n.cargo.fecha) ?? n.cargo.texto}` : `Próximo cobro: ${mesTexto}`
  const estado = estaFuera ? <Chip tono="rojo">{conMayuscula(mesTexto)} no se cobra</Chip>
    : !n ? <Chip tono="gris">{e.proximo.hay ? '' : e.proximo.titulo}</Chip>
    : deGc ? <Chip tono={n.cargoCreado ? 'verde' : 'gris'} titulo={n.marca}>{n.cargoCreado ? 'Cargo creado en GoCardless' : 'Lo cobra GoCardless'}</Chip>
    : n.modo === 'estimada' ? <Chip tono="ambar" titulo={n.marca}>Estimado, sin preparar</Chip>
    : <Chip tono={TONO[n.estado?.tono ?? 'neutro']} titulo={n.marca}>{n.estado?.texto ?? 'Preparado'}{n.numero ? ` · ${n.numero}` : ''}</Chip>
  return (
    <div className="f4-prox" data-prueba="proximo-cobro">
      <Tarjeta titulo={titulo} etiqueta="Próximo cobro" sub={varias ? e.empresa ?? undefined : undefined} derecha={estado}>
        {estaFuera ? (
          <>
            <p>Este cliente queda fuera del cobro de {mesTexto}. Motivo: {estaFuera.motivo}.{estaFuera.por ? ` Lo dijo ${estaFuera.por}.` : ''}</p>
            <div className="f4-prox-botones">
              <button type="button" className="eq-boton" disabled={ocupado} onClick={() => void hacer(() => volverAIncluirEnElMes(e.empresaId, mes, ctx.partyId))}>{ocupado ? 'Incluyendo…' : 'Volver a incluirlo'}</button>
            </div>
          </>
        ) : (
          <>
            {n ? <Lineas n={n} /> : <p>{e.proximo.hay ? '' : e.proximo.porque}</p>}
            {n && n.parado.length > 0 && <div className="f4-aviso f4-aviso-rojo" role="alert"><AlertTriangle size={15} aria-hidden /><span><b>Está parado: así no se cobra.</b> {n.parado.join('. ')}.</span></div>}
            {n?.pideClic && <div className="f4-aviso f4-aviso-ambar" role="status"><AlertTriangle size={15} aria-hidden /><span><b>{n.pideClic.texto}.</b> {n.pideClic.detalle}</span></div>}
            {deGc && <p className="f4-tenue">Es lo que GoCardless va a cobrarle, solo de esta empresa. Los importes son los de GoCardless.</p>}
            {!deGc && <CuotaAprobada cuenta={ctx.cuenta} partyId={ctx.partyId} empresaId={e.empresaId} mes={mes} />}
            <div className="f4-prox-botones">
              <button type="button" className="eq-boton eq-boton-accion" onClick={alAnadir}><Plus size={14} aria-hidden />Añadir cobro puntual</button>
              {n && !deGc && !n.numero && <button type="button" className="eq-boton" onClick={irASuTarifa}>Cambiar un precio</button>}
              {n && !deGc && !n.numero && <button type="button" className="eq-boton" aria-expanded={porque !== null} onClick={() => { setPorque(porque === null ? '' : null); setFallo(null) }}>No cobrar {mesTexto}</button>}
              {!deGc && <Link className="eq-boton" to={rutaConta(CONTA.rutas.cuotasDelMes)}>Facturar el mes</Link>}
              {!deGc && <Link className="eq-boton" to={rutaCobroGestoria(e.empresaId, mes)}>Revisar el cobro</Link>}
            </div>
            {n?.numero && <p className="f4-tenue">Ya tiene su nota emitida: este cobro no se cambia. Lo que falte se cobra aparte o entra en el mes siguiente.</p>}
            {porque !== null && (
              <form className="f4-prox-form" aria-label={`No cobrar ${mesTexto}`} onSubmit={(ev) => { ev.preventDefault(); void hacer(() => dejarFueraDelMes(e.empresaId, mes, [{ partyId: ctx.partyId, nombre: ctx.nombre }], porque.trim())) }}>
                <label>Por qué no se cobra {mesTexto}<input className="fc-esc-campo" autoFocus maxLength={200} value={porque} onChange={(ev) => setPorque(ev.target.value)} placeholder="Queda apuntado" /></label>
                <button type="submit" className="eq-boton eq-boton-accion" disabled={ocupado || porque.trim().length < 3}>{ocupado ? 'Guardando…' : `No cobrar ${mesTexto}`}</button>
                <button type="button" className="eq-boton" disabled={ocupado} onClick={() => setPorque(null)}>Cancelar</button>
              </form>
            )}
          </>
        )}
        {fallo && <p className="eq-error" role="alert">No se ha cambiado nada: {fallo}</p>}
        {fuera.isError && <p className="eq-error" role="alert">{(fuera.error as Error).message}</p>}
        <Avisos avisos={e.avisos} />
      </Tarjeta>
    </div>
  )
}

export default function ProximoCobro({ ctx, alAnadir }: { ctx: ContextoFicha; alAnadir: () => void }) {
  const q = ctx.nota
  if (!q || q.isLoading) return <Tarjeta titulo="Próximo cobro"><Esqueleto filas={4} etiqueta="Calculando su próximo cobro…" /></Tarjeta>
  if (q.isError) return <Tarjeta titulo="Próximo cobro"><p className="eq-error" role="alert">No se ha podido leer: {(q.error as Error).message}</p></Tarjeta>
  const empresas = q.data?.porEmpresa ?? []
  if (empresas.length === 0) return <Tarjeta titulo="Próximo cobro"><p>No le cobra ninguna empresa del despacho.</p></Tarjeta>
  return <>{empresas.map((e) => <DeEmpresa key={e.empresaId} e={e} ctx={ctx} varias={empresas.length > 1} alAnadir={alAnadir} />)}</>
}
