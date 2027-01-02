// src/modules/conta/laboral/envios/EnviosPage.tsx
//
// A1 · Laboral › «Control de envíos»: lo que va a la Seguridad Social y al SEPE, de todas las empresas, con las piezas de Sumied. Lo que pide atención,
// primero; al abrir uno, el panel con lo que se manda, lo que toca hacer y todo lo que le ha pasado. Las pruebas van aparte: no se cuentan con los demás.

import { useState } from 'react'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeerConservando } from '@/modules/conta/libros/contexto'
import { diaHora } from '@/modules/conta/crm/tareas/modelo'
import { fechaLarga } from '@/modules/conta/lib/formato'
import { Boton, Campo, Chip, Dialogo, Selector, Tarjeta, Texto } from '@/modules/conta/diseno'
import { FiltroSelector, FiltrosLista, PestanasEstado, TablaLista, type ColumnaLista } from '@/modules/conta/diseno/plantillas'
import { EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { useIsMobile } from '@/shell/useIsMobile'
import { aclararEnvio, anularEnvio, confirmarEnvio, leerEnvio, leerEnvios, pedirAlServidor, probarEnvio } from './enviosService'
import { ESCENARIOS, frase, fueraDePlazo, nombreDeEstado, ordenar, pestanas, queHacer, tonoDelEstado, valorLegible, type Envio, type Escenario, type Lista } from './envios'
import './envios.css'

type Nota = 'anular' | 'consta' | 'no_consta'
const PREGUNTA: Record<Nota, { etiqueta: string; boton: string }> = {
  anular: { etiqueta: 'Por qué se anula', boton: 'Anular el envío' },
  consta: { etiqueta: 'Qué has visto en el organismo', boton: 'Sí consta: queda enviado' },
  no_consta: { etiqueta: 'Qué has visto en el organismo', boton: 'No consta: volver a prepararlo' },
}

export default function EnviosPage() {
  const { accountId } = useCuentaConta()
  const movil = useIsMobile()
  const [pruebas, setPruebas] = useState(false)
  const [pestana, setPestana] = useState('todos')
  const [empresa, setEmpresa] = useState('')
  const [abierto, setAbierto] = useState<string | null>(null)
  const [probando, setProbando] = useState(false)
  const [aviso, setAviso] = useState<{ texto: string; mal?: boolean } | null>(null)
  const lista = useLeerConservando(accountId ? () => leerEnvios(pruebas) : null, `${accountId}:lab-envios:${pruebas}`, `${accountId}:${pruebas}`)
  const l: Lista | null = lista.datos

  const marco = (texto: string, dentro: React.ReactNode, acciones?: React.ReactNode) => (
    <div className="s-pagina lab-env" data-prueba="laboral-envios">
      <EncabezadoPagina titulo="Control de envíos" frase={texto} secundarios={acciones} />
      {dentro}
    </div>
  )
  if (lista.error) return marco('No se han podido leer los envíos.', <Tarjeta><p role="alert">{lista.error}</p><div><Boton onClick={lista.recargar}>Volver a intentar</Boton></div></Tarjeta>)
  if (!l && (lista.cargando || !accountId)) return marco('Cargando…', <p role="status">Cargando…</p>)
  if (!l) return marco('Esta bandeja es para quien administra la cuenta o lleva Laboral.', null)

  const empresas = [...new Map(l.filas.map((f) => [f.company_id, f.empresa ?? 'Sin nombre'])).entries()].sort((a, b) => a[1].localeCompare(b[1], 'es'))
  const deEmpresa = l.filas.filter((f) => !empresa || f.company_id === empresa)
  const partes = pestanas(deEmpresa)
  const actual = partes.some((p) => p.id === pestana) ? pestana : 'todos'
  const vistos = ordenar(deEmpresa.filter((f) => actual === 'todos' || f.estado === actual))
  const elegido = abierto ? l.filas.find((f) => f.id === abierto) ?? null : null
  const cambiarDeLista = (p: boolean) => { setPruebas(p); setPestana('todos'); setEmpresa(''); setAbierto(null); setAviso(null) }

  const plazo = (e: Envio) => (e.plazo ? <span data-pasado={fueraDePlazo(e, l.hoy) ? '' : undefined}>{fechaLarga(e.plazo)}{fueraDePlazo(e, l.hoy) ? ' · fuera de plazo' : ''}</span> : '—')
  const columnas: ColumnaLista<Envio>[] = [
    { id: 'estado', titulo: 'Estado', prioridad: 1, minimo: 120, celda: (e) => <span data-prueba="env-fila" data-estado={e.estado}><Chip tono={tonoDelEstado(e)}>{nombreDeEstado(e)}</Chip></span> },
    { id: 'que', titulo: 'Qué se envía', prioridad: 1, minimo: 200, celda: (e) => <span className="lab-env-dos"><strong>{e.titulo}</strong><small>{e.tramite_nombre}</small></span> },
    { id: 'empresa', titulo: 'Empresa', prioridad: 2, minimo: 160, celda: (e) => e.empresa ?? '—' },
    { id: 'organismo', titulo: 'A quién', prioridad: 4, minimo: 120, celda: (e) => e.organismo },
    { id: 'plazo', titulo: 'Plazo', prioridad: 3, minimo: 110, celda: plazo },
    { id: 'hacer', titulo: 'Qué hacer', prioridad: 3, minimo: 240, celda: queHacer },
    { id: 'cuando', titulo: 'Último cambio', prioridad: 5, minimo: 140, celda: (e) => diaHora(e.cambiado_en) },
  ]

  return marco(frase(l, pruebas), (
    <>
      <FiltrosLista>
        <span data-prueba="env-ver">
          <FiltroSelector etiqueta="Ver" valor={pruebas ? 'pruebas' : 'envios'} alCambiar={(v) => cambiarDeLista(v === 'pruebas')}
            opciones={[{ valor: 'envios', texto: 'Envíos' }, { valor: 'pruebas', texto: 'Pruebas' }]} />
        </span>
        {empresas.length > 1 && (
          <FiltroSelector etiqueta="Empresa" valor={empresa} alCambiar={setEmpresa} opciones={[{ valor: '', texto: 'Todas' }, ...empresas.map(([valor, texto]) => ({ valor, texto }))]} />
        )}
      </FiltrosLista>
      {aviso && !elegido && <p className="s-aviso-lista" data-tono={aviso.mal ? 'falta' : 'seguro'} role={aviso.mal ? 'alert' : 'status'} data-prueba="env-aviso">{aviso.texto}</p>}
      {l.filas.length === 0 ? (
        <div data-prueba="env-vacia">
          <Tarjeta titulo={pruebas ? 'Todavía no hay ninguna prueba' : 'Todavía no hay envíos'}
            apoyo={pruebas ? 'Con «Hacer una prueba» recorres un envío entero. No sale de Sumied.' : 'Los envíos de verdad están cerrados: Sumied aún no manda nada a la Seguridad Social ni al SEPE.'} />
        </div>
      ) : (
        <>
          <PestanasEstado etiqueta="Estado" actual={actual} alCambiar={setPestana} pestanas={partes} />
          <TablaLista etiqueta="Envíos" columnas={columnas} filas={vistos} clave={(e) => e.id} nombre={(e) => `${e.titulo}, ${e.tramite_nombre}`}
            alAbrir={(e) => { setAviso(null); setAbierto(e.id) }} movil={movil} vacio={null}
            tarjeta={(e) => (
              <span className="lab-env-dos" data-prueba="env-fila" data-estado={e.estado}>
                <span><Chip tono={tonoDelEstado(e)}>{nombreDeEstado(e)}</Chip></span>
                <strong>{e.titulo}</strong><span>{e.tramite_nombre}</span><small>{e.empresa}</small>{e.plazo && <small>Plazo: {plazo(e)}</small>}
              </span>
            )} />
        </>
      )}
      {elegido && <PanelEnvio key={elegido.id} envio={elegido} puede={l.puede} hoy={l.hoy} aviso={aviso} alAvisar={setAviso} alCambiar={lista.recargar} alCerrar={() => setAbierto(null)} />}
      {probando && (
        <NuevaPrueba tramites={l.tramites} alCerrar={() => setProbando(false)} alCrear={(id) => {
          setProbando(false); cambiarDeLista(true); setAbierto(id); lista.recargar()
        }} />
      )}
    </>
  ), l.puede && <Boton data-prueba="env-probar" onClick={() => setProbando(true)}>Hacer una prueba</Boton>)
}

function PanelEnvio({ envio: e, puede, hoy, aviso, alAvisar, alCambiar, alCerrar }: {
  envio: Envio; puede: boolean; hoy: string; aviso: { texto: string; mal?: boolean } | null
  alAvisar: (a: { texto: string; mal?: boolean } | null) => void; alCambiar: () => void; alCerrar: () => void
}) {
  const d = useLeerConservando(() => leerEnvio(e.id), `lab-envio:${e.id}:${e.cambiado_en}`, e.id)
  const [pide, setPide] = useState<Nota | null>(null)
  const [nota, setNota] = useState('')
  const [ocupado, setOcupado] = useState<string | null>(null)

  async function hacer(como: string, que: () => Promise<{ texto: string; mal?: boolean }>) {
    setOcupado(como); alAvisar(null)
    try { alAvisar(await que()); setPide(null); setNota('') } catch (x) { alAvisar({ texto: x instanceof Error ? x.message : String(x), mal: true }) } finally { setOcupado(null); alCambiar() }
  }
  const servidor = (accion: 'enviar' | 'consultar') => hacer(accion, async () => { const r = await pedirAlServidor(accion, e.id); return { texto: r.mensaje, mal: !r.ok } })
  const conNota = (n: Nota) => hacer(n, async () => {
    if (n === 'anular') { await anularEnvio(e.id, nota); return { texto: `Anulado: ${e.titulo}.` } }
    await aclararEnvio(e.id, n === 'consta', nota)
    return { texto: n === 'consta' ? `Queda enviado: ${e.titulo}. Falta la respuesta.` : `${e.titulo} vuelve a estar preparado. Hay que confirmarlo otra vez.` }
  })

  const botones = !puede || e.saliendo ? null : pide ? (
    <>
      <Boton disabled={!!ocupado} onClick={() => setPide(null)}>Volver</Boton>
      <Boton variante="principal" disabled={!!ocupado || !nota.trim()} data-prueba="env-nota-guardar" onClick={() => void conNota(pide)}>{PREGUNTA[pide].boton}</Boton>
    </>
  ) : (
    <>
      {(e.estado === 'preparado' || e.estado === 'confirmado') && <Boton disabled={!!ocupado} data-prueba="env-anular" onClick={() => setPide('anular')}>Anular</Boton>}
      {e.estado === 'preparado' && e.abierta && (
        <Boton variante="principal" disabled={!!ocupado || !d.datos || d.cargando} data-prueba="env-confirmar"
          onClick={() => void hacer('confirmar', async () => { await confirmarEnvio(e.id, d.datos!.huella); return { texto: `Confirmado: ${e.titulo}. Falta enviarlo.` } })}>Confirmar</Boton>
      )}
      {e.estado === 'confirmado' && e.abierta && (
        <Boton variante="principal" disabled={!!ocupado} data-prueba="env-enviar" onClick={() => void servidor('enviar')}>{ocupado === 'enviar' ? 'Enviando…' : `Enviar a ${e.organismo}`}</Boton>
      )}
      {e.estado === 'no_se_sabe' && (
        <>
          <Boton disabled={!!ocupado} data-prueba="env-no-consta" onClick={() => setPide('no_consta')}>He mirado: no consta</Boton>
          <Boton disabled={!!ocupado} data-prueba="env-consta" onClick={() => setPide('consta')}>He mirado: consta</Boton>
        </>
      )}
      {(e.estado === 'no_se_sabe' || e.estado === 'enviado') && (
        <Boton variante="principal" disabled={!!ocupado} data-prueba="env-consultar" onClick={() => void servidor('consultar')}>{ocupado === 'consultar' ? 'Preguntando…' : 'Preguntar la respuesta'}</Boton>
      )}
    </>
  )

  return (
    <Dialogo lateral titulo={e.titulo} alCerrar={alCerrar} acciones={botones}>
      <div className="lab-env-panel" data-prueba="env-panel" data-estado={e.estado}>
        <p><Chip tono={tonoDelEstado(e)}>{nombreDeEstado(e)}</Chip> {queHacer(e)}</p>
        {aviso && <p className="s-aviso-lista" data-tono={aviso.mal ? 'falta' : 'seguro'} role={aviso.mal ? 'alert' : 'status'} data-prueba="env-aviso">{aviso.texto}</p>}
        {pide && <Campo etiqueta={PREGUNTA[pide].etiqueta}>{(p) => <Texto {...p} maxLength={500} data-prueba="env-nota" valor={nota} alCambiar={setNota} />}</Campo>}
        <dl className="lab-env-datos">
          <div><dt>Trámite</dt><dd>{e.tramite_nombre}</dd></div>
          <div><dt>A quién</dt><dd>{e.organismo}</dd></div>
          <div><dt>Empresa</dt><dd>{e.empresa ?? '—'}</dd></div>
          {e.plazo && <div><dt>Plazo</dt><dd data-pasado={fueraDePlazo(e, hoy) ? '' : undefined}>{fechaLarga(e.plazo)}{fueraDePlazo(e, hoy) ? ' · fuera de plazo' : ''}</dd></div>}
          {e.referencia && <div><dt>Referencia</dt><dd>{e.referencia}</dd></div>}
        </dl>
        {d.error && <p role="alert">{d.error}</p>}
        {d.datos && (
          <>
            <h3>Lo que se manda</h3>
            <dl className="lab-env-datos">
              {Object.entries(d.datos.contenido).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{valorLegible(v)}</dd></div>)}
            </dl>
            <h3>Qué ha pasado</h3>
            <ol className="lab-env-pasos" data-prueba="env-pasos">
              {[...d.datos.pasos].reverse().map((p, i) => <li key={i}>{p.texto}<small>{[diaHora(p.en), p.quien].filter(Boolean).join(' · ')}</small></li>)}
            </ol>
          </>
        )}
      </div>
    </Dialogo>
  )
}

