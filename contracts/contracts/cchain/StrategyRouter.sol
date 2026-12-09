// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {ProtocolConstants} from "../libraries/ProtocolConstants.sol";
import {Allocation} from "../libraries/Allocation.sol";
import {IStrategyExecutor, IStrategyRouter} from "../interfaces/ICLVAP.sol";

/// @title CLVAP Strategy Router
/// @notice Splits each contribution atomically across the four AVAX sinks according to the
///         L1's allocation vector. Rounding dust is assigned to the sink with the largest weight,
///         so `burned + staked + locked + treasury == msg.value` always holds.
contract StrategyRouter is AccessControlDefaultAdminRules, IStrategyRouter {
    bytes32 public constant CALLER_ROLE = keccak256("CALLER_ROLE");

    IStrategyExecutor public burnExecutor;
    IStrategyExecutor public stakeExecutor;
    IStrategyExecutor public lockExecutor;
    IStrategyExecutor public treasuryExecutor;

    event ExecutorsSet(address indexed burn, address indexed stake, address indexed lock, address treasury);
    event Routed(bytes32 indexed sourceChainId, uint256 total, Amounts amounts);

    error ExecutorsNotSet();

    constructor(address admin) AccessControlDefaultAdminRules(ProtocolConstants.ADMIN_TRANSFER_DELAY, admin) {}

    function setExecutors(IStrategyExecutor burn, IStrategyExecutor stake, IStrategyExecutor lock, IStrategyExecutor treasury)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
    {
        if (
            address(burn) == address(0) || address(stake) == address(0) || address(lock) == address(0)
                || address(treasury) == address(0)
        ) revert ExecutorsNotSet();
        burnExecutor = burn;
        stakeExecutor = stake;
        lockExecutor = lock;
        treasuryExecutor = treasury;
        emit ExecutorsSet(address(burn), address(stake), address(lock), address(treasury));
    }

    function execute(bytes32 sourceChainId, uint64 packedSplit, uint8 lockTier)
        external
        payable
        onlyRole(CALLER_ROLE)
        returns (Amounts memory a)
    {
        if (address(burnExecutor) == address(0)) revert ExecutorsNotSet();
        Allocation.Split memory s = Allocation.unpack(packedSplit);
        Allocation.validate(s, lockTier);
        a = split(msg.value, s);

        if (a.burned != 0) burnExecutor.execute{value: a.burned}(sourceChainId, 0);
        if (a.staked != 0) stakeExecutor.execute{value: a.staked}(sourceChainId, 0);
        if (a.locked != 0) lockExecutor.execute{value: a.locked}(sourceChainId, lockTier);
        if (a.treasury != 0) treasuryExecutor.execute{value: a.treasury}(sourceChainId, 0);

        emit Routed(sourceChainId, msg.value, a);
    }

    /// @notice Pure split math, exposed for off-chain simulation and fuzzing.
    function split(uint256 value, Allocation.Split memory s) public pure returns (Amounts memory a) {
        a.burned = value * s.burnBps / Allocation.BPS;
        a.staked = value * s.stakeBps / Allocation.BPS;
        a.locked = value * s.lockBps / Allocation.BPS;
        a.treasury = value * s.treasuryBps / Allocation.BPS;
        uint256 dust = value - a.burned - a.staked - a.locked - a.treasury;
        if (dust == 0) return a;
        // assign dust to the heaviest sink (ties resolve burn > stake > lock > treasury)
        uint16 maxW = s.burnBps;
        uint8 idx = 0; // 0 burn · 1 stake · 2 lock · 3 treasury
        if (s.stakeBps > maxW) (maxW, idx) = (s.stakeBps, 1);
        if (s.lockBps > maxW) (maxW, idx) = (s.lockBps, 2);
        if (s.treasuryBps > maxW) (maxW, idx) = (s.treasuryBps, 3);
        if (idx == 0) a.burned += dust;
        else if (idx == 1) a.staked += dust;
        else if (idx == 2) a.locked += dust;
        else a.treasury += dust;
    }
}
