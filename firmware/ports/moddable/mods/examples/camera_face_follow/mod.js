import * as DefaultBehavior from 'app-default-behavior/on-context-created'
import { startFaceFollow } from 'camera-face-follow'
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
      onAppear() {
        context.ui.showBalloon('Olá!')
      },
    })
    context.lifecycle.onClose(() => follow.close())
    context.ui.drawer.addDrawerButton({
      key: 'camera-face-follow:toggle',
      label: 'Seguir rosto',
      kind: 'toggle',
      initialState: true,
      callback() {
        follow.setEnabled(!follow.enabled)
        context.ui.drawer.setDrawerButtonState('camera-face-follow:toggle', follow.enabled)
      },
    })
  },
})
