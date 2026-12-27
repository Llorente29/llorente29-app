// src/modules/conta/laboral/ficha/FichaPage.tsx
//
// N1 · PR 2 · Paso 1 (02/11/2026) · La ficha nueva de una persona, en Sumied ›
// Laboral › Equipo. Con el aspecto aprobado por Julio el 27/12: banda con la
// persona y siete pestañas. Todo lo que guarda el alta se ve y se cambia aquí
// (lab_ficha_datos y lab_ficha_guardar), y cada cambio queda en el historial.
//
// Reglas de Julio del 02/11: la palabra de la calle primero y el nombre oficial
// después, en pequeño; el código delante y siempre a la vista; lo que falta se
// dice («Falta»), lo que Sumied aún no hace dice «Pendiente · …», y nada se
// inventa. Lo privado (documento, Seguridad Social, IBAN, lo que cobra, IRPF)
// solo lo recibe quien tiene el permiso de Laboral: lo decide lab_ficha.

import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { Check } from 'lucide-react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { useApp } from '@/context/AppContext'
import { Boton, Chip, Tarjeta } from '@/modules/conta/diseno'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Avatar, Caja, PantallaLaboral, TodaviaNo } from '../piezas/Piezas'
import { pestanasLaboral } from '../piezas/pestanas'
import { leerCatalogos, leerTablaConvenio } from '../alta/altaService'
import { leerSoyAsesoria } from '@/modules/conta/services/despachoService'
import { TarjetaDatos, TarjetaHorario, TarjetaLista, type Guardar } from './Tarjetas'
import {
  ANTIGUEDAD, CONTRATO, COTIZACION, CUENTAS, DISC145, DOCUMENTO, DOMICILIO, LIMITES, MODELO_145, OTROS, QUIEN_ES, SEPE, TODOS,
  enPalabras, nombreDe, type Datos, type Fila, type Listas,
} from './campos'
import '../alta/alta.css'
import './ficha.css'
import { CONTA, rutaConta, rutaFichaPersona } from '@/config/navegacion'
import { conProductoLaboral } from '@/modules/personal/laboral/productoLaboral'
import { PORTAL_APAGADO, usePortalApagado } from '@/modules/personal/laboral/portalApagado'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import CorregirEmpresa from './CorregirEmpresa'
import { useSumiedConEmpresa } from '../EmpresaLaboral'
import { fetchDocuments } from '@/services/documentsService'
import type { DocumentFile } from '@/types/personal'
import TiempoPestana from './tiempo/TiempoPestana'
import { cambiarPermisoLaboral, guardarDatos, leerDatos, leerFicha, ponerIban, type Ficha } from './fichaService'
import {
  DE_DONDE, conCodigo, edad, euros, fecha, frasesMinimo, fraseResumen, ibanBonito, jornada, mesesDePagas,
  oficialSiDistinto, pais, porcentaje, proximoTrienio, finDePrueba, avisosDeLaFicha, vacacionesDelConvenio,
} from './fichaTextos'

type Pestana = 'resumen' | 'quien' | 'contrato' | 'irpf' | 'nominas' | 'tiempo' | 'historia'
const PESTANAS: { id: Pestana; texto: string }[] = [
  { id: 'resumen', texto: 'Resumen' },
  { id: 'quien', texto: 'Quién es' },
  { id: 'contrato', texto: 'Contrato y salario' },
  { id: 'irpf', texto: 'Impuestos (IRPF)' },
  { id: 'nominas', texto: 'Nóminas y coste' },
  { id: 'tiempo', texto: 'Tiempo e incidencias' },
  { id: 'historia', texto: 'Documentos e historia' },
]

const PENDIENTE_SS = 'Pendiente · Sumied lo hará cuando conecte con la Seguridad Social'
const PENDIENTE_SEPE = 'Pendiente · Sumied lo hará cuando conecte con el SEPE'
const SOLO_CON_PERMISO = 'Solo lo ve quien tiene el permiso de Laboral'

const hoyISO = () => new Date().toISOString().slice(0, 10)
const fichaDeAntes = (id: string) => `${rutaConta(CONTA.rutas.laboral)}?employee=${encodeURIComponent(id)}`

/** Una fila «etiqueta · valor» de las tarjetas de datos. */
function Dato({ etiqueta, children, oficial, prueba }: { etiqueta: string; children: ReactNode; oficial?: string; prueba?: string }) {
  return (
    <div className="s-persona-dato" data-prueba={prueba}>
      <dt>{etiqueta}</dt>
      <dd>{children}{oficial && <small className="s-persona-oficial">{oficial}</small>}</dd>
    </div>
  )
}
const Falta = ({ children = 'Falta' }: { children?: ReactNode }) => <span className="s-persona-falta">{children}</span>

