// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title AccrualCodec
/// @notice Canonical wire format for CLVAP cross-chain payloads.
/// @dev Two message kinds travel from an L1 to the C-Chain:
///      - CONTRIBUTION rides an ICTT `sendAndCall` together with the AVAX itself, so the
///        amount is never self-reported: the receiver credits exactly `msg.value` delivered
///        by the trusted token home. The payload only carries routing + audit metadata.
///      - CONFIG rides a plain Teleporter message and makes every rate / strategy change
///        verifiable on the C-Chain registry with ICM source authentication.
library AccrualCodec {
    uint8 internal constant VERSION = 1;
    uint8 internal constant KIND_CONTRIBUTION = 1;
    uint8 internal constant KIND_CONFIG = 2;

    struct Contribution {
        uint64 nonce; // per-module monotonically increasing; nullified on the C-Chain
        uint64 timestamp; // source-chain timestamp at flush
        uint64 split; // packed Allocation.Split
        uint8 lockTier; // used when split.lockBps > 0
        uint32 conversions; // number of conversions folded into `conversionDigest`
        bytes32 conversionDigest; // head of the L1-side conversion hash chain
    }

    struct Config {
        uint64 nonce;
        uint16 rateBps;
        uint64 split;
        uint8 lockTier;
        uint64 effectiveAt;
    }

    error UnsupportedVersion(uint8 version);
    error UnexpectedKind(uint8 kind);

    function encodeContribution(Contribution memory c) internal pure returns (bytes memory) {
        return abi.encode(VERSION, KIND_CONTRIBUTION, c);
    }

    function encodeConfig(Config memory c) internal pure returns (bytes memory) {
        return abi.encode(VERSION, KIND_CONFIG, c);
    }

    function header(bytes calldata payload) internal pure returns (uint8 version, uint8 kind) {
        (version, kind) = abi.decode(payload[:64], (uint8, uint8));
        if (version != VERSION) revert UnsupportedVersion(version);
    }

    function decodeContribution(bytes calldata payload) internal pure returns (Contribution memory c) {
        (, uint8 kind) = header(payload);
        if (kind != KIND_CONTRIBUTION) revert UnexpectedKind(kind);
        (,, c) = abi.decode(payload, (uint8, uint8, Contribution));
    }

    function decodeConfig(bytes calldata payload) internal pure returns (Config memory c) {
        (, uint8 kind) = header(payload);
        if (kind != KIND_CONFIG) revert UnexpectedKind(kind);
        (,, c) = abi.decode(payload, (uint8, uint8, Config));
    }
}
