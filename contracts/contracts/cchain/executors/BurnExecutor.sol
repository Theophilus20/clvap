// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ExecutorBase} from "./ExecutorBase.sol";

/// @notice One-shot contract that moves its entire balance into `sink` via SELFDESTRUCT.
/// @dev SELFDESTRUCT credits the beneficiary *without executing its code*. This matters on the
///      Avalanche C-Chain: the blackhole address holds legacy bytecode that reverts on plain
///      transfers (found by the mainnet-fork rehearsal), so a normal `call{value}` cannot burn.
contract Incinerator {
    constructor(address payable sink) payable {
        selfdestruct(sink);
    }
}

/// @title BurnExecutor
/// @notice Permanently removes AVAX from circulation by moving it to the C-Chain blackhole — the
///         same address that accumulates every burned C-Chain transaction fee.
/// @dev Defence in depth: if the incinerator path ever stops working (e.g. a future EVM upgrade
///      removes SELFDESTRUCT), AVAX is sent to the keyless `0x…dEaD` sink instead of reverting,
///      so contributions keep burning rather than falling back to the treasury.
contract BurnExecutor is ExecutorBase {
    /// @dev coreth `constants.BlackholeAddr`.
    address public constant BLACKHOLE = 0x0100000000000000000000000000000000000000;
    /// @dev Keyless, codeless sink used only if the blackhole path fails.
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;

    event Burned(bytes32 indexed sourceChainId, uint256 amount, address sink);

    constructor(address router_, address admin) ExecutorBase(router_, admin) {}

    function _execute(bytes32 sourceChainId, uint8) internal override {
        address sink = BLACKHOLE;
        if (!_incinerate(msg.value)) {
            sink = DEAD;
            _send(DEAD, msg.value);
        }
        emit Burned(sourceChainId, msg.value, sink);
    }

    /// @return ok true if `amount` reached the blackhole.
    function _incinerate(uint256 amount) internal virtual returns (bool ok) {
        uint256 before = BLACKHOLE.balance;
        try new Incinerator{value: amount}(payable(BLACKHOLE)) {
            ok = BLACKHOLE.balance >= before + amount;
        } catch {
            ok = false;
        }
    }
}
