# Play Console answers and release checklist

## Store listing

**App name (30 max):** BirrPulse: Budget Tracker
The name on the phone's home screen stays "BirrPulse". The Play title adds what the app is, which helps people searching for a budget tracker find it.
**Short description (80 max):** Budget, bills and spending from your bank messages. Private, on your phone.
**Category:** Finance. **Tags:** budgeting, expense tracker.

**Full description**

Know where every birr goes.

BirrPulse turns the bank and wallet messages already on your phone into a clear picture of your money. No sign-up, no cloud: it all stays on your phone.

WHAT IT DOES
- Reads your CBE, telebirr, Awash, Dashen, Coop Bank of Oromia (including EBirr) and Bank of Abyssinia alerts, and teaches itself the wording of other banks
- Separates real spending from moving your own money between accounts
- Finds your salary and plans every payday: how much is safe to spend today, and when the next salary is due
- Budget buckets by percentage or fixed amount, with warnings before you overspend
- Bills and rent with due dates, reminders, and money set aside for what is still unpaid
- Friends who pay you back are matched to the expense, so you only count your share
- Clear charts: where it went, how this month compares with last, and your busiest days

PRIVATE BY DESIGN
- No account, no ads, no tracking, nothing uploaded
- Only messages from the banks you choose are read
- Delete everything any time

BirrPulse is an independent app and is not affiliated with any bank. It is a tracking tool, not financial advice.

**Amharic short description (optional second language, have a native speaker check it):** ብርዎ የት እንደሚሄድ ይወቁ። ከባንክ መልዕክቶችዎ በስልክዎ ላይ ብቻ።

**Graphics (in `assets/`):** `play-store-icon-512.png` (icon), `play-feature-graphic.png` (feature graphic, placeholder; improve before launch). You still need 2 to 8 phone screenshots taken from the real app (Home, Activity, Bills, Settings).

## App content

- **Privacy policy URL:** publish `docs/privacy-policy.md` and enter the address.
- **Ads:** none. **App access:** no login needed; reviewers need SMS from a bank, so supply the demo video (below) and mention that the app shows sample data until messages are read.
- **Content rating:** answer the questionnaire honestly (finance utility, no user content, no violence). Expect "Everyone".
- **Target audience:** 18 and over.
- **Financial features declaration:** the app is a personal finance tracker. It does not offer loans, trading, cryptocurrency, payments or money transfer.

## Data safety form

| Question | Answer |
| --- | --- |
| Does the app collect or share any user data? | No (data stays on the device and is never sent off it) |
| Is all data encrypted in transit? | Not applicable, nothing is transmitted |
| Can users request data deletion? | Yes, in app (Data & sync) and by uninstalling |

If you later add crash reporting or analytics, this form and the privacy policy must change first.

## Permissions declaration for SMS (the hard part)

Play only allows `READ_SMS` for apps that qualify. Submit the **Permissions Declaration Form** and expect review. Suggested wording (adjust to the form's current options and be truthful):

> **Core functionality:** BirrPulse is a personal finance manager. Its single core purpose is to build a user's transaction history, budget and bills from the transaction alert messages their bank and mobile-money providers send them. Without reading those messages the app has no data to show.
>
> **Scope:** the app reads only messages from senders the user enabled (e.g. CBE, telebirr). All processing is on the device. Messages are not uploaded, shared or used for advertising.
>
> **No alternative:** these banks offer no public API, and the SMS User Consent API cannot read a transaction history.

Include a **demo video** (about 1 minute): permission prompt, the user choosing banks, sync, transactions appearing, then deleting history in Data & sync.

If Play declines the declaration there is no workaround inside Play. Distribute the signed APK directly instead, or add a mode where the user shares or pastes messages manually.

## Before each release

1. Raise `android.versionCode` in `app.config.js` (and `version` plus `APP_VERSION` in `src/app-info.ts` if the visible version changes). A test fails if the two versions differ.
2. Set `PRIVACY_POLICY_URL` in `src/app-info.ts`.
3. Run the checks and tests: `npm run release:check && npm test`.
4. Build the bundle (see below), upload the `.aab` to a Play **internal testing** track first, install from Play on a real phone and read an actual message.
5. Promote to closed testing, then production. A new personal developer account needs a closed test with at least 12 testers for 14 days first.

## Build commands

One time: create the upload key and back it up.

```bash
./scripts/make-keystore.sh
```

Android App Bundle for Play (this regenerates `android/`, then runs Gradle, so run it on a machine with enough memory):

```bash
export JAVA_HOME=/usr/lib/jvm/java-21-openjdk-amd64 ANDROID_HOME=$HOME/Android/Sdk && npm run build:aab
```

Output: `android/app/build/outputs/bundle/release/app-release.aab`.

Signed APK for direct installs: `npm run build:apk`. It is signed with the upload key, so a phone that has the old debug-signed build must uninstall it first.

Alternative with Expo's cloud build (no local Gradle): `npx eas-cli build -p android --profile production`.

## Known follow-ups

- Code shrinking (R8) is off. Turning it on shrinks the app but needs a test pass on a device, because native modules such as the SMS reader can be affected. Enable with `android.enableMinifyInReleaseBuilds=true` in `android/gradle.properties` and test every screen.
- The launch screen background is white; add `expo-splash-screen` for a dark one.
- Replace the placeholder icon and feature graphic with final artwork when you have it.
