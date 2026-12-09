// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ExecutorBase} from "./ExecutorBase.sol";
import {Allocation} from "../../libraries/Allocation.sol";

/// @title TimelockExecutor
/// @notice Locks AVAX for 1y / 2y / 4y per contribution. Matured positions are released
///         (permissionlessly) to the governed beneficiary.
contract TimelockExecutor is ExecutorBase {
    struct Lock {
        bytes32 sourceChainId;
        uint128 amount;
        uint40 unlockAt;
        bool released;
    }

    Lock[] public locks;
    address public beneficiary;
    uint256 public totalLocked; // currently locked (excludes released)

    event Locked(uint256 indexed id, bytes32 indexed sourceChainId, uint256 amount, uint40 unlockAt);
    event Released(uint256 indexed id, address beneficiary, uint256 amount);
    event BeneficiarySet(address indexed beneficiary);

    error NotMatured(uint40 unlockAt);
    error AlreadyReleased();

    constructor(address router_, address admin, address beneficiary_) ExecutorBase(router_, admin) {
        if (beneficiary_ == address(0)) revert ZeroAddress();
        beneficiary = beneficiary_;
        emit BeneficiarySet(beneficiary_);
    }

    function _execute(bytes32 sourceChainId, uint8 tier) internal override {
        uint40 unlockAt = uint40(block.timestamp) + Allocation.lockDuration(tier);
        locks.push(Lock(sourceChainId, uint128(msg.value), unlockAt, false));
        totalLocked += msg.value;
        emit Locked(locks.length - 1, sourceChainId, msg.value, unlockAt);
    }

    function release(uint256 id) external {
        Lock storage l = locks[id];
        if (l.released) revert AlreadyReleased();
        if (block.timestamp < l.unlockAt) revert NotMatured(l.unlockAt);
        l.released = true;
        totalLocked -= l.amount;
        _send(beneficiary, l.amount);
        emit Released(id, beneficiary, l.amount);
    }

    function lockCount() external view returns (uint256) {
        return locks.length;
    }

    function setBeneficiary(address b) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (b == address(0)) revert ZeroAddress();
        beneficiary = b;
        emit BeneficiarySet(b);
    }
}
