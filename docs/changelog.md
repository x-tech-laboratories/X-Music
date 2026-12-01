# Changelog

## Unreleased

### 2026-12-01

- feat!: run X-Music on X-App's base app, with a server that syncs the library and streams the music to a browser and
  an Android app
- feat: give rows two devices may make at once ids derived from what they are, so two hosts can scan the same files
- feat: sync covers as files named by their sha256, moving an older cache in once
- feat: keep track versions for the base's history days, taking over an older keep-days setting
- build: build on X-App's Nix lib and CI actions, releasing the APK, AppImage and Flatpak
