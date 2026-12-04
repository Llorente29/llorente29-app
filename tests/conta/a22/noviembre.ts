// tests/conta/a22/noviembre.ts
//
// A22 · Los pagos de noviembre de 2026 de una empresa real (QBO), tal como estaban en Sumied el 04/12, con los nombres de
// personas y los códigos cambiados por inventados (regla T11). Además, los abonos que hacen pareja con un pago (las
// devoluciones de las preautorizaciones de Uber, la de la DEH y la de Decathlon), el historial de IVA de sus proveedores
// y las facturas que podían casar por importe. Lo medido en producción (solo lectura) el 04/12: 92 pagos →
// 15 «no lleva factura» (con el cargo devuelto), 2 «falta casar» y 75 «sin justificante»; con las dos reglas de anticipos de
// QBO, 17, 2 y 73. Se lee con clasificar() como en la pantalla.

import type { FacturaCandidata, MovimientoBanco, Proveedor } from '../../../supabase/functions/_shared/justificantes/clasificar.ts'

export const MOVIMIENTOS: MovimientoBanco[] = [
{
"id": "nov-001",
"banco": "b-caixa",
"fecha": "2026-11-01",
"importe": -108.89,
"concepto": "V.NEGOCIOS CRED."
},
{
"id": "nov-002",
"banco": "b-caixa",
"fecha": "2026-11-01",
"importe": -28.99,
"concepto": "UBER PENDING"
},
{
"id": "nov-003",
"banco": "b-caixa",
"fecha": "2026-11-02",
"importe": -327.99,
"concepto": "CAIXARENTING ARV."
},
{
"id": "nov-004",
"banco": "b-caixa",
"fecha": "2026-11-02",
"importe": -24.0,
"concepto": "T.PlanaMyCommerce, 000.00000-0, 000.00000-0"
},
{
"id": "nov-005",
"banco": "b-caixa",
"fecha": "2026-11-02",
"importe": -20.99,
"concepto": "UBER PENDING"
},
{
"id": "nov-006",
"banco": "b-caixa",
"fecha": "2026-11-02",
"importe": -1.1,
"concepto": "UBER TRIP"
},
{
"id": "nov-007",
"banco": "b-caixa",
"fecha": "2026-11-03",
"importe": -355.82,
"concepto": "LEGALITAS ASIST."
},
{
"id": "nov-008",
"banco": "b-caixa",
"fecha": "2026-11-03",
"importe": -223.16,
"concepto": "SEGURCAIXA S.A."
},
{
"id": "nov-009",
"banco": "b-caixa",
"fecha": "2026-11-03",
"importe": -60.0,
"concepto": "XAMACH"
},
{
"id": "nov-010",
"banco": "b-caixa",
"fecha": "2026-11-04",
"importe": -201.83,
"concepto": "TeamViewer GmbH"
},
{
"id": "nov-011",
"banco": "b-caixa",
"fecha": "2026-11-04",
"importe": -150.0,
"concepto": "INTESA SANPAOLO, N0000000B000, N0000000B000"
},
{
"id": "nov-012",
"banco": "b-caixa",
"fecha": "2026-11-04",
"importe": -22.6,
"concepto": "PASTELERIA MAROTT"
},
{
"id": "nov-013",
"banco": "b-caixa",
"fecha": "2026-11-04",
"importe": -19.97,
"concepto": "UBER PENDING"
},
{
"id": "nov-014",
"banco": "b-caixa",
"fecha": "2026-11-04",
"importe": -13.97,
"concepto": "UBER PENDING"
},
{
"id": "nov-015",
"banco": "b-caixa",
"fecha": "2026-11-05",
"importe": -2600.0,
"concepto": "ANTICIPO de CLIEN, CLIENTE DOS, CLIENTE DOS"
},
{
"id": "nov-016",
"banco": "b-caixa",
"fecha": "2026-11-05",
"importe": -1000.0,
"concepto": "ANTICIPO de PROVE, CLIENTE DOS, CLIENTE DOS"
},
{
"id": "nov-017",
"banco": "b-caixa",
"fecha": "2026-11-05",
"importe": -937.75,
"concepto": "SHINE SPAIN SMB"
},
{
"id": "nov-018",
"banco": "b-caixa",
"fecha": "2026-11-05",
"importe": -30.09,
"concepto": "UBER TRIP"
},
{
"id": "nov-019",
"banco": "b-caixa",
"fecha": "2026-11-05",
"importe": -27.27,
"concepto": "REGISTRO MERCANTI"
},
{
"id": "nov-020",
"banco": "b-caixa",
"fecha": "2026-11-05",
"importe": -27.27,
"concepto": "REGISTRO MERCANTI"
},
{
"id": "nov-021",
"banco": "b-caixa",
"fecha": "2026-11-05",
"importe": -0.07,
"concepto": "UBER TRIP"
},
{
"id": "nov-022",
"banco": "b-caixa",
"fecha": "2026-11-05",
"importe": 28.99,
"concepto": "UBER PENDING"
},
{
"id": "nov-023",
"banco": "b-caixa",
"fecha": "2026-11-06",
"importe": -76.28,
"concepto": "TALL.DE INNOV.DES"
},
{
"id": "nov-024",
"banco": "b-caixa",
"fecha": "2026-11-06",
"importe": -35.55,
"concepto": "LICENCIA 7889"
},
{
"id": "nov-025",
"banco": "b-caixa",
"fecha": "2026-11-06",
"importe": -30.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-026",
"banco": "b-caixa",
"fecha": "2026-11-07",
"importe": -40.0,
"concepto": "HUB DESPACHOS Y P"
},
{
"id": "nov-027",
"banco": "b-caixa",
"fecha": "2026-11-07",
"importe": -20.04,
"concepto": "UBER TRIP"
},
{
"id": "nov-028",
"banco": "b-caixa",
"fecha": "2026-11-07",
"importe": 19.97,
"concepto": "UBER PENDING"
},
{
"id": "nov-029",
"banco": "b-caixa",
"fecha": "2026-11-09",
"importe": -734.6,
"concepto": "DEH NOTIFICACION."
},
{
"id": "nov-030",
"banco": "b-caixa",
"fecha": "2026-11-09",
"importe": -18.0,
"concepto": "STARBUCKS CC GRAN"
},
{
"id": "nov-031",
"banco": "b-caixa",
"fecha": "2026-11-09",
"importe": 734.6,
"concepto": "DEH NOTIFICACION."
},
{
"id": "nov-032",
"banco": "b-caixa",
"fecha": "2026-11-10",
"importe": -41.8,
"concepto": "SUSHI MATAKO"
},
{
"id": "nov-033",
"banco": "b-caixa",
"fecha": "2026-11-10",
"importe": -22.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-034",
"banco": "b-caixa",
"fecha": "2026-11-10",
"importe": -20.95,
"concepto": "UBER PENDING"
},
{
"id": "nov-035",
"banco": "b-caixa",
"fecha": "2026-11-10",
"importe": -20.0,
"concepto": "TAXI 1843"
},
{
"id": "nov-036",
"banco": "b-caixa",
"fecha": "2026-11-10",
"importe": -11.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-037",
"banco": "b-caixa",
"fecha": "2026-11-11",
"importe": -94.96,
"concepto": "REPSOL WAYLET"
},
{
"id": "nov-038",
"banco": "b-caixa",
"fecha": "2026-11-11",
"importe": -72.6,
"concepto": "pago fra 159/2026, GLOBAL LEGAL MANAGEMENT SL, G"
},
{
"id": "nov-039",
"banco": "b-caixa",
"fecha": "2026-11-11",
"importe": -24.4,
"concepto": "Devolucion COBRO, devolucion COBRO INDEBIDO CLIE"
},
{
"id": "nov-040",
"banco": "b-caixa",
"fecha": "2026-11-11",
"importe": -19.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-041",
"banco": "b-caixa",
"fecha": "2026-11-11",
"importe": -0.67,
"concepto": "UBER TRIP"
},
{
"id": "nov-042",
"banco": "b-caixa",
"fecha": "2026-11-11",
"importe": 22.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-043",
"banco": "b-caixa",
"fecha": "2026-11-12",
"importe": -300.0,
"concepto": "PIANTAO CHAMBERI"
},
{
"id": "nov-044",
"banco": "b-caixa",
"fecha": "2026-11-12",
"importe": -39.84,
"concepto": "persona uno, DEH NOTIFICACION electronica "
},
{
"id": "nov-045",
"banco": "b-caixa",
"fecha": "2026-11-12",
"importe": -38.98,
"concepto": "DECATHLON ESPANA"
},
{
"id": "nov-046",
"banco": "b-caixa",
"fecha": "2026-11-12",
"importe": -34.99,
"concepto": "DECATHLON ESPANA"
},
{
"id": "nov-047",
"banco": "b-caixa",
"fecha": "2026-11-13",
"importe": -486.4,
"concepto": "NOTARIA PRUEBA FE"
},
{
"id": "nov-048",
"banco": "b-caixa",
"fecha": "2026-11-13",
"importe": -357.96,
"concepto": "NOTARIA PRUEBA FE"
},
{
"id": "nov-049",
"banco": "b-caixa",
"fecha": "2026-11-13",
"importe": -200.0,
"concepto": "REG.MERC.DE MADRI"
},
{
"id": "nov-050",
"banco": "b-caixa",
"fecha": "2026-11-13",
"importe": -200.0,
"concepto": "REG.MERC.DE MADRI"
},
{
"id": "nov-051",
"banco": "b-caixa",
"fecha": "2026-11-13",
"importe": -200.0,
"concepto": "REG.MERC.DE MADRI"
},
{
"id": "nov-052",
"banco": "b-caixa",
"fecha": "2026-11-13",
"importe": -117.96,
"concepto": "National Pen Prom"
},
{
"id": "nov-053",
"banco": "b-caixa",
"fecha": "2026-11-13",
"importe": -60.21,
"concepto": "REG.MERC.DE MADRI"
},
{
"id": "nov-054",
"banco": "b-caixa",
"fecha": "2026-11-14",
"importe": -19.98,
"concepto": "UBER TRIP"
},
{
"id": "nov-055",
"banco": "b-caixa",
"fecha": "2026-11-14",
"importe": -12.65,
"concepto": "UBER TRIP"
},
{
"id": "nov-056",
"banco": "b-caixa",
"fecha": "2026-11-14",
"importe": 11.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-057",
"banco": "b-caixa",
"fecha": "2026-11-15",
"importe": -78.75,
"concepto": "CARREF VALLECAS"
},
{
"id": "nov-058",
"banco": "b-caixa",
"fecha": "2026-11-15",
"importe": 34.99,
"concepto": "DECATHLON ESPANA"
},
{
"id": "nov-059",
"banco": "b-caixa",
"fecha": "2026-11-17",
"importe": -152.79,
"concepto": "ANTHROPIC CLAUDE"
},
{
"id": "nov-060",
"banco": "b-caixa",
"fecha": "2026-11-17",
"importe": -24.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-061",
"banco": "b-caixa",
"fecha": "2026-11-18",
"importe": -314.6,
"concepto": "TALL.DE INNOV.DES"
},
{
"id": "nov-062",
"banco": "b-caixa",
"fecha": "2026-11-18",
"importe": -68.95,
"concepto": "IFEMA"
},
{
"id": "nov-063",
"banco": "b-caixa",
"fecha": "2026-11-18",
"importe": -49.95,
"concepto": "TIERRA GB52 SL."
},
{
"id": "nov-064",
"banco": "b-caixa",
"fecha": "2026-11-18",
"importe": -30.97,
"concepto": "UBER PENDING"
},
{
"id": "nov-065",
"banco": "b-caixa",
"fecha": "2026-11-18",
"importe": -26.99,
"concepto": "UBER PENDING"
},
{
"id": "nov-066",
"banco": "b-caixa",
"fecha": "2026-11-18",
"importe": -18.97,
"concepto": "UBER PENDING"
},
{
"id": "nov-067",
"banco": "b-caixa",
"fecha": "2026-11-19",
"importe": -14.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-068",
"banco": "b-caixa",
"fecha": "2026-11-19",
"importe": -2.0,
"concepto": "UBER PENDING"
},
{
"id": "nov-069",
"banco": "b-caixa",
"fecha": "2026-11-19",
"importe": -0.3,
"concepto": "UBER TRIP"
},
{
"id": "nov-070",
"banco": "b-caixa",
"fecha": "2026-11-20",
"importe": -137.62,
"concepto": "REG.MERC.DE MADRI"
},
{
"id": "nov-071",
"banco": "b-caixa",
"fecha": "2026-11-20",
"importe": -14.85,
"concepto": "HIPER SUERTE"
},
{
"id": "nov-072",
"banco": "b-caixa",
"fecha": "2026-11-20",
"importe": -14.51,
"concepto": "REG.MERC.DE MADRI"
},
{
"id": "nov-073",
"banco": "b-caixa",
"fecha": "2026-11-21",
"importe": -95.0,
"concepto": "noviembre, asociacion iberoamercana de bellas ar"
},
{
"id": "nov-074",
"banco": "b-caixa",
"fecha": "2026-11-21",
"importe": -25.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-075",
"banco": "b-caixa",
"fecha": "2026-11-21",
"importe": -16.11,
"concepto": "UBER PENDING"
},
{
"id": "nov-076",
"banco": "b-caixa",
"fecha": "2026-11-22",
"importe": -59.96,
"concepto": "CC PARQUE SUR LOC"
},
{
"id": "nov-077",
"banco": "b-caixa",
"fecha": "2026-11-22",
"importe": -27.29,
"concepto": "UBER TRIP"
},
{
"id": "nov-078",
"banco": "b-caixa",
"fecha": "2026-11-22",
"importe": -0.73,
"concepto": "UBER TRIP"
},
{
"id": "nov-079",
"banco": "b-caixa",
"fecha": "2026-11-22",
"importe": 19.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-080",
"banco": "b-caixa",
"fecha": "2026-11-22",
"importe": 26.99,
"concepto": "UBER PENDING"
},
{
"id": "nov-081",
"banco": "b-caixa",
"fecha": "2026-11-24",
"importe": -525.1,
"concepto": "NOTARIA PRUEBA FE"
},
{
"id": "nov-082",
"banco": "b-caixa",
"fecha": "2026-11-24",
"importe": -200.0,
"concepto": "REG.MERC.DE MADRI"
},
{
"id": "nov-083",
"banco": "b-caixa",
"fecha": "2026-11-24",
"importe": -1.2,
"concepto": "PK VELAZQUEZ JORG"
},
{
"id": "nov-084",
"banco": "b-caixa",
"fecha": "2026-11-24",
"importe": -1.15,
"concepto": "WAYLET"
},
{
"id": "nov-085",
"banco": "b-caixa",
"fecha": "2026-11-25",
"importe": -67.85,
"concepto": "SUSHI LAND"
},
{
"id": "nov-086",
"banco": "b-caixa",
"fecha": "2026-11-25",
"importe": -26.71,
"concepto": "UBER TRIP"
},
{
"id": "nov-087",
"banco": "b-caixa",
"fecha": "2026-11-25",
"importe": -23.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-088",
"banco": "b-caixa",
"fecha": "2026-11-25",
"importe": -1.15,
"concepto": "WAYLET"
},
{
"id": "nov-089",
"banco": "b-caixa",
"fecha": "2026-11-25",
"importe": 25.98,
"concepto": "UBER PENDING"
},
{
"id": "nov-090",
"banco": "b-caixa",
"fecha": "2026-11-26",
"importe": -49.63,
"concepto": "WWW.AMAZON"
},
{
"id": "nov-091",
"banco": "b-caixa",
"fecha": "2026-11-28",
"importe": -255.0,
"concepto": "pago · consultora tres"
},
{
"id": "nov-092",
"banco": "b-caixa",
"fecha": "2026-11-28",
"importe": -11.99,
"concepto": "Spotify P49CF228F"
},
{
"id": "nov-093",
"banco": "b-caixa",
"fecha": "2026-11-29",
"importe": -58.25,
"concepto": "SUSHI GAVIA"
},
{
"id": "nov-094",
"banco": "b-caixa",
"fecha": "2026-11-30",
"importe": -2674.2,
"concepto": "fra 2026120 asesor"
},
{
"id": "nov-095",
"banco": "b-caixa",
"fecha": "2026-11-30",
"importe": -2137.76,
"concepto": "pago fra 2026/1/2 · ASESOR CUATRO, PEDRO"
},
{
"id": "nov-096",
"banco": "b-caixa",
"fecha": "2026-11-30",
"importe": -1920.0,
"concepto": "Pago FRA 2026 1 2 · ASESOR CINCO, ASESOR"
},
{
"id": "nov-097",
"banco": "b-caixa",
"fecha": "2026-11-30",
"importe": -1884.0,
"concepto": "pago fra 2026 1 2 · pedro asesor cuatro"
},
{
"id": "nov-098",
"banco": "b-caixa",
"fecha": "2026-11-30",
"importe": -1303.42,
"concepto": "Pago nomina EMPLEADA · EMPLEADA UNO"
},
{
"id": "nov-099",
"banco": "b-caixa",
"fecha": "2026-11-30",
"importe": -608.54,
"concepto": "TGSS.COTIZACION 0 · Q0000000A001"
},
{
"id": "nov-100",
"banco": "b-caixa",
"fecha": "2026-11-30",
"importe": -607.35,
"concepto": "TGSS.COTIZACION 0 · Q0000000A005"
},
{
"id": "nov-101",
"banco": "b-caixa",
"fecha": "2026-11-30",
"importe": -27.27,
"concepto": "REGISTRO MERCANTI"
}
]

