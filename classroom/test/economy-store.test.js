"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");
const SHARED = require("../public/fps3d-map");
const { createEconomyStore, SOFT_PITY_THRESHOLD } = require("../economy_store");

function makeTempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), "chatroom-eco-"));
}

test("shared catalog defines rarities, wears, 50+ skins, 5 cases with 1-to-1 exclusive knives and without PvE weapons, and recycle values", () => {
  assert.ok(Object.keys(SHARED.SKINS).length >= 60, `expected >=60 skins, got ${Object.keys(SHARED.SKINS).length}`);
  assert.equal(SHARED.DEFAULT_KEY_PRICE_POINTS, 50);
  assert.equal(SHARED.DEFAULT_CASE_PRICE_POINTS, 80);
  assert.ok(Object.keys(SHARED.CASES).length >= 5);
  assert.ok(SHARED.CASES.case_dust2_classic);
  assert.ok(SHARED.CASES.case_mirage_legend);
  assert.ok(SHARED.CASES.case_cyber_reactor);
  assert.ok(SHARED.CASES.case_crimson_abyss);
  assert.ok(SHARED.CASES.case_imperial_vault);
  const seenExclusiveKnives = new Set();
  for (const c of Object.values(SHARED.CASES)) {
    assert.equal(c.pricePoints, 80, `case ${c.id} should cost 80 points`);
    for (const pool of Object.values(c.pools || {})) {
      for (const entry of pool) {
        assert.ok(SHARED.WEAPONS[entry.weaponId], `missing weapon ${entry.weaponId}`);
        assert.ok(SHARED.SKINS[entry.skinId], `missing skin ${entry.skinId}`);
        assert.ok(!SHARED.WEAPONS[entry.weaponId].pveOnly, `PvE weapon ${entry.weaponId} must not be in case pools`);
      }
    }
    const rareKnives = new Set((c.pools?.exceedingly_rare || []).map((entry) => entry.weaponId));
    assert.equal(rareKnives.size, 1, `case ${c.id} must drop exactly 1 knife type, got: ${Array.from(rareKnives).join(",")}`);
    const exclusiveKnifeId = Array.from(rareKnives)[0];
    assert.equal(SHARED.isKnifeWeapon(exclusiveKnifeId), true, `${exclusiveKnifeId} must be a knife weapon`);
    assert.equal(c.exclusiveKnife, exclusiveKnifeId, `case ${c.id} exclusiveKnife mismatch`);
    assert.ok(!seenExclusiveKnives.has(exclusiveKnifeId), `duplicate exclusive knife ${exclusiveKnifeId} across cases`);
    seenExclusiveKnives.add(exclusiveKnifeId);
  }
  assert.deepEqual(
    Array.from(seenExclusiveKnives).sort(),
    ["butterfly", "knife", "m9", "skeleton", "stiletto"]
  );
  assert.equal(SHARED.isWeaponFreeToUse("ak47"), true);
  assert.equal(SHARED.isWeaponFreeToUse("knife"), true);
  assert.equal(SHARED.isWeaponFreeToUse("butterfly"), false);
  assert.equal(SHARED.isWeaponFreeToUse("m9"), false);
  assert.equal(SHARED.isWeaponFreeToUse("skeleton"), false);
  assert.equal(SHARED.isWeaponFreeToUse("stiletto"), false);

  assert.equal(SHARED.getWearByFloat(0.03).id, "FN");
  assert.equal(SHARED.getWearByFloat(0.11).id, "MW");
  assert.equal(SHARED.getWearByFloat(0.24).id, "FT");
  assert.equal(SHARED.getWearByFloat(0.41).id, "WW");
  assert.equal(SHARED.getWearByFloat(0.75).id, "BS");

  assert.ok(SHARED.getRecycleValue("covert", "FN", true) > SHARED.getRecycleValue("covert", "FT", false));
  assert.ok(SHARED.getRecycleValue("exceedingly_rare", "FT", false) >= 500);
});

