// src/modules/conta/crm/equipo/CarterasVista.tsx
//
// CAR2 · La pestaña «Carteras» de «Equipo» (CAR_especificacion.md §3). Una cartera es un grupo de clientes con nombre
// fijo y un titular que puede cambiar: al cambiarlo, pasan todos sus clientes de una vez. Arriba de cada área, una cifra
// que cuadra a la vista («263 clientes activos = 39 Roble + … + 2 sin cartera»); debajo sus carteras, con la fila de
// total. Cambiar el titular se lee antes de confirmar; todo cambio se deshace. La base cumple quién puede (el
// administrador del CRM); quien no lo es lo ve todo sin botones.
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRightLeft, Briefcase, Pencil, Plus, Search, Settings2, Trash2, Users, X } from 'lucide-react'
import { Cara } from '@/modules/conta/crm/equipo/Cara'
import type { PersonaEquipo } from '@/modules/conta/crm/equipo/modelo'
import type { PersonaOrg } from '@/modules/conta/crm/equipo/organigrama'
import type { AvisoEquipo } from '@/modules/conta/crm/equipo/DepartamentosVista'
import {
  borrarCartera, deshacerCartera, guardarAjusteCarteras, guardarCartera, leerAMano, leerCarteras, leerClientesCartera,
  leerOrganigrama, moverClientes, ponerTitular, type CambioCartera,
} from '@/modules/conta/crm/equipo/api'
import {
  areasDeCartera, AREAS_CARTERA, avisoSinUsuario, buscarClientes, cuadre, cuantos, euros, fraseTitular, miles, NOMBRE_AREA_CARTERA,
  porArea, porSugerida, previaDeTitular, totalesDeArea, type AreaCartera, type Cartera, type Carteras, type RestoA,
} from '@/modules/conta/crm/equipo/carteras'
import { Chip, Vacio } from '@/modules/conta/crm/piel/Piel'

/** Hace un cambio, relee y lo cuenta, con «Deshacer». Devuelve false si la base lo rechaza (y se ve por qué). Cada
 *  cambio hecho se apunta en «hechos», para que se pueda deshacer lo que entró aunque otro falle después. */
type Hacer = (f: (hechos: CambioCartera[]) => Promise<void>) => Promise<boolean>

type Abierto = { cartera: string } | { sin: AreaCartera } | null

function cartaDeLaDireccion(): Abierto {
  const id = new URLSearchParams(window.location.search).get('cartera')
  return id ? { cartera: id } : null
}