export const PROVEEDORES: Proveedor[] = [
{
"nombre": "ALONSO RUISÁNCHEZ CONSULTING, SA",
"base": 200.0,
"iva": 42.0,
"facturas": 1
},
{
"nombre": "NOTARIA PRUEBA FERNANDEZ",
"base": 1024.65,
"iva": 212.48,
"facturas": 7
},
{
"nombre": "AMAZON EU SARL",
"base": 1515.64,
"iva": 312.94,
"facturas": 42
},
{
"nombre": "AMAZON ONLINE SPAIN, SL",
"base": 305.68,
"iva": 60.76,
"facturas": 11
},
{
"nombre": "ANTHROPIC, PBC",
"base": 547.29,
"iva": 114.94,
"facturas": 9
},
{
"nombre": "APPLE RETAIL SPAIN, S.L.U.",
"base": 1367.15,
"iva": 234.8,
"facturas": 3
},
{
"nombre": "ASESORÍA TOLEDO, S.L.",
"base": 335.0,
"iva": 70.35,
"facturas": 1
},
{
"nombre": "ASESOR CUATRO, PEDRO",
"base": 21110.83,
"iva": 4433.29,
"facturas": 13
},
{
"nombre": "CAIXABANK EQUIPMENT FINANCE SA",
"base": 4337.12,
"iva": 910.72,
"facturas": 16
},
{
"nombre": "CEGID SMB, S.A.U.",
"base": 9922.91,
"iva": 2083.84,
"facturas": 32
},
{
"nombre": "CENTRO DE INNOVACIÓN DESPACHOS Y PYMES S",
"base": 1413.39,
"iva": 296.78,
"facturas": 18
},
{
"nombre": "DECATHLON ESPAÑA SAU",
"base": 221.4,
"iva": 46.49,
"facturas": 1
},
{
"nombre": "DEH NOTIFICACIÓN ELECTRÓNICA HABILITADA,",
"base": 5949.81,
"iva": 1249.49,
"facturas": 25
},
{
"nombre": "EDI FORM IMPUESTOS ON LINE, S.L",
"base": 1670.0,
"iva": 0.0,
"facturas": 4
},
{
"nombre": "EL CORTE INGLES SA",
"base": 1144.4,
"iva": 190.4,
"facturas": 5
},
{
"nombre": "GLOBAL LEGAL MANAGEMENT, S.L.",
"base": 3754.1,
"iva": 783.28,
"facturas": 27
},
{
"nombre": "GOCARDLESS SAS",
"base": 3582.44,
"iva": 805.51,
"facturas": 13
},
{
"nombre": "ASESOR CINCO, ASESOR",
"base": 24669.5,
"iva": 5180.6,
"facturas": 10
},
{
"nombre": "HUB DESPACHOS Y PYMES S.L.",
"base": 4948.88,
"iva": 156.24,
"facturas": 17
},
{
"nombre": "IFEMA INSTITUCION FERIAL DE MADRID",
"base": 99.77,
"iva": 9.98,
"facturas": 1
},
{
"nombre": "CONSULTORA TRES SL",
"base": 23002.7,
"iva": 4830.56,
"facturas": 14
},
{
"nombre": "MERCADONA S.A.",
"base": 235.27,
"iva": 19.75,
"facturas": 7
},
{
"nombre": "OPENAI, LLC",
"base": 254.83,
"iva": 46.06,
"facturas": 14
},
{
"nombre": "REGISTRADORES MERCANTILES DE MADRID, C.B",
"base": 625.09,
"iva": 118.86,
"facturas": 15
},
{
"nombre": "REPSOL COMERCIALIZADORA DE ELECTRICIDAD",
"base": 1489.51,
"iva": 295.53,
"facturas": 24
},
{
"nombre": "SHINE SPAIN SMB, S.L.U.",
"base": 2494.75,
"iva": 523.9,
"facturas": 6
},
{
"nombre": "SOLRED SA",
"base": 1482.16,
"iva": 262.2,
"facturas": 14
},
{
"nombre": "SUSHI GAVIA, S.L.",
"base": 63.64,
"iva": 6.36,
"facturas": 2
},
{
"nombre": "TEAM VIEWER GERMANY GMBH",
"base": 201.83,
"iva": 42.38,
"facturas": 1
},
{
"nombre": "TESTA RESIDENCIAL SOCIMI, S.A.",
"base": 20266.95,
"iva": 4256.07,
"facturas": 21
},
{
"nombre": "TIERRA GB52 SL",
"base": 184.07,
"iva": 29.25,
"facturas": 4
},
{
"nombre": "TAXI DEL A.P.C DE MADRID",
"base": 23.95,
"iva": 2.4,
"facturas": 1
},
{
"nombre": "UBER SISTEMS SPAIN S.L",
"base": 1184.5,
"iva": 118.52,
"facturas": 59
},
{
"nombre": "ZARA ESPAÑA S.A.",
"base": 739.31,
"iva": 155.19,
"facturas": 5
}
]