export default function FichaPage() {
  const { id = '' } = useParams<{ id: string }>()
  const [params, setParams] = useSearchParams()
  const pestana: Pestana = (PESTANAS.find((p) => p.id === params.get('pestana'))?.id) ?? 'resumen'
  const irA = (p: Pestana) => setParams(p === 'resumen' ? {} : { pestana: p }, { replace: true })
  const { activeAccountId, staff, roleInActiveAccount } = useApp()
  const { producto } = useSumiedConEmpresa()
  const { empresas, inactivas, elegir } = useEmpresas()
  const suya = staff.find((s) => s.id === id)?.companyId
  const suEmpresa = [...empresas, ...(inactivas ?? [])].find((e) => e.id === suya)
  // LSE1b: una persona de otra empresa (también una inactiva) no se enseña con esta abierta.
  const deOtra = suya && producto.empresaId && suya !== producto.empresaId ? { id: suya, nombre: suEmpresa?.nombre ?? 'otra empresa' } : null

  const [ficha, setFicha] = useState<Ficha | null>(null)
  const [error, setError] = useState('')
  const [docs, setDocs] = useState<DocumentFile[] | null>(null)
  // La fila del título de cada pestaña, para los botones que la pestaña pone ahí.
  const [huecoTitulo, setHuecoTitulo] = useState<HTMLDivElement | null>(null)
  const [hecho, setHecho] = useState<{ tono: 'seguro' | 'falta'; texto: string } | null>(null)

  // Cada recarga sube la vuelta; el efecto lee la ficha al cambiar la persona o la vuelta.
  const [vuelta, setVuelta] = useState(0)
  const recargar = useCallback(async () => { setError(''); setVuelta((v) => v + 1) }, [])

  useEffect(() => {
    let vivo = true
    leerFicha(id)
      .then((f) => { if (vivo) { setFicha(f); setError('') } })
      .catch((e: unknown) => { if (vivo) setError(e instanceof Error ? e.message : 'No se ha podido leer la ficha.') })
    return () => { vivo = false }
  }, [id, vuelta])
  useEffect(() => {
    let vivo = true
    fetchDocuments(id).then((d) => { if (vivo) setDocs(d ?? []) }).catch(() => { if (vivo) setDocs([]) })
    return () => { vivo = false }
  }, [id])

  // Lo que se puede cambiar: los datos tal como se guardan (null sin permiso de Laboral) y sus listas.
  const { accountId } = useCuentaConta()
  const { locations } = useApp()
  const [datos, setDatos] = useState<Datos | null>(null)
  const privado = ficha?.privado === true
  useEffect(() => {
    let vivo = true
    if (!privado) return
    leerDatos(id).then((d) => { if (vivo) setDatos(d) })
      .catch((e: unknown) => { if (vivo) setHecho({ tono: 'falta', texto: e instanceof Error ? e.message : 'No se han podido leer sus datos.' }) })
    return () => { vivo = false }
  }, [id, privado, vuelta])
  const cat = useLeer(accountId && privado ? () => leerCatalogos(accountId) : null, `${accountId}:ficha-cat:${privado}`)
  const soy = useLeer(accountId ? () => leerSoyAsesoria(accountId) : null, `${accountId}:ficha-soy`)
  const convenio = String(datos?.condicion?.convenio_codigo ?? '')
  const tabla = useLeer(accountId && convenio ? () => leerTablaConvenio(accountId, convenio) : null, `${accountId}:ficha-tabla:${convenio}`)
  const listas: Listas = {
    catalogos: cat.datos,
    centros: locations.filter((l) => !l.companyId || l.companyId === suya).map((l) => ({ valor: l.id, texto: l.name })),
    categorias: [...new Map((tabla.datos ?? []).map((t) => [t.categoria, { valor: t.categoria, texto: t.categoriaNombre }])).values()],
  }

  const guardar: Guardar = async (cambios) => {
    if (Object.keys(cambios).length === 0) return null
    setHecho(null)
    try {
      const r = await guardarDatos(id, cambios)
      if (!r.ok) return r.faltan.map((f) => f.mensaje).join(' ')
      const tablaDe = (c: string) => TODOS.find((x) => x.col === c)?.sec === 'contrato' ? 'lab_contrato' : 'lab_persona'
      const que = r.cambiados.map((c) => nombreDe(tablaDe(c), c).toLowerCase())
      setHecho({ tono: 'seguro', texto: que.length === 0 ? 'No había nada que cambiar.' : `Guardado: ${que.join(', ')}. Queda en el historial con tu nombre y la hora.` })
      await recargar()
      return null
    } catch (e) {
      return e instanceof Error ? e.message : 'No se ha podido guardar.'
    }
  }

  // Los compañeros de su empresa, para pasar de una ficha a otra.
  const companeros = staff.filter((s) => s.companyId === suya && s.active !== false).sort((a, b) => a.name.localeCompare(b.name, 'es'))
  const posicion = companeros.findIndex((s) => s.id === id)
  const vecino = (n: number) => (posicion < 0 ? undefined : companeros[posicion + n])

  const nada = (hijos: ReactNode) => <div className="s-persona" data-prueba="ficha-persona">{hijos}</div>
  const contenido = !ficha || deOtra || error ? nada(
    <>
      <nav className="s-persona-migas" aria-label="Dónde estás"><Link to={rutaConta(CONTA.rutas.laboral)}>Equipo</Link></nav>
      {deOtra && hecho && <p className="s-aviso-lista" data-tono={hecho.tono} role="status" data-prueba="ficha-hecho">{hecho.texto}</p>}
      {deOtra && (
        <Tarjeta titulo={`Esta persona es de ${deOtra.nombre}`} accion={<Boton variante="principal" onClick={() => elegir(deOtra.id)}>Abrir {deOtra.nombre}</Boton>}>
          <p className="s-apoyo">Para ver su ficha, abre su empresa.</p>
        </Tarjeta>
      )}
      {!deOtra && error && (
        <Tarjeta titulo="No se ha podido leer la ficha" tono="falta" accion={<Boton onClick={() => void recargar()}>Volver a intentar</Boton>}>
          <p className="s-apoyo" role="alert">{error}</p>
        </Tarjeta>
      )}
      {!deOtra && !error && !ficha && <p className="s-apoyo" role="status">Leyendo la ficha…</p>}

    </>,
  ) : (
    <div data-prueba="ficha-persona">
      <PantallaLaboral pestanas={pestanasLaboral(soy.datos?.asesoria === true)} actual="equipo"
        sobreTitulo={<Cabecera ficha={ficha} cuenta={activeAccountId} alCambiar={recargar} irA={irA} setHecho={setHecho} empresa={suEmpresa?.nombre ?? null}
          codigo={(datos?.persona.codigo_cegid as string | null) ?? null} />}
        titulo={ficha.persona.nombre}
        apoyo={<span data-prueba="ficha-frase">{fraseResumen(ficha) || 'Aún no hay contrato en Sumied.'}</span>}>
        <nav className="ficha-vecinos" aria-label="Otras fichas">
          {vecino(-1) && <Link to={rutaFichaPersona(vecino(-1)!.id)}>‹ {vecino(-1)!.name}</Link>}
          {vecino(1) && <Link to={rutaFichaPersona(vecino(1)!.id)}>{vecino(1)!.name} ›</Link>}
        </nav>
        {suEmpresa && empresas.length > 1 && (
          <p className="ficha-empresa" data-prueba="ficha-empresa">Empresa: {suEmpresa.nombre}
            {roleInActiveAccount === 'admin' && (
              <CorregirEmpresa id={id} nombre={ficha.persona.nombre} otras={empresas.filter((e) => e.id !== suEmpresa.id)}
                alHacer={(texto) => setHecho({ tono: 'seguro', texto })} />
            )}
          </p>
        )}
        {hecho && <p className="s-aviso-lista" data-tono={hecho.tono} role={hecho.tono === 'seguro' ? 'status' : 'alert'} data-prueba="ficha-hecho">{hecho.texto}</p>}
        <Avisos ficha={ficha} />

        <div role="tablist" aria-label="Qué ver de la persona" className="ficha-pestanas">
          {PESTANAS.map((p) => (
            <button key={p.id} type="button" role="tab" aria-selected={pestana === p.id} onClick={() => irA(p.id)} data-prueba={`ficha-pestana-${p.id}`}>{p.texto}</button>
          ))}
        </div>

        {pestana === 'resumen' && <Resumen ficha={ficha} docs={docs} irA={irA} />}
        {pestana === 'quien' && <QuienEs ficha={ficha} datos={datos} listas={listas} guardar={guardar} />}
        {pestana === 'contrato' && <ContratoYSalario ficha={ficha} alCambiar={recargar} setHecho={setHecho} datos={datos} listas={listas} guardar={guardar} />}
        {pestana === 'irpf' && <Irpf ficha={ficha} datos={datos} listas={listas} guardar={guardar} />}
        {pestana === 'nominas' && <Nominas ficha={ficha} />}
        {pestana === 'tiempo' && <div className="ficha-columna">
          <div ref={setHuecoTitulo} className="s-persona-titulo-acciones" />
          <TiempoPestana ficha={ficha} hueco={huecoTitulo} />
          {datos?.condicion && <TarjetaHorario horario={datos.condicion.horario as never} puede guardar={guardar} />}
          <TodaviaNo titulo="Bajas, permisos, anticipos y embargos" que="Todo lo que le pase, con sus fechas y su efecto en la nómina." cuando="las incidencias del mes" />
        </div>}
        {pestana === 'historia' && <Papeles ficha={ficha} docs={docs} datos={datos} />}
      </PantallaLaboral>
    </div>
  )
  return conProductoLaboral(producto, contenido)
}

