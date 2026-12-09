import { msg } from "../lib/i18n";

/** Strings that reach `t()` at runtime from data (doc front-matter, etc.) — listed so the checker sees them. */
export const DYNAMIC = [
  msg("Introduction"), msg("Quickstart"), msg("Architecture"), msg("Contract reference"), msg("Integration guide"),
  msg("Mainnet deployment"), msg("Security"), msg("Governance"), msg("FAQ"), msg("Changelog"),
  msg("Terms of Use"), msg("Privacy Policy"), msg("Risk Disclosure"),
  msg("Eliminated"), msg("Mitigated"), msg("Contained"),
];
