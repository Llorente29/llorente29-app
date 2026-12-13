// src/modules/conta/gestoria/f3/FaltaDecidir.tsx
//
// F3c-1 · El paso 2 de «Facturar el mes», «Lo que falta decidir», fiel a la maqueta aprobada (maquetas/facturar_mes_3pasos,
// paso2_*.png): grupos plegables con su número de cobros y su importe; en cada caso la propuesta «cliente · servicio» y, en
// gris pequeño, su porqué; «Aceptar» y «Cambiar ▾»; «Aceptar todos (N)» con confirmación; lo decidido baja a «Decidido hoy»
// con «Deshacer». Solo pinta: los casos salen de faltaDecidir.ts y cada botón escribe donde ya escribe hoy (la página).
import { useState } from 'react'
import { euros } from '../../../../../supabase/functions/_shared/factura/facturarMes'
import type { Cuenta555 } from '@/modules/conta/services/cegidService'
import { ElegirSuplido } from '../r23m/ElegirSuplido'
import { cuentaElegida } from '../r23m/cuentas555'
import { cuantos, GRUPOS, ORDEN_GRUPOS, type CasoF3, type GrupoF3 } from './faltaDecidir'
import { pareceSuplido, primeraFrase } from './completarFicha'
import type { FraseF3 } from './LoCobrado'

/** Lo que se puede hacer con un caso (la página lo traduce a los botones de hoy). */
export type QueF3 =
  | { que: 'aceptar' }
  | { que: 'otro_cliente'; cliente: number }
  | { que: 'otro_servicio'; concepto: string; texto: string | null }
  | { que: 'no_es_cliente' }
  | { que: 'dejar' }
  /** F3b-2 · «Es un suplido recibido» (decisión 9): a la 555, no se factura al cobrarlo. */
  | { que: 'suplido'; titular: string; cuenta: string | null }

export interface DecididoF3 { clave: string; fecha: string; cent: number; frase: string; concepto: string; puedeDeshacer: boolean
  /** F3b-2 · Dónde se deshace lo que no se puede deshacer aquí, en palabras. */
  dondeDeshacer?: string }

export interface PropsFaltaDecidir {
  nombreMes: string
  casos: readonly CasoF3[]
  /** Cobros del mes (para «23 cobros de 227 del mes»). */
  cobrosMes: number
  decididos: readonly DecididoF3[]
  frases: Readonly<Record<string, FraseF3>>
  ocupado: string | null
  /** Qué se puede hacer con cada caso (Aceptar solo si hay algo que aceptar). */
  puede: (c: CasoF3) => { aceptar: boolean; otroCliente: boolean; otroServicio: boolean; noEsCliente: boolean; suplido: boolean }
  /** F3b-2 · Las 555 de la empresa, para «Es un suplido recibido». */
  cuentas555?: { cuentas: readonly Cuenta555[]; siguiente: string | null } | null
  conceptosDe: (c: CasoF3) => { habituales: readonly { codigo: string; nombre: string }[]; resto: readonly { codigo: string; nombre: string }[] }
  alHacer: (c: CasoF3, q: QueF3) => void
  alAceptarTodos: (cs: readonly CasoF3[]) => void
  alDeshacer: (d: DecididoF3) => void
  /** El botón de «A la ficha le falta un dato» sin ficha que abrir: el de hoy de su caso («Pedir los datos a …»). */
  textoDato: (c: CasoF3) => string | null
  /** F3b-2 · «Completar la ficha»: abre la ficha del cliente en sus datos (con c.ficha) o hace lo de hoy de su caso. */
  alCompletarFicha: (c: CasoF3) => void
  /** F3b-2 · «Es el cliente N»: la ficha sin número es el cliente N de Cegid (la persona lo confirma). */
  alEsElCliente?: (c: CasoF3, codigo: number) => void
  alSeguir: () => void
}

const dia = (f: string) => `${f.slice(8, 10)}/${f.slice(5, 7)}`
const VIA: Record<string, string> = { GoCardless: 'GoCardless', Transferencia: 'Transferencia', Tarjeta: 'Tarjeta' }

