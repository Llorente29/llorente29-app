// src/modules/conta/laboral/alta/AltaPage.tsx
//
// Laboral › Dar de alta, con el aspecto aprobado por Julio el 27/12 (maqueta): los seis datos imprescindibles arriba, el resto en
// cinco bloques con «Faltan N», y a la derecha la tarjeta de la persona, que se rellena sola. Guarda con lab_alta_guardar (ALT1a/b):
// ficha, persona, contrato, condición, salario y 145 en una transacción. NO da acceso, ni PIN, ni cursos, ni toca la cuota, y NO
// comunica nada a la Seguridad Social ni al SEPE: la pantalla lo dice. Lo que depende de un paso futuro se ve como «Todavía no», sin casillas; lo poco usado, plegado (Ampliados.tsx).
// Las reglas de plazos y límites aún están «sin contrastar» con el BOE: la pantalla lo dice.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Banknote, Check, CircleAlert, CreditCard, FilePenLine, GraduationCap, Hourglass, Infinity as SinFin, Info, Percent, Pencil, Plus, Send, ShieldCheck, Trash2, UserRound } from 'lucide-react'
import { rutaFichaPersona } from '@/config/navegacion'
import { useApp } from '@/context/AppContext'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton, Campo, Fecha, Importe, Selector, Texto } from '@/modules/conta/diseno'
import { leerSoyAsesoria } from '@/modules/conta/services/despachoService'
import { Avatar, Caja, PantallaLaboral, Plegado, Segmentado, TarjetasOpcion, TodaviaNo } from '../piezas/Piezas'
import { pestanasLaboral } from '../piezas/pestanas'
import { eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import './alta.css'
import {
  HIJO_VACIO, MAYOR_VACIO, TRAMITES, VACIO, bloqueDe, cargaDe, claveDe, coeficiente, esProduccion, faltaDe, faltaPorBloque, fallosDe, fechaLarga, finDe,
  horasCompletas, nifValido, numeroDe, resultadoDe, salarioDe, totalFalta, type Bloque, type Borrador, type Falta, type Hijo, type Mayor,
  bancoDeIban,
} from './altaForm'
import { CobroAmpliado, ContratoAmpliado, DatosAmpliados, Irpf145Ampliado, LimitesIrpf, PuestoAmpliado } from './Ampliados'
import { buscarPorNif, crearCentro, direccionDeEmpresa, guardarAlta, leerCatalogos, leerTablaConvenio, type Aviso, type RespuestaAlta } from './altaService'

const SI_NO = [{ valor: '', texto: '—' }, { valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }]
const SEXOS = [{ valor: '', texto: '—' }, { valor: 'M', texto: 'Mujer' }, { valor: 'H', texto: 'Hombre' }]
const NIVELES = [{ valor: '', texto: '—' }, ...([
  ['11', 'Primaria sin terminar'], ['12', 'Primaria'], ['22', 'Primera etapa de secundaria'], ['23', 'ESO'], ['32', 'Bachillerato'], ['33', 'Grado medio de FP'],
  ['51', 'Grado superior de FP'], ['55', 'Grado universitario'], ['60', 'Máster'], ['61', 'Doctorado'], ['80', 'Sin estudios'],
] as const).map(([valor, t]) => ({ valor, texto: `${valor} · ${t}` }))]
const DISC145 = [{ valor: '', texto: 'No' }, { valor: '33', texto: 'Del 33 % al 65 %' }, { valor: '65', texto: 'Del 65 % o más' }, { valor: 'AYUDA', texto: 'Necesita ayuda o movilidad reducida' }]
const PAGAS = [{ valor: '', texto: '—' }, { valor: '12', texto: '12 (todo repartido en el mes)' }, { valor: '14', texto: '14' }, { valor: '15', texto: '15' }, { valor: '16', texto: '16' }]
// El campo de la base → el del formulario
const CAMPO: Record<string, string> = { sepe_emitido_el: 'sepeEmitido', sepe_presentado_el: 'sepePresentado', antiguedad_tope: 'antiguedadTope', horario: 'semana', antiguedad_pct: 'antiguedadPct', irpf_min_pct: 'irpfMin', irpf_max_pct: 'irpfMax', fijo_principal: 'fijoPrincipal', rentas_irregulares: 'rentasIrregulares', otros_gastos: 'otrosGastos', prevision_retribucion: 'prevision', fecha_alta: 'alta', fecha_fin: 'fin', horas_semana: 'horasSemana', horas_completa: 'horasCompleta', prueba_dias: 'prueba', coef_parcial: 'horasSemana', clave: 'jornada' }
const BLOQUES: readonly { id: Bloque; titulo: string; icono: typeof UserRound }[] = [
  { id: 'datos', titulo: 'Sus datos', icono: UserRound }, { id: 'contrato', titulo: 'Contrato', icono: FilePenLine },
  { id: 'puesto', titulo: 'Puesto y salario', icono: Banknote }, { id: 'irpf', titulo: 'IRPF', icono: Percent }, { id: 'cobro', titulo: 'Cómo cobra', icono: CreditCard },
]
const MESES_CORTOS = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic']
const fechaCorta = (iso: string): string => { const [a, m, d] = iso.split('-').map(Number); return `${d} ${MESES_CORTOS[m - 1]} ${a}` }
const diasHasta = (hoy: string, alta: string): number => Math.round((Date.parse(alta) - Date.parse(hoy)) / 864e5)

interface Hecho { respuesta: Extract<RespuestaAlta, { ok: true }>; nombre: string; empresa: string; alta: string }

export default function AltaPage() {
  const { accountId } = useCuentaConta()
  const { empresas, activa } = useEmpresas()
  const { locations, refreshStaff } = useApp()
  const navegar = useNavigate()
  const [params] = useSearchParams()
  const hoy = hoyEnMadrid()
  const [b, setB] = useState<Borrador>(() => ({ ...VACIO, empresa: params.get('empresa') ?? activa?.id ?? '', nombre: params.get('nombre') ?? '' }))
  const [errores, setErrores] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [hecho, setHecho] = useState<Hecho | null>(null)
  const [ya, setYa] = useState<{ id: string; nombre: string; activo: boolean } | null>(null)
  const [pregunta, setPregunta] = useState<Extract<RespuestaAlta, { reingreso_posible: true }> | null>(null)
  const [bloque, setBloque] = useState<Bloque | null>(() => (window.matchMedia?.('(min-width: 1000px)').matches ? 'puesto' : null))
  const [nifMirado, setNifMirado] = useState('')
  const centroCreado = useRef<{ empresa: string; id: string } | null>(null)
  const soy = useLeer(accountId ? () => leerSoyAsesoria(accountId) : null, `${accountId}:alta-soy`)
  const cat = useLeer(accountId ? () => leerCatalogos(accountId) : null, `${accountId}:alt1b-cat`)

  const cambiar = <K extends keyof Borrador>(k: K, v: Borrador[K]) => { setB((x) => ({ ...x, [k]: v, ...(k === 'convenio' && v !== x.convenio ? { categoria: '' } : {}) })); setErrores((e) => (e[k as string] ? { ...e, [k as string]: '' } : e)) }
  const empresa = empresas.find((e) => e.id === b.empresa) ?? null
  const centros = useMemo(() => locations.filter((l) => l.companyId === b.empresa && l.active), [locations, b.empresa])
  const convenio = cat.datos?.convenios.find((c) => c.codigo === b.convenio) ?? null
  const tabla = useLeer(accountId && b.convenio ? () => leerTablaConvenio(accountId, b.convenio) : null, `${accountId}:alta-tabla:${b.convenio}`)
  const categorias = b.convenio ? [...new Map((tabla.datos ?? []).map((x) => [x.categoria, x.categoriaNombre])).entries()] : []
  const ampliado = { b, cambiar, errores }
  const clave = claveDe(b)
  const claveTexto = cat.datos?.claves.find((c) => c.codigo === clave)?.texto ?? ''
  const completa = horasCompletas(b, convenio?.horasDia ?? null)
  const coef = b.jornada === 'parcial' ? coeficiente(b, completa) : null
  const sal = salarioDe(b)
  const falta = faltaDe(b)
  const futuro = b.alta !== '' && b.alta > hoy

  // La dirección de la empresa, para el centro «Sede» que se crea si no tiene ninguno.
  useEffect(() => {
    if (!b.empresa || centros.length > 0) return
    let vivo = true
    void direccionDeEmpresa(b.empresa).then((d) => { if (vivo) setB((x) => (x.centroDireccion ? x : { ...x, centroDireccion: d })) }, () => undefined)
    return () => { vivo = false }
  }, [b.empresa, centros.length])

  async function mirarNif() {
    setYa(null); setPregunta(null); setNifMirado('')
    try {
      setYa(await buscarPorNif(b.empresa, b.nif))
      if (b.empresa && nifValido(b.nif)) setNifMirado(b.nif)
    } catch { setYa(null) }
  }

  async function guardar(reingreso = false) {
    setError(''); setPregunta(null)
    const fallos = fallosDe(b, convenio?.horasDia ?? null)
    if (fallos.length > 0) {
      setErrores(Object.fromEntries(fallos.map((f) => [f.campo, f.mensaje])))
      const donde = bloqueDe(fallos.map((f) => f.campo)); if (donde) setBloque(donde)
      setError(`Falta o está mal: ${fallos.map((f) => f.mensaje.replace(/\.$/, '').replace(/^./, (c) => c.toLowerCase())).join(' · ')}.`)
      return
    }
    setGuardando(true)
    try {
      // Sin centros en la empresa: se crea «Sede» con su dirección (a la vista en el formulario). Una sola vez aunque se reintente.
      let centroId: string | null = b.centro || null
      if (!centroId && centros.length === 0 && accountId && b.centroNuevo.trim()) {
        if (centroCreado.current?.empresa !== b.empresa) centroCreado.current = { empresa: b.empresa, id: await crearCentro(accountId, b.empresa, b.centroNuevo, b.centroDireccion) }
        centroId = centroCreado.current.id
      }
      const r = await guardarAlta(cargaDe(b, { centroId, convenioHorasDia: convenio?.horasDia ?? null, reingreso }))
      if (r.ok) {
        await refreshStaff().catch(() => undefined)
        setHecho({ respuesta: r, nombre: b.nombre.trim(), empresa: empresa?.nombre ?? '', alta: b.alta })
      } else if ('faltan' in r) {
        setErrores(Object.fromEntries(r.faltan.map((f) => [CAMPO[f.campo] ?? f.campo, f.mensaje])))
        const donde = bloqueDe(r.faltan.map((f) => CAMPO[f.campo] ?? f.campo)); if (donde) setBloque(donde)
        setError(`No se ha guardado: ${r.faltan.map((f) => f.mensaje.replace(/\.$/, '')).join(' · ')}.`)
      } else if ('repetido' in r) {
        setYa({ id: r.employee_id, nombre: r.nombre, activo: true })
        setError(`No se ha guardado: ${r.mensaje}`)
      } else {
        setYa({ id: r.employee_id, nombre: r.nombre, activo: false })
        setPregunta(r)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se ha dado de alta. Vuelve a intentarlo.')
    } finally {
      setGuardando(false)
    }
  }

  function otraAlta() {
    setHecho(null); setYa(null); setError(''); setErrores({}); setNifMirado(''); setBloque(null); centroCreado.current = null
    setB({ ...VACIO, empresa: b.empresa })
  }

  const pestanas = pestanasLaboral(soy.datos?.asesoria === true)
  const nombre = (hecho?.nombre ?? b.nombre).trim()
  const pila = nombre.split(/\s+/)[0] ?? ''
  const altaDe = hecho?.alta ?? b.alta
  const fin = finDe(b)
  const porBloque = faltaPorBloque(falta)

  // ───────── La tarjeta de la persona ─────────
  const tramites = (porTramite: Falta) => (
    <ul className="alta-tramites">
      {TRAMITES.filter((t) => t.clave !== 'pago' || b.pago === 'transferencia').map((t) => {
        const q = porTramite[t.clave]
        return (
          <li key={t.clave}>
            <div><b>{t.titulo}</b><small>{q.length ? `Falta: ${q.join(', ')}` : 'Todo listo'}</small></div>
            <span className="alta-puntos" aria-hidden="true">{Array.from({ length: t.pide }, (_, i) => <i key={i} data-si={i < t.pide - q.length || undefined} />)}</span>
          </li>
        )
      })}
    </ul>
  )
  const tarjeta = (cab: string, porTramite: Falta, boton: ReactNode, pie: ReactNode) => (
    <aside className="alta-cred" aria-label="Resumen del alta" data-prueba="alta-resumen">
      <p className="alta-cred-cab"><i aria-hidden="true" />{cab}</p>
      <div className="alta-cred-cuerpo">
        {b.foto ? <img className="alta-cred-foto" src={b.foto} alt="" /> : <Avatar nombre={nombre} grande />}
        <h2>{nombre || 'Nombre y apellidos'}</h2>
        <p className="alta-cred-nif">{b.nif.trim() ? `${b.nif.trim().toUpperCase()} · ` : ''}{empresa?.nombre ?? hecho?.empresa ?? 'Sin empresa'}</p>
        <dl className="alta-cred-datos">
          <div><dt>Contrato</dt><dd>{b.tipo === 'indefinido' ? 'Indefinido' : b.tipo === 'temporal' ? 'Temporal' : 'Formativo'}</dd><dd className="alta-peq">{clave ? `clave ${clave}` : 'falta la jornada'}{fin ? ` · hasta el ${fechaCorta(fin)}` : ''}</dd></div>
          <div><dt>Jornada</dt><dd>{b.jornada === 'parcial' ? 'Parcial' : b.jornada === 'completa' ? 'Completa' : 'Sin elegir'}</dd>
            <dd className="alta-peq">{b.jornada === 'parcial' && numeroDe(b.horasSemana) !== null ? `${numeroDe(b.horasSemana)} h a la semana` : b.jornada === 'completa' && completa ? `${completa} h a la semana` : ''}</dd></div>
          <div><dt>Empieza</dt><dd>{altaDe ? fechaCorta(altaDe) : 'Sin fecha'}</dd>
            <dd className="alta-peq">{!altaDe ? '' : diasHasta(hoy, altaDe) > 1 ? `dentro de ${diasHasta(hoy, altaDe)} días` : diasHasta(hoy, altaDe) === 1 ? 'mañana' : diasHasta(hoy, altaDe) === 0 ? 'hoy' : 'ya ha empezado'}</dd></div>
          <div data-prueba="alta-resumen-salario"><dt>Salario bruto</dt><dd>{sal ? eurosExactos(sal.guardado.importe) : 'Sin poner'}</dd>
            <dd className="alta-peq">{sal ? `${sal.guardado.periodicidad === 'mes' ? 'al mes' : 'por paga'}${b.pagas ? ` · ${b.pagas} pagas` : ''}${sal.anual !== null ? ` · ${eurosExactos(sal.anual)} al año` : ''}` : ''}</dd></div>
        </dl>
        {boton}
        <div className="alta-tramites-caja">
          <p className="alta-tramites-titulo"><b>Listo para cada trámite</b><span data-prueba="alta-resumen-falta">{totalFalta(porTramite) === 0 ? 'todo completo' : totalFalta(porTramite) === 1 ? 'falta 1 dato' : `faltan ${totalFalta(porTramite)} datos`}</span></p>
          {tramites(porTramite)}
        </div>
        {pie}
      </div>
    </aside>
  )

  // ───────── Hecho ─────────
  if (hecho) {
    const r = hecho.respuesta
    const deBase = (r.falta ?? null) as Parameters<typeof resultadoDe>[4]
    const total = deBase?.total ?? 0
    const enBase = (k: keyof Falta) => ((deBase as unknown as Record<string, { nombre: string }[]> | null)?.[k === 'seguridadSocial' ? 'seguridad_social' : k] ?? []).map((x) => x.nombre.toLowerCase())
    const porTramite: Falta = { seguridadSocial: enBase('seguridadSocial'), sepe: enBase('sepe'), nomina: enBase('nomina'), irpf: enBase('irpf'), pago: enBase('pago') }
    return (
      <PantallaLaboral prueba="alta-hecha" pestanas={pestanas} actual="alta"
        sobreTitulo={<span className="alta-bien" aria-hidden="true"><Check size={38} /></span>}
        titulo={<><b>{pila}</b> ya está de alta en {hecho.empresa}</>}
        apoyo={resultadoDe(hecho.nombre, hecho.empresa, hecho.alta, hoy, deBase)}>
        <div className="alta-rejilla-pantalla">
          <div className="alta-izq">
            <Caja titulo="Lo siguiente">
              <div className="alta-siguiente">
                <div data-tono="sol">
                  <Send size={26} aria-hidden="true" /><b>Comunica el alta en Cegid</b>
                  <span>Seguridad Social antes de que empiece y contrato en el SEPE. Sumied todavía no lo envía.</span>
                </div>
                <div>
                  <Pencil size={26} aria-hidden="true" /><b>{total === 0 ? 'Su ficha está completa' : total === 1 ? 'Falta 1 dato' : `Faltan ${total} datos`}</b>
                  <span>Los tienes en su tarjeta, trámite a trámite. Se completan en su ficha.</span>
                  <Boton variante="principal" onClick={() => navegar(rutaFichaPersona(r.employee_id))} data-prueba="alta-ver-ficha">Ver su ficha</Boton>
                </div>
                <div>
                  <Plus size={26} aria-hidden="true" /><b>¿Entra alguien más?</b>
                  <span>La empresa se queda elegida y empiezas con el NIF.</span>
                  <Boton onClick={otraAlta} data-prueba="alta-otra">Otra alta en {hecho.empresa}</Boton>
                </div>
              </div>
              {r.reingreso && <p className="alta-nota">Contrato {r.numero} abierto en su misma ficha.</p>}
              {r.avisos.length > 0 && (
                <div className="alta-avisos">
                  <ul data-prueba="alta-avisos" aria-label="Avisos">{r.avisos.map((a: Aviso) => <li key={a.codigo}><CircleAlert size={18} aria-hidden="true" />{a.texto}</li>)}</ul>
                  <p>Estos avisos salen de plazos y límites que aún no se han contrastado con el BOE: orientan, no sustituyen la norma. Avisan, no impiden nada.</p>
                </div>
              )}
              {total > 0 && (
                <ul className="alta-falta-lista" data-prueba="alta-falta-lista">
                  {TRAMITES.map(({ clave: k, titulo }) => (porTramite[k].length > 0 ? <li key={k}><b>{titulo}:</b> {porTramite[k].join(', ')}</li> : null))}
                </ul>
              )}
            </Caja>
            <Caja className="alta-sin-cambios">
              <ShieldCheck size={24} aria-hidden="true" />
              <div><b>Qué no ha cambiado</b><p>La cuota de gestión laboral del cliente sigue igual y nadie ha recibido ningún acceso ni correo.</p></div>
            </Caja>
          </div>
          {tarjeta('De alta en Sumied', porTramite, null, null)}
        </div>
      </PantallaLaboral>
    )
  }

  const campoDe = (k: keyof Borrador) => errores[k as string] || undefined
  const texto = (k: keyof Borrador, etiqueta: string, extra: { ayuda?: string; type?: string; placeholder?: string; inputMode?: 'numeric' | 'decimal' | 'email' | 'tel' } = {}) => (
    <Campo etiqueta={etiqueta} error={campoDe(k)} ayuda={extra.ayuda}>
      {(p) => <Texto {...p} valor={String(b[k])} alCambiar={(v) => cambiar(k, v as never)} type={extra.type} placeholder={extra.placeholder} inputMode={extra.inputMode} data-prueba={`alta-${k}`} />}
    </Campo>
  )
  const lista = (k: keyof Borrador, etiqueta: string, opciones: { valor: string; texto: string }[], ayuda?: string) => (
    <Campo etiqueta={etiqueta} error={campoDe(k)} ayuda={ayuda}>
      {(p) => <Selector {...p} valor={String(b[k])} alCambiar={(v) => cambiar(k, v as never)} opciones={opciones} data-prueba={`alta-${k}`} />}
    </Campo>
  )
  const cargado = cat.datos
  const opc = (xs: { codigo: string; texto: string }[] | undefined) => [{ valor: '', texto: '—' }, ...(xs ?? []).map((x) => ({ valor: x.codigo, texto: `${x.codigo} · ${x.texto}` }))]

  const lineaFecha = !b.alta ? undefined : futuro ? `Empieza el ${fechaLarga(b.alta)}: no cuenta como trabajador de hoy` : b.alta === hoy ? 'Cuenta desde hoy' : 'Ya ha empezado'
  const ayudaNif = !b.nif.trim() ? 'Empieza por aquí: miramos si ya consta' : ya ? 'Ya consta en Sumied' : nifMirado === b.nif ? 'No consta todavía: ficha nueva' : 'Al salir del campo se mira si ya consta.'
  const titulo = !pila ? <>¿Quién <b>empieza?</b></>
    : !b.alta ? <>¿Cuándo empieza <b>{pila}?</b></>
      : <>{pila} {b.alta < hoy ? 'empezó' : 'empieza'} <b>{b.alta === hoy ? 'hoy' : `el ${fechaLarga(b.alta).replace(/ de \d{4}$/, '')}`}</b></>
  const horas = b.jornada === 'parcial' ? numeroDe(b.horasSemana) : completa
  const llenado = b.jornada === '' ? 0 : b.jornada === 'completa' ? 100 : completa && horas ? Math.min(100, Math.round((horas / completa) * 100)) : 0

  const casilla = (etiqueta: string, v: boolean, alCambiar: (v: boolean) => void, prueba: string) => (
    <label className="alta-casilla"><input type="checkbox" checked={v} onChange={(e) => alCambiar(e.target.checked)} data-prueba={prueba} />{etiqueta}</label>
  )
  const hijo = (i: number, x: Partial<Hijo>) => cambiar('hijos', b.hijos.map((h, j) => (j === i ? { ...h, ...x } : h)))
  const mayor = (i: number, x: Partial<Mayor>) => cambiar('mayores', b.mayores.map((h, j) => (j === i ? { ...h, ...x } : h)))

  return (
    <PantallaLaboral prueba="laboral-alta" pestanas={pestanas} actual="alta" titulo={titulo}
      apoyo="Seis datos y queda en Sumied. Lo demás puedes ponerlo ahora o cuando te lo manden.">
      <div className="alta-rejilla-pantalla">
        <div className="alta-izq">
          {error && <p className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="alta-error">{error}</p>}
          {cat.error && <p className="s-aviso-lista" data-tono="falta" role="alert">{cat.error}</p>}
          {pregunta && (
            <Caja className="alta-pregunta" titulo={pregunta.mensaje}
              apoyo={`${pregunta.fecha_baja ? `Su última baja fue el ${fechaLarga(pregunta.fecha_baja)}. ` : ''}Se abre un contrato nuevo en su misma ficha, nunca otra ficha.`}>
              <span className="s-laboral-acciones">
                <Boton variante="principal" onClick={() => void guardar(true)} disabled={guardando} data-prueba="alta-reingreso">Abrir contrato nuevo</Boton>
                <Boton onClick={() => navegar(rutaFichaPersona(pregunta.employee_id))}>Ver su ficha</Boton>
              </span>
            </Caja>
          )}

          <Caja titulo="Lo imprescindible">
            <div className="alta-g2">
              <Campo etiqueta="NIF o NIE" error={campoDe('nif')} ayuda={ayudaNif}>
                {(p) => <Texto {...p} valor={b.nif} alCambiar={(v) => cambiar('nif', v)} onBlur={() => void mirarNif()} autoComplete="off" data-prueba="alta-nif" />}
              </Campo>
              {texto('nombre', 'Nombre y apellidos')}
              <Campo etiqueta="Empresa" error={campoDe('empresa')}>
                {(p) => <Selector {...p} valor={b.empresa} alCambiar={(v) => { setB((x) => ({ ...x, empresa: v, centro: '', centroNuevo: VACIO.centroNuevo, centroDireccion: '', cuentaCotizacion: '', codigoTrabajador: '', cuentaContable: '' })); setYa(null); setNifMirado(''); centroCreado.current = null }}
                  opciones={[{ valor: '', texto: 'Elige la empresa…' }, ...empresas.map((e) => ({ valor: e.id, texto: e.nombre }))]} data-prueba="alta-empresa" />}
              </Campo>
              <Campo etiqueta="Fecha de alta" error={campoDe('alta')} ayuda={lineaFecha}>
                {(p) => <Fecha {...p} valor={b.alta} alCambiar={(v) => cambiar('alta', v)} data-prueba="alta-alta" />}
              </Campo>
            </div>
            {ya && (
              <div className="alta-ya" role="status">
                <Info size={20} aria-hidden="true" />
                <span>{ya.activo ? `${ya.nombre} ya está de alta en esta empresa.` : `${ya.nombre} está de baja en esta empresa: se abrirá un contrato nuevo en su misma ficha.`}</span>
                <Boton onClick={() => navegar(rutaFichaPersona(ya.id))}>Ver su ficha</Boton>
              </div>
            )}
            <TarjetasOpcion etiqueta="Tipo de contrato" prueba="alta-tipo" valor={b.tipo} alElegir={(v) => cambiar('tipo', v)}
              opciones={[
                { valor: 'indefinido', titulo: 'Indefinido', texto: 'Sin fecha de fin.', icono: <SinFin size={22} /> },
                { valor: 'temporal', titulo: 'Temporal', texto: 'Para un pico de trabajo.', icono: <Hourglass size={22} /> },
                { valor: 'formativo', titulo: 'Formativo', texto: 'Prácticas o estudios con trabajo.', icono: <GraduationCap size={22} /> },
              ]} />
            {b.tipo !== 'indefinido' && (
              <div className="alta-g2">
                {b.tipo === 'formativo' && lista('formativo', 'Modalidad', [{ valor: 'alternancia', texto: 'En alternancia: de 3 meses a 2 años' }, { valor: 'practica', texto: 'Prácticas: de 6 meses a 1 año' }])}
                {b.tipo === 'temporal' && esProduccion(clave || '402') && lista('motivo', 'Motivo', [{ valor: '', texto: '—' }, { valor: 'imprevisible', texto: 'Imprevisible: hasta 6 meses' }, { valor: 'previsible', texto: 'Previsible: 90 días al año, no seguidos' }])}
                <Campo etiqueta="Fin previsto" error={campoDe('fin')} ayuda={!b.fin && fin ? `Sale de la duración: ${fechaLarga(fin)}` : undefined}>{(p) => <Fecha {...p} valor={b.fin} alCambiar={(v) => cambiar('fin', v)} data-prueba="alta-fin" />}</Campo>
                {texto('meses', 'O dura: meses', { inputMode: 'numeric', ayuda: 'Pon el fin o la duración, lo que tengas.' })}
                {texto('dias', 'y días', { inputMode: 'numeric' })}
              </div>
            )}
            <div className="alta-jornada">
              <Segmentado etiqueta="Jornada" prueba="alta-jornada" valor={b.jornada} alElegir={(v) => cambiar('jornada', v)} opciones={[{ valor: 'completa', texto: 'Completa' }, { valor: 'parcial', texto: 'Parcial' }]} />
              {b.jornada === 'parcial' && texto('horasSemana', 'Horas a la semana', { inputMode: 'decimal' })}
              {b.jornada === 'parcial' && !convenio?.horasDia && texto('horasCompleta', 'De un total de', { inputMode: 'decimal', ayuda: 'Sin convenio con horas al día, hace falta.' })}
              <p className="alta-horas" data-prueba="alta-coeficiente">
                <b>{b.jornada === '' ? 'Elige la jornada' : horas !== null ? `${String(horas).replace('.', ',')} h a la semana` : b.jornada === 'completa' ? 'Jornada completa' : 'Jornada parcial'}</b>
                <span>{b.jornada === 'completa' ? (horas !== null ? 'Jornada completa' : 'Las horas las marca el convenio.') : coef !== null ? `Coeficiente de parcialidad: ${String(coef).replace('.', ',')}` : ''}</span>
              </p>
              <div className="alta-semana" aria-hidden="true">{['L', 'M', 'X', 'J', 'V'].map((d) => <div key={d}><u><s style={{ height: `${llenado}%` }} /></u>{d}</div>)}</div>
            </div>
            {errores.jornada && <p className="s-aviso-lista" data-tono="falta" role="alert">{errores.jornada}</p>}
          </Caja>

          <Caja titulo="Ahora o más adelante" apoyo="Cada bloque prepara un trámite. Con los que dejes en blanco, Sumied te lo recuerda en su ficha.">
            <div className="alta-pestanas-bloque">
              {BLOQUES.map(({ id, titulo: t, icono: I }) => (
                <button key={id} type="button" aria-expanded={bloque === id} data-ok={porBloque[id] === 0 || undefined} onClick={() => setBloque(bloque === id ? null : id)} data-prueba={`alta-bloque-${id}`}>
                  <I size={24} aria-hidden="true" /><b>{t}</b>
                  <small>{porBloque[id] === 0 ? 'Completo' : porBloque[id] === 1 ? 'Falta 1' : `Faltan ${porBloque[id]}`}</small>
                </button>
              ))}
            </div>

            {bloque === 'datos' && (
              <div className="alta-panel">
                <div className="alta-g3">
                  {texto('naf', 'Número de afiliación', { inputMode: 'numeric', ayuda: '12 cifras' })}
                  <Campo etiqueta="Nacimiento" error={campoDe('nacimiento')}>{(p) => <Fecha {...p} valor={b.nacimiento} alCambiar={(v) => cambiar('nacimiento', v)} data-prueba="alta-nacimiento" />}</Campo>
                  {lista('sexo', 'Sexo', SEXOS)}
                  {lista('nacionalidad', 'Nacionalidad', opc(cargado?.paises))}
                  {lista('nivelFormativo', 'Nivel formativo', NIVELES)}
                  {texto('discapacidad', 'Discapacidad (%)', { inputMode: 'decimal' })}
                  {texto('telefono', 'Móvil', { type: 'tel', inputMode: 'tel' })}
                  {texto('correo', 'Correo', { type: 'email', inputMode: 'email' })}
                  {texto('domicilio', 'Domicilio')}
                  {texto('cp', 'Código postal', { inputMode: 'numeric' })}
                  {texto('poblacion', 'Municipio')}
                  {texto('provincia', 'Provincia')}
                </div>
                <DatosAmpliados {...ampliado} />
              </div>
            )}

            {bloque === 'contrato' && (
              <div className="alta-panel">
                <div className="alta-g3">
                  <Campo etiqueta="Clave del contrato" ayuda={clave ? `${clave} · ${claveTexto}` : 'Sale del tipo y la jornada.'}>
                    {(p) => <Selector {...p} valor={b.claveOtra} alCambiar={(v) => cambiar('claveOtra', v)}
                      opciones={[{ valor: '', texto: clave && !b.claveOtra ? `${clave} (según tipo y jornada)` : 'Según tipo y jornada' }, ...(cargado?.claves ?? []).map((c) => ({ valor: c.codigo, texto: `${c.codigo} · ${c.texto}` }))]} data-prueba="alta-clave" />}
                  </Campo>
                  {texto('prueba', 'Período de prueba (días)', { inputMode: 'numeric' })}
                  {lista('cno', 'Ocupación', opc(cargado?.ocupaciones))}
                  {texto('cuentaCotizacion', 'Cuenta de cotización')}
                  <Campo etiqueta="Centro" ayuda={centros.length === 0 && b.empresa ? 'No tiene ninguno: se crea ahora.' : undefined}>
                    {(p) => centros.length > 0
                      ? <Selector {...p} valor={b.centro} alCambiar={(v) => cambiar('centro', v)} opciones={[{ valor: '', texto: 'Sin centro' }, ...centros.map((c) => ({ valor: c.id, texto: c.name }))]} data-prueba="alta-centro" />
                      : <Texto {...p} valor={b.centroNuevo} alCambiar={(v) => cambiar('centroNuevo', v)} data-prueba="alta-centro-nuevo" />}
                  </Campo>
                  {centros.length === 0 && b.empresa && <Campo etiqueta="Dirección del centro">{(p) => <Texto {...p} valor={b.centroDireccion} alCambiar={(v) => cambiar('centroDireccion', v)} data-prueba="alta-centro-direccion" />}</Campo>}
                </div>
                <ContratoAmpliado {...ampliado} catalogos={cargado} />
                <TodaviaNo titulo="El parte de la Seguridad Social" cuando="el envío a la Seguridad Social"
                  que="Tipo de movimiento, si estaba en paro, a quién sustituye, relevo, relación especial y beneficios, rellenos con lo de arriba." />
                <p className="alta-nota"><Info size={18} aria-hidden="true" />Los avisos de plazos y límites (duración del temporal, prueba, SEPE) salen de reglas que aún no se han contrastado con el BOE. Orientan, no sustituyen la norma.</p>
              </div>
            )}

            {bloque === 'puesto' && (
              <div className="alta-panel">
                <div className="alta-g3">
                  {lista('convenio', 'Convenio', [{ valor: '', texto: 'Sin convenio' }, ...(cargado?.convenios ?? []).map((c) => ({ valor: c.codigo, texto: c.nombre }))],
                    convenio?.horasDia ? `Jornada completa: ${completa} h a la semana.` : undefined)}
                  {categorias.length > 0
                    ? <Campo etiqueta="Categoría">{(p) => <Selector {...p} valor={b.categoria} alCambiar={(v) => cambiar('categoria', v)} opciones={[{ valor: '', texto: '—' }, ...categorias.map(([valor, t]) => ({ valor, texto: t }))]} data-prueba="alta-categoria" />}</Campo>
                    : texto('categoria', 'Categoría')}
                  {texto('puesto', 'Puesto')}
                  {lista('grupo', 'Grupo de cotización', opc(cargado?.grupos))}
                  {lista('origenSalario', 'El salario sale de', [{ valor: '', texto: 'Lo pactado' }, { valor: 'convenio', texto: 'El convenio' }])}
                  <Campo etiqueta="Salario bruto (€)" error={campoDe('salario')}>{(p) => <Importe {...p} valor={b.salario} alCambiar={(v) => cambiar('salario', v)} data-prueba="alta-salario" />}</Campo>
                  {lista('periodo', 'El salario es', [{ valor: 'mes', texto: 'Al mes' }, { valor: 'ano', texto: 'Al año' }])}
                  {lista('pagas', 'Pagas al año', PAGAS)}
                  {b.pagas !== '' && b.pagas !== '12' && lista('prorrateadas', '¿Pagas prorrateadas?', SI_NO)}
                  <Campo etiqueta="La antigüedad cuenta desde" error={campoDe('antiguedad')} ayuda="Sin poner nada, la fecha de alta.">
                    {(p) => <Fecha {...p} valor={b.antiguedad} alCambiar={(v) => cambiar('antiguedad', v)} data-prueba="alta-antiguedad" />}
                  </Campo>
                </div>
                {errores.pagas && <p className="s-aviso-lista" data-tono="falta" role="alert">{errores.pagas}</p>}
                {tabla.error && <p className="s-aviso-lista" data-tono="falta" role="alert">{tabla.error}</p>}
                <PuestoAmpliado {...ampliado} tabla={tabla.datos ?? []} />
              </div>
            )}

            {bloque === 'irpf' && (
              <div className="alta-panel">
                <div className="alta-g3">
                  {lista('irpf', 'Modelo 145', [{ valor: 'despues', texto: 'Lo traerá más adelante' }, { valor: 'ahora', texto: 'Ya lo ha traído' }])}
                  {b.irpf === 'ahora' && lista('situacionFamiliar', 'Situación familiar', opc(cargado?.situaciones))}
                  {b.irpf === 'ahora' && b.situacionFamiliar === '2' && texto('nifConyuge', 'NIF del cónyuge')}
                  {b.irpf === 'ahora' && texto('tipoVoluntario', 'Tipo voluntario (%)', { inputMode: 'decimal', ayuda: 'Solo si pide que le retengan más.' })}
                </div>
                {b.irpf === 'ahora' && (
                  <>
                    <Plegado titulo="Hijos a su cargo" resumen="Año de nacimiento o adopción, discapacidad, ayuda y si cuentan enteros." prueba="alta-hijos">
                      {b.hijos.map((h, i) => (
                        <div className="alta-familiar" key={i}>
                          <Campo etiqueta="Año de nacimiento">{(p) => <Texto {...p} valor={h.nacimiento} alCambiar={(v) => hijo(i, { nacimiento: v })} inputMode="numeric" data-prueba="alta-hijo-nacimiento" />}</Campo>
                          <Campo etiqueta="Año de adopción">{(p) => <Texto {...p} valor={h.adopcion} alCambiar={(v) => hijo(i, { adopcion: v })} inputMode="numeric" />}</Campo>
                          <Campo etiqueta="Discapacidad">{(p) => <Selector {...p} valor={h.discapacidad} alCambiar={(v) => hijo(i, { discapacidad: v })} opciones={DISC145} />}</Campo>
                          {casilla('Necesita ayuda', h.ayuda, (v) => hijo(i, { ayuda: v }), 'alta-hijo-ayuda')}
                          {casilla('Cuenta entero', h.entero, (v) => hijo(i, { entero: v }), 'alta-hijo-entero')}
                          <Boton variante="fantasma" onClick={() => cambiar('hijos', b.hijos.filter((_, j) => j !== i))}><Trash2 size={16} aria-hidden="true" /> Quitar</Boton>
                        </div>
                      ))}
                      <Boton onClick={() => cambiar('hijos', [...b.hijos, { ...HIJO_VACIO }])} data-prueba="alta-hijo-anadir">Añadir {b.hijos.length ? 'otro hijo' : 'un hijo'}</Boton>
                    </Plegado>
                    <Plegado titulo="Padres o abuelos a su cargo" resumen="Año de nacimiento, discapacidad, ayuda y con cuántos convive.">
                      {b.mayores.map((m, i) => (
                        <div className="alta-familiar" key={i}>
                          <Campo etiqueta="Año de nacimiento">{(p) => <Texto {...p} valor={m.nacimiento} alCambiar={(v) => mayor(i, { nacimiento: v })} inputMode="numeric" />}</Campo>
                          <Campo etiqueta="Discapacidad">{(p) => <Selector {...p} valor={m.discapacidad} alCambiar={(v) => mayor(i, { discapacidad: v })} opciones={DISC145} />}</Campo>
                          <Campo etiqueta="Con cuántos convive">{(p) => <Texto {...p} valor={m.conviven} alCambiar={(v) => mayor(i, { conviven: v })} inputMode="numeric" />}</Campo>
                          {casilla('Necesita ayuda', m.ayuda, (v) => mayor(i, { ayuda: v }), 'alta-mayor-ayuda')}
                          <Boton variante="fantasma" onClick={() => cambiar('mayores', b.mayores.filter((_, j) => j !== i))}><Trash2 size={16} aria-hidden="true" /> Quitar</Boton>
                        </div>
                      ))}
                      <Boton onClick={() => cambiar('mayores', [...b.mayores, { ...MAYOR_VACIO }])}>Añadir {b.mayores.length ? 'otro' : 'uno'}</Boton>
                    </Plegado>
                    <Plegado titulo="Otras situaciones del modelo 145" resumen="Año, discapacidad, pensión, alimentos, vivienda, mudanza, Ceuta, Melilla o La Palma y otros gastos.">
                      <div className="alta-g3">
                        {lista('discapacidad145', 'Discapacidad', DISC145)}
                        {texto('pension', 'Pensión compensatoria (€)', { inputMode: 'decimal' })}
                        {texto('alimentos', 'Anualidades por alimentos (€)', { inputMode: 'decimal' })}
                        {casilla('Deducción por vivienda', b.vivienda, (v) => cambiar('vivienda', v), 'alta-vivienda')}
                        {casilla('Se ha mudado por el trabajo', b.movilidad, (v) => cambiar('movilidad', v), 'alta-movilidad')}
                        <Irpf145Ampliado {...ampliado} />
                      </div>
                    </Plegado>
                  </>
                )}
                <LimitesIrpf {...ampliado} />
              </div>
            )}

            {bloque === 'cobro' && (
              <div className="alta-panel">
                <div className="alta-g3">
                  {lista('pago', 'Forma de pago', [{ valor: 'transferencia', texto: 'Transferencia' }, { valor: 'otra', texto: 'Otra forma' }])}
                  {b.pago === 'transferencia' && texto('iban', 'IBAN', { placeholder: 'ES00 0000 0000 0000 0000 0000', ayuda: bancoDeIban(b.iban) ? `Banco: ${bancoDeIban(b.iban)}` : undefined })}
                </div>
                <CobroAmpliado {...ampliado} />
                <TodaviaNo titulo="El fichero para el banco" cuando="los pagos al banco" que="En qué remesa va su nómina." />
              </div>
            )}
          </Caja>
        </div>

        {tarjeta('Nueva incorporación', falta,
          <>
            <Boton className="alta-dar" variante="principal" grande ancho onClick={() => void guardar(false)} disabled={guardando} data-prueba="alta-guardar">
              {guardando ? 'Guardando…' : ya && !ya.activo ? 'Abrir contrato nuevo' : pila ? `Dar de alta a ${pila}` : 'Dar de alta'}
            </Boton>
            {error && <span className="alta-nota" role="status">No se ha guardado.</span>}
          </>,
          <p className="alta-cred-pie">Sumied aún no lo comunica a la Seguridad Social ni al SEPE: <b>hazlo en Cegid</b>. No cambia la cuota de gestión laboral del cliente ni crea ningún acceso.</p>)}
      </div>

      <div className="alta-barra-movil">
        <div><b>{pila || 'Nueva persona'}</b><span>{totalFalta(falta) === 0 ? 'todo completo' : `faltan ${totalFalta(falta)} datos`}</span></div>
        <Boton className="alta-dar" variante="principal" onClick={() => void guardar(false)} disabled={guardando} data-prueba="alta-guardar-movil">{guardando ? 'Guardando…' : 'Dar de alta'}</Boton>
      </div>
    </PantallaLaboral>
  )
}
