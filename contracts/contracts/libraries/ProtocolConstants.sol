// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Protocol-wide constants.
library ProtocolConstants {
    /// @dev Delay for two-step DEFAULT_ADMIN_ROLE transfers (OpenZeppelin AccessControlDefaultAdminRules).
    ///      A compromised or mistyped admin hand-off can be cancelled during this window.
    uint48 internal constant ADMIN_TRANSFER_DELAY = 2 days;
}
