# LocalScout mobile app (iOS + Android)

Version 0.3.0. The app is a thin Expo shell around the website, https://joinlocalscout.com. It shows the website full screen, so every page, form and word comes from `../foodiepass-website.html`. Change the website and the app changes with it, with no new store build.

On phones the website uses its app layout: Sign In / Join up top and a tab bar along the bottom (Home, Restaurants, My Pass, For Restaurants).

Version 0.2.x was a separate React Native rebuild of the website. It's in git history (before the "one codebase" commit) if anything needs to come back.

## What the shell does

- Opens the website. LocalScout pages, Stripe checkout and billing, and Supabase sign-in stay inside the app (`src/config.ts`, `IN_APP_HOSTS`).
- Sends every other link out: phone numbers to the dialer, email and texts to their apps, restaurant websites and maps to the phone's browser.
- Android back button goes back a page before leaving the app.
- Location: the Restaurants page's Use My Location asks for permission the normal way (iOS text is in `app.json`).
- Shows a "We couldn't reach LocalScout" screen with Try Again when the phone is offline.
- Adds `LocalScoutApp/<version>` to the browser user agent, so the website can tell when it's running in the app.

## First-time setup

```bash
cd foodiepass-app
npm install
npx expo install react-native-webview   # adds the web view at the version that matches the Expo SDK
npx expo install --fix                  # aligns any package with the SDK if Expo asks
npx expo start                          # scan the QR code with Expo Go
```

## Installable test builds (EAS, no Mac needed)

You need a free account at expo.dev. Builds run on Expo's servers.

| Build | Command | Needs |
| --- | --- | --- |
| Android test app (.apk you install directly) | `npm run build:android` | Expo account only |
| iPhone simulator build | `npm run build:ios-sim` | Expo account only |
| iPhone test app on real devices | `npm run build:ios` | Apple Developer Program ($99/yr) |
| Store builds | `eas build --profile production --platform all`, then `eas submit` | Apple + Google Play ($25 once) accounts |

First time: `npm i -g eas-cli`, `eas login`, then `eas init` in this folder.

## App Store review

Apple rejects apps that are only a website in a frame (App Review Guideline 4.2, minimum functionality). Before submitting to the App Store, plan at least one feature that works only in the app, such as push notifications for new restaurants or a home-screen pass widget. Google Play is less strict.

Membership is paid on Stripe's page. LocalScout sells a real-world dining service, which Apple generally allows outside in-app purchase (Guideline 3.1.3(e)); confirm at review.
