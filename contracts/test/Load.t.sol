// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test, console} from "forge-std/src/Test.sol";
import {ContributionRegistry} from "../contracts/cchain/ContributionRegistry.sol";
import {IStrategyRouter} from "../contracts/interfaces/ICLVAP.sol";
import {IPriceFeed} from "../contracts/interfaces/IExternal.sol";
import {MockPriceFeed} from "../contracts/mocks/Mocks.sol";

/// @notice Load test: how the registry's read paths scale with the number of registered L1s.
/// The budgets are what a public C-Chain RPC accepts for eth_call, with headroom.
contract LoadTest is Test {
    ContributionRegistry internal registry;
    uint256 internal constant ETH_CALL_BUDGET = 25_000_000;

    function setUp() public {
        vm.warp(400 days);
        MockPriceFeed feed = new MockPriceFeed(35e8, 8);
        registry = new ContributionRegistry(address(this), IPriceFeed(address(feed)), 1 hours);
        registry.grantRole(registry.WRITER_ROLE(), address(this));
    }

    function _populate(uint256 n) internal {
        for (uint256 i; i < n; ++i) {
            bytes32 id = keccak256(abi.encode("l1", i));
            registry.registerL1(id, address(uint160(0x1000 + i)), address(uint160(0x2000 + i)), "L1");
            registry.recordContribution(
                id, 1, uint64(block.timestamp), 0, 0, 1, bytes32(0),
                IStrategyRouter.Amounts({burned: (i + 1) * 1e18, staked: 0, locked: 0, treasury: 0})
            );
        }
    }

    function _measure(uint256 days_, uint256 limit) internal view returns (uint256 used) {
        uint256 g = gasleft();
        registry.leaderboard(days_, limit);
        used = g - gasleft();
    }

    function test_Load_Leaderboard100L1s() public {
        _populate(100);
        uint256 lifetime = _measure(0, 100);
        uint256 month = _measure(30, 10);
        uint256 year = _measure(365, 10);
        console.log("100 L1s  lifetime:", lifetime, " 30d:", month);
        console.log("100 L1s  365d:", year);
        assertLt(lifetime, ETH_CALL_BUDGET);
        assertLt(month, ETH_CALL_BUDGET);
        assertLt(year, ETH_CALL_BUDGET);
    }

    /// @notice Large registry: lifetime and 30-day leaderboards stay in budget; a full-year view is
    ///         fetched with `standings` in pages of 100.
    function test_Load_250L1s() public {
        _populate(250);
        uint256 lifetime = _measure(0, 250);
        uint256 month = _measure(30, 10);
        uint256 g = gasleft();
        registry.standings(365, 100, 100);
        uint256 yearPage = g - gasleft();
        console.log("250 L1s  lifetime:", lifetime, " 30d:", month);
        console.log("250 L1s  365d page of 100:", yearPage);
        assertLt(lifetime, ETH_CALL_BUDGET);
        assertLt(month, ETH_CALL_BUDGET);
        assertLt(yearPage, ETH_CALL_BUDGET);
        assertEq(registry.standings(365, 200, 100).length, 50);
        assertEq(registry.standings(365, 300, 100).length, 0);
    }

    /// @notice The weekly fast path must equal the naive sum of daily buckets for any history and window.
    function testFuzz_WindowTotalsMatchDailySeries(uint256 seed, uint16 days_) public {
        days_ = uint16(bound(days_, 1, 365));
        bytes32 id = keccak256("fuzz");
        registry.registerL1(id, address(0xA11E), address(0xBEEF), "Fuzz");
        uint64 nonce;
        for (uint256 i; i < 60; ++i) {
            uint256 r = uint256(keccak256(abi.encode(seed, i)));
            vm.warp(block.timestamp + (r % 9) * 1 days + (r >> 8) % 1 days);
            registry.recordContribution(
                id, ++nonce, uint64(block.timestamp), 0, 0, 1, bytes32(0),
                IStrategyRouter.Amounts({burned: 1 + (r >> 32) % 1e21, staked: 0, locked: 0, treasury: 0})
            );
        }
        vm.warp(block.timestamp + (seed % 20) * 1 days);
        (uint256[] memory daily,) = registry.dailySeries(id, days_);
        uint256 naive;
        for (uint256 i; i < daily.length; ++i) naive += daily[i];
        (uint256 fast,) = registry.windowTotals(id, days_);
        assertEq(fast, naive);
    }

    /// @notice The leaderboard is a correctly ordered permutation for any set of totals, including ties.
    function testFuzz_LeaderboardSorted(uint256 seed) public {
        uint256 n = 2 + seed % 40;
        uint256 total;
        for (uint256 i; i < n; ++i) {
            bytes32 id = keccak256(abi.encode(seed, "id", i));
            registry.registerL1(id, address(uint160(0x1000 + i)), address(uint160(0x2000 + i)), "L1");
            uint256 amt = 1 + uint256(keccak256(abi.encode(seed, i))) % 8; // small range forces ties
            total += amt;
            registry.recordContribution(
                id, 1, uint64(block.timestamp), 0, 0, 1, bytes32(0),
                IStrategyRouter.Amounts({burned: amt, staked: 0, locked: 0, treasury: 0})
            );
        }
        ContributionRegistry.Standing[] memory top = registry.leaderboard(0, n);
        assertEq(top.length, n);
        uint256 sum = top[0].avax;
        for (uint256 i = 1; i < n; ++i) {
            sum += top[i].avax;
            assertTrue(
                top[i - 1].avax > top[i].avax
                    || (top[i - 1].avax == top[i].avax && top[i - 1].blockchainId < top[i].blockchainId)
            );
        }
        assertEq(sum, total);
        assertEq(registry.leaderboard(0, 3).length, n < 3 ? n : 3);
    }
}
