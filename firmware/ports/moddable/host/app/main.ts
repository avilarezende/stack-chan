import loadPreferences, { ignoreModConfig, loadModConfig, loadPreferenceConfig } from 'loadPreference'
import Resource from 'Resource'
import System from 'embedded:system'
import { runContextCreatedBehaviors, type StackchanAppBehavior } from 'app-behavior'
import { resolveAppBehaviors } from 'app-behavior-resolver'
import defaultBehavior from 'app-default-behavior'
import { installLaunchShortcut, prepareAppLaunch } from 'app-launch'
import { type BootWiFiRecoveryStatus, startHostBootServices } from 'boot-services'
import type { Button, StackchanContext } from 'capabilities'
import { createStackchanContext, getHostDeviceEnvironment } from 'compose'
import { DOMAIN } from 'consts'
import { startCoreS3PowerMonitor } from 'cores3-power'
import { applyDisplayBrightness } from 'display-brightness'
import { type StackchanDockRuntime, startStackchanDock } from 'dock'
import { prepareExperimentalMiniApps, registerExperimentalMiniApps } from 'experimental-mini-app-loader'
import { initializeLocalization } from 'localization'
import {
  decodeModHostApiVersion,
  isModHostApiCompatible,
  MOD_HOST_API_RESOURCE,
  STACKCHAN_HOST_API_VERSION,
} from 'mod-host-api'
import Modules from 'modules'
import { createRealtimeQoS, type RealtimeQoSAdapter, type RealtimeQoSPort } from 'realtime-qos'
import { type RuntimeInputConstructorParam, StackchanRuntimeInput } from 'runtime-input'
import {
  type StartupPhase,
  showStartupError,
  showStartupSplash,
  showWiFiConnectionStatus,
  showWiFiRecoveryChoice,
  startupErrorClass,
} from 'startup-splash'
import Timer from 'timer'
import { applyTimezone } from 'timezone-settings'

type DeviceButton = {
  onChanged: (this: DeviceButton) => void
}

type GlobalEnvironment = {
  application?: ReturnType<typeof showStartupSplash>
  button?: Partial<Record<'a' | 'c', DeviceButton>> & Pick<NonNullable<RuntimeInputConstructorParam['button']>, 'power'>
}

const globalEnv = globalThis as typeof globalThis &
  GlobalEnvironment & {
    abort?: (message: string, exception?: { message?: string; stack?: string }) => boolean
  }
const noopButtonHandler = () => undefined

function errorDetail(value: unknown): { message: string; stack: string } {
  if (value && typeof value === 'object') {
    const record = value as { message?: unknown; stack?: unknown }
    return {
      message: typeof record.message === 'string' ? record.message : '',
      stack: typeof record.stack === 'string' ? record.stack : '',
    }
  }
  if (typeof value === 'string') return { message: value, stack: '' }
  return { message: '', stack: '' }
}

function installXsAbortHook(): void {
  // Requires defines.xs.abortHook. The SDK clears mxException before calling abort,
  // then re-reads it when the hook returns true — that throws and recurses. Log once,
  // return false to skip that path, then restart from JS.
  let aborting = false
  globalEnv.abort = (message, exception) => {
    if (aborting) return false
    aborting = true
    try {
      const detail = errorDetail(exception)
      const reason = typeof message === 'string' ? message : ''
      trace(`[xs] abort ${reason}${detail.message ? ` ${detail.message}` : ''}\n`)
      if (detail.stack) trace(`[xs] stack ${detail.stack}\n`)
    } catch {
      // Never throw from the abort hook; recursion overflows the JS stack.
    }
    try {
      System.restart?.()
    } catch {
      // Fall through; returning false already avoids the SDK's recursive path.
    }
    return false
  }
}

function installPlatformInputBridge(): void {
  if (!Modules.has('wasm-button-bridge')) return
  const bridge = Modules.importNow('wasm-button-bridge') as { installWasmButtons?: () => void }
  bridge.installWasmButtons?.()
  trace('[main] installed WASM button bridge\n')
}

type ScreenPixelsOut = {
  begin?: (x: number, y: number, width: number, height: number) => void
  end?: () => void
  width?: number
  height?: number
  rotation?: number
}

/** Counts real PixelsOut.end calls (ILI9341 flush) — distinct from face/timer heartbeats. */
function installScreenDrawHeartbeat(): void {
  const screen = (globalThis as { screen?: ScreenPixelsOut }).screen
  if (!screen || typeof screen.end !== 'function') {
    trace('[ui] draw probe unavailable (no screen.end)\n')
    return
  }
  if ((screen as ScreenPixelsOut & { __drawProbe?: boolean }).__drawProbe) return
  ;(screen as ScreenPixelsOut & { __drawProbe?: boolean }).__drawProbe = true
  let frames = 0
  let lastBegin = { x: 0, y: 0, w: 0, h: 0 }
  if (typeof screen.begin === 'function') {
    const begin = screen.begin.bind(screen)
    screen.begin = (x, y, width, height) => {
      lastBegin = { x, y, w: width, h: height }
      return begin(x, y, width, height)
    }
  }
  const end = screen.end.bind(screen)
  screen.end = () => {
    frames += 1
    if (frames === 1 || frames % 30 === 0) {
      trace(
        `[ui] draw end frames=${frames} begin=${lastBegin.x},${lastBegin.y},${lastBegin.w}x${lastBegin.h} screen=${screen.width ?? '?'}x${screen.height ?? '?'} rot=${screen.rotation ?? '?'}\n`,
      )
    }
    return end()
  }
  trace('[ui] draw probe installed on screen.end\n')
}

