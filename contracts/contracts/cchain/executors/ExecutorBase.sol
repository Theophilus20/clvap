// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {AccessControlDefaultAdminRules} from "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {ProtocolConstants} from "../../libraries/ProtocolConstants.sol";
import {IStrategyExecutor} from "../../interfaces/ICLVAP.sol";

/// @notice Shared plumbing: only the Strategy Router may push AVAX into an executor.
abstract contract ExecutorBase is IStrategyExecutor, AccessControlDefaultAdminRules {
    address public immutable router;

    /// @notice AVAX received per source L1.
    mapping(bytes32 sourceChainId => uint256) public receivedFrom;
    uint256 public totalReceived;

    error OnlyRouter();
    error TransferFailed();
    error ZeroAddress();

    constructor(address router_, address admin) AccessControlDefaultAdminRules(ProtocolConstants.ADMIN_TRANSFER_DELAY, admin) {
        if (router_ == address(0)) revert ZeroAddress();
        router = router_;
    }

    function execute(bytes32 sourceChainId, uint8 param) external payable {
        if (msg.sender != router) revert OnlyRouter();
        receivedFrom[sourceChainId] += msg.value;
        totalReceived += msg.value;
        _execute(sourceChainId, param);
    }

    function _execute(bytes32 sourceChainId, uint8 param) internal virtual;

    function _send(address to, uint256 amount) internal {
        (bool ok,) = to.call{value: amount}("");
        if (!ok) revert TransferFailed();
    }
}