// ─── Cabecera (pantalla 1) ──────────────────────────────────────────────────

function Cabecera({ ficha, cuenta, alCambiar, irA, setHecho, empresa, codigo }: {
  ficha: Ficha; cuenta: string | null; alCambiar: () => Promise<void>; irA: (p: Pestana) => void; empresa: string | null; codigo: string | null
  setHecho: (h: { tono: 'seguro' | 'falta'; texto: string } | null) => void
}) {
  const p = ficha.persona
  const portalCerrado = usePortalApagado()
  const [abierto, setAbierto] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const puedeDarPermiso = p.con_permiso_laboral !== null && p.usuario_id !== null && cuenta !== null

  async function permiso() {
    if (!puedeDarPermiso || !p.usuario_id || !cuenta) return
    const dar = !p.con_permiso_laboral
    setOcupado(true); setHecho(null)
    try {
      const n = await cambiarPermisoLaboral(cuenta, p.usuario_id, dar)
      setHecho({ tono: 'seguro', texto: `${dar ? 'Dado' : 'Quitado'}: ${p.nombre} ${dar ? 'ya puede' : 'ya no puede'} ver lo privado de Laboral (documentos, lo que cobra, IRPF). Lo tienen ${n} ${n === 1 ? 'persona' : 'personas'} en la cuenta.` })
      await alCambiar()
    } catch (e) {
      setHecho({ tono: 'falta', texto: e instanceof Error ? e.message : 'No se ha podido cambiar el permiso.' })
    } finally { setOcupado(false); setAbierto(false) }
  }

  return (
    <section className="ficha-cabecera" aria-label="La persona">
      {p.foto ? <img className="ficha-foto" src={p.foto} alt="" /> : <Avatar nombre={p.nombre} grande />}
      <div className="ficha-chips">
        <span className="lab-chip">{p.activa ? <><Check size={14} aria-hidden="true" /> De alta</> : 'De baja'}</span>
        <span className="lab-chip">{portalCerrado ? PORTAL_APAGADO : p.portal ? 'Entra en su portal' : 'No entra en su portal'}</span>
        {p.con_permiso_laboral && <span className="lab-chip">Con permiso de Laboral</span>}
        {(empresa || codigo) && <span className="lab-chip">{[empresa, codigo ? `Código ${codigo}` : ''].filter(Boolean).join(' · ')}</span>}
      </div>
      <div className="s-persona-botones">
        <Boton variante="principal" onClick={() => irA('contrato')}>Cambiar algo del contrato</Boton>
        <div className="s-persona-menu">
          <Boton variante="secundario" aria-expanded={abierto} onClick={() => setAbierto((x) => !x)} data-prueba="ficha-mas-acciones">Más acciones</Boton>
          {abierto && (
            <ul className="s-persona-menu-lista" role="menu">
              {puedeDarPermiso && (
                <li role="none"><button type="button" role="menuitem" onClick={() => void permiso()} disabled={ocupado} data-prueba="ficha-permiso">
                  {p.con_permiso_laboral ? 'Quitarle el permiso de Laboral' : 'Darle el permiso de Laboral'}
                </button></li>
              )}
              {p.con_permiso_laboral !== null && p.usuario_id === null && (
                <li role="none" className="s-persona-menu-nota">El permiso de Laboral solo se puede dar a quien entra en su portal.</li>
              )}
              <li role="none"><Link role="menuitem" to={fichaDeAntes(p.id)}>Abrir la ficha de antes (dar de baja, vacaciones)</Link></li>
            </ul>
          )}
        </div>
      </div>
    </section>
  )
}

function Avisos({ ficha }: { ficha: Ficha }) {
  const avisos = avisosDeLaFicha(ficha, hoyISO())
  if (avisos.length === 0) return null
  return (
    <div className="s-persona-avisos" data-prueba="ficha-avisos">
      {avisos.map((a) => <p key={a.clave} className="s-aviso-lista" data-tono={a.tono}>{a.texto}</p>)}
    </div>
  )
}

// ─── Resumen (pantalla 1) ───────────────────────────────────────────────────

