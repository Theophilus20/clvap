// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Fixture} from "./Fixture.sol";
import {Allocation} from "../contracts/libraries/Allocation.sol";
import {AccrualModule} from "../contracts/l1/AccrualModule.sol";
import {BurnExecutor} from "../contracts/cchain/executors/BurnExecutor.sol";
import {StakeExecutor} from "../contracts/cchain/executors/StakeExecutor.sol";
import {IStrategyExecutor} from "../contracts/interfaces/ICLVAP.sol";
import {SendAndCallInput} from "../contracts/interfaces/IICTT.sol";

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
            requiredGasLimit: 2_500_000,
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

/// CLV-17 (found on the Fuji/Echo testnet): ICTT's TokenRemote requires 0 < recipientGasLimit < requiredGasLimit.
/// The shipped defaults (300k message gas, 2M receiver gas) made every flush revert on the real bridge.
contract GasLimitsTest is Fixture {
    function _params(uint64 required, uint64 recipient) internal view returns (AccrualModule.BridgeParams memory) {
        return AccrualModule.BridgeParams({
            receiver: address(receiver),
            fallbackRecipient: protocolTreasury,
            requiredGasLimit: required,
            recipientGasLimit: recipient,
            flushThreshold: 50 ether,
            maxFlushInterval: 1 days,
            relayerFee: 0
        });
    }

    function test_RevertWhen_RecipientGasExceedsMessageGas() public {
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.InvalidGasLimits.selector, uint64(300_000), uint64(2_000_000)));
        module.setBridgeParams(_params(300_000, 2_000_000));
    }

    function test_RevertWhen_RecipientGasEqualsMessageGas() public {
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.InvalidGasLimits.selector, uint64(2_000_000), uint64(2_000_000)));
        module.setBridgeParams(_params(2_000_000, 2_000_000));
    }

    function test_RevertWhen_RecipientGasZero() public {
        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.InvalidGasLimits.selector, uint64(2_500_000), uint64(0)));
        module.setBridgeParams(_params(2_500_000, 0));
    }

    function test_RevertWhen_DeployedWithInvalidGasLimits() public {
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.InvalidGasLimits.selector, uint64(300_000), uint64(2_000_000)));
        new AccrualModule(
            AccrualModule.Wiring({
                avax: address(avax),
                wrappedNative: address(wgas),
                teleporter: address(teleporter),
                cChainBlockchainId: C_CHAIN,
                cChainTokenHome: address(home),
                minRateBps: 100,
                maxRateBps: 2_000,
                configDelay: 7 days
            }),
            admin,
            l1Treasury,
            1_000,
            Allocation.Split({burnBps: 10_000, stakeBps: 0, lockBps: 0, treasuryBps: 0}),
            0,
            _params(300_000, 2_000_000)
        );
    }

    /// The mock bridge must reject what the real one rejects, or tests pass against settings that fail on-chain.
    function test_MockRemoteValidatesLikeICTT() public {
        SendAndCallInput memory input = SendAndCallInput({
            destinationBlockchainID: C_CHAIN,
            destinationTokenTransferrerAddress: address(home),
            recipientContract: address(receiver),
            recipientPayload: "",
            requiredGasLimit: 300_000,
            recipientGasLimit: 2_000_000,
            multiHopFallback: address(0),
            fallbackRecipient: protocolTreasury,
            primaryFeeTokenAddress: address(0),
            primaryFee: 0,
            secondaryFee: 0
        });
        vm.expectRevert(bytes("TokenRemote: invalid recipient gas limit"));
        avax.sendAndCall(input, 1 ether);
    }

    function test_FlushWithValidGasLimitsIsDelivered() public {
        uint256 converted = _accrueAndConvert(35_000e6);
        (uint256 amount, bool delivered) = _flushAndRelay();
        assertTrue(delivered);
        assertEq(amount, converted);
        assertEq(registry.stats(HELIX).lifetimeAvax, amount);
    }
}
