import { PERFIL_BASE, PerfilEmpresa } from './perfiles'

export interface ConceptoRecibo {
  codigo: string
  descripcion: string
  cantidad: number
  base: number
  total: number
}

export interface DatosReciboProcesados {
  fechaPago: string
  lugarPago: string
  haberes: ConceptoRecibo[]
  descuentos: ConceptoRecibo[]
  totalHaberesRemunerativos: number
  totalHaberesNoRemunerativos: number
  totalHaberes: number
  totalDescuentos: number
  netoAPercibir: number
  sueldoBruto: number
  basicoConvenio: number
  etiquetaCuotaSindicato: string
  fechaIngresoEmpleado: any
  fechaIngresoReconocidaEmpleado: any
  subtotalContribucionesEmpleador: number
  costoTotalEmpleador: number
  contribucionesEmpleador: ConceptoRecibo[]
  cuotaSindicato: number
  cargasSociales: {
    seguridadSocial: { trabajador: number; empleador: number; total: number }
    obraSocial: { trabajador: number; empleador: number; total: number }
    inssjp: { trabajador: number; empleador: number; total: number }
    art: { trabajador: number; empleador: number; total: number }
    scvo: { trabajador: number; empleador: number; total: number }
  }
}

export interface OpcionesConceptosRecibo {
  incluirScvo: boolean
  incluirSeguroCCT: boolean
  incluirArt: boolean
  incluirFFEP: boolean
  valorFFEP: number
  valorSeguroCCT: number
  incluirSeguroAsimra: boolean
  valorSeguroAsimra: number
  incluirSIPA: boolean
  incluirObraSocialPatronal: boolean
  tipoLiquidacion?: string
  nombreEmpresa?: string
  periodo?: string
  fechaPagoManual?: string
  bancosPorCodigo?: Record<string, string>
  bancoPagoHaberes?: string
  bancoPagoAportes?: string
  perfil?: PerfilEmpresa
}

export const construirMapaConceptos = (conceptos: any[]): Record<string, string> => {
  const map: Record<string, string> = {}
  conceptos.forEach((c: any) => {
    const codigoRaw = c.CO_CODIGO ?? c.CODIGO ?? c.CO_NUMERO
    const descRaw = c.CO_DESCRI ?? c.CO_DESCRIP ?? c.DESCRIP ?? c.CO_NOMBRE
    if (codigoRaw !== undefined && descRaw !== undefined) {
      map[String(Number(codigoRaw))] = String(descRaw).trim()
    }
  })
  return map
}

export const debeIncluirConceptoOpcional = (
  codigo: string | number,
  descripcion: string,
  opciones: Partial<OpcionesConceptosRecibo> = {},
): boolean => {
  const texto = `${codigo} ${descripcion}`
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()

  if ([513, 515, 5007, 7000, 7004, 7015].includes(Number(codigo))) return true

  const esScvo = Number(codigo) === 9913 || /\bSCVO\b|VIDA OBLIGATORIO|SEGURO COLECTIVO DE VIDA/.test(texto)
  const esCct = /\bCCT\b|SEGURO.{0,30}CONVENIO COLECTIVO|CONVENIO COLECTIVO.{0,30}SEGURO/.test(texto)
  const esArt = Number(codigo) === 9910 || /\bART\b/.test(texto)

  return (opciones.incluirScvo !== false || !esScvo) &&
    (opciones.incluirSeguroCCT === true || !esCct) &&
    (opciones.incluirArt !== false || !esArt)
}

export const esConceptoNoRemunerativo = (
  codigo: number,
  descripcion = '',
  movimiento?: Record<string, any>,
  perfil: PerfilEmpresa = PERFIL_BASE,
): boolean => {
  const texto = descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  const tieneMarcaNoRemunerativa = /NO.?REMUNERATIV|NO REM\b/.test(texto) ||
    Object.entries(movimiento || {}).some(([clave, valor]) =>
      /(TIPO|REMUN)/i.test(clave) && /NO.?REMUN|^N$|^0$|^FALSE$/i.test(String(valor ?? '').trim())
    )

  return perfil.noRemunerativos.rangos.some(([desde, hasta]) => codigo >= desde && codigo <= hasta) ||
    perfil.noRemunerativos.codigos.includes(codigo) ||
    tieneMarcaNoRemunerativa
}