function Resumen({ ficha, docs, irA }: { ficha: Ficha; docs: DocumentFile[] | null; irA: (p: Pestana) => void }) {
  const p = ficha.persona, ct = ficha.contrato, s = ficha.salario, i = ficha.irpf
  const priv = ficha.privado
  const hoy = hoyISO()
  const prueba = ct ? finDePrueba(ct, hoy) : null
  return (
    <div className="s-persona-rejilla">
      <Tarjeta titulo="Quién es" nivel={2}>
        <dl className="s-persona-datos">
          <Dato etiqueta="Documento">{priv ? (p.documento ?? <Falta />) : <Falta>{SOLO_CON_PERMISO}</Falta>}</Dato>
          <Dato etiqueta="Nacimiento">{priv ? (p.nacimiento ? `${fecha(p.nacimiento)} · ${edad(p.nacimiento, hoy)} años` : <Falta />) : <Falta>{SOLO_CON_PERMISO}</Falta>}</Dato>
          <Dato etiqueta="Nacionalidad">{pais(p.nacionalidad) ?? <Falta />}</Dato>
          <Dato etiqueta="Nº Seguridad Social">{priv ? (p.naf ?? <Falta />) : <Falta>{SOLO_CON_PERMISO}</Falta>}</Dato>
          <Dato etiqueta="Domicilio">{priv ? (p.domicilio ?? <Falta />) : <Falta>{SOLO_CON_PERMISO}</Falta>}</Dato>
          <Dato etiqueta="Móvil">{p.movil ?? <Falta />}</Dato>
          <Dato etiqueta="Correo">{p.correo ?? <Falta />}</Dato>
          <Dato etiqueta="Estudios" prueba="ficha-estudios"><Falta /></Dato>
          <Dato etiqueta="Todos sus datos"><button type="button" className="s-persona-enlace" onClick={() => irA('quien')}>Ver y cambiar</button></Dato>
        </dl>
        {p.de_cegid && <p className="s-persona-nota">Estos datos vinieron del fichero de Cegid. «Estudios» falta porque el que traía Cegid era su valor por defecto, no el de la persona.</p>}
      </Tarjeta>

      <Tarjeta titulo="Su contrato" accion={<button type="button" className="s-persona-enlace" onClick={() => irA('contrato')}>Ver entero</button>}>
        {!ct ? <p className="s-apoyo">Aún no hay contrato en Sumied.</p> : (
          <>
            <dl className="s-persona-datos">
              <Dato etiqueta="Tipo">{ct.tipo ? conCodigo(ct.tipo) : <Falta />}</Dato>
              <Dato etiqueta="Desde">{ct.desde ? `${fecha(ct.desde)}${prueba ? ` · ${prueba.texto}` : ''}` : <Falta />}</Dato>
              <Dato etiqueta="Puesto">{ct.puesto ?? p.puesto ?? <Falta />}</Dato>
              <Dato etiqueta="Centro">{ct.centro?.nombre ?? <Falta />}</Dato>
              <Dato etiqueta="Convenio">{ct.convenio ? (ct.convenio.nombre ?? `Código ${ct.convenio.codigo}`) : <Falta />}</Dato>
              <Dato etiqueta="Grupo">{ct.grupo ? conCodigo(ct.grupo, 'Grupo') : <Falta />}</Dato>
              <Dato etiqueta="Jornada">{jornada(ct) || <Falta />}{ct.horas_semana ? ` · ${ct.horas_semana} h a la semana` : ''}</Dato>
            </dl>
            <ul className="s-persona-chips">
              <li><Chip tono="neutro" titulo={PENDIENTE_SS}>Su alta en la Seguridad Social: pendiente</Chip></li>
              <li><Chip tono="neutro" titulo={PENDIENTE_SEPE}>Aviso del contrato al SEPE: pendiente</Chip></li>
            </ul>
            <p className="s-persona-nota">{PENDIENTE_SS}. El aviso al SEPE (Contrat@), igual.</p>
          </>
        )}
      </Tarjeta>

      <Tarjeta titulo="Lo que cobra" accion={priv && <button type="button" className="s-persona-enlace" onClick={() => irA('contrato')}>Ver los conceptos</button>}>
        {!priv || !s ? <p className="s-apoyo">{SOLO_CON_PERMISO}.</p> : (
          <>
            <p className="ficha-grande" data-prueba="ficha-bruto">{s.bruto_mes != null ? euros(s.bruto_mes) : <Falta />}</p>
            <p className="s-persona-sub">brutos al mes · en {s.pagas} pagas</p>
            <dl className="s-persona-datos s-persona-datos-cifras">
              <Dato etiqueta="Neto al mes, aproximado">{s.nomina_cegid?.liquido != null ? euros(s.nomina_cegid.liquido) : <Falta />}</Dato>
              <Dato etiqueta="Le cuesta a la empresa al mes">{s.nomina_cegid?.coste != null ? euros(s.nomina_cegid.coste) : <Falta />}</Dato>
              <Dato etiqueta="Cobra por">{p.iban ? `Transferencia · ${ibanBonito(p.iban, true)}` : <Falta>Falta su IBAN</Falta>}</Dato>
            </dl>
            {s.nomina_cegid && <p className="s-persona-nota">El neto y el coste son los de su última nómina de Cegid ({s.nomina_cegid.periodo}).</p>}
          </>
        )}
      </Tarjeta>

      <Tarjeta titulo="Su IRPF" accion={priv && <button type="button" className="s-persona-enlace" onClick={() => irA('irpf')}>Ver por qué</button>}>
        {!priv || !i ? <p className="s-apoyo">{SOLO_CON_PERMISO}.</p> : (
          <>
            <p className="s-persona-grande">{i.pct != null ? porcentaje(i.pct) : <Falta />} {i.nomina_cegid && <Chip tono="neutro">de su nómina de Cegid · {i.nomina_cegid.periodo}</Chip>}</p>
            {i.modelo_145?.situacion
              ? <p className="s-apoyo">{conCodigo(i.modelo_145.situacion)}.</p>
              : <p className="s-apoyo"><Falta>Faltan sus datos para el IRPF (familia, hijos…)</Falta> <small className="s-persona-oficial">modelo 145</small></p>}
            <p className="s-persona-nota">Pendiente · Sumied lo calculará solo cuando haga las nóminas. Hasta entonces, es el que puso Cegid.</p>
          </>
        )}
      </Tarjeta>

      <Tarjeta titulo="Este mes" accion={<button type="button" className="s-persona-enlace" onClick={() => irA('tiempo')}>Ver fichajes</button>}>
        <p className="s-apoyo">Sus horas, sus fichajes y su bolsa de horas, en «Tiempo y turnos». Sus vacaciones, de momento, en la ficha de antes.</p>
      </Tarjeta>

      <Tarjeta titulo="Sus documentos" accion={docs && docs.length > 0 && <Link className="s-persona-enlace" to={fichaDeAntes(p.id)}>Ver los {docs.length}</Link>}>
        {docs === null ? <p className="s-apoyo" role="status">Leyendo…</p>
          : docs.length === 0 ? <p className="s-apoyo">No tiene ningún documento todavía.</p>
          : (
            <ul className="s-persona-docs" data-prueba="ficha-documentos">
              {docs.slice(0, 4).map((d) => <li key={d.id}><span>{d.name}</span><span className="s-persona-sub">{fecha(d.createdAt)}</span></li>)}
            </ul>
          )}
      </Tarjeta>
    </div>
  )
}