export function FaltaDecidir(p: PropsFaltaDecidir) {
  const [plegado, setPlegado] = useState<Record<string, boolean>>({})
  const [menu, setMenu] = useState<{ clave: string; que: 'menu' | 'cliente' | 'servicio' } | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  const [suplido, setSuplido] = useState<{ caso: CasoF3; titular: string; cuenta: string } | null>(null)
  const abrirSuplido = (c: CasoF3) => { setMenu(null); setSuplido({ caso: c, titular: c.propuesta?.clienteNombre ?? '', cuenta: '' }) }
  const porGrupo = ORDEN_GRUPOS.map((g) => ({ g, casos: p.casos.filter((c) => c.grupo === g) })).filter((x) => x.casos.length)
    .map((x) => ({ ...x, cobros: x.casos.reduce((s, c) => s + c.cobros.length, 0), cent: x.casos.reduce((s, c) => s + c.cent, 0) }))
    // Ordenados por importe (Julio): el grupo que más dinero tiene parado, primero.
    .sort((a, b) => b.cent - a.cent)
  const cobros = p.casos.reduce((s, c) => s + c.cobros.length, 0)
  const cent = p.casos.reduce((s, c) => s + c.cent, 0)
  const listos = p.casos.filter((c) => c.grupo === 'listo' && p.puede(c).aceptar)

  const fila = (c: CasoF3) => {
    const f = p.frases[c.clave]
    const pu = p.puede(c)
    const prop = c.propuesta
    const quien = prop ? (prop.clienteNombre ?? (prop.cliente != null ? `Cliente ${prop.cliente}` : null)) : null
    return (
      <div key={c.clave} className="f3d-caso" data-prueba="caso" data-grupo={c.grupo} data-clave={c.clave} id={`r21-caso-${c.clave}`}>
        <div className="f3d-fecha"><span>{dia(c.fecha)}</span><small>{VIA[c.via]}</small></div>
        <div className="f3d-imp">{euros(c.cent)}{c.cobros.length > 1 && <small data-prueba="caso-cobros">{cuantos(1, c.cobros.length)}</small>}</div>
        <div className="f3d-texto">
          <div className="f3d-banco">{[c.via === 'GoCardless' ? 'GoCardless' : null, c.concepto || c.quien].filter(Boolean).join(' · ')}</div>
          {prop && quien
            ? <div className="f3d-prop" data-prueba="propuesta">{quien}{prop.concepto ? <> · {prop.conceptoNombre ?? `Concepto ${prop.concepto}`}</> : <span className="f3d-falta"> · falta el servicio</span>}</div>
            : <div className="f3d-prop f3d-sin" data-prueba="sin-propuesta"><TextoCorto texto={c.ficha && c.motivo ? c.motivo : c.texto} /></div>}
          {prop && prop.porque.length > 0 && <div className="f3d-porque" data-prueba="porque" title={prop.porque.join(' · ')}>{prop.porque.join(' · ')}</div>}
          {/* F3b-2 · Por qué no entra en lo que se emite (lo guardó la base) y, si es de la ficha, qué se hace. */}
          {c.motivo && (prop ? !!c.ficha : !c.ficha) && <div className="f3d-motivo" data-prueba="motivo">{c.motivo}</div>}
          {c.ficha && <div className="f3d-porque" data-prueba="que-hacer">{c.ficha.queHacer}</div>}
          {c.marca && <span className="f3-chip f3d-marca" data-prueba="marca">{c.marca}</span>}
          {pareceSuplido(c) && <span className="f3-chip f3d-marca" data-prueba="marca-suplido">{pu.suplido ? 'Puede ser un suplido recibido: confírmalo' : 'El concepto dice suplido: si lo es, déjalo para después (desde aquí aún no se apunta un suplido de GoCardless)'}</span>}
          {f && <div className="f3-frase" data-tono={f.estado} role="status" data-prueba="frase-caso">{f.frase}</div>}
        </div>
        <div className="f3d-botones">
          {c.ficha?.esElCliente.map((n) => (
            <button key={n} type="button" className="f3d-cambiar" data-prueba="es-el-cliente" disabled={p.ocupado != null || !p.alEsElCliente} onClick={() => p.alEsElCliente?.(c, n)}>Es el cliente {n}</button>))}
          {c.grupo === 'dato'
            ? (c.ficha?.partyId
              ? <button type="button" className="f3d-aceptar" data-prueba="completar" disabled={p.ocupado != null} onClick={() => p.alCompletarFicha(c)}>Completar la ficha</button>
              : p.textoDato(c) && <button type="button" className="f3d-aceptar" data-prueba="completar" disabled={p.ocupado != null} onClick={() => p.alCompletarFicha(c)}>{p.textoDato(c)}</button>)
            : pareceSuplido(c) && pu.suplido
              ? <button type="button" className="f3d-aceptar" data-prueba="es-suplido" disabled={p.ocupado != null} onClick={() => abrirSuplido(c)}>Es un suplido recibido</button>
              : pu.aceptar && <button type="button" className="f3d-aceptar" data-prueba="aceptar" disabled={p.ocupado != null} onClick={() => p.alHacer(c, { que: 'aceptar' })}>Aceptar</button>}
          <button type="button" className="f3d-cambiar" data-prueba="cambiar" aria-haspopup="menu" aria-expanded={menu?.clave === c.clave}
            disabled={p.ocupado != null} onClick={() => setMenu(menu?.clave === c.clave ? null : { clave: c.clave, que: 'menu' })}>Cambiar <span aria-hidden="true">▾</span></button>
          {menu?.clave === c.clave && <MenuCambiar caso={c} que={menu.que} puede={pu} conceptos={p.conceptosDe(c)}
            alIr={(q) => setMenu({ clave: c.clave, que: q })} alCerrar={() => setMenu(null)} alHacer={(q) => { setMenu(null); p.alHacer(c, q) }} alSuplido={() => abrirSuplido(c)} />}
        </div>
      </div>
    )
  }

  return (
    <div className="f3-cuerpo" data-prueba="falta-decidir">
      <section className="f3-caja" aria-labelledby="f3-t2">
        <div className="f3-caja-cabeza f3d-cabeza">
          <h2 id="f3-t2">Lo que falta decidir</h2>
          <span className="f3-apoyo">Sumied propone cliente y servicio, y dice por qué. Tú aceptas o cambias.</span>
        </div>
        {!p.casos.length && <p className="f3d-vacio" data-prueba="nada-por-decidir">No queda nada por decidir en {p.nombreMes}.</p>}
        {porGrupo.map(({ g, casos, cobros: n, cent: e }) => (
          <div key={g} className="f3d-grupo" data-prueba={`grupo-${g}`}>
            <div className="f3d-gcab">
              <button type="button" className="f3d-plegar" aria-expanded={!plegado[g]} onClick={() => setPlegado((x) => ({ ...x, [g]: !x[g] }))}>
                <span className="f3d-chev" aria-hidden="true">{plegado[g] ? '▸' : '▾'}</span>
                <span className="f3d-tit">{GRUPOS[g].titulo}</span>
                <span className="f3d-cuenta" data-prueba="grupo-cobros">{cuantos(casos.length, n)}</span>
                <span className="f3-apoyo f3d-gsub">{GRUPOS[g].sub}</span>
              </button>
              <span className="f3d-gimp" data-prueba="grupo-importe">{euros(e)}</span>
              {g === 'listo' && listos.length > 0 && <button type="button" className="f3d-todos" data-prueba="aceptar-todos" disabled={p.ocupado != null} onClick={() => setConfirmar(true)}>Aceptar todos ({listos.length})</button>}
            </div>
            {!plegado[g] && casos.map(fila)}
          </div>
        ))}
        {p.decididos.length > 0 && (
          <div className="f3d-grupo" data-prueba="decidido-hoy">
            <div className="f3d-gcab"><span className="f3d-plegar" style={{ cursor: 'default' }}><span className="f3d-chev f3d-ok" aria-hidden="true">✓</span>
              <span className="f3d-tit f3d-ok">Decidido hoy</span><span className="f3d-cuenta f3d-ok-fondo">{p.decididos.length}</span></span>
              <span className="f3d-gimp">{euros(p.decididos.reduce((s, d) => s + d.cent, 0))}</span></div>
            {p.decididos.map((d) => {
              const f = p.frases[`hecho|${d.clave}`]
              return (
                <div key={d.clave} className="f3d-caso f3d-hecho" data-prueba="decidido">
                  <div className="f3d-fecha"><span>{dia(d.fecha)}</span></div>
                  <div className="f3d-imp">{euros(d.cent)}</div>
                  <div className="f3d-texto"><span className="f3d-ok"><strong>{d.frase}</strong></span>{d.concepto ? <span className="f3-apoyo"> · {d.concepto}</span> : null}
                    {f && <div className="f3-frase" data-tono={f.estado} role="status" data-prueba="frase-deshacer">{f.frase}</div>}</div>
                  <div className="f3d-botones">{d.puedeDeshacer
                    ? <button type="button" className="f3-enlace" data-prueba="deshacer-decision" disabled={p.ocupado != null || f?.estado === 'bien'} onClick={() => p.alDeshacer(d)}>Deshacer</button>
                    : <small className="f3-apoyo" data-prueba="donde-deshacer">{d.dondeDeshacer ?? 'Se cambia eligiendo otra cosa en su caso'}</small>}</div>
                </div>
              )
            })}
          </div>
        )}
      </section>
      <aside className="f3-lado">
        <div className="f3-caja f3-resumen" data-prueba="resumen-2">
          <div className="f3-resumen-t">Falta decidir</div>
          <div className="f3-resumen-cifra f3d-duda" data-prueba="resumen2-falta">{euros(cent)}</div>
          <div className="f3-apoyo" data-prueba="resumen2-cobros">{cobros} {cobros === 1 ? 'cobro' : 'cobros'} de {p.cobrosMes} del mes</div>
          <dl>
            {ORDEN_GRUPOS.map((g: GrupoF3) => {
              const n = p.casos.filter((c) => c.grupo === g).reduce((s, c) => s + c.cobros.length, 0)
              return <div key={g}><dt>{g === 'dato' ? 'A la ficha le falta un dato' : GRUPOS[g].titulo}</dt><dd data-prueba={`resumen2-${g}`}>{n}</dd></div>
            })}
            <div><dt className="f3d-ok">Decidido hoy</dt><dd className="f3d-ok" data-prueba="resumen2-hecho">{p.decididos.length}</dd></div>
          </dl>
        </div>
        <div className="f3-aviso" data-tono="info">💡 Si decides cada día, a fin de mes solo queda emitir.</div>
        <div>
          <button type="button" className="f3-principal" data-prueba="seguir" onClick={p.alSeguir}>Seguir a revisar y emitir</button>
          <div className="f3-nota">Lo que quede sin decidir no se factura todavía.</div>
        </div>
      </aside>
      {suplido && (
        <>
          <div className="f3-velo" onClick={() => setSuplido(null)} aria-hidden="true" />
          <div className="f3d-modal f3d-modal-ancho" role="dialog" aria-modal="true" aria-label="Es un suplido recibido" data-prueba="confirmar-suplido">
            <h3>¿Es un suplido recibido?</h3>
            <p>{euros(suplido.caso.cent)} del {dia(suplido.caso.fecha)} · «{suplido.caso.concepto || suplido.caso.quien}». Un suplido recibido no se factura ahora: va a una cuenta 555 hasta que acabe el trámite, y entonces se factura con los honorarios.</p>
            <ElegirSuplido titular={suplido.titular} cuenta={suplido.cuenta} cuentas={p.cuentas555?.cuentas ?? null} siguiente={p.cuentas555?.siguiente ?? null} ocupado={p.ocupado != null}
              alCambiar={(x) => setSuplido((s0) => (s0 ? { ...s0, ...x } : s0))} prueba="suplido" />
            <div className="f3d-modal-bot">
              <button type="button" className="f3d-cambiar" onClick={() => setSuplido(null)}>Cancelar</button>
              <button type="button" className="f3-principal" style={{ width: 'auto', padding: '0 20px' }} data-prueba="si-suplido" disabled={!suplido.titular.trim() || p.ocupado != null}
                onClick={() => { const x = suplido; setSuplido(null); p.alHacer(x.caso, { que: 'suplido', titular: x.titular.trim(), cuenta: cuentaElegida(p.cuentas555?.cuentas ?? null, x.titular, x.cuenta) }) }}>Sí, es un suplido</button>
            </div>
          </div>
        </>
      )}
      {confirmar && (
        <>
          <div className="f3-velo" onClick={() => setConfirmar(false)} aria-hidden="true" />
          <div className="f3d-modal" role="dialog" aria-modal="true" aria-label="Aceptar todos" data-prueba="confirmar-todos">
            <h3>¿Aceptar los {listos.length} casos listos?</h3>
            <p>Se facturan <b>{listos.reduce((s, c) => s + c.cobros.length, 0)} cobros por {euros(listos.reduce((s, c) => s + c.cent, 0))}</b>, cada uno al cliente y con el servicio que propone Sumied. Puedes deshacer cualquiera desde «Decidido hoy».</p>
            <div className="f3d-modal-bot">
              <button type="button" className="f3d-cambiar" onClick={() => setConfirmar(false)}>Cancelar</button>
              <button type="button" className="f3-principal" style={{ width: 'auto' }} data-prueba="si-aceptar-todos" onClick={() => { setConfirmar(false); p.alAceptarTodos(listos) }}>Sí, aceptar {listos.length}</button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}

function MenuCambiar(p: { caso: CasoF3; que: 'menu' | 'cliente' | 'servicio'; puede: ReturnType<PropsFaltaDecidir['puede']>
  conceptos: ReturnType<PropsFaltaDecidir['conceptosDe']>; alIr: (q: 'cliente' | 'servicio') => void; alCerrar: () => void; alHacer: (q: QueF3) => void; alSuplido: () => void }) {
  const [cliente, setCliente] = useState('')
  const [buscar, setBuscar] = useState('')
  const [texto, setTexto] = useState('')
  const casa = (c: { codigo: string; nombre: string }) => !buscar.trim() || `${c.codigo} ${c.nombre}`.toLowerCase().includes(buscar.trim().toLowerCase())
  if (p.que === 'cliente') {
    return (
      <div className="f3d-menu" role="dialog" aria-label="Otro cliente" data-prueba="menu-cliente" onKeyDown={(e) => { if (e.key === 'Escape') p.alCerrar() }}>
        <label className="f3d-campo">Código del cliente<input autoFocus inputMode="numeric" value={cliente} onChange={(e) => setCliente(e.target.value.replace(/\D/g, ''))} data-prueba="campo-cliente" /></label>
        <div className="f3d-modal-bot"><button type="button" className="f3d-cambiar" onClick={p.alCerrar}>Cancelar</button>
          <button type="button" className="f3d-aceptar" disabled={!cliente} data-prueba="usar-cliente" onClick={() => p.alHacer({ que: 'otro_cliente', cliente: Number(cliente) })}>Facturar a este cliente</button></div>
      </div>
    )
  }
  if (p.que === 'servicio') {
    const hab = p.conceptos.habituales.filter(casa), resto = p.conceptos.resto.filter(casa)
    return (
      <div className="f3d-menu f3d-menu-ancho" role="dialog" aria-label="Otro servicio" data-prueba="menu-servicio" onKeyDown={(e) => { if (e.key === 'Escape') p.alCerrar() }}>
        <input className="f3d-buscar" autoFocus placeholder="Buscar servicio" value={buscar} onChange={(e) => setBuscar(e.target.value)} data-prueba="buscar-servicio" />
        <div className="f3d-lista">
          {hab.length > 0 && <div className="f3d-sep">Lo que se le factura otros meses</div>}
          {hab.map((c) => <button type="button" key={`h${c.codigo}`} className="f3d-opcion" data-prueba="servicio" onClick={() => p.alHacer({ que: 'otro_servicio', concepto: c.codigo, texto: texto.trim() || null })}>{c.nombre}<small>{c.codigo}</small></button>)}
          {resto.length > 0 && <div className="f3d-sep">Todos los servicios</div>}
          {resto.map((c) => <button type="button" key={c.codigo} className="f3d-opcion" data-prueba="servicio" onClick={() => p.alHacer({ que: 'otro_servicio', concepto: c.codigo, texto: texto.trim() || null })}>{c.nombre}<small>{c.codigo}</small></button>)}
        </div>
        <label className="f3d-campo">Texto en la factura (si quieres escribirlo tú)<input value={texto} onChange={(e) => setTexto(e.target.value)} data-prueba="texto-libre" /></label>
      </div>
    )
  }
  return (
    <div className="f3d-menu" role="menu" data-prueba="menu-cambiar" onKeyDown={(e) => { if (e.key === 'Escape') p.alCerrar() }}>
      {p.puede.otroCliente && <button type="button" role="menuitem" className="f3d-opcion" data-prueba="otro-cliente" onClick={() => p.alIr('cliente')}>Otro cliente…<small>Por su código de cliente</small></button>}
      {p.puede.otroServicio && <button type="button" role="menuitem" className="f3d-opcion" data-prueba="otro-servicio" onClick={() => p.alIr('servicio')}>Otro servicio…<small>Del catálogo, o escrito a mano</small></button>}
      {(p.puede.otroCliente || p.puede.otroServicio) && <div className="f3d-raya" />}
      {p.puede.noEsCliente && <button type="button" role="menuitem" className="f3d-opcion" data-prueba="no-es-cliente" onClick={() => p.alHacer({ que: 'no_es_cliente' })}>No es de un cliente<small>Un traspaso, una devolución… no se factura</small></button>}
      {p.puede.suplido && <button type="button" role="menuitem" className="f3d-opcion" data-prueba="suplido-recibido" onClick={p.alSuplido}>Es un suplido recibido…<small>Va a la 555; se factura al terminar el trámite</small></button>}
      {p.puede.suplido && pareceSuplido(p.caso) && p.puede.aceptar && <button type="button" role="menuitem" className="f3d-opcion" data-prueba="no-es-suplido" onClick={() => p.alHacer({ que: 'aceptar' })}>No es un suplido: facturarlo<small>Al cliente y con el servicio que propone Sumied</small></button>}
      <button type="button" role="menuitem" className="f3d-opcion" data-prueba="dejar" onClick={() => p.alHacer({ que: 'dejar' })}>Dejar para después<small>Sigue en esta lista</small></button>
    </div>
  )
}

/**
 * F3b-2 · El texto de un caso, en 2 o 3 líneas como mucho: si es largo, la primera frase y «ver más» (y «ver menos» al abrirlo).
 * Así una frase larga de r21 («Entró un cobro de 500,00 € por transferencia el 09/12…») no se come la fila.
 */
function TextoCorto({ texto }: { texto: string }) {
  const [abierto, setAbierto] = useState(false)
  const t = texto.trim()
  const primera = t.length > 110 ? primeraFrase(t) : null
  if (!primera || primera.length >= t.length - 2) return <span className="f3d-corto" data-prueba="texto-caso">{t}</span>
  return (
    <span className={abierto ? undefined : 'f3d-corto'} data-prueba="texto-caso">
      {abierto ? t : primera}{' '}
      <button type="button" className="f3-enlace f3d-mas" data-prueba={abierto ? 'ver-menos' : 'ver-mas'} aria-expanded={abierto} onClick={() => setAbierto((x) => !x)}>{abierto ? 'ver menos' : 'ver más'}</button>
    </span>
  )
}