export default function CarterasVista({ cuenta, equipo, alAviso }: {
  cuenta: string; equipo: readonly PersonaEquipo[]; alAviso: (a: AvisoEquipo | null) => void
}) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['crm', cuenta, 'carteras'], staleTime: 30_000, queryFn: () => leerCarteras(cuenta) })
  const [abierto, setAbierto] = useState<Abierto>(cartaDeLaDireccion)
  const [nueva, setNueva] = useState(false)
  const [ajuste, setAjuste] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [fallo, setFallo] = useState<string | null>(null)

  const releer = () => Promise.all([
    qc.invalidateQueries({ queryKey: ['crm', cuenta, 'carteras'] }),
    qc.invalidateQueries({ queryKey: ['crm', cuenta, 'ficha-responsables'] }),
    qc.invalidateQueries({ queryKey: ['crm', cuenta, 'organigrama'] }),
  ])

  // El aviso y su «Deshacer» viven en la página: lo que pase se cuenta ahí, aunque ya se esté en otra pestaña.
  const deshacer = async (cambios: string[]) => {
    setOcupado(true); setFallo(null)
    let ultima = ''
    let n = 0
    try {
      // Solo se deshace el último: de atrás adelante.
      for (const c of [...cambios].reverse()) { ultima = (await deshacerCartera(cuenta, c)).frase; n++ }
      alAviso({ texto: ultima })
    } catch (e) {
      const parte = n > 0 ? ` Deshechos ${n} de ${cambios.length} cambios.` : ''
      alAviso({ texto: `No se ha podido deshacer: ${(e as Error).message}${parte}` })
    } finally { await releer(); setOcupado(false) }
  }

  const hacer: Hacer = async (f) => {
    setOcupado(true); setFallo(null); alAviso(null)
    const hechos: CambioCartera[] = []
    let bien = true
    try { await f(hechos) } catch (e) { bien = false; setFallo((e as Error).message) }
    await releer()
    if (hechos.length) {
      const cambios = hechos.map((r) => r.cambio).filter((c): c is string => !!c)
      const frases = hechos.map((r) => r.frase).join(' ')
      alAviso({ texto: bien ? frases : `${frases} Lo demás no se ha hecho.`, deshacer: cambios.length ? () => void deshacer(cambios) : undefined })
    }
    setOcupado(false)
    return bien
  }

  if (q.isError) return <p className="eq-error" role="alert">No se han podido leer las carteras: {(q.error as Error).message}</p>
  if (!q.data) return <p className="eq-nota">Cargando las carteras…</p>
  const d = q.data
  const puede = d.puede_cambiar
  const areas = porArea(d)
  const aviso = avisoSinUsuario(d.carteras)
  const elegida = abierto && 'cartera' in abierto ? d.carteras.find((c) => c.id === abierto.cartera) ?? null : null

  return (
    <div className="eq-ct">
      {aviso && <p className="eq-ct-aviso" role="note">{aviso}</p>}
      {fallo && <p className="eq-error" role="alert">{fallo}</p>}
      {puede && d.carteras.length > 0 && (
        <div className="eq-ct-barra">
          <button className="eq-boton eq-boton-chico" aria-expanded={ajuste} onClick={() => { setAjuste(!ajuste); setNueva(false) }}><Settings2 size={14} aria-hidden />Clientes nuevos</button>
          <button className="eq-boton eq-boton-chico eq-boton-accion" onClick={() => { setNueva(!nueva); setAjuste(false) }}><Plus size={14} aria-hidden />Nueva cartera</button>
        </div>
      )}
      {nueva && <NuevaCartera ocupado={ocupado} areaGeneral={d.ajuste.area_general} alCancelar={() => setNueva(false)}
        alCrear={async (datos) => { if (await hacer(async (h) => { h.push(await guardarCartera(cuenta, null, datos)) })) setNueva(false) }} />}
      {ajuste && <ClientesNuevos d={d} ocupado={ocupado} alCancelar={() => setAjuste(false)}
        alGuardar={async (datos) => { if (await hacer(async (h) => { h.push(await guardarAjusteCarteras(cuenta, datos)) })) setAjuste(false) }} />}

      {d.carteras.length === 0 && !nueva && (
        <Vacio icono={Briefcase} titulo="Aún no hay carteras">
          Una cartera es un grupo de clientes con un titular. Si cambia el titular, pasan todos de una vez.
          {puede && <button className="eq-boton eq-boton-accion" onClick={() => setNueva(true)}><Plus size={14} aria-hidden />Nueva cartera</button>}
        </Vacio>
      )}

      {areas.map(({ area, carteras, sinCartera }) => {
        const t = totalesDeArea(carteras)
        return (
          <section key={area} className="eq-ct-area" aria-label={`Carteras de ${NOMBRE_AREA_CARTERA[area]}`}>
            <header className="eq-ct-cab">
              <h2 className="eq-bloque-titulo">{NOMBRE_AREA_CARTERA[area]} <span className="eq-num">{carteras.length}</span></h2>
              <p className="eq-ct-cuadre">{cuadre(d.activos, carteras, sinCartera)}</p>
              {sinCartera > 0 && (
                <button className="eq-boton eq-boton-chico" onClick={() => setAbierto({ sin: area })}>Ver sin cartera ({miles(sinCartera)})</button>
              )}
            </header>
            <ul className="eq-ct-rejilla">
              {carteras.map((c) => (
                <TarjetaCartera key={c.id} cuenta={cuenta} c={c} equipo={equipo} puede={puede} ocupado={ocupado} areaGeneral={d.ajuste.area_general}
                  abierta={elegida?.id === c.id} alAbrir={() => setAbierto(elegida?.id === c.id ? null : { cartera: c.id })} hacer={hacer} />
              ))}
            </ul>
            <p className="eq-ct-total"><b>Total {NOMBRE_AREA_CARTERA[area].toLocaleLowerCase('es-ES')}</b>
              <span>{cuantos(t.clientes, 'cliente activo', 'clientes activos')}</span>
              <span>{cuantos(t.sociedades, 'sociedad', 'sociedades')}</span>
              <span>{euros(t.cobro)} al mes</span></p>
            {elegida?.area === area && (
              <ClientesDeCartera key={elegida.id} cuenta={cuenta} c={elegida} otras={carteras.filter((x) => x.id !== elegida.id)} puede={puede}
                ocupado={ocupado} hacer={hacer} alCerrar={() => setAbierto(null)} />
            )}
            {abierto && 'sin' in abierto && abierto.sin === area && (
              <SinCartera cuenta={cuenta} area={area} carteras={carteras} puede={puede} ocupado={ocupado} hacer={hacer} alCerrar={() => setAbierto(null)} />
            )}
          </section>
        )
      })}
    </div>
  )
}