const esLlegadaTarde = (codigo: number, descripcion: string): boolean => {
  const texto = descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  return codigo === 206 || /LLEGADA TARDE|\bTARDE\b/.test(texto)
}

export const obtenerBancoEmpleado = (
  empleado: any,
  bancosPorCodigo: Record<string, string> = {},
): string => {
  if (!empleado) return 'S/D'

  const camposBanco = Object.keys(empleado).filter((campo) => /(BANCO|ENTIDAD)/i.test(campo))
  for (const campo of camposBanco) {
    const valor = String(empleado[campo] ?? '').trim()
    if (valor && !Number.isFinite(Number(valor))) return valor
  }

  const camposCodigo = [...camposBanco, 'CB_CODIGO', 'Cb_codigo']
  for (const campo of camposCodigo) {
    const valor = String(empleado[campo] ?? '').trim()
    if (!valor) continue
    if (bancosPorCodigo[valor]) return bancosPorCodigo[valor]
    const codigoNumerico = Number(valor)
    if (Number.isFinite(codigoNumerico) && bancosPorCodigo[String(codigoNumerico)]) return bancosPorCodigo[String(codigoNumerico)]
  }

  return 'S/D'
}

export const parsearFechaDBF = (val: any): Date | null => {
  if (!val) return null
  if (val instanceof Date) return isNaN(val.getTime()) ? null : val

  const str = String(val).trim()
  if (!str || str === '-' || str === 'S/D' || str === '0') return null

  // Formato YYYYMMDD (común en DBF FoxPro, ej: "19861103")
  if (/^\d{8}$/.test(str)) {
    const y = parseInt(str.slice(0, 4), 10)
    const m = parseInt(str.slice(4, 6), 10) - 1
    const d = parseInt(str.slice(6, 8), 10)
    const date = new Date(y, m, d)
    return isNaN(date.getTime()) ? null : date
  }

  // Formato DD/MM/YYYY o DD-MM-YYYY
  if (/^\d{2}[-/]\d{2}[-/]\d{4}$/.test(str)) {
    const parts = str.split(/[-/]/)
    const d = parseInt(parts[0], 10)
    const m = parseInt(parts[1], 10) - 1
    const y = parseInt(parts[2], 10)
    const date = new Date(y, m, d)
    return isNaN(date.getTime()) ? null : date
  }

  const date = new Date(str)
  return isNaN(date.getTime()) ? null : date
}

export const formatearFechaVisual = (val: any): string => {
  const date = parsearFechaDBF(val)
  if (!date) return '-'
  const d = String(date.getDate()).padStart(2, '0')
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const y = date.getFullYear()
  return `${d}/${m}/${y}`
}

export const calcularAniosAntiguedad = (
  fechaIngreso: any,
  fechaLiquidacion: any
): number => {
  const ingreso = parsearFechaDBF(fechaIngreso)
  const liquidacion = parsearFechaDBF(fechaLiquidacion) || new Date()

  if (!ingreso) return 0

  let anios = liquidacion.getFullYear() - ingreso.getFullYear()
  const diferenciaMeses = liquidacion.getMonth() - ingreso.getMonth()

  if (
    diferenciaMeses < 0 ||
    (diferenciaMeses === 0 && liquidacion.getDate() - ingreso.getDate() < 0)
  ) {
    anios--
  }

  return Math.max(0, anios)
}

