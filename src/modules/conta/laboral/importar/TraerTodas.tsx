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
import { FALLOS_SEGUIDOS, cuentaDeEmpresa, sumar, type EstadoEmpresa, type PasoEmpresa } from './todas'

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

export default function TraerTodas({ cuenta, empresas, alSalir, alRevisar }: {
  cuenta: string; empresas: EmpresaAbierta[]; alSalir: () => void
  /** Abrir una sola, para mirar a su gente fila a fila. */
  alRevisar: (id: string) => void
}) {
  const [pasos, setPasos] = useState<Map<string, PasoEmpresa>>(() => new Map(empresas.map((e) => [e.id, { estado: 'pendiente' }])))
  const [haciendo, setHaciendo] = useState<'mirando' | 'leyendo' | 'trayendo' | 'deshaciendo' | ''>('mirando')
  const [error, setError] = useState('')
  const [confirmando, setConfirmando] = useState<'traer' | 'deshacer' | ''>('')
  const [filtro, setFiltro] = useState<Filtro>('con_gente')
  const resumenes = useRef(new Map<string, ResumenEnsayo>())
  const parar = useRef(false)
  const vivo = useRef(true)

  const poner = (id: string, p: PasoEmpresa) => { if (vivo.current) setPasos((m) => new Map(m).set(id, p)) }

  useEffect(() => {
    vivo.current = true
    leerLotesConexion(cuenta).then((ls) => {
      if (!vivo.current) return
      const traidas = new Map(ls.filter((l) => l.estado === 'aplicado').map((l) => [l.codigo, l]))
      setPasos((m) => new Map([...m].map(([id, p]) => {
        const l = traidas.get(empresas.find((e) => e.id === id)?.codigo ?? '')
        return [id, l && p.estado === 'pendiente' ? { estado: 'ya_traida', lote: l.id, cuando: l.aplicado_at } : p]
      })))
    }).catch((e: unknown) => { if (vivo.current) setError(mensaje(e, 'No se ha podido mirar qué empresas ya se han traído.')) })
      .finally(() => { if (vivo.current) setHaciendo('') })
    return () => { vivo.current = false; parar.current = true }
  }, [cuenta, empresas])

  const { empresas: n, total } = useMemo(() => sumar(pasos.values()), [pasos])
  const porLeer = n.pendiente + n.fallo
  const lotesTraidos = [...pasos.values()].filter((p) => p.estado === 'traida' && p.lote)

  // ── Leer y ensayar ──
  async function leerUna(e: EmpresaAbierta) {
    poner(e.id, { estado: 'leyendo' })
    const l = await leerTrabajadoresCegid(cuenta, e.id, true)
    if (!l.filas.length) { poner(e.id, { estado: 'sin_nadie' }); return }
    const lote = await guardarLectura(cuenta, e, l)
    const x = await ensayarLectura(lote.id, l, new Set())
    const apartadas = porDecidirDeLectura(l)
    resumenes.current.set(e.id, x.resumen)
    poner(e.id, { estado: 'lista', lote: lote.id, cuenta: cuentaDeEmpresa(l, x, x.personas.filter((p) => estaPorDecidir(p, apartadas)).length) })
  }

  /** De una en una: con varias a la vez, Cegid deja de contestar. Lo ya leído no se repite. */
  async function leer(cola: EmpresaAbierta[]) {
    setError(''); setHaciendo('leyendo'); parar.current = false
    let seguidos = 0
    for (const e of cola) {
      if (parar.current) break
      try { await leerUna(e); seguidos = 0 } catch (x) {
        // Una que falla es «no se ha podido», nunca «sin trabajadores».
        poner(e.id, { estado: 'fallo', motivo: mensaje(x, 'No se ha podido leer de Cegid.') })
        if (++seguidos < FALLOS_SEGUIDOS) continue
        if (vivo.current) setError(`Se ha parado: ${FALLOS_SEGUIDOS} empresas seguidas sin poder leerse. La última: ${mensaje(x, 'Cegid no contesta.')} Lo leído hasta aquí vale; puedes seguir luego.`)
        break
      }
    }
    if (vivo.current) setHaciendo('')
  }

  const leerTodas = () => leer(empresas.filter((e) => { const p = pasos.get(e.id)?.estado; return p === 'pendiente' || p === 'fallo' }))

  // ── Traer y deshacer, de una en una ──
  async function traerTodas() {
    setConfirmando(''); setError(''); setHaciendo('trayendo'); parar.current = false
    let fallos = 0
    for (const [id, p] of pasos) {
      if (parar.current) break
      const r = resumenes.current.get(id)
      if (p.estado !== 'lista' || !p.lote || !r) continue
      if (!p.cuenta || p.cuenta.crear + p.cuenta.completar === 0) continue
      poner(id, { ...p, estado: 'trayendo' })
      try { await aplicarListado(p.lote, r); poner(id, { ...p, estado: 'traida' }) }
      catch (x) { fallos++; poner(id, { ...p, estado: 'fallo', cuenta: undefined, motivo: mensaje(x, 'No se ha podido traer.') }) }
    }
    if (!vivo.current) return
    if (fallos) { setError(`${cuantas(fallos, 'empresa no se ha podido', 'empresas no se han podido')} traer: su motivo está en la lista. Vuelve a leerlas y a traerlas.`); setFiltro('fallo') }
    setHaciendo('')
  }

  async function deshacer(ids: string[]) {
    setConfirmando(''); setError(''); setHaciendo('deshaciendo')
    const quedan: string[] = []
    for (const id of ids) {
      const p = pasos.get(id)
      if (!p?.lote) continue
      const nombre = empresas.find((e) => e.id === id)?.nombre ?? 'Una empresa'
      try {
        const d = await deshacerListado(p.lote)
        poner(id, { estado: 'pendiente' }); resumenes.current.delete(id)
        if (d.sin_deshacer.length) quedan.push(`${nombre}: ${d.sin_deshacer.map((s) => `${s.nombre ?? 'una ficha'} (${s.porque})`).join(' · ')}`)
      } catch (x) { quedan.push(`${nombre}: ${mensaje(x, 'no se ha podido deshacer.')}`) }
    }
    if (!vivo.current) return
    if (quedan.length) setError(`No se ha podido deshacer todo. ${quedan.join(' — ')}`)
    setHaciendo('')
  }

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
            {listas.length > 0 && !n.pendiente && n.fallo > 0 && !enCurso && <Boton onClick={() => void leerTodas()}>{`Volver a leer ${cuantas(n.fallo, 'la que ha fallado', 'las que han fallado')}`}</Boton>}
          </>
        )} />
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
              <div className="lab-traer-fila"><Boton onClick={() => setConfirmando('deshacer')} data-prueba="todas-deshacer">Deshacer todo lo de ahora</Boton></div>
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
                          {!enCurso && (p.estado === 'lista' || p.estado === 'ya_traida') && <Boton onClick={() => alRevisar(e.id)} data-prueba="todas-revisar">Mirar una a una</Boton>}
                          {!enCurso && p.estado === 'fallo' && <Boton onClick={() => void leer([e])} data-prueba="todas-otra-vez">Leer otra vez</Boton>}
                          {!enCurso && (p.estado === 'traida' || p.estado === 'ya_traida') && <Boton onClick={() => void deshacer([e.id])} data-prueba="todas-deshacer-una">Deshacer</Boton>}
                        </div>
                        {c && <small className="lab-traer-gris lab-traer-linea">{[
                          c.crear ? `${num(c.crear)} se crean` : '', c.completar ? `${num(c.completar)} se completan` : '', c.igual ? `${num(c.igual)} ya están igual` : '',
                          c.porDecidir ? `${num(c.porDecidir)} por decidir` : '', c.dudas ? `${num(c.dudas)} con dudas` : '', c.apartadas ? `${num(c.apartadas)} apartados` : '', c.contratos ? cuantas(c.contratos, 'contrato', 'contratos') : '',
                          c.otroContrato ? `${num(c.otroContrato)} con otro contrato abierto en Sumied` : '',
                        ].filter(Boolean).join(' · ')}</small>}
                        {p.motivo && <small className="lab-traer-gris lab-traer-linea">{p.motivo}</small>}
                        {p.estado === 'ya_traida' && p.cuando && <small className="lab-traer-gris lab-traer-linea">El {new Date(p.cuando).toLocaleDateString('es-ES')}</small>}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </Tarjeta>
        {confirmando === 'traer' && (
          <Dialogo titulo="¿Traemos estas empresas?" alCerrar={() => setConfirmando('')} acciones={(
            <>
              <Boton onClick={() => setConfirmando('')}>Cancelar</Boton>
              <Boton variante="principal" onClick={() => void traerTodas()} data-prueba="todas-traer-si">Sí, traer</Boton>
            </>
          )}>
            <p data-prueba="todas-confirmar">Se van a crear {num(aTraer.crear)} fichas y completar {num(aTraer.completar)}, en {cuantas(listas.length, 'empresa', 'empresas')}.{aTraer.porDecidir + aTraer.dudas > 0 ? ` Quedan fuera ${num(aTraer.porDecidir + aTraer.dudas)} por decidir o con dudas.` : ''} Se puede deshacer.</p>
          </Dialogo>
        )}
        {confirmando === 'deshacer' && (
          <Dialogo titulo="¿Deshacemos lo traído ahora?" alCerrar={() => setConfirmando('')} acciones={(
            <>
              <Boton onClick={() => setConfirmando('')}>Cancelar</Boton>
              <Boton variante="principal" onClick={() => void deshacer([...pasos].filter(([, p]) => p.estado === 'traida').map(([id]) => id))} data-prueba="todas-deshacer-si">Sí, deshacer</Boton>
            </>
          )}>
            <p>Se quita lo que ha entrado de {cuantas(lotesTraidos.length, 'empresa', 'empresas')}. Lo que alguien haya cambiado después se queda, y se dice.</p>
          </Dialogo>
        )}
      </div>
      {principal && <BotonPulgar>{principal}</BotonPulgar>}
    </div>
  )
}
