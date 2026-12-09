// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ExecutorBase} from "./ExecutorBase.sol";
import {ILiquidStaking} from "../../interfaces/IExternal.sol";

/// @title StakeExecutor
/// @notice Converts AVAX into protocol-owned liquid-staked AVAX. Shares are held by this
///         contract with no withdrawal path: stake is permanently protocol-owned security.
/// @dev If the staking protocol rejects deposits (paused, capped), the AVAX is held as
///      `pendingStake` instead of reverting the whole contribution; anyone can retry later.
contract StakeExecutor is ExecutorBase {
    ILiquidStaking public immutable staking;

    mapping(bytes32 sourceChainId => uint256) public sharesFrom;
    uint256 public totalShares;
    /// @notice AVAX committed to staking but not yet accepted by the staking protocol.
    uint256 public pendingStake;
    /// @notice Deferred AVAX per source L1, so shares stay attributed when it is staked later.
    mapping(bytes32 sourceChainId => uint256) public pendingStakeFrom;

    event Staked(bytes32 indexed sourceChainId, uint256 amount, uint256 shares);
    event StakeDeferred(bytes32 indexed sourceChainId, uint256 amount);
    event PendingStaked(bytes32 indexed sourceChainId, uint256 amount, uint256 shares);

    error NothingPending();

    constructor(address router_, address admin, ILiquidStaking staking_) ExecutorBase(router_, admin) {
        if (address(staking_) == address(0)) revert ZeroAddress();
        staking = staking_;
    }

    function _execute(bytes32 sourceChainId, uint8) internal override {
        try staking.submit{value: msg.value}() returns (uint256 shares) {
            sharesFrom[sourceChainId] += shares;
            totalShares += shares;
            emit Staked(sourceChainId, msg.value, shares);
        } catch {
            pendingStake += msg.value;
            pendingStakeFrom[sourceChainId] += msg.value;
            emit StakeDeferred(sourceChainId, msg.value);
        }
    }

    /// @notice Permissionless: stake one L1's AVAX that was deferred while staking was unavailable.
    function stakePending(bytes32 sourceChainId) external returns (uint256 shares) {
        uint256 amount = pendingStakeFrom[sourceChainId];
        if (amount == 0) revert NothingPending();
        pendingStakeFrom[sourceChainId] = 0;
        pendingStake -= amount;
        shares = staking.submit{value: amount}();
        sharesFrom[sourceChainId] += shares;
        totalShares += shares;
        emit PendingStaked(sourceChainId, amount, shares);
    }
}
