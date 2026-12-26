// FD2 · «Datos» a la maqueta: los grupos APILADOS a todo el ancho, con sus campos en DOS columnas; se cambia PULSANDO el dato (Enter guarda,
// Esc cancela; el lápiz solo al pasar), lo guardado sale en el aviso flotante con «antes → después» y «Deshacer», y cada dato tiene su historial.
// CRM28 · Ficha de gestoría F2 · Sección «Datos»: una sola página con los datos del cliente por sección (Empresa, Fiscal, Contacto,
// Cobro y banco, Socios, Laboral, Alta y origen y Otros datos), cada dato con su marca de origen, «＋ n vacíos» y editar en el
// sitio lo que es de Sumied. Los campos del sector (CRM26) salen DENTRO de su sección, ya no en un panel aparte. Lo delicado
// (IBAN, DNI…) sale tapado y se enseña con «ver», que queda apuntado. Lo de Bitrix24 se lee aquí y se cambia allí.
import { telefonoBonito, telefonoParaLlamar } from '@/modules/conta/crm/modelo'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronDown, Eye, EyeOff, Lock, MoreHorizontal, Pencil, Plus, X } from 'lucide-react'
import { datosClave } from '@/modules/conta/crm/clientes/ficha/modelo'
import { guardarDatoFiscal, leerEmpresaDeCliente } from '@/modules/conta/crm/clientes/ficha/api'
import { filasVisibles, ORIGENES, seccionesDatos, type FilaDato, type SeccionDatos } from '@/modules/conta/crm/clientes/ficha/modeloDatos'
import { guardarCampo, guardarDato, leerCampos, leerDatos, verDatoDelicado } from '@/modules/conta/crm/clientes/campos/api'
import { EditorValor } from '@/modules/conta/crm/clientes/campos/EditorValor'
import { SECCIONES_DATOS, TIPOS, valorParaEditar, verValor, type TipoCampo } from '@/modules/conta/crm/clientes/campos/modelo'
import { leerCambios, type CambioDato } from '@/modules/conta/crm/clientes/ficha/historialCampo'
import { useAviso, VacioConAccion } from '@/modules/conta/crm/clientes/ficha/piezas'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/campos/campos.css'

