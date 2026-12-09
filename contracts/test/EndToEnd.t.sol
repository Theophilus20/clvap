// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Fixture} from "./Fixture.sol";
import {Allocation} from "../contracts/libraries/Allocation.sol";
import {AccrualCodec} from "../contracts/libraries/AccrualCodec.sol";
import {AccrualModule} from "../contracts/l1/AccrualModule.sol";
import {ContributionRegistry} from "../contracts/cchain/ContributionRegistry.sol";
import {CLVAPReceiver} from "../contracts/cchain/CLVAPReceiver.sol";
import {StrategyRouter} from "../contracts/cchain/StrategyRouter.sol";
import {TimelockExecutor} from "../contracts/cchain/executors/TimelockExecutor.sol";
import {ExecutorBase} from "../contracts/cchain/executors/ExecutorBase.sol";
import {IStrategyRouter} from "../contracts/interfaces/ICLVAP.sol";
import {MockAvaxTokenRemote} from "../contracts/mocks/Mocks.sol";

contract EndToEndTest is Fixture {
    // ── happy paths ──────────────────────────────────────────────────────────

    function test_LifecycleRevenueToBurnToRegistry() public {
        uint256 converted = _accrueAndConvert(35_000e6); // ≈100 AVAX
        uint256 blackholeBefore = BLACKHOLE.balance;

        (uint256 amount, bool delivered) = _flushAndRelay();
        assertTrue(delivered, "receiver accepted the contribution");
        assertEq(amount, converted);
        assertEq(BLACKHOLE.balance - blackholeBefore, amount, "AVAX permanently burned");

        ContributionRegistry.Stats memory s = registry.stats(HELIX);
        assertEq(s.lifetimeAvax, amount);
        assertEq(s.burned, amount);
        assertEq(s.contributions, 1);
        assertEq(s.lifetimeUsd, amount * 35, "USD-normalised at the C-Chain oracle price");
        assertEq(registry.ecosystemStats().lifetimeAvax, amount);
        assertTrue(registry.nonceUsed(HELIX, 1));

        (uint256 w30,) = registry.windowTotals(HELIX, 30);
        assertEq(w30, amount);
    }

    function test_HybridAllocationIsExecutedAtomically() public {
        vm.prank(admin);
        module.proposeConfig(1_000, Allocation.Split(4_000, 3_000, 2_000, 1_000), 1);
        _skip(7 days);
        module.executeConfig();

        _accrueAndConvert(35_000e6);
        uint256 blackholeBefore = BLACKHOLE.balance;
        uint256 treasuryBefore = protocolTreasury.balance;
        (uint256 amount,) = _flushAndRelay();

        uint256 burned = BLACKHOLE.balance - blackholeBefore;
        uint256 staked = stakeEx.receivedFrom(HELIX);
        uint256 locked = lockEx.totalLocked();
        uint256 toTreasury = protocolTreasury.balance - treasuryBefore;

        assertEq(burned + staked + locked + toTreasury, amount, "no value created or lost");
        assertApproxEqAbs(burned, amount * 40 / 100, 3);
        assertApproxEqAbs(staked, amount * 30 / 100, 3);
        assertApproxEqAbs(locked, amount * 20 / 100, 3);
        assertApproxEqAbs(toTreasury, amount * 10 / 100, 3);
        assertEq(staking.balanceOf(address(stakeEx)), stakeEx.totalShares(), "protocol-owned sAVAX");

        (, , uint40 unlockAt,) = lockEx.locks(0);
        assertEq(unlockAt, uint40(clock + 730 days), "tier 1 = 2 years");

        ContributionRegistry.Stats memory s = registry.stats(HELIX);
        assertEq(s.burned, burned);
        assertEq(s.staked, staked);
        assertEq(s.locked, locked);
        assertEq(s.treasury, toTreasury);
    }

    function test_TimelockReleasesToBeneficiaryAfterMaturity() public {
        vm.prank(admin);
        module.proposeConfig(1_000, Allocation.Split(0, 0, 10_000, 0), 0);
        _skip(7 days);
        module.executeConfig();
        _accrueAndConvert(35_000e6);
        (uint256 amount,) = _flushAndRelay();

        (,, uint40 unlockAt,) = lockEx.locks(0);
        vm.expectRevert(abi.encodeWithSelector(TimelockExecutor.NotMatured.selector, unlockAt));
        lockEx.release(0);

        _skip(365 days);
        uint256 before = protocolTreasury.balance;
        lockEx.release(0);
        assertEq(protocolTreasury.balance - before, amount);
        assertEq(lockEx.totalLocked(), 0);
        vm.expectRevert(TimelockExecutor.AlreadyReleased.selector);
        lockEx.release(0);
    }

    function test_MultipleL1sRankOnTheLeaderboard() public {
        // second L1 "Orbit" with its own AVAX remote and module
        MockAvaxTokenRemote orbitAvax = new MockAvaxTokenRemote(ORBIT);
        AccrualModule orbit = _deployModule(orbitAvax, 2_000, Allocation.Split(10_000, 0, 0, 0), 0);
        vm.prank(admin);
        registry.registerL1(ORBIT, address(orbit), address(orbitAvax), "Orbit");

        _accrueAndConvert(35_000e6); // Helix ≈100 AVAX
        _flushAndRelay();

        orbitAvax.mint(address(orbit), 2_500 ether); // AVAX revenue directly (AVAX-denominated fees)
        orbit.sync(address(orbitAvax)); // 20% accrues = 500 AVAX
        orbit.flush();
        assertTrue(orbitAvax.relay(0));

        ContributionRegistry.Standing[] memory top = registry.leaderboard(30, 10);
        assertEq(top.length, 2);
        assertEq(top[0].blockchainId, ORBIT);
        assertEq(top[0].avax, 500 ether);
        assertEq(top[1].blockchainId, HELIX);
        assertEq(registry.ecosystemStats().contributions, 2);
    }

    // ── adversarial paths ────────────────────────────────────────────────────

    function test_UnregisteredL1FallsBackToTreasuryUncredited() public {
        MockAvaxTokenRemote rogueAvax = new MockAvaxTokenRemote(ORBIT);
        AccrualModule rogue = _deployModule(rogueAvax, 1_000, Allocation.Split(10_000, 0, 0, 0), 0);
        rogueAvax.mint(address(rogue), 1_000 ether);
        rogue.sync(address(rogueAvax));
        rogue.flush();

        uint256 before = protocolTreasury.balance;
        assertFalse(rogueAvax.relay(0), "receiver rejects unknown source");
        assertEq(protocolTreasury.balance - before, 100 ether, "ICTT fallback: value is never lost");
        assertEq(registry.ecosystemStats().lifetimeAvax, 0, "and never credited");
    }

    function test_RevertWhen_SpoofedOriginSender() public {
        bytes memory payload = _payload(1);
        vm.prank(address(home));
        vm.expectRevert(abi.encodeWithSelector(CLVAPReceiver.UnauthorizedSender.selector, attacker, address(module)));
        receiver.receiveTokens{value: 1 ether}(HELIX, address(avax), attacker, payload);
    }

    function test_RevertWhen_SpoofedTokenTransferrer() public {
        bytes memory payload = _payload(1);
        vm.prank(address(home));
        vm.expectRevert(abi.encodeWithSelector(CLVAPReceiver.UnauthorizedTransferrer.selector, attacker, address(avax)));
        receiver.receiveTokens{value: 1 ether}(HELIX, attacker, address(module), payload);
    }

    function test_RevertWhen_UntrustedTokenHome() public {
        vm.deal(attacker, 1 ether);
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(CLVAPReceiver.UntrustedTokenHome.selector, attacker));
        receiver.receiveTokens{value: 1 ether}(HELIX, address(avax), address(module), _payload(1));
    }

    function test_RevertWhen_ReplayedNonce() public {
        bytes memory payload = _payload(7);
        vm.startPrank(address(home));
        receiver.receiveTokens{value: 1 ether}(HELIX, address(avax), address(module), payload);
        vm.expectRevert(abi.encodeWithSelector(ContributionRegistry.NonceAlreadyUsed.selector, HELIX, uint64(7)));
        receiver.receiveTokens{value: 1 ether}(HELIX, address(avax), address(module), payload);
        vm.stopPrank();
    }

    function test_RevertWhen_ConfigNotFromMessenger() public {
        vm.prank(attacker);
        vm.expectRevert(abi.encodeWithSelector(CLVAPReceiver.UnauthorizedMessenger.selector, attacker));
        receiver.receiveTeleporterMessage(HELIX, address(module), "");
    }

    function test_OutOfOrderConfigMessagesKeepLatest() public {
        vm.startPrank(admin);
        module.proposeConfig(500, Allocation.Split(10_000, 0, 0, 0), 0);
        _skip(7 days);
        module.executeConfig(); // message 0 (nonce 1)
        module.proposeConfig(1_800, Allocation.Split(0, 10_000, 0, 0), 0);
        _skip(7 days);
        module.executeConfig(); // message 1 (nonce 2)
        vm.stopPrank();

        teleporter.relay(1); // newer arrives first
        teleporter.relay(0); // stale, ignored
        (uint16 rate,,, uint64 nonce,) = registry.configOf(HELIX);
        assertEq(rate, 1_800);
        assertEq(nonce, 2);
        assertEq(registry.configHistory(HELIX).length, 1);
    }

    function test_StaleOracleStillRoutesValueButRecordsZeroUsd() public {
        feed.set(AVAX_USD, clock - 2 hours);
        _accrueAndConvert(35_000e6);
        (uint256 amount, bool delivered) = _flushAndRelay();
        assertTrue(delivered, "oracle failure never blocks burns");
        assertEq(registry.stats(HELIX).lifetimeAvax, amount);
        assertEq(registry.stats(HELIX).lifetimeUsd, 0);
    }

    function test_RevertWhen_ExecutorCalledDirectly() public {
        vm.deal(attacker, 1 ether);
        vm.prank(attacker);
        vm.expectRevert(ExecutorBase.OnlyRouter.selector);
        burnEx.execute{value: 1 ether}(HELIX, 0);
    }

    function test_RevertWhen_RouterCalledByNonReceiver() public {
        vm.deal(attacker, 1 ether);
        vm.prank(attacker);
        vm.expectRevert();
        router.execute{value: 1 ether}(HELIX, Allocation.pack(Allocation.Split(10_000, 0, 0, 0)), 0);
    }

    function test_SuspendedL1IsRejected() public {
        vm.prank(admin);
        registry.updateL1(HELIX, address(module), address(avax), false);
        _accrueAndConvert(35_000e6);
        uint256 before = protocolTreasury.balance;
        (uint256 amount, bool delivered) = _flushAndRelay();
        assertFalse(delivered);
        assertEq(protocolTreasury.balance - before, amount);
    }

    // ── rolling windows ──────────────────────────────────────────────────────

    function test_RollingWindowsExpireOldContributions() public {
        vm.startPrank(address(home));
        receiver.receiveTokens{value: 10 ether}(HELIX, address(avax), address(module), _payload(1));
        _skip(40 days);
        receiver.receiveTokens{value: 20 ether}(HELIX, address(avax), address(module), _payload(2));
        _skip(60 days);
        receiver.receiveTokens{value: 30 ether}(HELIX, address(avax), address(module), _payload(3));
        vm.stopPrank();

        (uint256 w30,) = registry.windowTotals(HELIX, 30);
        (uint256 w90,) = registry.windowTotals(HELIX, 90);
        (uint256 w365,) = registry.windowTotals(HELIX, 365);
        assertEq(w30, 30 ether);
        assertEq(w90, 50 ether);
        assertEq(w365, 60 ether);
        assertEq(registry.stats(HELIX).lifetimeAvax, 60 ether);

        (uint256[] memory series,) = registry.dailySeries(HELIX, 120);
        assertEq(series[119], 30 ether);
        assertEq(series[119 - 60], 20 ether);
    }

    // ── fuzzing ──────────────────────────────────────────────────────────────

    function testFuzz_RouterSplitConservesValue(uint128 value, uint16 a, uint16 b, uint16 c) public view {
        a = uint16(bound(a, 0, 10_000));
        b = uint16(bound(b, 0, 10_000 - a));
        c = uint16(bound(c, 0, 10_000 - a - b));
        uint16 d = 10_000 - a - b - c;
        IStrategyRouter.Amounts memory out = router.split(value, Allocation.Split(a, b, c, d));
        assertEq(out.burned + out.staked + out.locked + out.treasury, value);
    }

    function testFuzz_PackRoundTrip(uint16 a, uint16 b, uint16 c, uint16 d) public pure {
        Allocation.Split memory s = Allocation.unpack(Allocation.pack(Allocation.Split(a, b, c, d)));
        assertEq(s.burnBps, a);
        assertEq(s.stakeBps, b);
        assertEq(s.lockBps, c);
        assertEq(s.treasuryBps, d);
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    function _payload(uint64 nonce) internal view returns (bytes memory) {
        return AccrualCodec.encodeContribution(
            AccrualCodec.Contribution({
                nonce: nonce,
                timestamp: uint64(block.timestamp),
                split: Allocation.pack(Allocation.Split(10_000, 0, 0, 0)),
                lockTier: 0,
                conversions: 0,
                conversionDigest: bytes32(0)
            })
        );
    }

    // ── mainnet blackhole behaviour ──────────────────────────────────────────

    /// The real C-Chain blackhole holds code that reverts on plain transfers; burns must still land.
    function test_BurnSucceedsWhenBlackholeRejectsTransfers() public {
        vm.etch(BLACKHOLE, hex"60006000fd"); // PUSH1 0 PUSH1 0 REVERT — rejects every call
        (bool plain,) = BLACKHOLE.call{value: 1}("");
        assertFalse(plain, "plain transfer is rejected, as on mainnet");

        _accrueAndConvert(35_000e6);
        uint256 before = BLACKHOLE.balance;
        (uint256 amount, bool delivered) = _flushAndRelay();
        assertTrue(delivered, "contribution accepted");
        assertEq(BLACKHOLE.balance - before, amount, "AVAX still reaches the blackhole");
    }
}

