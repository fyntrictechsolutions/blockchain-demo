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
- `NEXT_PUBLIC_DEMO_MODE`: optional; defaults to `false`. Set to `true` only for isolated local demonstrations; it does not use or replace backend data.

Restart `npm run dev` after changing environment variables.

## Run
```bash
npm run dev
```

## Important integration notes
1. The application has anonymous public access and two registered account roles: `BUYER` and `MANUFACTURER`. Public visitors can browse products and passports without creating an account. Public registration offers only Buyer and Manufacturer.
2. The login and registration API paths are `/api/auth/token/` and `/api/auth/register/`. The frontend expects an access token and a user object containing a `MANUFACTURER` or `BUYER` role. Manufacturer owner powers are reserved for provisioned accounts and are not a public role.
3. Token refresh uses `/api/auth/token/refresh/`. Set `NEXT_PUBLIC_AUTH_FORGOT_PASSWORD_PATH`, `NEXT_PUBLIC_AUTH_RESET_PASSWORD_PATH`, `NEXT_PUBLIC_AUTH_CHANGE_PASSWORD_PATH`, and `NEXT_PUBLIC_AUTH_LOGOUT_PATH` only after the backend team confirms those endpoint paths and payload contracts.
4. Confirm request field names and response JSON with the backend developer. The batch form may need its PDF field changed to match the Django serializer.
5. The passport page uses a placeholder ABI for `getBatch` and `verifyDocument`. Replace it with the exact ABI supplied with the deployed contract and confirm the contract's argument and output types before testing.
6. Browser verification is read-only. Never put a wallet private key or backend signing secret in a `NEXT_PUBLIC_` variable.
7. With demo mode enabled, demonstration data is stored in this browser and is not shared with the backend or another browser.
8. Reset browser demo data from Manufacturer → Settings. This also removes local accounts, sign-in state, cart contents, and certificates.
9. Local certificate hashes, order updates, and tamper actions do not submit or verify blockchain transactions. Transaction counters include confirmed hashes only.
10. With demo mode disabled, local storage is not used as a fallback. Confirm the required Django endpoints and payloads with the backend developer before enabling those flows.

This is a frontend starter, not a production-ready security implementation. Backend permissions remain authoritative; client-side route guards are only a navigation aid.
