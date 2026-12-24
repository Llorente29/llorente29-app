// src/modules/conta/renta/clientes/ClientesPage.tsx
//
// REN6 · Los clientes de la campaña (/conta/renta/clientes): los potenciales, con el porqué; los confirmados, con lo que toca; y los que no la hacen.
// Confirmar abre su renta si no la tenía. Nada de aquí escribe a un cliente.
import { useMemo, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ArrowRight, Check, Search, Sparkles, UserX } from 'lucide-react'
import { rutaConta } from '@/config/navegacion'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import type { Hacer } from '@/modules/conta/crm/embudos/PanelEmbudo'
import Tostada from '@/modules/conta/crm/tareas/Tostada'
import { ejerciciosParaElegir, leerEjercicio, textoResultado } from '@/modules/conta/renta/mesa/modelo'
import { confirmarClientes, dejarDeConfirmar, noLaHace, volverAPotencial, type Hecho } from '@/modules/conta/renta/mesa/acciones'
import { cuantos, type ClienteRenta, type Fuerza } from '@/modules/conta/renta/mesa/guia'
import SoloQuienLlevaRenta from '@/modules/conta/renta/mesa/SoloQuienLlevaRenta'
import { useGuia } from '@/modules/conta/renta/mesa/useGuia'
import { useHacer } from '@/modules/conta/renta/mesa/useHacer'
import { MarcoRenta } from '@/modules/conta/renta/pantalla/MarcoRenta'
import { FUERZAS, PESTANAS, pestanaDe, salen, yaHay } from './modelo'
import '@/modules/conta/crm/tareas/tareas.css'
import '@/modules/conta/renta/inicio/inicio.css'
import './clientes.css'

const FILAS = 60
const num = (n: number) => n.toLocaleString('es-ES')

export default function ClientesPage() {
  const { accountId: cuenta } = useCuentaConta()
  return <MarcoRenta actual="clientes">{cuenta ? <SoloQuienLlevaRenta key={cuenta} cuenta={cuenta}><Clientes cuenta={cuenta} /></SoloQuienLlevaRenta> : <p className="mesa-aparte">Cargando la cuenta…</p>}</MarcoRenta>
}

