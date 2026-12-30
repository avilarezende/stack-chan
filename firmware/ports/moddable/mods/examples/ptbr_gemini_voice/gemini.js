export const GEMINI_LIVE_MODEL = 'gemini-live-1'
export const GEMINI_LIVE_VOICE = 'Kore'
export const GEMINI_LIVE_LANGUAGE = 'pt-BR'
export const GEMINI_LIVE_INSTRUCTIONS =
  'Você é Alfred, um assistente de voz amigável. Fale sempre em português do Brasil, com respostas curtas e naturais, em uma ou duas frases. Não use markdown.'

const BASE = 'https://generativelanguage.googleapis.com/v1beta'

export function interactionRequest({ model, instructions, voice, language }) {
  return {
    model: model ?? GEMINI_LIVE_MODEL,
    store: false,
    system_instruction: instructions ?? GEMINI_LIVE_INSTRUCTIONS,
    generation_config: {
      thinking_level: 'minimal',
      speech_config: [{ voice: voice ?? GEMINI_LIVE_VOICE, language: language ?? GEMINI_LIVE_LANGUAGE }],
    },
  }
}

export function webrtcRequest(offerSdp) {
  return { offer_sdp: offerSdp }
}

export function readInteractionId(payload) {
  if (!payload || typeof payload.id !== 'string' || !payload.id) throw new Error('Missing Gemini interaction id')
  return payload.id
}

export function readAnswerSdp(payload) {
  const sdp = payload?.answer_sdp ?? payload?.sdp
  if (typeof sdp !== 'string' || !sdp.startsWith('v=0')) throw new Error('Missing Gemini SDP answer')
  return sdp
}

export function interactionsUrl() {
  return `${BASE}/interactions`
}

export function webrtcUrl(interactionId) {
  return `${BASE}/interactions/${encodeURIComponent(interactionId)}:webrtc`
}

export function isGeminiQuotaFailure(status, body) {
  return status === 429 || /RESOURCE_EXHAUSTED|quota|rate.?limit/i.test(String(body ?? ''))
}

export function authHeaders(apiKey) {
  return {
    'Content-Type': 'application/json',
    'x-goog-api-key': apiKey,
  }
}