// ─── Contrato y salario (pantalla 2) ────────────────────────────────────────

interface Editar { datos: Datos | null; listas: Listas; guardar: Guardar }

function ContratoYSalario({ ficha, alCambiar, setHecho, datos, listas, guardar }: Editar & {
  ficha: Ficha; alCambiar: () => Promise<void>; setHecho: (h: { tono: 'seguro' | 'falta'; texto: string } | null) => void
}) {
  const ct = ficha.contrato, s = ficha.salario, p = ficha.persona
  const hoy = hoyISO()
  if (!ct) return <Tarjeta titulo="Aún no hay contrato en Sumied"><p className="s-apoyo">Cuando se pase su contrato desde Cegid o se dé de alta, saldrá aquí.</p></Tarjeta>
  const prueba = finDePrueba(ct, hoy)
  const trienio = proximoTrienio(ct.antiguedad, hoy)
  const mensuales = (s?.conceptos ?? []).filter((c) => c.periodicidad === 'mes')
  const extras = (s?.pagas ?? 12) - 12
  const meses = mesesDePagas(ct.convenio)
  const minimo = s ? frasesMinimo(s) : null

  const editable = !!datos && !ct.baja
  const tablaSalario = (
    <>
          {!s ? <p className="s-apoyo">{SOLO_CON_PERMISO}.</p> : mensuales.length === 0 ? <p className="s-apoyo"><Falta>Aún no tiene conceptos de salario.</Falta></p> : (
            <>
              <table className="s-tabla s-persona-conceptos" data-prueba="ficha-conceptos">
                <thead><tr><th>Concepto</th><th>De dónde sale</th><th className="s-num">€ al mes</th></tr></thead>
                <tbody>
                  {mensuales.map((c) => <tr key={`${c.origen}-${c.codigo}`}><td>{c.nombre ?? c.codigo}</td><td>{DE_DONDE[c.origen]}</td><td className="s-num">{euros(c.importe)}</td></tr>)}
                </tbody>
                <tfoot><tr><th colSpan={2}>Total bruto</th><th className="s-num">{euros(s.bruto_mes)}</th></tr></tfoot>
              </table>
              {extras > 0 && <p className="s-persona-nota">Además, {extras} {extras === 1 ? 'paga extra' : 'pagas extra'}: se cobran aparte{meses ? `, en ${meses}` : ''}.</p>}
            </>
          )}
    </>
  )
  const lateral = (
    <>
        {minimo && (
          <Tarjeta titulo={minimo.titulo} tono={minimo.tono === 'seguro' ? 'ok' : minimo.tono}>
            <p className="s-apoyo" data-prueba="ficha-minimo">{minimo.texto}</p>
          </Tarjeta>
        )}

        <Tarjeta titulo="Lo que va a cambiar">
          {(() => {
            const filas: [string, string][] = []
            if (prueba && !prueba.superado) filas.push([prueba.fecha, 'Acaba su periodo de prueba'])
            if (trienio) filas.push([trienio, 'Cumple un trienio de antigüedad: mira lo que le sube su convenio'])
            if (ct.hasta && ct.hasta >= hoy) filas.push([ct.hasta, 'Acaba su contrato'])
            filas.sort((a, b) => a[0].localeCompare(b[0]))
            return filas.length === 0 ? <p className="s-apoyo">Nada apuntado.</p> : (
              <dl className="s-persona-datos">{filas.map(([f, t]) => <Dato key={f + t} etiqueta={fecha(f)}>{t}</Dato>)}</dl>
            )
          })()}
        </Tarjeta>

        <ComoCobra ficha={ficha} alCambiar={alCambiar} setHecho={setHecho} />
    </>
  )
  const parte = <TodaviaNo titulo="El parte de la Seguridad Social" que="Alta, baja y variaciones, con su fecha y su respuesta." cuando="el envío a la Seguridad Social" />

  // Sin permiso de Laboral: lo que se puede ver, sin casillas.
  if (!datos) return (
    <div className="ficha-columna">
      <div className="s-persona-columnas">
        <div className="s-persona-principal">
        <Tarjeta titulo="El contrato">
          <dl className="s-persona-datos s-persona-datos-anchos">
            <Dato etiqueta="Tipo de contrato" oficial={oficialSiDistinto(ct.tipo)} prueba="ficha-tipo">{ct.tipo ? conCodigo(ct.tipo) : <Falta />}</Dato>
            <Dato etiqueta="Empieza">{ct.desde ? `${fecha(ct.desde)} · ${ct.hasta ? `acaba el ${fecha(ct.hasta)}` : 'sin fecha de fin'}` : <Falta />}</Dato>
            <Dato etiqueta="Periodo de prueba">{ct.prueba_dias ? `${ct.prueba_dias} días${prueba ? ` · ${prueba.texto}` : ''}` : <Falta />}</Dato>
            <Dato etiqueta="Antigüedad para trienios">{ct.antiguedad ? fecha(ct.antiguedad) : <Falta />}</Dato>
            <Dato etiqueta="Puesto y funciones">{ct.puesto ?? p.puesto ?? <Falta />}</Dato>
            <Dato etiqueta="Centro de trabajo">{ct.centro?.nombre ?? <Falta />}{ct.cuenta_cotizacion ? ` · cuenta de cotización ${ct.cuenta_cotizacion}` : ''}</Dato>
            <Dato etiqueta="Grupo de cotización" oficial={oficialSiDistinto(ct.grupo)} prueba="ficha-grupo">{ct.grupo ? conCodigo(ct.grupo, 'Grupo') : <Falta />}</Dato>
            <Dato etiqueta="Ocupación" oficial={ct.ocupacion ? (oficialSiDistinto(ct.ocupacion) || 'CNO') : 'CNO'}>{ct.ocupacion ? conCodigo(ct.ocupacion) : <Falta>Falta: Cegid no la trae</Falta>}</Dato>
            <Dato etiqueta="Bonificaciones">{Array.isArray(ct.bonificaciones) && ct.bonificaciones.length > 0 ? `${ct.bonificaciones.length} apuntadas` : 'Ninguna apuntada'}</Dato>
          </dl>
        </Tarjeta>

                <Tarjeta titulo="Convenio y jornada">
          <dl className="s-persona-datos s-persona-datos-anchos">
            <Dato etiqueta="Convenio">{ct.convenio ? `${ct.convenio.nombre ?? `Código ${ct.convenio.codigo}`}${ct.convenio.cargado ? '' : ' · sin cargar en Sumied'}` : <Falta />}</Dato>
            <Dato etiqueta="Categoría" prueba="ficha-categoria">
              {ct.categoria ? (ct.categoria_nombre ?? ct.categoria) : <Falta>Falta la categoría</Falta>}
            </Dato>
            <Dato etiqueta="Jornada">{jornada(ct) || <Falta />}{ct.horas_semana ? ` · ${ct.horas_semana} horas a la semana` : ''}</Dato>
            <Dato etiqueta="Vacaciones">{vacacionesDelConvenio(ct.convenio?.vacaciones) ? `${vacacionesDelConvenio(ct.convenio?.vacaciones)}, según convenio` : <Falta />}</Dato>
          </dl>
        </Tarjeta>
        </div>
        <div className="s-persona-lateral">
          <Tarjeta titulo="Lo que cobra cada mes" compacta={false}>{tablaSalario}</Tarjeta>
          {lateral}
        </div>
      </div>
      {parte}
    </div>
  )

  // El nombre corriente del contrato que tiene, mejor que el oficial del catálogo.
  const claves = (listas.catalogos?.claves ?? []).map((x) => (x.codigo === ct.tipo?.codigo && ct.tipo.calle ? { ...x, texto: ct.tipo.calle } : x))
  const conNombres: Listas = { ...listas, catalogos: listas.catalogos && { ...listas.catalogos, claves } }
  const vacaciones = vacacionesDelConvenio(ct.convenio?.vacaciones)
  return (
    <div className="ficha-columna">
      <div className="ficha-dos">
        <div className="ficha-columna">
          <TarjetaDatos titulo="Su contrato" prueba="ficha-contrato" campos={ct.baja ? CONTRATO.filter((c) => c.sec === 'contrato') : CONTRATO} datos={datos} listas={conNombres} puede guardar={guardar}>
            <p className="ficha-vacio">{[prueba?.texto && `Periodo de ${prueba.texto}`, vacaciones && `Vacaciones: ${vacaciones}, según convenio`].filter(Boolean).join(' · ')}</p>
          </TarjetaDatos>
        </div>
        <div className="ficha-columna">
          <TarjetaLista titulo="Lo que cobra cada mes" prueba="ficha-salario" filas={datos.conceptos.map((c) => ({ ...c, nombre: c.nombre ?? c.codigo }))} puede={editable} guardar={guardar} vista={tablaSalario}
            columnas={[{ col: 'nombre', etiqueta: 'Concepto' }, { col: 'importe', etiqueta: 'Importe (€)', clase: 'numero' }, { col: 'periodicidad', etiqueta: 'Se paga', opciones: [{ valor: 'mes', texto: 'Al mes' }, { valor: 'paga', texto: 'Por paga' }] }]}
            anadir="Añadir concepto" vacio="Sin salario ni conceptos." enviar={(filas) => (sinCambios(filas, datos.conceptos) ? {} : { conceptos: filas })} />
          {lateral}
        </div>
      </div>
      <div className="ficha-dos">
        <TarjetaDatos titulo="Cotización y situaciones especiales" prueba="ficha-cotizacion" campos={COTIZACION} datos={datos} listas={listas} puede={editable} guardar={guardar} />
        <TarjetaLista titulo="Bonificaciones" prueba="ficha-bonificaciones" filas={(datos.condicion?.bonificaciones as Fila[] | undefined) ?? []} puede={editable} guardar={guardar}
          columnas={[{ col: 'texto', etiqueta: 'Bonificación' }, { col: 'desde', etiqueta: 'Desde', clase: 'fecha' }]} anadir="Añadir bonificación" vacio="Ninguna."
          enviar={(filas) => ({ condicion: { bonificaciones: filas.map(sinVacios) } })} />
        <TarjetaDatos titulo="El contrato en el SEPE" prueba="ficha-sepe" campos={SEPE} datos={datos} listas={listas} puede guardar={guardar} />
        <TarjetaDatos titulo="Antigüedad" prueba="ficha-antiguedad" campos={ANTIGUEDAD} datos={datos} listas={listas} puede guardar={guardar} />
      </div>
      {parte}
    </div>
  )
}