test("class drop grant persists across store reload and claims points-only idempotently", () => {
  const dir = makeTempDir();
  // Deterministic rng returning 0.5 (basePoints=80, no x2)
  const store1 = createEconomyStore({ dataDir: dir, writeDebounceMs: 0, rng: () => 0.5 });
  store1.loadInitialState();

  const granted = store1.grantClassDrop(["stu_1", "stu_2"], {
    reason: "第1课完成",
    grantedBy: "张老师"
  });
  assert.equal(granted.grantedCount, 2);
  assert.equal(granted.dropsByUserId.stu_1.points, 80);
  assert.equal(granted.dropsByUserId.stu_1.caseId, null);
  assert.equal(granted.dropsByUserId.stu_1.bonusSkin, null);

  // Reload from disk
  const store2 = createEconomyStore({ dataDir: dir, writeDebounceMs: 0, rng: () => 0.5 });
  store2.loadInitialState();
  const snapBefore = store2.getUserSnapshot("stu_1");
  assert.equal(snapBefore.pendingDrops.length, 1);
  assert.equal(snapBefore.points, 0);

  const claimed = store2.claimDrops("stu_1");
  assert.equal(claimed.ok, true);
  assert.equal(claimed.totalPoints, 80);
  assert.equal(claimed.snapshot.points, 80);
  assert.equal(claimed.snapshot.totalCases, 0);
  assert.equal(Object.keys(claimed.casesGained).length, 0);
  assert.equal(claimed.skinsGained.length, 0);
  assert.equal(claimed.snapshot.pendingDrops.length, 0);

  // Double claim fails cleanly
  const again = store2.claimDrops("stu_1");
  assert.equal(again.ok, false);
  assert.equal(again.code, "NO_PENDING_DROPS");

  fs.rmSync(dir, { recursive: true, force: true });
});

test("buyKeys, buyCases, openCase 55-slot reel, soft pity at 25th open, equip, and recycle work atomically", () => {
  const dir = makeTempDir();
  // rng = 0.01 always rolls milspec (blue) unless pity triggers, and triggers StatTrak (< 0.1)
  const store = createEconomyStore({ dataDir: dir, writeDebounceMs: 0, rng: () => 0.01 });
  store.loadInitialState();

  // Insufficient points rejected for keys and cases
  const buyFail = store.buyKeys("stu_pity", 1);
  assert.equal(buyFail.ok, false);
  assert.equal(buyFail.code, "INSUFFICIENT_POINTS");
  const buyCaseFail = store.buyCases("stu_pity", "case_dust2_classic", 1);
  assert.equal(buyCaseFail.ok, false);
  assert.equal(buyCaseFail.code, "INSUFFICIENT_POINTS");

  store.adjustPoints("stu_pity", 5000);
  const buyOk = store.buyKeys("stu_pity", 20);
  assert.equal(buyOk.ok, true);
  assert.equal(buyOk.keys, 20);
  assert.equal(buyOk.totalCost, 1000);
  assert.equal(buyOk.points, 4000);

  // Buy 25 classic cases using points (20 + 5)
  const buyCases1 = store.buyCases("stu_pity", "case_dust2_classic", 20);
  assert.equal(buyCases1.ok, true);
  assert.equal(buyCases1.unitPrice, 80);
  const buyCases2 = store.buyCases("stu_pity", "case_dust2_classic", 5);
  assert.equal(buyCases2.ok, true);
  assert.equal(buyCases2.caseCount, 25);
  assert.equal(buyCases2.unitPrice, 80);
  assert.equal(buyCases2.points, 4000 - 25 * 80);

  // Every case in shop costs 80 points per case
  store.adjustPoints("stu_all_cases", 500);
  for (const caseId of Object.keys(SHARED.CASES)) {
    const res = store.buyCases("stu_all_cases", caseId, 1);
    assert.equal(res.ok, true);
    assert.equal(res.unitPrice, 80);
    assert.equal(res.totalCost, 80);
  }
  assert.equal(store.getUserSnapshot("stu_all_cases").points, 500 - Object.keys(SHARED.CASES).length * 80);

  // First 24 opens should be milspec and build pityCounter
  for (let i = 0; i < SOFT_PITY_THRESHOLD; i++) {
    const res = store.openCase("stu_pity", "case_dust2_classic", { autoBuyKey: true });
    assert.equal(res.ok, true);
    assert.equal(res.wonItem.rarity, "milspec");
    assert.equal(res.triggeredPity, false);
    assert.equal(res.reelItems.length, 55);
    assert.equal(res.winIndex, 45);
    assert.equal(res.reelItems[45].weaponId, res.wonItem.weaponId);
    assert.equal(res.reelItems[45].skinId, res.wonItem.skinId);
  }
  assert.equal(store.getUserSnapshot("stu_pity").pityCounter, SOFT_PITY_THRESHOLD);

  // 25th open triggers soft pity -> exceedingly_rare (since rng=0.01 < 0.25) and resets pityCounter
  const pityRes = store.openCase("stu_pity", "case_dust2_classic", { autoBuyKey: true });
  assert.equal(pityRes.ok, true);
  assert.equal(pityRes.triggeredPity, true);
  assert.equal(pityRes.wonItem.rarity, "exceedingly_rare");
  assert.equal(pityRes.snapshot.pityCounter, 0);
  assert.equal(pityRes.wonItem.statTrak, true);

  // Equip the pity gold knife and verify incrementStatTrak + recycle
  const eqRes = store.equipItem("stu_pity", { itemId: pityRes.wonItem.itemId });
  assert.equal(eqRes.ok, true);
  assert.equal(eqRes.snapshot.equipped[pityRes.wonItem.weaponId], pityRes.wonItem.itemId);

  const stTick = store.incrementStatTrak("stu_pity", pityRes.wonItem.itemId);
  assert.equal(stTick.statTrakKills, 1);

  const ptsBeforeRecycle = store.getUserSnapshot("stu_pity").points;
  const recRes = store.recycleItems("stu_pity", [pityRes.wonItem.itemId]);
  assert.equal(recRes.ok, true);
  assert.equal(recRes.recycledCount, 1);
  assert.ok(recRes.pointsEarned >= 600);
  assert.equal(recRes.points, ptsBeforeRecycle + recRes.pointsEarned);
  assert.equal(recRes.snapshot.equipped[pityRes.wonItem.weaponId], undefined);

  fs.rmSync(dir, { recursive: true, force: true });
});

