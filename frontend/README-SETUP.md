# ProofMesh Mart frontend starter

## Install
From the `frontend` directory:
```bash
npm install
npm install lucide-react qrcode.react viem
```

## Environment
Copy `.env.example` to `.env.local` and set:
- `NEXT_PUBLIC_API_URL`: Django API base URL (for example `http://localhost:8000`)
- `NEXT_PUBLIC_CONTRACT_ADDRESS`: deployed MaterialPassport contract address
- `NEXT_PUBLIC_SEPOLIA_RPC_URL`: Alchemy Sepolia HTTPS RPC URL
- `NEXT_PUBLIC_DEMO_MODE`: optional; defaults to `true`. Set to `false` to use configured backend service calls.

Restart `npm run dev` after changing environment variables.

## Run
```bash
npm run dev
```

## Important integration notes
1. The frontend currently supports only the `ADMIN` (seller) and `BUYER` roles. Public registration creates Buyer accounts only. Admin setup is separate and available only on `localhost` during development; it is not an authorization boundary.
2. The login and registration API paths are `/api/auth/token/` and `/api/auth/register/`. The frontend expects an access token and a user object containing an `ADMIN` or `BUYER` role.
3. Token refresh uses `/api/auth/token/refresh/`. Set `NEXT_PUBLIC_AUTH_FORGOT_PASSWORD_PATH`, `NEXT_PUBLIC_AUTH_RESET_PASSWORD_PATH`, `NEXT_PUBLIC_AUTH_CHANGE_PASSWORD_PATH`, and `NEXT_PUBLIC_AUTH_LOGOUT_PATH` only after the backend team confirms those endpoint paths and payload contracts.
4. Confirm request field names and response JSON with the backend developer. The batch form may need its PDF field changed to match the Django serializer.
5. The passport page uses a placeholder ABI for `getBatch` and `verifyDocument`. Replace it with the exact ABI supplied with the deployed contract and confirm the contract's argument and output types before testing.
6. Browser verification is read-only. Never put a wallet private key or backend signing secret in a `NEXT_PUBLIC_` variable.
7. With demo mode enabled, products, grades, batches, orders, and activity are stored in browser `localStorage` through `services/demoDataService.js`. Demo accounts use the separate `proofmesh-demo-accounts-v1` key and PBKDF2-SHA-256 password hashes. PDF files are stored in IndexedDB. Data persists across reloads but is not shared with a backend or another browser.
8. Reset browser demo data from Admin → Settings. This also removes local accounts, sign-in state, cart contents, and certificates.
9. Local certificate hashes, order updates, and tamper actions do not submit or verify blockchain transactions. Transaction counters include confirmed hashes only.
10. With demo mode disabled, local storage is not used as a fallback. Confirm the required Django endpoints and payloads with the backend developer before enabling those flows.

This is a frontend starter, not a production-ready security implementation.

## Local demo authentication
Run `npm install`, then `npm run dev`. Public registration creates Buyer accounts. To create a local Admin demo account, open `http://localhost:3000/demo-admin-setup` on the same machine while using the development server. The setup route is intentionally unavailable through LAN IP addresses and production builds. Never use demo accounts for real authorization; browser storage and client-side roles can be modified by the browser user.
