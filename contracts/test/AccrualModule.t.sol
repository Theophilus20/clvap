// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Fixture} from "./Fixture.sol";
import {Allocation} from "../contracts/libraries/Allocation.sol";
import {AccrualModule} from "../contracts/l1/AccrualModule.sol";
import {ContributionRegistry} from "../contracts/cchain/ContributionRegistry.sol";

contract AccrualModuleTest is Fixture {
    // ── revenue inflow ───────────────────────────────────────────────────────

    function test_DepositSplitsRevenueByRate() public {
        usdc.mint(address(this), 10_000e6);
        usdc.approve(address(module), 10_000e6);
        module.deposit(address(usdc), 10_000e6);

        assertEq(module.accrued(address(usdc)), 1_000e6, "10% accrues to CLVAP");
        assertEq(usdc.balanceOf(l1Treasury), 9_000e6, "90% forwards to the L1 treasury");
        assertEq(module.revenueProcessed(address(usdc)), 10_000e6);
    }

    function testFuzz_RevenueIsConserved(uint96 amount) public {
        vm.assume(amount > 0);
        usdc.mint(address(this), amount);
        usdc.approve(address(module), amount);
        module.deposit(address(usdc), amount);
        assertEq(module.accrued(address(usdc)) + usdc.balanceOf(l1Treasury), amount);
        assertEq(module.accrued(address(usdc)), uint256(amount) * 1_000 / 10_000);
    }

    function test_HarvestNativeFeesFromRewardManager() public {
        // Subnet-EVM credits block fees to the reward address without executing code.
        vm.deal(address(module), 50 ether);
        uint256 harvested = module.harvestNative();
        assertEq(harvested, 50 ether);
        assertEq(module.accrued(address(wgas)), 5 ether);
        assertEq(wgas.balanceOf(l1Treasury), 45 ether);
    }

    function test_SyncAccountsDirectTransfers() public {
        usdc.mint(address(module), 2_000e6);
        assertEq(module.sync(address(usdc)), 2_000e6);
        assertEq(module.accrued(address(usdc)), 200e6);
        assertEq(module.sync(address(usdc)), 0, "second sync is a no-op");
    }

    // ── time-locked configuration ────────────────────────────────────────────

    function test_ConfigChangeIsTimelockedAndAnnouncedViaICM() public {
        vm.prank(admin);
        module.proposeConfig(1_500, Allocation.Split(5_000, 3_000, 2_000, 0), 1);

        vm.expectRevert(abi.encodeWithSelector(AccrualModule.ConfigNotReady.selector, uint40(clock + 7 days)));
        module.executeConfig();

        _skip(7 days);
        module.executeConfig(); // permissionless once matured
        assertEq(module.accrualRate(), 1_500);
        assertEq(module.currentStrategy(), Allocation.HYBRID);

        // the announcement travels over Teleporter and lands in the registry's rate log
        teleporter.relay(teleporter.queued() - 1);
        (uint16 rate, uint64 split, uint8 tier,,) = registry.configOf(HELIX);
        assertEq(rate, 1_500);
        assertEq(split, Allocation.pack(Allocation.Split(5_000, 3_000, 2_000, 0)));
        assertEq(tier, 1);
        assertEq(registry.configHistory(HELIX).length, 1);
    }

    function test_RevertWhen_RateOutsideGlobalBounds() public {
        vm.startPrank(admin);
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.RateOutOfBounds.selector, uint16(2_001), uint16(100), uint16(2_000)));
        module.proposeConfig(2_001, Allocation.Split(10_000, 0, 0, 0), 0);
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.RateOutOfBounds.selector, uint16(99), uint16(100), uint16(2_000)));
        module.proposeConfig(99, Allocation.Split(10_000, 0, 0, 0), 0);
        vm.stopPrank();
    }

    function test_RevertWhen_AllocationDoesNotSumTo100Percent() public {
        vm.prank(admin);
        vm.expectRevert(Allocation.InvalidAllocation.selector);
        module.proposeConfig(1_000, Allocation.Split(5_000, 5_000, 1, 0), 0);
    }

    function test_RevertWhen_NonAdminProposes() public {
        vm.prank(attacker);
        vm.expectRevert();
        module.proposeConfig(2_000, Allocation.Split(0, 0, 0, 10_000), 0);
    }

    // ── conversion: DEX adapter ──────────────────────────────────────────────

    function test_ConvertViaAdapterExtendsDigestChain() public {
        uint256 out = _accrueAndConvert(35_000e6); // 3,500 USDC accrues → 100 AVAX
        assertApproxEqAbs(out, 100 ether, 1e6);
        assertEq(module.pendingAvax(), out);
        assertEq(module.conversionsSinceFlush(), 1);
        assertTrue(module.conversionDigest() != bytes32(0));
        bytes32 first = module.conversionDigest();

        _accrueAndConvert(3_500e6);
        assertEq(module.conversionsSinceFlush(), 2);
        assertTrue(module.conversionDigest() != first, "hash chain advances");
    }

    function test_RevertWhen_SlippageExceeded() public {
        usdc.mint(address(module), 35_000e6);
        module.sync(address(usdc));
        address[] memory path = new address[](2);
        path[0] = address(usdc);
        path[1] = address(avax);
        vm.prank(keeper);
        vm.expectRevert(bytes("INSUFFICIENT_OUTPUT_AMOUNT"));
        module.convert(address(usdc), 3_500e6, address(adapter), 101 ether, block.timestamp, abi.encode(path, block.timestamp));
        assertEq(module.accrued(address(usdc)), 3_500e6, "failed conversion leaves value in the module");
    }

    function test_RevertWhen_ConvertByNonKeeper() public {
        vm.prank(attacker);
        vm.expectRevert();
        module.convert(address(usdc), 1, address(adapter), 0, block.timestamp, "");
    }

    function test_RevertWhen_AdapterNotApproved() public {
        vm.prank(keeper);
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.AdapterNotApproved.selector, attacker));
        module.convert(address(usdc), 1, attacker, 0, block.timestamp, "");
    }

    function test_RevertWhen_DeadlineExpired() public {
        vm.prank(keeper);
        vm.expectRevert(AccrualModule.DeadlineExpired.selector);
        module.convert(address(usdc), 1, address(adapter), 0, block.timestamp - 1, "");
    }

    // ── conversion: Dutch-auction intents ────────────────────────────────────

    function test_DutchAuctionDecaysAndSupportsPartialFills() public {
        usdc.mint(address(module), 10_000e6);
        module.sync(address(usdc)); // 1,000 USDC accrued

        vm.prank(keeper);
        uint256 id = module.openAuction(address(usdc), 1_000e6, 32 ether, 26 ether, 1 hours);
        assertEq(module.escrowed(address(usdc)), 1_000e6);
        assertEq(module.currentAuctionPrice(id), 32 ether);

        _skip(30 minutes);
        assertEq(module.currentAuctionPrice(id), 29 ether, "linear decay to midpoint");

        vm.startPrank(solver);
        avax.approve(address(module), type(uint256).max);
        uint256 owed = module.fill(id, 400e6, type(uint256).max);
        vm.stopPrank();
        assertEq(owed, 11.6 ether, "40% of the lot at 29 AVAX");
        assertEq(usdc.balanceOf(solver), 400e6);
        assertEq(module.pendingAvax(), 11.6 ether);

        _skip(31 minutes); // expired
        module.closeAuction(id); // permissionless after expiry
        assertEq(module.accrued(address(usdc)), 600e6, "unfilled escrow returns to accrual");
        assertEq(module.escrowed(address(usdc)), 0);
    }

    function test_RevertWhen_FillAboveSolverLimit() public {
        usdc.mint(address(module), 10_000e6);
        module.sync(address(usdc));
        vm.prank(keeper);
        uint256 id = module.openAuction(address(usdc), 1_000e6, 32 ether, 26 ether, 1 hours);
        vm.startPrank(solver);
        avax.approve(address(module), type(uint256).max);
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.InsufficientOutput.selector, 31 ether, 32 ether));
        module.fill(id, 1_000e6, 31 ether);
        vm.stopPrank();
    }

    function test_RevertWhen_NonKeeperClosesLiveAuction() public {
        usdc.mint(address(module), 10_000e6);
        module.sync(address(usdc));
        vm.prank(keeper);
        uint256 id = module.openAuction(address(usdc), 1_000e6, 32 ether, 26 ether, 1 hours);
        vm.prank(attacker);
        vm.expectRevert();
        module.closeAuction(id);
    }

    // ── flush triggers ───────────────────────────────────────────────────────

    function test_FlushRespectsThresholdAndInterval() public {
        uint256 out = _accrueAndConvert(3_500e6); // ~10 AVAX, below the 50 AVAX threshold
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.FlushNotDue.selector, out, 50 ether, uint40(START + 1 days)));
        module.flush();

        _skip(1 days); // interval elapsed
        (uint64 nonce, uint256 amount) = module.flush();
        assertEq(nonce, 1);
        assertApproxEqAbs(amount, 10 ether, 1e6);
        assertEq(module.pendingAvax(), 0);
        assertEq(module.conversionsSinceFlush(), 0);
        assertEq(avax.balanceOf(address(module)), 0, "AVAX burned on the L1 by the ICTT remote");
    }

    function test_RevertWhen_FlushWhilePaused() public {
        _accrueAndConvert(35_000e6);
        vm.prank(admin);
        module.pause();
        vm.expectRevert();
        module.flush();
    }

    function test_RevertWhen_NothingToFlush() public {
        vm.expectRevert(AccrualModule.NothingToFlush.selector);
        module.flush();
    }
}

