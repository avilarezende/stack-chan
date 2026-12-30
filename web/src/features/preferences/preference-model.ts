export const PREFERENCE_KEYS = [
  'wifi.ssid',
  'wifi.password',
  'driver.type',
  'driver.offsetPan',
  'driver.offsetTilt',
  'ui.type',
  'ui.language',
  'ui.brightness',
  'tts.type',
  'tts.host',
  'tts.port',
  'tts.token',
  'tts.voice',
  'tts.volume',
  'ai.geminiToken',
  'muse_sdk.sdk_token',
  'ai.token',
  'ai.context',
  'camera.follow',
  'wake.enabled',
  'wake.model',
  'mcp.token',
] as const

export type PreferenceKey = (typeof PREFERENCE_KEYS)[number]
export type PreferenceValues = Record<PreferenceKey, string>

export const DEFAULT_PREFERENCES: PreferenceValues = {
  'wifi.ssid': '',
  'wifi.password': '',
  'driver.type': 'm5stackchan',
  'driver.offsetPan': '0',
  'driver.offsetTilt': '0',
  'ui.type': 'simple',
  'ui.language': 'ja',
  'ui.brightness': '100',
  'tts.type': 'voicevox',
  'tts.host': '',
  'tts.port': '',
  'tts.token': '',
  'tts.voice': '',
  'tts.volume': '1',
  'ai.geminiToken': '',
  'muse_sdk.sdk_token': '',
  'ai.token': '',
  'ai.context': '',
  'camera.follow': 'off',
  'wake.enabled': 'on',
  'wake.model': 'hi-stack-chan',
  'mcp.token': '',
}

export const isPreferenceKey = (value: string): value is PreferenceKey =>
  (PREFERENCE_KEYS as readonly string[]).includes(value)

export const isMuseCredential = (key: string) => key === 'ai.geminiToken' || key === 'muse_sdk.sdk_token'