function Clientes({ cuenta }: { cuenta: string }) {
  const [params, setParams] = useSearchParams()
  const ahora = useMemo(() => new Date(), [])
  const ejercicio = leerEjercicio(params.get('ano'), ahora), situacion = pestanaDe(params.get('ver'))
  const { M, clientes, siguientes, sinFicha, leyendo, error } = useGuia(cuenta, ejercicio, ahora)
  const { hacer, ocupado, tostada, callar } = useHacer(cuenta)
  const [fuerza, setFuerza] = useState<Fuerza | null>(null)
  const [texto, setTexto] = useState('')
  const [entera, setEntera] = useState(false)
  const [elegidos, setElegidos] = useState<ReadonlySet<string>>(new Set())

  const n = useMemo(() => cuantos(clientes), [clientes])
  const cifra = { potencial: n.casiSeguros + n.posibles + n.lejanos, confirmado: n.confirmados, no: n.no }
  const deFuerza = { casi_seguro: n.casiSeguros, posible: n.posibles, lejano: n.lejanos }
  const lista = useMemo(() => salen(clientes, situacion, fuerza, texto), [clientes, situacion, fuerza, texto])
  const pintados = entera ? lista : lista.slice(0, FILAS)
  const clave = (c: ClienteRenta) => c.declaracion ?? c.cliente ?? c.nombre
  const marcados = situacion === 'potencial' ? lista.filter((c) => elegidos.has(clave(c))) : []
  const todos = lista.length > 0 && marcados.length === lista.length

  const poner = (k: string, v: string | null) => setParams((p) => { const x = new URLSearchParams(p); if (v) x.set(k, v); else x.delete(k); return x }, { replace: true })
  const cambiarVista = (f: () => void) => { f(); setEntera(false); setElegidos(new Set()) }
  const di = (f: () => Promise<Hecho>): Promise<boolean> => {
    const g: Parameters<Hacer>[0] = async () => { const h = await f(); return h.deshacer ? { texto: h.texto, deshacer: h.deshacer } : h.texto }
    return hacer(g)
  }
  const confirmar = (cs: readonly ClienteRenta[]) => void di(() => confirmarClientes(cuenta, ejercicio, cs)).then((ok) => { if (ok) setElegidos(new Set()) })
  const ficha = (c: ClienteRenta) => `${rutaConta('renta/declaraciones')}?${new URLSearchParams({ ano: String(ejercicio), ficha: c.ficha! })}`

  return (
    <div className="rin rcl">
      <header className="rcl-cabeza">
        <div><h1>Clientes de la Renta {ejercicio}</h1><p>A quién se la hacéis seguro, a quién falta preguntarle y por qué sale cada uno.</p></div>
        <select className="tar-select" aria-label="Ejercicio" value={ejercicio} onChange={(e) => cambiarVista(() => poner('ano', e.target.value))}>
          {ejerciciosParaElegir([...M.ejercicios.map((x) => x.ejercicio), ejercicio], ahora).map((e) => <option key={e} value={e}>Ejercicio {e}</option>)}
        </select>
      </header>

      {error && <div className="tar-aviso" data-tono="falta" role="alert">{error.message}</div>}

      <div className="rcl-pestanas" role="group" aria-label="Qué clientes ver">
        {PESTANAS.map((p) => (
          <button key={p.clave} type="button" data-situacion={p.clave} aria-pressed={situacion === p.clave} onClick={() => cambiarVista(() => { setFuerza(null); poner('ver', p.clave === 'potencial' ? null : p.ver) })}>
            <b>{leyendo ? '…' : num(cifra[p.clave])}</b><span>{p.nombre}</span>
          </button>
        ))}
      </div>

      <section className="rin-caja rcl-caja" aria-label={PESTANAS.find((p) => p.clave === situacion)!.nombre}>
        <div className="rcl-filtros">
          <label className="tar-buscar"><Search size={14} aria-hidden /><input type="search" value={texto} onChange={(e) => cambiarVista(() => setTexto(e.target.value))} placeholder="Buscar cliente" aria-label="Buscar cliente de Renta" /></label>
          {situacion === 'potencial' && !leyendo && FUERZAS.map((f) => deFuerza[f.clave] > 0 && (
            <button key={f.clave} type="button" className="tl-filtro" aria-pressed={fuerza === f.clave} title={f.porque} onClick={() => cambiarVista(() => setFuerza(fuerza === f.clave ? null : f.clave))}>{f.nombre}<span className="tar-num">{num(deFuerza[f.clave])}</span></button>
          ))}
        </div>
        {fuerza && situacion === 'potencial' && <p className="rcl-porque">{FUERZAS.find((f) => f.clave === fuerza)!.porque}</p>}

        {leyendo && !error && <p className="rin-nada">Mirando quién repite, quién es autónomo y qué hay ya de cada uno…</p>}
        {!leyendo && !lista.length && <p className="rin-nada">{texto || fuerza ? 'Nadie con lo que has elegido.' : situacion === 'potencial' ? 'Todos los clientes tienen respuesta.' : situacion === 'confirmado' ? 'Aún no hay nadie confirmado. En «Potenciales», pulsa «Confirmar» en quien te diga que sí.' : 'Nadie ha dicho que no.'}</p>}

        {!leyendo && lista.length > 0 && <>
          {situacion === 'potencial' && (
            <div className="rcl-varios" data-hay={marcados.length > 0}>
              <label><input type="checkbox" checked={todos} onChange={() => setElegidos(todos ? new Set() : new Set(lista.map(clave)))} />{marcados.length ? `${num(marcados.length)} ${marcados.length === 1 ? 'marcado' : 'marcados'}` : `Marcar ${lista.length === 1 ? 'el que sale' : `los ${num(lista.length)} que salen`}`}</label>
              {marcados.length > 0 && <button type="button" className="tar-boton ren-boton principal" disabled={ocupado} onClick={() => confirmar(marcados)}><Check size={14} aria-hidden />Confirmar {num(marcados.length)}</button>}
            </div>
          )}
          <ul className="rcl-lista">
            {pintados.map((c) => {
              const hay = yaHay(c, ejercicio), aprox = c.pre?.resultado_cents, s = c.ficha ? siguientes.get(c.ficha)?.s : null
              const r = c.declaracion ? M.rentas.find((x) => x.id === c.declaracion) ?? null : null
              return (
                <li key={clave(c)} data-situacion={c.situacion}>
                  {situacion === 'potencial' && <input type="checkbox" aria-label={`Marcar a ${c.nombre}`} checked={elegidos.has(clave(c))} onChange={() => setElegidos((e) => { const x = new Set(e); if (!x.delete(clave(c))) x.add(clave(c)); return x })} />}
                  <div className="rcl-quien">
                    <h2>{c.cliente ? <Link to={rutaConta(`crm/clientes/${c.cliente}`)}>{c.nombre}</Link> : c.nombre}{c.situacion === 'potencial' && <em data-fuerza={c.fuerza}>{c.fuerza === 'casi_seguro' ? 'Casi seguro' : c.fuerza === 'posible' ? 'Posible' : 'Menos probable'}</em>}</h2>
                    {c.porque.length > 0 && <p>{c.porque.join(' · ')}</p>}
                  </div>
                  <div className="rcl-hay">
                    {aprox != null && <b data-sentido={aprox < 0 ? 'devolver' : 'ingresar'}>{textoResultado(aprox)} aprox.</b>}
                    {hay.length > 0 && <p><Sparkles size={13} aria-hidden /><span>Ya hay: {hay.join(' · ')}</span></p>}
                    {c.situacion === 'confirmado' && s && <p className="rcl-toca"><ArrowRight size={13} aria-hidden /><span>{s.corto}</span></p>}
                  </div>
                  <div className="rcl-botones">
                    {c.situacion === 'potencial' && <>
                      <button type="button" className="tar-boton ren-boton" disabled={ocupado} aria-label={`Confirmar a ${c.nombre}`} onClick={() => confirmar([c])}><Check size={14} aria-hidden />Confirmar</button>
                      <button type="button" className="tar-boton ren-boton rcl-no" disabled={ocupado} aria-label={`${c.nombre} no la hace`} onClick={() => void di(() => noLaHace(cuenta, ejercicio, c, r))}><UserX size={14} aria-hidden />No la hace</button>
                    </>}
                    {c.situacion === 'confirmado' && <>
                      {c.ficha && <Link className="tar-boton ren-boton" to={ficha(c)} aria-label={`Abrir la renta de ${c.nombre}`}>{c.paso?.nombre ?? 'Abrir'}<ArrowRight size={14} aria-hidden /></Link>}
                      {c.sabe?.confirmada_at && c.paso && !c.paso.cierre && <button type="button" className="tar-enlace" disabled={ocupado} aria-label={`Quitar la confirmación de ${c.nombre}`} onClick={() => void di(() => dejarDeConfirmar(cuenta, c))}>Quitar la confirmación</button>}
                    </>}
                    {c.situacion === 'no' && <button type="button" className="tar-boton ren-boton" disabled={ocupado} aria-label={`${c.nombre} sí la hace`} onClick={() => void di(() => volverAPotencial(cuenta, c))}>Al final sí</button>}
                  </div>
                </li>
              )
            })}
          </ul>
          {pintados.length < lista.length && <button type="button" className="tl-mas" onClick={() => setEntera(true)}>Ver los {num(lista.length)}</button>}
        </>}
      </section>

      {sinFicha.length > 0 && situacion === 'potencial' && (
        <details className="rin-caja rcl-sin">
          <summary>{sinFicha.length === 1 ? '1 persona que repite no tiene ficha en Sumied' : `${num(sinFicha.length)} personas que repiten no tienen ficha en Sumied`}</summary>
          <p>Se les facturó la renta hace poco o está guardada la de {ejercicio - 1}. Hasta que no se les abra ficha de cliente no se les puede abrir la renta.</p>
          <ul>{sinFicha.map((f, i) => <li key={`${f.nombre}-${i}`}>{f.nombre}<small>{f.factura ? `Facturada en ${f.factura}` : `Renta de ${ejercicio - 1}`}</small></li>)}</ul>
        </details>
      )}
      <div className="tar tar3-encima">{tostada && <Tostada tostada={tostada} cerrar={callar} />}</div>
    </div>
  )
}
