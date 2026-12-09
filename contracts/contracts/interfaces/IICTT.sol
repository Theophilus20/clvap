// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

// Minimal vendored subset of Avalanche Interchain Token Transfer (ICTT) interfaces
// (ava-labs/icm-contracts: contracts/ictt/interfaces/ITokenTransferrer.sol,
//  IERC20TokenTransferrer.sol, INativeSendAndCallReceiver.sol).

struct SendAndCallInput {
    bytes32 destinationBlockchainID;
    address destinationTokenTransferrerAddress;
    address recipientContract;
    bytes recipientPayload;
    uint256 requiredGasLimit;
    uint256 recipientGasLimit;
    address multiHopFallback;
    address fallbackRecipient;
    address primaryFeeTokenAddress;
    uint256 primaryFee;
    uint256 secondaryFee;
}

/// @notice Implemented by `ERC20TokenRemote` on an L1 (the remote representation of C-Chain AVAX).
interface IERC20TokenTransferrer {
    function sendAndCall(SendAndCallInput calldata input, uint256 amount) external;
}

/// @notice Implemented by contracts that receive native AVAX from `NativeTokenHome` on the C-Chain.
interface INativeSendAndCallReceiver {
    function receiveTokens(
        bytes32 sourceBlockchainID,
        address originTokenTransferrerAddress,
        address originSenderAddress,
        bytes calldata payload
    ) external payable;
}
