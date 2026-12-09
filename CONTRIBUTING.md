# Contributing to CLVAP

Thanks for helping. This guide covers how to set up the project, the standards a change must meet, and how to get it merged.

By taking part you agree to follow the [Code of Conduct](CODE_OF_CONDUCT.md). Security issues never go in public issues or pull requests: see [SECURITY.md](SECURITY.md).

## Ways to contribute

- **Report a bug** with the bug report template. Include steps to reproduce, what you expected, and the commit or version.
- **Propose a feature** with the feature request template. For protocol changes (contracts, message format, economics), open the discussion before writing code.
- **Improve the docs or a translation.** Small fixes can go straight to a pull request.
- **Integrate your L1** and tell us what was hard; [docs/integration.md](docs/integration.md) is the guide.

## Development setup

Requirements: Node.js 22+ (see [`.nvmrc`](.nvmrc)) and Git. Python 3 for the i18n tooling and Slither (optional).

```bash
git clone <your fork>
cd clvap
(cd contracts && npm ci)
(cd app && npm ci)
```

| Task | Command |
|---|---|
| Contract tests | `cd contracts && npm test` |
| Heavier fuzz and invariant run | `FUZZ_RUNS=5000 INVARIANT_RUNS=256 INVARIANT_DEPTH=100 npm test` |
| Type-check deploy scripts | `cd contracts && npm run typecheck` |
| Dashboard with hot reload | `cd app && npm run dev` |
| Full app check (i18n, types, build) | `cd app && npm run build` |
| Mainnet-fork rehearsal | `cd contracts && npx hardhat run scripts/deploy-cchain.ts --network avalancheFork` |

## Making a change

1. Fork the repository and create a branch from `main`, for example `fix/registry-window-overflow` or `feat/l1-adapter-curve`.
2. Keep each pull request to one logical change. Separate refactors from behaviour changes.
3. Add or update tests with the change. Every bug fix needs a regression test that fails without the fix.
4. Run the checks above. CI runs the same ones and must pass.
5. Update the docs that describe the behaviour you changed, and add an entry under **Unreleased** in [CHANGELOG.md](CHANGELOG.md).
6. Open the pull request with the template filled in.

### Commit messages

Use the imperative mood and say what changes and why: `Defer stake per L1 while liquid staking is paused`. [Conventional Commits](https://www.conventionalcommits.org) prefixes (`fix:`, `feat:`, `docs:`) are welcome but not required.

## Standards

### Solidity

- Solidity `0.8.28`, OpenZeppelin 5, compiled via IR with the `cancun` EVM target.
- Custom errors instead of revert strings; events for every state change governance or indexers care about, with indexed addresses.
- Checks, effects, interactions. Guard external entry points with `nonReentrant` when they move value.
- Validate addresses and bounds at the edges (constructors and setters).
- Value-moving code needs fuzz coverage, and a new invariant if it changes where AVAX can go.
- Run Slither on changes to `contracts/contracts/` (command in [docs/audits/2026-12-internal-review.md](docs/audits/2026-12-internal-review.md)) and explain any new result in the pull request.
- Keep the receiver's worst-case gas inside the bound pinned by `test_Gas_ReceiverHybridColdPath`.

### TypeScript and React

- Strict TypeScript. `npm run build` must pass with no type errors.
- No new runtime dependencies without discussing them first; the production server uses only Node built-ins.
- Every user-visible string goes through `t()` (or `msg()` for strings defined outside components).
- Respect `prefers-reduced-motion`, keep WCAG AA contrast in both themes, and check layouts at 320 px.

### Deploy scripts

- Validate every input before the first transaction. A failed check must leave nothing deployed.
- Never print or log private keys.

## Translations

The UI and the docs ship in English, 简体中文, 日本語, 한국어, Français, Español, Deutsch, Português and Русский. `npm run i18n:check` (part of `npm run build`) fails if anything is missing.

- **New UI string:** wrap it in `t("…")`, then add its translations to the `ADD` table in [`app/scripts/i18n/add.py`](app/scripts/i18n/add.py) and run `python app/scripts/i18n/add.py`.
- **Docs change:** edit the English page in `docs/`, then mirror the change in each `docs/i18n/<lang>/` page. Code blocks must stay byte-identical to the English; the checker enforces this.
- **New language:** add `app/src/locales/<code>.json`, register it in `app/src/lib/i18n.tsx`, and add `docs/i18n/<code>/`. Native-speaker review is required before release.

## Review and merging

A maintainer reviews every pull request. Changes to `contracts/contracts/` need two approvals, and anything that changes value flows or authentication needs a security review. Squash-merge is the default.

## Licensing

By contributing you agree that your contribution is licensed under the [MIT License](LICENSE).
