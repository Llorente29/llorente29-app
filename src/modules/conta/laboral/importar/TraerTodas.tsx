// src/modules/conta/laboral/importar/TraerTodas.tsx
//
// LAB3f · «Traer todas las empresas»: lee de Cegid, empresa a empresa, a los de alta, los de baja y sus contratos; enseña la
// cuenta y, con un solo «sí», trae las que están listas. Cada empresa es su propio lote: una que falla no para a las demás y
// cualquiera se deshace sola. Quien no se sabe si es trabajador, o si sigue de alta, no entra: se mira en su empresa.
// De lo leído no se guarda aquí ningún dato de nadie, solo cuántos.

import { useEffect, useMemo, useRef, useState } from 'react'
import { AvisoHecho, Boton, Chip, Dialogo, Tarjeta, type TonoChip } from '@/modules/conta/diseno'
import { PestanasEstado } from '@/modules/conta/diseno/plantillas'
import { BotonPulgar, EncabezadoPagina } from '@/modules/conta/marco/EncabezadoPagina'
import { leerTrabajadoresCegid } from '@/modules/conta/services/erp10LaboralService'
import type { EmpresaAbierta } from './conexionCegid'
import { aplicarListado, deshacerListado, leerLotesConexion, type ResumenEnsayo } from './listadoService'
import { estaPorDecidir } from './listadoRevision'
import { ensayarLectura, guardarLectura, porDecidirDeLectura } from './traerConexion'
import { FALLOS_SEGUIDOS, cuentaDeEmpresa, enOrden, sumar, traidosPorCodigo, type EstadoEmpresa, type PasoEmpresa } from './todas'

const MILES = new Intl.NumberFormat('es-ES', { useGrouping: 'always' })
const num = (n: number) => MILES.format(n)
const cuantas = (n: number, una: string, varias: string) => `${num(n)} ${n === 1 ? una : varias}`
const mensaje = (e: unknown, si: string) => (e instanceof Error ? e.message : si)

const CHIP: Record<EstadoEmpresa, { texto: string; tono: TonoChip }> = {
  pendiente: { texto: 'Sin leer', tono: 'neutro' }, leyendo: { texto: 'Leyendo…', tono: 'neutro' }, sin_nadie: { texto: 'Sin trabajadores', tono: 'neutro' },
  lista: { texto: 'Lista para traer', tono: 'duda' }, fallo: { texto: 'No se ha podido', tono: 'falta' }, trayendo: { texto: 'Trayendo…', tono: 'neutro' },
  traida: { texto: 'Traída', tono: 'seguro' }, ya_traida: { texto: 'Traída antes', tono: 'seguro' },
}
type Filtro = 'con_gente' | 'por_decidir' | 'fallo' | 'sin_nadie' | 'todas'

