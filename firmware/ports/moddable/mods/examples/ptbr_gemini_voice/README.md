# Portuguese Gemini Live voice

This MOD keeps the default Stack-chan behavior and adds a Brazilian Portuguese conversation with Alfred.

It uses only Google Gemini Live on the free tier:

- Model: `gemini-live-1` (Stable / GA, Free and Paid tiers)
- Transport: native CoreS3 WebRTC from the host (`gemini-live-webrtc`)
- API key: preference `ai.token` (never hard-coded)

Official Google documentation checked on 2026-12-30:

- [Gemini Live API overview](https://aistudio.google.com/docs/live-api): `gemini-live-1` is available on the Free tier
- [Rate limits](https://aistudio.google.com/docs/rate-limits): Free tier `gemini-live-1` is 5 RPM, 65,000 TPM, 20 RPD, 5 concurrent sessions
- [Pricing](https://aistudio.google.com/docs/pricing): Free tier input and output are free of charge

`gemini-live-duplex-1` is also listed as free, but it is optimized for English and limited to 1 concurrent session / 5 RPD, so this MOD uses `gemini-live-1`.

The camera face-follow helper from `camera_face_follow` runs while idle and pauses during a Live session so the camera and WebRTC audio do not fight over the device.

## Preferences

Set `ai.token` to a Gemini API key from Google AI Studio. Keep `driver.type` at `none` on a CoreS3 without servos.

## Install

From `firmware/ports/moddable`:

```console
npm run mod -- mods/examples/ptbr_gemini_voice/manifest.json
```

Open the drawer and choose **Falar com Alfred**.
