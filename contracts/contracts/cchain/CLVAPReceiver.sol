// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {ProtocolConstants} from "../libraries/ProtocolConstants.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

import {Allocation} from "../libraries/Allocation.sol";
import {AccrualCodec} from "../libraries/AccrualCodec.sol";
import {IContributionRegistry, IStrategyRouter} from "../interfaces/ICLVAP.sol";
import {INativeSendAndCallReceiver} from "../interfaces/IICTT.sol";
import {ITeleporterReceiver} from "../interfaces/ITeleporter.sol";

/// @title CLVAP Receiver (C-Chain)
/// @notice Entry point for every cross-L1 contribution.
///
///         CONTRIBUTION path (ICTT `sendAndCall`, value-bearing):
///           NativeTokenHome ──receiveTokens{value}──▶ Receiver ──▶ StrategyRouter ──▶ executors
///                                                             └──▶ ContributionRegistry
///
///         CONFIG path (Teleporter message): TeleporterMessenger ──▶ Receiver ──▶ Registry rate log
///
/// @dev Authentication is layered, all from native Avalanche primitives:
///      1. msg.sender is a governance-trusted ICTT token home / the Teleporter messenger;
///      2. sourceBlockchainID is a registered, active L1 (BLS-signed by that L1's validators via ICM);
///      3. originSenderAddress is that L1's registered Accrual Module;
///      4. originTokenTransferrerAddress is that L1's registered AVAX remote.
///      Any failure reverts, which makes ICTT deliver the AVAX to the flush's fallback recipient
///      (the protocol treasury) instead of crediting it, so value is never lost or mis-credited.
contract CLVAPReceiver is INativeSendAndCallReceiver, ITeleporterReceiver, AccessControlDefaultAdminRules, Pausable, ReentrancyGuard {
    bytes32 public constant GUARDIAN_ROLE = keccak256("GUARDIAN_ROLE");

    IContributionRegistry public immutable registry;
    IStrategyRouter public immutable router;

    address public teleporterMessenger;
    mapping(address tokenHome => bool) public trustedTokenHome;

    event ContributionReceived(
        bytes32 indexed sourceBlockchainId, uint64 indexed nonce, uint256 amount, uint256 usdValue, bytes32 strategy
    );
    event ConfigReceived(bytes32 indexed sourceBlockchainId, uint64 indexed nonce, uint16 rateBps);
    event TokenHomeSet(address indexed tokenHome, bool trusted);
    event TeleporterMessengerSet(address indexed messenger);

    error UntrustedTokenHome(address caller);
    error UnauthorizedMessenger(address caller);
    error InactiveSource(bytes32 sourceBlockchainId);
    error UnauthorizedSender(address origin, address expected);
    error UnauthorizedTransferrer(address origin, address expected);
    error ZeroValue();
    error ZeroAddress();

    constructor(address admin, IContributionRegistry registry_, IStrategyRouter router_, address messenger)
        AccessControlDefaultAdminRules(ProtocolConstants.ADMIN_TRANSFER_DELAY, admin)
    {
        if (messenger == address(0) || address(registry_) == address(0) || address(router_) == address(0)) revert ZeroAddress();
        registry = registry_;
        router = router_;
        teleporterMessenger = messenger;
        _grantRole(GUARDIAN_ROLE, admin);
        emit TeleporterMessengerSet(messenger);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // ICTT: value-bearing contributions
    // ─────────────────────────────────────────────────────────────────────────────

    function receiveTokens(
        bytes32 sourceBlockchainID,
        address originTokenTransferrerAddress,
        address originSenderAddress,
        bytes calldata payload
    ) external payable nonReentrant whenNotPaused {
        if (!trustedTokenHome[msg.sender]) revert UntrustedTokenHome(msg.sender);
        if (msg.value == 0) revert ZeroValue();

        IContributionRegistry.L1Info memory info = registry.l1Info(sourceBlockchainID);
        if (!info.active) revert InactiveSource(sourceBlockchainID);
        if (originSenderAddress != info.accrualModule) revert UnauthorizedSender(originSenderAddress, info.accrualModule);
        if (originTokenTransferrerAddress != info.avaxRemote) {
            revert UnauthorizedTransferrer(originTokenTransferrerAddress, info.avaxRemote);
        }

        AccrualCodec.Contribution memory c = AccrualCodec.decodeContribution(payload);
        Allocation.Split memory split = Allocation.unpack(c.split);
        Allocation.validate(split, c.lockTier);

        IStrategyRouter.Amounts memory amounts = router.execute{value: msg.value}(sourceBlockchainID, c.split, c.lockTier);

        uint256 usd = registry.recordContribution(
            sourceBlockchainID, c.nonce, c.timestamp, c.split, c.lockTier, c.conversions, c.conversionDigest, amounts
        );

        emit ContributionReceived(sourceBlockchainID, c.nonce, msg.value, usd, Allocation.label(split));
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Teleporter: authenticated configuration announcements
    // ─────────────────────────────────────────────────────────────────────────────

    function receiveTeleporterMessage(bytes32 sourceBlockchainID, address originSenderAddress, bytes calldata message)
        external
        nonReentrant
    {
        if (msg.sender != teleporterMessenger) revert UnauthorizedMessenger(msg.sender);
        IContributionRegistry.L1Info memory info = registry.l1Info(sourceBlockchainID);
        if (info.registeredAt == 0) revert InactiveSource(sourceBlockchainID);
        if (originSenderAddress != info.accrualModule) revert UnauthorizedSender(originSenderAddress, info.accrualModule);

        AccrualCodec.Config memory c = AccrualCodec.decodeConfig(message);
        Allocation.validate(Allocation.unpack(c.split), c.lockTier);
        registry.recordConfig(sourceBlockchainID, c.nonce, c.rateBps, c.split, c.lockTier, c.effectiveAt);
        emit ConfigReceived(sourceBlockchainID, c.nonce, c.rateBps);
    }

    // ─────────────────────────────────────────────────────────────────────────────
    // Governance
    // ─────────────────────────────────────────────────────────────────────────────

    function setTokenHome(address tokenHome, bool trusted) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (tokenHome == address(0)) revert ZeroAddress();
        trustedTokenHome[tokenHome] = trusted;
        emit TokenHomeSet(tokenHome, trusted);
    }

    /// @notice Rotate the messenger (Teleporter upgrades are versioned via TeleporterRegistry).
    function setTeleporterMessenger(address messenger) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (messenger == address(0)) revert ZeroAddress();
        teleporterMessenger = messenger;
        emit TeleporterMessengerSet(messenger);
    }

    function pause() external onlyRole(GUARDIAN_ROLE) {
        _pause();
    }

    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }
}
