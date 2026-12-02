# ShakeWell

Expo / React Native mobile app for discovering signature drinks at local venues. Bartenders publish a name, photo, price, flavors, glassware and teaser. Recipes have no field in the database or publication form.

## Architecture and data flow

```mermaid
flowchart TD
  Explorer[Explorer iOS / Android] -->|public venue query| DB[Supabase PostgreSQL + PostGIS + RLS]
  Bartender[Bartender iOS / Android] -->|JWT + fresh location| Generate[generate-handshake-token]
  Generate -->|60-second signed token| Bartender
  Bartender -->|QR or foreground BLE GATT| Explorer
  Explorer -->|token + fresh location| Verify[verify-handshake-and-unlock]
  Verify -->|atomic session and stamp| DB
  Explorer -->|session + moderated review| Rate[submit-rating]
  Rate -->|consume session + 24-hour guard| DB
  DB -->|aggregate + badges + realtime| Explorer
  Bartender --> Drop[dispatch-nightly-drop]
  Drop -->|spatial audience + outbox| DB
  Cron[pg_cron] --> Worker[deliver-notifications]
  Worker -->|tickets and receipts| Expo[Expo Push Service]
  Bartender --> Places[sync-google-place]
  Places --> Google[Google Places API]
  Bartender --> Storage[Supabase photo storage]
```

```
ShakeWell/
  app.config.ts                  Expo native permissions and identifiers
  eas.json                       Development, preview, production builds
  modules/proximity/
    index.ts                     Native BLE interface
    ios/                         CoreBluetooth central and peripheral
    android/                     BLE scanner, GATT server and client
  src/
    app/
      (auth)/                    Email sign-in, signup, permission primer
      (explorer)/                Map discovery and digital passport
      (bartender)/               Command center, studio, venue linking
      auth/callback.tsx          Email recovery callback
      venue/[id].tsx             Menu, profiles, vibe, ratings, reports
      handshake/[venueId].tsx    BLE, camera QR, NFC coaster
      rating/[drinkId].tsx       Verified rating
      settings.tsx              Profile, role, alerts, deletion
    components/                  Theme-based UI, radar, social story card
    theme/                       Color, spacing, radius, typography tokens
    services/                    Supabase auth, validated API, device access
    store/                       Zustand session and active handshake
  supabase/
    migrations/                  Schema, RLS, RPCs, triggers, scheduled jobs
    functions/                   Authenticated Deno HTTP functions
    tests/                       pgTAP security checks
  tests/                         HMAC tampering and expiry tests
```

## Local setup

