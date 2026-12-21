// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {ProtocolConstants} from "../libraries/ProtocolConstants.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {Allocation} from "../libraries/Allocation.sol";
import {AccrualCodec} from "../libraries/AccrualCodec.sol";
import {IConversionAdapter} from "../interfaces/ICLVAP.sol";
import {IWrappedNative} from "../interfaces/IExternal.sol";
import {ITeleporterMessenger, TeleporterMessageInput, TeleporterFeeInfo} from "../interfaces/ITeleporter.sol";
import {IERC20TokenTransferrer, SendAndCallInput} from "../interfaces/IICTT.sol";

/// @title CLVAP Accrual Module
/// @notice Deployed on a sovereign Avalanche L1. Captures a governance-set share of the L1's
///         revenue, converts it to AVAX (the L1's ICTT remote representation of C-Chain AVAX),
///         and ships it to the C-Chain CLVAP Receiver in a single value-bearing ICTT message.
///
///         Revenue flow:
///           revenue (native fees via RewardManager, ERC20 app revenue, MEV share)
///             → split: `rateBps` accrues to CLVAP, the remainder forwards to `revenueRecipient`
///             → conversion (allow-listed DEX adapter or permissionless Dutch-auction intents)
///             → flush (threshold / interval) → ICTT sendAndCall → C-Chain
///
/// @dev Design notes
///      - The C-Chain credits `msg.value` delivered by the token home, so contribution amounts
///        are never self-reported. `conversionDigest` is an audit commitment: a hash chain over
///        every conversion, replayable from this contract's events.
///      - Rate / strategy changes are time-locked and announced to the C-Chain via Teleporter so
///        the registry's rate log is authenticated by ICM rather than by an off-chain indexer.
///      - Global rate bounds are immutable: L1 governance can tune within them, never outside.
contract AccrualModule is AccessControlDefaultAdminRules, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    // ─────────────────────────────────────────────────────────────────────────────
    // Roles
    // ─────────────────────────────────────────────────────────────────────────────

    /// @notice Executes conversions via adapters and opens auctions. Cannot move funds elsewhere.
    bytes32 public constant KEEPER_ROLE = keccak256("KEEPER_ROLE");
    /// @notice Can pause conversions / flushes in an emergency. Cannot unpause or move funds.
    bytes32 public constant GUARDIAN_ROLE = keccak256("GUARDIAN_ROLE");

    // ─────────────────────────────────────────────────────────────────────────────
    // Immutable wiring
    // ─────────────────────────────────────────────────────────────────────────────

    /// @notice ICTT ERC20TokenRemote on this L1 representing C-Chain AVAX. Also the transferrer.
    IERC20 public immutable avax;
    /// @notice Wrapped native gas token of this L1.
    IWrappedNative public immutable wrappedNative;
    ITeleporterMessenger public immutable teleporter;
    bytes32 public immutable cChainBlockchainId;
    /// @notice NativeTokenHome for AVAX on the C-Chain (the ICTT counterpart of `avax`).
    address public immutable cChainTokenHome;

    uint16 public immutable minRateBps;
    uint16 public immutable maxRateBps;
    uint40 public immutable configDelay;

    uint16 public constant MAX_BPS = 10_000;
    uint40 public constant MIN_CONFIG_DELAY = 7 days;

    // ─────────────────────────────────────────────────────────────────────────────
    // Packed configuration (single slot: 16 + 64 + 8 + 40 + 64 = 192 bits)
    // ─────────────────────────────────────────────────────────────────────────────

    struct Config {
        uint16 rateBps;
        uint64 split; // packed Allocation.Split
        uint8 lockTier;
        uint40 lastFlush;
        uint64 nonce; // shared nonce space for contribution + config messages
    }

    struct PendingConfig {
        uint16 rateBps;
        uint64 split;
        uint8 lockTier;
        uint40 eta;
        bool exists;
    }

    struct BridgeParams {
        address receiver; // CLVAP Receiver on the C-Chain
        address fallbackRecipient; // receives AVAX on the C-Chain if the receiver call fails
        uint64 requiredGasLimit; // ICM execution gas on the C-Chain token home
        uint64 recipientGasLimit; // gas forwarded to receiver.receiveTokens
        uint128 flushThreshold; // min AVAX to flush on demand
        uint40 maxFlushInterval; // flush allowed below threshold once this elapsed
        uint128 relayerFee; // AVAX paid to the ICM relayer per flush (ICTT primaryFee), deducted from the flush
    }

    struct Auction {
        address tokenIn;
        uint40 start;
        uint40 end;
        uint128 amountInitial;
        uint128 amountRemaining;
        uint128 startOut; // AVAX for the full initial amount at `start`
        uint128 endOut; // AVAX floor for the full initial amount at `end`
    }

    Config public config;
    PendingConfig public pendingConfig;
    BridgeParams public bridge;

    address public revenueRecipient;

    /// @notice Tokens accrued to CLVAP and awaiting conversion (or, for `avax`, awaiting flush).
    mapping(address token => uint256) public accrued;
    /// @notice Tokens escrowed in open auctions.
    mapping(address token => uint256) public escrowed;
    /// @notice Gross revenue processed per token (accrued + forwarded).
    mapping(address token => uint256) public revenueProcessed;
    mapping(address adapter => bool) public approvedAdapters;
    mapping(uint256 id => Auction) public auctions;
    uint256 public nextAuctionId;

    bytes32 public conversionDigest;
    uint32 public conversionsSinceFlush;

    uint256 public totalAvaxConverted;
    uint256 public totalAvaxBridged;
    uint256 public totalRelayerFees;

    // ─────────────────────────────────────────────────────────────────────────────
    // Events
    // ─────────────────────────────────────────────────────────────────────────────

    event RevenueProcessed(address indexed token, uint256 gross, uint256 accruedAmount, uint256 forwarded);
    event ConfigProposed(uint16 rateBps, uint64 split, uint8 lockTier, uint40 eta);
    event ConfigExecuted(uint64 indexed nonce, uint16 rateBps, uint64 split, uint8 lockTier, bytes32 strategy);
    event ConfigCancelled();
    event ConfigAnnounced(uint64 indexed nonce, bytes32 teleporterMessageId);
    event Converted(
        address indexed tokenIn,
        uint256 amountIn,
        uint256 avaxOut,
        address indexed venue,
        bytes32 digest,
        uint32 index
    );
    event AuctionOpened(
        uint256 indexed id, address indexed tokenIn, uint256 amountIn, uint256 startOut, uint256 endOut, uint40 end
    );
    event AuctionFilled(uint256 indexed id, address indexed solver, uint256 amountIn, uint256 avaxPaid);
    event AuctionClosed(uint256 indexed id, uint256 returned);
    event Flushed(uint64 indexed nonce, uint256 amount, bytes32 strategy, uint32 conversions, bytes32 digest);
    event AdapterSet(address indexed adapter, bool approved);
    event BridgeParamsSet(BridgeParams params);
    event RevenueRecipientSet(address indexed recipient);

    // ─────────────────────────────────────────────────────────────────────────────
    // Errors
    // ─────────────────────────────────────────────────────────────────────────────

    error RateOutOfBounds(uint16 rate, uint16 min, uint16 max);
    error NoPendingConfig();
    error ConfigNotReady(uint40 eta);
    error AdapterNotApproved(address adapter);
    error DeadlineExpired();
    error InsufficientOutput(uint256 out, uint256 minOut);
    error InsufficientAccrued(address token, uint256 requested, uint256 available);
    error InvalidAuction();
    error AuctionNotActive(uint256 id);
    error NothingToFlush();
    error FlushNotDue(uint256 pending, uint256 threshold, uint40 nextAt);
    error ZeroAddress();
    error InvalidDelay();
    error AvaxIsNotConvertible();
    error FeeExceedsFlush(uint256 fee, uint256 pending);
    error InvalidGasLimits(uint64 requiredGasLimit, uint64 recipientGasLimit);

    // ─────────────────────────────────────────────────────────────────────────────
    // Construction
    // ─────────────────────────────────────────────────────────────────────────────

    struct Wiring {
        address avax;
        address wrappedNative;
        address teleporter;
        bytes32 cChainBlockchainId;
        address cChainTokenHome;
        uint16 minRateBps;
        uint16 maxRateBps;
        uint40 configDelay;
    }

    constructor(
        Wiring memory w,
        address admin,
        address revenueRecipient_,
        uint16 rateBps,
        Allocation.Split memory split,
        uint8 lockTier,
        BridgeParams memory bridge_
    ) AccessControlDefaultAdminRules(ProtocolConstants.ADMIN_TRANSFER_DELAY, admin) {
        if (
            w.avax == address(0) || w.wrappedNative == address(0) || w.teleporter == address(0)
                || w.cChainTokenHome == address(0) || admin == address(0) || revenueRecipient_ == address(0)
        ) revert ZeroAddress();
        if (w.configDelay < MIN_CONFIG_DELAY) revert InvalidDelay();
        if (w.minRateBps > w.maxRateBps || w.maxRateBps > MAX_BPS) revert RateOutOfBounds(0, w.minRateBps, w.maxRateBps);

        avax = IERC20(w.avax);
        wrappedNative = IWrappedNative(w.wrappedNative);
        teleporter = ITeleporterMessenger(w.teleporter);
        cChainBlockchainId = w.cChainBlockchainId;
        cChainTokenHome = w.cChainTokenHome;
        minRateBps = w.minRateBps;
        maxRateBps = w.maxRateBps;
        configDelay = w.configDelay;

        _checkRate(rateBps);
        Allocation.validate(split, lockTier);

        config = Config({
            rateBps: rateBps,
            split: Allocation.pack(split),
            lockTier: lockTier,
            lastFlush: uint40(block.timestamp),
            nonce: 0
        });
        revenueRecipient = revenueRecipient_;
        _setBridge(bridge_);

        _grantRole(GUARDIAN_ROLE, admin);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Revenue inflow (push + pull)
    // ─────────────────────────────────────────────────────────────────────────────

    /// @notice Native gas fees can land here without a call (Subnet-EVM RewardManager sets the
    ///         fee recipient to this contract). `harvestNative` accounts for them.
    receive() external payable {}

    /// @notice Push model: deposit ERC20 revenue.
    function deposit(address token, uint256 amount) external nonReentrant {
        uint256 beforeBal = IERC20(token).balanceOf(address(this));
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        _process(token, IERC20(token).balanceOf(address(this)) - beforeBal); // fee-on-transfer safe
    }

    /// @notice Push model: deposit native revenue.
    function depositNative() external payable nonReentrant {
        wrappedNative.deposit{value: msg.value}();
        _process(address(wrappedNative), msg.value);
    }

    /// @notice Pull model: wrap and account every unaccounted native balance (e.g. block fees).
    function harvestNative() external nonReentrant returns (uint256 amount) {
        amount = address(this).balance;
        if (amount == 0) return 0;
        wrappedNative.deposit{value: amount}();
        _process(address(wrappedNative), amount);
    }

    /// @notice Pull model: account ERC20 revenue transferred directly to this contract.
    function sync(address token) external nonReentrant returns (uint256 delta) {
        delta = IERC20(token).balanceOf(address(this)) - accrued[token] - escrowed[token];
        if (delta != 0) _process(token, delta);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Configuration (time-locked, ICM-announced)
    // ─────────────────────────────────────────────────────────────────────────────

    function proposeConfig(uint16 rateBps, Allocation.Split calldata split, uint8 lockTier)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        _checkRate(rateBps);
        Allocation.validate(split, lockTier);
        uint40 eta = uint40(block.timestamp) + configDelay;
        pendingConfig = PendingConfig(rateBps, Allocation.pack(split), lockTier, eta, true);
        emit ConfigProposed(rateBps, Allocation.pack(split), lockTier, eta);
    }

    function cancelConfig() external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (!pendingConfig.exists) revert NoPendingConfig();
        delete pendingConfig;
        emit ConfigCancelled();
    }

    /// @notice Anyone may execute a matured config change; it is then announced to the C-Chain.
    function executeConfig() external nonReentrant {
        PendingConfig memory p = pendingConfig;
        if (!p.exists) revert NoPendingConfig();
        if (block.timestamp < p.eta) revert ConfigNotReady(p.eta);
        delete pendingConfig;

        Config memory c = config;
        c.rateBps = p.rateBps;
        c.split = p.split;
        c.lockTier = p.lockTier;
        config = c;

        emit ConfigExecuted(c.nonce, p.rateBps, p.split, p.lockTier, Allocation.label(Allocation.unpack(p.split)));
        _announce();
    }

    /// @notice Re-announce the live config to the C-Chain (e.g. right after registration).
    function announceConfig() external onlyRole(DEFAULT_ADMIN_ROLE) nonReentrant {
        _announce();
    }

    function setAdapter(address adapter, bool approved) external onlyRole(DEFAULT_ADMIN_ROLE) {
        approvedAdapters[adapter] = approved;
        emit AdapterSet(adapter, approved);
    }

    function setBridgeParams(BridgeParams calldata params) external onlyRole(DEFAULT_ADMIN_ROLE) {
        _setBridge(params);
    }

    function setRevenueRecipient(address recipient) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (recipient == address(0)) revert ZeroAddress();
        revenueRecipient = recipient;
        emit RevenueRecipientSet(recipient);
    }

    function pause() external onlyRole(GUARDIAN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Conversion engine — path 1: allow-listed DEX adapter
    // ─────────────────────────────────────────────────────────────────────────────

    // Triaged (docs/audits/2026-12-internal-review.md): keeper-only, approved adapters, nonReentrant;
    // output is measured by our own balance delta on purpose, so the adapter's return value is unused.
    // slither-disable-start reentrancy-balance,reentrancy-no-eth,unused-return
    function convert(
        address tokenIn,
        uint256 amountIn,
        address adapter,
        uint256 minAvaxOut,
        uint256 deadline,
        bytes calldata data
    ) external onlyRole(KEEPER_ROLE) whenNotPaused nonReentrant returns (uint256 avaxOut) {
        if (block.timestamp > deadline) revert DeadlineExpired();
        if (!approvedAdapters[adapter]) revert AdapterNotApproved(adapter);
        _debitAccrued(tokenIn, amountIn);

        uint256 beforeBal = avax.balanceOf(address(this));
        IERC20(tokenIn).safeTransfer(adapter, amountIn);
        // The adapter's return value is deliberately ignored: output is measured by our own balance delta.
        IConversionAdapter(adapter).convert(tokenIn, amountIn, address(avax), minAvaxOut, address(this), data);
        avaxOut = avax.balanceOf(address(this)) - beforeBal;
        if (avaxOut < minAvaxOut) revert InsufficientOutput(avaxOut, minAvaxOut);

        _creditConversion(tokenIn, amountIn, avaxOut, adapter);
    }
    // slither-disable-end reentrancy-balance,reentrancy-no-eth,unused-return

    // ─────────────────────────────────────────────────────────────────────────────
    // Conversion engine — path 2: Dutch-auction intents (solver competition)
    // ─────────────────────────────────────────────────────────────────────────────

    /// @notice Escrow `amountIn` and let any solver buy it for AVAX at a linearly decaying price.
    ///         Competitive solvers fill as soon as the price crosses their best execution, which
    ///         pushes surplus back to the protocol instead of to sandwichers.
    function openAuction(address tokenIn, uint128 amountIn, uint128 startOut, uint128 endOut, uint40 duration)
        external
        onlyRole(KEEPER_ROLE)
        whenNotPaused
        returns (uint256 id)
    {
        if (amountIn == 0 || duration == 0 || endOut == 0 || endOut > startOut) revert InvalidAuction();
        _debitAccrued(tokenIn, amountIn);
        escrowed[tokenIn] += amountIn;

        id = nextAuctionId++;
        uint40 end = uint40(block.timestamp) + duration;
        auctions[id] = Auction({
            tokenIn: tokenIn,
            start: uint40(block.timestamp),
            end: end,
            amountInitial: amountIn,
            amountRemaining: amountIn,
            startOut: startOut,
            endOut: endOut
        });
        emit AuctionOpened(id, tokenIn, amountIn, startOut, endOut, end);
    }

    /// @notice Current AVAX owed for `amountIn` of auction `id` (rounded up in the protocol's favour).
    function quoteFill(uint256 id, uint256 amountIn) public view returns (uint256 owed) {
        Auction memory a = auctions[id];
        uint256 totalOut = currentAuctionPrice(id);
        owed = Math.mulDiv(amountIn, totalOut, a.amountInitial, Math.Rounding.Ceil);
    }

    /// @notice AVAX price for the full initial lot at the current timestamp.
    function currentAuctionPrice(uint256 id) public view returns (uint256) {
        Auction memory a = auctions[id];
        if (block.timestamp >= a.end) return a.endOut;
        if (block.timestamp <= a.start) return a.startOut;
        uint256 elapsed = block.timestamp - a.start;
        uint256 span = a.end - a.start;
        return a.startOut - Math.mulDiv(a.startOut - a.endOut, elapsed, span);
    }

    /// @notice Fill (fully or partially) an open auction. Solver pays AVAX, receives `tokenIn`.
    function fill(uint256 id, uint128 amountIn, uint256 maxAvaxIn)
        external
        whenNotPaused
        nonReentrant
        returns (uint256 owed)
    {
        Auction storage a = auctions[id];
        if (a.amountRemaining == 0 || block.timestamp > a.end) revert AuctionNotActive(id);
        if (amountIn == 0 || amountIn > a.amountRemaining) revert InvalidAuction();

        owed = quoteFill(id, amountIn);
        if (owed > maxAvaxIn) revert InsufficientOutput(maxAvaxIn, owed);

        a.amountRemaining -= amountIn;
        escrowed[a.tokenIn] -= amountIn;

        uint256 beforeBal = avax.balanceOf(address(this));
        avax.safeTransferFrom(msg.sender, address(this), owed);
        uint256 received = avax.balanceOf(address(this)) - beforeBal;
        if (received < owed) revert InsufficientOutput(received, owed);

        IERC20(a.tokenIn).safeTransfer(msg.sender, amountIn);

        _creditConversion(a.tokenIn, amountIn, received, msg.sender);
        emit AuctionFilled(id, msg.sender, amountIn, received);
    }

    /// @notice Close an auction and return unfilled escrow to the accrual balance.
    ///         Keepers may close early; anyone may close once it has expired.
    function closeAuction(uint256 id) external nonReentrant {
        Auction storage a = auctions[id];
        if (a.amountRemaining == 0) revert AuctionNotActive(id);
        if (block.timestamp <= a.end) _checkRole(KEEPER_ROLE);
        uint256 remaining = a.amountRemaining;
        a.amountRemaining = 0;
        escrowed[a.tokenIn] -= remaining;
        accrued[a.tokenIn] += remaining;
        emit AuctionClosed(id, remaining);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Flush to the C-Chain (ICTT sendAndCall: value + payload in one authenticated message)
    // ─────────────────────────────────────────────────────────────────────────────

    function flushDue() public view returns (bool due, uint256 pending) {
        pending = accrued[address(avax)];
        if (pending == 0) return (false, 0);
        BridgeParams memory b = bridge;
        // Interval-triggered flushes must be worth relaying: the relayer fee may take at most 10%.
        // (Prevents griefing by forcing flushes when only dust above the fee has accrued.)
        bool intervalElapsed = block.timestamp >= uint256(config.lastFlush) + b.maxFlushInterval;
        due = pending >= b.flushThreshold || (intervalElapsed && pending >= uint256(b.relayerFee) * 10);
    }

    /// @notice Permissionless: anyone can push accrued AVAX to the C-Chain once a trigger is met.
    function flush() external whenNotPaused nonReentrant returns (uint64 nonce, uint256 amount) {
        (bool due, uint256 pending) = flushDue();
        if (pending == 0) revert NothingToFlush();
        if (!due) {
            revert FlushNotDue(pending, bridge.flushThreshold, config.lastFlush + bridge.maxFlushInterval);
        }

        Config memory c = config;
        BridgeParams memory b = bridge;
        nonce = ++c.nonce;
        c.lastFlush = uint40(block.timestamp);
        config = c;

        uint256 fee = b.relayerFee;
        if (fee >= pending) revert FeeExceedsFlush(fee, pending);
        amount = pending - fee;
        accrued[address(avax)] = 0;
        totalAvaxBridged += amount;
        totalRelayerFees += fee;

        uint32 conversions = conversionsSinceFlush;
        bytes32 digest = conversionDigest;
        conversionsSinceFlush = 0;

        bytes memory payload = AccrualCodec.encodeContribution(
            AccrualCodec.Contribution({
                nonce: nonce,
                timestamp: uint64(block.timestamp),
                split: c.split,
                lockTier: c.lockTier,
                conversions: conversions,
                conversionDigest: digest
            })
        );

        avax.forceApprove(address(avax), pending);
        IERC20TokenTransferrer(address(avax)).sendAndCall(
            SendAndCallInput({
                destinationBlockchainID: cChainBlockchainId,
                destinationTokenTransferrerAddress: cChainTokenHome,
                recipientContract: b.receiver,
                recipientPayload: payload,
                requiredGasLimit: b.requiredGasLimit,
                recipientGasLimit: b.recipientGasLimit,
                multiHopFallback: address(0),
                fallbackRecipient: b.fallbackRecipient,
                primaryFeeTokenAddress: address(avax),
                primaryFee: fee,
                secondaryFee: 0
            }),
            amount
        );

        emit Flushed(nonce, amount, Allocation.label(Allocation.unpack(c.split)), conversions, digest);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Views
    // ─────────────────────────────────────────────────────────────────────────────

    function accrualRate() external view returns (uint16) {
        return config.rateBps;
    }

    function currentSplit() external view returns (Allocation.Split memory) {
        return Allocation.unpack(config.split);
    }

    function currentStrategy() external view returns (bytes32) {
        return Allocation.label(Allocation.unpack(config.split));
    }

    function pendingAvax() external view returns (uint256) {
        return accrued[address(avax)];
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Internal
    // ─────────────────────────────────────────────────────────────────────────────

    function _process(address token, uint256 gross) internal {
        if (gross == 0) return;
        uint256 toAccrue = Math.mulDiv(gross, config.rateBps, MAX_BPS);
        uint256 forwarded = gross - toAccrue;
        accrued[token] += toAccrue;
        revenueProcessed[token] += gross;
        if (forwarded != 0) IERC20(token).safeTransfer(revenueRecipient, forwarded);
        emit RevenueProcessed(token, gross, toAccrue, forwarded);
    }

    function _debitAccrued(address token, uint256 amount) internal {
        if (token == address(avax)) revert AvaxIsNotConvertible();
        uint256 available = accrued[token];
        if (amount > available) revert InsufficientAccrued(token, amount, available);
        accrued[token] = available - amount;
    }

    /// @dev Extends the conversion hash chain:
    ///      digest_n = keccak256(digest_{n-1}, chainid, tokenIn, amountIn, avaxOut, venue, block.number)
    function _creditConversion(address tokenIn, uint256 amountIn, uint256 avaxOut, address venue) internal {
        accrued[address(avax)] += avaxOut;
        totalAvaxConverted += avaxOut;
        bytes32 digest =
            keccak256(abi.encode(conversionDigest, block.chainid, tokenIn, amountIn, avaxOut, venue, block.number));
        conversionDigest = digest;
        uint32 index = ++conversionsSinceFlush;
        emit Converted(tokenIn, amountIn, avaxOut, venue, digest, index);
    }

    function _announce() internal {
        Config memory c = config;
        uint64 nonce = ++c.nonce;
        config.nonce = nonce;
        bytes memory message = AccrualCodec.encodeConfig(
            AccrualCodec.Config({
                nonce: nonce,
                rateBps: c.rateBps,
                split: c.split,
                lockTier: c.lockTier,
                effectiveAt: uint64(block.timestamp)
            })
        );
        bytes32 id = teleporter.sendCrossChainMessage(
            TeleporterMessageInput({
                destinationBlockchainID: cChainBlockchainId,
                destinationAddress: bridge.receiver,
                feeInfo: TeleporterFeeInfo(address(0), 0),
                requiredGasLimit: 250_000,
                allowedRelayerAddresses: new address[](0),
                message: message
            })
        );
        emit ConfigAnnounced(nonce, id);
    }

    function _setBridge(BridgeParams memory b) internal {
        if (b.receiver == address(0) || b.fallbackRecipient == address(0)) revert ZeroAddress();
        // ICTT's TokenRemote rejects a sendAndCall unless 0 < recipientGasLimit < requiredGasLimit: the
        // receiver call runs inside the message's gas budget. Reject such params here, at configuration time,
        // instead of letting every flush revert later (CLV-17).
        if (b.recipientGasLimit == 0 || b.recipientGasLimit >= b.requiredGasLimit) {
            revert InvalidGasLimits(b.requiredGasLimit, b.recipientGasLimit);
        }
        bridge = b;
        emit BridgeParamsSet(b);
    }

    function _checkRate(uint16 rateBps) internal view {
        if (rateBps < minRateBps || rateBps > maxRateBps) revert RateOutOfBounds(rateBps, minRateBps, maxRateBps);
    }
}
