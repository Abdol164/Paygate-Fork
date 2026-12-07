const { expect } = require("chai");
const hre = require("hardhat");
const { scanForCancunOpcodes } = require("../scripts/lib/deployments");

describe("Day-1 Spikes & Contract Skeletons (Local Shanghai Smoke Suite)", function () {
  it("MON-103: compiles GuardProbe, PayGate, and Subscriptions without Cancun opcodes and runs ReentrancyGuard", async function () {
    for (const contractName of ["GuardProbe", "TUSD8Probe", "EIP712Verifier", "PayGate", "Subscriptions"]) {
      const artifact = await hre.artifacts.readArtifact(contractName);
      const hits = scanForCancunOpcodes(artifact.deployedBytecode);
      expect(hits, `${contractName} emitted Cancun opcodes`).to.deep.equal([]);
    }

    const [caller] = await hre.ethers.getSigners();
    const GuardProbe = await hre.ethers.getContractFactory("GuardProbe");
    const probe = await GuardProbe.deploy();

    await expect(probe.ping()).to.emit(probe, "Pinged").withArgs(caller.address, 1n);
    expect(await probe.counter()).to.equal(1n);
    expect(await probe.lastCaller()).to.equal(caller.address);
  });

  it("MON-102: runs TUSD8Probe round-trip against 6-decimal MockERC20 with exact balance deltas", async function () {
    const [sender, recipient] = await hre.ethers.getSigners();

    const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
    const mockUsd = await MockERC20.deploy("Test USD8", "tUSD8", 6);
    expect(await mockUsd.decimals()).to.equal(6);

    const amount = 25_000_000n; // 25.000000 tUSD8
    await mockUsd.mint(sender.address, amount);

    const TUSD8Probe = await hre.ethers.getContractFactory("TUSD8Probe");
    const probe = await TUSD8Probe.deploy();

    await mockUsd.connect(sender).approve(await probe.getAddress(), amount);

    await expect(probe.connect(sender).roundTrip(await mockUsd.getAddress(), recipient.address, amount))
      .to.emit(probe, "RoundTripCompleted")
      .withArgs(
        await mockUsd.getAddress(),
        sender.address,
        recipient.address,
        amount,
        amount,
        amount,
        32n,
        true,
        32n,
        true
      );

    expect(await mockUsd.balanceOf(sender.address)).to.equal(0n);
    expect(await mockUsd.balanceOf(recipient.address)).to.equal(amount);
    expect(await mockUsd.balanceOf(await probe.getAddress())).to.equal(0n);
  });

  it("MON-101: recovers EIP-712 SignedIntent signer on chainId 44005", async function () {
    const [merchant, other] = await hre.ethers.getSigners();
    const network = await hre.ethers.provider.getNetwork();
    expect(network.chainId).to.equal(44005n);

    const EIP712Verifier = await hre.ethers.getContractFactory("EIP712Verifier");
    const verifier = await EIP712Verifier.deploy();

    const domain = {
      name: "PayGateSpike",
      version: "1",
      chainId: Number(network.chainId),
      verifyingContract: await verifier.getAddress(),
    };

    const types = {
      SignedIntent: [
        { name: "id", type: "bytes32" },
        { name: "merchant", type: "address" },
        { name: "amount", type: "uint256" },
        { name: "metadataHash", type: "bytes32" },
        { name: "expiry", type: "uint64" },
      ],
    };

    const intent = {
      id: hre.ethers.id("intent-local-1"),
      merchant: merchant.address,
      amount: 50_000_000n,
      metadataHash: hre.ethers.id("order-1"),
      expiry: 1900000000n,
    };

    const sig = await merchant.signTypedData(domain, types, intent);
    expect(await verifier.verify(intent, sig)).to.equal(merchant.address);
    expect(await verifier.verify({ ...intent, amount: 50_000_001n }, sig)).to.not.equal(merchant.address);
    expect(await verifier.verify(intent, await other.signTypedData(domain, types, intent))).to.equal(other.address);
  });

  it("MON-104: enforces PayGate fee cap and Ownable2Step skeleton", async function () {
    const [owner, feeRecipient, nextOwner, stranger] = await hre.ethers.getSigners();
    const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
    const mockUsd = await MockERC20.deploy("Test USD8", "tUSD8", 6);

    const PayGate = await hre.ethers.getContractFactory("PayGate");
    const payGate = await PayGate.deploy(await mockUsd.getAddress(), owner.address, feeRecipient.address);

    expect(await payGate.defaultPlatformFeeBps()).to.equal(300);
    await expect(payGate.connect(stranger).setPlatformFee(feeRecipient.address, 250)).to.be.reverted;
    await expect(payGate.connect(owner).setPlatformFee(feeRecipient.address, 1001))
      .to.be.revertedWithCustomError(payGate, "FeeAboveCap")
      .withArgs(1001, 1000);

    // Two-step ownership transfer
    await payGate.connect(owner).transferOwnership(nextOwner.address);
    expect(await payGate.owner()).to.equal(owner.address);
    await payGate.connect(nextOwner).acceptOwnership();
    expect(await payGate.owner()).to.equal(nextOwner.address);
  });
});
