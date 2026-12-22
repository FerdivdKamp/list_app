# Todo

A private Firebase task workspace for desktop browsers and installable on Android. The [design brief](todo-app-design.md) covers the MVP and follow-up features.

## Set up the live app

The Firebase project `todo-list-app-7d004` and its Firestore database are already created. Continue in the [Firebase console for this project](https://console.firebase.google.com/project/todo-list-app-7d004/overview).

### 1. Enable Google sign-in

Signing in to the Firebase console or CLI gives you access to manage the project. Google sign-in for Todo has its own setting in Firebase Authentication.

Firebase’s SHA-1 notice applies to native Android app registrations. Todo uses the Firebase Web app on desktop and when installed from Android Chrome, so you can skip the SHA-1 step. [Firebase Android sign-in guide](https://firebase.google.com/docs/auth/android/google-signin), [Firebase Web sign-in guide](https://firebase.google.com/docs/auth/web/google-signin).

1. Open **Authentication** in the project sidebar. Click **Get started** if prompted.
2. Open **Sign-in method** and select **Google**. If it is missing, choose **Add new provider → Google**.
3. Turn on **Enable**, select a **Project support email** if prompted, and click **Save**.
4. Confirm that **Google** shows **Enabled** in the provider list. Firebase authorizes the default Hosting domains automatically. [Google Sign-In documentation](https://firebase.google.com/docs/auth/web/google-signin), [authorized domains](https://firebase.google.com/docs/auth/faq-and-troubleshooting#what_are_authorized_domains_and_how_do_i_configure_them).

### 2. Register the web app and copy its configuration

If **Project settings → General → Your apps** shows no apps, choose the **Web (`</>`)** icon. You can also find it on the project overview. Name the app **Todo** and select **Register app**. If the registration offers to set up Hosting now, leave that box unchecked and deploy Hosting in step 6. [Register a Firebase web app](https://firebase.google.com/docs/web/setup#register-app).

On the **Add Firebase SDK** screen, use the `firebaseConfig` values shown under **Use npm**. Todo already includes the SDK and initializes Firebase from `.env.local`. You can return to this configuration later via **Project settings → General → Your apps → SDK setup and configuration → Config**. [Firebase Web setup](https://firebase.google.com/docs/web/setup).

For first-time setup, copy [.env.example](.env.example) to `.env.local` in the repository root.

```powershell
if (-not (Test-Path .env.local)) { Copy-Item .env.example .env.local }
```

Fill in the four values from the console. The usual value for `authDomain` is shown below. Use the value from your own web app settings.

```dotenv
VITE_FIREBASE_API_KEY=<apiKey>
VITE_FIREBASE_AUTH_DOMAIN=todo-list-app-7d004.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=todo-list-app-7d004
VITE_FIREBASE_APP_ID=<appId>
VITE_USE_EMULATORS=false
```

Use the Firebase web client configuration here. Keep service-account keys and Google OAuth client secrets out of the web app.

### 3. Configure access approval

Sign in with the owner's Google account once and copy its **User UID** from **Authentication → Users**. In the Firestore console, create these documents before deploying the new rules:

| Document | Fields |
| --- | --- |
| `accessConfig/owner` | `uid` (string, the owner's Firebase Auth UID), `reviewUrl` (string, the public HTTPS address ending in `/access-requests`, such as `https://todo-list-app-7d004.web.app/access-requests`) |
| `accessRequests/<owner UID>` | `status` (string, `approved`) |
| `accessRecipients/owner` (optional email delivery) | `email` (string, the address that should receive approval emails) |

Each visitor signs in with Google and selects **Request access**. The designated site owner sees the live count on the **Access requests** link in the desktop sidebar or the mobile header. Open the link to approve a request. The visitor's page updates when approved. This works on the Firebase Spark plan.

Existing workspaces retain their data. Seed an `approved` document for each existing account you want to grant access before rollout. Other existing accounts will need to request approval before accessing their saved lists and tasks. A trusted device may keep its previously downloaded data while offline.

### 4. Deploy Firestore rules and indexes

From the repository root in PowerShell, run `npm ci` if you need to install dependencies. Stop any running local Firebase emulators before reinstalling. On Windows, the Firebase CLI can keep `re2.node` open, which blocks `npm ci` with an `EPERM` error.

Authenticate the Firebase CLI and check that it can see `todo-list-app-7d004`. If the CLI is already signed in, start with `npx firebase projects:list`. [Firebase CLI documentation](https://firebase.google.com/docs/cli).

```powershell
npx firebase login
npx firebase projects:list
```

Build the live app and deploy the checked-in Firestore rules and indexes to the existing database.

```powershell
Remove-Item Env:VITE_USE_EMULATORS -ErrorAction SilentlyContinue
npm run build
if ($LASTEXITCODE -ne 0) { throw 'Fix the build error before deploying.' }
npx firebase deploy --project todo-list-app-7d004 --only firestore
```

In **Firestore Database → Indexes**, wait until the `tasks` composite index shows **Enabled**. The build writes to `dist`, which is also the folder served by the local Hosting emulator. Use the local PWA instructions below to rebuild the demo when you want to test it again. [Firestore indexing](https://firebase.google.com/docs/firestore/query-data/indexing).

### 5. Deploy the approval email function (optional)

Todo can also send approval emails through Resend using the `sendAccessMail` Cloud Function. The Firebase project needs the Blaze billing plan to deploy it. Create a Resend API key with **Sending access**. For a test with the default sender, `onboarding@resend.dev`, set `accessRecipients/owner.email` to the email address you signed up with in Resend. For regular sending, verify a domain in Resend and set `ACCESS_MAIL_FROM` in `functions/.env.<project ID>` to a sender on that domain. [Resend sender setup](https://resend.com/docs/guides/neon-integration)

Run these commands from the repository root in PowerShell. Paste your Resend key only at the Firebase secret prompt. [Firebase secrets](https://firebase.google.com/docs/functions/config-env)

```powershell
npm ci --prefix functions
npx firebase functions:secrets:set RESEND_API_KEY --project todo-list-app-7d004
npx firebase deploy --only functions:sendAccessMail --project todo-list-app-7d004
```

For a pending request queued before deployment, open `accessMail/<visitor UID>` in Firestore and add a `delivery` map containing `state` (string) set to `RETRY`. For future requests the function runs when the mail document is created. `delivery.state` becomes `ACCEPTED` when Resend accepts the message. Check the Resend dashboard for inbox delivery. If the function records `ERROR`, check `delivery.error`, fix the cause, and set `delivery.state` to `RETRY` to send again. Check the function logs for errors that Firebase is retrying automatically.

### 6. Deploy Hosting and test on both devices

Once the index is enabled, deploy Hosting.

```powershell
npx firebase deploy --project todo-list-app-7d004 --only hosting
```

Open the Hosting URL printed by the CLI and select **Continue with Google**. Sign in with the same account on desktop and Android Chrome, then check that a task added on one device appears on the other. On Android Chrome, install Todo from the browser menu. To test offline sync, enable trusted-device storage at sign-in, load the workspace online, then use airplane mode to reopen the installed app and create or complete a task. Reconnect and verify that the desktop reflects the changes.

In a separate browser session, sign in with a second Google account and request access. Confirm the pending count appears in the owner's workspace and the second account opens its workspace only after approval. If email delivery is enabled, also check that the owner receives the email.

For staging, use a separate Firebase project and test data. Review production Hosting and Firestore usage after publishing. [Firebase pricing plans](https://firebase.google.com/docs/projects/billing/firebase-pricing-plans).

## Try it locally

Use Node.js 22.12+ or 24 LTS and Java 25. Check that `node -v` and `java -version` work in your terminal. The locked emulator build was also verified with Java 21.

```powershell
npm ci
npm run emulators
```

In another terminal, explicitly select the emulator so the dev server uses test data even after you configure `.env.local`.

```powershell
$env:VITE_USE_EMULATORS = 'true'
npm run dev
```

Open [Todo on localhost](http://localhost:5173) and select **Continue with Google**. The emulator window lets you add a test account, using an address such as `todo@example.test`. Open the [Emulator Suite UI](http://127.0.0.1:4000), copy the test account UID from **Authentication**, and add the `accessConfig/owner` and `accessRequests/<owner UID>` documents described above in the emulator's Firestore tab. Set `reviewUrl` to `http://localhost:5173/access-requests` for dev or `http://localhost:4173/access-requests` for preview. You can review other test accounts' requests at that URL and inspect queued email documents in `accessMail`. The local emulators do not send email in this setup.

Use the same approved test account in both browser windows to try cross-device sync. Emulator data is temporary by default. To retain data across runs, add `-- --import=.firebase/demo --export-on-exit=.firebase/demo` to the emulator command after creating the first snapshot with just `--export-on-exit=.firebase/demo`.

To try the service worker and an offline reload locally, stop the dev server and leave both emulators running. In PowerShell, run:

```powershell
$env:VITE_USE_EMULATORS = 'true'
npm run build
npm run preview
# Clear this before building for a real project.
Remove-Item Env:VITE_USE_EMULATORS
```

Open [the local PWA](http://localhost:4173) and enable trusted-device storage at sign-in. Test accounts and production data are separate. [Firebase Emulator Suite](https://firebase.google.com/docs/emulator-suite).

## GitHub deployment

CI checks pull requests and pushes to `main` without deployment credentials. The manual Hosting workflow runs from `main` only. If you connect a GitHub repository, create the `staging` and `production` environments with distinct Firebase projects. Where your GitHub plan supports them, restrict environment deployments to `main` and require production review. Configure required CI checks on `main`.

In each environment, add the four `VITE_FIREBASE_*` variables from the web app plus `GCP_WORKLOAD_IDENTITY_PROVIDER` and `GCP_DEPLOY_SERVICE_ACCOUNT`. Set up Workload Identity Federation for the repository, branch and environment with a dedicated service account and Firebase Hosting deploy permissions. Configure access approval in each Firebase project before deploying its Firestore rules and indexes with an authorized account. Once the index is enabled, dispatch **Release Todo Hosting** in GitHub Actions. [Google Cloud authentication for GitHub Actions](https://github.com/google-github-actions/auth#setting-up-workload-identity-federation), [Firebase Hosting deployment](https://firebase.google.com/docs/hosting).

## Shared lists

Open **Lists → New list** and enter one or more Google account email addresses in **Share with**, separated by commas. Each person sees the list in Todo after signing in with that Google account and receiving app access approval. Tell your collaborators to look for the list in Todo. Sharing uses the email address to grant access in the app.

Everyone on the list can add, edit, complete, and restore its tasks. Updates appear in open sessions as Firestore syncs them. The creator can rename or archive the list and change who can access it in **Lists → Edit list**. Removing an email revokes that account’s server access. An open offline session may still show data downloaded while the account had access. Existing personal lists use their original private storage.

The JSON backup covers personal lists and tasks. Shared lists and their tasks stay in the shared workspace.

## Backups and device storage

Export and import from **Settings** while connected. The schema version 1 backup includes tasks, checklists, notes, lists and preferences, including archived lists and trashed tasks. Import previews the file, creates missing IDs and applies its preferences. Re-importing skips existing IDs. Imported timestamp fields record the import time. A stopped import can be retried with the same file.

Enable trusted-device storage before sign-in to keep the workspace after a browser restart. First sign-in and the initial download require connectivity. On a shared device, keep trusted-device storage off. To remove an existing local cache, close other Todo tabs and use **Settings → Clear local data**. This signs you out and clears Firestore persistence for the site on that browser. Sync queued changes first.

To delete a workspace, optionally export its data. Stop using the account on every device and clear trusted caches. A Firebase administrator should disable the Auth user, recursively delete its Firestore workspace, then remove the Auth user from the console. Verify the UID and project before running the recursive deletion. Firestore does not cascade when deleting a parent document alone. [Firebase CLI deletion](https://firebase.google.com/docs/firestore/manage-data/delete-data#firebase_cli), [manage Auth users](https://firebase.google.com/docs/auth/admin/manage-users).

```powershell
npx firebase firestore:delete "users/YOUR_UID" --recursive --project YOUR_PROJECT_ID
```

## Tests

```powershell
npm run lint
npm run typecheck
npm test
npm run test:rules
npx playwright install chromium
npm run test:e2e
```

Run the emulator-backed commands with the interactive emulators stopped. Playwright builds the demo PWA and starts a preview server. In PowerShell you can set `$env:TODO_CHROME_PATH` to the path of a local Chrome executable to use that browser. The automated test uses two independent browser contexts and a mobile viewport. Test installation, cache persistence and reconnect on a real Android device after deployment.
