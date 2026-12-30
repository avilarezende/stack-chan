import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyDisplayBrightness, DEFAULT_DISPLAY_BRIGHTNESS, resolveDisplayBrightness } from './display-brightness.js'

test('missing or invalid brightness stays fully on', () => {
  assert.equal(resolveDisplayBrightness(undefined), DEFAULT_DISPLAY_BRIGHTNESS)
  assert.equal(resolveDisplayBrightness(''), DEFAULT_DISPLAY_BRIGHTNESS)
  assert.equal(resolveDisplayBrightness('bright'), DEFAULT_DISPLAY_BRIGHTNESS)
  assert.equal(resolveDisplayBrightness(Number.NaN), DEFAULT_DISPLAY_BRIGHTNESS)
})

test('brightness preference is clamped and never turns the panel off', () => {
  assert.equal(resolveDisplayBrightness(0), 1)
  assert.equal(resolveDisplayBrightness(-20), 1)
  assert.equal(resolveDisplayBrightness(40.4), 40)
  assert.equal(resolveDisplayBrightness('75'), 75)
  assert.equal(resolveDisplayBrightness(140), 100)
})

test('applyDisplayBrightness writes the resolved level to the power controller', () => {
  const power = { brightness: 10 }
  assert.equal(applyDisplayBrightness(undefined, power), 100)
  assert.equal(power.brightness, 100)
  assert.equal(applyDisplayBrightness(55, power), 55)
  assert.equal(power.brightness, 55)
})