function TarjetaCartera({ cuenta, c, equipo, puede, ocupado, areaGeneral, abierta, alAbrir, hacer }: {
  cuenta: string; c: Cartera; equipo: readonly PersonaEquipo[]; puede: boolean; ocupado: boolean; areaGeneral: AreaCartera
  abierta: boolean; alAbrir: () => void; hacer: Hacer
}) {
  const [modo, setModo] = useState<'titular' | 'editar' | null>(null)
  const persona = equipo.find((p) => !!c.titular && p.persona_id === c.titular.persona_id) ?? null
  const suplente = c.suplente
  const sinNada = c.clientes === 0 && c.no_activos === 0
  return (
    <li className={`crm-tarjeta eq-ct-tarjeta${abierta ? ' eq-ct-abierta' : ''}`} aria-label={`Cartera ${c.nombre}`}>
      <header className="eq-ct-nombre">
        <h3>{c.nombre}</h3>
        {puede && (
          <span>
            <button className="eq-panel-cerrar-chico" aria-label={`Renombrar ${c.nombre}`} onClick={() => setModo(modo === 'editar' ? null : 'editar')}><Pencil size={13} /></button>
            <button className="eq-panel-cerrar-chico" aria-label={`Quitar ${c.nombre}`} disabled={ocupado}
              title={sinNada ? 'Quitar la cartera' : 'Solo se quita vacía: mueve antes sus clientes'}
              onClick={() => void hacer(async (h) => { h.push(await borrarCartera(cuenta, c.id)) })}><Trash2 size={13} /></button>
          </span>
        )}
      </header>
      <div className="eq-ct-titular">
        {c.titular
          ? <><Cara persona={persona} nombre={c.titular.nombre} tam={32} titulo={false} /><span><b>{c.titular.nombre ?? 'Sin nombre'}</b>
              <small>{suplente ? `Suplente: ${suplente.nombre ?? 'Sin nombre'}` : 'Sin suplente'}</small></span></>
          : <span><b>Sin titular</b><small>Sus clientes siguen con quien estaban</small></span>}
      </div>
      <dl className="eq-ct-cifras">
        <div><dt>Clientes</dt><dd>{miles(c.clientes)}</dd></div>
        <div><dt>Sociedades</dt><dd>{miles(c.sociedades)}</dd></div>
        <div><dt>Cobro al mes</dt><dd>{euros(c.cobro_mes)}</dd></div>
      </dl>
      <div className="eq-ct-chips">
        {c.titular && !c.titular.con_usuario && <Chip tono="ambar">A la espera: sin usuario en Sumied</Chip>}
        {c.excepciones > 0 && <Chip tono="violeta">{miles(c.excepciones)} con otra persona</Chip>}
        {c.no_activos > 0 && <Chip tono="gris">+{miles(c.no_activos)} que ya no {c.no_activos === 1 ? 'es activo' : 'son activos'}</Chip>}
      </div>
      <div className="eq-ct-botones">
        <button className="eq-boton eq-boton-chico" aria-expanded={abierta} onClick={alAbrir}><Users size={13} aria-hidden />Clientes</button>
        {puede && <button className="eq-boton eq-boton-chico" aria-expanded={modo === 'titular'} onClick={() => setModo(modo === 'titular' ? null : 'titular')}><ArrowRightLeft size={13} aria-hidden />Cambiar titular</button>}
      </div>
      {modo === 'editar' && <Editar c={c} areaGeneral={areaGeneral} ocupado={ocupado} alCancelar={() => setModo(null)}
        alGuardar={async (datos) => { if (await hacer(async (h) => { h.push(await guardarCartera(cuenta, c.id, datos)) })) setModo(null) }} />}
      {modo === 'titular' && <CambiarTitular cuenta={cuenta} c={c} areaGeneral={areaGeneral} ocupado={ocupado} alCancelar={() => setModo(null)}
        alConfirmar={async (persona, excepciones, avisar) => { if (await hacer(async (h) => { h.push(await ponerTitular(cuenta, c.id, persona, excepciones, avisar)) })) setModo(null) }} />}
    </li>
  )
}

