import { CAPTURE, detectFace, gazeFromFace } from 'camera-face-follow-detect'
import Preference from 'preference'
import Timer from 'timer'

const INTERVAL_MS = 800
const BOOT_DELAY_MS = 8000
const HAPPY = 3
const NEUTRAL = 0

function readCameraFault() {
  try {
    return Preference.get('camera', 'fault')
  } catch {
    return undefined
  }
}

function writeCameraFault(value) {
  try {
    if (value) Preference.set('camera', 'fault', value)
    else Preference.delete('camera', 'fault')
  } catch {
    // Preference storage is optional; the in-memory latch still stops retries.
  }
}

export function cameraFollowEnabled(config) {
  if (config?.camera?.fault === 'pending' || readCameraFault() === 'pending') return false
  const value = config?.camera?.follow ?? config?.cameraFollow?.enabled
  return value === true || value === 'on' || value === 'true'
}

export function startFaceFollow(robot, options = {}) {
  const intervalMs = options.intervalMs ?? INTERVAL_MS
  const bootDelayMs = options.bootDelayMs ?? BOOT_DELAY_MS
  let enabled = options.enabled === true
  let paused = false
  let timer
  let delayTimer
  let busy = false
  let present = false
  let closed = false
  let faulted = readCameraFault() === 'pending'

  function clearTimers() {
    if (timer !== undefined) Timer.clear(timer)
    if (delayTimer !== undefined) Timer.clear(delayTimer)
    timer = undefined
    delayTimer = undefined
  }

  function disableAfterFault(reason) {
    faulted = true
    enabled = false
    present = false
    writeCameraFault('failed')
    clearTimers()
    try {
      robot.motion.lookAway()
    } catch {
      // The face can already be closed when a camera fault is reported.
    }
    options.onFault?.(reason)
  }

  async function sample() {
    if (closed || paused || !enabled || busy || faulted || robot.lifecycle.closed) return
    if (!robot.camera) return
    busy = true
    writeCameraFault('pending')
    try {
      const opened = await robot.camera.open(CAPTURE)
      if (!opened?.ok) {
        disableAfterFault(opened?.error?.message ?? 'camera open failed')
        return
      }
      const session = opened.value
      try {
        if (closed || paused || robot.lifecycle.closed) return
        const captured = await session.capture(CAPTURE)
        if (!captured?.ok) {
          disableAfterFault(captured?.error?.message ?? 'camera capture failed')
          return
        }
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
        writeCameraFault()
      } finally {
        await session.close()
      }
    } catch (error) {
      disableAfterFault(error?.message ?? String(error))
    } finally {
      if (!faulted) writeCameraFault()
      busy = false
    }
  }

  function arm() {
    if (timer !== undefined) Timer.clear(timer)
    timer = Timer.repeat(() => {
      void sample()
    }, intervalMs)
  }

  function scheduleStart() {
    if (!enabled || paused || closed || faulted) return
    if (delayTimer !== undefined) Timer.clear(delayTimer)
    delayTimer = Timer.set(() => {
      delayTimer = undefined
      if (!closed && enabled && !paused && !faulted) arm()
    }, bootDelayMs)
  }

  if (enabled) scheduleStart()

  return {
    get enabled() {
      return enabled
    },
    setEnabled(value) {
      if (value) {
        faulted = false
        writeCameraFault()
      }
      enabled = Boolean(value)
      if (!enabled) {
        present = false
        clearTimers()
        robot.motion.lookAway()
      } else if (!paused) {
        scheduleStart()
      }
    },
    pause() {
      paused = true
      clearTimers()
    },
    resume() {
      paused = false
      if (enabled && !closed && !faulted) scheduleStart()
    },
    close() {
      closed = true
      clearTimers()
      robot.motion.lookAway()
    },
  }
}