interface Direccion { calle: string; cp: string; ciudad: string; provincia: string }
const TIPO_INPUT: Record<string, string> = { telefono: 'tel', correo: 'email' }
const MS_VISIBLE = 30_000
const MS_BORDE_ROJO = 1_600
const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const cuando = (iso: string) => new Date(iso).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function SeccionDatos({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId } = ctx
  const avisar = useAviso()
  const cfg = useQuery({ queryKey: ['crm', cuenta, 'campos'], staleTime: 300_000, queryFn: () => leerCampos(cuenta) })
  const dat = useQuery({ queryKey: ['crm', cuenta, 'campos', partyId], staleTime: 60_000, queryFn: () => leerDatos(cuenta, partyId) })
  const emp = useQuery({ queryKey: ['crm', cuenta, 'ficha-empresa', partyId], staleTime: 300_000, queryFn: () => leerEmpresaDeCliente(cuenta, partyId) })
  const [verVacios, setVerVacios] = useState(false)
  const [vaciosAbiertos, setVaciosAbiertos] = useState<Set<string>>(new Set())
  const [cerradas, setCerradas] = useState<Set<string>>(new Set())
  const [editando, setEditando] = useState<string | null>(null)
  const [borrador, setBorrador] = useState<string | string[]>('')
  const [dir, setDir] = useState<Direccion>({ calle: '', cp: '', ciudad: '', provincia: '' })
  const [mal, setMal] = useState<string | null>(null)
  const [historial, setHistorial] = useState<{ id: string; cambios: CambioDato[] | null; error?: string } | null>(null)
  const timers = useRef<number[]>([])
  useEffect(() => () => timers.current.forEach((t) => window.clearTimeout(t)), [])
  const [guardando, setGuardando] = useState(false)
  const [vistos, setVistos] = useState<Record<string, unknown>>({})
  const [nuevo, setNuevo] = useState<{ nombre: string; tipo: TipoCampo; seccion: string; opciones: string; sensible: boolean } | null>(null)

  const clave = datosClave(ctx.datos.party, ctx.datos.fuentes)
  const f = ctx.fiscal
  const nif = ctx.datos.party?.tax_id?.trim() || clave.nif
  const secciones = seccionesDatos({
    nombre: ctx.nombre, nif, fiscal: f, telefonosBitrix: clave.telefonos, correosBitrix: clave.correos,
    campos: cfg.data?.campos ?? [], valores: dat.data?.datos ?? {}, tapados: dat.data?.tapados ?? [],
  })
  const administra = cfg.data?.administra ?? false
  const puedeVer = dat.data?.puede_ver ?? false
  const empresa = emp.data ?? null

  const editable = (fila: FilaDato) => !!fila.edicion && (fila.edicion.tipo === 'campo' ? !fila.delicado || fila.id.replace('campo:', '') in vistos : !!empresa)

  const direccionActual = (): Direccion => ({ calle: f?.fiscal_street ?? '', cp: f?.fiscal_postal_code ?? '', ciudad: f?.fiscal_city ?? '', provincia: f?.fiscal_province ?? '' })
  const textoDireccion = (d: Direccion) => [d.calle, [d.cp, d.ciudad].filter(Boolean).join(' '), d.provincia].filter((x) => x.trim()).join(', ') || '—'
  const empezar = (fila: FilaDato) => {
    setEditando(fila.id); setHistorial(null)
    const e = fila.edicion
    if (e?.tipo === 'campo') setBorrador(valorParaEditar(e.campo, e.campo.clave in vistos ? vistos[e.campo.clave] : dat.data?.datos[e.campo.clave]))
    else if (e?.tipo === 'direccion') setDir(direccionActual())
    else setBorrador(fila.valor ?? '')
  }
  const refrescar = async () => {
    await Promise.all([
      ctx.qc.invalidateQueries({ queryKey: ['crm', cuenta, 'campos', partyId] }),
      ctx.qc.invalidateQueries({ queryKey: ['crm', cuenta, 'ficha-fiscal', partyId] }),
    ])
    await ctx.recargar()
  }
  const fallo = (id: string, texto: string) => {
    setMal(id); avisar(texto, { mal: true })
    timers.current.push(window.setTimeout(() => setMal((x) => (x === id ? null : x)), MS_BORDE_ROJO))
  }
  /** Guarda lo escrito (o `valor`, para el desplegable y el sí/no, que guardan al elegir) y lo cuenta en el aviso con «antes → después» y «Deshacer». */
  const guardar = async (fila: FilaDato, valor: string | string[] = borrador) => {
    const e = fila.edicion
    if (!e || guardando) return
    setGuardando(true)
    try {
      let texto: string
      let deshacer: (() => Promise<string>) | undefined
      if (e.tipo === 'campo') {
        const c = e.campo
        const antesRaw = c.clave in vistos ? vistos[c.clave] : dat.data?.datos[c.clave]
        if (igual(valorParaEditar(c, antesRaw), valor)) { setEditando(null); return }
        const v = await guardarDato(cuenta, partyId, c.clave, valor)
        setVistos((x) => { const y = { ...x }; delete y[c.clave]; return y })
        if (c.sensible) texto = `Guardado: ${c.nombre} (dato delicado: el valor no se muestra)`
        else {
          const antesTxt = verValor(c, antesRaw) ?? '—'
          texto = `Guardado: ${c.nombre} «${antesTxt}» → «${verValor(c, v) ?? '—'}»`
          deshacer = async () => { await guardarDato(cuenta, partyId, c.clave, valorParaEditar(c, antesRaw)); await refrescar(); return `Deshecho: ${c.nombre} vuelve a «${antesTxt}»` }
        }
      } else if (e.tipo === 'fiscal') {
        const antes = fila.valor ?? ''
        const despues = String(valor).trim()
        if (antes === despues) { setEditando(null); return }
        await guardarDatoFiscal(empresa!, partyId, e.campo, despues)
        texto = `Guardado: ${fila.nombre} «${antes || '—'}» → «${despues || '—'}»`
        deshacer = async () => { await guardarDatoFiscal(empresa!, partyId, e.campo, antes); await refrescar(); return `Deshecho: ${fila.nombre} vuelve a «${antes || '—'}»` }
      } else {
        const antes = direccionActual()
        const cambia = (['calle', 'cp', 'ciudad', 'provincia'] as const).filter((k) => dir[k].trim() !== antes[k].trim())
        if (!cambia.length) { setEditando(null); return }
        for (const k of cambia) await guardarDatoFiscal(empresa!, partyId, k, dir[k])
        texto = `Guardado: ${fila.nombre} «${textoDireccion(antes)}» → «${textoDireccion(dir)}»`
        deshacer = async () => { for (const k of cambia) await guardarDatoFiscal(empresa!, partyId, k, antes[k]); await refrescar(); return `Deshecho: ${fila.nombre} vuelve a «${textoDireccion(antes)}»` }
      }
      setEditando(null)
      avisar(texto, deshacer ? { deshacer } : undefined)
      await refrescar()
    } catch (err) {
      fallo(fila.id, `No se ha guardado ${fila.nombre}: ${(err as Error).message}. Tu texto sigue en el campo`)
    } finally {
      setGuardando(false)
    }
  }
  /** Sí/no: conmutador inmediato, sin Enter. */
  const alternar = (fila: FilaDato) => {
    const e = fila.edicion
    if (e?.tipo !== 'campo') return
    const ahora = valorParaEditar(e.campo, dat.data?.datos[e.campo.clave])
    void guardar(fila, ahora === 'si' ? 'no' : 'si')
  }
  const teclas = (fila: FilaDato, tabGuarda: boolean) => (ev: KeyboardEvent) => {
    if (ev.key === 'Escape') { ev.preventDefault(); setEditando(null) }
    else if (!ev.shiftKey && (ev.key === 'Enter' || (ev.key === 'Tab' && tabGuarda))) {
      if (ev.key === 'Enter') ev.preventDefault()
      void guardar(fila)
    }
  }
  const ver = async (fila: FilaDato) => {
    if (!fila.delicado) return
    const k = fila.delicado.clave
    try {
      const v = await verDatoDelicado(cuenta, partyId, k)
      setVistos((x) => ({ ...x, [k]: v }))
      avisar(`${fila.nombre} visible 30 s. Queda apuntado que lo has visto`)
      timers.current.push(window.setTimeout(() => setVistos((x) => { const y = { ...x }; delete y[k]; return y }), MS_VISIBLE))
    } catch (err) {
      avisar(`No se puede ver ${fila.nombre}: ${(err as Error).message}`, { mal: true })
    }
  }
  const verCambios = async (fila: FilaDato) => {
    if (historial?.id === fila.id) { setHistorial(null); return }
    setHistorial({ id: fila.id, cambios: null })
    try { setHistorial({ id: fila.id, cambios: await leerCambios(cuenta, partyId, fila) }) } catch (err) { setHistorial({ id: fila.id, cambios: [], error: (err as Error).message }) }
  }
  const crearCampo = async () => {
    if (!nuevo) return
    setGuardando(true)
    try {
      await guardarCampo(cuenta, {
        id: null, nombre: nuevo.nombre.trim(), tipo: nuevo.tipo, seccion: nuevo.seccion, sensible: nuevo.sensible,
        opciones: nuevo.opciones.split('\n').map((x) => x.trim()).filter(Boolean),
      })
      const donde = SECCIONES_DATOS.find((s) => s.id === nuevo.seccion)?.titulo ?? nuevo.seccion
      avisar(`Campo «${nuevo.nombre.trim()}» creado en «${donde}»: ya sale en la ficha de todos los clientes.`)
      setNuevo(null)
      await ctx.qc.invalidateQueries({ queryKey: ['crm', cuenta, 'campos'] })
    } catch (err) {
      avisar(`No se ha creado el campo: ${(err as Error).message}`, { mal: true })
    } finally {
      setGuardando(false)
    }
  }

  const valorDe = (fila: FilaDato) => {
    if (fila.delicado) {
      const k = fila.delicado.clave
      if (k in vistos) {
        return (
          <span className="fc-delicado">
            <span className="cp-valor">{verValor(fila.delicado.campo, vistos[k]) ?? '—'}</span>
            <button type="button" className="fc-ver" onClick={() => setVistos((x) => { const y = { ...x }; delete y[k]; return y })}><EyeOff size={12} aria-hidden /> ocultar</button>
          </span>
        )
      }
      return puedeVer
        ? <span className="fc-delicado" aria-label="Dato delicado tapado">•••• <button type="button" className="fc-ver" onClick={() => void ver(fila)} aria-label={`Ver ${fila.nombre}`}><Eye size={12} aria-hidden /> ver</button></span>
        : <span className="fc-tenue"><Lock size={11} aria-hidden /> Solo lo ve el administrador</span>
    }
    if (fila.valor === null) return <span className="fc-tenue">{editable(fila) ? 'Añadir' : '—'}</span>
    const a = fila.enlace === 'tel' ? telefonoParaLlamar(fila.valor) : fila.enlace === 'mail' ? `mailto:${fila.valor}` : null
    return a && !editable(fila) ? <a href={a}>{fila.enlace === 'tel' ? telefonoBonito(fila.valor) : fila.valor}</a> : <span className="cp-valor">{fila.enlace === 'tel' ? telefonoBonito(fila.valor) : fila.valor}</span>
  }

  const editor = (fila: FilaDato) => {
    const e = fila.edicion
    if (!e) return null
    const simple = e.tipo === 'fiscal' || (e.tipo === 'campo' && !['lista', 'lista_multiple', 'si_no'].includes(e.campo.tipo))
    const conBotones = e.tipo === 'direccion' || (e.tipo === 'campo' && e.campo.tipo === 'lista_multiple')
    const clase = mal === fila.id ? ' fc-esc-mal' : ''
    return (
      <div className={`cp-editar fc-edicion${clase}`} onKeyDown={teclas(fila, simple)}>
        {e.tipo === 'campo' && (e.campo.tipo === 'lista'
          ? <select className="fc-esc-campo" autoFocus value={borrador as string} aria-label={e.campo.nombre} onChange={(x) => { setBorrador(x.target.value); void guardar(fila, x.target.value) }}>
              <option value="">Sin elegir</option>
              {e.campo.opciones.map((o) => <option key={o.clave} value={o.clave}>{o.nombre}</option>)}
            </select>
          : <span className="fc-foco"><EditorValor campo={e.campo} valor={borrador} onChange={setBorrador} /></span>)}
        {e.tipo === 'fiscal' && (
          <input className="fc-esc-campo" autoFocus type={TIPO_INPUT[e.campo] ?? 'text'} value={borrador as string} aria-label={fila.nombre} onChange={(x) => setBorrador(x.target.value)} />
        )}
        {e.tipo === 'direccion' && (
          <div className="fc-dir">
            {([['calle', 'Calle y número'], ['cp', 'Código postal'], ['ciudad', 'Ciudad'], ['provincia', 'Provincia']] as const).map(([k, et], i) => (
              <input key={k} className="fc-esc-campo" autoFocus={i === 0} value={dir[k]} aria-label={et} placeholder={et} onChange={(x) => setDir({ ...dir, [k]: x.target.value })} />
            ))}
          </div>
        )}
        {(conBotones || !simple) && (
          <span className="cp-botones">
            {conBotones && <button type="button" className="eq-boton eq-boton-chico eq-boton-accion" disabled={guardando} onClick={() => void guardar(fila)}><Check size={13} aria-hidden /> Guardar</button>}
            <button type="button" className="eq-boton eq-boton-chico" disabled={guardando} onClick={() => setEditando(null)}><X size={13} aria-hidden /> Cancelar</button>
          </span>
        )}
      </div>
    )
  }

  const pintaFila = (fila: FilaDato) => {
    const puede = editable(fila)
    const sumied = fila.origen === 'sumied'
    const siNo = fila.edicion?.tipo === 'campo' && fila.edicion.campo.tipo === 'si_no'
    const titulo = !sumied ? `Viene de ${ORIGENES.find((o) => o.id === fila.origen)?.nombre}; se cambia allí` : puede ? 'Pulsa para cambiarlo' : undefined
    const celda = valorDe(fila)
    return (
      <div key={fila.id} className="fc-dato" data-origen={fila.origen} data-editando={editando === fila.id || undefined}>
        <span className="fc-dato-et">{fila.nombre}{fila.edicion?.tipo === 'campo' && fila.edicion.campo.sensible && <Lock size={11} aria-label="dato delicado" />}</span>
        {editando === fila.id
          ? <div className="fc-dato-valor">{editor(fila)}</div>
          : <span className="fc-dato-valor" title={titulo}>
              {puede && !fila.delicado
                ? <button type="button" className="fc-valor-btn" aria-label={`Cambiar ${fila.nombre}`} onClick={() => (siNo ? alternar(fila) : empezar(fila))}>{celda}</button>
                : celda}
            </span>}
        <span className="fc-dato-fin">
          <span className={`fc-origen fc-origen-${fila.origen}`} title={titulo}>{ORIGENES.find((o) => o.id === fila.origen)?.nombre}</span>
          {editando !== fila.id && puede && (
            <button type="button" className="cp-lapiz fc-lapiz" onClick={() => empezar(fila)} aria-label={`Lápiz: cambiar ${fila.nombre}`} title={`Cambiar ${fila.nombre}`}><Pencil size={12} aria-hidden /></button>
          )}
          {fila.edicion && (
            <button type="button" className="cp-lapiz fc-lapiz fc-mas-cambios" onClick={() => void verCambios(fila)} aria-expanded={historial?.id === fila.id} aria-label={`Más sobre ${fila.nombre}: ver cambios`} title="Ver cambios"><MoreHorizontal size={12} aria-hidden /></button>
          )}
        </span>
        {historial?.id === fila.id && (
          <div className="fc-historial" role="region" aria-label={`Cambios de ${fila.nombre}`}>
            {historial.cambios === null && <span className="fc-tenue">Leyendo los cambios…</span>}
            {historial.error && <span className="eq-error" role="alert">{historial.error}</span>}
            {historial.cambios?.length === 0 && !historial.error && <span className="fc-tenue">Sin cambios apuntados en este dato.</span>}
            {historial.cambios?.map((c) => (
              <span key={c.id} className="fc-cambio">
                <span className="fc-tenue">{cuando(c.cuando)}{c.quien ? ` · ${c.quien}` : ''}{c.desde ? ` · ${c.desde}` : ''}</span>
                {c.antes !== null || c.despues !== null ? <span>«{c.antes || '—'}» → «{c.despues || '—'}»</span> : null}
              </span>
            ))}
          </div>
        )}
      </div>
    )
  }

  const pintaSeccion = (s: SeccionDatos) => {
    const abierta = !cerradas.has(s.id)
    const conVacios = verVacios || vaciosAbiertos.has(s.id)
    const visibles = filasVisibles(s, conVacios)
    return (
      <section key={s.id} className="fc-dsec" id={`fc-datos-${s.id}`} aria-label={s.titulo}>
        <button type="button" className="fc-dsec-cab" aria-expanded={abierta}
          onClick={() => setCerradas((x) => { const y = new Set(x); if (y.has(s.id)) y.delete(s.id); else y.add(s.id); return y })}>
          {s.titulo}<ChevronDown size={14} aria-hidden className={abierta ? '' : 'fc-gira'} />
        </button>
        {abierta && (
          <div className="fc-dsec-campos">
            {visibles.map(pintaFila)}
            {!s.filas.length && (
              <div className="fc-dsec-vacio">
                <VacioConAccion texto="Sin datos todavía" accion={administra ? { etiqueta: 'Añadir campo', onClick: () => setNuevo({ nombre: '', tipo: 'texto', seccion: s.id, opciones: '', sensible: false }) } : undefined} />
              </div>
            )}
            {!conVacios && s.vacios > 0 && (
              <button type="button" className="fc-vacios" onClick={() => setVaciosAbiertos((x) => new Set(x).add(s.id))}>＋ {s.vacios} {s.vacios === 1 ? 'vacío' : 'vacíos'}</button>
            )}
          </div>
        )}
      </section>
    )
  }

  const listaTipo = nuevo && (nuevo.tipo === 'lista' || nuevo.tipo === 'lista_multiple')
  return (
    <div className="fc-datos" aria-label="Datos del cliente">
      <div className="fc-datos-barra">
        <p className="fc-leyenda">
          De dónde sale cada dato: {ORIGENES.map((o) => <span key={o.id} className={`fc-origen fc-origen-${o.id}`}>{o.nombre}</span>)}
          <span className="fc-tenue"> · lo de Bitrix24 se lee aquí y se cambia allí mientras convivan</span>
        </p>
        <span className="fc-datos-botones">
          <button type="button" className="eq-boton eq-boton-chico" onClick={() => { setVerVacios((x) => !x); setVaciosAbiertos(new Set()) }}>{verVacios ? 'Ocultar vacíos' : 'Mostrar vacíos'}</button>
          {administra && !nuevo && (
            <button type="button" className="eq-boton eq-boton-chico" onClick={() => setNuevo({ nombre: '', tipo: 'texto', seccion: '', opciones: '', sensible: false })}><Plus size={13} aria-hidden /> Añadir campo</button>
          )}
        </span>
      </div>
      {(cfg.isError || dat.isError) && <p className="eq-error" role="alert">{((cfg.error ?? dat.error) as Error).message}</p>}
      {nuevo && (
        <form className="rl-form cp-form fc-nuevo" aria-label="Campo nuevo" onSubmit={(e) => { e.preventDefault(); void crearCampo() }}>
          <div className="rl-fila">
            <label className="rl-campo">Nombre
              <input className="fc-esc-campo" value={nuevo.nombre} maxLength={60} autoFocus onChange={(e) => setNuevo({ ...nuevo, nombre: e.target.value })} placeholder="Ej.: Régimen de IVA" />
            </label>
            <label className="rl-campo">Tipo
              <select className="fc-esc-campo" value={nuevo.tipo} onChange={(e) => setNuevo({ ...nuevo, tipo: e.target.value as TipoCampo })}>
                {TIPOS.map((t) => <option key={t.tipo} value={t.tipo}>{t.nombre}</option>)}
              </select>
            </label>
            <label className="rl-campo">Sección
              <select className="fc-esc-campo" value={nuevo.seccion} required onChange={(e) => setNuevo({ ...nuevo, seccion: e.target.value })}>
                <option value="">Elige la sección…</option>
                {SECCIONES_DATOS.map((s) => <option key={s.id} value={s.id}>{s.titulo}</option>)}
              </select>
            </label>
          </div>
          {listaTipo && (
            <label className="rl-campo">Opciones, una por línea
              <textarea className="fc-esc-campo cp-area" rows={3} value={nuevo.opciones} onChange={(e) => setNuevo({ ...nuevo, opciones: e.target.value })} />
            </label>
          )}
          <label className="cp-marca"><input type="checkbox" checked={nuevo.sensible} onChange={(e) => setNuevo({ ...nuevo, sensible: e.target.checked })} />
            Dato delicado (IBAN, DNI…): sale tapado y solo lo ven, con «ver», el administrador y los encargados.</label>
          <div className="bd-botones">
            <button type="submit" className="eq-boton eq-boton-accion" disabled={guardando || !nuevo.nombre.trim() || !nuevo.seccion}>Crear campo</button>
            <button type="button" className="eq-boton" onClick={() => setNuevo(null)}>Cancelar</button>
          </div>
        </form>
      )}
      <div className="fc-datos-caja">{secciones.map(pintaSeccion)}</div>
    </div>
  )
}