function CambiarTitular({ cuenta, c, areaGeneral, ocupado, alCancelar, alConfirmar }: {
  cuenta: string; c: Cartera; areaGeneral: AreaCartera; ocupado: boolean; alCancelar: () => void
  alConfirmar: (persona: string | null, excepciones: boolean, avisar: boolean) => Promise<void>
}) {
  const [elegida, setElegida] = useState('')
  const [tambien, setTambien] = useState(false)
  const [avisar, setAvisar] = useState(false)
  const areas = areasDeCartera(c, areaGeneral)
  const gente = useQuery({ queryKey: ['crm', cuenta, 'carteras', 'gente'], staleTime: 60_000, queryFn: () => leerOrganigrama(cuenta) })
  const datos = useQuery({
    queryKey: ['crm', cuenta, 'carteras', 'previa', c.id, areas.join(',')], staleTime: 0,
    queryFn: async () => {
      const parties = (await leerClientesCartera(cuenta, c.id, null)).map((x) => x.party_id)
      return { parties, aMano: parties.length ? await leerAMano(cuenta, parties, areas) : [] }
    },
  })
  const personas: PersonaOrg[] = [...(gente.data?.personas ?? [])].sort((a, b) => (a.nombre ?? '').localeCompare(b.nombre ?? '', 'es'))
  const nueva = personas.find((p) => p.id === elegida) ?? null
  const quitar = elegida === '-'
  const nuevoUsuario = nueva?.con_usuario ? nueva.user_id : null
  const previa = datos.data && nueva ? previaDeTitular(datos.data.parties, areas, datos.data.aMano, { personaId: nueva.id, userId: nuevoUsuario }, tambien) : null
  const conOtra = datos.data && nueva ? previaDeTitular(datos.data.parties, areas, datos.data.aMano, { personaId: nueva.id, userId: nuevoUsuario }, false) : null
  const nOtra = conOtra ? conOtra.excepciones + conOtra.enParte : 0
  // Solo con sus clientes recién leídos: mientras se releen, o si falla, no se confirma con la cifra de antes.
  const alDia = !datos.isFetching && !datos.isError
  const frase = !alDia ? null : quitar && datos.data
    ? fraseTitular(c.nombre, c.titular?.nombre ?? null, null, { clientes: datos.data.parties.length, excepciones: 0, enParte: 0 })
    : previa && nueva
      ? fraseTitular(c.nombre, c.titular?.nombre ?? null, { nombre: nueva.nombre ?? 'la persona elegida', conUsuario: nueva.con_usuario }, previa)
      : null
  return (
    <form className="eq-ct-form" onSubmit={(e) => { e.preventDefault(); if (frase) void alConfirmar(quitar ? null : elegida, tambien, avisar && !!nueva?.con_usuario) }}>
      <label className="eq-campo"><span>Nuevo titular de {c.nombre}</span>
        <select className="eq-select" value={elegida} disabled={ocupado || gente.isLoading} onChange={(e) => { setElegida(e.target.value); setTambien(false); setAvisar(false) }}>
          <option value="">{gente.isLoading ? 'Cargando…' : 'Elige persona'}</option>
          {personas.filter((p) => p.id !== c.titular?.persona_id).map((p) => <option key={p.id} value={p.id}>{p.nombre ?? 'Sin nombre'}{p.con_usuario ? '' : ' (sin usuario)'}</option>)}
          {c.titular && <option value="-">Dejar sin titular</option>}
        </select></label>
      {gente.isError && <p className="eq-error" role="alert">No se ha podido leer el equipo: {(gente.error as Error).message}</p>}
      {datos.isError && <p className="eq-error" role="alert">No se han podido leer sus clientes: {(datos.error as Error).message}</p>}
      {elegida && !frase && !datos.isError && <p className="eq-nota">Contando sus clientes…</p>}
      {frase && <p className="eq-ct-previa">{frase}</p>}
      {nOtra > 0 && <label className="eq-ct-marca"><input type="checkbox" checked={tambien} onChange={(e) => setTambien(e.target.checked)} />Cambiar también {nOtra === 1 ? 'ese 1' : `esos ${miles(nOtra)}`}</label>}
      {nueva?.con_usuario && <label className="eq-ct-marca"><input type="checkbox" checked={avisar} onChange={(e) => setAvisar(e.target.checked)} />Avisar a {nueva.nombre}</label>}
      <div className="eq-ct-botones">
        <button type="button" className="eq-boton eq-boton-chico" onClick={alCancelar}>Cancelar</button>
        <button type="submit" className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado || !frase}>{ocupado ? 'Cambiando…' : 'Cambiar titular'}</button>
      </div>
    </form>
  )
}