test("resolveAuthorizedLoadout enforces knife & skin ownership while allowing free defaults", () => {
  const dir = makeTempDir();
  // rng = 0.99 rolls exceedingly_rare? Actually rng=0.99 rolls exceedingly_rare in classroom!
  const store = createEconomyStore({ dataDir: dir, writeDebounceMs: 0, rng: () => 0.99 });
  store.loadInitialState();

  // Student with empty inventory cannot equip butterfly/m9 or asiimov/dragon
  const unauth = store.resolveAuthorizedLoadout(
    "stu_empty",
    { primary: "ak47", secondary: "deagle", melee: "butterfly" },
    { ak47: "asiimov", knife: "fade", butterfly: "emerald" }
  );
  assert.equal(unauth.loadout.melee, "knife");
  assert.equal(unauth.skins.ak47, "default");
  assert.equal(unauth.skins.knife, "default");

  // Buy & open mirage legend case with rng=0.99 -> wins exceedingly_rare butterfly/m9 knife
  store.adjustPoints("stu_rich", 1000);
  store.buyCases("stu_rich", "case_mirage_legend", 1);
  const openRes = store.openCase("stu_rich", "case_mirage_legend", { autoBuyKey: true });
  assert.equal(openRes.ok, true);
  assert.equal(openRes.wonItem.rarity, "exceedingly_rare");
  store.equipItem("stu_rich", { itemId: openRes.wonItem.itemId });

  const auth = store.resolveAuthorizedLoadout(
    "stu_rich",
    { primary: "ak47", secondary: "deagle", melee: openRes.wonItem.weaponId },
    { [openRes.wonItem.weaponId]: openRes.wonItem.skinId, ak47: "dragon" }
  );
  assert.equal(auth.loadout.melee, openRes.wonItem.weaponId);
  assert.equal(auth.skins[openRes.wonItem.weaponId], openRes.wonItem.skinId);
  assert.equal(auth.skins.ak47, "default"); // still unowned

  fs.rmSync(dir, { recursive: true, force: true });
});

