# Desktop and phone apps

Both apps are thin wrappers: they open your Synk server in a native window, so every feature, update and fix comes
from the server. Nothing here is published to an app store. They are not part of the web build or its CI.

Before building either one, replace `https://synk.example.com` with your Synk address:

* Desktop: `build.frontendDist` in `desktop/src-tauri/tauri.conf.json`.
* Phone: `server.url` and `server.allowNavigation` in `mobile/capacitor.config.json`.

## Desktop (Windows, macOS, Linux) with Tauri

Needs [Rust](https://www.rust-lang.org/tools/install) and the [Tauri prerequisites](https://tauri.app/start/prerequisites/) for your system.

```powershell
cd apps/desktop
npm install
npm run icons
npm run dev
```

`npm run build` makes an installer in `src-tauri/target/release/bundle` (an `.msi` and `.exe` on Windows).

## Phone (Android, iOS) with Capacitor

Needs Android Studio for Android, and a Mac with Xcode for iOS.

```powershell
cd apps/mobile
npm install
npm run add:android
npm run sync
npm run open:android
```

Android Studio then runs it on a phone or emulator. For iOS, use `add:ios` and `open:ios` on a Mac.

## Known limits

* Google blocks its sign-in inside app windows ("disallowed_useragent"), so in the phone app sign in with a password,
  single sign-on, or a code host. The desktop app opens Google sign-in normally on most systems.
* Push notifications use the browser's web push. Inside the phone app they need native push (Firebase or APNs),
  which is not set up.
