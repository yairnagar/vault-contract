import { ethers } from "hardhat";
import { expect } from "chai";

describe("DepositVault", function () {
  const MIN_WITHDRAW_ETH = ethers.parseEther("0.01");
  const MIN_WITHDRAW_TOKEN = ethers.parseEther("1");

  async function deployVaultWith() {
    const [deployer, withdrawer, attacker] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();

    return {
      deployer,
      withdrawer,
      attacker,
      vault,
      vaultAddr: await vault.getAddress(),
      withdrawerAddr,
    };
  }

  // ---------------- Deployment ----------------

  it("should deploy and set owner/withdrawer", async () => {
    const [owner, withdrawer] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();

    expect(await vault.owner()).to.equal(await owner.getAddress());
    expect(await vault.withdrawer()).to.equal(withdrawerAddr);
  });

  it("should revert deployment when withdrawer is zero address", async () => {
    const Vault = await ethers.getContractFactory("DepositVault");
    await expect(Vault.deploy(ethers.ZeroAddress))
      .to.be.revertedWithCustomError(Vault, "InvalidWithdrawer");
  });

  it("should revert deployment when withdrawer equals owner", async () => {
    const [owner] = await ethers.getSigners();
    const ownerAddr = await owner.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    await expect(Vault.deploy(ownerAddr))
      .to.be.revertedWithCustomError(Vault, "InvalidWithdrawer");
  });

  // ---------------- ETH deposit (receive) ----------------

  it("should accept ETH via receive() and emit DepositedETH", async () => {
    const { deployer, vault, vaultAddr } = await deployVaultWith();

    await expect(
      deployer.sendTransaction({ to: vaultAddr, value: ethers.parseEther("1") })
    )
      .to.emit(vault, "DepositedETH")
      .withArgs(await deployer.getAddress(), ethers.parseEther("1"));

    const bal = await ethers.provider.getBalance(vaultAddr);
    expect(bal).to.equal(ethers.parseEther("1"));
  });

  // ---------------- ETH withdraw ----------------

  it("withdrawETH: only withdrawer, >= min; reduces balance; emits", async () => {
    const { deployer, withdrawer, vault, vaultAddr } = await deployVaultWith();

    await deployer.sendTransaction({ to: vaultAddr, value: ethers.parseEther("1") });

    const amount = ethers.parseEther("0.2");
    await expect(vault.connect(withdrawer).withdrawETH(amount))
      .to.emit(vault, "Withdrawn")
      .withArgs(await withdrawer.getAddress(), amount, ethers.ZeroAddress);

    const bal = await ethers.provider.getBalance(vaultAddr);
    expect(bal).to.equal(ethers.parseEther("1") - amount);
  });

  it("withdrawETH: reverts for non-withdrawer", async () => {
    const { attacker, vault } = await deployVaultWith();

    await expect(
      vault.connect(attacker).withdrawETH(MIN_WITHDRAW_ETH)
    ).to.be.revertedWithCustomError(vault, "NotWithdrawer");
  });

  it("withdrawETH: reverts when below minimum", async () => {
    const { withdrawer, vault } = await deployVaultWith();

    await expect(
      vault.connect(withdrawer).withdrawETH(MIN_WITHDRAW_ETH - 1n)
    ).to.be.revertedWithCustomError(vault, "BelowMinimum");
  });

  it("withdrawETH: reverts when insufficient ETH", async () => {
    const { withdrawer, vault } = await deployVaultWith();

    await expect(
      vault.connect(withdrawer).withdrawETH(ethers.parseEther("1"))
    ).to.be.revertedWithCustomError(vault, "InsufficientETH");
  });

  // ---------------- ERC20 deposit ----------------

  it("depositERC20: success path emits and updates balances", async () => {
    const [deployer, withdrawer] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Token = await ethers.getContractFactory("TestToken");
    const token = await Token.deploy();
    await token.waitForDeployment();
    const tokenAddr = await token.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();
    const vaultAddr = await vault.getAddress();

    const amount = ethers.parseEther("5");
    await token.mint(await deployer.getAddress(), amount);
    await token.approve(vaultAddr, amount);

    await expect(
      vault.depositERC20(tokenAddr, amount)
    ).to.emit(vault, "DepositedERC20")
     .withArgs(await deployer.getAddress(), tokenAddr, amount);

    expect(await token.balanceOf(vaultAddr)).to.equal(amount);
  });

  it("depositERC20: reverts ZeroAmount", async () => {
    const [, withdrawer] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Token = await ethers.getContractFactory("TestToken");
    const token = await Token.deploy();
    await token.waitForDeployment();
    const tokenAddr = await token.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();

    await expect(
      vault.depositERC20(tokenAddr, 0n)
    ).to.be.revertedWithCustomError(vault, "ZeroAmount");
  });

  it("depositERC20: reverts InvalidToken for token = address(0)", async () => {
    const [, withdrawer] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();

    await expect(
      vault.depositERC20(ethers.ZeroAddress, 1n)
    ).to.be.revertedWithCustomError(vault, "InvalidToken");
  });

  it("depositERC20: reverts without approval (SafeERC20 reverts)", async () => {
    const [deployer, withdrawer] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Token = await ethers.getContractFactory("TestToken");
    const token = await Token.deploy();
    await token.waitForDeployment();
    const tokenAddr = await token.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();

    const amount = ethers.parseEther("1");
    await token.mint(await deployer.getAddress(), amount);

    await expect(
      vault.depositERC20(tokenAddr, amount)
    ).to.be.reverted;
  });

  // ---------------- ERC20 withdraw ----------------

  it("withdrawERC20: allows withdrawer, above min, emits and moves balances", async () => {
    const [deployer, withdrawer] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Token = await ethers.getContractFactory("TestToken");
    const token = await Token.deploy();
    await token.waitForDeployment();
    const tokenAddr = await token.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();
    const vaultAddr = await vault.getAddress();

    const depositAmount = ethers.parseEther("10");
    await token.mint(await deployer.getAddress(), depositAmount);
    await token.approve(vaultAddr, depositAmount);
    await vault.depositERC20(tokenAddr, depositAmount);

    const toWithdraw = ethers.parseEther("2");
    await expect(
      vault.connect(withdrawer).withdrawERC20(tokenAddr, toWithdraw)
    ).to.emit(vault, "Withdrawn")
     .withArgs(withdrawerAddr, toWithdraw, tokenAddr);

    expect(await token.balanceOf(vaultAddr)).to.equal(depositAmount - toWithdraw);
    expect(await token.balanceOf(withdrawerAddr)).to.equal(toWithdraw);
  });

  it("withdrawERC20: reverts NotWithdrawer", async () => {
    const [deployer, withdrawer, attacker] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Token = await ethers.getContractFactory("TestToken");
    const token = await Token.deploy();
    await token.waitForDeployment();
    const tokenAddr = await token.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();
    const vaultAddr = await vault.getAddress();

    const amount = ethers.parseEther("2");
    await token.mint(await deployer.getAddress(), amount);
    await token.approve(vaultAddr, amount);
    await vault.depositERC20(tokenAddr, amount);

    await expect(
      vault.connect(attacker).withdrawERC20(tokenAddr, ethers.parseEther("1"))
    ).to.be.revertedWithCustomError(vault, "NotWithdrawer");
  });

  it("withdrawERC20: reverts BelowMinimum", async () => {
    const [deployer, withdrawer] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Token = await ethers.getContractFactory("TestToken");
    const token = await Token.deploy();
    await token.waitForDeployment();
    const tokenAddr = await token.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();
    const vaultAddr = await vault.getAddress();

    await token.mint(await deployer.getAddress(), MIN_WITHDRAW_TOKEN);
    await token.approve(vaultAddr, MIN_WITHDRAW_TOKEN);
    await vault.depositERC20(tokenAddr, MIN_WITHDRAW_TOKEN);

    await expect(
      vault.connect(withdrawer).withdrawERC20(tokenAddr, MIN_WITHDRAW_TOKEN - 1n)
    ).to.be.revertedWithCustomError(vault, "BelowMinimum");
  });

  it("withdrawERC20: reverts InsufficientTokenBalance", async () => {
    const [, withdrawer] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Token = await ethers.getContractFactory("TestToken");
    const token = await Token.deploy();
    await token.waitForDeployment();
    const tokenAddr = await token.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();

    await expect(
      vault.connect(withdrawer).withdrawERC20(tokenAddr, ethers.parseEther("1"))
    ).to.be.revertedWithCustomError(vault, "InsufficientTokenBalance");
  });

  it("withdrawERC20: reverts InvalidToken for address(0)", async () => {
    const [, withdrawer] = await ethers.getSigners();
    const withdrawerAddr = await withdrawer.getAddress();

    const Vault = await ethers.getContractFactory("DepositVault");
    const vault = await Vault.deploy(withdrawerAddr);
    await vault.waitForDeployment();

    await expect(
      vault.connect(withdrawer).withdrawERC20(ethers.ZeroAddress, ethers.parseEther("1"))
    ).to.be.revertedWithCustomError(vault, "InvalidToken");
  });
});