function loadAppBehaviors(): StackchanAppBehavior[] {
  trace('[main] checking mod override\n')
  return resolveAppBehaviors(Modules, defaultBehavior, (error) => {
    trace(`[main] MOD override unavailable: ${startupErrorClass(error)}\n`)
  })
}

function installModManagerShortcut(powerButton: Button | undefined): (() => void) | undefined {
  if (!powerButton || !Modules.has('mod-manager')) return
  return installLaunchShortcut(powerButton, async () => {
    try {
      const startModManager = Modules.importNow('mod-manager') as (
        application: ReturnType<typeof showStartupSplash>,
      ) => Promise<'back'>
      await startModManager(globalEnv.application ?? showStartupSplash())
      System.restart?.()
    } catch (error) {
      trace(`[mods] shortcut failed: ${startupErrorClass(error)}\n`)
    }
  })
}

function installStartupModManagerShortcut(): void {
  const power = globalEnv.button?.power
  if (!power || !Modules.has('mod-manager')) return
  const previous = power.onChanged
  const input = new StackchanRuntimeInput({ button: { power } })
  const button = input.button?.power
  if (previous) button?.subscribe(() => previous.call(power))
  installModManagerShortcut(button)
}

function waitForBootWiFiRecoveryChoice(status: BootWiFiRecoveryStatus): Promise<'retry' | 'offline'> {
  return new Promise((resolve) => {
    let resolved = false
    const previousAHandler = globalEnv.button?.a?.onChanged
    const previousCHandler = globalEnv.button?.c?.onChanged

    const restoreButtons = () => {
      if (globalEnv.button?.a) {
        globalEnv.button.a.onChanged = previousAHandler ?? noopButtonHandler
      }
      if (globalEnv.button?.c) {
        globalEnv.button.c.onChanged = previousCHandler ?? noopButtonHandler
      }
    }
    const choose = (choice: 'retry' | 'offline') => {
      if (resolved) return
      resolved = true
      restoreButtons()
      resolve(choice)
    }

    const server = status.sntpHost ? `\n${status.sntpHost}` : ''
    trace(`[network] ${status.message}${server}: ${status.reason}\n`)
    showWiFiRecoveryChoice({
      message: status.message,
      sntpHost: status.sntpHost,
      onRetry: () => choose('retry'),
      onOffline: () => choose('offline'),
    })
    if (globalEnv.button?.a) {
      globalEnv.button.a.onChanged = () => choose('retry')
    }
    if (globalEnv.button?.c) {
      globalEnv.button.c.onChanged = () => choose('offline')
    }
  })
}

function loadRealtimeQoS(): RealtimeQoSPort {
  if (Modules.has('stackchan/realtime-qos-adapter')) {
    try {
      const adapter = Modules.importNow('stackchan/realtime-qos-adapter') as RealtimeQoSAdapter
      return createRealtimeQoS(adapter)
    } catch {
      trace('[main] realtime QoS adapter unavailable\n')
    }
  }
  return createRealtimeQoS()
}

