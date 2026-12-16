# SSE Music

## Build an APK on GitHub
1. Push this folder's contents to the `main` branch of a new repository.
2. Optional: add `AUDIUS_KEY` (free at https://api.audius.co/plans).
3. Open Actions > Expo Android and download the `sse-music-apk` artifact.

Release signing (optional): `KEYSTORE_BASE64`, `KEYSTORE_PASSWORD`, `KEY_ALIAS`, `KEY_PASSWORD`.
Without them the APK is signed with the debug key.

## Run locally
    npm install --legacy-peer-deps
    npx expo install --fix
    npx expo run:android
