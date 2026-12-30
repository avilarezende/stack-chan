import assert from 'node:assert/strict'
import test from 'node:test'
import {
  GEMINI_LIVE_LANGUAGE,
  GEMINI_LIVE_MODEL,
  interactionRequest,
  isGeminiQuotaFailure,
  readAnswerSdp,
  readInteractionId,
  webrtcRequest,
  webrtcUrl,
} from './gemini.js'

test('Gemini Live request stays on the free-tier WebRTC model and Portuguese voice settings', () => {
  const body = interactionRequest({})
  assert.equal(body.model, GEMINI_LIVE_MODEL)
  assert.equal(body.store, false)
  assert.equal(body.generation_config.speech_config[0].language, GEMINI_LIVE_LANGUAGE)
  assert.match(body.system_instruction, /Alfred/)
  assert.match(body.system_instruction, /português do Brasil/)
})

test('Gemini Live quota failures are recognized from status or error text', () => {
  assert.equal(isGeminiQuotaFailure(429, ''), true)
  assert.equal(isGeminiQuotaFailure(403, 'RESOURCE_EXHAUSTED'), true)
  assert.equal(isGeminiQuotaFailure(500, 'temporary'), false)
})

test('WebRTC signaling helpers read the documented Gemini Live fields', () => {
  assert.equal(readInteractionId({ id: 'interactions/abc' }), 'interactions/abc')
  assert.equal(readAnswerSdp({ answer_sdp: 'v=0\r\n' }), 'v=0\r\n')
  assert.deepEqual(webrtcRequest('v=0'), { offer_sdp: 'v=0' })
  assert.equal(webrtcUrl('abc'), 'https://generativelanguage.googleapis.com/v1beta/interactions/abc:webrtc')
})