async function main() {
  trace('[main] start\n')
  let dockRuntime: StackchanDockRuntime | undefined
  let context: StackchanContext | undefined
  let phase: StartupPhase = 'initialization'
  try {
    const realtimeQoS = loadRealtimeQoS()
    try {
      realtimeQoS.prepare()
    } catch {
      trace('[main] realtime UI scheduling unavailable\n')
    }
    const hasMod = Modules.has('mod') || Modules.has('miniapp') || Modules.has('mod/config')
    const archiveHostApi = Resource.exists(MOD_HOST_API_RESOURCE)
      ? decodeModHostApiVersion(new Uint8Array(new Resource(MOD_HOST_API_RESOURCE)))
      : undefined
    const modCompatible = !hasMod || isModHostApiCompatible(STACKCHAN_HOST_API_VERSION, archiveHostApi)
    if (!modCompatible) {
      ignoreModConfig()
      trace(`[main] MOD host API incompatible; rebuild for host API ${STACKCHAN_HOST_API_VERSION}\n`)
    }
    dockRuntime = startStackchanDock(Modules, loadModConfig())
    if (dockRuntime) trace('[main] Stackchan Dock started\n')
    installPlatformInputBridge()
    installXsAbortHook()
    initializeLocalization(loadPreferences(DOMAIN.ui).language)
    {
      const locale = loadPreferences(DOMAIN.ui).language
      // Host default: pt-BR → StackchanLatin-18, ja → k8x12-12 (unchanged from 90382cc8).
      const balloonFont = locale === 'pt-BR' ? 'StackchanLatin-18' : locale === 'zh-CN' ? 'StackchanCJK-12' : 'k8x12-12'
      trace(`[ui] locale=${locale ?? 'default'} balloonFont=${balloonFont}\n`)
    }
    installScreenDrawHeartbeat()
    applyDisplayBrightness(loadPreferences(DOMAIN.ui).brightness)
    if (Modules.has('axp2101-power-capture')) {
      const { getAxp2101Power } = Modules.importNow('axp2101-power-capture') as {
        getAxp2101Power():
          | { readUint8(register: number): number; writeUint8(register: number, value: number): void }
          | undefined
      }
      const panel = (globalThis as { power?: { brightness: number } }).power
      startCoreS3PowerMonitor(
        getAxp2101Power(),
        () => loadPreferences(DOMAIN.ui).brightness ?? panel?.brightness ?? 100,
        (value) => {
          if (panel) panel.brightness = value
        },
      )
    }
    applyTimezone(loadPreferences(DOMAIN.time).timezone)

    trace('[main] loading app behaviors\n')
    const appBehaviors = modCompatible ? loadAppBehaviors() : [defaultBehavior]
    // Launch behaviors run before startHostBootServices so the splash screen is
    // visible while network setup blocks.
    phase = 'launch'
    const launch = await prepareAppLaunch(appBehaviors, modCompatible ? prepareExperimentalMiniApps : () => null)
    trace(`[main] onLaunch shouldCreateContext=${launch.shouldCreateContext}\n`)
    if (!launch.shouldCreateContext) {
      installStartupModManagerShortcut()
      const unownedDock = dockRuntime
      dockRuntime = undefined
      unownedDock?.close()
      return
    }
    const experimentalMiniApps = launch.prepared

    phase = 'network'
    const bootServices = startHostBootServices({
      wifi: {
        onStatusChanged: showWiFiConnectionStatus,
        promptRecoveryChoice: waitForBootWiFiRecoveryChoice,
      },
    })
    const networkReady = await bootServices.connectivity.network.ready
    trace(`[main] network ready: ${networkReady.status}\n`)
    let unsubscribeShortcut: (() => void) | undefined
    phase = 'context'
    const preferences = loadPreferenceConfig()
    const ownedDock = dockRuntime
    context = createStackchanContext(preferences, {
      connectivity: bootServices.connectivity,
      remoteConversationSession: ownedDock?.remoteConversationSession,
      realtimeQoS,
      closeHandlers: [
        () => unsubscribeShortcut?.(),
        ...appBehaviors.map((behavior) => () => behavior.onClose?.()),
        ...(ownedDock ? [() => ownedDock.close()] : []),
      ],
    })
    phase = 'behavior'
    ownedDock?.onContextCreated(context)
    registerExperimentalMiniApps(experimentalMiniApps, context.ui.miniApps)
    trace('[main] app context created\n')
    await runContextCreatedBehaviors(appBehaviors, context, {
      device: getHostDeviceEnvironment(),
      config: preferences,
    })
    trace('[main] app behaviors ready\n')
    unsubscribeShortcut = installModManagerShortcut(context.input.button?.power)
    // Confirms the XS timer/UI loop stays alive after MOD setup (distinct from [power]).
    let uiTicks = 0
    const uiHeartbeat = Timer.repeat(() => {
      uiTicks += 1
      const app = globalEnv.application
      const hasContent = Boolean(app?.first)
      trace(`[ui] loop heartbeat n=${uiTicks} content=${hasContent ? 1 : 0}\n`)
    }, 5000)
    context.lifecycle.onClose(() => Timer.clear(uiHeartbeat))
  } catch (error) {
    // A newer/disposed view during async cleanup owns its screen. Do not
    // replace it with an older startup attempt's failure.
    const failedApplication = globalEnv.application
    const failedBehavior = failedApplication?.behavior
    const failedContent = failedApplication?.first
    try {
      if (context) {
        const cleanup = await context.lifecycle.close()
        if (cleanup.ok === false) trace(`[main] cleanup error ${cleanup.error.code}\n`)
      } else dockRuntime?.close()
    } catch (closeError) {
      trace(`[main] cleanup error ${startupErrorClass(closeError)}\n`)
    }
    {
      const detail = errorDetail(error)
      trace(`[main] startup failed phase=${phase} error=${startupErrorClass(error)}\n`)
      if (detail.message) trace(`[main] startup message ${detail.message}\n`)
      if (detail.stack) trace(`[main] startup stack ${detail.stack}\n`)
    }
    if (
      globalEnv.application === failedApplication &&
      (!failedApplication ||
        (failedApplication.behavior === failedBehavior && failedApplication.first === failedContent))
    ) {
      try {
        showStartupError({ phase, error, onRestart: () => System.restart?.() })
        installStartupModManagerShortcut()
      } catch (displayError) {
        const detail = errorDetail(displayError)
        trace(`[main] startup error display failed ${startupErrorClass(displayError)}\n`)
        if (detail.stack) trace(`[main] startup error display stack ${detail.stack}\n`)
      }
    }
    throw error
  }
}

void main().catch(() => undefined)
