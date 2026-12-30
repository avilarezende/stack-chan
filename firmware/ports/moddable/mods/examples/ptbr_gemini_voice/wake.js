export const WAKE_MODEL_HI_STACK_CHAN = 'hi-stack-chan'
export const WAKE_PHRASE_HI_STACK_CHAN = 'Hi, Stack Chan'
export const WAKE_PHRASE_ALFRED = 'Alfred, meu filho'

export function wakeWordEnabled(config) {
  const value = config?.wake?.enabled
  return value !== false && value !== 'off' && value !== 'false'
}

export function wakeWordModel(config) {
  const value = config?.wake?.model
  return typeof value === 'string' && value.trim() ? value.trim() : WAKE_MODEL_HI_STACK_CHAN
}

export function wakeWordPhrase(config) {
  return wakeWordModel(config) === WAKE_MODEL_HI_STACK_CHAN ? WAKE_PHRASE_HI_STACK_CHAN : wakeWordModel(config)
}
