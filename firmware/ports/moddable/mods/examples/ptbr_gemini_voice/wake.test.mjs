import assert from 'node:assert/strict'
import test from 'node:test'
import { wakeWordEnabled, wakeWordModel, wakeWordPhrase } from './wake.js'

test('wake word stays on unless the preference explicitly turns it off', () => {
  assert.equal(wakeWordEnabled({}), true)
  assert.equal(wakeWordEnabled({ wake: { enabled: 'on' } }), true)
  assert.equal(wakeWordEnabled({ wake: { enabled: 'off' } }), false)
  assert.equal(wakeWordEnabled({ wake: { enabled: false } }), false)
})

test('unknown wake models fall back to the bundled Hi, Stack Chan phrase', () => {
  assert.equal(wakeWordModel({}), 'hi-stack-chan')
  assert.equal(wakeWordPhrase({}), 'Hi, Stack Chan')
  assert.equal(wakeWordPhrase({ wake: { model: 'alfred-meu-filho' } }), 'alfred-meu-filho')
})