function ComoCobra({ ficha, alCambiar, setHecho }: {
  ficha: Ficha; alCambiar: () => Promise<void>; setHecho: (h: { tono: 'seguro' | 'falta'; texto: string } | null) => void
}) {
  const p = ficha.persona
  const [editando, setEditando] = useState(false)
  const [texto, setTexto] = useState('')
  const [ocupado, setOcupado] = useState(false)
  if (!ficha.privado) return <Tarjeta titulo="Cómo cobra"><p className="s-apoyo">{SOLO_CON_PERMISO}.</p></Tarjeta>

  async function guardar() {
    setOcupado(true); setHecho(null)
    try {
      const r = await ponerIban(p.id, texto)
      setHecho({ tono: 'seguro', texto: r.cambia ? `Guardado: cobrará en ${ibanBonito(r.iban, true)}. Queda en el historial con tu nombre y la hora.` : 'Era el mismo IBAN: no ha cambiado nada.' })
      setEditando(false); setTexto('')
      await alCambiar()
    } catch (e) {
      setHecho({ tono: 'falta', texto: e instanceof Error ? e.message : 'No se ha podido guardar el IBAN.' })
    } finally { setOcupado(false) }
  }

  return (
    <Tarjeta titulo="Cómo cobra" accion={!editando && <Boton variante="enlace" onClick={() => { setEditando(true); setTexto(p.iban ?? '') }} data-prueba="ficha-iban-cambiar">{p.iban ? 'Cambiar el IBAN' : 'Poner el IBAN'}</Boton>}>
      {!editando && (p.iban
        ? <p className="s-apoyo" data-prueba="ficha-iban">Transferencia a <strong>{ibanBonito(p.iban)}</strong></p>
        : <p className="s-apoyo" data-prueba="ficha-iban"><Falta>Falta su IBAN</Falta></p>)}
      {editando && (
        <form className="s-persona-iban" onSubmit={(e) => { e.preventDefault(); void guardar() }}>
          <label>
            <span>Su IBAN (cuenta donde cobra)</span>
            <input className="s-control" value={texto} onChange={(e) => setTexto(e.target.value)} autoComplete="off" spellCheck={false}
              placeholder="ES00 0000 0000 0000 0000 0000" data-prueba="ficha-iban-campo" />
          </label>
          <div className="s-persona-iban-botones">
            <Boton variante="principal" type="submit" disabled={ocupado || !texto.trim()} data-prueba="ficha-iban-guardar">{ocupado ? 'Guardando…' : 'Guardar'}</Boton>
            <Boton variante="fantasma" onClick={() => setEditando(false)}>Cancelar</Boton>
          </div>
        </form>
      )}
      <p className="s-persona-nota">Solo lo cambia quien tiene el permiso de Laboral, y queda en el historial quién y cuándo. Las nóminas se pagan a esta cuenta.</p>
    </Tarjeta>
  )
}

