# MuleTrace India

A React and Vite frontend for exploring a simulated fraud complaint. Run with Node 24 and npm.

```sh
npm ci
npm run dev
```

Choose **Trace funds** to explore the demo. Select an account to inspect its transfers, or use **Money Trail** to replay nine events over 26 minutes. **Recovery** ranks accounts by estimated disputed funds. The top three hold ₹69,000 of the ₹80,000 remaining in the example. **Case Report** downloads the traced amounts and analyst notes as text.

## Local case data

**New case** accepts synthetic CSVs in the [sample format](demo.csv). Use unique transaction IDs, one day of HH:mm times in IST, positive whole rupees, and ATM as the withdrawal destination. Files are limited to 1 MB and 1,000 rows. Short account aliases and small networks work best. Repeated edges can overlap. Reloading clears imported data and notes.

The earliest transaction seeds a single complaint. Later payments carry at most the sender’s remaining disputed amount, assuming disputed funds move first. Unrelated transfers are excluded. A withdrawal leaves the network. This is an illustrative estimate, with no bank integration, verified balances, enforcement actions or production risk model.

## Checks

- `npm test` runs calculation and validation tests.
- `npm run build` writes static assets to dist.
- `npm run test:browser` uses installed Microsoft Edge for a desktop and mobile smoke test. It produces local .preview PNGs.

The animated globe projects Natural Earth land data from world-atlas. Fonts are self-hosted through Fontsource.
