import { loadConfig, onConfigChanged, type ConfigObject } from "@gwigz/slua-modules/config"

export function listenWithConfig(
  notecard: string,
  config: ConfigObject,
  startListening: () => void,
) {
  loadConfig(notecard, { config }, (ok, error) => {
    if (!ok) {
      print(`Config load failed: ${error}`)

      return
    }

    startListening()

    onConfigChanged(notecard, { config }, (ok, error) => {
      if (!ok) {
        print(`Config reload failed: ${error}`)

        return
      }

      ll.Say(DEBUG_CHANNEL, "Settings notecard changed, re-registering listener...")
      startListening()
    })
  })
}