1. Install Node 20.19+ or 22 LTS, Deno 2, Git, the Supabase CLI, and Docker Desktop if running Supabase locally. Android development needs Android Studio/JDK 17. Local iOS compilation needs macOS and Xcode. EAS can compile iOS remotely from Windows.
2. Run `npm ci`. Copy `.env.example` to `.env` and supply your Supabase project URL and public anon key. Keep server keys out of Expo environment variables.
3. Create a Supabase project. Run `npx supabase login`, `npx supabase link --project-ref YOUR_PROJECT_REF`, then `npx supabase db push`. Replace the CLI argument with your real project reference. For local development use `npx supabase start` and `npx supabase db reset` instead.
4. In Supabase Auth, enable email/password, email confirmation and your SMTP provider. Set the site URL to `shakewell://` and allow `shakewell://auth/callback`. Configure a strong password policy and abuse controls in the project dashboard. Configure your email confirmation templates to redirect to the app callback. Store recovery links securely.
5. Copy `supabase/functions/.env.example` to a local ignored secrets file. Fill `HANDSHAKE_SECRET` and `WORKER_SECRET` with independent cryptographically random values of at least 32 characters. Set the server Google Places key with API restrictions. For moderation, supply an OpenAI-compatible moderation endpoint/key. Production defaults require that external moderation service to succeed. Locally you can explicitly set `REQUIRE_EXTERNAL_MODERATION=false` to use the basic text filter during development.
6. Upload real values with `npx supabase secrets set --env-file supabase/functions/.env` and run `npx supabase functions deploy`. Supabase supplies `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to hosted functions. JWT gateway verification is disabled in config because each endpoint calls Auth `getUser`; the worker authenticates its independent secret.
7. In Supabase Vault create `shakewell_functions_url` with your project's full functions base URL (ending `/functions/v1`) and `shakewell_worker_secret` with the exact `WORKER_SECRET`. Migration 003 schedules the worker every minute and privacy cleanup hourly. Examine `cron.job_run_details`, `net._http_response`, function logs and `push_outbox` for delivery failures. An absent Vault configuration leaves delivery inactive.
8. Enable Google Maps SDK for iOS, Maps SDK for Android and Places API (New) with billing. Supply restricted `GOOGLE_MAPS_ANDROID_KEY`, `GOOGLE_MAPS_IOS_KEY` in local/EAS build environments and the server Places key in Supabase. The map explicitly uses Google on both platforms. Bartenders search by venue name and city and choose a result inside the app.
9. Run `npx eas-cli login`, `npx eas-cli init`, and put the resulting UUID in `EXPO_PUBLIC_EAS_PROJECT_ID`. Configure EAS build environment variables. Enable Expo push access-token security and set `EXPO_ACCESS_TOKEN` on the server when using that security setting.
10. Run `npx expo run:android` or, on macOS, `npx expo run:ios`. Alternatively use `npx eas-cli build --profile development --platform ios` or `--platform android`, install on physical devices and run `npm start`. Custom BLE and NFC require development builds. Expo Go cannot run this native module.

The no-configuration screen explains missing Supabase credentials and prevents accidental requests. No sample credentials, customer records or venue data are seeded. Create real accounts and publish your first venue/menu to populate discovery.

## Native and verification behavior

Both platforms implement the same foreground BLE protocol: advertise the service UUID, connect as a central, and read the signed token from its GATT characteristic. The bartender must keep check-in open. Android devices lacking peripheral advertising can use QR. Signal strength is a discovery heuristic and cannot prove a physical distance. Apple Nearby Interaction and Google Nearby Connections are not included; the implemented transport is CoreBluetooth/Android BLE. UWB requires additional device capabilities and testing.

Tokens carry bartender, venue, coordinates, issuance time, expiry and a random nonce, authenticated with HMAC-SHA256. The server validates the signed payload, registered nonce, current venue coordinates, bartender membership, location freshness (30 seconds), reported accuracy (50 meters), bounding box and 100-meter venue radius. Self-verification is denied. An account can redeem a nonce once; different customers may redeem the shared QR independently. Each resulting 15-minute session can rate one drink by that bartender. Row locks and advisory locks enforce one rating per user/drink per rolling 24 hours under concurrency. Used sessions and passport stamps cannot be written through the public API.

GPS readings and BLE tokens are client evidence. Modified clients, collusion and live token relays can bypass a geographic assumption. This implementation provides proximity checks and replay resistance, not hardware-backed proof of location. Device attestation and fraud monitoring would be additional work before making stronger anti-spoofing claims.

QR rotates every 50 seconds; each code lives exactly 60 seconds. A network failure removes the displayed code. Bartenders can write the current signed code as an NDEF text record to a writable NFC coaster. Customers can tap to verify before that code expires. The coaster must be rewritten with each fresh code. Static venue-link coasters contain an NDEF URI `shakewell://venue/<actual-venue-uuid>` and identify a venue; reading one prompts the live bartender handshake. A static venue tag cannot issue a fresh verified session. NFC availability depends on the device and OS. Camera QR is the broadest fallback, subject to permission and a working network.

The stamp animation and haptics run on passport entry after a verified visit. There is one stamp per account, venue and UTC day. First Pour requires a stamp; Craft Connoisseur requires five distinct venues; Zero-Proof Explorer requires ratings of three distinct mocktails. Story cards export through the native share sheet; destinations depend on installed apps and their image-sharing support.

## Data and operations

Google Place IDs are stored. Lookup details are transient and attributed on screen. Bartenders separately enter authorized venue text and supply measured coordinates. A link is self-declared, never an employment verification. Existing venue details are not overwritten when another bartender links the same place. Review Google Maps Platform terms for your launch market and account before release.

Push selection uses opted-in locations refreshed within 24 hours and a PostGIS two-mile radius. Location tracking is foreground and explicit. The app does not promise continuous background geofencing. Users refresh alert location in Account. Hourly cleanup clears stale locations; audience selection rejects stale locations immediately. Notifications use a transactional outbox, batch claims with leases, retry limits and Expo receipt inspection. Delivery is at-least-once; a crash after provider acceptance can produce a duplicate alert. No claim of exactly-once push delivery is made.

