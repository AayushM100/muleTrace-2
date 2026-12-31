# MuleTrace India

FZ-2 investigation prototype built with React and strict TypeScript, FastAPI and NetworkX. It runs on synthetic data locally and on [Vercel](https://muletrace-india-one.vercel.app). The repository includes a deterministic generator and its labeled graph. No real UPI records or external benchmark datasets are included.

## Production

[Open MuleTrace India](https://muletrace-india-one.vercel.app) or [view the API health check](https://muletrace-india-one.vercel.app/api/health).

Vercel serves the Vite build from `dist` and routes `/api/*` to the FastAPI function in [api/index.py](api/index.py). The function runs in Singapore near the Neon database. Keep the production `DATABASE_URL` secret and supply the public `VITE_NEON_AUTH_URL` at build time and runtime. The production login is a dedicated role with membership in `muletrace_investigator`. Use separate administrative credentials for migrations.

Vercel's GitHub integration builds pushes to `AayushM100/muleTrace-2` on `main` and promotes successful deployments to production. Check [deployment status](https://vercel.com/aayush-9dc4/muletrace-india/deployments) and compare the `revision` in [the live health response](https://muletrace-india-one.vercel.app/api/health) with `git rev-parse --short=12 origin/main` after fetching. The revision is omitted when Git metadata is unavailable.

The stable HTTPS origin is trusted in Neon Auth. If the hostname changes, add the exact new origin in Neon before testing sign-in. Preview deployments need their own environment configuration.

## Run the integrated app

Tested with Python 3.11, Node 24 and Microsoft Edge. Use a Python virtual environment and run these commands from the repository root.

```sh
python -m pip install -r requirements.txt
npm ci
npm run build
npm start
```

Open [MuleTrace](http://127.0.0.1:8012). FastAPI serves both the build and API. During frontend development keep the API running and use `npm run dev` in another terminal for Vite with API proxying.

## Investigator access

Guests can explore synthetic data, replay a trail and export the current local analysis. Sign in to save an investigation, open the Cases tab or retrieve any saved report. Select **Sign in → Create account** for an email and password account. Use the profile initial to sign out. Sign-out clears the local workspace, including unsaved edits.

Enable Managed Better Auth with email and password on the same Neon branch as the database. Allow localhost for local testing. For deployment configure the exact trusted application origin. Before building, put the public Auth base URL from Neon in the ignored `.env.local` alongside the private PostgreSQL connection. Rebuild and restart after changing branches.

```dotenv
VITE_NEON_AUTH_URL=https://YOUR-NEON-AUTH-HOST/neondb/auth
```

The [React SDK](https://neon.com/docs/auth/quick-start/react) obtains a bearer token for each archive request. FastAPI verifies the [Neon JWT](https://neon.com/docs/auth/guides/plugins/jwt) against the configured signing keys, checks issuer, audience and lifetime, then uses the signed subject as the investigator ID. Previously issued JWTs remain valid until expiry. Registration is self-service. Treat this as a synthetic prototype, without investigator vetting.

Apply `python storage.py` during setup or upgrade with a migration role able to create roles. [ownership.sql](ownership.sql) adds the owner column and policies. Each archive transaction switches to a restricted non-login role with a transaction-local investigator ID. Database administrators retain privileged access. Legacy cases have no owner and remain hidden until a trusted administrator verifies and assigns ownership. Never assign them to the first person who signs in.

## PostgreSQL and Neon

The demo and analysis run without a database. For persistence, configure a dedicated Neon Postgres database or local PostgreSQL. Use the project's **Connect** dialog to copy its PostgreSQL connection URI into the server environment as `DATABASE_URL` or into the ignored `.env.local` file in this directory. The environment variable takes precedence.

```dotenv
DATABASE_URL=postgresql://ROLE:PASSWORD@HOST/DATABASE?sslmode=require
```

Run `python storage.py` once before saving cases. It creates the four tables in [schema.sql](schema.sql) under the muletrace schema and is safe to repeat. Start or restart the server with `npm start`. Remote connections use certificate and hostname verification with the certifi CA bundle. Keep the URL server-side and out of VITE-prefixed settings. Connection pooling via a Neon pooled hostname is supported with driver-side automatic prepared statements disabled.

Choose **Save case** to persist a source file and its selected transaction, attribution, scores, account relationships, transaction amounts, notes and report. **Cases** supports searching, reopening and downloading earlier reports. **Save revision** atomically updates the current account and transaction rows and appends an immutable report snapshot through the API. A conflicting version returns HTTP 409. Reopen the latest version or save a copy. Opening a case reanalyzes its original data with the installed engine. Previously saved report text stays unchanged.

The API exposes GET and POST at `/api/cases`, GET and PUT at `/api/cases/{id}`, and GET at `/api/cases/{id}/reports/{revision}`. Send name, raw file text, seed, policy and notes as JSON. Include the last saved revision for PUT. All these routes require a bearer token. Missing or invalid credentials return 401. Other investigators’ case IDs and reports return 404. Use only synthetic data. Keep local development servers on loopback.

## Demo walkthrough

1. Click **Trace funds**. The nine transfers beginning at TX001 cover 26 minutes. Select X to inspect its ₹53,000 received and ₹20,000 withdrawn.
2. Open **Money Trail** and press play. The graph shows the attributed portion of each transfer. Faded links give context for later steps. The score always uses the full observation period.
3. **Recovery** ranks X, D and E first. They hold ₹69,000 of the estimated ₹80,000 left. **Case Report** exports a text file with notes, rules, traced amounts and both estimates.
4. **Signals** covers the whole graph, including accounts outside this complaint. Search for SHOP and POOL to compare an ordinary merchant with an injected collector. Select any transfer to start a new investigation.
5. In **Network** choose R01 to see the eight-way ring. Choose MIX and switch attribution to see how opening funds change the estimate from ₹2,000 to ₹8,000.

## Input and API

**New case** accepts UTF-8 synthetic files up to 1 MB and 1,000 transfers. Reloading clears unsaved edits. Reopen a saved investigation from Cases.

- [CSV example](demo.csv) uses Transaction ID, Sender, Receiver, Amount, Timestamp. Canonical names tx_id, from_account, to_account, amount, timestamp also work. Optional device_id identifies the sender’s device. Additional columns such as channel, scenario and transaction labels are ignored.
- [Graph example](synthetic.json) uses transfers with canonical names. Optional accounts contain account_id, opening_balance in rupees and binary label. Devices link device_id to account_id. Beneficiaries map beneficiary_id to account_id. Each transfer supplies to_account or a beneficiary_id that resolves to that destination. If accounts are declared, all account references must resolve.
- Use positive rupee amounts with up to two decimals and unique transaction IDs. ATM and ATM_EXIT are reserved withdrawal destinations. Use HH:mm or HH:mm:ss for one day, or ISO date-times across days. Naive times use IST. The server sorts chronologically and preserves input order for ties.
- `POST /api/analyze?transaction=TX001` takes the raw file body. Omit the query to seed the earliest transfer. The response includes both attribution scenarios, transfers, scores, devices, beneficiaries and optional evaluation. `GET /api/health` checks availability.

## Population scan and ring discovery

Open **Rings** to scan the bundled [synthetic population](public/fz2-30000.json.gz). Switch the source to **Current case** for any uploaded investigation or the small demo. Run `python population.py` to rebuild the compressed JSON with seed 702. It contains 30,000 transfers, 2,400 accounts, device mappings, beneficiary aliases and ground truth over 28 days. Payroll, purchases, peer payments, shared family phones and group collections provide background traffic. Sixteen groups split payments through 8–12 relays and reconverge at a collector. Eight groups circulate funds through three accounts. Some groups share devices and some return funds before cashing out.

`GET /api/rings` scans the fixed population and caches the results per process. Case analysis uses the same detector. Each relay must forward 75–125% of its latest incoming amount as its next debit within ten minutes, at a strictly later time. Discovery looks for three-account returns or at least three distinct relays between the same endpoints in a 30-minute window. Device overlap supplies context. Ranking uses member count then first transfer amount. Intervening transactions, longer paths and slow or fragmented transfers can hide a ring. Legitimate coordinated payments can also qualify.

**Trace** opens an evidence extract for a population result. It includes an optional external credit up to ten minutes earlier, internal transfers and cash exits through ten minutes after the motif. This is a suggested starting transfer for review. Recovery applies to the extract only and excludes unrelated history. Save the current case before switching. Standard case imports retain their 1 MB and 1,000-transfer limits. The compressed population is for offline analysis and the built-in scanner.

The reproducibility test compares exact member sets with the 24 injected groups (214 accounts), repeats discovery without labels or truth, and checks both recovery policies on each extract. All 24 match on this purpose-built fixture. These checks do not measure real-world performance.

## Generated scenarios and methods

Run `python generate.py` to rebuild synthetic.json from the bundled demo and scripted events. There are 42 accounts, 73 transfers, 25 devices and 24 beneficiary aliases.

| Scenario | Construction |
| --- | --- |
| TX001 | V sends ₹1 lakh to A. A splits to B and C. D and E collect before forwarding to X. Two shared devices link ABC and DEX. |
| R01 | ₹80,000 enters HUB. Eight recipients forward ₹9,500 each to POOL. RELAY returns ₹72,000 to HUB before a ₹30,000 withdrawal. The ring uses a common device. |
| Kirana | Eight repeat customers make 32 payments over several hours, followed by a supplier payment. |
| Salary and group | Salary followed by rent, and six friends paying a trip organizer who settles hours later. |
| MIX | A ₹10,000 credit mixes with ₹6,000 opening funds before an ₹8,000 withdrawal. |

A directed multigraph preserves individual transfers. Connected groups include device links and resolved beneficiaries, excluding the common ATM sink. Within strongly connected components, chronological forward and reverse scans find time-ordered returns. A return is evidence of connectivity, without proving the same funds circulated.

| Review rule | Points |
| --- | ---: |
| Direct recipient of reported transfer | 20 |
| More than 80% of observed receipts forwarded within 10 minutes, matching credits FIFO once each | 35 |
| At least eight distinct senders or recipients across the file, excluding ATM | 20 per direction |
| Time-ordered return | 35 |
| Membership in a coordinated flow detected by the ring scanner | 30 |
| Device shared by at least two accounts | 25 |

Scores cap at 100. Bands are Low 0–29, Review 30–59, Elevated 60–79 and High 80–100. These heuristic weights are for human review. A score has no calibrated probability interpretation. Whole-file distinct peers approximate new counterparties because prior customer histories are unavailable.

Only account labels are used for evaluation, after scoring. With TX001 selected and a threshold of 30, this fixture yields 14 true positives, 25 true negatives, zero false positives and three misses (D, E and X). Precision is 100% and recall is 82.35% **on this small designed example only**. Selecting another complaint changes the direct recipient rule. No held-out or real-world performance is implied.

Recovery operates independently of review scores. The engine tracks integer paise from one reported transfer, caps attribution at available disputed funds, and removes cash exits from recovery rankings. One scenario spends disputed funds first and another spends other known funds first. Missing opening balances default to zero. Unexplained spending is treated as externally funded. The scenarios illustrate uncertainty, with no guarantee of recovery. Dense graphs and repeated transfers can overlap in the visualization.

## Verification

- `npm run typecheck` checks the React components, API types, replay logic and Vite config. The build also runs this check.
- `npm test` runs Python API and engine tests plus JavaScript replay tests.
- `npm run test:browser` builds the app and starts a temporary local server for Playwright with installed Edge. It tests the demo, control accounts, ring, mixed funds, uploads, validation, replay, report export and mobile navigation.

Set `TEST_DATABASE_URL` to a dedicated empty test database for real PostgreSQL checks. The API tests use isolated signing keys. For the authenticated Edge suite also set `TEST_EMAIL1`, `TEST_PASSWORD1`, `TEST_EMAIL2` and `TEST_PASSWORD2` in the process environment for two distinct synthetic Neon Auth users. The suite signs in through the UI and checks case and report isolation. Tests apply the schema and remove generated case records. Without the settings the corresponding integration tests are skipped.