test("teacher unlimited points and setCaseCounts work with zero point balance", () => {
  const dir = makeTempDir();
  const store = createEconomyStore({
    dataDir: dir,
    writeDebounceMs: 0,
    rng: () => 0.4,
    isUnlimitedUser: (uid) => uid === "usr_teacher_admin"
  });
  store.loadInitialState();

  const snapInit = store.getUserSnapshot("usr_teacher_admin");
  assert.equal(snapInit.unlimitedPoints, true);
  assert.equal(snapInit.points, 0);

  // Teacher can set own case counts (clamped 0..999)
  const setRes = store.setCaseCounts("usr_teacher_admin", {
    case_dust2_classic: 5,
    case_mirage_legend: 1200
  });
  assert.equal(setRes.ok, true);
  assert.equal(setRes.cases.case_dust2_classic, 5);
  assert.equal(setRes.cases.case_mirage_legend, 999);

  // Teacher buys keys with 0 points without deducting or failing
  const buyRes = store.buyKeys("usr_teacher_admin", 3);
  assert.equal(buyRes.ok, true);
  assert.equal(buyRes.totalCost, 0);
  assert.equal(buyRes.keys, 3);

  // Teacher opens case even after exhausting keys (0 keys, 0 points)
  store.openCase("usr_teacher_admin", "case_dust2_classic");
  store.openCase("usr_teacher_admin", "case_dust2_classic");
  store.openCase("usr_teacher_admin", "case_dust2_classic");
  assert.equal(store.getUserSnapshot("usr_teacher_admin").keys, 0);

  const openFree = store.openCase("usr_teacher_admin", "case_dust2_classic");
  assert.equal(openFree.ok, true);
  assert.equal(openFree.snapshot.cases.case_dust2_classic, 1);

  fs.rmSync(dir, { recursive: true, force: true });
});

