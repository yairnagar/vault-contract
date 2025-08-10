# DepositVault

A minimal, audit-friendly vault that accepts **native ETH** deposits and **ERC-20** deposits, and allows **withdrawals only** to a dedicated `withdrawer` address (which is **not** the owner).  
Focus areas: correctness, security best practices, and gas efficiency.

## Features

- `Ownable` (owner for admin only), with **separate `withdrawer`** (immutable).
- **Native ETH** deposit via `receive()`.
- **ERC-20** deposit via `safeTransferFrom` (after `approve`).
- **Withdrawals (ETH/Token) restricted to `withdrawer` only** + **per-asset minimums**:
  - `MIN_WITHDRAW_ETH = 0.01 ether`
  - `MIN_WITHDRAW_TOKEN = 1e18` (1 token assuming 18 decimals)
- **Security**: `ReentrancyGuard`, `SafeERC20`, `custom errors`, `call` for ETH, CEI pattern.
- **Events** with `indexed` topics for efficient indexing.

## Why these design choices?

- **`withdrawer != owner`**: matches requirement that owner cannot pull funds; operational separation of duties.
- **`call` for ETH** instead of `transfer/send`: avoids the 2300 gas stipend pitfall; paired with `nonReentrant`.
- **`SafeERC20`**: robust with non-standard ERC-20s (e.g., tokens that don’t return `bool`).
- **`custom errors`**: reduce bytecode size and save gas vs revert strings.
- **Per-asset minimums**: ETH and ERC-20 have different units/decimals → separate constants.

## Contract

`contracts/DepositVault.sol` (Solidity `0.8.28`):

- `constructor(address _withdrawer)`  
  - reverts if `_withdrawer == address(0)` or `_withdrawer == owner`.  
  - sets `withdrawer` as `immutable`.
- `receive()` → emits `DepositedETH(from, amount)`.
- `depositERC20(token, amount)` → validates `token != 0`, `amount > 0`, uses `safeTransferFrom`, emits `DepositedERC20`.
- `withdrawETH(amount)` → `onlyWithdrawer`, `nonReentrant`, checks min and balance, sends via `call`, emits `Withdrawn`.
- `withdrawERC20(token, amount)` → `onlyWithdrawer`, `nonReentrant`, validates token/min/balance, `safeTransfer`, emits `Withdrawn`.

## Events

- `DepositedETH(address indexed from, uint256 amount)`
- `DepositedERC20(address indexed from, address indexed token, uint256 amount)`
- `Withdrawn(address indexed to, uint256 amount, address indexed token)`  
  (`token == address(0)` for ETH)

## Custom Errors

- `NotWithdrawer()`, `InvalidWithdrawer()`, `InvalidToken()`, `BelowMinimum()`, `InsufficientETH()`, `InsufficientTokenBalance()`, `TransferFailed()`, `ZeroAmount()`

## Project setup

Requirements: Node 18+, npm

```bash
npm install
npx hardhat compile
npx hardhat test
```

### Hardhat config

- Solidity `0.8.28`
- Optimizer enabled (`runs: 200`)
- **viaIR: true** (measured improvement vs `false`)
- `hardhat-gas-reporter` enabled

## Tests

File: `test/DepositVault.test.ts` (ethers v6).  
Coverage includes:

- **Constructor**: sets owner/withdrawer; rejects `withdrawer == 0` and `withdrawer == owner`.
- **ETH deposit**: accepts ETH via `receive()`, emits event, balance updates.
- **ETH withdraw**: only withdrawer; min-amount; insufficient balance; success path emits event.
- **ERC-20 deposit**: success path; `ZeroAmount`; `InvalidToken (0 address)`; missing `approve` reverts via SafeERC20.
- **ERC-20 withdraw**: only withdrawer; min-amount; insufficient token balance; `InvalidToken (0 address)`; success path emits event & moves balances.

Mocks:
- `contracts/mocks/TestToken.sol`: minimal ERC-20-like token for deterministic tests.

## Gas (sample, local)

Measured with optimizer=200 and viaIR=true:

- **Deploy `DepositVault`**: ~**471,051** gas  
- **depositERC20**: ~**52,092** gas  
- **withdrawERC20**: ~**59,696** gas  
- **withdrawETH**: ~**32,628** gas  

> We validated `viaIR: true` reduced gas vs `viaIR: false` across deployment and methods.

## Notes & Extensions

- **Per-token minimums**: current token minimum is a single constant (1e18). In production, consider `mapping(address => uint256) minPerToken` and admin setters.

## Commands

- Compile: `npx hardhat compile`  
- Test: `npx hardhat test`  
