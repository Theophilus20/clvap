// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {Test} from "forge-std/src/Test.sol";

import {Allocation} from "../contracts/libraries/Allocation.sol";
import {AccrualModule} from "../contracts/l1/AccrualModule.sol";
import {UniswapV2Adapter} from "../contracts/l1/UniswapV2Adapter.sol";
import {ContributionRegistry} from "../contracts/cchain/ContributionRegistry.sol";
import {CLVAPReceiver} from "../contracts/cchain/CLVAPReceiver.sol";
import {StrategyRouter} from "../contracts/cchain/StrategyRouter.sol";
import {BurnExecutor} from "../contracts/cchain/executors/BurnExecutor.sol";
import {StakeExecutor} from "../contracts/cchain/executors/StakeExecutor.sol";
import {TimelockExecutor} from "../contracts/cchain/executors/TimelockExecutor.sol";
import {TreasuryExecutor} from "../contracts/cchain/executors/TreasuryExecutor.sol";
import {IContributionRegistry, IStrategyRouter} from "../contracts/interfaces/ICLVAP.sol";
import {IUniswapV2Router, ILiquidStaking} from "../contracts/interfaces/IExternal.sol";
import {
    MockERC20,
    MockWrappedNative,
    MockTeleporterMessenger,
    MockNativeTokenHome,
    MockAvaxTokenRemote,
    MockPriceFeed,
    MockLiquidStaking,
    MockUniswapV2Router
} from "../contracts/mocks/Mocks.sol";

/// @notice Deploys the full CLVAP system: C-Chain core + one L1 ("Helix") with an Accrual Module.
abstract contract Fixture is Test {
    bytes32 internal constant C_CHAIN = keccak256("avalanche:c-chain");
    bytes32 internal constant HELIX = keccak256("avalanche:l1:helix");
    bytes32 internal constant ORBIT = keccak256("avalanche:l1:orbit");
    address internal constant BLACKHOLE = 0x0100000000000000000000000000000000000000;

    uint256 internal constant START = 1_760_000_000; // Oct 2025
    int256 internal constant AVAX_USD = 35e8; // $35.00, 8 decimals

    address internal admin = makeAddr("admin");
    address internal keeper = makeAddr("keeper");
    address internal solver = makeAddr("solver");
    address internal l1Treasury = makeAddr("l1Treasury");
    address internal protocolTreasury = makeAddr("protocolTreasury");
    address internal attacker = makeAddr("attacker");

    // shared infra
    MockTeleporterMessenger internal teleporter;
    MockNativeTokenHome internal home;
    MockPriceFeed internal feed;
    MockLiquidStaking internal staking;

    // C-Chain core
    ContributionRegistry internal registry;
    StrategyRouter internal router;
    CLVAPReceiver internal receiver;
    BurnExecutor internal burnEx;
    StakeExecutor internal stakeEx;
    TimelockExecutor internal lockEx;
    TreasuryExecutor internal treasuryEx;

    // Helix L1
    MockAvaxTokenRemote internal avax;
    MockWrappedNative internal wgas;
    MockERC20 internal usdc;
    MockUniswapV2Router internal dex;
    UniswapV2Adapter internal adapter;
    AccrualModule internal module;

    /// @dev Explicit test clock: via-IR may cache `block.timestamp` across `vm.warp` calls.
    uint256 internal clock;

    function _skip(uint256 d) internal {
        clock += d;
        vm.warp(clock);
    }

    function setUp() public virtual {
        clock = START;
        vm.warp(START);

        teleporter = new MockTeleporterMessenger();
        home = new MockNativeTokenHome();
        vm.deal(address(home), 10_000_000 ether); // AVAX collateral locked in the C-Chain home
        feed = new MockPriceFeed(AVAX_USD, 8);
        staking = new MockLiquidStaking();

        // ── C-Chain core ──────────────────────────────────────────────────────
        registry = new ContributionRegistry(admin, feed, 1 hours);
        router = new StrategyRouter(admin);
        receiver = new CLVAPReceiver(admin, IContributionRegistry(address(registry)), IStrategyRouter(address(router)), address(teleporter));
        burnEx = new BurnExecutor(address(router), admin);
        stakeEx = new StakeExecutor(address(router), admin, ILiquidStaking(address(staking)));
        lockEx = new TimelockExecutor(address(router), admin, protocolTreasury);
        treasuryEx = new TreasuryExecutor(address(router), admin, protocolTreasury);

        vm.startPrank(admin);
        router.setExecutors(burnEx, stakeEx, lockEx, treasuryEx);
        router.grantRole(router.CALLER_ROLE(), address(receiver));
        registry.grantRole(registry.WRITER_ROLE(), address(receiver));
        receiver.setTokenHome(address(home), true);
        vm.stopPrank();

        // ── Helix L1 ──────────────────────────────────────────────────────────
        avax = new MockAvaxTokenRemote(HELIX);
        wgas = new MockWrappedNative();
        usdc = new MockERC20("USD Coin", "USDC", 6);
        dex = new MockUniswapV2Router();
        dex.setRate(address(wgas), address(avax), 0.02e18); // 1 GAS = 0.02 AVAX
        dex.setRate(address(usdc), address(avax), uint256(1e18) * 1e12 / 35); // 1 USDC = 1/35 AVAX
        avax.mint(address(dex), 1_000_000 ether);
        adapter = new UniswapV2Adapter(IUniswapV2Router(address(dex)));

        module = _deployModule(avax, 1_000, Allocation.Split(10_000, 0, 0, 0), 0);
        teleporter.setChainOf(address(module), HELIX);

        vm.startPrank(admin);
        module.grantRole(module.KEEPER_ROLE(), keeper);
        module.setAdapter(address(adapter), true);
        registry.registerL1(HELIX, address(module), address(avax), "Helix");
        vm.stopPrank();

        avax.mint(solver, 1_000_000 ether);
        vm.label(BLACKHOLE, "BLACKHOLE");
    }

    function _deployModule(MockAvaxTokenRemote avax_, uint16 rateBps, Allocation.Split memory split, uint8 tier)
        internal
        returns (AccrualModule m)
    {
        m = new AccrualModule(
            AccrualModule.Wiring({
                avax: address(avax_),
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
            rateBps,
            split,
            tier,
            AccrualModule.BridgeParams({
                receiver: address(receiver),
                fallbackRecipient: protocolTreasury,
                requiredGasLimit: 2_500_000,
                recipientGasLimit: 2_000_000,
                flushThreshold: 50 ether,
                maxFlushInterval: 1 days,
                relayerFee: 0
            })
        );
    }

    // ── helpers ──────────────────────────────────────────────────────────────

    /// @dev Deposit USDC revenue, convert the accrued share to AVAX via the DEX, return AVAX out.
    function _accrueAndConvert(uint256 usdcRevenue) internal returns (uint256 avaxOut) {
        usdc.mint(address(this), usdcRevenue);
        usdc.approve(address(module), usdcRevenue);
        module.deposit(address(usdc), usdcRevenue);
        uint256 amountIn = module.accrued(address(usdc));
        address[] memory path = new address[](2);
        path[0] = address(usdc);
        path[1] = address(avax);
        vm.prank(keeper);
        avaxOut = module.convert(address(usdc), amountIn, address(adapter), 0, clock, abi.encode(path, clock));
    }

    /// @dev Flush the module and relay the resulting ICTT message to the C-Chain.
    function _flushAndRelay() internal returns (uint256 amount, bool delivered) {
        (, amount) = module.flush();
        delivered = avax.relay(avax.queued() - 1);
    }
}
