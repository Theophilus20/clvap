// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ITeleporterMessenger, ITeleporterReceiver, TeleporterMessageInput} from "../interfaces/ITeleporter.sol";
import {IERC20TokenTransferrer, INativeSendAndCallReceiver, SendAndCallInput} from "../interfaces/IICTT.sol";
import {IPriceFeed, ILiquidStaking, IWrappedNative, IUniswapV2Router} from "../interfaces/IExternal.sol";

// Test doubles that mirror the observable behaviour of Avalanche ICM / ICTT on a single EVM.
// Messages are queued and delivered by an explicit `relay` call, like an off-chain relayer,
// so tests can exercise out-of-order delivery and replay attempts.

contract MockERC20 is ERC20 {
    uint8 private immutable _dec;

    constructor(string memory n, string memory s, uint8 d) ERC20(n, s) {
        _dec = d;
    }

    function decimals() public view override returns (uint8) {
        return _dec;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

contract MockWrappedNative is ERC20, IWrappedNative {
    constructor() ERC20("Wrapped L1 Gas", "WGAS") {}

    function deposit() external payable {
        _mint(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external {
        _burn(msg.sender, amount);
        payable(msg.sender).transfer(amount);
    }
}

/// @notice Same address on every chain (as with Teleporter's Nick's-method deployment); the
///         source chain of a message is derived from the sender's registered chain.
contract MockTeleporterMessenger is ITeleporterMessenger {
    struct Pending {
        bytes32 sourceBlockchainID;
        address originSender;
        TeleporterMessageInput input;
        bool delivered;
    }

    mapping(address => bytes32) public chainOf;
    Pending[] internal _queue;

    function setChainOf(address sender, bytes32 chainId) external {
        chainOf[sender] = chainId;
    }

    function sendCrossChainMessage(TeleporterMessageInput calldata input) external returns (bytes32 id) {
        _queue.push(Pending(chainOf[msg.sender], msg.sender, input, false));
        id = keccak256(abi.encode(chainOf[msg.sender], _queue.length - 1));
    }

    function queued() external view returns (uint256) {
        return _queue.length;
    }

    function relay(uint256 i) external {
        Pending storage p = _queue[i];
        require(!p.delivered, "delivered");
        p.delivered = true;
        ITeleporterReceiver(p.input.destinationAddress).receiveTeleporterMessage(
            p.sourceBlockchainID, p.originSender, p.input.message
        );
    }
}

/// @notice C-Chain `NativeTokenHome`: releases native AVAX to a recipient contract, falling
///         back to `fallbackRecipient` if the call reverts (ICTT semantics).
contract MockNativeTokenHome {
    event CallSucceeded(address recipient, uint256 amount);
    event CallFailed(address recipient, uint256 amount);

    receive() external payable {}

    function deliver(
        bytes32 sourceBlockchainID,
        address originTransferrer,
        address originSender,
        SendAndCallInput calldata input,
        uint256 amount
    ) external returns (bool ok) {
        try INativeSendAndCallReceiver(input.recipientContract).receiveTokens{
            value: amount,
            gas: input.recipientGasLimit
        }(sourceBlockchainID, originTransferrer, originSender, input.recipientPayload) {
            emit CallSucceeded(input.recipientContract, amount);
            return true;
        } catch {
            (bool sent,) = input.fallbackRecipient.call{value: amount}("");
            require(sent, "fallback failed");
            emit CallFailed(input.recipientContract, amount);
            return false;
        }
    }
}

/// @notice L1-side `ERC20TokenRemote` for AVAX: the token is its own transferrer.
contract MockAvaxTokenRemote is ERC20, IERC20TokenTransferrer {
    struct Pending {
        address originSender;
        SendAndCallInput input;
        uint256 amount;
        bool delivered;
    }

    bytes32 public immutable blockchainId;
    Pending[] internal _queue;

    constructor(bytes32 blockchainId_) ERC20("Avalanche (ICTT remote)", "AVAX") {
        blockchainId = blockchainId_;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }

    /// @notice AVAX collected as relayer incentives (ICTT primaryFee), escrowed for relayers.
    uint256 public relayerFeesCollected;

    function sendAndCall(SendAndCallInput calldata input, uint256 amount) external {
        // Same input validation as ICTT TokenRemote._validateSendAndCallInput (ava-labs/icm-services).
        require(input.destinationBlockchainID != bytes32(0), "TokenRemote: zero destination blockchain ID");
        require(input.destinationTokenTransferrerAddress != address(0), "TokenRemote: zero destination token transferrer address");
        require(input.recipientContract != address(0), "TokenRemote: zero recipient contract address");
        require(input.requiredGasLimit > 0, "TokenRemote: zero required gas limit");
        require(input.recipientGasLimit > 0, "TokenRemote: zero recipient gas limit");
        require(input.recipientGasLimit < input.requiredGasLimit, "TokenRemote: invalid recipient gas limit");
        require(input.fallbackRecipient != address(0), "TokenRemote: zero fallback recipient address");
        require(input.primaryFeeTokenAddress == address(this) || input.primaryFee == 0, "fee token");
        _spendAllowance(msg.sender, address(this), amount + input.primaryFee);
        _burn(msg.sender, amount);
        if (input.primaryFee != 0) {
            _transfer(msg.sender, address(this), input.primaryFee);
            relayerFeesCollected += input.primaryFee;
        }
        _queue.push(Pending(msg.sender, input, amount, false));
    }

    function queued() external view returns (uint256) {
        return _queue.length;
    }

    function pendingAmount(uint256 i) external view returns (uint256) {
        return _queue[i].amount;
    }

    function relay(uint256 i) external returns (bool) {
        Pending storage p = _queue[i];
        require(!p.delivered, "delivered");
        p.delivered = true;
        return MockNativeTokenHome(payable(p.input.destinationTokenTransferrerAddress)).deliver(
            blockchainId, address(this), p.originSender, p.input, p.amount
        );
    }
}

contract MockPriceFeed is IPriceFeed {
    int256 public answer;
    uint256 public updatedAt;
    uint8 public immutable decimals;

    constructor(int256 answer_, uint8 decimals_) {
        answer = answer_;
        decimals = decimals_;
        updatedAt = block.timestamp;
    }

    function set(int256 answer_, uint256 updatedAt_) external {
        answer = answer_;
        updatedAt = updatedAt_;
    }

    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, answer, updatedAt, updatedAt, 1);
    }
}

/// @notice sAVAX-style liquid staking with a fixed exchange rate (AVAX per share, 1e18).
contract MockLiquidStaking is ERC20, ILiquidStaking {
    uint256 public constant RATE = 1.1e18;
    bool public paused;

    constructor() ERC20("Staked AVAX", "sAVAX") {}

    function setPaused(bool p) external {
        paused = p;
    }

    function submit() external payable returns (uint256 shares) {
        require(!paused, "staking paused");
        shares = msg.value * 1e18 / RATE;
        _mint(msg.sender, shares);
    }
}

/// @notice Constant-price V2-style router; rates are 1e18-scaled `out per in`.
contract MockUniswapV2Router is IUniswapV2Router {
    mapping(address => mapping(address => uint256)) public rate;

    function setRate(address tokenIn, address tokenOut, uint256 r) external {
        rate[tokenIn][tokenOut] = r;
    }

    function swapExactTokensForTokens(
        uint256 amountIn,
        uint256 amountOutMin,
        address[] calldata path,
        address to,
        uint256 deadline
    ) external returns (uint256[] memory amounts) {
        require(block.timestamp <= deadline, "EXPIRED");
        amounts = new uint256[](path.length);
        amounts[0] = amountIn;
        for (uint256 i = 1; i < path.length; ++i) {
            amounts[i] = amounts[i - 1] * rate[path[i - 1]][path[i]] / 1e18;
        }
        require(amounts[path.length - 1] >= amountOutMin, "INSUFFICIENT_OUTPUT_AMOUNT");
        IERC20(path[0]).transferFrom(msg.sender, address(this), amountIn);
        IERC20(path[path.length - 1]).transfer(to, amounts[path.length - 1]);
    }
}
