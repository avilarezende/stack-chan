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
  isGeminiQuotaFailure,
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
    const quota = isGeminiQuotaFailure(response.status, text)
    trace(`[gemini] http ${response.status}${quota ? ' quota' : ''}\n`)
    const error = new Error(quota ? 'Gemini free quota exceeded' : `Gemini Live HTTP ${response.status}`)
    error.quota = quota
    throw error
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
  let lastEncoded = 0
  let lastMessages = 0
  let lastUnderruns = 0
  let lastRxChunks = 0
  let lastStatsAt = Date.now()
  let lastRxAt = 0
  let watchdogTimer

  function stopStats() {
    if (statsTimer !== undefined) Timer.clear(statsTimer)
    if (watchdogTimer !== undefined) Timer.clear(watchdogTimer)
    statsTimer = undefined
    watchdogTimer = undefined
  }

  function logStats(reason) {
    const stats = transport?.stats ?? {}
    const now = Date.now()
    const elapsed = Math.max(1, now - lastStatsAt) / 1000
    const captured = Number(stats.capturedSamples ?? 0)
    const rendered = Number(stats.renderedSamples ?? 0)
    const encoded = Number(stats.encodedFrames ?? 0)
    const messages = Number(stats.dataMessages ?? 0)
    const rxChunks = Number(stats.rxChunks ?? 0)
    const underruns = Number(stats.underruns ?? 0)
    if (rendered > lastRendered || messages > lastMessages || rxChunks > lastRxChunks) lastRxAt = now
    const quietMs = lastRxAt ? now - lastRxAt : now - lastStatsAt
    trace(
      `[gemini] ${reason} connected=${connected ? 1 : 0} micFps=${((captured - lastCaptured) / 160 / elapsed).toFixed(1)} ` +
        `micLevel=${stats.micLevel ?? 0} cleanLevel=${stats.cleanLevel ?? 0} ` +
        `txFps=${((encoded - lastEncoded) / elapsed).toFixed(1)} txBps=${(((encoded - lastEncoded) * Number(stats.sourceFrameBytes ?? 0)) / elapsed).toFixed(0)} ` +
        `rxBps=${(((rendered - lastRendered) * 2) / elapsed).toFixed(0)} rxChunks=${rxChunks - lastRxChunks} ` +
        `rxBytes=${stats.rxChunkBytes ?? 0} rxGapMs=${stats.rxGapMs ?? 0} maxRxGapMs=${stats.maxRxGapMs ?? 0} ` +
        `bufferedMs=${stats.bufferedMs ?? 0} quietMs=${quietMs} events=${messages} ` +
        `inRate=${stats.requestedRate ?? 16000} outRate=16000 underruns=${underruns}(+${underruns - lastUnderruns}) ` +
        `overruns=${stats.overruns ?? 0} heap=${stats.freeHeap ?? 'na'} internal=${stats.freeInternalHeap ?? 'na'} ` +
        `psram=${stats.freePsram ?? 'na'}\n`,
    )
    lastCaptured = captured
    lastRendered = rendered
    lastEncoded = encoded
    lastMessages = messages
    lastUnderruns = underruns
    lastRxChunks = rxChunks
    lastStatsAt = now
  }

  function armWatchdog() {
    if (watchdogTimer !== undefined) Timer.clear(watchdogTimer)
    watchdogTimer = Timer.repeat(() => {
      if (closed || !connected) return
      const quietMs = Date.now() - lastRxAt
      if (quietMs < 45000) return
      trace(`[gemini] watchdog no server audio or events for ${quietMs}ms\n`)
      settings.onError?.('O Gemini não respondeu. Voltando a escutar.')
      void session.close().then(() => settings.onClosed?.())
    }, 5000)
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
            const kind = message.event_type ?? message.type ?? 'unknown'
            const detail = message.error?.code ?? message.error?.status ?? message.code ?? ''
            trace(`[gemini] event ${kind}${detail ? ` ${detail}` : ''}\n`)
            lastRxAt = Date.now()
            if (kind === 'interaction.connected' || kind === 'setupComplete') {
              connected = true
              transport.setMuted(false)
              trace('[gemini] connected\n')
              stopStats()
              lastRxAt = Date.now()
              statsTimer = Timer.repeat(() => logStats('stats'), 1000)
              armWatchdog()
              settings.onConnected?.()
            } else if (kind === 'output.transcript.delta' && message.text) {
              settings.onTranscript?.(message)
            } else if (kind === 'error' || kind === 'goAway' || message.error) {
              const text = message.error?.message ?? message.reason ?? 'Gemini Live error'
              const quota = /RESOURCE_EXHAUSTED|quota|429|rate/i.test(`${detail} ${text}`)
              if (quota) trace('[gemini] quota exceeded\n')
              settings.onError?.(quota ? 'Cota gratuita do Gemini esgotada' : text)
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
