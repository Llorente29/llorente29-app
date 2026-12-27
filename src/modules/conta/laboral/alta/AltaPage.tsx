// src/modules/conta/laboral/alta/AltaPage.tsx
//
// ALT1b · Laboral › Dar de alta. Un formulario de cinco bloques a la vista y un resumen fijo. Guarda con lab_alta_guardar (ALT1a): ficha,
// persona, contrato, condición, salario y 145 en una transacción. NO da acceso, ni PIN, ni cursos, ni toca la cuota, y NO comunica nada a
// la Seguridad Social ni al SEPE: la pantalla lo dice (hasta NOM6a y NOM7). Al guardar dice qué ha guardado o por qué no (regla 8).
// Las reglas de plazos y límites aún están «sin contrastar» con el BOE: la pantalla lo dice.

import { useEffect, useMemo, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { rutaFichaPersona } from '@/config/navegacion'
import { useApp } from '@/context/AppContext'
import { useCuentaConta } from '@/modules/conta/cuenta/contratoCuenta'
import { useEmpresas } from '@/modules/conta/empresa/contexto'
import { useLeer } from '@/modules/conta/libros/contexto'
import { Boton, Campo, Chip, Fecha, Importe, Selector, Tarjeta, Texto } from '@/modules/conta/diseno'
import { eurosExactos, hoyEnMadrid } from '@/modules/conta/lib/formato'
import './alta.css'
import {
  VACIO, cargaDe, claveDe, coeficiente, esProduccion, faltaDe, fallosDe, fechaLarga, horasCompletas, numeroDe, resultadoDe, salarioDe, totalFalta,
  type Borrador, type Falta,
} from './altaForm'
import { buscarPorNif, crearCentro, direccionDeEmpresa, guardarAlta, leerCatalogos, type Aviso, type RespuestaAlta } from './altaService'

const SI_NO = [{ valor: '', texto: '—' }, { valor: 'si', texto: 'Sí' }, { valor: 'no', texto: 'No' }]
const SEXOS = [{ valor: '', texto: '—' }, { valor: 'M', texto: 'Mujer' }, { valor: 'H', texto: 'Hombre' }]
const NIVELES = [{ valor: '', texto: '—' }, ...['Sin estudios', 'Primarios', 'Secundarios', 'Bachillerato', 'Formación profesional', 'Universitarios'].map((t) => ({ valor: t, texto: t }))]
const PAGAS = [{ valor: '', texto: '—' }, { valor: '12', texto: '12 (todo repartido en el mes)' }, { valor: '14', texto: '14' }, { valor: '15', texto: '15' }, { valor: '16', texto: '16' }]
// El campo de la base → el del formulario
const CAMPO: Record<string, string> = { fecha_alta: 'alta', fecha_fin: 'fin', horas_semana: 'horasSemana', horas_completa: 'horasCompleta', prueba_dias: 'prueba', coef_parcial: 'horasSemana', clave: 'jornada' }
const GRUPOS: { clave: keyof Falta; titulo: string }[] = [
  { clave: 'seguridadSocial', titulo: 'Alta en la Seguridad Social' }, { clave: 'sepe', titulo: 'Contrato en el SEPE' },
  { clave: 'nomina', titulo: 'Calcular la nómina' }, { clave: 'irpf', titulo: 'IRPF' }, { clave: 'pago', titulo: 'Pagarle' },
]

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
  const centroCreado = useRef<{ empresa: string; id: string } | null>(null)
  const cat = useLeer(accountId ? () => leerCatalogos(accountId) : null, `${accountId}:alt1b-cat`)

  const cambiar = <K extends keyof Borrador>(k: K, v: Borrador[K]) => { setB((x) => ({ ...x, [k]: v })); setErrores((e) => (e[k as string] ? { ...e, [k as string]: '' } : e)) }
  const empresa = empresas.find((e) => e.id === b.empresa) ?? null
  const centros = useMemo(() => locations.filter((l) => l.companyId === b.empresa && l.active), [locations, b.empresa])
  const convenio = cat.datos?.convenios.find((c) => c.codigo === b.convenio) ?? null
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
    setYa(null); setPregunta(null)
    try { setYa(await buscarPorNif(b.empresa, b.nif)) } catch { setYa(null) }
  }

  async function guardar(reingreso = false) {
    setError(''); setPregunta(null)
    const fallos = fallosDe(b, convenio?.horasDia ?? null)
    if (fallos.length > 0) {
      setErrores(Object.fromEntries(fallos.map((f) => [f.campo, f.mensaje])))
      setError(`Falta o está mal: ${fallos.map((f) => f.mensaje.replace(/\.$/, '').toLowerCase()).join(' · ')}.`)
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
    setHecho(null); setYa(null); setError(''); setErrores({}); centroCreado.current = null
    setB({ ...VACIO, empresa: b.empresa })
  }

  // ───────── Hecho ─────────
  if (hecho) {
    const r = hecho.respuesta
    const falta = (r.falta ?? null) as Parameters<typeof resultadoDe>[4]
    return (
      <div className="s-pagina l-alta-bloques" data-prueba="alta-hecha">
        <Tarjeta tono="ok" titulo={resultadoDe(hecho.nombre, hecho.empresa, hecho.alta, hoy, falta)}
          apoyo={`${r.reingreso ? `Contrato ${r.numero} abierto en su misma ficha. ` : ''}Sumied aún no lo comunica a la Seguridad Social ni al SEPE: hazlo en Cegid. No se ha creado ningún acceso ni se ha tocado la cuota de este cliente.`}
          accion={<span className="s-laboral-acciones">
            <Boton variante="principal" onClick={() => navegar(rutaFichaPersona(r.employee_id))} data-prueba="alta-ver-ficha">Ver su ficha</Boton>
            <Boton onClick={otraAlta} data-prueba="alta-otra">Otra alta en {hecho.empresa}</Boton>
          </span>}>
          {r.avisos.length > 0 && (
            <ul className="s-laboral-lista" data-prueba="alta-avisos" aria-label="Avisos">
              {r.avisos.map((a: Aviso) => <li key={a.codigo}>{a.texto}</li>)}
            </ul>
          )}
          {r.avisos.length > 0 && <p className="s-apoyo">Estos avisos salen de plazos y límites que aún no se han contrastado con el BOE: orientan, no sustituyen la norma. Avisan, no impiden nada.</p>}
        </Tarjeta>
        <Tarjeta titulo={(falta?.total ?? 0) === 0 ? 'No falta nada' : `Falta ${falta?.total} dato${falta?.total === 1 ? '' : 's'}`} apoyo="Se completan en su ficha.">
          <ul className="s-laboral-lista" data-prueba="alta-falta-lista">
            {GRUPOS.map(({ clave: k, titulo }) => {
              const lista = (falta as unknown as Record<string, { nombre: string }[]> | null)?.[k === 'seguridadSocial' ? 'seguridad_social' : k] ?? []
              return lista.length > 0 ? <li key={k}><b>{titulo}:</b> {lista.map((x) => x.nombre.toLowerCase()).join(', ')}</li> : null
            })}
          </ul>
        </Tarjeta>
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

  return (
    <div className="s-pagina l-alta" data-prueba="laboral-alta">
      <div className="l-alta-bloques">
        <Tarjeta titulo="Dar de alta a un trabajador"
          apoyo="Lo obligatorio es la empresa, el nombre, el NIF, la fecha de alta, el contrato y la jornada. Lo demás se puede dejar para después: el resumen te dice qué falta para cada trámite." />
        {error && <p className="s-aviso-lista" data-tono="falta" role="alert" data-prueba="alta-error">{error}</p>}
        {cat.error && <p className="s-aviso-lista" data-tono="falta" role="alert">{cat.error}</p>}
        {pregunta && (
          <Tarjeta tono="duda" titulo={pregunta.mensaje}
            apoyo={`${pregunta.fecha_baja ? `Su última baja fue el ${fechaLarga(pregunta.fecha_baja)}. ` : ''}Se abre un contrato nuevo en su misma ficha, nunca otra ficha.`}
            accion={<span className="s-laboral-acciones">
              <Boton variante="principal" onClick={() => void guardar(true)} disabled={guardando} data-prueba="alta-reingreso">Abrir contrato nuevo</Boton>
              <Boton onClick={() => navegar(rutaFichaPersona(pregunta.employee_id))}>Ver su ficha</Boton>
            </span>} />
        )}

        <Tarjeta titulo="1 · Quién es" nivel={3}>
          <div className="l-alta-rejilla">
            <Campo etiqueta="Empresa" error={campoDe('empresa')}>
              {(p) => <Selector {...p} valor={b.empresa} alCambiar={(v) => { setB((x) => ({ ...x, empresa: v, centro: '' })); setYa(null); centroCreado.current = null }}
                opciones={[{ valor: '', texto: 'Elige la empresa…' }, ...empresas.map((e) => ({ valor: e.id, texto: e.nombre }))]} data-prueba="alta-empresa" />}
            </Campo>
            <Campo etiqueta="NIF o NIE" error={campoDe('nif')}
              aviso={ya ? (ya.activo ? `${ya.nombre} ya está de alta en esta empresa.` : `${ya.nombre} está de baja en esta empresa: se abrirá un contrato nuevo en su misma ficha.`) : null}
              ayuda="Primero el NIF: al salir del campo se mira si ya consta.">
              {(p) => <Texto {...p} valor={b.nif} alCambiar={(v) => cambiar('nif', v)} onBlur={() => void mirarNif()} autoComplete="off" data-prueba="alta-nif" />}
            </Campo>
            {ya && <div className="l-alta-ancho"><Boton variante="enlace" onClick={() => navegar(rutaFichaPersona(ya.id))}>Abrir la ficha de {ya.nombre}</Boton></div>}
            <div className="l-alta-ancho">{texto('nombre', 'Nombre y apellidos')}</div>
            <Campo etiqueta="Nacimiento" error={campoDe('nacimiento')}>{(p) => <Fecha {...p} valor={b.nacimiento} alCambiar={(v) => cambiar('nacimiento', v)} data-prueba="alta-nacimiento" />}</Campo>
            {lista('sexo', 'Sexo', SEXOS)}
            {lista('nacionalidad', 'Nacionalidad', opc(cargado?.paises))}
            {texto('naf', 'Número de afiliación', { inputMode: 'numeric', ayuda: '12 cifras' })}
            {texto('domicilio', 'Domicilio')}
            {texto('cp', 'Código postal', { inputMode: 'numeric' })}
            {texto('poblacion', 'Municipio')}
            {texto('provincia', 'Provincia')}
            {texto('telefono', 'Teléfono', { type: 'tel', inputMode: 'tel' })}
            {texto('correo', 'Correo', { type: 'email', inputMode: 'email' })}
            {lista('nivelFormativo', 'Nivel formativo', NIVELES)}
          </div>
        </Tarjeta>

        <Tarjeta titulo="2 · Contrato" nivel={3}
          apoyo="Los avisos de plazos y límites (duración del temporal, prueba, SEPE…) salen de reglas que aún no se han contrastado con el BOE: orientan, no sustituyen la norma.">
          <div className="l-alta-rejilla">
            {lista('tipo', 'Tipo de contrato', [{ valor: 'indefinido', texto: 'Indefinido' }, { valor: 'temporal', texto: 'Temporal' }, { valor: 'formativo', texto: 'Formativo' }])}
            {b.tipo === 'formativo' && lista('formativo', 'Modalidad', [{ valor: 'alternancia', texto: 'Formación en alternancia (3 meses a 2 años)' }, { valor: 'practica', texto: 'Prácticas (6 meses a 1 año)' }])}
            {lista('jornada', 'Jornada', [{ valor: '', texto: 'Elige…' }, { valor: 'completa', texto: 'Completa' }, { valor: 'parcial', texto: 'Parcial' }])}
            {b.jornada === 'parcial' && texto('horasSemana', 'Horas a la semana', { inputMode: 'decimal' })}
            {b.jornada === 'parcial' && !convenio?.horasDia && texto('horasCompleta', 'Horas de la jornada completa', { inputMode: 'decimal', ayuda: 'Sin convenio con horas al día, hace falta para calcular el coeficiente.' })}
            {coef !== null && <p className="s-apoyo l-alta-ancho" data-prueba="alta-coeficiente">Coeficiente de parcialidad: {String(coef).replace('.', ',')} ({numeroDe(b.horasSemana)} h de {completa} h).</p>}
            <Campo etiqueta="Clave del contrato" ayuda={clave ? `${clave} · ${claveTexto}` : 'Sale del tipo y la jornada.'}>
              {(p) => <Selector {...p} valor={b.claveOtra} alCambiar={(v) => cambiar('claveOtra', v)}
                opciones={[{ valor: '', texto: clave && !b.claveOtra ? `${clave} (según tipo y jornada)` : 'Según tipo y jornada' }, ...(cargado?.claves ?? []).map((c) => ({ valor: c.codigo, texto: `${c.codigo} · ${c.texto}` }))]} data-prueba="alta-clave" />}
            </Campo>
            {esProduccion(clave) && lista('motivo', 'Motivo del temporal', [{ valor: '', texto: '—' }, { valor: 'imprevisible', texto: 'Imprevisible (hasta 6 meses)' }, { valor: 'previsible', texto: 'Previsible, campañas (90 días al año, no seguidos)' }])}
            <Campo etiqueta="Fecha de alta" error={campoDe('alta')} aviso={futuro ? `Empieza el ${fechaLarga(b.alta)}: no cuenta como trabajador de hoy.` : null}>
              {(p) => <Fecha {...p} valor={b.alta} alCambiar={(v) => cambiar('alta', v)} data-prueba="alta-alta" />}
            </Campo>
            {b.tipo !== 'indefinido' && <Campo etiqueta="Fin previsto" error={campoDe('fin')}>{(p) => <Fecha {...p} valor={b.fin} alCambiar={(v) => cambiar('fin', v)} data-prueba="alta-fin" />}</Campo>}
            {texto('prueba', 'Período de prueba (días)', { inputMode: 'numeric' })}
            {lista('cno', 'Ocupación', opc(cargado?.ocupaciones))}
            {texto('cuentaCotizacion', 'Cuenta de cotización')}
            <Campo etiqueta="Centro" ayuda={centros.length === 0 && b.empresa ? 'Esta empresa no tiene ninguno: se crea con la dirección de la empresa.' : undefined}>
              {(p) => centros.length > 0
                ? <Selector {...p} valor={b.centro} alCambiar={(v) => cambiar('centro', v)} opciones={[{ valor: '', texto: 'Sin centro' }, ...centros.map((c) => ({ valor: c.id, texto: c.name }))]} data-prueba="alta-centro" />
                : <Texto {...p} valor={b.centroNuevo} alCambiar={(v) => cambiar('centroNuevo', v)} data-prueba="alta-centro-nuevo" />}
            </Campo>
            {centros.length === 0 && b.empresa && <Campo etiqueta="Dirección del centro">{(p) => <Texto {...p} valor={b.centroDireccion} alCambiar={(v) => cambiar('centroDireccion', v)} data-prueba="alta-centro-direccion" />}</Campo>}
          </div>
        </Tarjeta>

        <Tarjeta titulo="3 · Puesto y salario" nivel={3}>
          <div className="l-alta-rejilla">
            {lista('convenio', 'Convenio', [{ valor: '', texto: 'Sin convenio' }, ...(cargado?.convenios ?? []).map((c) => ({ valor: c.codigo, texto: c.nombre }))],
              convenio?.horasDia ? `Jornada completa: ${completa} h a la semana.` : undefined)}
            {texto('categoria', 'Categoría')}
            {texto('puesto', 'Puesto')}
            {lista('grupo', 'Grupo de cotización', opc(cargado?.grupos))}
            <Campo etiqueta="Salario bruto" error={campoDe('salario')}>{(p) => <Importe {...p} valor={b.salario} alCambiar={(v) => cambiar('salario', v)} data-prueba="alta-salario" />}</Campo>
            {lista('periodo', 'El salario es', [{ valor: 'mes', texto: 'Al mes' }, { valor: 'ano', texto: 'Al año' }])}
            {lista('pagas', 'Pagas al año', PAGAS)}
            {errores.pagas && <p className="s-aviso-lista" data-tono="falta" role="alert">{errores.pagas}</p>}
            {b.pagas !== '' && b.pagas !== '12' && lista('prorrateadas', '¿Pagas prorrateadas?', SI_NO)}
          </div>
        </Tarjeta>

        <Tarjeta titulo="4 · IRPF" nivel={3}>
          <div className="l-alta-rejilla">
            {lista('irpf', 'Modelo 145', [{ valor: 'despues', texto: 'Lo rellenará después' }, { valor: 'ahora', texto: 'Rellenarlo ahora' }])}
            {b.irpf === 'ahora' && lista('situacionFamiliar', 'Situación familiar', opc(cargado?.situaciones))}
            {b.irpf === 'ahora' && b.situacionFamiliar === '2' && texto('nifConyuge', 'NIF del cónyuge')}
            {b.irpf === 'ahora' && texto('tipoVoluntario', 'Tipo voluntario (%)', { inputMode: 'decimal' })}
          </div>
        </Tarjeta>

        <Tarjeta titulo="5 · Cómo cobra" nivel={3}>
          <div className="l-alta-rejilla">
            {lista('pago', 'Forma de pago', [{ valor: 'transferencia', texto: 'Transferencia' }, { valor: 'otra', texto: 'Otra forma' }])}
            {b.pago === 'transferencia' && texto('iban', 'IBAN', { placeholder: 'ES00 0000 0000 0000 0000 0000' })}
          </div>
        </Tarjeta>
      </div>

      <aside className="l-alta-resumen" aria-label="Resumen del alta" data-prueba="alta-resumen">
        <Tarjeta titulo="Lo que se va a guardar" nivel={3}>
          <ul>
            <li><b>{b.nombre.trim() || 'Sin nombre'}</b>{b.nif.trim() ? ` · ${b.nif.trim().toUpperCase()}` : ''}</li>
            <li>{empresa?.nombre ?? 'Sin empresa'}</li>
            <li>{clave ? `Contrato ${clave}${claveTexto ? ` · ${claveTexto}` : ''}` : 'Contrato sin elegir'}{b.jornada ? ` · jornada ${b.jornada}${coef !== null ? ` (${String(coef).replace('.', ',')})` : ''}` : ''}</li>
            <li>{b.alta ? (futuro ? `Empieza el ${fechaLarga(b.alta)}` : `De alta desde el ${fechaLarga(b.alta)}`) : 'Sin fecha de alta'}{b.fin && b.tipo !== 'indefinido' ? ` · hasta el ${fechaLarga(b.fin)}` : ''}</li>
            <li data-prueba="alta-resumen-salario">{sal
              ? `${eurosExactos(sal.guardado.importe)} ${sal.guardado.periodicidad === 'mes' ? 'al mes' : 'por paga'}${b.pagas ? ` · ${b.pagas} pagas` : ''}${sal.anual !== null ? ` · ${eurosExactos(sal.anual)} al año` : ''}`
              : 'Sin salario'}</li>
          </ul>
          <p className="s-apoyo" data-prueba="alta-resumen-falta"><b>{totalFalta(falta) === 0 ? 'No faltaría nada.' : `Faltaría ${totalFalta(falta)} dato${totalFalta(falta) === 1 ? '' : 's'}:`}</b></p>
          <ul>
            {GRUPOS.map(({ clave: k, titulo }) => (falta[k].length > 0 ? <li key={k}><b>{titulo}:</b> {falta[k].join(', ')}</li> : null))}
          </ul>
          <p className="s-apoyo">Sumied aún no lo comunica a la Seguridad Social ni al SEPE. Hazlo en Cegid.</p>
          <p className="s-apoyo">No cambia la cuota de gestión laboral del cliente ni crea ningún acceso.</p>
          <div className="l-alta-acciones">
            <Boton variante="principal" grande ancho onClick={() => void guardar(false)} disabled={guardando} data-prueba="alta-guardar">{guardando ? 'Guardando…' : 'Dar de alta'}</Boton>
            {error && <span className="s-apoyo" role="status">No se ha guardado.</span>}
          </div>
          {futuro && <Chip tono="duda">Empieza más adelante</Chip>}
        </Tarjeta>
      </aside>
    </div>
  )
}