// Extracción directa de las columnas oficiales de Memory Worky
export const obtenerFechaEmpleadoFlexible = (empleado: any, tipo: 'ingreso' | 'reconocida' = 'ingreso'): any => {
  if (!empleado) return ''

  if (tipo === 'reconocida') {
    const clavesReconocida = [
      'FECHA_INGRESO_RECONOCIDA_AUTOMATICA',
      'FECHA_INGRESO_RECONOCIDA', 'FECHA_RECONOCIDA',
      'EM_FECHAINGREC', 'EM_FECINGREC', 'EM_FECHINGR', 'EM_FECINGR',
      'EM_FECHREC', 'EM_FECREC', 'EM_FECANT', 'EM_FECHANT', 'EM_FECHAANT',
    ]
    const pareceFecha = (valor: any): boolean => {
      if (valor instanceof Date) return !isNaN(valor.getTime())
      const texto = String(valor ?? '').trim()
      return (/^\d{8}$/.test(texto) || /^\d{1,2}[-/]\d{1,2}[-/]\d{4}$/.test(texto) || /^\d{4}[-/]\d{1,2}[-/]\d{1,2}/.test(texto)) && !!parsearFechaDBF(valor)
    }
    const claveReconocida = clavesReconocida.find((clave) => pareceFecha(empleado[clave]))
    if (claveReconocida) return empleado[claveReconocida]

    const clavePorNombreReconocida = Object.keys(empleado).find((clave) => {
      const nombre = clave.toUpperCase()
      return /(RECONOC|RECON|ANTIG)/.test(nombre) && /(INGR|FECH|ALTA)/.test(nombre) && pareceFecha(empleado[clave])
    })
    return clavePorNombreReconocida ? empleado[clavePorNombreReconocida] : ''
  }

  const clavesIngreso = [
    'FECHA_INGRESO_AUTOMATICA',
    'EM_FECHING', 'EM_FECING', 'EM_FECHAING', 'EM_FECHA_INGRESO',
    'EM_INGRESO', 'EM_FECALT', 'EM_FECHAALTA', 'EM_ALTA',
    'FECHA_INGRESO', 'FECHAINGRESO', 'FECHA_ALTA', 'FECHAALTA',
  ]
  const claveEncontrada = clavesIngreso.find((clave) => empleado[clave] !== undefined && empleado[clave] !== null && String(empleado[clave]).trim() !== '')
  if (claveEncontrada) return empleado[claveEncontrada]

  const clavePorNombre = Object.keys(empleado).find((clave) => {
    const nombre = clave.toUpperCase()
    return /(INGR|ALTA)/.test(nombre) && !/(NAC|BAJA|ANTIGU)/.test(nombre)
  })
  if (clavePorNombre) return empleado[clavePorNombre]

  return ''
}

const obtenerCuotaSindical = (legajo: string, codigo: number, perfil: PerfilEmpresa) => {
  const numeroLegajo = Number(legajo)
  if (codigo === 7003 || perfil.legajosAsimra.includes(numeroLegajo)) {
    return { descripcion: 'ASIMRA' }
  }
  if (perfil.legajosAporteSolidario.includes(numeroLegajo)) {
    return { descripcion: 'Aporte Solidario' }
  }
  return { descripcion: 'Sindicato' }
}

const descripcionDescuentoNormalizada = (codigo: number, descripcion: string, legajo: string, perfil: PerfilEmpresa): string => {
  const etiquetaPerfil = perfil.etiquetasDescuentos[String(codigo)]
  if (etiquetaPerfil) return etiquetaPerfil
  if ([7000, 7015].includes(codigo)) return descripcion
  if (codigo === 5900 || codigo === 7003) return obtenerCuotaSindical(legajo, codigo, perfil).descripcion

  const texto = descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
  if (/JUBILACION|SIPA/.test(texto)) return 'Jubilación'
  if (/19032|INSSJP|PAMI/.test(texto)) return 'Ley 19032'
  if (/OBRA SOCIAL|ANSSAL/.test(texto)) return 'Obra Social'
  if (/SINDICATO|ASIMRA|APORTE SOLIDARIO/.test(texto)) return obtenerCuotaSindical(legajo, codigo, perfil).descripcion
  return descripcion
}

