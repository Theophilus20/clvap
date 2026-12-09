// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/src/Test.sol";
import {Fixture} from "./Fixture.sol";
import {Allocation} from "../contracts/libraries/Allocation.sol";
import {AccrualCodec} from "../contracts/libraries/AccrualCodec.sol";
import {AccrualModule} from "../contracts/l1/AccrualModule.sol";
import {UniswapV2Adapter} from "../contracts/l1/UniswapV2Adapter.sol";
import {ContributionRegistry} from "../contracts/cchain/ContributionRegistry.sol";
import {MockERC20, MockAvaxTokenRemote} from "../contracts/mocks/Mocks.sol";

/// @notice Random walk over the full protocol: revenue → conversion → flush → relay, plus time.
contract Handler is Test {
    AccrualModule internal module;
    MockAvaxTokenRemote internal avax;
    MockERC20 internal usdc;
    UniswapV2Adapter internal adapter;
    uint256 public clock;

    uint256 public ghostRevenue;
    uint256 public ghostFlushes;

    constructor(AccrualModule m, MockAvaxTokenRemote a, MockERC20 u, UniswapV2Adapter ad, uint256 start) {
        module = m;
        avax = a;
        usdc = u;
        adapter = ad;
        clock = start;
    }

    function depositRevenue(uint96 amount) external {
        amount = uint96(bound(amount, 1e6, 5_000_000e6));
        usdc.mint(address(this), amount);
        usdc.approve(address(module), amount);
        module.deposit(address(usdc), amount);
        ghostRevenue += amount;
    }

    function directAvaxRevenue(uint96 amount) external {
        amount = uint96(bound(amount, 1e15, 10_000 ether));
        avax.mint(address(module), amount);
        module.sync(address(avax));
    }

    function convert(uint256 fraction) external {
        uint256 accrued = module.accrued(address(usdc));
        if (accrued == 0) return;
        uint256 amountIn = bound(fraction, 1, accrued);
        address[] memory path = new address[](2);
        path[0] = address(usdc);
        path[1] = address(avax);
        module.convert(address(usdc), amountIn, address(adapter), 0, clock, abi.encode(path, clock));
    }

    function flushAndRelay() external {
        (bool due,) = module.flushDue();
        if (!due) return;
        module.flush();
        avax.relay(avax.queued() - 1);
        ghostFlushes++;
    }

    function warp(uint32 dt) external {
        clock += bound(dt, 1 minutes, 3 days);
        vm.warp(clock);
    }
}

contract InvariantTest is Fixture {
    Handler internal handler;
    uint256 internal blackholeStart;

    function setUp() public override {
        super.setUp();
        // exercise every sink
        vm.prank(admin);
        module.proposeConfig(1_500, Allocation.Split(4_000, 3_000, 2_000, 1_000), 1);
        _skip(7 days);
        module.executeConfig();

        handler = new Handler(module, avax, usdc, adapter, clock);
        vm.startPrank(admin);
        module.grantRole(module.KEEPER_ROLE(), address(handler));
        vm.stopPrank();
        blackholeStart = BLACKHOLE.balance;

        bytes4[] memory selectors = new bytes4[](5);
        selectors[0] = Handler.depositRevenue.selector;
        selectors[1] = Handler.directAvaxRevenue.selector;
        selectors[2] = Handler.convert.selector;
        selectors[3] = Handler.flushAndRelay.selector;
        selectors[4] = Handler.warp.selector;
        targetSelector(FuzzSelector({addr: address(handler), selectors: selectors}));
        targetContract(address(handler));
    }

    /// Every AVAX credited in the registry physically reached exactly one sink.
    function invariant_RegistryEqualsSinkReceipts() public view {
        uint256 sinks = burnEx.totalReceived() + stakeEx.totalReceived() + lockEx.totalReceived() + treasuryEx.totalReceived();
        assertEq(registry.ecosystemStats().lifetimeAvax, sinks);
    }

    /// Burned AVAX is exactly what arrived at the blackhole.
    function invariant_BurnsReachBlackhole() public view {
        assertEq(BLACKHOLE.balance - blackholeStart, burnEx.totalReceived());
    }

    /// Bridged == credited (no relayer fee configured here, all deliveries accepted).
    function invariant_BridgedEqualsCredited() public view {
        assertEq(module.totalAvaxBridged(), registry.stats(HELIX).lifetimeAvax);
    }

    /// Module accounting matches its real AVAX balance.
    function invariant_ModuleAvaxAccounting() public view {
        assertEq(module.accrued(address(avax)), avax.balanceOf(address(module)));
    }

    /// Module never holds more USDC than it has accounted for.
    function invariant_UsdcAccounting() public view {
        assertEq(usdc.balanceOf(address(module)), module.accrued(address(usdc)) + module.escrowed(address(usdc)));
    }

    /// Per-sink registry breakdown always sums to the lifetime total.
    function invariant_SinkBreakdownSums() public view {
        ContributionRegistry.Stats memory st = registry.stats(HELIX);
        assertEq(uint256(st.lifetimeAvax), uint256(st.burned) + st.staked + st.locked + st.treasury);
    }
}

contract GasTest is Fixture {
    /// Worst case: first contribution, all four sinks, cold storage everywhere.
    /// Mainnet `recipientGasLimit` must exceed this with margin.
    function test_Gas_ReceiverHybridColdPath() public {
        bytes memory payload = AccrualCodec.encodeContribution(
            AccrualCodec.Contribution({
                nonce: 1,
                timestamp: uint64(block.timestamp),
                split: Allocation.pack(Allocation.Split(4_000, 3_000, 2_000, 1_000)),
                lockTier: 2,
                conversions: 3,
                conversionDigest: keccak256("digest")
            })
        );
        vm.prank(address(home));
        uint256 g = gasleft();
        receiver.receiveTokens{value: 100 ether}(HELIX, address(avax), address(module), payload);
        uint256 used = g - gasleft();
        emit log_named_uint("receiveTokens gas (hybrid, cold)", used);
        assertLt(used, 1_000_000, "recipientGasLimit of 2,000,000 keeps a >2x margin");
    }
}
