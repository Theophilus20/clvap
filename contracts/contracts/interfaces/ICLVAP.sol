// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Swap adapter used by the Accrual Module's conversion engine.
/// @dev The module transfers `amountIn` of `tokenIn` to the adapter before calling `convert`.
///      The module measures its own balance delta and never trusts the returned value alone.
interface IConversionAdapter {
    function convert(
        address tokenIn,
        uint256 amountIn,
        address tokenOut,
        uint256 minAmountOut,
        address recipient,
        bytes calldata data
    ) external returns (uint256 amountOut);
}

/// @notice A C-Chain sink that receives AVAX from the Strategy Router.
interface IStrategyExecutor {
    function execute(bytes32 sourceChainId, uint8 param) external payable;
}

interface IStrategyRouter {
    struct Amounts {
        uint256 burned;
        uint256 staked;
        uint256 locked;
        uint256 treasury;
    }

    function execute(bytes32 sourceChainId, uint64 packedSplit, uint8 lockTier)
        external
        payable
        returns (Amounts memory amounts);
}

interface IContributionRegistry {
    struct L1Info {
        bytes32 blockchainId;
        address accrualModule; // Accrual Module address on the L1
        address avaxRemote; // ICTT ERC20TokenRemote for AVAX on the L1
        uint40 registeredAt;
        bool active;
        string name;
    }

    function l1Info(bytes32 blockchainId) external view returns (L1Info memory);

    function recordContribution(
        bytes32 blockchainId,
        uint64 nonce,
        uint64 sourceTimestamp,
        uint64 packedSplit,
        uint8 lockTier,
        uint32 conversions,
        bytes32 conversionDigest,
        IStrategyRouter.Amounts calldata amounts
    ) external returns (uint256 usdValue);

    function recordConfig(bytes32 blockchainId, uint64 nonce, uint16 rateBps, uint64 packedSplit, uint8 lockTier, uint64 effectiveAt)
        external;
}
