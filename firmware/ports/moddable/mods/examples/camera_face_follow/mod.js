import * as DefaultBehavior from 'app-default-behavior/on-context-created'
import { cameraFollowEnabled, startFaceFollow } from 'camera-face-follow'
import { defineMod } from 'mod-kit'

export default defineMod({
  async setup(context, options) {
    if (typeof DefaultBehavior.setupDefaultBehavior === 'function') {
      await DefaultBehavior.setupDefaultBehavior(context, options)
    } else {
      context.lifecycle.onClose(() => DefaultBehavior.onClose())
      await DefaultBehavior.onContextCreated(context, options)
    }

    if (!context.camera) {
      context.ui.showBalloon('Camera is not available on this host')
      return
    }

    const follow = startFaceFollow(context, {
      enabled: cameraFollowEnabled(options.config),
      onAppear() {
        context.ui.showBalloon('Olá!')
      },
      onFault() {
        context.ui.drawer.setDrawerButtonState('camera-face-follow:toggle', false)
        context.ui.showBalloon('Câmera indisponível')
      },
    })
    context.lifecycle.onClose(() => follow.close())
    context.ui.drawer.addDrawerButton({
      key: 'camera-face-follow:toggle',
      label: 'Seguir rosto',
      kind: 'toggle',
      initialState: follow.enabled,
      callback() {
        follow.setEnabled(!follow.enabled)
        context.ui.drawer.setDrawerButtonState('camera-face-follow:toggle', follow.enabled)
      },
    })
  },
})
