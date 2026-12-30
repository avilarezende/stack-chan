import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatCoreS3Power, holdCoreS3Backlight, readCoreS3Power } from './cores3-power.js'

function fakePower(initial: Record<number, number>) {
  const registers = { ...initial }
  return {
    registers,
    readUint8(register: number) {
      return registers[register] ?? 0
    },
    writeUint8(register: number, value: number) {
      registers[register] = value & 0xff
    },
  }
}

test('power sample reports VBUS, battery voltage and backlight registers', () => {
  const power = fakePower({
    0: 0x28,
    22: 0x04,
    52: 0x0f,
    53: 0xa0,
    56: 0x13,
    57: 0x88,
    58: 0x0e,
    59: 0x10,
    98: 0x0d,
    128: 0x01,
    144: 0xbf,
    153: 28,
    164: 76,
  })
  const sample = readCoreS3Power(power, 100)
  assert.equal(sample.vbusGood, true)
  assert.equal(sample.batteryPresent, true)
  assert.equal(sample.batteryMv, 4000)
  assert.equal(sample.vbusMv, 5000)
  assert.equal(sample.batteryPercent, 76)
  assert.match(formatCoreS3Power(sample), /vbus=1/)
  assert.match(formatCoreS3Power(sample), /batMv=4000/)
})

test('backlight hold re-enables DCDC1 and DLDO1 and limits VBUS current only while VBUS is good', () => {
  const usb = fakePower({ 0: 0x20, 22: 0x04, 24: 0x00, 48: 0x00, 128: 0x00, 144: 0x3f, 153: 0 })
  holdCoreS3Backlight(usb, 100)
  assert.equal(usb.registers[0x16] & 0x07, 0b001)
  assert.equal(usb.registers[0x80] & 0x01, 0x01)
  assert.equal(usb.registers[0x90] & 0x80, 0x80)
  assert.equal(usb.registers[0x99], 28)

  const battery = fakePower({ 0: 0x08, 22: 0x04, 24: 0x00, 48: 0x00, 128: 0x00, 144: 0x3f, 153: 0 })
  holdCoreS3Backlight(battery, 100)
  assert.equal(battery.registers[0x16] & 0x07, 0x04)
  assert.equal(battery.registers[0x90] & 0x80, 0x80)
})
