const { expect } = require("chai");
const hre = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("PayGate — Intents, Splits, Refund Windows & Spending Mandates", function () {
  async function deployFixture() {
    const [owner, platform, merchant, affiliate, creator, payer, agent, stranger] =
      await hre.ethers.getSigners();

    const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
    const tusd8 = await MockERC20.deploy("Test USD8", "tUSD8", 6);

    const PayGate = await hre.ethers.getContractFactory("PayGate");
    const payGate = await PayGate.deploy(
      await tusd8.getAddress(),
      owner.address,
      platform.address
    );

    const initialBalance = 1_000_000_000n; // 1,000 tUSD8
    await tusd8.mint(payer.address, initialBalance);
    await tusd8.connect(payer).approve(await payGate.getAddress(), hre.ethers.MaxUint256);

    return {
      tusd8,
      payGate,
      owner,
      platform,
      merchant,
      affiliate,
      creator,
      payer,
      agent,
      stranger,
    };
  }

  function createCanonicalCall(payGate, signer, params) {
    return payGate
      .connect(signer)
      [
        "createIntent((bytes32,uint256,bytes32,uint64,uint64,bool,bool,uint16,(address,uint16)[]))"
      ](params);
  }

  function createUiCall(
    payGate,
    signer,
    merchant,
    amount,
    expiresAt,
    refundSeconds,
    recipients,
    bps,
    ref
  ) {
    return payGate
      .connect(signer)
      ["createIntent(address,uint256,uint64,uint64,address[],uint16[],string)"](
        merchant,
        amount,
        expiresAt,
        refundSeconds,
        recipients,
        bps,
        ref
      );
  }

  describe("MON-105: Intent creation, cancellation, expiry & UI compatibility", function () {
    it("creates an intent via canonical PRD params, indexes merchant intents, and emits IntentCreated", async function () {
      const { payGate, merchant } = await deployFixture();
      const now = BigInt(await time.latest());
      const expiry = now + 3600n;
      const id = hre.ethers.id("invoice-001");
      const meta = hre.ethers.id("order:42");

      await expect(
        createCanonicalCall(payGate, merchant, {
          id,
          amount: 50_000_000n,
          metadataHash: meta,
          expiry,
          refundWindow: 60n,
          payerRefundable: true,
          useCustomFee: false,
          customFeeBps: 0,
          splits: [{ recipient: merchant.address, bps: 10_000 }],
        })
      )
        .to.emit(payGate, "IntentCreated")
        .withArgs(id, merchant.address, 50_000_000n, meta, expiry, 60n, true, 300);

      const view = await payGate.getIntent(id);
      expect(view.merchant).to.equal(merchant.address);
      expect(view.amount).to.equal(50_000_000n);
      expect(view.status).to.equal(0n); // Pending
      expect(view.expiry).to.equal(expiry);
      expect(view.expiresAt).to.equal(expiry);
      expect(await payGate.intentsOf(merchant.address)).to.deep.equal([id]);
    });

    it("supports the 7-arg frontend UI overload with empty splits defaulting to 100% merchant", async function () {
      const { payGate, merchant, payer } = await deployFixture();
      const now = BigInt(await time.latest());
      const expiresAt = now + 1800n;

      const tx = await createUiCall(
        payGate,
        merchant,
        merchant.address,
        20_000_000n,
        expiresAt,
        0n,
        [],
        [],
        "Coffee Subscription #7"
      );
      const receipt = await tx.wait();
      const intentId = receipt.logs[0].topics[1];

      const view = await payGate.getIntent(intentId);
      expect(view.referenceText).to.equal("Coffee Subscription #7");
      expect(view.splits.length).to.equal(1);
      expect(view.splits[0].recipient).to.equal(merchant.address);
      expect(view.splits[0].bps).to.equal(10_000n);

      await payGate.connect(payer).pay(intentId);
      expect((await payGate.getIntent(intentId)).status).to.equal(2n); // Finalized
    });

    it("lets the merchant cancel a pending intent and emits IntentCancelled", async function () {
      const { payGate, merchant, stranger } = await deployFixture();
      const now = BigInt(await time.latest());
      const id = hre.ethers.id("cancel-me");

      await createCanonicalCall(payGate, merchant, {
        id,
        amount: 10_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 600n,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      });

      await expect(payGate.connect(stranger).cancel(id)).to.be.revertedWithCustomError(
        payGate,
        "NotMerchant"
      );

      await expect(payGate.connect(merchant).cancel(id))
        .to.emit(payGate, "IntentCancelled")
        .withArgs(id, merchant.address);

      expect((await payGate.getIntent(id)).status).to.equal(5n); // Cancelled
    });

    it("marks a pending intent as Expired after expiry and emits IntentExpired", async function () {
      const { payGate, merchant, stranger } = await deployFixture();
      const now = BigInt(await time.latest());
      const expiry = now + 120n;
      const id = hre.ethers.id("expire-me");

      await createCanonicalCall(payGate, merchant, {
        id,
        amount: 10_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      });

      await expect(payGate.connect(stranger).expire(id)).to.be.revertedWithCustomError(
        payGate,
        "IntentNotExpired"
      );

      await time.increaseTo(expiry);

      await expect(payGate.connect(stranger).expire(id))
        .to.emit(payGate, "IntentExpired")
        .withArgs(id, merchant.address, expiry);

      expect((await payGate.getIntent(id)).status).to.equal(4n); // Expired
    });
  });

  describe("MON-106 & MON-107: Immediate pay(), multi-recipient splits & custom fee overrides", function () {
    it("settles immediately when refundWindow == 0 (50 tUSD8 -> 1.5 platform, 48.5 merchant)", async function () {
      const { tusd8, payGate, platform, merchant, payer } = await deployFixture();
      const now = BigInt(await time.latest());
      const id = hre.ethers.id("immediate-50");

      await createCanonicalCall(payGate, merchant, {
        id,
        amount: 50_000_000n,
        metadataHash: hre.ethers.id("demo-scene-1"),
        expiry: now + 3600n,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      });

      await expect(payGate.connect(payer).pay(id))
        .to.emit(payGate, "IntentPaid")
        .withArgs(id, merchant.address, payer.address, 50_000_000n, 0n)
        .and.to.emit(payGate, "IntentFinalized")
        .withArgs(id, merchant.address, 50_000_000n, 1_500_000n, 48_500_000n);

      expect(await tusd8.balanceOf(platform.address)).to.equal(1_500_000n);
      expect(await tusd8.balanceOf(merchant.address)).to.equal(48_500_000n);
      expect(await tusd8.balanceOf(await payGate.getAddress())).to.equal(0n);
    });

    it("splits net settlement across multiple recipients and honors per-intent fee override", async function () {
      const { tusd8, payGate, platform, merchant, affiliate, creator, payer } =
        await deployFixture();
      const now = BigInt(await time.latest());
      const id = hre.ethers.id("split-3way");

      // 100 tUSD8 with custom 5% (500 bps) platform fee -> 5 tUSD8 fee, 95 tUSD8 net
      // Splits: merchant 70%, affiliate 20%, creator 10%
      await createCanonicalCall(payGate, merchant, {
        id,
        amount: 100_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: true,
        customFeeBps: 500,
        splits: [
          { recipient: merchant.address, bps: 7_000 },
          { recipient: affiliate.address, bps: 2_000 },
          { recipient: creator.address, bps: 1_000 },
        ],
      });

      await payGate.connect(payer).pay(id);

      expect(await tusd8.balanceOf(platform.address)).to.equal(5_000_000n);
      expect(await tusd8.balanceOf(merchant.address)).to.equal(66_500_000n);
      expect(await tusd8.balanceOf(affiliate.address)).to.equal(19_000_000n);
      expect(await tusd8.balanceOf(creator.address)).to.equal(9_500_000n);
      expect(await tusd8.balanceOf(await payGate.getAddress())).to.equal(0n);
    });
  });

  describe("MON-109: Held refund window — payer self-refund, merchant partial refund & finalize", function () {
    it("holds funds for 60s demo window, then lets anyone finalize after window closes", async function () {
      const { tusd8, payGate, platform, merchant, payer, stranger } = await deployFixture();
      const now = BigInt(await time.latest());
      const id = hre.ethers.id("window-60s");

      await createCanonicalCall(payGate, merchant, {
        id,
        amount: 50_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 60n,
        payerRefundable: true,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      });

      await payGate.connect(payer).pay(id);
      expect((await payGate.getIntent(id)).status).to.equal(1n); // Paid
      expect(await tusd8.balanceOf(await payGate.getAddress())).to.equal(50_000_000n);

      await time.increase(60);

      await expect(payGate.connect(stranger).finalize(id))
        .to.emit(payGate, "IntentFinalized")
        .withArgs(id, merchant.address, 50_000_000n, 1_500_000n, 48_500_000n);

      expect((await payGate.getIntent(id)).status).to.equal(2n); // Finalized
      expect(await tusd8.balanceOf(platform.address)).to.equal(1_500_000n);
      expect(await tusd8.balanceOf(merchant.address)).to.equal(48_500_000n);
      expect(await tusd8.balanceOf(await payGate.getAddress())).to.equal(0n);
    });

    it("lets payer self-refund inside the window when payerRefundable is true", async function () {
      const { tusd8, payGate, merchant, payer } = await deployFixture();
      const now = BigInt(await time.latest());
      const id = hre.ethers.id("payer-refund");
      const payerBefore = await tusd8.balanceOf(payer.address);

      await createCanonicalCall(payGate, merchant, {
        id,
        amount: 40_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 60n,
        payerRefundable: true,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      });

      await payGate.connect(payer).pay(id);
      await expect(payGate.connect(payer).refund(id))
        .to.emit(payGate, "IntentRefunded")
        .withArgs(id, merchant.address, payer.address, 40_000_000n, 40_000_000n, payer.address);

      expect((await payGate.getIntent(id)).status).to.equal(3n); // Refunded
      expect(await tusd8.balanceOf(payer.address)).to.equal(payerBefore);
      expect(await tusd8.balanceOf(await payGate.getAddress())).to.equal(0n);
    });

    it("supports merchant partial refunds before finalize and settles the exact remaining balance", async function () {
      const { tusd8, payGate, platform, merchant, payer } = await deployFixture();
      const now = BigInt(await time.latest());
      const id = hre.ethers.id("partial-refund");
      const payerBefore = await tusd8.balanceOf(payer.address);

      await createCanonicalCall(payGate, merchant, {
        id,
        amount: 100_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 60n,
        payerRefundable: false,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      });

      await payGate.connect(payer).pay(id);

      // Merchant refunds 20 tUSD8 after window ends, BEFORE finalize is called
      await time.increase(75);
      await expect(payGate.connect(merchant).merchantRefund(id, 20_000_000n))
        .to.emit(payGate, "IntentRefunded")
        .withArgs(id, merchant.address, payer.address, 20_000_000n, 20_000_000n, merchant.address);

      // Remaining 80 tUSD8 settles: 3% fee = 2.4 tUSD8, 97% net = 77.6 tUSD8
      await payGate.finalize(id);

      expect(await tusd8.balanceOf(payer.address)).to.equal(payerBefore - 80_000_000n);
      expect(await tusd8.balanceOf(platform.address)).to.equal(2_400_000n);
      expect(await tusd8.balanceOf(merchant.address)).to.equal(77_600_000n);
      expect(await tusd8.balanceOf(await payGate.getAddress())).to.equal(0n);
    });
  });

  describe("MON-128: Spending mandates for autonomous payment agents", function () {
    it("grants an allowlisted mandate, lets the agent pay within period cap, and resets on next period", async function () {
      const { tusd8, payGate, merchant, payer, agent } = await deployFixture();
      const now = BigInt(await time.latest());
      const mandateId = hre.ethers.id("agent-mandate-1");

      await expect(
        payGate
          .connect(payer)
          .grantMandate(
            mandateId,
            agent.address,
            20_000_000n, // 20 tUSD8 per 60s period
            60n,
            now + 3600n,
            [merchant.address]
          )
      )
        .to.emit(payGate, "MandateGranted")
        .withArgs(mandateId, payer.address, agent.address, 20_000_000n, 60n, now + 3600n, true);

      const intent1 = hre.ethers.id("agent-order-1");
      const intent2 = hre.ethers.id("agent-order-2");
      for (const id of [intent1, intent2]) {
        await createCanonicalCall(payGate, merchant, {
          id,
          amount: 15_000_000n,
          metadataHash: hre.ethers.ZeroHash,
          expiry: now + 3600n,
          refundWindow: 0n,
          payerRefundable: false,
          useCustomFee: false,
          customFeeBps: 0,
          splits: [{ recipient: merchant.address, bps: 10_000 }],
        });
      }

      // Period 0: Agent pays 15 tUSD8 (within 20 tUSD8 cap) from payer's allowance
      await expect(payGate.connect(agent).payWithMandate(mandateId, intent1))
        .to.emit(payGate, "MandatePaid")
        .withArgs(
          mandateId,
          payer.address,
          agent.address,
          intent1,
          merchant.address,
          15_000_000n,
          15_000_000n
        );

      expect((await payGate.getMandate(mandateId)).remainingInPeriod).to.equal(5_000_000n);

      // Advance into Period 1 -> budget resets back to 20 tUSD8, so second 15 tUSD8 payment succeeds
      await time.increase(61);
      expect((await payGate.getMandate(mandateId)).remainingInPeriod).to.equal(20_000_000n);

      await payGate.connect(agent).payWithMandate(mandateId, intent2);
      expect(await tusd8.balanceOf(merchant.address)).to.equal(29_100_000n); // 97% of 30 tUSD8
    });
  });
});