export default function TraerTodas({ cuenta, empresas, visible, alSalir, alRevisar }: {
  cuenta: string; empresas: EmpresaAbierta[]
  /** false mientras se mira una sola: aquí se guarda lo leído de las demás. */
  visible: boolean
  alSalir: () => void
  /** Abrir una sola, para mirar a su gente fila a fila. */
  alRevisar: (id: string) => void
}) {
  const [pasos, setPasos] = useState<Map<string, PasoEmpresa>>(() => new Map(empresas.map((e) => [e.id, { estado: 'pendiente', traidos: [] }])))
  const [haciendo, setHaciendo] = useState<'mirando' | 'leyendo' | 'trayendo' | 'deshaciendo' | ''>('mirando')
  const [error, setError] = useState('')
  const [hecho, setHecho] = useState('')
  /** 'traer', o las empresas que se deshacen. */
  const [confirmando, setConfirmando] = useState<'traer' | string[] | null>(null)
  const [filtro, setFiltro] = useState<Filtro>('con_gente')
  const resumenes = useRef(new Map<string, ResumenEnsayo>())
  // Lo mismo que «pasos», al día también dentro de los bucles y al salir.
  const ahora = useRef(pasos)
  const parar = useRef(false)
  const vivo = useRef(true)

  const poner = (id: string, p: PasoEmpresa) => {
    ahora.current = new Map(ahora.current).set(id, p)
    if (vivo.current) setPasos(ahora.current)
  }

  // Al entrar y al volver de mirar una sola: qué empresas ya se han traído.
  useEffect(() => {
    vivo.current = true
    if (!visible) return
    let sigue = true
    leerLotesConexion(cuenta).then((ls) => {
      if (!sigue) return
      const traidos = traidosPorCodigo(ls)
      ahora.current = new Map([...ahora.current].map(([id, p]) => {
        const t = traidos.get(empresas.find((e) => e.id === id)?.codigo ?? '') ?? []
        const estado = p.estado === 'pendiente' && t.length ? 'ya_traida' : p.estado === 'ya_traida' && !t.length ? 'pendiente' : p.estado
        return [id, { ...p, estado, traidos: t }]
      }))
      setPasos(ahora.current)
    }).catch((e: unknown) => { if (sigue) setError(mensaje(e, 'No se ha podido mirar qué empresas ya se han traído.')) })
      .finally(() => { if (sigue) setHaciendo((h) => (h === 'mirando' ? '' : h)) })
    return () => { sigue = false }
  }, [cuenta, empresas, visible])

  // Al salir de la pantalla, lo leído y no traído se borra: lleva datos personales y se puede volver a leer.
  useEffect(() => () => {
    vivo.current = false; parar.current = true
    const sobran = [...ahora.current.values()].flatMap((p) => (p.estado === 'lista' && p.lote && !p.traidos.some((t) => t.id === p.lote) ? [p.lote] : []))
    void (async () => { for (const id of sobran) await deshacerListado(id).catch(() => undefined) })()
  }, [])

  const { empresas: n, total } = useMemo(() => sumar(pasos.values()), [pasos])
  const porLeer = n.pendiente + n.fallo

  // ── Leer y ensayar ──
  async function leerUna(e: EmpresaAbierta) {
    const traidos = ahora.current.get(e.id)?.traidos ?? []
    poner(e.id, { estado: 'leyendo', traidos })
    const l = await leerTrabajadoresCegid(cuenta, e.id, true)
    if (!l.filas.length) { poner(e.id, { estado: 'sin_nadie', traidos }); return }
    if (!l.empresaLeida) throw new Error('Cegid no ha dado la ficha de la empresa, y sin ella los trabajadores irían sin su centro ni su cuenta de cotización.')
    const lote = await guardarLectura(cuenta, e, l)
    const x = await ensayarLectura(lote.id, l, new Set())
    if (!vivo.current) { if (lote.estado !== 'aplicado') await deshacerListado(lote.id); return }
    const apartadas = porDecidirDeLectura(l)
    resumenes.current.set(e.id, x.resumen)
    poner(e.id, { estado: 'lista', traidos, lote: lote.id, avisos: l.avisos, cuenta: cuentaDeEmpresa(l, x, x.personas.filter((p) => estaPorDecidir(p, apartadas)).length) })
  }

  /** De una en una: con varias a la vez, Cegid deja de contestar. Lo ya leído no se repite. */
  async function leer(cola: EmpresaAbierta[]) {
    setError(''); setHecho(''); setHaciendo('leyendo'); parar.current = false
    let seguidos = 0
    for (const e of cola) {
      if (parar.current) break
      try { await leerUna(e); seguidos = 0 } catch (x) {
        // Una que falla es «no se ha podido», nunca «sin trabajadores».
        poner(e.id, { estado: 'fallo', traidos: ahora.current.get(e.id)?.traidos ?? [], motivo: mensaje(x, 'No se ha podido leer de Cegid.') })
        if (++seguidos < FALLOS_SEGUIDOS) continue
        if (vivo.current) setError(`Se ha parado: ${FALLOS_SEGUIDOS} empresas seguidas sin poder leerse. La última: ${mensaje(x, 'Cegid no contesta.')} Lo leído hasta aquí vale; puedes seguir luego.`)
        break
      }
    }
    if (vivo.current) setHaciendo('')
  }
  const leerTodas = () => leer(enOrden(empresas, ahora.current))

  // ── Traer y deshacer, de una en una ──
  async function traerTodas() {
    setConfirmando(null); setError(''); setHecho(''); setHaciendo('trayendo'); parar.current = false
    let fallos = 0
    for (const [id, p] of [...ahora.current]) {
      if (parar.current) break
      const r = resumenes.current.get(id)
      if (p.estado !== 'lista' || !p.lote || !r || !p.cuenta || p.cuenta.crear + p.cuenta.completar === 0) continue
      const lote = p.lote
      const traida = () => poner(id, { ...p, estado: 'traida', traidos: [...p.traidos.filter((t) => t.id !== lote), { id: lote, cuando: new Date().toISOString() }] })
      poner(id, { ...p, estado: 'trayendo' })
      try { await aplicarListado(lote, r); traida() } catch (x) {
        // Si se cortó la red después de traerla, en la base ya está: no se da por fallida.
        const esta = await leerLotesConexion(cuenta).then((ls) => ls.some((l) => l.id === lote && l.estado === 'aplicado')).catch(() => false)
        if (esta && !p.traidos.some((t) => t.id === lote)) { traida(); continue }
        fallos++; poner(id, { estado: 'fallo', traidos: p.traidos, motivo: mensaje(x, 'No se ha podido traer.') })
      }
    }
    if (!vivo.current) return
    if (fallos) { setError(`${cuantas(fallos, 'empresa no se ha podido', 'empresas no se han podido')} traer: su motivo está en la lista. Vuelve a leerlas y a traerlas.`); setFiltro('fallo') }
    setHaciendo('')
  }

  const nombreDe = (id: string) => empresas.find((e) => e.id === id)?.nombre ?? 'Una empresa'

  /** Lo traído de esas empresas, de lo último a lo primero: al revés, lo nuevo no dejaría quitar lo viejo. */
  async function deshacer(ids: string[]) {
    setConfirmando(null); setError(''); setHecho(''); setHaciendo('deshaciendo')
    const quedan: string[] = []
    let fichas = 0, datos = 0, contratos = 0
    for (const id of ids) {
      let traidos = ahora.current.get(id)?.traidos ?? []
      while (traidos.length) {
        const ultimo = traidos[traidos.length - 1]
        try {
          const d = await deshacerListado(ultimo.id)
          fichas += d.borradas; datos += d.devueltos; contratos += d.contratos_quitados
          if (d.sin_deshacer.length) quedan.push(`${nombreDe(id)}: ${d.sin_deshacer.map((s) => `${s.nombre ?? 'una ficha'} (${s.porque})`).join(' · ')}`)
          traidos = traidos.slice(0, -1)
          poner(id, { estado: traidos.length ? 'ya_traida' : 'pendiente', traidos })
        } catch (x) { quedan.push(`${nombreDe(id)}: ${mensaje(x, 'no se ha podido deshacer.')}`); break }
      }
      resumenes.current.delete(id)
    }
    if (!vivo.current) return
    setHecho(`Deshecho: ${cuantas(fichas, 'ficha quitada', 'fichas quitadas')}, ${cuantas(contratos, 'contrato quitado', 'contratos quitados')} de fichas que ya estaban y ${cuantas(datos, 'dato devuelto', 'datos devueltos')} a como estaba.`)
    if (quedan.length) setError(`No se ha podido deshacer todo. ${quedan.join(' — ')}`)
    setHaciendo('')
  }

  function mirarUna(id: string) {
    const p = ahora.current.get(id)
    // Al leerla sola se borra lo leído aquí de ella; al volver se mira si ya se ha traído.
    if (p) poner(id, { estado: p.traidos.length ? 'ya_traida' : 'pendiente', traidos: p.traidos })
    resumenes.current.delete(id)
    alRevisar(id)
  }

  const deAhora = [...pasos].filter(([, p]) => p.estado === 'traida').map(([id]) => id)
  const antes = empresas.filter((e) => pasos.get(e.id)?.estado === 'ya_traida')
  const listas = [...pasos.values()].filter((p) => p.estado === 'lista' && p.cuenta && p.cuenta.crear + p.cuenta.completar > 0)
  const aTraer = sumar(listas).total
  const traido = sumar([...pasos.values()].filter((p) => p.estado === 'traida')).total
  const enCurso = haciendo !== ''
  const textoTraer = `Traer ${cuantas(listas.length, 'empresa', 'empresas')}: crear ${num(aTraer.crear)} y completar ${num(aTraer.completar)}`

  const filas = empresas.filter((e) => {
    const p = pasos.get(e.id)!
    return filtro === 'todas' || (filtro === 'con_gente' ? !!p.cuenta || p.estado === 'ya_traida' || p.estado === 'leyendo'
      : filtro === 'por_decidir' ? (p.cuenta?.porDecidir ?? 0) + (p.cuenta?.dudas ?? 0) > 0 : p.estado === filtro)
  })
  const cuentaFiltro = (f: (p: PasoEmpresa) => boolean) => [...pasos.values()].filter(f).length

  const principal = haciendo === 'leyendo' || haciendo === 'trayendo'
    ? <Boton variante="principal" onClick={() => { parar.current = true }} data-prueba="todas-parar">Parar</Boton>
    : listas.length && !n.pendiente
      ? <Boton variante="principal" onClick={() => setConfirmando('traer')} disabled={enCurso} data-prueba="todas-traer">{textoTraer}</Boton>
      : porLeer
        ? <Boton variante="principal" onClick={() => void leerTodas()} disabled={enCurso} data-prueba="todas-leer">{`Leer de Cegid ${cuantas(porLeer, 'empresa', 'empresas')}`}</Boton>
        : undefined

  return (
    <div className="s-pagina lab-traer" data-prueba="todas-empresas">
      <EncabezadoPagina titulo="Traer de Cegid, todas las empresas" principal={principal}
        frase="Primero se lee y se cuenta, sin crear nada. Después lo confirmas, y se trae empresa a empresa. Deja esta pantalla abierta hasta que acabe."
        secundarios={(
          <>
            <Boton onClick={alSalir} disabled={enCurso}>Volver a una empresa</Boton>
            {listas.length > 0 && n.pendiente > 0 && !enCurso && <Boton onClick={() => setConfirmando('traer')} data-prueba="todas-traer-ya">{textoTraer}</Boton>}
            {antes.length > 0 && !enCurso && <Boton onClick={() => void leer(antes)} data-prueba="todas-releer">{`Volver a leer ${cuantas(antes.length, 'la traída antes', 'las traídas antes')}`}</Boton>}
            {listas.length > 0 && !n.pendiente && n.fallo > 0 && !enCurso && <Boton onClick={() => void leerTodas()}>{`Volver a leer ${cuantas(n.fallo, 'la que ha fallado', 'las que han fallado')}`}</Boton>}
          </>
        )} />
      {hecho && <p className="s-aviso-lista" data-tono="seguro" role="status" data-prueba="todas-deshecho">{hecho}</p>}
      {error && <p className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="todas-error">{error}</p>}

      <div className="lab-traer-cuerpo">
        <div data-prueba="todas-resumen">
          <Tarjeta titulo={total.personas ? `${cuantas(total.personas, 'trabajador leído', 'trabajadores leídos')} de Cegid, de ${cuantas(cuentaFiltro((p) => !!p.cuenta), 'empresa', 'empresas')}` : `${cuantas(empresas.length, 'empresa abierta', 'empresas abiertas')} en Sumied`}>
            {total.personas > 0 && (
              <>
                <p className="lab-traer-gris" data-prueba="todas-suma">
                  {num(total.crear)} se crean + {num(total.completar)} se completan + {num(total.igual)} ya están igual + {num(total.porDecidir)} por decidir + {num(total.dudas)} con dudas{total.apartadas ? ` + ${num(total.apartadas)} apartados` : ''} = {num(total.personas)}.
                </p>
                <p className="lab-traer-gris">En Cegid, {num(total.deAlta)} de alta y {num(total.deBaja)} de baja. Con ellos {total.contratos === 1 ? 'entra 1 contrato' : `entran ${num(total.contratos)} contratos`}, contando los que ya acabaron.{total.otroContrato > 0 && ` De ${cuantas(total.otroContrato, 'persona', 'personas')} no entra ninguno, porque en Sumied ya tiene abierto otro con otra fecha.`}</p>
                {total.conAvisos + total.situacion + total.sinCentro > 0 && (
                  <p className="lab-traer-gris" data-prueba="todas-avisos">Para mirar, en «Mirar una a una»: {[
                    total.conAvisos ? `${num(total.conAvisos)} con algún aviso (contratos que no se traen, fechas raras, IRPF distinto)` : '',
                    total.situacion ? `${num(total.situacion)} de alta en un lado y de baja en el otro, que en Sumied no se cambian` : '',
                    total.sinCentro ? `${num(total.sinCentro)} que entran sin su centro, porque aún no se ha dicho cuál es` : '',
                  ].filter(Boolean).join(' · ')}.</p>
                )}
              </>
            )}
            <p className="lab-traer-gris" role="status" data-prueba="todas-empresas-suma">
              Empresas: {num(cuentaFiltro((p) => !!p.cuenta))} con trabajadores + {num(n.sin_nadie)} sin ninguno en Cegid + {num(n.ya_traida)} traídas antes + {num(cuentaFiltro((p) => p.estado === 'fallo'))} que no se han podido + {num(n.pendiente + n.leyendo)} por leer = {num(empresas.length)}.
            </p>
            <p className="lab-traer-gris">No pasan a la ficha el sueldo, el IRPF, el sexo, la nacionalidad ni la parcialidad. Nadie recibe usuario, acceso, correo ni curso, y no cambia ninguna cuota.</p>
          </Tarjeta>
        </div>

        {n.traida > 0 && !enCurso && (
          <div data-prueba="todas-hecho">
            <Tarjeta titulo="Ya está en Sumied">
              <AvisoHecho tono="ok">{`${cuantas(traido.crear, 'ficha creada', 'fichas creadas')} y ${cuantas(traido.completar, 'completada', 'completadas')} en ${cuantas(n.traida, 'empresa', 'empresas')}, con ${cuantas(traido.contratos, 'contrato', 'contratos')}.`}</AvisoHecho>
              <div className="lab-traer-fila"><Boton onClick={() => setConfirmando(deAhora)} data-prueba="todas-deshacer">Deshacer todo lo de ahora</Boton></div>
            </Tarjeta>
          </div>
        )}

        <PestanasEstado etiqueta="Empresas" actual={filtro} alCambiar={(id) => setFiltro(id as Filtro)} pestanas={[
          { id: 'con_gente', etiqueta: 'Con trabajadores', n: cuentaFiltro((p) => !!p.cuenta || p.estado === 'ya_traida' || p.estado === 'leyendo') },
          { id: 'por_decidir', etiqueta: 'Con alguien por decidir', n: cuentaFiltro((p) => (p.cuenta?.porDecidir ?? 0) + (p.cuenta?.dudas ?? 0) > 0) },
          { id: 'fallo', etiqueta: 'No se han podido', n: n.fallo }, { id: 'sin_nadie', etiqueta: 'Sin trabajadores', n: n.sin_nadie }, { id: 'todas', etiqueta: 'Todas', n: empresas.length },
        ]} />
        <Tarjeta compacta>
          <div className="lab-traer-rollo">
            <table className="s-tabla" data-prueba="todas-filas">
              <thead><tr><th scope="col">Empresa</th><th scope="col">Trabajadores</th><th scope="col">Qué pasa</th></tr></thead>
              <tbody>
                {filas.length === 0 && <tr><td colSpan={3} className="lab-traer-gris">Ninguna todavía.</td></tr>}
                {filas.map((e) => {
                  const p = pasos.get(e.id)!
                  const c = p.cuenta
                  return (
                    <tr key={e.id} data-prueba="todas-fila" data-estado={p.estado}>
                      <td><b>{e.nombre}</b> <span className="lab-traer-gris">· {e.codigo}</span></td>
                      <td>{c ? <>{num(c.personas)}<small className="lab-traer-gris lab-traer-linea">{num(c.deAlta)} de alta y {num(c.deBaja)} de baja</small></> : ''}</td>
                      <td>
                        <div className="lab-traer-fila">
                          <Chip tono={CHIP[p.estado].tono}>{CHIP[p.estado].texto}</Chip>
                          {!enCurso && (p.estado === 'lista' || p.estado === 'ya_traida') && <Boton onClick={() => mirarUna(e.id)} data-prueba="todas-revisar">Mirar una a una</Boton>}
                          {!enCurso && p.estado === 'fallo' && <Boton onClick={() => void leer([e])} data-prueba="todas-otra-vez">Leer otra vez</Boton>}
                          {!enCurso && (p.estado === 'traida' || p.estado === 'ya_traida') && <Boton onClick={() => setConfirmando([e.id])} data-prueba="todas-deshacer-una">Deshacer</Boton>}
                        </div>
                        {c && <small className="lab-traer-gris lab-traer-linea">{[
                          c.crear ? `${num(c.crear)} se crean` : '', c.completar ? `${num(c.completar)} se completan` : '', c.igual ? `${num(c.igual)} ya están igual` : '',
                          c.porDecidir ? `${num(c.porDecidir)} por decidir` : '', c.dudas ? `${num(c.dudas)} con dudas` : '', c.apartadas ? `${num(c.apartadas)} apartados` : '', c.contratos ? cuantas(c.contratos, 'contrato', 'contratos') : '',
                          c.otroContrato ? `${num(c.otroContrato)} con otro contrato abierto en Sumied` : '',
                        ].filter(Boolean).join(' · ')}</small>}
                        {c && c.conAvisos + c.situacion + c.sinCentro > 0 && <small className="lab-traer-gris lab-traer-linea">Para mirar: {[
                          c.conAvisos ? `${num(c.conAvisos)} con aviso` : '', c.situacion ? `${num(c.situacion)} con distinta alta o baja en Sumied` : '', c.sinCentro ? `${num(c.sinCentro)} sin centro` : '',
                        ].filter(Boolean).join(' · ')}</small>}
                        {p.avisos && p.avisos.length > 0 && <small className="lab-traer-gris lab-traer-linea">{p.avisos.join(' ')}</small>}
                        {p.motivo && <small className="lab-traer-gris lab-traer-linea">{p.motivo}</small>}
                        {p.estado === 'ya_traida' && p.traidos.length > 0 && <small className="lab-traer-gris lab-traer-linea">El {p.traidos.map((t) => (t.cuando ? new Date(t.cuando).toLocaleDateString('es-ES') : '')).filter(Boolean).join(' y el ')}</small>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Tarjeta>
        {confirmando === 'traer' && (
          <Dialogo titulo="¿Traemos estas empresas?" alCerrar={() => setConfirmando(null)} acciones={(
            <>
              <Boton onClick={() => setConfirmando(null)}>Cancelar</Boton>
              <Boton variante="principal" onClick={() => void traerTodas()} data-prueba="todas-traer-si">Sí, traer</Boton>
            </>
          )}>
            <p data-prueba="todas-confirmar">Se van a crear {num(aTraer.crear)} fichas y completar {num(aTraer.completar)}, en {cuantas(listas.length, 'empresa', 'empresas')}.{aTraer.porDecidir + aTraer.dudas > 0 ? ` Quedan fuera ${num(aTraer.porDecidir + aTraer.dudas)} por decidir o con dudas.` : ''} Se puede deshacer.</p>
          </Dialogo>
        )}
        {Array.isArray(confirmando) && (
          <Dialogo titulo={confirmando.length === 1 ? `¿Deshacemos lo traído de ${nombreDe(confirmando[0])}?` : '¿Deshacemos lo traído ahora?'} alCerrar={() => setConfirmando(null)} acciones={(
            <>
              <Boton onClick={() => setConfirmando(null)}>Cancelar</Boton>
              <Boton variante="principal" onClick={() => void deshacer(confirmando)} data-prueba="todas-deshacer-si">Sí, deshacer</Boton>
            </>
          )}>
            <p>Se quita lo que ha entrado de {cuantas(confirmando.length, 'empresa', 'empresas')}{confirmando.some((id) => (pasos.get(id)?.traidos.length ?? 0) > 1) ? ', también lo de otras veces' : ''}. Lo que alguien haya cambiado después se queda, y se dice.</p>
          </Dialogo>
        )}
      </div>
      {principal && <BotonPulgar>{principal}</BotonPulgar>}
    </div>
  )
}