test("fuseSkins performs 5-in-1 tier upgrades and blocks covert/knife fusion", () => {
  const dir = makeTempDir();
  // rng = 0.01 -> opens milspec until pity; let's open 20 cases with 24 pity reset via covert/gold or controlled rng
  let rollVal = 0.01;
  const store = createEconomyStore({ dataDir: dir, writeDebounceMs: 0, rng: () => rollVal });
  store.loadInitialState();

  store.adjustPoints("stu_fuse", 10000);
  store.buyCases("stu_fuse", "case_dust2_classic", 20);
  store.buyKeys("stu_fuse", 20);

  // Open 15 milspec skins (before pity at 24)
  for (let i = 0; i < 15; i++) {
    const r = store.openCase("stu_fuse", "case_dust2_classic");
    assert.equal(r.ok, true);
    assert.equal(r.wonItem.rarity, "milspec");
  }

  const snap1 = store.getUserSnapshot("stu_fuse");
  const blueIds = snap1.inventory.filter((it) => it.rarity === "milspec").map((it) => it.itemId);
  assert.equal(blueIds.length, 15);

  // Count != 5 rejected
  const badCount = store.fuseSkins("stu_fuse", blueIds.slice(0, 4));
  assert.equal(badCount.ok, false);
  assert.equal(badCount.code, "INVALID_FUSION_COUNT");

  // Equip one input skin then fuse 5 milspec -> 1 restricted (and clears equipped reference)
  store.equipItem("stu_fuse", { itemId: blueIds[0] });
  const fuse1 = store.fuseSkins("stu_fuse", blueIds.slice(0, 5));
  assert.equal(fuse1.ok, true);
  assert.equal(fuse1.targetRarity, "restricted");
  assert.equal(fuse1.resultItem.rarity, "restricted");
  assert.equal(SHARED.isKnifeWeapon(fuse1.resultItem.weaponId), false);
  assert.equal(fuse1.snapshot.equipped[fuse1.consumedItems[0].weaponId], undefined);
  assert.equal(fuse1.snapshot.inventory.length, 11);

  // Mix restricted + milspec rejected
  const mixedIds = [fuse1.resultItem.itemId, ...blueIds.slice(5, 9)];
  const mismatch = store.fuseSkins("stu_fuse", mixedIds);
  assert.equal(mismatch.ok, false);
  assert.equal(mismatch.code, "RARITY_MISMATCH");

  // Fuse remaining 10 milspec into 2 more restricted -> 3 total, then verify classified -> covert and covert/knife rejection
  const fuse2 = store.fuseSkins("stu_fuse", blueIds.slice(5, 10));
  const fuse3 = store.fuseSkins("stu_fuse", blueIds.slice(10, 15));
  assert.equal(fuse2.ok, true);
  assert.equal(fuse3.ok, true);

  // Roll 5 covert skins directly (classroom covert threshold: rng=0.96 -> covert; 0.99 -> exceedingly_rare)
  store.buyCases("stu_fuse", "case_dust2_classic", 10);
  store.buyKeys("stu_fuse", 10);
  rollVal = 0.96;
  const covertIds = [];
  for (let i = 0; i < 5; i++) {
    const r = store.openCase("stu_fuse", "case_dust2_classic");
    assert.equal(r.wonItem.rarity, "covert");
    covertIds.push(r.wonItem.itemId);
  }
  const covertBlocked = store.fuseSkins("stu_fuse", covertIds);
  assert.equal(covertBlocked.ok, false);
  assert.equal(covertBlocked.code, "MAX_FUSION_RARITY");

  // Roll 5 knives and verify knives cannot be used in fusion
  rollVal = 0.99;
  const knifeIds = [];
  for (let i = 0; i < 5; i++) {
    const r = store.openCase("stu_fuse", "case_dust2_classic");
    assert.equal(r.wonItem.rarity, "exceedingly_rare");
    assert.equal(SHARED.isKnifeWeapon(r.wonItem.weaponId), true);
    knifeIds.push(r.wonItem.itemId);
  }
  const knifeBlocked = store.fuseSkins("stu_fuse", knifeIds);
  assert.equal(knifeBlocked.ok, false);
  assert.equal(knifeBlocked.code, "KNIFE_NOT_ALLOWED");

  fs.rmSync(dir, { recursive: true, force: true });
});

