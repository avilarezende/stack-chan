import { fetch } from 'fetch'
import Modules from 'modules'
import {
  authHeaders,
  GEMINI_LIVE_INSTRUCTIONS,
  GEMINI_LIVE_LANGUAGE,
  GEMINI_LIVE_MODEL,
  GEMINI_LIVE_VOICE,
  interactionRequest,
  interactionsUrl,
  readAnswerSdp,
  readInteractionId,
  webrtcRequest,
  webrtcUrl,
} from 'ptbr-gemini-live-config'
import Timer from 'timer'

async function postJson(url, apiKey, body) {
  const response = await fetch(url, {
    method: 'POST',
    headers: authHeaders(apiKey),
    body: JSON.stringify(body),
  })
  const text = await response.text()
  if (response.status < 200 || response.status >= 300) {
    throw new Error(`Gemini Live HTTP ${response.status}`)
  }
  return text ? JSON.parse(text) : {}
}

export async function startGeminiLive(robot, settings) {
  const apiKey = settings.apiKey
  if (!apiKey) throw new Error('missing-key')
  if (!Modules.has('stackchan/gemini-transport')) throw new Error('missing-transport')
  const microphone = robot.audio.microphone
  const speaker = robot.audio.speaker
  if (!microphone) throw new Error('missing-microphone')

  trace('[gemini] connect begin\n')
  const created = await postJson(
    interactionsUrl(),
    apiKey,
    interactionRequest({
      model: settings.model ?? GEMINI_LIVE_MODEL,
      instructions: settings.instructions ?? GEMINI_LIVE_INSTRUCTIONS,
      voice: settings.voice ?? GEMINI_LIVE_VOICE,
      language: settings.language ?? GEMINI_LIVE_LANGUAGE,
    }),
  )
  const interactionId = readInteractionId(created)
  const imported = Modules.importNow('stackchan/gemini-transport', true)
  const GeminiTransport = imported?.default ?? imported
  let connected = false
  let closed = false
  let transport
  let statsTimer
  let lastCaptured = 0
  let lastRendered = 0
  let lastStatsAt = Date.now()

  function stopStats() {
    if (statsTimer !== undefined) Timer.clear(statsTimer)
    statsTimer = undefined
  }

  function logStats(reason) {
    const stats = transport?.stats ?? {}
    const now = Date.now()
    const elapsed = Math.max(1, now - lastStatsAt) / 1000
    const captured = Number(stats.capturedSamples ?? 0)
    const rendered = Number(stats.renderedSamples ?? 0)
    trace(
      `[gemini] ${reason} connected=${connected ? 1 : 0} micFps=${((captured - lastCaptured) / 160 / elapsed).toFixed(1)} ` +
        `rxBps=${(((rendered - lastRendered) * 2) / elapsed).toFixed(0)} inRate=${stats.requestedRate ?? 16000} ` +
        `outRate=16000 underruns=${stats.underruns ?? 0} overruns=${stats.overruns ?? 0} ` +
        `heap=${stats.freeHeap ?? 'na'} internal=${stats.freeInternalHeap ?? 'na'} psram=${stats.freePsram ?? 'na'}\n`,
    )
    lastCaptured = captured
    lastRendered = rendered
    lastStatsAt = now
  }

  const session = {
    get connected() {
      return connected
    },
    setMuted(muted) {
      transport?.setMuted(muted)
    },
    async close() {
      if (closed) return
      closed = true
      stopStats()
      trace('[gemini] disconnect reason=local-close\n')
      try {
        transport?.send(JSON.stringify({ event_type: 'interaction.complete' }))
      } catch {}
      await transport?.close()
    },
  }

  const offer = await new Promise((resolve, reject) => {
    transport = new GeminiTransport(
      (event) => {
        if (closed) return
        if (event.type === 'offer') {
          resolve(event.sdp)
          return
        }
        if (event.type === 'message') {
          try {
            const message = JSON.parse(event.data)
            if (message.event_type === 'interaction.connected') {
              connected = true
              transport.setMuted(false)
              trace('[gemini] connected\n')
              stopStats()
              statsTimer = Timer.repeat(() => logStats('stats'), 1000)
              settings.onConnected?.()
            } else if (message.event_type === 'output.transcript.delta' && message.text) {
              settings.onTranscript?.(message)
            } else if (message.event_type === 'error') {
              settings.onError?.(message.error?.message ?? 'Gemini Live error')
            }
          } catch (error) {
            settings.onError?.(String(error))
          }
          return
        }
        if (event.type === 'error' || event.type === 'closed' || event.type === 'disconnected') {
          connected = false
          stopStats()
          trace(`[gemini] disconnect reason=${event.type}\n`)
          if (!closed) settings.onClosed?.()
        }
      },
      { microphone, speaker },
    )
    transport.setVolume(settings.volume ?? 0.4)
    transport.start().catch(reject)
  })

  const answer = await postJson(webrtcUrl(interactionId), apiKey, webrtcRequest(offer))
  transport.acceptAnswer(readAnswerSdp(answer))
  return session
}
