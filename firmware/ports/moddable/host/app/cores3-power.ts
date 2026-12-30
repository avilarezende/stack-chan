import Timer from 'timer'

const POWER_LOG_INTERVAL_MS = 10_000
const INPUT_CURRENT_LIMIT_500MA = 0b001

export type Axp2101Registers = {
  readUint8(register: number): number
  writeUint8(register: number, value: number): void
}

export type CoreS3PowerSample = {
  vbusGood: boolean
  batteryPresent: boolean
  batfetOpen: boolean
  batteryMv: number
  vbusMv: number
  vsysMv: number
  batteryPercent: number | undefined
  inputLimit: number
  chargeCurrent: number
  dcdc: number
  ldo: number
  dldo1: number
  brightness: number
}

function adcMillivolts(power: Axp2101Registers, highRegister: number): number {
  const high = power.readUint8(highRegister)
  const low = power.readUint8(highRegister + 1)
  return ((high & 0x3f) << 8) | low
}

export function readCoreS3Power(power: Axp2101Registers, brightness: number): CoreS3PowerSample {
  const status = power.readUint8(0x00)
  const percent = power.readUint8(0xa4)
  return {
    vbusGood: (status & 0x20) !== 0,
    batteryPresent: (status & 0x08) !== 0,
    batfetOpen: (status & 0x10) !== 0,
    batteryMv: adcMillivolts(power, 0x34),
    vbusMv: adcMillivolts(power, 0x38),
    vsysMv: adcMillivolts(power, 0x3a),
    batteryPercent: percent <= 100 ? percent : undefined,
    inputLimit: power.readUint8(0x16) & 0x07,
    chargeCurrent: power.readUint8(0x62) & 0x1f,
    dcdc: power.readUint8(0x80),
    ldo: power.readUint8(0x90),
    dldo1: power.readUint8(0x99) & 0x1f,
    brightness,
  }
}

export function formatCoreS3Power(sample: CoreS3PowerSample): string {
  return (
    `[power] vbus=${sample.vbusGood ? 1 : 0} vbusMv=${sample.vbusMv} ` +
    `bat=${sample.batteryPresent ? 1 : 0} batfet=${sample.batfetOpen ? 1 : 0} ` +
    `batMv=${sample.batteryMv} batPct=${sample.batteryPercent ?? 'na'} vsysMv=${sample.vsysMv} ` +
    `iinlim=${sample.inputLimit} ichg=${sample.chargeCurrent} ` +
    `dcdc=0x${sample.dcdc.toString(16)} ldo=0x${sample.ldo.toString(16)} ` +
    `dldo1=${sample.dldo1} brightness=${sample.brightness}\n`
  )
}

/** Keep DCDC1 and the DLDO1 backlight on, including when the CoreS3 is running from battery. */
export function holdCoreS3Backlight(power: Axp2101Registers, brightness: number): void {
  const adc = power.readUint8(0x30)
  power.writeUint8(0x30, adc | 0x07)
  const charger = power.readUint8(0x18)
  power.writeUint8(0x18, charger | 0x0a)
  if ((power.readUint8(0x00) & 0x20) !== 0) {
    const limit = power.readUint8(0x16)
    power.writeUint8(0x16, (limit & ~0x07) | INPUT_CURRENT_LIMIT_500MA)
  }
  power.writeUint8(0x80, power.readUint8(0x80) | 0x01)
  const level = Math.min(100, Math.max(1, Math.round(brightness)))
  let code = Math.round((level * 255) / 100)
  code = (code + 641) >> 5
  power.writeUint8(0x99, code)
  power.writeUint8(0x90, power.readUint8(0x90) | 0x80)
}

export function startCoreS3PowerMonitor(
  power: Axp2101Registers | undefined,
  readBrightness: () => number,
  writeBrightness: (value: number) => void,
): (() => void) | undefined {
  if (!power) return undefined
  const tick = () => {
    try {
      const brightness = readBrightness()
      holdCoreS3Backlight(power, brightness)
      writeBrightness(brightness)
      trace(formatCoreS3Power(readCoreS3Power(power, brightness)))
    } catch (error) {
      trace(`[power] monitor failed ${error}\n`)
    }
  }
  tick()
  const timer = Timer.repeat(tick, POWER_LOG_INTERVAL_MS)
  return () => Timer.clear(timer)
}