test("skin market supports escrow listing, reprice, cancel restore, persistence reload, and atomic P2P purchase", () => {
  const dir = makeTempDir();
  const store1 = createEconomyStore({ dataDir: dir, writeDebounceMs: 0, rng: () => 0.5 });
  store1.loadInitialState();

  store1.adjustPoints("stu_seller", 500);
  store1.adjustPoints("stu_buyer", 300);
  store1.buyCases("stu_seller", "case_dust2_classic", 1);
  store1.buyKeys("stu_seller", 1);
  const opened = store1.openCase("stu_seller", "case_dust2_classic");
  assert.equal(opened.ok, true);
  const item = opened.wonItem;

  // Equip item before listing, verify listing puts it in escrow and clears equipped slot
  const eqRes = store1.equipItem("stu_seller", { itemId: item.itemId });
  assert.equal(eqRes.ok, true);
  assert.equal(eqRes.snapshot.equipped[item.weaponId], item.itemId);

  // Invalid prices rejected
  assert.equal(store1.listMarketItem("stu_seller", item.itemId, 5).code, "PRICE_OUT_OF_RANGE");
  assert.equal(store1.listMarketItem("stu_seller", item.itemId, 99.5).code, "INVALID_PRICE");

  const listRes = store1.listMarketItem("stu_seller", item.itemId, 180, { sellerName: "卖家甲", note: "极品低磨" });
  assert.equal(listRes.ok, true);
  assert.equal(listRes.snapshot.inventory.length, 0);
  assert.equal(listRes.snapshot.equipped[item.weaponId], undefined);
  assert.equal(listRes.snapshot.activeListingCount, 1);
  const listingId = listRes.listing.listingId;

  // While escrowed, seller cannot recycle or double-list the same item
  assert.equal(store1.recycleItems("stu_seller", [item.itemId]).code, "ITEM_NOT_FOUND");
  assert.equal(store1.listMarketItem("stu_seller", item.itemId, 200).code, "ITEM_NOT_FOUND");

  // Non-owner cannot reprice or cancel; owner can reprice and cancel back to inventory
  assert.equal(store1.updateMarketListingPrice("stu_buyer", listingId, 100).code, "FORBIDDEN");
  assert.equal(store1.cancelMarketListing("stu_buyer", listingId).code, "FORBIDDEN");
  const repriceRes = store1.updateMarketListingPrice("stu_seller", listingId, 150);
  assert.equal(repriceRes.ok, true);
  assert.equal(repriceRes.listing.price, 150);

  const cancelRes = store1.cancelMarketListing("stu_seller", listingId);
  assert.equal(cancelRes.ok, true);
  assert.equal(cancelRes.snapshot.inventory.length, 1);
  assert.equal(cancelRes.snapshot.inventory[0].itemId, item.itemId);

  // Re-list and reload across store restart
  const relistRes = store1.listMarketItem("stu_seller", item.itemId, 220, { sellerName: "卖家甲" });
  assert.equal(relistRes.ok, true);
  const listingId2 = relistRes.listing.listingId;

  const store2 = createEconomyStore({ dataDir: dir, writeDebounceMs: 0, rng: () => 0.5 });
  store2.loadInitialState();
  const snapMarket = store2.getMarketSnapshot("stu_buyer");
  assert.equal(snapMarket.listings.length, 1);
  assert.equal(snapMarket.listings[0].listingId, listingId2);

  // Self-buy blocked
  assert.equal(store2.buyMarketListing("stu_seller", listingId2).code, "CANNOT_BUY_OWN");

  // Buyer buys atomically: -220 buyer points, +220 seller points, item transferred
  const sellerPtsBefore = store2.getUserSnapshot("stu_seller").points;
  const buyerPtsBefore = store2.getUserSnapshot("stu_buyer").points;
  const buyRes = store2.buyMarketListing("stu_buyer", listingId2, { buyerName: "买家乙" });
  assert.equal(buyRes.ok, true);
  assert.equal(buyRes.buyerSnapshot.points, buyerPtsBefore - 220);
  assert.equal(buyRes.sellerSnapshot.points, sellerPtsBefore + 220);
  assert.equal(buyRes.buyerSnapshot.inventory.length, 1);
  assert.equal(buyRes.buyerSnapshot.inventory[0].itemId, item.itemId);
  assert.equal(buyRes.sellerSnapshot.activeListingCount, 0);

  // Second buyer or double-buy blocked; trade appears in history
  assert.equal(store2.buyMarketListing("stu_other", listingId2).code, "LISTING_NOT_FOUND");
  const afterMarket = store2.getMarketSnapshot("stu_buyer");
  assert.equal(afterMarket.listings.length, 0);
  assert.equal(afterMarket.recentTrades.length, 1);
  assert.equal(afterMarket.recentTrades[0].price, 220);
  assert.equal(afterMarket.recentTrades[0].buyerName, "买家乙");

  fs.rmSync(dir, { recursive: true, force: true });
});

test("legacy uncustomized 100-point keyPricePoints migrates to 50 while explicit custom keyPricePoints persists", () => {
  const dir = makeTempDir();
  const ecoPath = path.join(dir, "economy.json");
  fs.writeFileSync(ecoPath, JSON.stringify({
    version: 1,
    config: { dropRateMode: "classroom", broadcastRareDrops: true, keyPricePoints: 100, pveDailyCap: 150 },
    users: {},
    marketListings: [],
    marketHistory: []
  }), "utf8");

  const migrated = createEconomyStore({ dataDir: dir, writeDebounceMs: 0 });
  migrated.loadInitialState();
  assert.equal(migrated.getConfig().keyPricePoints, 50);

  migrated.updateConfig({ keyPricePoints: 100 });
  const reloaded = createEconomyStore({ dataDir: dir, writeDebounceMs: 0 });
  reloaded.loadInitialState();
  assert.equal(reloaded.getConfig().keyPricePoints, 100);

  fs.rmSync(dir, { recursive: true, force: true });
});
