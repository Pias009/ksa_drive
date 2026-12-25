# goti app

The Flutter app for passengers and chauffeurs. It uses the website's API (`lib/core/config.dart`).

## Alerts

- `lib/widgets/app_shell.dart` (`Notifications`): checks for updates every 5 seconds while the app is open. An update is
  said out loud and shown at the top. A new trip opens a large popup over any screen (`lib/widgets/trip_popup.dart`).
- `lib/core/alerts.dart`: the phone's own notifications, with the same voice, for when goti isn't on screen.
- `tool/make_voice.py`: makes the spoken clips. To change a line, follow the notes at the top of that file.

Who hears a new trip: with admin mode off, every active chauffeur who matches it (car type, city…); with admin mode on,
only the chauffeur the team assigns.

## Push messages (alerts with the app closed)

Without these steps the app works, but updates are heard only while it is open. An active chauffeur also gets them in the
background, because sharing the position keeps the app running.

1. Open https://console.firebase.google.com and create a project (Google Analytics isn't needed).
2. Add an Android app with the package name `site.goti.goti`. Download `google-services.json` and put it in
   `mobile/android/app/`.
3. In Project settings → Service accounts, choose "Generate new private key". This file is a secret: never commit it
   or put it in the app.
4. On the website's hosting, add the environment variable `FIREBASE_SERVICE_ACCOUNT` with the whole content of that file.
5. Deploy the website, then build and install the app again.

iPhone needs more: an Apple Developer account, an Apple push key added in Firebase, and the iPhone part of
`lib/core/alerts.dart`, which isn't written yet. Voice while the app is open is the same code on both.
