# Deploying CLVAP to the Fuji testnet

Fuji is Avalanche's public testnet. Its AVAX is free and has no value, so nothing here puts real money at risk. The goal is to run the protocol against real Avalanche infrastructure (Teleporter, Chainlink, relayers) before the independent audit and mainnet.

> **Safety rules**
> - Use a **brand-new wallet** made only for testnet. Never use a wallet that holds real funds.
> - Your private key goes **only** into Hardhat's encrypted keystore on your own computer. Never paste it into chat, a file, a website or a commit.
> - Testnet contracts are for testing. Do not invite anyone to send real funds.

There are two phases:

1. **C-Chain core**: deploy the receiver, router, executors, registry and timelock to the Fuji C-Chain. This works today with the scripts in this folder.
2. **Cross-chain**: create a test L1, connect AVAX to it with ICTT, deploy an Accrual Module on it, and send real contributions to the C-Chain through a relayer.

All commands run in PowerShell from the `contracts` folder.

---

## Phase 1: C-Chain core

### 1. Create a testnet wallet

In Core or MetaMask, create a **new** account named something like "CLVAP Fuji". Copy its address (`0x…`). You will also need its private key once, for step 3. In Core: account menu → *View private key*; in MetaMask: account menu → *Account details* → *Show private key*.

### 2. Get test AVAX

Open the Avalanche faucet at <https://build.avax.network/console/primary-network/faucet>, choose the **Fuji C-Chain** and paste your testnet address. The faucet may ask you to sign in or meet a requirement; follow what it shows. Deploying the core contracts uses a small amount of test AVAX.

### 3. Store the key encrypted

```powershell
npx hardhat keystore set DEPLOYER_KEY
```

Hardhat first asks you to create a keystore password (only the first time), then for the value: paste the private key and press Enter. It is saved encrypted and is never shown on screen. Each deploy command will ask for the keystore password.

### 4. Rehearse first (optional, no key needed)

The same deployment against a fork of live Fuji, including the timelock hand-off and an end-to-end test:

```powershell
$env:ALLOW_TEST_STAKING = "1"; npx hardhat run scripts/deploy-cchain.ts --network fujiFork
```

It should end with `Rehearsal passed.`

### 5. Deploy to Fuji

Replace the address with **your testnet wallet address**. On testnet that wallet stands in for the multisig.

```powershell
$env:CLVAP_MULTISIG = "0xYourTestnetAddress"; $env:ALLOW_EOA_ADMIN = "1"; $env:ALLOW_TEST_STAKING = "1"; npx hardhat run scripts/deploy-cchain.ts --network fuji
```

- `ALLOW_EOA_ADMIN=1` lets a normal wallet act as the multisig. Testnet only; mainnet requires a Safe.
- `ALLOW_TEST_STAKING=1` deploys a test liquid-staking contract, because sAVAX is not on Fuji.

The preflight checks Teleporter, the Chainlink feed and the blockchain ID on-chain before anything is deployed. When it finishes, the addresses are in `deployments/fuji.json`. You can look each one up on <https://testnet.snowtrace.io>.

### 6. Hand admin rights to the timelock

The deploy starts a two-step transfer of every contract to the timelock. Complete it:

```powershell
$env:BUNDLE = "deployments/fuji-handoff-1-schedule.safe.json"; npx hardhat run scripts/run-bundle.ts --network fuji
```

Wait **2 days** (the built-in admin-transfer delay), then:

```powershell
$env:BUNDLE = "deployments/fuji-handoff-2-execute.safe.json"; npx hardhat run scripts/run-bundle.ts --network fuji
```

If you run the second one too early, the helper says so and sends nothing.

---

## Phase 2: cross-chain (test L1 → C-Chain)

This needs a test L1 on Fuji with Teleporter, an AVAX token bridge (ICTT) between it and the C-Chain, and an ICM relayer that delivers messages. Avalanche's Builder Console provides these as guided tools:

| Need | Builder Console page |
|---|---|
| Create a test L1 | <https://build.avax.network/console/create-l1> |
| Managed testnet nodes for it | <https://build.avax.network/console/testnet-infra/nodes> |
| Managed ICM relayer for Fuji | <https://build.avax.network/console/testnet-infra/icm-relayer> |
| AVAX token bridge (ICTT) setup | <https://build.avax.network/console/ictt/setup> |

When you have them, note down:

- the L1's **RPC URL** and **EVM chain ID**,
- its **Avalanche blockchain ID** (`0x…`, 32 bytes),
- the **ERC20TokenRemote** address for AVAX on the L1, and the **NativeTokenHome** address on the Fuji C-Chain,
- the **wrapped native token** address on the L1 (a WETH-style contract for its gas token).

With those values, the next steps are:

1. **Trust the token home** on the receiver and **register the L1** in the registry, both through the timelock.
2. **Deploy the Accrual Module** on the L1 with `scripts/deploy-l1.ts` (set `C_CHAIN=fuji`, `L1_RPC_URL`, `AVAX_REMOTE`, `WRAPPED_NATIVE`, `C_CHAIN_TOKEN_HOME`, `CLVAP_RECEIVER`, `CLVAP_FALLBACK`, and `CLVAP_REGISTRY` + `CLVAP_TIMELOCK` to get the registration bundle). See [docs/integration.md](../docs/integration.md).
3. **Send revenue, flush, and watch it arrive**: the relayer delivers the ICTT `sendAndCall`, the receiver splits it, and the registry records it. The dashboard can read the Fuji registry as its live data source.

Each governance step produces a bundle that `scripts/run-bundle.ts` sends from your testnet wallet, the same way as the hand-off.

---

## Troubleshooting

| Message | Meaning |
|---|---|
| `Preflight failed. Nothing was deployed.` | A check marked ✖ above it failed; the line says which. |
| `Invalid … the checksum does not match` | An address has a typo; copy it again or use all lowercase. |
| `insufficient funds` | The wallet needs more test AVAX from the faucet. |
| `Transaction 1 would fail … delay may not have passed` | The timelock or 2-day admin delay is still running. Try later. |
| Asked for a password | That is your Hardhat keystore password from step 3. |
