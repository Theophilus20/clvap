// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Fixture} from "./Fixture.sol";
import {Allocation} from "../contracts/libraries/Allocation.sol";
import {AccrualModule} from "../contracts/l1/AccrualModule.sol";
import {BurnExecutor} from "../contracts/cchain/executors/BurnExecutor.sol";
import {StakeExecutor} from "../contracts/cchain/executors/StakeExecutor.sol";
import {IStrategyExecutor} from "../contracts/interfaces/ICLVAP.sol";

/// Simulates a chain where SELFDESTRUCT no longer moves value.
contract BrokenIncineratorBurn is BurnExecutor {
    constructor(address router_, address admin) BurnExecutor(router_, admin) {}

    function _incinerate(uint256) internal pure override returns (bool) {
        return false;
    }
}

/// Regression tests for findings from the internal audit (docs/audits).
contract AuditFixesTest is Fixture {
    function _hybrid(uint16 b, uint16 s, uint16 l, uint16 t) internal {
        vm.prank(admin);
        module.proposeConfig(1_000, Allocation.Split(b, s, l, t), 0);
        _skip(7 days);
        module.executeConfig();
    }

    // CLV-03: staking outage must not bounce whole contributions to the treasury
    function test_StakingPausedDefersInsteadOfReverting() public {
        _hybrid(5_000, 5_000, 0, 0);
        staking.setPaused(true);
        _accrueAndConvert(35_000e6);
        (uint256 amount, bool delivered) = _flushAndRelay();
        assertTrue(delivered, "contribution still accepted");
        assertApproxEqAbs(stakeEx.pendingStake(), amount / 2, 2, "stake share held, not lost");
        assertEq(registry.stats(HELIX).staked, stakeEx.pendingStake());
        assertEq(stakeEx.pendingStakeFrom(HELIX), stakeEx.pendingStake());

        staking.setPaused(false);
        uint256 shares = stakeEx.stakePending(HELIX); // permissionless retry
        assertGt(shares, 0);
        assertEq(stakeEx.pendingStake(), 0);
        assertEq(stakeEx.pendingStakeFrom(HELIX), 0);
        assertEq(stakeEx.sharesFrom(HELIX), stakeEx.totalShares(), "deferred shares stay attributed to Helix");
        assertEq(staking.balanceOf(address(stakeEx)), stakeEx.totalShares());
    }

    function test_RevertWhen_NothingPendingToStake() public {
        vm.expectRevert(StakeExecutor.NothingPending.selector);
        stakeEx.stakePending(HELIX);
    }

    // CLV-02: burns keep working if the incinerator path ever fails
    function test_BurnFallsBackToDeadSink() public {
        BrokenIncineratorBurn broken = new BrokenIncineratorBurn(address(router), admin);
        vm.prank(admin);
        router.setExecutors(broken, stakeEx, lockEx, treasuryEx);
        _accrueAndConvert(35_000e6);
        uint256 before = broken.DEAD().balance;
        (uint256 amount, bool delivered) = _flushAndRelay();
        assertTrue(delivered);
        assertEq(broken.DEAD().balance - before, amount, "burned to 0x...dEaD instead");
    }

    // CLV-04: interval flushes cannot be forced when the relayer fee would eat >10%
    function test_IntervalFlushRequiresTenTimesRelayerFee() public {
        AccrualModule.BridgeParams memory b = AccrualModule.BridgeParams({
            receiver: address(receiver),
            fallbackRecipient: protocolTreasury,
            requiredGasLimit: 300_000,
            recipientGasLimit: 2_000_000,
            flushThreshold: 1_000 ether,
            maxFlushInterval: 1 days,
            relayerFee: 2 ether
        });
        vm.prank(admin);
        module.setBridgeParams(b);
        _accrueAndConvert(3_500e6); // ~10 AVAX pending, fee 2 AVAX → 20%
        _skip(2 days);
        (bool due,) = module.flushDue();
        assertFalse(due, "dust flush blocked");
        _accrueAndConvert(35_000e6); // now ~110 AVAX → fee < 10%
        (due,) = module.flushDue();
        assertTrue(due);
    }

    // CLV-06: zero-address guards on governance setters
    function test_RevertWhen_ZeroAddressSetters() public {
        vm.startPrank(admin);
        vm.expectRevert();
        receiver.setTokenHome(address(0), true);
        vm.expectRevert();
        receiver.setTeleporterMessenger(address(0));
        vm.expectRevert();
        treasuryEx.setTreasury(address(0));
        vm.stopPrank();
    }
}