function Editar({ c, areaGeneral, ocupado, alCancelar, alGuardar }: {
  c: Cartera; areaGeneral: AreaCartera; ocupado: boolean; alCancelar: () => void
  alGuardar: (d: { nombre: string; lleva_general: boolean }) => Promise<void>
}) {
  const [nombre, setNombre] = useState(c.nombre)
  const [general, setGeneral] = useState(c.lleva_general)
  return (
    <form className="eq-ct-form" onSubmit={(e) => { e.preventDefault(); void alGuardar({ nombre: nombre.trim(), lleva_general: general }) }}>
      <label className="eq-campo"><span>Nombre de la cartera</span><input autoFocus value={nombre} maxLength={40} onChange={(e) => setNombre(e.target.value)} /></label>
      {c.area === areaGeneral && <label className="eq-ct-marca"><input type="checkbox" checked={general} onChange={(e) => setGeneral(e.target.checked)} />Su titular es también el responsable general</label>}
      <div className="eq-ct-botones">
        <button type="button" className="eq-boton eq-boton-chico" onClick={alCancelar}>Cancelar</button>
        <button type="submit" className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado || !nombre.trim()}>Guardar</button>
      </div>
    </form>
  )
}

function NuevaCartera({ ocupado, areaGeneral, alCancelar, alCrear }: {
  ocupado: boolean; areaGeneral: AreaCartera; alCancelar: () => void
  alCrear: (d: { nombre: string; area: AreaCartera; lleva_general: boolean }) => Promise<void>
}) {
  const [nombre, setNombre] = useState('')
  const [area, setArea] = useState<AreaCartera>(areaGeneral)
  const [general, setGeneral] = useState(true)
  return (
    <form className="crm-tarjeta eq-ct-form eq-ct-suelto" aria-label="Nueva cartera" onSubmit={(e) => { e.preventDefault(); void alCrear({ nombre: nombre.trim(), area, lleva_general: general }) }}>
      <label className="eq-campo"><span>Nombre</span><input autoFocus aria-label="Nombre de la cartera nueva" value={nombre} maxLength={40} placeholder="Por ejemplo: Olivo" onChange={(e) => setNombre(e.target.value)} /></label>
      <label className="eq-campo"><span>Área</span>
        <select className="eq-select" aria-label="Área de la cartera nueva" value={area} onChange={(e) => setArea(e.target.value as AreaCartera)}>
          {AREAS_CARTERA.map((a) => <option key={a} value={a}>{NOMBRE_AREA_CARTERA[a]}</option>)}
        </select></label>
      {area === areaGeneral && <label className="eq-ct-marca"><input type="checkbox" checked={general} onChange={(e) => setGeneral(e.target.checked)} />Su titular es también el responsable general</label>}
      <div className="eq-ct-botones">
        <button type="button" className="eq-boton eq-boton-chico" onClick={alCancelar}>Cancelar</button>
        <button type="submit" className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado || !nombre.trim()}>Crear cartera</button>
      </div>
    </form>
  )
}

