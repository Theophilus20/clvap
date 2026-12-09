// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// @notice Chainlink-compatible price feed (AVAX/USD on the C-Chain).
interface IPriceFeed {
    function decimals() external view returns (uint8);
    function latestRoundData()
        external
        view
        returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound);
}

/// @notice Liquid staking entrypoint (sAVAX-style `submit`).
interface ILiquidStaking {
    function submit() external payable returns (uint256 shares);
}

/// @notice Wrapped native gas token of an L1 (WETH9-style).
interface IWrappedNative {
    function deposit() external payable;
    function withdraw(uint256 amount) external;
}

/// @notice Minimal Uniswap V2 router surface used by the DEX adapter.
interface IUniswapV2Router {
    function swapExactTokensForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external returns (uint256[] memory amounts);
}
