// EMB11 · Los calendarios de Google, Outlook e iCloud: a qué horas está ocupada una persona, y sus citas para fuera.
import { describe, expect, it } from 'vitest'
import { doblar, esDeCalendario, hacerIcs, ocupadoDe } from '../../../../../supabase/functions/conta-crm-calendario/ics'

const cal = (...eventos: string[]) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...eventos.flatMap((e) => ['BEGIN:VEVENT', ...e.split('\n'), 'END:VEVENT']), 'END:VCALENDAR'].join('\r\n')
const D = Date.parse('2027-01-01T00:00:00Z'), H = Date.parse('2027-05-01T00:00:00Z')
const horas = (...e: string[]) => ocupadoDe(cal(...e), D, H).map(([a, b]) => `${a.slice(5, 16)}/${b.slice(5, 16)}`)

describe('a qué horas está ocupada', () => {
  it('una cita con la zona de Google, la de Windows, en UTC y sin zona', () => {
    expect(horas('UID:1\nDTSTART;TZID=Europe/Madrid:20270113T100000\nDTEND;TZID=Europe/Madrid:20270113T110000')).toEqual(['01-13T09:00/01-13T10:00'])
    expect(horas('UID:1\nDTSTART;TZID="Romance Standard Time":20270413T100000\nDURATION:PT1H30M')).toEqual(['04-13T08:00/04-13T09:30'])
    expect(horas('UID:1\nDTSTART:20270113T100000Z\nDTEND:20270113T110000Z')).toEqual(['01-13T10:00/01-13T11:00'])
    expect(horas('UID:1\nDTSTART:20270113T100000\nDTEND:20270113T110000')).toEqual(['01-13T09:00/01-13T10:00'])
    expect(horas('UID:1\nDTSTART;TZID=Zona rara:20270113T100000\nDTEND;TZID=Zona rara:20270113T110000')).toEqual(['01-13T09:00/01-13T10:00'])
  })
  it('lo libre, lo cancelado, lo que ha salido de Sumied y sus avisos no ocupan; un día entero, sí', () => {
    const base = 'UID:1\nDTSTART:20270113T100000Z\nDTEND:20270113T110000Z\n'
    expect(horas(`${base}TRANSP:TRANSPARENT`, `${base}STATUS:CANCELLED`, `${base}X-MICROSOFT-CDO-BUSYSTATUS:FREE`, base.replace('UID:1', 'UID:x@citas.sumied').trim())).toEqual([])
    expect(horas(`${base}BEGIN:VALARM\nTRIGGER:-PT10M\nDURATION:PT5M\nEND:VALARM`)).toHaveLength(1)
    expect(horas('UID:1\nDTSTART;VALUE=DATE:20270113\nDTEND;VALUE=DATE:20270114')).toEqual(['01-12T23:00/01-13T23:00'])
  })
  it('cada semana, lunes y miércoles, con un día quitado y otro cambiado; y el cambio de hora no la mueve', () => {
    expect(horas(
      'UID:s\nDTSTART;TZID=Europe/Madrid:20270322T090000\nDTEND;TZID=Europe/Madrid:20270322T093000\nRRULE:FREQ=WEEKLY;BYDAY=MO,WE;COUNT=5\nEXDATE;TZID=Europe/Madrid:20270324T090000',
      'UID:s\nRECURRENCE-ID;TZID=Europe/Madrid:20270331T090000\nDTSTART;TZID=Europe/Madrid:20270331T170000\nDTEND;TZID=Europe/Madrid:20270331T180000',
    )).toEqual(['03-22T08:00/03-22T08:30', '03-29T07:00/03-29T07:30', '03-31T15:00/03-31T16:00', '04-05T07:00/04-05T07:30'])
  })
  it('cada quince días hasta un día, el último viernes de mes, el 31, y una que empezó hace años', () => {
    expect(horas('UID:1\nDTSTART:20270104T100000Z\nDTEND:20270104T110000Z\nRRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20270201T100000Z').map((x) => x.slice(0, 5))).toEqual(['01-04', '01-18', '02-01'])
    expect(horas('UID:1\nDTSTART:20270129T100000Z\nDTEND:20270129T110000Z\nRRULE:FREQ=MONTHLY;BYDAY=-1FR').map((x) => x.slice(0, 5))).toEqual(['01-29', '02-26', '03-26', '04-30'])
    expect(horas('UID:1\nDTSTART:20270131T100000Z\nDTEND:20270131T110000Z\nRRULE:FREQ=MONTHLY').map((x) => x.slice(0, 5))).toEqual(['01-31', '03-31'])
    expect(horas('UID:1\nDTSTART:20150310T100000Z\nDTEND:20150310T110000Z\nRRULE:FREQ=YEARLY')).toEqual(['03-10T10:00/03-10T11:00'])
    expect(horas('UID:1\nDTSTART:20150310T100000Z\nDTEND:20150310T110000Z\nRRULE:FREQ=DAILY')).toHaveLength(120)
    expect(horas('UID:1\nDTSTART:20270104T100000Z\nDTEND:20270104T110000Z\nRRULE:FREQ=MONTHLY;BYDAY=MO,TU,WE,TH,FR;BYSETPOS=1').map((x) => x.slice(0, 5))).toEqual(['01-04', '02-01', '03-01', '04-01'])
  })
  it('junta lo que se pisa, une las líneas partidas y no traga lo que no es un calendario', () => {
    expect(horas('UID:1\nDTSTART:20270113T100000Z\nDTEND:20270113T110000Z', 'UID:2\nDTSTART:20270113T103000Z\nDTEND:20270113T120000Z')).toEqual(['01-13T10:00/01-13T12:00'])
    expect(horas('UID:1\nDTSTART;TZID=Europe/Ma\n drid:20270113T100000\nDTEND:20270113T\n 100000Z')).toEqual(['01-13T09:00/01-13T10:00'])
    expect(() => ocupadoDe('<html>', D, H)).toThrow('no es un calendario')
  })
})