function ClientesNuevos({ d, ocupado, alCancelar, alGuardar }: {
  d: Carteras; ocupado: boolean; alCancelar: () => void; alGuardar: (x: { sociedades_a: string; resto_a: RestoA }) => Promise<void>
}) {
  const [sociedades, setSociedades] = useState(d.ajuste.sociedades_a ?? '')
  const [resto, setResto] = useState<RestoA>(d.ajuste.resto_a)
  return (
    <form className="crm-tarjeta eq-ct-form eq-ct-suelto" aria-label="Clientes nuevos" onSubmit={(e) => { e.preventDefault(); void alGuardar({ sociedades_a: sociedades, resto_a: resto }) }}>
      <p className="eq-nota">A un cliente sin cartera no se le asigna solo: se le sugiere una y alguien pulsa. Si ya lo lleva el titular de una cartera, se sugiere esa.</p>
      <label className="eq-campo"><span>Las sociedades, a</span>
        <select className="eq-select" value={sociedades} onChange={(e) => setSociedades(e.target.value)}>
          <option value="">La misma regla que el resto</option>
          {d.carteras.map((c) => <option key={c.id} value={c.id}>{c.nombre} ({NOMBRE_AREA_CARTERA[c.area]})</option>)}
        </select></label>
      <label className="eq-campo"><span>El resto, a la cartera con</span>
        <select className="eq-select" value={resto} onChange={(e) => setResto(e.target.value as RestoA)}>
          <option value="menos_clientes">Menos clientes</option>
          <option value="menos_cobro">Menos cobro</option>
          <option value="nadie">No sugerir ninguna</option>
        </select></label>
      <div className="eq-ct-botones">
        <button type="button" className="eq-boton eq-boton-chico" onClick={alCancelar}>Cancelar</button>
        <button type="submit" className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado}>Guardar</button>
      </div>
    </form>
  )
}