function NuevaPrueba({ tramites, alCerrar, alCrear }: { tramites: Lista['tramites']; alCerrar: () => void; alCrear: (id: string) => void }) {
  const { activa } = useEmpresas()
  const [tramite, setTramite] = useState(tramites[0]?.codigo ?? '')
  const [escenario, setEscenario] = useState<Escenario>('aceptado')
  const [fallo, setFallo] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  async function crear() {
    setOcupado(true); setFallo(null)
    try { alCrear((await probarEnvio(activa!.id, tramite, escenario)).id) } catch (x) { setFallo(x instanceof Error ? x.message : String(x)); setOcupado(false) }
  }
  return (
    <Dialogo titulo="Hacer una prueba" explicacion="Con una persona inventada. No sale de Sumied." alCerrar={alCerrar} acciones={(
      <>
        <Boton onClick={alCerrar}>Cancelar</Boton>
        <Boton variante="principal" disabled={ocupado || !activa || !tramite} data-prueba="env-probar-crear" onClick={() => void crear()}>Preparar la prueba</Boton>
      </>
    )}>
      <Campo etiqueta="Trámite">{(p) => <Selector {...p} data-prueba="env-probar-tramite" valor={tramite} alCambiar={setTramite} opciones={tramites.map((t) => ({ valor: t.codigo, texto: `${t.nombre} · ${t.organismo}` }))} />}</Campo>
      <Campo etiqueta="Qué contesta el organismo">{(p) => <Selector {...p} data-prueba="env-probar-escenario" valor={escenario} alCambiar={(v) => setEscenario(v as Escenario)} opciones={ESCENARIOS} />}</Campo>
      {!activa && <p role="alert">Abre antes una empresa.</p>}
      {fallo && <p role="alert">{fallo}</p>}
    </Dialogo>
  )
}