Authenticated users can report drinks and reviews and block creators. Moderators process `content_reports` in the restricted Supabase dashboard, investigate, remove offending content using administrative access, and handle user appeals through the published support channel. No public moderation role or service credential is exposed. Photos upload into a private staging bucket. Publishing checks ownership and JPEG format and sends a short-lived signed image URL plus text to the external moderation endpoint. Approved images are copied to the public bucket. Configure a moderation model that supports image inputs and exercise its rejection behavior before release. Locally disabling external moderation also disables image evaluation.

Account deletion removes uploaded drink photos, then deletes the Auth account with cascades. Unused handshake sessions expire for authorization immediately, and hourly cleanup removes eligible records after a day. Used sessions remain linked to ratings until account/content deletion. Tips, bookings and alcohol checkout have no implementation in this app.

## Validation

Source delivery checks completed successfully: mobile TypeScript, all eight Deno Edge Functions, seven token-security tests, the Metro asset regression test, SQL syntax parsing, Android native project generation, iOS and Android Hermes bundle exports, and npm dependency audit (zero known advisories at verification). Native module autolinking resolved for both platforms. PostgreSQL/pgTAP execution, live-service integration, Swift/Kotlin compilation and physical-device radio testing remain unverified in this environment.

```
npm run typecheck
npm run check:sql
npm test
npm run check:edge
npx expo install --check
npx expo export --platform ios
npx expo export --platform android
npx supabase test db
```

Database tests require a running Supabase instance with pgTAP. Before release test two real devices in each pairing (iOS/iOS, Android/Android, iOS/Android), permission denial/revocation, Bluetooth off, missing NFC, camera QR, indoor location accuracy, expiry, token relay behavior, concurrent rating submissions, account deletion and push receipts. Metro bundling and TypeScript checks do not compile native Swift/Kotlin or prove radio interoperability.

The lockfile includes security overrides for build dependencies and query-string. `postinstall` adapts Metro's image reader to the patched image-size byte-input API; the PNG regression test covers this integration. Babel transforms Unicode-set regular expressions for Hermes, and the entry point loads the standard array sorting polyfill used by the patched query-string version. Retest these integrations when upgrading Expo.

## TestFlight and Play deployment

1. Set your owned iOS bundle identifier and Android package in `app.config.ts` before provisioning. Set the app's final icon and splash assets and configure the EAS project. Native `Info.plist`, entitlements and `AndroidManifest.xml` are generated by Expo prebuild from the config and plugins; do not edit generated files directly.
2. Publish actual Terms, Privacy Policy, support contact and an external account-deletion request page. Provide their URLs in the app environment where documented. Confirm adult onboarding, app-store age classification, report handling, image moderation and Google attribution meet your launch requirements. Provide Apple privacy disclosures, Google Data Safety disclosures, retention details and alcohol-content descriptions based on the deployed service.
3. Deploy migrations/functions, verify Vault cron delivery, and test production accounts on physical development builds. Provide review accounts and a supported review venue/QR demonstration for store reviewers. Use a staging backend to demonstrate proximity flows safely.
4. Run `npx eas-cli build --profile production --platform ios`. EAS asks for your Apple Developer team and manages signing after authorization. Create the matching App Store Connect app, upload screenshots and metadata, then run `npx eas-cli submit --profile production --platform ios` and select the build.
5. Wait for Apple processing, complete export compliance, and distribute to TestFlight internal testers. External TestFlight testing requires Beta App Review. Correct issues found in real-device testing before submitting for public App Review.
6. Run `npx eas-cli build --profile production --platform android`, create the matching Google Play Console app, and upload the AAB to internal testing. Configure the Play service account if using EAS Submit. Complete current target-SDK and testing requirements in Play Console before production rollout.

Apple/Google developer accounts, backend credentials, API billing, final policies, store assets, device QA and release review are external setup requirements. This source delivery is not a certification of production readiness or store approval.

## Primary references

- Expo native development builds: https://docs.expo.dev/develop/development-builds/introduction/
- Expo SDK 54: https://docs.expo.dev/versions/v54.0.0/
- Apple Core Bluetooth: https://developer.apple.com/documentation/corebluetooth
- Google Places storage and attribution: https://developers.google.com/maps/documentation/places/web-service/policies
- Expo push delivery and receipts: https://docs.expo.dev/push-notifications/sending-notifications/
- Supabase RLS: https://supabase.com/docs/guides/database/postgres/row-level-security
