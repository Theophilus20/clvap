// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";

/// @title CLVAP Timelock
/// @notice Holds DEFAULT_ADMIN_ROLE of every CLVAP contract. Proposals come from the CLVAP multisig
///         and execute only after `minDelay`, giving the ecosystem time to react to any change.
contract CLVAPTimelock is TimelockController {
    constructor(uint256 minDelay, address[] memory proposers, address[] memory executors)
        TimelockController(minDelay, proposers, executors, address(0))
    {}
}
