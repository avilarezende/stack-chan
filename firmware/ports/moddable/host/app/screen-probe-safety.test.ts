import assert from 'node:assert/strict'
import test from 'node:test'

/**
 * Host `globalThis.screen` (ILI9341 / PixelsOut) is frozen/preloaded on device.
 * Monkeypatching begin/end throws TypeError: set begin: not writable and aborts startup.
 * Draw heartbeats must live in our own FaceBehavior.onTimeChanged call site instead.
 */
test('frozen host screen begin/end are not writable', () => {
  const screen: { begin: () => void; end: () => void } = {
    begin() {},
    end() {},
  }
  Object.defineProperty(screen, 'begin', {
    value: () => {},
    writable: false,
    configurable: false,
  })
  Object.defineProperty(screen, 'end', {
    value: () => {},
    writable: false,
    configurable: false,
  })

  assert.throws(() => {
    ;(screen as { begin: unknown }).begin = () => {}
  }, /not writable|Cannot assign|TypeError/i)
  assert.throws(() => {
    ;(screen as { end: unknown }).end = () => {}
  }, /not writable|Cannot assign|TypeError/i)
})

test('safe draw probe never assigns frozen screen properties', () => {
  const screen: { begin: () => void; end: () => void; frames?: number } = {
    begin() {},
    end() {},
  }
  Object.freeze(screen)

  let frames = 0
  const noteOwnDrawFrame = () => {
    frames += 1
  }

  assert.doesNotThrow(() => {
    // Call-site counter only — do not touch screen.begin/end.
    noteOwnDrawFrame()
    noteOwnDrawFrame()
  })
  assert.equal(frames, 2)
  assert.equal(typeof screen.begin, 'function')
  assert.equal(typeof screen.end, 'function')
})
