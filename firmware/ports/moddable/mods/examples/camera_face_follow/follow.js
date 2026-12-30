import { CAPTURE, detectFace, gazeFromFace } from 'camera-face-follow-detect'
import Timer from 'timer'

const INTERVAL_MS = 800
const HAPPY = 3
const NEUTRAL = 0

export function startFaceFollow(robot, options = {}) {
  const intervalMs = options.intervalMs ?? INTERVAL_MS
  let enabled = options.enabled !== false
  let paused = false
  let timer
  let busy = false
  let present = false
  let closed = false

  async function sample() {
    if (closed || paused || !enabled || busy || robot.lifecycle.closed) return
    if (!robot.camera) return
    busy = true
    try {
      const opened = await robot.camera.open(CAPTURE)
      if (!opened.ok) return
      const session = opened.value
      try {
        if (closed || paused || robot.lifecycle.closed) return
        const captured = await session.capture(CAPTURE)
        if (!captured.ok) return
        const frame = captured.value
        try {
          if (!frame || closed || paused) return
          const face = detectFace(frame)
          if (face) {
            robot.motion.lookAt(gazeFromFace(face))
            if (!present) {
              present = true
              robot.face.setEmotion(HAPPY)
              options.onAppear?.()
            }
          } else if (present) {
            present = false
            robot.motion.lookAway()
            robot.face.setEmotion(NEUTRAL)
            options.onDisappear?.()
          }
        } finally {
          frame?.close?.()
        }
      } finally {
        await session.close()
      }
    } catch {
      // Keep the idle face running if a snapshot fails.
    } finally {
      busy = false
    }
  }

  function arm() {
    if (timer !== undefined) Timer.clear(timer)
    timer = Timer.repeat(() => {
      void sample()
    }, intervalMs)
  }

  if (enabled) arm()

  return {
    get enabled() {
      return enabled
    },
    setEnabled(value) {
      enabled = Boolean(value)
      if (!enabled) {
        present = false
        robot.motion.lookAway()
      } else if (!paused) {
        arm()
      }
    },
    pause() {
      paused = true
      if (timer !== undefined) {
        Timer.clear(timer)
        timer = undefined
      }
    },
    resume() {
      paused = false
      if (enabled && !closed) arm()
    },
    close() {
      closed = true
      if (timer !== undefined) Timer.clear(timer)
      timer = undefined
      robot.motion.lookAway()
    },
  }
}
