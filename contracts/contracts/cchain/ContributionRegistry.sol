// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {ProtocolConstants} from "../libraries/ProtocolConstants.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";

import {Allocation} from "../libraries/Allocation.sol";
import {IContributionRegistry, IStrategyRouter} from "../interfaces/ICLVAP.sol";
import {IPriceFeed} from "../interfaces/IExternal.sol";

/// @title CLVAP Contribution Registry
/// @notice The canonical, composable data layer of CLVAP. Records every AVAX contribution from
///         every registered L1 with: lifetime AVAX + USD-normalised value, per-sink breakdown,
///         rolling 30d / 90d / 365d windows (on-chain daily ring buffer), an ICM-authenticated
///         rate/strategy change log, and replay nullifiers.
/// @dev Only WRITER_ROLE (the CLVAP Receiver) can write contributions. Receivers can be rotated
///      by governance without losing history because all state lives here.
contract ContributionRegistry is AccessControlDefaultAdminRules, IContributionRegistry {
    using SafeCast for uint256;

    bytes32 public constant GOVERNOR_ROLE = keccak256("GOVERNOR_ROLE");
    bytes32 public constant WRITER_ROLE = keccak256("WRITER_ROLE");

    /// @dev Ring size > 365 so the 365-day window never reads a recycled slot.
    uint256 public constant RING = 384;
    /// @notice Weekly ring size. A 365-day window spans at most 54 calendar weeks.
    uint256 public constant WEEK_RING = 64;
    /// @dev Key for ecosystem-wide aggregates.
    bytes32 public constant ECOSYSTEM = bytes32(0);

    struct Stats {
        uint128 lifetimeAvax;
        uint128 lifetimeUsd; // 18 decimals
        uint128 burned;
        uint128 staked;
        uint128 locked;
        uint128 treasury;
        uint64 contributions;
        uint40 firstContributionAt;
        uint40 lastContributionAt;
    }

    struct ConfigState {
        uint16 rateBps;
        uint64 split;
        uint8 lockTier;
        uint64 nonce;
        uint64 effectiveAt;
    }

    struct ConfigChange {
        uint16 rateBps;
        uint64 split;
        uint8 lockTier;
        uint64 effectiveAt;
        uint64 recordedAt;
    }

    struct Bucket {
        uint32 day;
        uint112 avax;
        uint112 usd;
    }

    struct Standing {
        bytes32 blockchainId;
        uint256 avax;
        uint256 usd;
    }

    mapping(bytes32 => L1Info) internal _l1;
    bytes32[] internal _ids;
    mapping(bytes32 => Stats) internal _stats;
    mapping(bytes32 => ConfigState) public configOf;
    mapping(bytes32 => ConfigChange[]) internal _history;
    mapping(bytes32 => mapping(uint256 => Bucket)) internal _buckets;
    /// @dev Weekly totals (`Bucket.day` holds the week index, day / 7). Lets windowTotals read
    ///      ~64 slots for a 365-day window instead of 365, keeping leaderboards within eth_call limits.
    mapping(bytes32 => mapping(uint256 => Bucket)) internal _weeks;
    mapping(bytes32 => mapping(uint64 => bool)) public nonceUsed;

    IPriceFeed public priceFeed;
    uint32 public maxPriceAge;

    event L1Registered(bytes32 indexed blockchainId, address accrualModule, address avaxRemote, string name);
    event L1Updated(bytes32 indexed blockchainId, address accrualModule, address avaxRemote, bool active);
    event ContributionRecorded(
        bytes32 indexed blockchainId,
        uint64 indexed nonce,
        uint256 avax,
        uint256 usd,
        bytes32 strategy,
        IStrategyRouter.Amounts amounts,
        uint32 conversions,
        bytes32 conversionDigest,
        uint64 sourceTimestamp
    );
    event ConfigRecorded(bytes32 indexed blockchainId, uint64 indexed nonce, uint16 rateBps, uint64 split, uint8 lockTier);
    event StaleConfigIgnored(bytes32 indexed blockchainId, uint64 nonce, uint64 latestNonce);
    event PriceUnavailable(bytes32 indexed blockchainId, uint64 nonce);
    event PriceFeedSet(address indexed feed, uint32 maxAge);

    error AlreadyRegistered(bytes32 blockchainId);
    error UnknownL1(bytes32 blockchainId);
    error InactiveL1(bytes32 blockchainId);
    error NonceAlreadyUsed(bytes32 blockchainId, uint64 nonce);
    error ZeroAddress();
    error EmptyContribution();

    constructor(address admin, IPriceFeed feed, uint32 maxAge)
        AccessControlDefaultAdminRules(ProtocolConstants.ADMIN_TRANSFER_DELAY, admin)
    {
        _grantRole(GOVERNOR_ROLE, admin);
        priceFeed = feed;
        maxPriceAge = maxAge;
        emit PriceFeedSet(address(feed), maxAge);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Governance
    // ─────────────────────────────────────────────────────────────────────────────

    function registerL1(bytes32 blockchainId, address accrualModule, address avaxRemote, string calldata name)
        external
        onlyRole(GOVERNOR_ROLE)
    {
        if (blockchainId == ECOSYSTEM) revert UnknownL1(blockchainId);
        if (accrualModule == address(0) || avaxRemote == address(0)) revert ZeroAddress();
        if (_l1[blockchainId].registeredAt != 0) revert AlreadyRegistered(blockchainId);
        _l1[blockchainId] = L1Info({
            blockchainId: blockchainId,
            accrualModule: accrualModule,
            avaxRemote: avaxRemote,
            registeredAt: uint40(block.timestamp),
            active: true,
            name: name
        });
        _ids.push(blockchainId);
        emit L1Registered(blockchainId, accrualModule, avaxRemote, name);
    }

    function updateL1(bytes32 blockchainId, address accrualModule, address avaxRemote, bool active)
        external
        onlyRole(GOVERNOR_ROLE)
    {
        L1Info storage info = _l1[blockchainId];
        if (info.registeredAt == 0) revert UnknownL1(blockchainId);
        if (accrualModule == address(0) || avaxRemote == address(0)) revert ZeroAddress();
        info.accrualModule = accrualModule;
        info.avaxRemote = avaxRemote;
        info.active = active;
        emit L1Updated(blockchainId, accrualModule, avaxRemote, active);
    }

    function setPriceFeed(IPriceFeed feed, uint32 maxAge) external onlyRole(GOVERNOR_ROLE) {
        priceFeed = feed;
        maxPriceAge = maxAge;
        emit PriceFeedSet(address(feed), maxAge);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Writers (CLVAP Receiver)
    // ─────────────────────────────────────────────────────────────────────────────

    function recordContribution(
        bytes32 blockchainId,
        uint64 nonce,
        uint64 sourceTimestamp,
        uint64 packedSplit,
        uint8, /* lockTier: enforced by the router, kept in the ABI for indexers */
        uint32 conversions,
        bytes32 conversionDigest,
        IStrategyRouter.Amounts calldata a
    ) external onlyRole(WRITER_ROLE) returns (uint256 usdValue) {
        L1Info storage info = _l1[blockchainId];
        if (info.registeredAt == 0) revert UnknownL1(blockchainId);
        if (!info.active) revert InactiveL1(blockchainId);
        if (nonceUsed[blockchainId][nonce]) revert NonceAlreadyUsed(blockchainId, nonce);
        nonceUsed[blockchainId][nonce] = true;

        uint256 total = a.burned + a.staked + a.locked + a.treasury;
        if (total == 0) revert EmptyContribution();

        bool priced;
        (usdValue, priced) = quoteUsd(total);
        if (!priced) emit PriceUnavailable(blockchainId, nonce);

        _accumulate(_stats[blockchainId], a, total, usdValue);
        _accumulate(_stats[ECOSYSTEM], a, total, usdValue);
        _bump(blockchainId, total, usdValue);
        _bump(ECOSYSTEM, total, usdValue);

        emit ContributionRecorded(
            blockchainId,
            nonce,
            total,
            usdValue,
            Allocation.label(Allocation.unpack(packedSplit)),
            a,
            conversions,
            conversionDigest,
            sourceTimestamp
        );
    }

    function recordConfig(
        bytes32 blockchainId,
        uint64 nonce,
        uint16 rateBps,
        uint64 packedSplit,
        uint8 lockTier,
        uint64 effectiveAt
    ) external onlyRole(WRITER_ROLE) {
        if (_l1[blockchainId].registeredAt == 0) revert UnknownL1(blockchainId);
        ConfigState storage cfg = configOf[blockchainId];
        // ICM relayers may deliver out of order; only strictly newer configs apply.
        if (nonce <= cfg.nonce) {
            emit StaleConfigIgnored(blockchainId, nonce, cfg.nonce);
            return;
        }
        cfg.rateBps = rateBps;
        cfg.split = packedSplit;
        cfg.lockTier = lockTier;
        cfg.nonce = nonce;
        cfg.effectiveAt = effectiveAt;
        _history[blockchainId].push(ConfigChange(rateBps, packedSplit, lockTier, effectiveAt, uint64(block.timestamp)));
        emit ConfigRecorded(blockchainId, nonce, rateBps, packedSplit, lockTier);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Views (composable)
    // ─────────────────────────────────────────────────────────────────────────────

    function l1Info(bytes32 blockchainId) external view returns (L1Info memory) {
        return _l1[blockchainId];
    }

    function l1Count() external view returns (uint256) {
        return _ids.length;
    }

    function l1Ids() external view returns (bytes32[] memory) {
        return _ids;
    }

    function stats(bytes32 blockchainId) external view returns (Stats memory) {
        return _stats[blockchainId];
    }

    function ecosystemStats() external view returns (Stats memory) {
        return _stats[ECOSYSTEM];
    }

    function configHistory(bytes32 blockchainId) external view returns (ConfigChange[] memory) {
        return _history[blockchainId];
    }

    /// @notice Rolling window totals ending today. `days_` in [1, 365].
    /// @dev Exact: partial weeks at either edge are summed from daily buckets, full weeks from
    ///      weekly buckets. At most 6 + 52 + 6 storage reads for a full year.
    function windowTotals(bytes32 key, uint256 days_) public view returns (uint256 avax, uint256 usd) {
        days_ = Math.min(days_, 365);
        if (days_ == 0) return (0, 0);
        uint256 today = block.timestamp / 1 days;
        uint256 d = today + 1 > days_ ? today + 1 - days_ : 0;
        while (d <= today && d % 7 != 0) {
            (avax, usd) = _addDay(key, d, avax, usd);
            ++d;
        }
        while (d + 6 <= today) {
            uint256 w = d / 7;
            Bucket memory wb = _weeks[key][w % WEEK_RING];
            if (wb.day == w) {
                avax += wb.avax;
                usd += wb.usd;
            }
            d += 7;
        }
        while (d <= today) {
            (avax, usd) = _addDay(key, d, avax, usd);
            ++d;
        }
    }

    function _addDay(bytes32 key, uint256 d, uint256 avax, uint256 usd) private view returns (uint256, uint256) {
        Bucket memory b = _buckets[key][d % RING];
        if (b.day == d) {
            avax += b.avax;
            usd += b.usd;
        }
        return (avax, usd);
    }

    /// @notice Daily series (oldest → newest) for charts. `days_` in [1, 365].
    function dailySeries(bytes32 key, uint256 days_) external view returns (uint256[] memory avax, uint256[] memory usd) {
        days_ = Math.min(days_, 365);
        avax = new uint256[](days_);
        usd = new uint256[](days_);
        uint256 today = block.timestamp / 1 days;
        for (uint256 i; i < days_; ++i) {
            if (i > today) break;
            uint256 d = today - i;
            Bucket memory b = _buckets[key][d % RING];
            if (b.day == d) {
                avax[days_ - 1 - i] = b.avax;
                usd[days_ - 1 - i] = b.usd;
            }
        }
    }

    /// @notice Ranked standings. `days_ == 0` ranks by lifetime AVAX; otherwise by the window.
    function leaderboard(uint256 days_, uint256 limit) external view returns (Standing[] memory top) {
        uint256 n = _ids.length;
        Standing[] memory all = new Standing[](n);
        for (uint256 i; i < n; ++i) {
            all[i] = _standing(_ids[i], days_);
        }
        if (n > 1) _sort(all, 0, int256(n) - 1);
        uint256 m = Math.min(limit, n);
        top = new Standing[](m);
        for (uint256 i; i < m; ++i) {
            top[i] = all[i];
        }
    }

    /// @notice Unsorted standings for registered L1s `[offset, offset + count)`, in registration order.
    /// @dev For large registries: fetch in pages (each bounded in gas) and sort off-chain.
    function standings(uint256 days_, uint256 offset, uint256 count) external view returns (Standing[] memory page) {
        uint256 n = _ids.length;
        if (offset >= n) return new Standing[](0);
        uint256 end = count > n - offset ? n : offset + count;
        page = new Standing[](end - offset);
        for (uint256 i = offset; i < end; ++i) {
            page[i - offset] = _standing(_ids[i], days_);
        }
    }

    /// @dev Ranking order: more AVAX first; ties broken by blockchain ID so results are deterministic.
    function _before(Standing memory x, Standing memory y) private pure returns (bool) {
        return x.avax > y.avax || (x.avax == y.avax && x.blockchainId < y.blockchainId);
    }

    /// @dev In-place quicksort (Hoare partition), O(n log n) on average; recursion only on the smaller side.
    function _sort(Standing[] memory a, int256 lo, int256 hi) private pure {
        while (lo < hi) {
            Standing memory p = a[uint256(lo + (hi - lo) / 2)];
            int256 i = lo;
            int256 j = hi;
            while (i <= j) {
                while (_before(a[uint256(i)], p)) ++i;
                while (_before(p, a[uint256(j)])) --j;
                if (i <= j) {
                    (a[uint256(i)], a[uint256(j)]) = (a[uint256(j)], a[uint256(i)]);
                    ++i;
                    --j;
                }
            }
            if (j - lo < hi - i) {
                if (lo < j) _sort(a, lo, j);
                lo = i;
            } else {
                if (i < hi) _sort(a, i, hi);
                hi = j;
            }
        }
    }

    function _standing(bytes32 id, uint256 days_) private view returns (Standing memory) {
        if (days_ == 0) {
            Stats memory s = _stats[id];
            return Standing(id, s.lifetimeAvax, s.lifetimeUsd);
        }
        (uint256 a, uint256 u) = windowTotals(id, days_);
        return Standing(id, a, u);
    }

    /// @notice USD value (18 decimals) of `avaxAmount` using the configured feed.
    /// @dev Never reverts: a stale or broken oracle must not block value from reaching AVAX sinks.
    function quoteUsd(uint256 avaxAmount) public view returns (uint256 usd, bool priced) {
        IPriceFeed feed = priceFeed;
        if (address(feed) == address(0)) return (0, false);
        // slither-disable-next-line unused-return (round IDs and startedAt are not needed)
        try feed.latestRoundData() returns (uint80, int256 answer, uint256, uint256 updatedAt, uint80) {
            if (answer <= 0 || updatedAt > block.timestamp || block.timestamp - updatedAt > maxPriceAge) {
                return (0, false);
            }
            try feed.decimals() returns (uint8 dec) {
                return (Math.mulDiv(avaxAmount, uint256(answer), 10 ** dec), true);
            } catch {
                return (0, false);
            }
        } catch {
            return (0, false);
        }
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Internal
    // ─────────────────────────────────────────────────────────────────────────────

    function _accumulate(Stats storage s, IStrategyRouter.Amounts calldata a, uint256 total, uint256 usd) internal {
        s.lifetimeAvax += total.toUint128();
        s.lifetimeUsd += usd.toUint128();
        s.burned += a.burned.toUint128();
        s.staked += a.staked.toUint128();
        s.locked += a.locked.toUint128();
        s.treasury += a.treasury.toUint128();
        s.contributions += 1;
        if (s.firstContributionAt == 0) s.firstContributionAt = uint40(block.timestamp);
        s.lastContributionAt = uint40(block.timestamp);
    }

    function _bump(bytes32 key, uint256 avax, uint256 usd) internal {
        uint256 today = block.timestamp / 1 days;
        _add(_buckets[key][today % RING], today, avax, usd);
        uint256 week = today / 7;
        _add(_weeks[key][week % WEEK_RING], week, avax, usd);
    }

    function _add(Bucket storage b, uint256 period, uint256 avax, uint256 usd) private {
        if (b.day != period) {
            b.day = period.toUint32();
            b.avax = avax.toUint112();
            b.usd = usd.toUint112();
        } else {
            b.avax += avax.toUint112();
            b.usd += usd.toUint112();
        }
    }
}