export const RECIBIDAS: FacturaCandidata[] = [
{
"id": "fact-r1",
"fecha": "2026-09-29",
"total": 200,
"retencion": 0,
"nombre": "HUB DESPACHOS Y PYMES S.L.",
"contabilizada": true,
"pagada": false
},
{
"id": "fact-r2",
"fecha": "2026-10-01",
"total": 327.99,
"retencion": 0,
"nombre": "CAIXABANK EQUIPMENT FINANCE SA",
"contabilizada": true,
"pagada": true
},
{
"id": "fact-r3",
"fecha": "2026-10-05",
"total": 76.28,
"retencion": 0,
"nombre": "CENTRO DE INNOVACIÓN DESPACHOS Y PYMES S",
"contabilizada": true,
"pagada": true
},
{
"id": "fact-r4",
"fecha": "2026-10-05",
"total": 937.75,
"retencion": 0,
"nombre": "SHINE SPAIN SMB, S.L.U.",
"contabilizada": true,
"pagada": true
},
{
"id": "fact-r5",
"fecha": "2026-10-07",
"total": 40,
"retencion": 0,
"nombre": "HUB DESPACHOS Y PYMES S.L.",
"contabilizada": true,
"pagada": true
},
{
"id": "fact-r6",
"fecha": "2026-10-17",
"total": 152.79,
"retencion": 0,
"nombre": "ANTHROPIC, PBC",
"contabilizada": true,
"pagada": true
},
{
"id": "fact-r7",
"fecha": "2026-10-17",
"total": 152.79,
"retencion": 0,
"nombre": "ANTHROPIC, PBC",
"contabilizada": true,
"pagada": false
},
{
"id": "fact-r8",
"fecha": "2026-10-19",
"total": 201.83,
"retencion": 0,
"nombre": "TEAM VIEWER GERMANY GMBH",
"contabilizada": true,
"pagada": false
},
{
"id": "fact-r9",
"fecha": "2026-09-26",
"total": 19.98,
"retencion": 0,
"nombre": "UBER SISTEMS SPAIN S.L",
"contabilizada": true,
"pagada": true
}
]
