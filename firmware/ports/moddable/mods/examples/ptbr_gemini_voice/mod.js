import * as DefaultBehavior from 'app-default-behavior/on-context-created'
import { cameraFollowEnabled, startFaceFollow } from 'camera-face-follow'
import { defineMod } from 'mod-kit'
import Modules from 'modules'
import { startGeminiLive } from 'ptbr-gemini-live'
import { wakeWordEnabled, wakeWordPhrase } from 'ptbr-gemini-wake'
import * as Voice from 'stackchan/voice'

function readConfig() {
  return Modules.has('mod/config') ? Modules.importNow('mod/config') : {}
}

function showBalloon(context, text) {
  if (context.lifecycle.closed) return
  try {
    // Use the host default balloon font for the active locale (same as 90382cc8).
    // Forcing StackchanLatin-18 / pt-BR preference correlated with black LCD reports.
    context.ui.showBalloon(text)
  } catch (error) {
    const message = error && typeof error === 'object' && typeof error.message === 'string' ? error.message : error
    const stack = error && typeof error === 'object' && typeof error.stack === 'string' ? error.stack : ''
    trace(`[ui] showBalloon failed: ${message}\n`)
    if (stack) trace(`[ui] showBalloon stack ${stack}\n`)
  }
}

export default defineMod({
  async setup(context, options) {
    if (typeof DefaultBehavior.setupDefaultBehavior === 'function') {
      await DefaultBehavior.setupDefaultBehavior(context, options)
    } else {
      context.lifecycle.onClose(() => DefaultBehavior.onClose())
      await DefaultBehavior.onContextCreated(context, options)
    }

    const config = readConfig()
    const live = config.geminiLive ?? {}
    const apiKey =
      typeof live.apiKey === 'string' && live.apiKey.trim() ? live.apiKey.trim() : options.config.ai?.token?.trim()
    const wakeConfig = {
      wake: {
        enabled: options.config.wake?.enabled ?? config.wake?.enabled,
        model: options.config.wake?.model ?? config.wake?.model,
      },
    }

    let session
    let talking = false
    let muted = false
    let detector
    let wakeOn = wakeWordEnabled(wakeConfig)
    const follow = context.camera
      ? startFaceFollow(context, {
          enabled: cameraFollowEnabled(options.config),
          onAppear() {
            if (!session) showBalloon(context, 'Olá!')
          },
          onFault() {
            context.ui.drawer.setDrawerButtonState('ptbr-gemini:follow', false)
            showBalloon(context, 'Câmera indisponível')
          },
        })
      : undefined

    async function stopListening() {
      const current = detector
      detector = undefined
      if (current) await current.close()
    }

    async function startListening() {
      if (!wakeOn || talking || detector || context.lifecycle.closed) return
      const microphone = context.audio.microphone
      const speaker = context.audio.speaker
      const support = Voice.getWakeWordSupport?.(microphone, speaker)
      if (!support) {
        trace('[wake] support unavailable\n')
        return
      }
      try {
        trace('[wake] opening detector\n')
        detector = await support.openDetector(
          () => {
            void onWake()
          },
          { isCurrent: () => wakeOn && !talking && !context.lifecycle.closed },
          () => {
            detector = undefined
            showBalloon(context, 'Palavra de ativação indisponível')
          },
        )
        if (detector && 'status' in detector) {
          trace(`[wake] unavailable status=${detector.status}\n`)
          detector = undefined
          return
        }
        showBalloon(context, `Diga "${wakeWordPhrase(wakeConfig)}"`)
      } catch (error) {
        detector = undefined
        const message = error && typeof error === 'object' && typeof error.message === 'string' ? error.message : error
        trace(`[wake] open failed: ${message}\n`)
        showBalloon(context, 'Palavra de ativação indisponível')
      }
    }

    async function onWake() {
      if (!wakeOn || talking) return
      trace('[wake] detected\n')
      await stopListening()
      await startConversation()
    }

    context.lifecycle.onClose(async () => {
      follow?.close()
      await stopListening()
      await session?.close()
    })

    async function stopConversation() {
      const current = session
      session = undefined
      follow?.resume()
      talking = false
      context.ui.drawer.setDrawerButtonState('ptbr-gemini:talk', false)
      if (current) await current.close()
      showBalloon(context, 'Conversa encerrada')
      await startListening()
    }

    async function startConversation() {
      if (!apiKey) {
        showBalloon(context, 'Defina a chave Gemini em ai.token')
        talking = false
        context.ui.drawer.setDrawerButtonState('ptbr-gemini:talk', false)
        await startListening()
        return
      }
      talking = true
      follow?.pause()
      await stopListening()
      showBalloon(context, 'Conectando ao Alfred...')
      try {
        session = await startGeminiLive(context, {
          apiKey,
          model: live.model,
          voice: live.voice,
          language: live.language,
          instructions: live.instructions,
          volume: live.volume,
          onConnected() {
            showBalloon(context, 'Pode falar com o Alfred')
          },
          onTranscript(message) {
            if (message.source === 'model' && message.text) showBalloon(context, message.text)
          },
          onError(message) {
            showBalloon(context, message)
          },
          onClosed() {
            void stopConversation()
          },
        })
      } catch (error) {
        session = undefined
        follow?.resume()
        talking = false
        context.ui.drawer.setDrawerButtonState('ptbr-gemini:talk', false)
        showBalloon(
          context,
          error?.quota || /quota/i.test(String(error?.message ?? error))
            ? 'Cota gratuita do Gemini esgotada'
            : `Falha na conversa: ${error.message ?? error}`,
        )
        await startListening()
      }
    }

    context.ui.drawer.addDrawerButton({
      key: 'ptbr-gemini:talk',
      label: 'Falar com Alfred',
      kind: 'toggle',
      initialState: false,
      callback() {
        context.ui.closeDrawer()
        if (talking) return stopConversation()
        return startConversation()
      },
    })
    context.ui.drawer.addDrawerButton({
      key: 'ptbr-gemini:mute',
      label: 'Silenciar microfone',
      kind: 'toggle',
      initialState: false,
      callback() {
        muted = !muted
        session?.setMuted(muted)
        context.ui.drawer.setDrawerButtonState('ptbr-gemini:mute', muted)
      },
    })
    context.ui.drawer.addDrawerButton({
      key: 'ptbr-gemini:wake',
      label: 'Palavra de ativação',
      kind: 'toggle',
      initialState: wakeOn,
      callback() {
        wakeOn = !wakeOn
        context.ui.drawer.setDrawerButtonState('ptbr-gemini:wake', wakeOn)
        if (!wakeOn) return stopListening()
        if (!talking) return startListening()
      },
    })
    if (follow) {
      context.ui.drawer.addDrawerButton({
        key: 'ptbr-gemini:follow',
        label: 'Seguir rosto',
        kind: 'toggle',
        initialState: follow.enabled,
        callback() {
          follow.setEnabled(!follow.enabled)
          context.ui.drawer.setDrawerButtonState('ptbr-gemini:follow', follow.enabled)
        },
      })
    }

    // Same as 90382cc8: open wake during setup (acquire-first host path kept).
    await startListening()
  },
})