// ─── Impuestos (IRPF) (pantalla 3) ──────────────────────────────────────────

function Irpf({ ficha, datos, listas, guardar }: Editar & { ficha: Ficha }) {
  const i = ficha.irpf
  if (!ficha.privado || !i) return <Tarjeta titulo="Su IRPF"><p className="s-apoyo">{SOLO_CON_PERMISO}.</p></Tarjeta>
  const m = i.modelo_145
  return (
    <div className="ficha-columna">
    <div className="s-persona-columnas">
      <div className="s-persona-principal">
        <Tarjeta>
          <p className="s-persona-enorme" data-prueba="ficha-irpf">{i.pct != null ? porcentaje(i.pct) : <Falta />}
            {i.nomina_cegid && <Chip tono="neutro">De su nómina de Cegid · {i.nomina_cegid.periodo}</Chip>}</p>
          <p className="s-persona-frase">
            {i.nomina_cegid?.retencion != null
              ? <>En su última nómina de Cegid le retuvimos <strong>{euros(i.nomina_cegid.retencion)}</strong>{i.nomina_cegid.base_irpf != null ? <> sobre <strong>{euros(i.nomina_cegid.base_irpf)}</strong> que cuentan para el IRPF</> : null}.</>
              : 'Es el tipo que puso Cegid en su última nómina.'}
          </p>
        </Tarjeta>
        <Tarjeta titulo="Cómo se ha calculado, paso a paso">
          <p className="s-apoyo"><Chip tono="neutro">Pendiente</Chip> Sumied lo calculará solo, con el mismo cálculo que el programa de Hacienda, cuando haga las nóminas. Hasta entonces, el tipo es el que puso Cegid y no se explica aquí.</p>
        </Tarjeta>
      </div>
      <div className="s-persona-lateral">
        <Tarjeta titulo={<>Sus datos para el IRPF (familia, hijos…) <small className="s-persona-oficial">modelo 145</small></>}>
          {!m ? <p className="s-apoyo" data-prueba="ficha-145"><Falta>Falta: aún no nos los ha dado.</Falta></p> : (
            <dl className="s-persona-datos" data-prueba="ficha-145">
              <Dato etiqueta="Situación familiar" oficial={oficialSiDistinto(m.situacion)}>{m.situacion ? conCodigo(m.situacion) : <Falta />}</Dato>
              <Dato etiqueta="Hijos">{m.hijos === 0 ? 'Ninguno' : m.hijos}</Dato>
              <Dato etiqueta="Ascendientes">{m.ascendientes === 0 ? 'Ninguno a su cargo' : m.ascendientes}</Dato>
              <Dato etiqueta="Discapacidad" oficial={oficialSiDistinto(m.discapacidad)}>{m.discapacidad ? conCodigo(m.discapacidad) : 'No'}</Dato>
              {m.tipo_voluntario != null && <Dato etiqueta="Ha pedido un tipo más alto">{porcentaje(m.tipo_voluntario)}</Dato>}
            </dl>
          )}
          {m && <p className="s-persona-nota">{m.firmado_at ? `Lo firmó el ${fecha(m.firmado_at)}.` : 'Sin firmar.'} Vale desde el {fecha(m.efecto_desde)}.</p>}
        </Tarjeta>
      </div>
    </div>
    {datos && (
      <div className="ficha-dos">
        <TarjetaDatos titulo="Su modelo 145" prueba="ficha-145-datos" campos={MODELO_145} datos={datos} listas={listas} puede guardar={guardar} />
        <TarjetaLista titulo="Hijos a su cargo" prueba="ficha-hijos" filas={(datos.modelo_145?.hijos as Fila[] | undefined) ?? []} puede guardar={guardar}
          columnas={[{ col: 'nacimiento', etiqueta: 'Año de nacimiento' }, { col: 'adopcion', etiqueta: 'Año de adopción' }, { col: 'discapacidad', etiqueta: 'Discapacidad', opciones: DISC145 }, { col: 'ayuda', etiqueta: 'Necesita ayuda', clase: 'sino' }, { col: 'entero', etiqueta: 'Cuenta entero', clase: 'sino' }]}
          anadir="Añadir un hijo" vacio="Ninguno." enviar={(filas) => ({ modelo_145: { hijos: filas.map(sinVacios) } })} />
        <TarjetaLista titulo="Padres o abuelos a su cargo" prueba="ficha-mayores" filas={(datos.modelo_145?.ascendientes as Fila[] | undefined) ?? []} puede guardar={guardar}
          columnas={[{ col: 'nacimiento', etiqueta: 'Año de nacimiento' }, { col: 'discapacidad', etiqueta: 'Discapacidad', opciones: DISC145 }, { col: 'ayuda', etiqueta: 'Necesita ayuda', clase: 'sino' }, { col: 'conviven', etiqueta: 'Con cuántos convive' }]}
          anadir="Añadir uno" vacio="Ninguno." enviar={(filas) => ({ modelo_145: { ascendientes: filas.map(sinVacios) } })} />
        {datos.condicion && <TarjetaDatos titulo="Límites del porcentaje" prueba="ficha-limites" campos={LIMITES} datos={datos} listas={listas} puede={!ficha.contrato?.baja} guardar={guardar} />}
      </div>
    )}
    <TodaviaNo titulo="Certificado de retenciones" que="El de cada año, para su declaración." cuando="los modelos de Hacienda" />
    </div>
  )
}

const sinVacios = (f: Fila): Fila => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== null && v !== undefined && v !== ''))
const sinCambios = (nuevos: Fila[], antes: Datos['conceptos']) => JSON.stringify(nuevos.map((c) => [c.codigo, c.nombre, Number(c.importe), c.periodicidad || 'mes']))
  === JSON.stringify(antes.map((c) => [c.codigo, c.nombre ?? c.codigo, Number(c.importe), c.periodicidad]))