contract RelayerFeeTest is Fixture {
    function test_RelayerFeeIsPaidFromFlushAndNotCredited() public {
        AccrualModule.BridgeParams memory b = AccrualModule.BridgeParams({
            receiver: address(receiver),
            fallbackRecipient: protocolTreasury,
            requiredGasLimit: 2_500_000,
            recipientGasLimit: 2_000_000,
            flushThreshold: 50 ether,
            maxFlushInterval: 1 days,
            relayerFee: 0.5 ether
        });
        vm.prank(admin);
        module.setBridgeParams(b);

        uint256 converted = _accrueAndConvert(35_000e6);
        (uint256 amount, bool delivered) = _flushAndRelay();
        assertTrue(delivered);
        assertEq(amount, converted - 0.5 ether, "fee deducted from the flush");
        assertEq(avax.relayerFeesCollected(), 0.5 ether, "fee escrowed for the relayer");
        assertEq(module.totalRelayerFees(), 0.5 ether);
        assertEq(registry.stats(HELIX).lifetimeAvax, amount, "only delivered AVAX is credited");
    }

    function test_RevertWhen_FeeExceedsPending() public {
        AccrualModule.BridgeParams memory b = AccrualModule.BridgeParams({
            receiver: address(receiver),
            fallbackRecipient: protocolTreasury,
            requiredGasLimit: 2_500_000,
            recipientGasLimit: 2_000_000,
            flushThreshold: 1 ether,
            maxFlushInterval: 1 days,
            relayerFee: 1_000 ether
        });
        vm.prank(admin);
        module.setBridgeParams(b);
        uint256 pending = _accrueAndConvert(35_000e6);
        vm.expectRevert(abi.encodeWithSelector(AccrualModule.FeeExceedsFlush.selector, 1_000 ether, pending));
        module.flush();
    }

    function test_AdminTransferIsTwoStepAndDelayed() public {
        address newAdmin = makeAddr("newAdmin");
        vm.prank(admin);
        module.beginDefaultAdminTransfer(newAdmin);
        vm.prank(newAdmin);
        vm.expectRevert();
        module.acceptDefaultAdminTransfer(); // delay not elapsed
        _skip(2 days + 1);
        vm.prank(newAdmin);
        module.acceptDefaultAdminTransfer();
        assertEq(module.defaultAdmin(), newAdmin);
    }
}
