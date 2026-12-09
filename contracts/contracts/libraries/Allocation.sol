// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @title Allocation
/// @notice Every CLVAP strategy is an allocation vector across four AVAX sinks
///         (burn, stake, lock, treasury) expressed in basis points and summing to 10_000.
///         The canonical strategies (BURN, STAKE, TIMELOCK, TREASURY) are pure vectors;
///         HYBRID is any mixed vector. Vectors are packed into a single uint64 so the full
///         strategy fits in the same storage slot as the accrual rate.
library Allocation {
    uint16 internal constant BPS = 10_000;

    bytes32 internal constant BURN = "BURN";
    bytes32 internal constant STAKE = "STAKE";
    bytes32 internal constant TIMELOCK = "TIMELOCK";
    bytes32 internal constant TREASURY = "TREASURY";
    bytes32 internal constant HYBRID = "HYBRID";

    /// @dev Number of supported lock tiers (0 = 1y, 1 = 2y, 2 = 4y).
    uint8 internal constant LOCK_TIERS = 3;

    struct Split {
        uint16 burnBps;
        uint16 stakeBps;
        uint16 lockBps;
        uint16 treasuryBps;
    }

    error InvalidAllocation();
    error InvalidLockTier();

    function validate(Split memory s, uint8 lockTier) internal pure {
        if (uint256(s.burnBps) + s.stakeBps + s.lockBps + s.treasuryBps != BPS) revert InvalidAllocation();
        if (lockTier >= LOCK_TIERS) revert InvalidLockTier();
    }

    function pack(Split memory s) internal pure returns (uint64) {
        return (uint64(s.burnBps) << 48) | (uint64(s.stakeBps) << 32) | (uint64(s.lockBps) << 16) | uint64(s.treasuryBps);
    }

    function unpack(uint64 p) internal pure returns (Split memory s) {
        s.burnBps = uint16(p >> 48);
        s.stakeBps = uint16(p >> 32);
        s.lockBps = uint16(p >> 16);
        s.treasuryBps = uint16(p);
    }

    /// @notice Human-readable strategy label for indexing and dashboards.
    function label(Split memory s) internal pure returns (bytes32) {
        if (s.burnBps == BPS) return BURN;
        if (s.stakeBps == BPS) return STAKE;
        if (s.lockBps == BPS) return TIMELOCK;
        if (s.treasuryBps == BPS) return TREASURY;
        return HYBRID;
    }

    function lockDuration(uint8 tier) internal pure returns (uint40) {
        if (tier == 0) return 365 days;
        if (tier == 1) return 730 days;
        if (tier == 2) return 1460 days;
        revert InvalidLockTier();
    }
}
