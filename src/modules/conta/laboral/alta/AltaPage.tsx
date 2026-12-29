// src/modules/conta/laboral/alta/AltaPage.tsx
//
// Laboral › Dar de alta (ASP4): una sola pantalla, con las piezas de Sumied (las mismas de la ficha) y la disposición de la maqueta
// aprobada el 27/12: quién es, domicilio, contrato y salario; a la derecha, dónde cobra, la familia para la retención, la foto y lo
// que falta para cada trámite. Lo que propone Sumied va en azul y lo obligatorio sin poner, en rojo. Guarda con lab_alta_guardar
// (ALT1a/b): ficha, persona, contrato, condición, salario y 145 en una transacción. NO da acceso, ni PIN, ni cursos, ni toca la cuota,
// y NO comunica nada a la Seguridad Social ni al SEPE: la pantalla lo dice.
// Las reglas de plazos y límites aún están «sin contrastar» con el BOE: la pantalla lo dice.

import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { Trash2 } from 'lucide-react'
import { CONTA, rutaConta, rutaFichaPersona } from '@/config/navegacion'
import { useApp } from '@/context/AppContext'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { BotonPulgar, EncabezadoPagina, Migas } from '@/modules/conta/marco/EncabezadoPagina'
import { Boton, Campo, Chip, Fecha, Importe, Selector, Tarjeta, Texto } from '@/modules/conta/diseno'
import { eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import './alta.css'
import {
  HIJO_VACIO, MAYOR_VACIO, TRAMITES, VACIO, cargaDe, claveDe, coeficiente, esProduccion, faltaDe, fallosDe, fechaLarga, finDe,
  horasCompletas, nifValido, numeroDe, resultadoDe, salarioDe, totalFalta, type Borrador, type Falta, type Hijo, type Mayor,
  bancoDeIban,
} from './altaForm'
import { CobroAmpliado, ContratoAmpliado, DatosAmpliados, Foto, Irpf145Ampliado, LimitesIrpf, Mas, PuestoAmpliado } from './Ampliados'
import { buscarPorNif, crearCentro, direccionDeEmpresa, guardarAlta, leerCatalogos, leerTablaConvenio, type Aviso, type RespuestaAlta } from './altaService'

const VIAS = [{ valor: '', texto: '—' }, ...['Calle', 'Avenida', 'Plaza', 'Paseo', 'Camino', 'Carretera', 'Otra'].map((v) => ({ valor: v, texto: v }))]
const SI_NO = [{ valor: '', texto: '—' }, { valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }]
const SEXOS = [{ valor: '', texto: '—' }, { valor: 'Mujer', texto: 'Mujer' }, { valor: 'Hombre', texto: 'Hombre' }]
const NIVELES = [{ valor: '', texto: '—' }, ...([
  ['11', 'Primaria sin terminar'], ['12', 'Primaria'], ['22', 'Primera etapa de secundaria'], ['23', 'ESO'], ['32', 'Bachillerato'], ['33', 'Grado medio de FP'],
  ['51', 'Grado superior de FP'], ['55', 'Grado universitario'], ['60', 'Máster'], ['61', 'Doctorado'], ['80', 'Sin estudios'],
] as const).map(([valor, t]) => ({ valor, texto: `${valor} · ${t}` }))]
const DISC145 = [{ valor: '', texto: 'No' }, { valor: '33', texto: 'Del 33 % al 65 %' }, { valor: '65', texto: 'Del 65 % o más' }, { valor: 'AYUDA', texto: 'Necesita ayuda o movilidad reducida' }]
const PAGAS = [{ valor: '', texto: '—' }, { valor: '12', texto: '12 (todo repartido en el mes)' }, { valor: '14', texto: '14' }, { valor: '15', texto: '15' }, { valor: '16', texto: '16' }]
// El campo de la base → el del formulario
const CAMPO: Record<string, string> = { sepe_emitido_el: 'sepeEmitido', sepe_presentado_el: 'sepePresentado', antiguedad_tope: 'antiguedadTope', horario: 'semana', antiguedad_pct: 'antiguedadPct', irpf_min_pct: 'irpfMin', irpf_max_pct: 'irpfMax', fijo_principal: 'fijoPrincipal', rentas_irregulares: 'rentasIrregulares', otros_gastos: 'otrosGastos', prevision_retribucion: 'prevision', fecha_alta: 'alta', fecha_fin: 'fin', horas_semana: 'horasSemana', horas_completa: 'horasCompleta', prueba_dias: 'prueba', coef_parcial: 'horasSemana', clave: 'jornada' }
/** Los años cumplidos el día del alta (o hoy si aún no hay fecha). */
function edadDe(nacimiento: string, el: string): string {
  if (!nacimiento || nacimiento >= el) return ''
  return String(Number(el.slice(0, 4)) - Number(nacimiento.slice(0, 4)) - (el.slice(5) < nacimiento.slice(5) ? 1 : 0))
}
const OBLIGADOS: readonly [keyof Borrador, string][] = [['empresa', 'la empresa'], ['nombre', 'el nombre'], ['nif', 'el NIF'], ['alta', 'la fecha de alta'], ['jornada', 'la jornada']]
const unir = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} y ${xs[xs.length - 1]}` : xs[0] ?? '')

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
  const [nifMirado, setNifMirado] = useState('')
  const centroCreado = useRef<{ empresa: string; id: string } | null>(null)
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
  // Desde «Completar su ficha» llega el nombre entero: no se parte solo (ALT1c).
  const [nombreEntero, setNombreEntero] = useState(() => !!params.get('nombre'))
  // Si no se guarda, el porqué tiene que verse aunque se haya pulsado desde abajo (móvil).
  const [intento, setIntento] = useState(0)
  const avisos = useRef<HTMLDivElement>(null)
  useEffect(() => { if (error || pregunta) avisos.current?.scrollIntoView({ block: 'nearest' }) }, [intento, error, pregunta])
  /** Nombre y apellidos sueltos: el nombre entero es los tres juntos. */
  const parte = (k: 'nombrePila' | 'apellido1' | 'apellido2', v: string) => {
    setB((x) => {
      const y = { ...x, [k]: v }
      return nombreEntero ? y : { ...y, nombre: [y.nombrePila, y.apellido1, y.apellido2].map((t) => t.trim()).filter(Boolean).join(' ') }
    })
    setErrores((e) => (e.nombre ? { ...e, nombre: '' } : e))
  }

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
    setError(''); setPregunta(null); setIntento((n) => n + 1)
    const fallos = fallosDe(b, convenio?.horasDia ?? null)
    if (fallos.length > 0) {
      setErrores(Object.fromEntries(fallos.map((f) => [f.campo, f.mensaje])))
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
      const r = await guardarAlta(cargaDe(!nombreEntero && !b.apellido1.trim() && !b.apellido2.trim() ? { ...b, nombrePila: '' } : b, { centroId, convenioHorasDia: convenio?.horasDia ?? null, reingreso }))
      if (r.ok) {
        await refreshStaff().catch(() => undefined)
        setHecho({ respuesta: r, nombre: b.nombre.trim(), empresa: empresa?.nombre ?? '', alta: b.alta })
      } else if ('faltan' in r) {
        setErrores(Object.fromEntries(r.faltan.map((f) => [CAMPO[f.campo] ?? f.campo, f.mensaje])))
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
    setHecho(null); setYa(null); setError(''); setErrores({}); setNifMirado(''); setNombreEntero(false); centroCreado.current = null
    setB({ ...VACIO, empresa: b.empresa })
  }

  const nombre = (hecho?.nombre ?? b.nombre).trim()
  const pila = nombre.split(/\s+/)[0] ?? ''
  const fin = finDe(b)
  const aTrabajadores = rutaConta(CONTA.rutas.laboral)
  const migas = <Migas migas={[{ etiqueta: 'Laboral' }, { etiqueta: 'Trabajadores', a: aTrabajadores }, { etiqueta: 'Dar de alta' }]} />

  // ───────── Lo que falta para cada trámite ─────────
  const tramites = (porTramite: Falta) => {
    const n = totalFalta(porTramite)
    return (
      <>
        <p className="alta-cifra" data-prueba="alta-resumen-falta">{n === 0 ? <b>Todo completo</b> : n === 1 ? <><b>Falta 1</b> dato</> : <><b>Faltan {n}</b> datos</>}</p>
        <ul className="alta-tramites">
          {TRAMITES.filter((t) => t.clave !== 'pago' || b.pago === 'transferencia').map((t) => {
            const q = porTramite[t.clave]
            return <li key={t.clave}><b>{t.titulo}</b><span>{q.length ? `${q.length}: ${q.join(', ')}` : 'Todo listo'}</span></li>
          })}
        </ul>
      </>
    )
  }

  // ───────── Hecho ─────────
  if (hecho) {
    const r = hecho.respuesta
    const deBase = (r.falta ?? null) as Parameters<typeof resultadoDe>[4]
    const total = deBase?.total ?? 0
    const enBase = (k: keyof Falta) => ((deBase as unknown as Record<string, { nombre: string }[]> | null)?.[k === 'seguridadSocial' ? 'seguridad_social' : k] ?? []).map((x) => x.nombre.toLowerCase())
    const porTramite: Falta = { seguridadSocial: enBase('seguridadSocial'), sepe: enBase('sepe'), nomina: enBase('nomina'), irpf: enBase('irpf'), pago: enBase('pago') }
    const verFicha = <Boton variante="principal" onClick={() => navegar(rutaFichaPersona(r.employee_id))} data-prueba="alta-ver-ficha">Ver su ficha</Boton>
    return (
      <div className="s-pagina s-alta" data-prueba="alta-hecha">
        {migas}
        <EncabezadoPagina titulo={`${pila} ya está de alta`} sinMigas
          frase={resultadoDe(hecho.nombre, hecho.empresa, hecho.alta, hoy, deBase)}
          principal={verFicha}
          secundarios={<Boton onClick={otraAlta} data-prueba="alta-otra">Otra alta en {hecho.empresa}</Boton>} />
        <BotonPulgar>{verFicha}</BotonPulgar>
        <div className="alta-columnas">
          <div className="alta-columna">
            <Tarjeta titulo="Lo siguiente">
              <p><b>Comunica el alta en Cegid:</b> Seguridad Social antes de que empiece y contrato en el SEPE. Sumied todavía no lo envía.</p>
              <p>{total === 0 ? 'Su ficha está completa.' : `${total === 1 ? 'Falta 1 dato' : `Faltan ${total} datos`}: se completan en su ficha.`}</p>
              {total > 0 && (
                <ul className="alta-falta-lista" data-prueba="alta-falta-lista">
                  {TRAMITES.map(({ clave: k, titulo }) => (porTramite[k].length > 0 ? <li key={k}><b>{titulo}:</b> {porTramite[k].join(', ')}</li> : null))}
                </ul>
              )}
              {r.reingreso && <p className="s-apoyo">Contrato {r.numero} abierto en su misma ficha.</p>}
            </Tarjeta>
            {r.avisos.length > 0 && (
              <Tarjeta titulo="Avisos" tono="duda">
                <ul className="alta-falta-lista" data-prueba="alta-avisos" aria-label="Avisos">{r.avisos.map((a: Aviso) => <li key={a.codigo}>{a.texto}</li>)}</ul>
                <p className="s-apoyo">Estos avisos salen de plazos y límites que aún no se han contrastado con el BOE: orientan, no sustituyen la norma. Avisan, no impiden nada.</p>
              </Tarjeta>
            )}
          </div>
          <div className="alta-columna">
            <Tarjeta titulo="Qué no ha cambiado">
              <p className="s-apoyo">La cuota de gestión laboral del cliente sigue igual y nadie ha recibido ningún acceso ni correo.</p>
            </Tarjeta>
          </div>
        </div>
      </div>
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
  const ayudaNif = !b.nif.trim() ? 'Miramos si ya consta' : ya ? 'Ya consta en Sumied' : nifMirado === b.nif ? 'No consta todavía: ficha nueva' : 'Al salir del campo se mira si ya consta.'
  const horas = b.jornada === 'parcial' ? numeroDe(b.horasSemana) : completa
  const sinPoner = OBLIGADOS.filter(([k]) => !String(b[k]).trim())
  const mal = sinPoner.length > 0 ? `Para guardar falta ${unir(sinPoner.map(([, t]) => t))}` : fallosDe(b, convenio?.horasDia ?? null)[0]?.mensaje
  /** La casilla en la rejilla de doce, con su color si es obligatoria y está vacía, o si la propone Sumied. */
  const en = (ancho: number, contenido: ReactNode, marca?: 'obligado' | 'propuesto') => <div className={`alta-c${ancho}`} data-marca={marca}>{contenido}</div>
  const obligado = (k: keyof Borrador) => (String(b[k]).trim() ? undefined : 'obligado' as const)
  const opcion = <K extends 'tipo' | 'jornada'>(k: K, etiqueta: string, opciones: [Borrador[K], string][]) => (
    <fieldset className="alta-opciones">
      <legend className="s-campo-etiqueta">{etiqueta}</legend>
      {opciones.map(([v, t]) => (
        <label key={v}><input type="radio" name={`alta-${k}`} checked={b[k] === v} onChange={() => cambiar(k, v)} data-prueba={`alta-${k}-${v}`} />{t}</label>
      ))}
    </fieldset>
  )

  const guardarBoton = (prueba: string) => (
    <Boton variante="principal" onClick={() => void guardar(false)} disabled={guardando} data-prueba={prueba}>
      {guardando ? 'Guardando…' : ya && !ya.activo ? 'Abrir contrato nuevo' : 'Guardar'}
    </Boton>
  )
  const casilla = (etiqueta: string, v: boolean, alCambiar: (v: boolean) => void, prueba: string) => (
    <label className="alta-casilla"><input type="checkbox" checked={v} onChange={(e) => alCambiar(e.target.checked)} data-prueba={prueba} />{etiqueta}</label>
  )
  const hijo = (i: number, x: Partial<Hijo>) => cambiar('hijos', b.hijos.map((h, j) => (j === i ? { ...h, ...x } : h)))
  const mayor = (i: number, x: Partial<Mayor>) => cambiar('mayores', b.mayores.map((h, j) => (j === i ? { ...h, ...x } : h)))

  return (
    <div className="s-pagina s-alta" data-prueba="laboral-alta">
      {migas}
      <EncabezadoPagina titulo="Dar de alta" sinMigas
        frase={[empresa?.nombre ?? 'Sin empresa', nombre ? `${nombre}, sin guardar` : 'sin guardar'].join(' · ')}
        derecha={mal ? <Chip tono="falta">{mal}</Chip> : <Chip tono="seguro">Ya se puede guardar</Chip>}
        secundarios={<Boton onClick={() => navegar(aTrabajadores)}>Cancelar</Boton>}
        principal={guardarBoton('alta-guardar')} />
      <BotonPulgar>{guardarBoton('alta-guardar-movil')}</BotonPulgar>
      <div ref={avisos} className="alta-avisos">
        {error && <p className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="alta-error">{error}</p>}
        {cat.error && <p className="s-aviso-lista" data-tono="falta" role="alert">{cat.error}</p>}
        {pregunta && (
          <Tarjeta titulo={pregunta.mensaje} tono="duda"
            apoyo={`${pregunta.fecha_baja ? `Su última baja fue el ${fechaLarga(pregunta.fecha_baja)}. ` : ''}Se abre un contrato nuevo en su misma ficha, nunca otra ficha.`}>
            <div className="alta-acciones">
              <Boton variante="principal" onClick={() => void guardar(true)} disabled={guardando} data-prueba="alta-reingreso">Abrir contrato nuevo</Boton>
              <Boton onClick={() => navegar(rutaFichaPersona(pregunta.employee_id))}>Ver su ficha</Boton>
            </div>
          </Tarjeta>
        )}
      </div>
      {ya && !pregunta && (
        <div className="alta-ya" role="status">
          <span>{ya.activo ? `${ya.nombre} ya está de alta en esta empresa.` : `${ya.nombre} está de baja en esta empresa: se abrirá un contrato nuevo en su misma ficha.`}</span>
          <Boton onClick={() => navegar(rutaFichaPersona(ya.id))}>Ver su ficha</Boton>
        </div>
      )}

      <div className="alta-columnas">
        <div className="alta-columna">
          <Tarjeta titulo="Quién es">
            <div className="alta-rejilla">
              {en(6, <Campo etiqueta="Empresa" error={campoDe('empresa')}>
                {(p) => <Selector {...p} valor={b.empresa} alCambiar={(v) => { setB((x) => ({ ...x, empresa: v, centro: '', centroNuevo: VACIO.centroNuevo, centroDireccion: '', cuentaCotizacion: '', codigoTrabajador: '', cuentaContable: '' })); setYa(null); setPregunta(null); setNifMirado(''); centroCreado.current = null }}
                  opciones={[{ valor: '', texto: 'Elige la empresa…' }, ...empresas.map((e) => ({ valor: e.id, texto: e.nombre }))]} data-prueba="alta-empresa" />}
              </Campo>, obligado('empresa'))}
              {en(3, <Campo etiqueta="NIF o NIE" error={campoDe('nif')} ayuda={ayudaNif}>
                {(p) => <Texto {...p} valor={b.nif} alCambiar={(v) => cambiar('nif', v)} onBlur={() => void mirarNif()} autoComplete="off" data-prueba="alta-nif" />}
              </Campo>, obligado('nif'))}
              {en(3, texto('codigoTrabajador', 'Nº de trabajador', { ayuda: 'El que tiene en Cegid.' }))}
              {nombreEntero ? en(12, texto('nombre', 'Nombre y apellidos'), obligado('nombre')) : (
                <>
                  {en(4, <Campo etiqueta="Nombre" error={campoDe('nombre')}>{(p) => <Texto {...p} valor={b.nombrePila} alCambiar={(v) => parte('nombrePila', v)} data-prueba="alta-nombrePila" />}</Campo>, obligado('nombre'))}
                  {en(4, <Campo etiqueta="Primer apellido">{(p) => <Texto {...p} valor={b.apellido1} alCambiar={(v) => parte('apellido1', v)} data-prueba="alta-apellido1" />}</Campo>)}
                  {en(4, <Campo etiqueta="Segundo apellido">{(p) => <Texto {...p} valor={b.apellido2} alCambiar={(v) => parte('apellido2', v)} data-prueba="alta-apellido2" />}</Campo>)}
                </>
              )}
              {en(3, <Campo etiqueta="Nacimiento" error={campoDe('nacimiento')}>{(p) => <Fecha {...p} valor={b.nacimiento} alCambiar={(v) => cambiar('nacimiento', v)} data-prueba="alta-nacimiento" />}</Campo>)}
              {en(2, <Campo etiqueta="Edad">{(p) => <Texto {...p} valor={edadDe(b.nacimiento, b.alta || hoy)} alCambiar={() => undefined} readOnly tabIndex={-1} />}</Campo>)}
              {en(3, lista('sexo', 'Sexo', SEXOS))}
              {en(4, lista('nacionalidad', 'Nacionalidad', opc(cargado?.paises)))}
              {en(4, texto('naf', 'Nº de la Seguridad Social', { inputMode: 'numeric', ayuda: '12 cifras' }))}
              {en(3, texto('discapacidad', 'Discapacidad (%)', { inputMode: 'decimal' }))}
              {en(5, lista('nivelFormativo', 'Nivel formativo', NIVELES))}
            </div>
            <DatosAmpliados {...ampliado} entero={nombreEntero} />
          </Tarjeta>

          <Tarjeta titulo="Domicilio y contacto">
            <div className="alta-rejilla">
              {en(3, texto('telefono', 'Móvil', { type: 'tel', inputMode: 'tel' }))}
              {en(3, texto('telefonoFijo', 'Teléfono fijo', { type: 'tel', inputMode: 'tel' }))}
              {en(6, texto('correo', 'Correo', { type: 'email', inputMode: 'email' }))}
              {en(3, lista('via', 'Tipo de vía', VIAS))}
              {en(9, texto('domicilio', 'Domicilio'))}
              {en(3, texto('viaNumero', 'Número'))}
              {en(3, texto('viaEscalera', 'Escalera'))}
              {en(3, texto('viaPiso', 'Piso'))}
              {en(3, texto('viaPuerta', 'Puerta'))}
              {en(2, texto('cp', 'Código postal', { inputMode: 'numeric' }))}
              {en(4, texto('poblacion', 'Municipio'))}
              {en(2, texto('municipio', 'Código', { inputMode: 'numeric' }))}
              {en(4, texto('provincia', 'Provincia'))}
            </div>
          </Tarjeta>

          <Tarjeta titulo="Contrato">
            <div className="alta-rejilla">
              {en(6, opcion('tipo', 'Tipo de contrato', [['indefinido', 'Indefinido'], ['temporal', 'Temporal'], ['formativo', 'Formativo']]))}
              {en(6, opcion('jornada', 'Jornada', [['completa', 'Completa'], ['parcial', 'Parcial']]), obligado('jornada'))}
              {errores.jornada && en(12, <p className="s-aviso-lista" data-tono="falta" role="alert">{errores.jornada}</p>)}
              {en(12, <Campo etiqueta="Clave del contrato" ayuda={clave ? `${clave} · ${claveTexto}` : 'Sale del tipo y la jornada.'}>
                {(p) => <Selector {...p} valor={b.claveOtra} alCambiar={(v) => cambiar('claveOtra', v)}
                  opciones={[{ valor: '', texto: clave && !b.claveOtra ? `${clave} · según tipo y jornada` : 'Según tipo y jornada' }, ...(cargado?.claves ?? []).map((c) => ({ valor: c.codigo, texto: `${c.codigo} · ${c.texto}` }))]} data-prueba="alta-clave" />}
              </Campo>, clave && !b.claveOtra ? 'propuesto' : undefined)}
              {b.tipo === 'formativo' && en(6, lista('formativo', 'Modalidad', [{ valor: 'alternancia', texto: 'En alternancia: de 3 meses a 2 años' }, { valor: 'practica', texto: 'Prácticas: de 6 meses a 1 año' }]))}
              {b.tipo === 'temporal' && esProduccion(clave || '402') && en(6, lista('motivo', 'Motivo', [{ valor: '', texto: '—' }, { valor: 'imprevisible', texto: 'Imprevisible: hasta 6 meses' }, { valor: 'previsible', texto: 'Previsible: 90 días al año, no seguidos' }]))}
              {en(3, <Campo etiqueta="Empieza" error={campoDe('alta')} ayuda={lineaFecha}>
                {(p) => <Fecha {...p} valor={b.alta} alCambiar={(v) => cambiar('alta', v)} data-prueba="alta-alta" />}
              </Campo>, obligado('alta'))}
              {b.tipo !== 'indefinido' && (
                <>
                  {en(3, <Campo etiqueta="Acaba" error={campoDe('fin')} ayuda={!b.fin && fin ? `Sale de la duración: ${fechaLarga(fin)}` : undefined}>{(p) => <Fecha {...p} valor={b.fin} alCambiar={(v) => cambiar('fin', v)} data-prueba="alta-fin" />}</Campo>, !b.fin && fin ? 'propuesto' : undefined)}
                  {en(3, texto('meses', 'O dura: meses', { inputMode: 'numeric' }))}
                  {en(3, texto('dias', 'y días', { inputMode: 'numeric' }))}
                </>
              )}
              {b.jornada === 'parcial' && en(3, texto('horasSemana', 'Horas a la semana', { inputMode: 'decimal' }))}
              {b.jornada === 'parcial' && !convenio?.horasDia && en(3, texto('horasCompleta', 'De un total de', { inputMode: 'decimal', ayuda: 'Sin convenio con horas al día, hace falta.' }))}
              {en(3, texto('prueba', 'Período de prueba (días)', { inputMode: 'numeric' }))}
              {en(6, lista('convenio', 'Convenio', [{ valor: '', texto: 'Sin convenio' }, ...(cargado?.convenios ?? []).map((c) => ({ valor: c.codigo, texto: c.nombre }))],
                convenio?.horasDia ? `Jornada completa: ${completa} h a la semana.` : undefined))}
              {en(6, categorias.length > 0
                ? <Campo etiqueta="Categoría">{(p) => <Selector {...p} valor={b.categoria} alCambiar={(v) => cambiar('categoria', v)} opciones={[{ valor: '', texto: '—' }, ...categorias.map(([valor, t]) => ({ valor, texto: t }))]} data-prueba="alta-categoria" />}</Campo>
                : texto('categoria', 'Categoría'))}
              {en(6, lista('grupo', 'Grupo de cotización', opc(cargado?.grupos)))}
              {en(6, texto('puesto', 'Puesto'))}
              {en(6, lista('cno', 'Ocupación', opc(cargado?.ocupaciones)))}
              {en(6, texto('cuentaCotizacion', 'Cuenta de cotización'))}
              {en(6, <Campo etiqueta="Centro" ayuda={centros.length === 0 && b.empresa ? 'No tiene ninguno: se crea ahora.' : undefined}>
                {(p) => centros.length > 0
                  ? <Selector {...p} valor={b.centro} alCambiar={(v) => cambiar('centro', v)} opciones={[{ valor: '', texto: 'Sin centro' }, ...centros.map((c) => ({ valor: c.id, texto: c.name }))]} data-prueba="alta-centro" />
                  : <Texto {...p} valor={b.centroNuevo} alCambiar={(v) => cambiar('centroNuevo', v)} data-prueba="alta-centro-nuevo" />}
              </Campo>, centros.length === 0 && b.empresa ? 'propuesto' : undefined)}
              {centros.length === 0 && b.empresa && en(12, <Campo etiqueta="Dirección del centro">{(p) => <Texto {...p} valor={b.centroDireccion} alCambiar={(v) => cambiar('centroDireccion', v)} data-prueba="alta-centro-direccion" />}</Campo>, 'propuesto')}
              {en(3, <Campo etiqueta="Antigüedad desde" error={campoDe('antiguedad')} ayuda="Sin poner nada, la fecha de alta.">
                {(p) => <Fecha {...p} valor={b.antiguedad} alCambiar={(v) => cambiar('antiguedad', v)} data-prueba="alta-antiguedad" />}
              </Campo>)}
            </div>
            <ContratoAmpliado {...ampliado} catalogos={cargado} />
          </Tarjeta>

          <Tarjeta titulo="Salario">
            <div className="alta-rejilla">
              {en(3, lista('origenSalario', 'El salario sale de', [{ valor: '', texto: 'Lo pactado' }, { valor: 'convenio', texto: 'El convenio' }]))}
              {en(3, <Campo etiqueta="Salario bruto (€)" error={campoDe('salario')}>{(p) => <Importe {...p} valor={b.salario} alCambiar={(v) => cambiar('salario', v)} data-prueba="alta-salario" />}</Campo>)}
              {en(3, lista('periodo', 'El salario es', [{ valor: 'mes', texto: 'Al mes' }, { valor: 'ano', texto: 'Al año' }]))}
              {en(3, lista('pagas', 'Pagas al año', PAGAS))}
              {b.pagas !== '' && b.pagas !== '12' && en(3, lista('prorrateadas', '¿Pagas prorrateadas?', SI_NO))}
            </div>
            {errores.pagas && <p className="s-aviso-lista" data-tono="falta" role="alert">{errores.pagas}</p>}
            {tabla.error && <p className="s-aviso-lista" data-tono="falta" role="alert">{tabla.error}</p>}
            <PuestoAmpliado {...ampliado} tabla={tabla.datos ?? []} />
          </Tarjeta>

          <p className="alta-leyenda"><span data-marca="propuesto" aria-hidden="true" />Propuesto por Sumied<span data-marca="obligado" aria-hidden="true" />Obligatorio</p>
          <p className="s-apoyo">Los avisos de plazos y límites (duración del temporal, prueba, SEPE) salen de reglas que aún no se han contrastado con el BOE: orientan, no sustituyen la norma. El parte de la Seguridad Social y el fichero para el banco siguen pendientes.</p>
        </div>

        <div className="alta-columna">
          <div data-prueba="alta-resumen">
            <Tarjeta titulo="Listo para cada trámite">
              {tramites(falta)}
              <dl className="alta-guardara">
                <div><dt>Contrato</dt><dd>{clave ? `clave ${clave}` : 'falta la jornada'}{fin ? ` · hasta el ${fechaLarga(fin)}` : ''}</dd></div>
                <div data-prueba="alta-coeficiente"><dt>Jornada</dt><dd>{b.jornada === '' ? 'Sin elegir' : horas !== null ? `${String(horas).replace('.', ',')} h a la semana` : b.jornada === 'completa' ? 'Completa' : 'Parcial'}{coef !== null ? ` · coeficiente ${String(coef).replace('.', ',')}` : ''}</dd></div>
                <div data-prueba="alta-resumen-salario"><dt>Salario bruto</dt><dd>{sal ? `${eurosExactos(sal.guardado.importe)} ${sal.guardado.periodicidad === 'mes' ? 'al mes' : 'por paga'}${b.pagas ? ` · ${b.pagas} pagas` : ''}${sal.anual !== null ? ` · ${eurosExactos(sal.anual)} al año` : ''}` : 'Sin poner'}</dd></div>
              </dl>
              <p className="s-apoyo">Sumied aún no lo comunica a la Seguridad Social ni al SEPE: <b>hazlo en Cegid</b>. No cambia la cuota de gestión laboral del cliente ni crea ningún acceso.</p>
            </Tarjeta>
          </div>

          <Tarjeta titulo="Dónde cobra">
            <div className="alta-rejilla">
              {en(12, lista('pago', 'Forma de pago', [{ valor: 'transferencia', texto: 'Transferencia' }, { valor: 'otra', texto: 'Otra forma' }]))}
              {b.pago === 'transferencia' && en(12, texto('iban', 'IBAN', { placeholder: 'ES00 0000 0000 0000 0000 0000', ayuda: bancoDeIban(b.iban) ? `Banco: ${bancoDeIban(b.iban)}` : undefined }))}
            </div>
            <CobroAmpliado {...ampliado} />
          </Tarjeta>

          <Tarjeta titulo="Familia para la retención">
            <div className="alta-rejilla">
              {en(12, lista('irpf', 'Modelo 145', [{ valor: 'despues', texto: 'Lo traerá más adelante' }, { valor: 'ahora', texto: 'Ya lo ha traído' }]))}
              {b.irpf === 'ahora' && en(12, lista('situacionFamiliar', 'Situación familiar', opc(cargado?.situaciones)))}
              {b.irpf === 'ahora' && b.situacionFamiliar === '2' && en(12, texto('nifConyuge', 'NIF del cónyuge'))}
              {b.irpf === 'ahora' && en(12, texto('tipoVoluntario', 'Tipo voluntario (%)', { inputMode: 'decimal', ayuda: 'Solo si pide que le retengan más.' }))}
            </div>
            {b.irpf === 'ahora' && (
              <>
                    <Mas titulo="Hijos a su cargo" resumen="Año de nacimiento o adopción, discapacidad, ayuda y si cuentan enteros." prueba="alta-hijos">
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
                    </Mas>
                    <Mas titulo="Padres o abuelos a su cargo" resumen="Año de nacimiento, discapacidad, ayuda y con cuántos convive.">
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
                    </Mas>
                    <Mas abierto={['pension', 'alimentos', 'ejercicio', 'rentasIrregulares', 'otrosGastos', 'prevision'].some((c) => !!errores[c])} titulo="Otras situaciones del modelo 145" resumen="Año, discapacidad, pensión, alimentos, vivienda, mudanza, Ceuta, Melilla o La Palma y otros gastos.">
                      <div className="alta-g2">
                        {lista('discapacidad145', 'Discapacidad', DISC145)}
                        {texto('pension', 'Pensión compensatoria (€)', { inputMode: 'decimal' })}
                        {texto('alimentos', 'Anualidades por alimentos (€)', { inputMode: 'decimal' })}
                        {casilla('Deducción por vivienda', b.vivienda, (v) => cambiar('vivienda', v), 'alta-vivienda')}
                        {casilla('Se ha mudado por el trabajo', b.movilidad, (v) => cambiar('movilidad', v), 'alta-movilidad')}
                        <Irpf145Ampliado {...ampliado} />
                      </div>
                    </Mas>
              </>
            )}
            <LimitesIrpf {...ampliado} />
          </Tarjeta>

          <Tarjeta titulo="Su foto">
            <Foto p={ampliado} />
          </Tarjeta>
        </div>
      </div>
    </div>
  )
}
