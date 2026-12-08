const { expect } = require("chai");
const hre = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("PayGate Attack Gallery (PRD §Attack gallery — 16/16 Vectors)", function () {
  const results = [];

  function recordRow(rowNum, attack, expectedResult) {
    results.push({ rowNum, attack, expectedResult, status: "PASS" });
  }

  after(function () {
    if (results.length > 0) {
      console.log("\n  === Attack Gallery Verification Summary ===");
      for (const r of results) {
        console.log(`  [${r.status}] #${String(r.rowNum).padStart(2, "0")}: ${r.attack}`);
      }
      console.log("");
    }
  });

  function createCanonicalCall(payGate, signer, params) {
    return payGate
      .connect(signer)
      [
        "createIntent((bytes32,uint256,bytes32,uint64,uint64,bool,bool,uint16,(address,uint16)[]))"
      ](params);
  }

  async function deployCoreFixture() {
    const [owner, platform, merchant, r2, r3, r4, r5, r6, payer, agent, attacker] =
      await hre.ethers.getSigners();

    const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
    const tusd8 = await MockERC20.deploy("Test USD8", "tUSD8", 6);

    const PayGate = await hre.ethers.getContractFactory("PayGate");
    const payGate = await PayGate.deploy(
      await tusd8.getAddress(),
      owner.address,
      platform.address
    );

    const Subscriptions = await hre.ethers.getContractFactory("Subscriptions");
    const subs = await Subscriptions.deploy(
      await tusd8.getAddress(),
      owner.address,
      platform.address
    );

    await tusd8.mint(payer.address, 500_000_000n);
    await tusd8.connect(payer).approve(await payGate.getAddress(), hre.ethers.MaxUint256);
    await tusd8.connect(payer).approve(await subs.getAddress(), hre.ethers.MaxUint256);

    return {
      tusd8,
      payGate,
      subs,
      owner,
      platform,
      merchant,
      recipients: [merchant, r2, r3, r4, r5, r6],
      payer,
      agent,
      attacker,
    };
  }

  it("Row 01: A malicious token re-enters during pay, refund or finalize -> second call reverts; balances unchanged", async function () {
    const [owner, platform, merchant, payer] = await hre.ethers.getSigners();

    const ReentrantToken = await hre.ethers.getContractFactory("ReentrantToken");
    const hookToken = await ReentrantToken.deploy(6);

    const PayGate = await hre.ethers.getContractFactory("PayGate");
    const payGate = await PayGate.deploy(
      await hookToken.getAddress(),
      owner.address,
      platform.address
    );
    const payGateAddr = await payGate.getAddress();

    await hookToken.mint(payer.address, 200_000_000n);
    await hookToken.connect(payer).approve(payGateAddr, hre.ethers.MaxUint256);

    const now = BigInt(await time.latest());
    const idPay = hre.ethers.id("reenter-pay");
    const idRefund = hre.ethers.id("reenter-refund");
    const idFinalize = hre.ethers.id("reenter-finalize");

    for (const id of [idPay, idRefund, idFinalize]) {
      await createCanonicalCall(payGate, merchant, {
        id,
        amount: 25_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 60n,
        payerRefundable: true,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      });
    }

    // 1a) Re-enter during pay() on transferFrom
    const payData = payGate.interface.encodeFunctionData("pay", [idPay]);
    await hookToken.armAttack(1, payGateAddr, payData); // 1 = OnTransferFrom
    const payerBeforePay = await hookToken.balanceOf(payer.address);
    await expect(payGate.connect(payer).pay(idPay)).to.be.revertedWithCustomError(
      hookToken,
      "ReentrantAttackBlocked"
    );
    expect(await hookToken.balanceOf(payer.address)).to.equal(payerBeforePay);
    expect(await hookToken.balanceOf(payGateAddr)).to.equal(0n);
    await hookToken.disarmAttack();

    // Pay normally for refund & finalize reentrancy tests
    await payGate.connect(payer).pay(idRefund);
    await payGate.connect(payer).pay(idFinalize);

    // 1b) Re-enter during refund() on transfer
    const refundData = payGate.interface.encodeFunctionData("refund", [idRefund]);
    await hookToken.armAttack(2, payGateAddr, refundData); // 2 = OnTransfer
    const gateBeforeRefund = await hookToken.balanceOf(payGateAddr);
    await expect(payGate.connect(payer).refund(idRefund)).to.be.revertedWithCustomError(
      hookToken,
      "ReentrantAttackBlocked"
    );
    expect(await hookToken.balanceOf(payGateAddr)).to.equal(gateBeforeRefund);
    await hookToken.disarmAttack();

    // 1c) Re-enter during finalize() on transfer
    await time.increase(61);
    const finalizeData = payGate.interface.encodeFunctionData("finalize", [idFinalize]);
    await hookToken.armAttack(2, payGateAddr, finalizeData); // 2 = OnTransfer
    const gateBeforeFinalize = await hookToken.balanceOf(payGateAddr);
    await expect(payGate.finalize(idFinalize)).to.be.revertedWithCustomError(
      hookToken,
      "ReentrantAttackBlocked"
    );
    expect(await hookToken.balanceOf(payGateAddr)).to.equal(gateBeforeFinalize);
    await hookToken.disarmAttack();

    recordRow(
      1,
      "A malicious token re-enters during pay, refund or finalize",
      "Second call reverts; balances unchanged"
    );
  });

  it("Row 02: Pay the same intent twice -> second payment reverts", async function () {
    const { payGate, merchant, payer } = await deployCoreFixture();
    const now = BigInt(await time.latest());
    const id = hre.ethers.id("double-pay");

    await createCanonicalCall(payGate, merchant, {
      id,
      amount: 10_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 60n,
      payerRefundable: true,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: merchant.address, bps: 10_000 }],
    });

    await payGate.connect(payer).pay(id);
    await expect(payGate.connect(payer).pay(id)).to.be.revertedWithCustomError(
      payGate,
      "InvalidIntentStatus"
    );

    recordRow(2, "Pay the same intent twice", "Second payment reverts");
  });

  it("Row 03: Pay after expiry -> reverts", async function () {
    const { payGate, merchant, payer } = await deployCoreFixture();
    const now = BigInt(await time.latest());
    const expiry = now + 30n;
    const id = hre.ethers.id("expired-pay");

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

    await time.increaseTo(expiry);
    await expect(payGate.connect(payer).pay(id)).to.be.revertedWithCustomError(
      payGate,
      "IntentIsExpired"
    );

    recordRow(3, "Pay after expiry", "Reverts");
  });

  it("Row 04: Pay with the wrong amount, or with a fee-on-transfer token -> reverts", async function () {
    const { tusd8, payGate, owner, platform, merchant, payer, attacker } =
      await deployCoreFixture();
    const now = BigInt(await time.latest());
    const idShort = hre.ethers.id("wrong-amount");

    await createCanonicalCall(payGate, merchant, {
      id: idShort,
      amount: 25_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 0n,
      payerRefundable: false,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: merchant.address, bps: 10_000 }],
    });

    // Wrong / short approved amount (24.999999 tUSD8 instead of 25.000000)
    await tusd8.mint(attacker.address, 25_000_000n);
    await tusd8.connect(attacker).approve(await payGate.getAddress(), 24_999_999n);
    await expect(payGate.connect(attacker).pay(idShort)).to.be.reverted;

    // Deflationary 1% fee-on-transfer token -> rejected by balance-delta check
    const FeeOnTransferToken = await hre.ethers.getContractFactory("FeeOnTransferToken");
    const taxed = await FeeOnTransferToken.deploy(100, 6); // 1% transfer tax
    const PayGate = await hre.ethers.getContractFactory("PayGate");
    const taxedGate = await PayGate.deploy(
      await taxed.getAddress(),
      owner.address,
      platform.address
    );

    await taxed.mint(payer.address, 100_000_000n);
    await taxed.connect(payer).approve(await taxedGate.getAddress(), hre.ethers.MaxUint256);

    const idTax = hre.ethers.id("fee-on-transfer");
    await createCanonicalCall(taxedGate, merchant, {
      id: idTax,
      amount: 25_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 0n,
      payerRefundable: false,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: merchant.address, bps: 10_000 }],
    });

    await expect(taxedGate.connect(payer).pay(idTax))
      .to.be.revertedWithCustomError(taxedGate, "ExactAmountRequired")
      .withArgs(25_000_000n, 24_750_000n);

    recordRow(
      4,
      "Pay with the wrong amount, or with a fee-on-transfer token",
      "Reverts"
    );
  });

  it("Row 05: Payer refunds after the window closes -> reverts", async function () {
    const { payGate, merchant, payer } = await deployCoreFixture();
    const now = BigInt(await time.latest());
    const id = hre.ethers.id("late-refund");

    await createCanonicalCall(payGate, merchant, {
      id,
      amount: 10_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 60n,
      payerRefundable: true,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: merchant.address, bps: 10_000 }],
    });

    await payGate.connect(payer).pay(id);
    await time.increase(60);

    await expect(payGate.connect(payer).refund(id)).to.be.revertedWithCustomError(
      payGate,
      "RefundWindowClosed"
    );

    recordRow(5, "Payer refunds after the window closes", "Reverts");
  });

  it("Row 06: Merchant refunds more than the remaining amount -> reverts", async function () {
    const { payGate, merchant, payer } = await deployCoreFixture();
    const now = BigInt(await time.latest());
    const id = hre.ethers.id("over-refund");

    await createCanonicalCall(payGate, merchant, {
      id,
      amount: 30_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 60n,
      payerRefundable: false,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: merchant.address, bps: 10_000 }],
    });

    await payGate.connect(payer).pay(id);
    await payGate.connect(merchant).merchantRefund(id, 20_000_000n); // 10 tUSD8 remaining

    await expect(
      payGate.connect(merchant).merchantRefund(id, 10_000_001n)
    ).to.be.revertedWithCustomError(payGate, "InvalidRefundAmount");

    recordRow(6, "Merchant refunds more than the remaining amount", "Reverts");
  });

  it("Row 07: Payer refunds, then someone calls finalize -> finalize reverts; no second payout", async function () {
    const { tusd8, payGate, merchant, platform, payer, attacker } = await deployCoreFixture();
    const now = BigInt(await time.latest());
    const id = hre.ethers.id("refund-then-finalize");

    await createCanonicalCall(payGate, merchant, {
      id,
      amount: 20_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 60n,
      payerRefundable: true,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: merchant.address, bps: 10_000 }],
    });

    await payGate.connect(payer).pay(id);
    await payGate.connect(payer).refund(id);

    await time.increase(61);
    await expect(payGate.connect(attacker).finalize(id)).to.be.revertedWithCustomError(
      payGate,
      "InvalidIntentStatus"
    );
    expect(await tusd8.balanceOf(merchant.address)).to.equal(0n);
    expect(await tusd8.balanceOf(platform.address)).to.equal(0n);

    recordRow(
      7,
      "Payer refunds, then someone calls finalize",
      "Finalize reverts; no second payout"
    );
  });

  it("Row 08: Finalize before the window ends, or twice -> reverts both times", async function () {
    const { payGate, merchant, payer } = await deployCoreFixture();
    const now = BigInt(await time.latest());
    const id = hre.ethers.id("early-double-finalize");

    await createCanonicalCall(payGate, merchant, {
      id,
      amount: 20_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 60n,
      payerRefundable: true,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: merchant.address, bps: 10_000 }],
    });

    await payGate.connect(payer).pay(id);

    // Early finalize reverts
    await expect(payGate.finalize(id)).to.be.revertedWithCustomError(
      payGate,
      "RefundWindowActive"
    );

    // Valid finalize after window
    await time.increase(60);
    await payGate.finalize(id);

    // Second finalize reverts
    await expect(payGate.finalize(id)).to.be.revertedWithCustomError(
      payGate,
      "InvalidIntentStatus"
    );

    recordRow(8, "Finalize before the window ends, or twice", "Reverts both times");
  });

  it("Row 09: Splits that do not sum to 10,000 bps, more than 5 recipients, or a fee above the cap -> reverts at creation", async function () {
    const { payGate, merchant, recipients } = await deployCoreFixture();
    const now = BigInt(await time.latest());

    // 9a) Splits summing to 9,999 != 10,000
    await expect(
      createCanonicalCall(payGate, merchant, {
        id: hre.ethers.id("bad-sum"),
        amount: 10_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [
          { recipient: recipients[0].address, bps: 5_000 },
          { recipient: recipients[1].address, bps: 4_999 },
        ],
      })
    ).to.be.revertedWithCustomError(payGate, "InvalidSplitSum");

    // 9b) 6 recipients (> MAX_RECIPIENTS = 5)
    await expect(
      createCanonicalCall(payGate, merchant, {
        id: hre.ethers.id("too-many-recipients"),
        amount: 10_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [
          { recipient: recipients[0].address, bps: 2_000 },
          { recipient: recipients[1].address, bps: 2_000 },
          { recipient: recipients[2].address, bps: 2_000 },
          { recipient: recipients[3].address, bps: 2_000 },
          { recipient: recipients[4].address, bps: 1_000 },
          { recipient: recipients[5].address, bps: 1_000 },
        ],
      })
    ).to.be.revertedWithCustomError(payGate, "InvalidSplitCount");

    // 9c) Per-intent fee override above 1,000 bps cap (e.g. 1,001 bps)
    await expect(
      createCanonicalCall(payGate, merchant, {
        id: hre.ethers.id("fee-over-cap"),
        amount: 10_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: true,
        customFeeBps: 1_001,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      })
    ).to.be.revertedWithCustomError(payGate, "FeeAboveCap");

    recordRow(
      9,
      "Splits that do not sum to 10,000 bps, more than 5 recipients, or a fee above the cap",
      "Reverts at creation"
    );
  });

  it("Row 10: Odd amounts such as 1 unit and 33.333333 tUSD8 -> payouts sum to the amount exactly; no dust left", async function () {
    const { tusd8, payGate, platform, merchant, recipients, payer } =
      await deployCoreFixture();
    const now = BigInt(await time.latest());
    const oddAmounts = [1n, 33_333_333n, 99_999_997n];

    for (let idx = 0; idx < oddAmounts.length; idx++) {
      const amt = oddAmounts[idx];
      const id = hre.ethers.id(`odd-amount-${idx}`);

      await createCanonicalCall(payGate, merchant, {
        id,
        amount: amt,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: true,
        customFeeBps: 333, // 3.33% prime-ish fee
        splits: [
          { recipient: recipients[0].address, bps: 3_334 },
          { recipient: recipients[1].address, bps: 3_333 },
          { recipient: recipients[2].address, bps: 3_333 },
        ],
      });

      const beforeTotal =
        (await tusd8.balanceOf(platform.address)) +
        (await tusd8.balanceOf(recipients[0].address)) +
        (await tusd8.balanceOf(recipients[1].address)) +
        (await tusd8.balanceOf(recipients[2].address));

      await payGate.connect(payer).pay(id);

      const afterTotal =
        (await tusd8.balanceOf(platform.address)) +
        (await tusd8.balanceOf(recipients[0].address)) +
        (await tusd8.balanceOf(recipients[1].address)) +
        (await tusd8.balanceOf(recipients[2].address));

      expect(afterTotal - beforeTotal).to.equal(amt);
      expect(await tusd8.balanceOf(await payGate.getAddress())).to.equal(0n);
    }

    recordRow(
      10,
      "Odd amounts such as 1 unit and 33.333333 tUSD8",
      "Payouts sum to the amount exactly; no dust left"
    );
  });

  it("Row 11: Pull before due, after cancel, or after missed periods -> no charge, no back-charging", async function () {
    const { tusd8, subs, merchant, payer, attacker } = await deployCoreFixture();

    await subs
      .connect(merchant)
      .createSimplePlan(10_000_000n, 60n, 3, hre.ethers.id("plan:no-backcharge"));
    const [planId] = await subs.plansOf(merchant.address);

    await subs.connect(payer).subscribe(planId);
    const [subId] = await subs.subscriptionsOf(payer.address);

    // 11a) Pull before due reverts
    await expect(subs.connect(attacker).pull(subId)).to.be.revertedWithCustomError(
      subs,
      "PullNotDue"
    );

    // 11b) Jump forward 5 intervals (300s -> 4 missed periods): pulls ONLY 1x 10 tUSD8, and immediate second pull reverts!
    const payerBefore = await tusd8.balanceOf(payer.address);
    await time.increase(300);
    await subs.connect(attacker).pull(subId);
    expect(payerBefore - (await tusd8.balanceOf(payer.address))).to.equal(10_000_000n);

    await expect(subs.connect(attacker).pull(subId)).to.be.revertedWithCustomError(
      subs,
      "PullNotDue"
    );

    // 11c) Cancel, advance past due, and verify pull reverts with zero charge
    await subs.connect(payer).cancel(subId);
    await time.increase(120);
    await expect(subs.connect(attacker).pull(subId)).to.be.revertedWithCustomError(
      subs,
      "SubscriptionNotActive"
    );

    recordRow(
      11,
      "Pull before due, after cancel, or after missed periods",
      "No charge, no back-charging"
    );
  });

  it("Row 12: Pull with too little allowance or balance -> PullFailed emitted, no revert; lapse at the limit", async function () {
    const { tusd8, subs, merchant, payer, attacker } = await deployCoreFixture();

    await subs
      .connect(merchant)
      .createSimplePlan(10_000_000n, 60n, 3, hre.ethers.id("plan:lapse"));
    const [planId] = await subs.plansOf(merchant.address);

    await subs.connect(payer).subscribe(planId);
    const [subId] = await subs.subscriptionsOf(payer.address);

    // Failure 1: short allowance
    await tusd8.connect(payer).approve(await subs.getAddress(), 5_000_000n);
    await time.increase(60);
    await expect(subs.connect(attacker).pull(subId)).to.emit(subs, "PullFailed");
    expect((await subs.getSubscription(subId)).failures).to.equal(1n);
    expect((await subs.getSubscription(subId)).status).to.equal(0n); // Active

    // Failure 2: restore allowance, drain token balance below 10 tUSD8
    await tusd8.connect(payer).approve(await subs.getAddress(), hre.ethers.MaxUint256);
    const bal = await tusd8.balanceOf(payer.address);
    await tusd8.connect(payer).transfer(attacker.address, bal - 2_000_000n);
    await time.increase(60);
    await expect(subs.connect(attacker).pull(subId)).to.emit(subs, "PullFailed");
    expect((await subs.getSubscription(subId)).failures).to.equal(2n);
    expect((await subs.getSubscription(subId)).status).to.equal(0n); // Active

    // Failure 3: hits maxFailures (3) -> emits PullFailed AND SubscriptionLapsed without reverting
    await time.increase(60);
    await expect(subs.connect(attacker).pull(subId))
      .to.emit(subs, "PullFailed")
      .and.to.emit(subs, "SubscriptionLapsed")
      .withArgs(subId, merchant.address, payer.address, 3);

    expect((await subs.getSubscription(subId)).status).to.equal(2n); // Lapsed

    // Subsequent pulls on lapsed subscription revert
    await time.increase(60);
    await expect(subs.connect(attacker).pull(subId)).to.be.revertedWithCustomError(
      subs,
      "SubscriptionNotActive"
    );

    recordRow(
      12,
      "Pull with too little allowance or balance",
      "PullFailed emitted, no revert; lapse at the limit"
    );
  });

  it("Row 13: Non-owner changes the fee; owner tries to move user funds -> first reverts; ABI has no function for the second", async function () {
    const { tusd8, payGate, subs, owner, merchant, payer, attacker } =
      await deployCoreFixture();

    await expect(
      payGate.connect(attacker).setPlatformFee(attacker.address, 200)
    ).to.be.revertedWithCustomError(payGate, "OwnableUnauthorizedAccount");

    await expect(
      subs.connect(attacker).setPlatformFee(attacker.address, 200)
    ).to.be.revertedWithCustomError(subs, "OwnableUnauthorizedAccount");

    // Lock 50 tUSD8 inside PayGate's held refund window
    const now = BigInt(await time.latest());
    const id = hre.ethers.id("custody-check");
    await createCanonicalCall(payGate, merchant, {
      id,
      amount: 50_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 3600n,
      payerRefundable: true,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: merchant.address, bps: 10_000 }],
    });
    await payGate.connect(payer).pay(id);
    expect(await tusd8.balanceOf(await payGate.getAddress())).to.equal(50_000_000n);

    // Inspect all callable functions on PayGate & Subscriptions ABIs: zero sweep/withdraw/rescue/drain functions exist
    const forbiddenNames = [
      "withdraw",
      "sweep",
      "rescue",
      "drain",
      "emergencyWithdraw",
      "recoverERC20",
      "adminTransfer",
    ];
    for (const contract of [payGate, subs]) {
      const fnNames = contract.interface.fragments
        .filter((f) => f.type === "function")
        .map((f) => f.name);
      for (const bad of forbiddenNames) {
        expect(fnNames).to.not.include(bad);
      }
    }

    // Even owner calling refund or merchantRefund on someone else's held intent reverts
    await expect(payGate.connect(owner).refund(id)).to.be.revertedWithCustomError(
      payGate,
      "NotPayer"
    );
    await expect(
      payGate.connect(owner).merchantRefund(id, 1_000_000n)
    ).to.be.revertedWithCustomError(payGate, "NotMerchant");

    recordRow(
      13,
      "Non-owner changes the fee; owner tries to move user funds",
      "First reverts; the ABI has no function for the second"
    );
  });

  it("Row 14: Agent pays more than the mandate's cap for the period -> reverts", async function () {
    const { payGate, merchant, payer, agent } = await deployCoreFixture();
    const now = BigInt(await time.latest());
    const mandateId = hre.ethers.id("cap-mandate");

    await payGate
      .connect(payer)
      .grantMandate(mandateId, agent.address, 20_000_000n, 300n, now + 3600n, []);

    const id1 = hre.ethers.id("cap-intent-1");
    const id2 = hre.ethers.id("cap-intent-2");
    for (const [id, amt] of [
      [id1, 15_000_000n],
      [id2, 6_000_000n],
    ]) {
      await createCanonicalCall(payGate, merchant, {
        id,
        amount: amt,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      });
    }

    await payGate.connect(agent).payWithMandate(mandateId, id1); // 15 / 20 used

    // 15 + 6 = 21 > 20 cap -> reverts
    await expect(payGate.connect(agent).payWithMandate(mandateId, id2))
      .to.be.revertedWithCustomError(payGate, "MandateCapExceeded")
      .withArgs(mandateId, 6_000_000n, 5_000_000n);

    recordRow(14, "Agent pays more than the mandate's cap for the period", "Reverts");
  });

  it("Row 15: Agent pays after the mandate expires or after the payer revokes it -> reverts", async function () {
    const { payGate, merchant, payer, agent } = await deployCoreFixture();
    const now = BigInt(await time.latest());

    const revokeMandateId = hre.ethers.id("revoke-mandate");
    const expireMandateId = hre.ethers.id("expire-mandate");

    await payGate
      .connect(payer)
      .grantMandate(revokeMandateId, agent.address, 50_000_000n, 60n, now + 3600n, []);
    await payGate
      .connect(payer)
      .grantMandate(expireMandateId, agent.address, 50_000_000n, 60n, now + 45n, []);

    const id1 = hre.ethers.id("after-revoke-intent");
    const id2 = hre.ethers.id("after-expiry-intent");
    for (const id of [id1, id2]) {
      await createCanonicalCall(payGate, merchant, {
        id,
        amount: 10_000_000n,
        metadataHash: hre.ethers.ZeroHash,
        expiry: now + 3600n,
        refundWindow: 0n,
        payerRefundable: false,
        useCustomFee: false,
        customFeeBps: 0,
        splits: [{ recipient: merchant.address, bps: 10_000 }],
      });
    }

    // 15a) Payer revokes -> immediate refusal
    await expect(payGate.connect(payer).revoke(revokeMandateId))
      .to.emit(payGate, "MandateRevoked")
      .withArgs(revokeMandateId, payer.address, agent.address);

    await expect(
      payGate.connect(agent).payWithMandate(revokeMandateId, id1)
    ).to.be.revertedWithCustomError(payGate, "MandateIsRevoked");

    // 15b) Mandate expires -> refusal
    await time.increase(50);
    await expect(
      payGate.connect(agent).payWithMandate(expireMandateId, id2)
    ).to.be.revertedWithCustomError(payGate, "MandateExpired");

    recordRow(
      15,
      "Agent pays after the mandate expires or after the payer revokes it",
      "Reverts"
    );
  });

  it("Row 16: Agent pays a merchant not on the allowlist, or someone other than the spender uses the mandate -> reverts", async function () {
    const { payGate, merchant, recipients, payer, agent, attacker } =
      await deployCoreFixture();
    const unauthorizedMerchant = recipients[1];
    const now = BigInt(await time.latest());
    const mandateId = hre.ethers.id("allowlist-mandate");

    await payGate
      .connect(payer)
      .grantMandate(mandateId, agent.address, 50_000_000n, 60n, now + 3600n, [
        merchant.address,
      ]);

    const allowedIntent = hre.ethers.id("allowed-merchant-intent");
    const disallowedIntent = hre.ethers.id("disallowed-merchant-intent");

    await createCanonicalCall(payGate, merchant, {
      id: allowedIntent,
      amount: 10_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 0n,
      payerRefundable: false,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: merchant.address, bps: 10_000 }],
    });

    await createCanonicalCall(payGate, unauthorizedMerchant, {
      id: disallowedIntent,
      amount: 10_000_000n,
      metadataHash: hre.ethers.ZeroHash,
      expiry: now + 3600n,
      refundWindow: 0n,
      payerRefundable: false,
      useCustomFee: false,
      customFeeBps: 0,
      splits: [{ recipient: unauthorizedMerchant.address, bps: 10_000 }],
    });

    // 16a) Stranger (not mandate spender) attempts to use mandate
    await expect(
      payGate.connect(attacker).payWithMandate(mandateId, allowedIntent)
    ).to.be.revertedWithCustomError(payGate, "NotMandateSpender");

    // 16b) Authorized agent attempts to pay a merchant outside the allowlist
    await expect(
      payGate.connect(agent).payWithMandate(mandateId, disallowedIntent)
    ).to.be.revertedWithCustomError(payGate, "MerchantNotAllowed");

    recordRow(
      16,
      "Agent pays a merchant not on the allowlist, or someone other than the spender uses the mandate",
      "Reverts"
    );
  });
});
