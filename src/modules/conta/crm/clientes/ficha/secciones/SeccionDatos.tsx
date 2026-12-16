// CRM28 · Ficha de gestoría F2 · Sección «Datos»: una sola página con los datos del cliente por sección (Empresa, Fiscal, Contacto,
// Cobro y banco, Socios, Laboral, Alta y origen y Otros datos), cada dato con su marca de origen, «＋ n vacíos» y editar en el
// sitio lo que es de Sumied. Los campos del sector (CRM26) salen DENTRO de su sección, ya no en un panel aparte. Lo delicado
// (IBAN, DNI…) sale tapado y se enseña con «ver», que queda apuntado. Lo de Bitrix24 se lee aquí y se cambia allí.
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, ChevronDown, Eye, EyeOff, Lock, Pencil, Plus, X } from 'lucide-react'
import { datosClave } from '@/modules/conta/crm/clientes/ficha/modelo'
import { guardarDatoFiscal, leerEmpresaDeCliente } from '@/modules/conta/crm/clientes/ficha/api'
import { filasVisibles, ORIGENES, seccionesDatos, type FilaDato, type SeccionDatos } from '@/modules/conta/crm/clientes/ficha/modeloDatos'
import { guardarCampo, guardarDato, leerCampos, leerDatos, verDatoDelicado } from '@/modules/conta/crm/clientes/campos/api'
import { EditorValor } from '@/modules/conta/crm/clientes/campos/EditorValor'
import { SECCIONES_DATOS, TIPOS, valorParaEditar, verValor, type TipoCampo } from '@/modules/conta/crm/clientes/campos/modelo'
import type { ContextoFicha } from '@/modules/conta/crm/clientes/ficha/secciones/registro'
import '@/modules/conta/crm/clientes/campos/campos.css'

type Aviso = { ok: boolean; texto: string }
interface Direccion { calle: string; cp: string; ciudad: string; provincia: string }
const TIPO_INPUT: Record<string, string> = { telefono: 'tel', correo: 'email' }

