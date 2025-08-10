// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";

contract DepositVault is Ownable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    address public immutable withdrawer;

    uint256 public constant MIN_WITHDRAW_ETH = 0.01 ether;
    uint256 public constant MIN_WITHDRAW_TOKEN = 1e18;

    event DepositedETH(address indexed from, uint256 amount);
    event DepositedERC20(address indexed from, address indexed token, uint256 amount);
    event Withdrawn(address indexed to, uint256 amount, address indexed token);


    // -------------------- Custom Errors --------------------
    error NotWithdrawer();
    error InvalidWithdrawer();
    error InvalidToken();
    error BelowMinimum();
    error InsufficientETH();
    error InsufficientTokenBalance();
    error TransferFailed();
    error ZeroAmount();

    // -------------------- Constructor --------------------
    constructor(address _withdrawer) Ownable(msg.sender) {
        if (_withdrawer == address(0)) revert InvalidWithdrawer();
        if (_withdrawer == msg.sender) revert InvalidWithdrawer();
        withdrawer = _withdrawer;
    }

    // -------------------- Modifiers --------------------
    modifier onlyWithdrawer() {
        if (msg.sender != withdrawer) revert NotWithdrawer();
        _;
    }

    // -------------------- ETH Deposit --------------------
    receive() external payable {
        emit DepositedETH(msg.sender, msg.value);
    }

    // -------------------- ERC20 Deposit --------------------
    function depositERC20(address token, uint256 amount) external {
        if (token == address(0)) revert InvalidToken();
        if (amount == 0) revert ZeroAmount();
        IERC20(token).safeTransferFrom(msg.sender, address(this), amount);
        emit DepositedERC20(msg.sender, token, amount);
    }

    // -------------------- ETH Withdraw --------------------
    function withdrawETH(uint256 amount) external onlyWithdrawer nonReentrant {
        if (amount < MIN_WITHDRAW_ETH) revert BelowMinimum();
        if (address(this).balance < amount) revert InsufficientETH();

        (bool sent, ) = msg.sender.call{value: amount}("");
        if (!sent) revert TransferFailed();

        emit Withdrawn(msg.sender, amount, address(0));
    }

    // -------------------- ERC20 Withdraw --------------------
    function withdrawERC20(address token, uint256 amount) external onlyWithdrawer nonReentrant {
        if (token == address(0)) revert InvalidToken();
        if (amount < MIN_WITHDRAW_TOKEN) revert BelowMinimum();

        uint256 bal = IERC20(token).balanceOf(address(this));
        if (bal < amount) revert InsufficientTokenBalance();

        IERC20(token).safeTransfer(msg.sender, amount);
        emit Withdrawn(msg.sender, amount, token);
    }
}
