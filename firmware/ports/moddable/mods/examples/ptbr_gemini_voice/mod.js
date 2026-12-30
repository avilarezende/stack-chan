import * as DefaultBehavior from 'app-default-behavior/on-context-created'
import { cameraFollowEnabled, startFaceFollow } from 'camera-face-follow'
import { defineMod } from 'mod-kit'
import Modules from 'modules'
import { startGeminiLive } from 'ptbr-gemini-live'

function readConfig() {
  return Modules.has('mod/config') ? Modules.importNow('mod/config') : {}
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

    let session
    let talking = false
    let muted = false
    const follow = context.camera
      ? startFaceFollow(context, {
          enabled: cameraFollowEnabled(options.config),
          onAppear() {
            if (!session) context.ui.showBalloon('Olá!')
          },
          onFault() {
            context.ui.drawer.setDrawerButtonState('ptbr-gemini:follow', false)
            if (!context.lifecycle.closed) context.ui.showBalloon('Câmera indisponível')
          },
        })
      : undefined
    context.lifecycle.onClose(async () => {
      follow?.close()
      await session?.close()
    })

    async function stopConversation() {
      const current = session
      session = undefined
      follow?.resume()
      talking = false
      context.ui.drawer.setDrawerButtonState('ptbr-gemini:talk', false)
      if (current) await current.close()
      if (!context.lifecycle.closed) context.ui.showBalloon('Conversa encerrada')
    }

    async function startConversation() {
      if (!apiKey) {
        context.ui.showBalloon('Defina a chave Gemini em ai.token')
        talking = false
        context.ui.drawer.setDrawerButtonState('ptbr-gemini:talk', false)
        return
      }
      talking = true
      follow?.pause()
      context.ui.showBalloon('Conectando ao Alfred...')
      try {
        session = await startGeminiLive(context, {
          apiKey,
          model: live.model,
          voice: live.voice,
          language: live.language,
          instructions: live.instructions,
          volume: live.volume,
          onConnected() {
            if (!context.lifecycle.closed) context.ui.showBalloon('Pode falar com o Alfred')
          },
          onTranscript(message) {
            if (message.source === 'model' && message.text && !context.lifecycle.closed) {
              context.ui.showBalloon(message.text)
            }
          },
          onError(message) {
            if (!context.lifecycle.closed) context.ui.showBalloon(message)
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
        context.ui.showBalloon(`Falha na conversa: ${error.message ?? error}`)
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
  },
})