function ClientesDeCartera({ cuenta, c, otras, puede, ocupado, hacer, alCerrar }: {
  cuenta: string; c: Cartera; otras: readonly Cartera[]; puede: boolean; ocupado: boolean; hacer: Hacer; alCerrar: () => void
}) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'carteras', 'clientes', c.id], staleTime: 30_000, queryFn: () => leerClientesCartera(cuenta, c.id, null) })
  const [texto, setTexto] = useState('')
  const [elegidos, setElegidos] = useState<ReadonlySet<string>>(new Set())
  const lista = buscarClientes(q.data ?? [], texto)
  const marcados = (q.data ?? []).filter((x) => elegidos.has(x.party_id)).map((x) => x.party_id)
  const marcar = (id: string, si: boolean) => setElegidos((s) => { const n = new Set(s); if (si) n.add(id); else n.delete(id); return n })
  return (
    <section className="crm-tarjeta eq-ct-lista" aria-label={`Clientes de ${c.nombre}`}>
      <header className="eq-ct-lista-cab">
        <h3>Clientes de {c.nombre}</h3>
        <label className="eq-buscar"><Search size={14} aria-hidden /><input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Buscar por nombre o NIF" aria-label={`Buscar en ${c.nombre}`} /></label>
        <button className="eq-panel-cerrar-chico" aria-label="Cerrar la lista" onClick={alCerrar}><X size={15} /></button>
      </header>
      {puede && marcados.length > 0 && (
        <div className="eq-ct-mover">
          <span>{cuantos(marcados.length, 'elegido', 'elegidos')}</span>
          <select className="eq-select" aria-label="Mover a…" value="" disabled={ocupado} onChange={async (e) => {
            const v = e.target.value
            if (v && await hacer(async (h) => { h.push(await moverClientes(cuenta, marcados, c.area, v === '-' ? null : v)) })) setElegidos(new Set())
          }}>
            <option value="">Mover a…</option>
            {otras.map((o) => <option key={o.id} value={o.id}>{o.nombre}</option>)}
            <option value="-">Sacar de la cartera</option>
          </select>
        </div>
      )}
      {q.isLoading && <p className="eq-nota">Cargando los clientes…</p>}
      {q.isError && <p className="eq-error" role="alert">No se han podido leer: {(q.error as Error).message}</p>}
      {!q.isLoading && !q.isError && lista.length === 0 && <p className="eq-nota">{texto ? `Nadie encaja con «${texto}».` : 'Todavía no tiene clientes.'}</p>}
      <ul className="eq-ct-filas">
        {lista.map((x) => (
          <li key={x.party_id}>
            <label>
              {puede && <input type="checkbox" checked={elegidos.has(x.party_id)} onChange={(e) => marcar(x.party_id, e.target.checked)} />}
              <span className="eq-ct-cliente"><b>{x.nombre ?? 'Sin nombre'}</b><small>{[x.nif, x.sociedad ? 'Sociedad' : null].filter(Boolean).join(' · ')}</small></span>
            </label>
            <span className="eq-ct-chips">
              {x.estado !== 'activo' && <Chip tono="gris">No activo</Chip>}
              {x.otra_persona && <Chip tono="violeta">Con otra persona</Chip>}
              {x.a_la_espera && <Chip tono="ambar">A la espera</Chip>}
              <span className="eq-ct-importe">{x.cobro_mes != null ? euros(x.cobro_mes) : ''}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

function SinCartera({ cuenta, area, carteras, puede, ocupado, hacer, alCerrar }: {
  cuenta: string; area: AreaCartera; carteras: readonly Cartera[]; puede: boolean; ocupado: boolean; hacer: Hacer; alCerrar: () => void
}) {
  const q = useQuery({ queryKey: ['crm', cuenta, 'carteras', 'sin', area], staleTime: 30_000, queryFn: () => leerClientesCartera(cuenta, null, area) })
  const lista = q.data ?? []
  const nombre = (id: string) => carteras.find((c) => c.id === id)?.nombre ?? 'la cartera'
  const grupos = porSugerida(lista)
  const conSugerida = grupos.reduce((s, g) => s + g.parties.length, 0)
  const poner = (grupo: { cartera: string; parties: string[] }[]) => hacer(async (h) => {
    for (const g of grupo) h.push(await moverClientes(cuenta, g.parties, area, g.cartera))
  })
  return (
    <section className="crm-tarjeta eq-ct-lista" aria-label={`Sin cartera de ${NOMBRE_AREA_CARTERA[area]}`}>
      <header className="eq-ct-lista-cab">
        <h3>Sin cartera de {NOMBRE_AREA_CARTERA[area].toLocaleLowerCase('es-ES')}</h3>
        {puede && conSugerida > 1 && <button className="eq-boton eq-boton-chico eq-boton-accion" disabled={ocupado} onClick={() => void poner(grupos)}>Poner los {miles(conSugerida)}</button>}
        <button className="eq-panel-cerrar-chico" aria-label="Cerrar la lista" onClick={alCerrar}><X size={15} /></button>
      </header>
      {q.isLoading && <p className="eq-nota">Cargando los clientes…</p>}
      {q.isError && <p className="eq-error" role="alert">No se han podido leer: {(q.error as Error).message}</p>}
      {!q.isLoading && !q.isError && lista.length === 0 && <p className="eq-nota">Todos tienen cartera.</p>}
      <ul className="eq-ct-filas">
        {lista.map((x) => (
          <li key={x.party_id}>
            <span className="eq-ct-cliente"><b>{x.nombre ?? 'Sin nombre'}</b>
              <small>{[x.nif, x.porque].filter(Boolean).join(' · ')}</small></span>
            {puede && (
              <span className="eq-ct-chips">
                {x.sugerida && <button className="eq-boton eq-boton-chico" disabled={ocupado} onClick={() => void poner([{ cartera: x.sugerida!, parties: [x.party_id] }])}>Poner en {nombre(x.sugerida)}</button>}
                <select className="eq-select" aria-label={`Poner ${x.nombre ?? 'el cliente'} en otra cartera`} value="" disabled={ocupado}
                  onChange={(e) => { if (e.target.value) void poner([{ cartera: e.target.value, parties: [x.party_id] }]) }}>
                  <option value="">{x.sugerida ? 'Otra…' : 'Poner en…'}</option>
                  {carteras.map((c) => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                </select>
              </span>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}