describe('las citas, para su Google, Outlook o iPhone', () => {
  const cita = { id: 'c1', desde: '2027-01-13T09:00:00+00:00', hasta: '2027-01-13T09:30:00+00:00', titulo: 'Ana Inventada; renta, 2026', sitio: 'llamada', donde: null, telefono: '+34600000011', nota: 'Una\nduda', cambiado_at: '2026-12-24T01:00:00.123Z', anulada: false }
  it('sale con sus horas, sus signos escapados y como anulada si lo está', () => {
    const s = hacerIcs([cita, { ...cita, id: 'c2', anulada: true }])
    expect(s).toContain('UID:c1@citas.sumied\r\nDTSTAMP:20261224T010000Z')
    expect(s).toContain('DTSTART:20270113T090000Z\r\nDTEND:20270113T093000Z\r\nSUMMARY:Ana Inventada\\; renta\\, 2026\r\nDESCRIPTION:Llamada\\nTeléfono: +34600000011\\nUna\\nduda')
    expect(s.match(/STATUS:CANCELLED/g)).toHaveLength(1)
    expect(ocupadoDe(s, D, H)).toEqual([])
  })
  it('parte las líneas largas sin romper una letra', () => {
    const l = doblar(`SUMMARY:${'ñ€'.repeat(80)}`)
    expect(l.split('\r\n').every((x) => new TextEncoder().encode(x).length <= 75)).toBe(true)
    expect(l.replace(/\r\n /g, '')).toBe(`SUMMARY:${'ñ€'.repeat(80)}`)
  })
})

it('solo abre Google, Outlook e iCloud', () => {
  for (const u of ['https://calendar.google.com/calendar/ical/x/basic.ics', 'https://outlook.office365.com/owa/calendar/a/b/calendar.ics', 'https://p12-caldav.icloud.com/published/2/x']) expect(esDeCalendario(u)).toBe(true)
  for (const u of ['http://calendar.google.com/x', 'https://calendar.google.com.malo.test/x', 'https://calendar.google.com:8443/x', 'https://a@calendar.google.com/x', 'https://169.254.169.254/', 'x']) expect(esDeCalendario(u)).toBe(false)
})
