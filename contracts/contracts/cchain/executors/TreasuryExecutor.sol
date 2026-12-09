// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ExecutorBase} from "./ExecutorBase.sol";

/// @title TreasuryExecutor
/// @notice Forwards AVAX to the governed ecosystem treasury (e.g. a TimelockController-owned
///         Safe with spending rules), tagged by source L1 for accountability.
contract TreasuryExecutor is ExecutorBase {
    address public treasury;

    event Forwarded(bytes32 indexed sourceChainId, address treasury, uint256 amount);
    event TreasurySet(address indexed treasury);

    constructor(address router_, address admin, address treasury_) ExecutorBase(router_, admin) {
        if (treasury_ == address(0)) revert ZeroAddress();
        treasury = treasury_;
        emit TreasurySet(treasury_);
    }

    function _execute(bytes32 sourceChainId, uint8) internal override {
        _send(treasury, msg.value);
        emit Forwarded(sourceChainId, treasury, msg.value);
    }

    function setTreasury(address t) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (t == address(0)) revert ZeroAddress();
        treasury = t;
        emit TreasurySet(t);
    }
}