export default function SeccionDatos({ ctx }: { ctx: ContextoFicha }) {
  const { cuenta, partyId } = ctx
  const cfg = useQuery({ queryKey: ['crm', cuenta, 'campos'], staleTime: 300_000, queryFn: () => leerCampos(cuenta) })
  const dat = useQuery({ queryKey: ['crm', cuenta, 'campos', partyId], staleTime: 60_000, queryFn: () => leerDatos(cuenta, partyId) })
  const emp = useQuery({ queryKey: ['crm', cuenta, 'ficha-empresa', partyId], staleTime: 300_000, queryFn: () => leerEmpresaDeCliente(cuenta, partyId) })
  const [verVacios, setVerVacios] = useState(false)
  const [vaciosAbiertos, setVaciosAbiertos] = useState<Set<string>>(new Set())
  const [cerradas, setCerradas] = useState<Set<string>>(new Set())
  const [editando, setEditando] = useState<string | null>(null)
  const [borrador, setBorrador] = useState<string | string[]>('')
  const [dir, setDir] = useState<Direccion>({ calle: '', cp: '', ciudad: '', provincia: '' })
  const [aviso, setAviso] = useState<Aviso | null>(null)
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

  const empezar = (fila: FilaDato) => {
    setAviso(null); setEditando(fila.id)
    const e = fila.edicion
    if (e?.tipo === 'campo') setBorrador(valorParaEditar(e.campo, e.campo.clave in vistos ? vistos[e.campo.clave] : dat.data?.datos[e.campo.clave]))
    else if (e?.tipo === 'direccion') setDir({ calle: f?.fiscal_street ?? '', cp: f?.fiscal_postal_code ?? '', ciudad: f?.fiscal_city ?? '', provincia: f?.fiscal_province ?? '' })
    else setBorrador(fila.valor ?? '')
  }
  const refrescar = async () => {
    await Promise.all([
      ctx.qc.invalidateQueries({ queryKey: ['crm', cuenta, 'campos', partyId] }),
      ctx.qc.invalidateQueries({ queryKey: ['crm', cuenta, 'ficha-fiscal', partyId] }),
    ])
    await ctx.recargar()
  }
  const guardar = async (fila: FilaDato) => {
    const e = fila.edicion
    if (!e) return
    setGuardando(true)
    try {
      let texto: string
      if (e.tipo === 'campo') {
        const v = await guardarDato(cuenta, partyId, e.campo.clave, borrador)
        setVistos((x) => { const y = { ...x }; delete y[e.campo.clave]; return y })
        texto = `«${e.campo.nombre}» guardado: ${e.campo.sensible ? 'dato delicado, no se muestra' : verValor(e.campo, v) ?? 'vacío'}. Queda apuntado en su historial.`
      } else if (e.tipo === 'fiscal') {
        await guardarDatoFiscal(empresa!, partyId, e.campo, String(borrador))
        texto = `«${fila.nombre}» guardado: ${String(borrador).trim() || 'vacío'}. Queda apuntado en su historial.`
      } else {
        const antes: Direccion = { calle: f?.fiscal_street ?? '', cp: f?.fiscal_postal_code ?? '', ciudad: f?.fiscal_city ?? '', provincia: f?.fiscal_province ?? '' }
        for (const k of ['calle', 'cp', 'ciudad', 'provincia'] as const) {
          if (dir[k].trim() !== antes[k].trim()) await guardarDatoFiscal(empresa!, partyId, k, dir[k])
        }
        texto = `Dirección fiscal guardada: ${[dir.calle, [dir.cp, dir.ciudad].filter(Boolean).join(' '), dir.provincia].filter((x) => x.trim()).join(', ') || 'vacía'}. Queda apuntada en su historial.`
      }
      setEditando(null)
      setAviso({ ok: true, texto })
      await refrescar()
    } catch (err) {
      setAviso({ ok: false, texto: `No se ha guardado «${fila.nombre}»: ${(err as Error).message}` })
    } finally {
      setGuardando(false)
    }
  }
  const ver = async (fila: FilaDato) => {
    if (!fila.delicado) return
    setAviso(null)
    try {
      const v = await verDatoDelicado(cuenta, partyId, fila.delicado.clave)
      setVistos((x) => ({ ...x, [fila.delicado!.clave]: v }))
      setAviso({ ok: true, texto: `Ves «${fila.nombre}». Queda apuntado quién lo ha visto y cuándo.` })
    } catch (err) {
      setAviso({ ok: false, texto: `No se puede ver «${fila.nombre}»: ${(err as Error).message}` })
    }
  }
  const crearCampo = async () => {
    if (!nuevo) return
    setGuardando(true); setAviso(null)
    try {
      await guardarCampo(cuenta, {
        id: null, nombre: nuevo.nombre.trim(), tipo: nuevo.tipo, seccion: nuevo.seccion, sensible: nuevo.sensible,
        opciones: nuevo.opciones.split('\n').map((x) => x.trim()).filter(Boolean),
      })
      const donde = SECCIONES_DATOS.find((s) => s.id === nuevo.seccion)?.titulo ?? nuevo.seccion
      setAviso({ ok: true, texto: `Campo «${nuevo.nombre.trim()}» creado en «${donde}»: ya sale en la ficha de todos los clientes.` })
      setNuevo(null)
      await ctx.qc.invalidateQueries({ queryKey: ['crm', cuenta, 'campos'] })
    } catch (err) {
      setAviso({ ok: false, texto: `No se ha creado el campo: ${(err as Error).message}` })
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
        ? <span className="fc-delicado" aria-label="Dato delicado tapado">•••••••• <button type="button" className="fc-ver" onClick={() => void ver(fila)} aria-label={`Ver ${fila.nombre}`}><Eye size={12} aria-hidden /> ver</button></span>
        : <span className="fc-tenue"><Lock size={11} aria-hidden /> Solo lo ve el administrador</span>
    }
    if (fila.valor === null) return <span className="fc-tenue">{editable(fila) ? 'Añadir' : '—'}</span>
    const a = fila.enlace === 'tel' ? `tel:${fila.valor}` : fila.enlace === 'mail' ? `mailto:${fila.valor}` : null
    return a ? <a href={a}>{fila.valor}</a> : <span className="cp-valor">{fila.valor}</span>
  }

  const editor = (fila: FilaDato) => {
    const e = fila.edicion
    if (!e) return null
    return (
      <div className="cp-editar">
        {e.tipo === 'campo' && <EditorValor campo={e.campo} valor={borrador} onChange={setBorrador} />}
        {e.tipo === 'fiscal' && (
          <input className="fc-esc-campo" type={TIPO_INPUT[e.campo] ?? 'text'} value={borrador as string} aria-label={fila.nombre} onChange={(x) => setBorrador(x.target.value)} />
        )}
        {e.tipo === 'direccion' && (
          <div className="fc-dir">
            {([['calle', 'Calle y número'], ['cp', 'Código postal'], ['ciudad', 'Ciudad'], ['provincia', 'Provincia']] as const).map(([k, et]) => (
              <input key={k} className="fc-esc-campo" value={dir[k]} aria-label={et} placeholder={et} onChange={(x) => setDir({ ...dir, [k]: x.target.value })} />
            ))}
          </div>
        )}
        <span className="cp-botones">
          <button type="button" className="eq-boton eq-boton-chico eq-boton-accion" disabled={guardando} onClick={() => void guardar(fila)}><Check size={13} aria-hidden /> Guardar</button>
          <button type="button" className="eq-boton eq-boton-chico" disabled={guardando} onClick={() => setEditando(null)}><X size={13} aria-hidden /> Cancelar</button>
        </span>
      </div>
    )
  }

  const pintaFila = (fila: FilaDato) => (
    <div key={fila.id} className="fc-dato" data-origen={fila.origen}>
      <span className="fc-dato-et">{fila.nombre}{fila.edicion?.tipo === 'campo' && fila.edicion.campo.sensible && <Lock size={11} aria-label="dato delicado" />}</span>
      {editando === fila.id ? <div className="fc-dato-valor">{editor(fila)}</div> : <span className="fc-dato-valor">{valorDe(fila)}</span>}
      <span className="fc-dato-fin">
        <span className={`fc-origen fc-origen-${fila.origen}`} title={fila.origen === 'bitrix' ? 'Viene de Bitrix24; se cambia allí' : undefined}>{ORIGENES.find((o) => o.id === fila.origen)?.nombre}</span>
        {editando !== fila.id && editable(fila) && (
          <button type="button" className="cp-lapiz fc-lapiz" onClick={() => empezar(fila)} aria-label={`Cambiar ${fila.nombre}`} title={`Cambiar ${fila.nombre}`}><Pencil size={12} aria-hidden /></button>
        )}
      </span>
    </div>
  )

  const pintaSeccion = (s: SeccionDatos) => {
    const abierta = !cerradas.has(s.id)
    const conVacios = verVacios || vaciosAbiertos.has(s.id)
    return (
      <section key={s.id} className="fc-dsec" id={`fc-datos-${s.id}`} aria-label={s.titulo}>
        <button type="button" className="fc-dsec-cab" aria-expanded={abierta}
          onClick={() => setCerradas((x) => { const y = new Set(x); if (y.has(s.id)) y.delete(s.id); else y.add(s.id); return y })}>
          {s.titulo}<ChevronDown size={14} aria-hidden className={abierta ? '' : 'fc-gira'} />
        </button>
        {abierta && (
          <div className="fc-dsec-campos">
            {filasVisibles(s, conVacios).map(pintaFila)}
            {!s.filas.length && <p className="fc-vacios">Sin datos todavía. Pulsa «Añadir campo» para poner uno en esta sección.</p>}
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
            <button type="button" className="eq-boton eq-boton-chico" onClick={() => { setAviso(null); setNuevo({ nombre: '', tipo: 'texto', seccion: '', opciones: '', sensible: false }) }}><Plus size={13} aria-hidden /> Añadir campo</button>
          )}
        </span>
      </div>
      {(cfg.isError || dat.isError) && <p className="eq-error" role="alert">{((cfg.error ?? dat.error) as Error).message}</p>}
      {aviso && <p className={aviso.ok ? 'cp-ok' : 'eq-error'} role={aviso.ok ? 'status' : 'alert'}>{aviso.texto}</p>}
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