export function procesarLiquidacionEmpleado(
  movimientos: any[],
  legajo: string,
  conceptosMap: Record<string, string>,
  empleadoDBF: any,
  fechaLiquidacion: any,
  opcionesConceptos: Partial<OpcionesConceptosRecibo> = {},
): DatosReciboProcesados {
  const perfil = opcionesConceptos.perfil ?? PERFIL_BASE
  const fechaIngreso = obtenerFechaEmpleadoFlexible(empleadoDBF, 'ingreso')
  const fechaIngresoReconocida = obtenerFechaEmpleadoFlexible(empleadoDBF, 'reconocida') || fechaIngreso
  const fechaPagoDBF = formatearFechaVisual(fechaLiquidacion)
  const fechaPagoManual = opcionesConceptos.fechaPagoManual?.trim()
  const fechaPago = fechaPagoManual && /^\d{4}-\d{2}-\d{2}$/.test(fechaPagoManual)
    ? `${fechaPagoManual.slice(8, 10)}/${fechaPagoManual.slice(5, 7)}/${fechaPagoManual.slice(0, 4)}`
    : fechaPagoDBF
  const lugarPago = opcionesConceptos.bancoPagoHaberes?.trim() ||
    obtenerBancoEmpleado(empleadoDBF, opcionesConceptos.bancosPorCodigo)

  const movs = movimientos.filter(
    (m) => String(Number(m.EM_CODIGO)) === String(Number(legajo))
  )

  const haberes: ConceptoRecibo[] = []
  const descuentos: ConceptoRecibo[] = []
  const contribucionesEmpleador: ConceptoRecibo[] = []

  let totalHaberesRem = 0
  let totalHaberesNoRem = 0

  let segSocTrabajador = 0
  let segSocEmpleador = 0
  let osTrabajador = 0
  let montoObraSocialRecibo = 0
  let osEmpleador = 0
  let inssjpTrabajador = 0
  const inssjpEmpleador = 0
  let artEmpleador = 0
  let scvoEmpleador = 0
  const tipoLiquidacion = String(opcionesConceptos.tipoLiquidacion || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toUpperCase()
  const esSA = tipoLiquidacion === 'SA' || tipoLiquidacion.trim() === 'SA' || tipoLiquidacion.includes('SIN APORTES')
  const esLiquidacionSinAportes = esSA

  movs.forEach((m) => {
    const codNum = Number(m.CO_CODIGO)
    if (codNum === 9914) return

    const codStr = String(codNum)
    const esAporteUOM = [7000, 7015].includes(codNum)
    const totalDBF = esAporteUOM
      ? Math.max(Number(m.MV_TOTALPE) || 0, Number(m.monto) || 0)
      : Number(m.MV_TOTALPE) || 0
    const total = totalDBF
    const base = Number(m.MV_VALORPE) || 0
    const cantidad = Number(m.MV_CANTIDA) || 0
    let descripcion = conceptosMap[codStr] || `Concepto ${codStr}`

    if (codNum === 9910) descripcion = 'Contribución ART'
    if (!conceptosMap[codStr] && codNum === 9911) descripcion = 'Contribución Jubilación / SIPA'
    if (!conceptosMap[codStr] && codNum === 9912) descripcion = 'Contribución Obra Social'
    if (!conceptosMap[codStr] && codNum === 9913) descripcion = 'SCVO'

    if (!debeIncluirConceptoOpcional(codStr, descripcion, opcionesConceptos) &&
      !(esLiquidacionSinAportes && [9910, 9913].includes(codNum))) return

    if (esLiquidacionSinAportes && (
      codNum === 211 || codNum === 393 ||
      (codNum >= 5000 && codNum < 5800) ||
      [5900, 7001, 7002, 7003, 7004].includes(codNum)
    )) return

    if (codNum === 211 || codNum === 393) {
      if (total !== 0) {
        haberes.push({ codigo: codStr, descripcion, cantidad, base, total })
        totalHaberesRem += total
      }
      return
    }

    if (codNum === 701 && fechaIngreso) {
      const anios = calcularAniosAntiguedad(fechaIngreso, fechaLiquidacion)
      console.log(`[MAPPER] Concepto 701 detectado. Años calculados: ${anios} usando fecha:`, fechaIngreso)
      
      const leyendaAdicional = anios > 10 
        ? `(1% x ${anios} años + 1% adicional)` 
        : `(1% x ${anios} años)`
        
      descripcion = `${descripcion}\n${leyendaAdicional}`
    }

    if (codNum === 700) {
      const diasVacaciones = cantidad > 35 ? cantidad / 9 : cantidad
      descripcion = `VACACIONES (${diasVacaciones} días)`
    }

    if (esLlegadaTarde(codNum, descripcion)) {
      const totalLlegadaTarde = -Math.abs(total)
      if (totalLlegadaTarde !== 0) {
        haberes.push({ codigo: codStr, descripcion, cantidad: Math.abs(cantidad), base: Math.abs(base), total: totalLlegadaTarde })
        totalHaberesRem += totalLlegadaTarde
      }
    } else if (codNum === 5007 || codNum === 5020) {
      if (total > 0) {
        montoObraSocialRecibo += Math.abs(total)
        osTrabajador += Math.abs(total)
      }
    } else if (codNum === 7004) {
      if (total > 0) {
        descuentos.push({
          codigo: codStr,
          descripcion: descripcionDescuentoNormalizada(codNum, descripcion, legajo, perfil),
          cantidad: Math.abs(cantidad),
          base: Math.abs(base),
          total: Math.abs(total),
        })
      }
    } else if (codNum >= 1 && codNum < 4000) {
      if (total > 0) {
        haberes.push({ codigo: codStr, descripcion, cantidad, base, total })
        if (esConceptoNoRemunerativo(codNum, descripcion, m, perfil)) {
          totalHaberesNoRem += total
        } else {
          totalHaberesRem += total
        }
      }
    } else if ((codNum >= 5000 && codNum < 5800) || [5900, 6050, 7000, 7001, 7002, 7003, 7015, 7050].includes(codNum)) {
      if (total > 0) {
        descuentos.push({ codigo: codStr, descripcion: descripcionDescuentoNormalizada(codNum, descripcion, legajo, perfil), cantidad, base, total })

        if (codNum === 5001 || codNum === 5003) segSocTrabajador += total
        if (codNum === 5005 || codNum === 5006) inssjpTrabajador += total
        if (codNum === 5022) osTrabajador += total
      }
    } else if (codNum >= 9910 && codNum <= 9999) {
      if (esLiquidacionSinAportes && [9911, 9912].includes(codNum)) return
      if (esLiquidacionSinAportes && ![9910, 9913].includes(codNum)) return

      const descripcionNormalizada = descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
      if (total > 0) {
        const montoFFEP = codNum === 9910 && opcionesConceptos.incluirFFEP
          ? Math.max(0, Number(opcionesConceptos.valorFFEP) || 0)
          : 0
        contribucionesEmpleador.push({
          codigo: codStr,
          descripcion: montoFFEP > 0 ? 'Contribución ART + FFEP' : descripcion,
          cantidad,
          base,
          total: total + montoFFEP,
        })
        if (codNum === 9911 || /CONTRIBUCION.*(JUBILACION|SIPA)|(JUBILACION|SIPA).*CONTRIBUCION/.test(descripcionNormalizada)) {
          segSocEmpleador += total
        }
        if (codNum === 9912) osEmpleador += total
        if (codNum === 9910) artEmpleador += total + montoFFEP
        if (codNum === 9913) scvoEmpleador += total
      }
    }
  })

  if (montoObraSocialRecibo > 0) {
    descuentos.push({
      codigo: '5020',
      descripcion: 'Obra Social',
      cantidad: 0.03,
      base: 0,
      total: montoObraSocialRecibo,
    })
  }

  const montoFFEPManual = opcionesConceptos.incluirFFEP &&
    (esLiquidacionSinAportes || opcionesConceptos.incluirArt)
    ? Math.max(0, Number(opcionesConceptos.valorFFEP) || 0)
    : 0
  const existeART = contribucionesEmpleador.some((concepto) => Number(concepto.codigo) === 9910)
  if (montoFFEPManual > 0 && !existeART) {
    contribucionesEmpleador.push({
      codigo: '9910',
      descripcion: 'Contribución ART + FFEP',
      cantidad: 1,
      base: 0,
      total: montoFFEPManual,
    })
    artEmpleador += montoFFEPManual
  }

  if (opcionesConceptos.incluirSeguroCCT === true) {
    const montoSeguroCCT = Math.max(0, Number(opcionesConceptos.valorSeguroCCT) || 0)
    contribucionesEmpleador.push({
      codigo: '9914',
      descripcion: 'Seguro de CCT',
      cantidad: 1,
      base: 0,
      total: montoSeguroCCT,
    })
  }

  if (!esLiquidacionSinAportes && opcionesConceptos.incluirSeguroAsimra) {
    const montoSeguroAsimra = Math.max(0, Number(opcionesConceptos.valorSeguroAsimra) || 0)
    if (montoSeguroAsimra > 0) {
      contribucionesEmpleador.push({
        codigo: '7004',
        descripcion: 'Seguro ASIMRA',
        cantidad: 1,
        base: 0,
        total: montoSeguroAsimra,
      })
    }
  }

  const contribucionesEmpleadorFinales = contribucionesEmpleador.filter((concepto) => {
    const codigo = Number(concepto.codigo)
    if (codigo === 9914 && opcionesConceptos.incluirSeguroCCT !== true) return false
    if (codigo === 9911 && opcionesConceptos.incluirSIPA === false) return false
    if (codigo === 9912 && opcionesConceptos.incluirObraSocialPatronal === false) return false

    if (!esSA) return true

    const descripcion = concepto.descripcion.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase()
    const esConceptoBloqueado = [9911, 9912].includes(codigo) ||
      descripcion.includes('SIPA') || descripcion.includes('OBRA SOCIAL')
    return !esConceptoBloqueado && [9910, 9913, 9914].includes(codigo)
  })

  const totalHab = totalHaberesRem + totalHaberesNoRem
  const existeConceptoAsimra = movs.some((movimiento) => Number(movimiento.CO_CODIGO) === 7003)
  const existeConceptoSindicatoDosPorciento = movs.some((movimiento) => Number(movimiento.CO_CODIGO) === 7050)
  const codigoCuotaSindical = existeConceptoAsimra ? 7003 : existeConceptoSindicatoDosPorciento ? 7050 : 5900
  const cuotaSindical = obtenerCuotaSindical(legajo, codigoCuotaSindical, perfil)
  const cuotaSindicatoExtraida = descuentos
    .filter((descuento) => [5900, 7000, 7003, 7015, 7050].includes(Number(descuento.codigo)))
    .reduce((total, descuento) => total + descuento.total, 0)

  const subtotalContribucionesEmpleador = contribucionesEmpleadorFinales
    .filter((concepto) => Number(concepto.total) > 0)
    .reduce((subtotal, concepto) => subtotal + concepto.total, 0)
  const totalDesc = descuentos.reduce((suma, descuento) => suma + descuento.total, 0)
  const movimientoSueldoBasico = [4901, 4904]
    .map((codigo) => movs.find((movimiento) =>
      Number(movimiento.CO_CODIGO) === codigo &&
      (Number(movimiento.MV_TOTALPE) > 0 || Number(movimiento.MV_VALORPE) > 0)
    ))
    .find(Boolean)
  const totalSueldoBasico = Number(movimientoSueldoBasico?.MV_TOTALPE) || 0
  const sueldoBasicoDesdeMovimiento = totalSueldoBasico > 0
    ? totalSueldoBasico
    : Number(movimientoSueldoBasico?.MV_VALORPE) || 0
  const basicoConvenio = sueldoBasicoDesdeMovimiento

  return {
    fechaPago,
    lugarPago,
    haberes: haberes.sort((a, b) => Number(a.codigo) - Number(b.codigo)),
    descuentos: descuentos.sort((a, b) => Number(a.codigo) - Number(b.codigo)),
    totalHaberesRemunerativos: totalHaberesRem,
    totalHaberesNoRemunerativos: totalHaberesNoRem,
    totalHaberes: totalHab,
    totalDescuentos: totalDesc,
    netoAPercibir: totalHab - totalDesc,
    sueldoBruto: totalHab,
    basicoConvenio,
    etiquetaCuotaSindicato: cuotaSindical.descripcion,
    fechaIngresoEmpleado: formatearFechaVisual(fechaIngreso),
    fechaIngresoReconocidaEmpleado: formatearFechaVisual(fechaIngresoReconocida),
    subtotalContribucionesEmpleador,
    costoTotalEmpleador: totalHab + subtotalContribucionesEmpleador,
    contribucionesEmpleador: contribucionesEmpleadorFinales,
    cuotaSindicato: cuotaSindicatoExtraida,
    cargasSociales: {
      seguridadSocial: { trabajador: segSocTrabajador, empleador: segSocEmpleador, total: segSocTrabajador + segSocEmpleador },
      obraSocial: { trabajador: osTrabajador, empleador: osEmpleador, total: osTrabajador + osEmpleador },
      inssjp: { trabajador: inssjpTrabajador, empleador: inssjpEmpleador, total: inssjpTrabajador + inssjpEmpleador },
      art: { trabajador: 0, empleador: artEmpleador, total: artEmpleador },
      scvo: { trabajador: 0, empleador: scvoEmpleador, total: scvoEmpleador }
    }
  }
}