// ─── Quién es ───────────────────────────────────────────────────────────────

function QuienEs({ ficha, datos, listas, guardar }: Editar & { ficha: Ficha }) {
  if (!datos) return <Caja><p className="ficha-vacio">{ficha.privado ? 'Leyendo sus datos…' : `${SOLO_CON_PERMISO}.`}</p></Caja>
  const t = (titulo: string, prueba: string, campos: typeof QUIEN_ES) => <TarjetaDatos titulo={titulo} prueba={prueba} campos={campos} datos={datos} listas={listas} puede guardar={guardar} />
  return (
    <div className="ficha-dos">
      {t('Quién es', 'ficha-quien', QUIEN_ES)}
      {t('Domicilio por partes', 'ficha-domicilio', DOMICILIO)}
      {t('Nombre y documento', 'ficha-documento', DOCUMENTO)}
      {t('Otros datos personales', 'ficha-otros', OTROS)}
      {t('Más cuentas y contabilidad', 'ficha-cuentas', CUENTAS)}
      <Foto ficha={ficha} guardar={guardar} />
    </div>
  )
}

function Foto({ ficha, guardar }: { ficha: Ficha; guardar: Guardar }) {
  const [fallo, setFallo] = useState('')
  const poner = async (foto: string | null) => setFallo((await guardar({ persona: { photo: foto } })) ?? '')
  return (
    <Caja titulo="Su foto" prueba="ficha-foto">
      <div className="alta-foto">
        {ficha.persona.foto ? <img src={ficha.persona.foto} alt="Su foto" /> : <Avatar nombre={ficha.persona.nombre} />}
        <label className="s-boton s-boton-secundario alta-foto-boton">
          {ficha.persona.foto ? 'Cambiar la foto' : 'Poner su foto'}
          <input type="file" accept="image/*" onChange={(e) => {
            const f = e.target.files?.[0]; e.target.value = ''
            if (f) void reducir(f).then(poner, () => setFallo('No se ha podido leer esa imagen. Prueba con un JPG o PNG.'))
          }} />
        </label>
        {ficha.persona.foto && <Boton variante="fantasma" onClick={() => void poner(null)}>Quitar</Boton>}
      </div>
      {fallo && <p className="s-aviso-lista" data-tono="falta" role="alert">{fallo}</p>}
    </Caja>
  )
}

// ─── Nóminas y coste ────────────────────────────────────────────────────────

function Nominas({ ficha }: { ficha: Ficha }) {
  const n = ficha.salario?.nomina_cegid
  return (
    <div className="ficha-columna">
      <Caja titulo="Su última nómina de Cegid">
        {!ficha.privado ? <p className="ficha-vacio">{SOLO_CON_PERMISO}.</p> : !n ? <p className="ficha-vacio">No hay ninguna nómina suya traída de Cegid.</p> : (
          <dl className="ficha-datos">
            <div><dt>Mes</dt><dd>{n.periodo}</dd></div>
            <div><dt>Bruto</dt><dd>{euros(n.bruto)}</dd></div>
            <div><dt>Le llega al banco</dt><dd>{euros(n.liquido)}</dd></div>
            <div><dt>IRPF retenido</dt><dd>{euros(n.retencion)}</dd></div>
            <div><dt>Le cuesta a la empresa</dt><dd>{euros(n.coste)}</dd></div>
          </dl>
        )}
      </Caja>
      <TodaviaNo titulo="La nómina de cada mes, línea a línea" que="Por mes y por contrato: conceptos, bases, Seguridad Social, IRPF, días y vacaciones." cuando="las nóminas de Cegid primero y el cálculo propio después" />
      <TodaviaNo titulo="Lo que paga la empresa y el coste del año" que="Cada línea con su base y su porcentaje, y el total del año." cuando="el coste por trabajador" />
    </div>
  )
}

// ─── Documentos e historia ─────────────────────────────────────────────────────

function Papeles({ ficha, docs, datos }: { ficha: Ficha; docs: DocumentFile[] | null; datos: Datos | null }) {
  return (
    <div className="ficha-columna">
      <Caja titulo="Sus documentos">
        {docs === null ? <p role="status">Leyendo…</p> : docs.length === 0 ? <p className="ficha-vacio">No tiene ningún documento todavía.</p> : (
          <ul className="ficha-lista">{docs.map((d) => <li key={d.id}><span><small>{fecha(d.createdAt)}</small>{d.name}</span></li>)}</ul>
        )}
        <p><Link to={fichaDeAntes(ficha.persona.id)}>Añadir o ver documentos en la ficha de antes</Link></p>
      </Caja>
      <Caja titulo="Historial de cambios" prueba="ficha-historial">
        {!datos ? <p className="ficha-vacio">{ficha.privado ? 'Leyendo…' : `${SOLO_CON_PERMISO}.`}</p> : datos.historial.length === 0 ? <p className="ficha-vacio">Nada apuntado todavía.</p> : (
          <ul className="ficha-historial">
            {datos.historial.map((c) => (
              <li key={c.id}>
                <b>{nombreDe(c.tabla, c.campo)}</b>
                {c.campo !== 'alta' && c.campo !== 'reingreso' && c.campo !== 'photo' && <span>{enPalabras(c.antes)} → {enPalabras(c.despues)}</span>}
                <small>{[new Date(c.cuando).toLocaleString('es-ES', { timeZone: 'Europe/Madrid', dateStyle: 'short', timeStyle: 'short' }), c.quien, c.motivo].filter(Boolean).join(' · ')}</small>
              </li>
            ))}
          </ul>
        )}
      </Caja>
      <TodaviaNo titulo="Contrato, prórroga y hoja de condiciones" que="Listos para firmar, con los datos de la ficha." cuando="los documentos laborales" />
    </div>
  )
}

/** La foto se guarda reducida (400 px): solo sirve de avatar. */
async function reducir(f: File): Promise<string> {
  const img = await createImageBitmap(f)
  const e = Math.min(1, 400 / Math.max(img.width, img.height))
  const lienzo = document.createElement('canvas')
  lienzo.width = Math.round(img.width * e); lienzo.height = Math.round(img.height * e)
  lienzo.getContext('2d')!.drawImage(img, 0, 0, lienzo.width, lienzo.height)
  return lienzo.toDataURL('image/jpeg', 0.82)
}
