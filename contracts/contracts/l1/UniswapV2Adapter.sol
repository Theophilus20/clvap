// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IConversionAdapter} from "../interfaces/ICLVAP.sol";
import {IUniswapV2Router} from "../interfaces/IExternal.sol";

/// @title UniswapV2Adapter
/// @notice Conversion adapter for any Uniswap-V2-style AMM on an L1 (multi-hop via `path`).
/// @dev Stateless: the Accrual Module pre-funds the adapter with `amountIn` and enforces
///      `minAmountOut` itself by measuring its balance delta.
contract UniswapV2Adapter is IConversionAdapter {
    using SafeERC20 for IERC20;

    IUniswapV2Router public immutable router;

    error InvalidPath();

    constructor(IUniswapV2Router router_) {
        router = router_;
    }

    /// @param data abi.encode(address[] path, uint256 deadline); path[0] == tokenIn, path[last] == tokenOut.
    function convert(
        address tokenIn,
        uint256 amountIn,
        address tokenOut,
        uint256 minAmountOut,
        address recipient,
        bytes calldata data
    ) external returns (uint256 amountOut) {
        (address[] memory path, uint256 deadline) = abi.decode(data, (address[], uint256));
        if (path.length < 2 || path[0] != tokenIn || path[path.length - 1] != tokenOut) revert InvalidPath();
        IERC20(tokenIn).forceApprove(address(router), amountIn);
        uint256[] memory amounts = router.swapExactTokensForTokens(amountIn, minAmountOut, path, recipient, deadline);
        amountOut = amounts[amounts.length - 1];
    }
}
