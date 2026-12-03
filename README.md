# BirrPulse

An Android budgeting app for Ethiopia. It reads bank and wallet SMS (CBE, Dashen, Awash, CBO, Telebirr and more), turns them into transactions, and shows what is safe to spend today, where money went, and what is being saved.

React Native 0.86 / Expo 57 / TypeScript. Android only.

## Privacy

Messages are read and processed **on the phone only**. There is no account and no server; nothing is uploaded. See [docs/privacy-policy.md](docs/privacy-policy.md).

## What it does

- Reads bank SMS into payments, merging the same payment reported by a bank and its app (e.g. Dashen Bank and Dashen Super App).
- Budget buckets, splits, notes and tags, receipts, saved views.
- Daily plan: monthly payments are set aside, not divided across days.
- Saving is not spending: equb contributions and the Savings bucket are shown as saved, never as spent.
- Equb, goals, commitments, debts, forecast, bills, alerts, backup and restore, Ethiopian calendar.

## Layout

```
src/domain/          pure types (transactions, budgets, money)
src/application/     pure logic: planning, analytics, merging, splitting
src/infrastructure/  SMS parsers, storage
src/presentation/    screens, components, UI kit
tests/               logic tests (Node) and render tests (tests/render)
```

## Develop

```sh
npm install        # React must stay at exactly 19.2.3 (React Native 0.86.3 requires a matching version)
npm run typecheck
npm test           # two jest projects: logic (ts-jest) and render (jest-expo)
```

Run one project with `npx jest --selectProjects logic` or `render`.

Bank messages must never turn into absurd amounts. Parsers are guarded by a fuzz test (`tests/parser-fuzz.test.ts`), a plausibility cap in the registry, and a balance cross-check. When a real message is misread, add it as a regression test.

## Build an APK

The `android/` folder is generated and not committed. Create it once:

```sh
npx expo prebuild --platform android --no-install
```

Release signing reads `keystore.properties` (copy `keystore.properties.example`, never commit the real one), or the `BIRRPULSE_*` environment variables.

```sh
npm run build:apk
# on a machine with little memory, run Gradle without a daemon and with a small heap:
#   node scripts/make-bank-logos.js && BIRRPULSE_RELEASE=1 node scripts/prepare-release.js
#   cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a --no-daemon --max-workers=1
```

Output: `android/app/build/outputs/apk/release/app-release.apk`.

## Test data

Test messages use invented names, numbers and references that follow the real formats.

## Licence

All rights reserved. See [LICENSE](LICENSE). This is not open source.
