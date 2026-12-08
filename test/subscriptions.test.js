const { expect } = require("chai");
const hre = require("hardhat");
const { time } = require("@nomicfoundation/hardhat-network-helpers");

describe("Subscriptions — Plans, Immediate First Pull, Non-Reverting Failures & Lapse (MON-114)", function () {
  async function deploySubsFixture() {
    const [owner, platform, merchant, partner, subscriber, keeper] =
      await hre.ethers.getSigners();

    const MockERC20 = await hre.ethers.getContractFactory("MockERC20");
    const tusd8 = await MockERC20.deploy("Test USD8", "tUSD8", 6);

    const Subscriptions = await hre.ethers.getContractFactory("Subscriptions");
    const subs = await Subscriptions.deploy(
      await tusd8.getAddress(),
      owner.address,
      platform.address
    );

    await tusd8.mint(subscriber.address, 500_000_000n); // 500 tUSD8
    await tusd8.connect(subscriber).approve(await subs.getAddress(), hre.ethers.MaxUint256);

    return { tusd8, subs, owner, platform, merchant, partner, subscriber, keeper };
  }

  it("creates a split plan, executes the first pull immediately on subscribe, and pulls on schedule", async function () {
    const { tusd8, subs, platform, merchant, partner, subscriber, keeper } =
      await deploySubsFixture();

    const planId = hre.ethers.id("pro-plan-60s");
    await expect(
      subs.connect(merchant).createPlan({
        planId,
        amount: 10_000_000n, // 10 tUSD8 / 60s
        interval: 60n,
        maxFailures: 0, // defaults to 3
        metadataHash: hre.ethers.id("plan:pro"),
        useCustomFee: false,
        customFeeBps: 0,
        splits: [
          { recipient: merchant.address, bps: 8_000 },
          { recipient: partner.address, bps: 2_000 },
        ],
      })
    ).to.emit(subs, "PlanCreated");

    const plan = await subs.getPlan(planId);
    expect(plan.maxFailures).to.equal(3n);

    // Subscribe executes first pull immediately (10 tUSD8 -> 0.3 fee, 7.76 merchant, 1.94 partner)
    const subTx = await subs.connect(subscriber).subscribe(planId);
    const subReceipt = await subTx.wait();
    const subIds = await subs.subscriptionsOf(subscriber.address);
    expect(subIds.length).to.equal(1);
    const subId = subIds[0];
    expect(subReceipt.status).to.equal(1);

    expect(await tusd8.balanceOf(platform.address)).to.equal(300_000n);
    expect(await tusd8.balanceOf(merchant.address)).to.equal(7_760_000n);
    expect(await tusd8.balanceOf(partner.address)).to.equal(1_940_000n);

    // Next pull after 60s interval by permissionless keeper
    await time.increase(60);
    await expect(subs.connect(keeper).pull(subId)).to.emit(subs, "PullSucceeded");

    expect(await tusd8.balanceOf(platform.address)).to.equal(600_000n);
    expect(await tusd8.balanceOf(merchant.address)).to.equal(15_520_000n);
    expect(await tusd8.balanceOf(partner.address)).to.equal(3_880_000n);
  });

  it("resets failure counter when a subscriber restores allowance before hitting maxFailures", async function () {
    const { tusd8, subs, merchant, subscriber, keeper } = await deploySubsFixture();

    await subs
      .connect(merchant)
      .createSimplePlan(10_000_000n, 60n, 3, hre.ethers.id("plan:starter"));
    const [planId] = await subs.plansOf(merchant.address);

    await subs.connect(subscriber).subscribe(planId);
    const [subId] = await subs.subscriptionsOf(subscriber.address);

    // Drain allowance -> pull emits PullFailed without reverting (failures = 1)
    await tusd8.connect(subscriber).approve(await subs.getAddress(), 0n);
    await time.increase(60);
    await expect(subs.connect(keeper).pull(subId)).to.emit(subs, "PullFailed");
    expect((await subs.getSubscription(subId)).failures).to.equal(1n);

    // Restore allowance -> next due pull succeeds and resets failures to 0
    await tusd8.connect(subscriber).approve(await subs.getAddress(), hre.ethers.MaxUint256);
    await time.increase(60);
    await expect(subs.connect(keeper).pull(subId)).to.emit(subs, "PullSucceeded");
    expect((await subs.getSubscription(subId)).failures).to.equal(0n);
  });

  it("allows subscriber to cancel at any time and emits SubscriptionCancelled", async function () {
    const { subs, merchant, subscriber } = await deploySubsFixture();

    await subs
      .connect(merchant)
      .createSimplePlan(10_000_000n, 60n, 3, hre.ethers.id("plan:basic"));
    const [planId] = await subs.plansOf(merchant.address);
    await subs.connect(subscriber).subscribe(planId);
    const [subId] = await subs.subscriptionsOf(subscriber.address);

    await expect(subs.connect(subscriber).cancel(subId))
      .to.emit(subs, "SubscriptionCancelled")
      .withArgs(subId, merchant.address, subscriber.address);

    expect((await subs.getSubscription(subId)).status).to.equal(1n); // Cancelled
  });
});
