# Camera face follow

This MOD keeps the default Stack-chan face and drawer, then uses the CoreS3 camera to follow a person without servos.

On-device detection looks for a skin-colored region in infrequent 160×120 snapshots. When a face appears, the on-screen eyes look toward it and the robot shows a short greeting. When the face leaves, gaze returns to idle.

Opening the camera pauses the touch panel for each snapshot, so samples stay infrequent. The standalone MOD and the Portuguese Gemini voice MOD share this tracker. The voice MOD pauses snapshots while a Live session owns the microphone and speaker.

## Install

From `firmware/ports/moddable`:

```console
npm run mod -- mods/examples/camera_face_follow/manifest.json
```

The host must be a CoreS3 build with `driver.type` set to `none` when the robot has no servos.
