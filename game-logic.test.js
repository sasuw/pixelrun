const test = require("node:test");
const assert = require("node:assert/strict");

const {
    clampSoundVolume,
    createStarterPlatform,
    createEnemyForPlatform,
    createSoundState,
    createSolidMask,
    createSpriteMask,
    getEffectiveAudioVolumes,
    getEnemyPatrolBounds,
    maskFeetOverPlatform,
    masksOverlap,
    rectsOverlap,
    setSoundVolume,
    stepSoundVolume,
    toggleSoundMute,
    updateEnemyPatrol
} = require("./game-logic.js");

const ninjaJumpSprite = [
    ["", "#000", "#000", ""],
    ["#000", "#000", "#000", "#000"],
    ["#000", "#ff0000", "#ff0000", "#000"],
    ["#000", "#000", "", "#000"]
];

test("createStarterPlatform always covers the player spawn point", () => {
    const playerSpawn = { x: 50, y: 50, w: 10, h: 10 };
    const platform = createStarterPlatform(playerSpawn);

    assert.ok(playerSpawn.x >= platform.x);
    assert.ok(playerSpawn.x + playerSpawn.w <= platform.x + platform.w);
    assert.ok(platform.y > playerSpawn.y + playerSpawn.h);
});

test("createEnemyForPlatform keeps the enemy on top of the platform", () => {
    const platform = { x: 120, y: 220, w: 60, h: 10 };
    const enemy = createEnemyForPlatform(platform, 1);

    assert.equal(enemy.y, 210);
    assert.equal(enemy.groundY, 210);
    assert.equal(enemy.patrolMinX, 120);
    assert.equal(enemy.patrolMaxX, 170);
    assert.ok(enemy.x >= enemy.patrolMinX);
    assert.ok(enemy.x <= enemy.patrolMaxX);
});

test("updateEnemyPatrol reverses direction at the right edge", () => {
    const enemy = {
        x: 169,
        y: 210,
        w: 10,
        h: 10,
        dir: 1,
        patrolMinX: 120,
        patrolMaxX: 170,
        groundY: 210
    };

    const updated = updateEnemyPatrol(enemy, 0.5);

    assert.equal(updated.x, 170);
    assert.equal(updated.dir, -1);
    assert.equal(updated.y, 210);
});

test("updateEnemyPatrol reverses direction at the left edge", () => {
    const enemy = {
        x: 120,
        y: 210,
        w: 10,
        h: 10,
        dir: -1,
        patrolMinX: 120,
        patrolMaxX: 170,
        groundY: 210
    };

    const updated = updateEnemyPatrol(enemy, 0.5);

    assert.equal(updated.x, 120);
    assert.equal(updated.dir, 1);
    assert.equal(updated.y, 210);
});

test("updateEnemyPatrol never lets enemies drift beyond their platform over time", () => {
    const platform = { x: 40, y: 180, w: 48, h: 10 };
    const bounds = getEnemyPatrolBounds(platform, 10);
    let enemy = createEnemyForPlatform(platform, 1);

    for (let i = 0; i < 200; i++) {
        enemy = updateEnemyPatrol(enemy, 0.5);
        assert.ok(enemy.x >= bounds.minX);
        assert.ok(enemy.x <= bounds.maxX);
        assert.equal(enemy.y, 170);
    }
});

test("createEnemyForPlatform clamps narrow platforms safely", () => {
    const platform = { x: 10, y: 90, w: 6, h: 10 };
    const enemy = createEnemyForPlatform(platform, 1);

    assert.equal(enemy.patrolMinX, 10);
    assert.equal(enemy.patrolMaxX, 10);
    assert.equal(enemy.x, 10);
    assert.equal(enemy.y, 80);
});

test("createSpriteMask compacts contiguous sprite pixels into row segments", () => {
    const mask = createSpriteMask([
        ["#", "#", "", "#"],
        ["", "", "", ""],
        ["", "#", "#", "#"]
    ], 2);

    assert.deepEqual(mask, [
        { x: 0, y: 0, w: 4, h: 2 },
        { x: 6, y: 0, w: 2, h: 2 },
        { x: 2, y: 4, w: 6, h: 2 }
    ]);
});

test("masksOverlap ignores transparent gaps inside a sprite bounding box", () => {
    const diagonalMask = createSpriteMask([
        ["#", ""],
        ["", "#"]
    ], 3);
    const probeMask = createSolidMask(2, 2);

    assert.equal(
        masksOverlap({ x: 0, y: 0 }, diagonalMask, { x: 3, y: 0 }, probeMask),
        false
    );
    assert.equal(
        masksOverlap({ x: 0, y: 0 }, diagonalMask, { x: 4, y: 4 }, probeMask),
        true
    );
});

test("sprite-mask collision matches visible ninja pixels more closely than the old player box", () => {
    const player = { x: 50, y: 49, w: 10, h: 10 };
    const enemy = { x: 51, y: 60, w: 10, h: 10 };
    const playerMask = createSpriteMask(ninjaJumpSprite, 3);
    const enemyMask = createSolidMask(10, 10);

    assert.equal(rectsOverlap(player, enemy), false);
    assert.equal(masksOverlap(player, playerMask, enemy, enemyMask), true);
});

test("maskFeetOverPlatform counts only painted pixels of the lowest row", () => {
    const mask = createSpriteMask(ninjaJumpSprite, 3);
    const platform = { x: 100, y: 50, w: 50, h: 10 };

    // Lowest row: columns 0 and 1 (x 0 to 5) and column 3 (x 9 to 11).
    assert.equal(maskFeetOverPlatform(89, mask, platform), true, "one pixel of the right foot");
    assert.equal(maskFeetOverPlatform(88, mask, platform), false, "right foot just beside the edge");
    assert.equal(maskFeetOverPlatform(149, mask, platform), true, "one pixel of the left foot");
    assert.equal(maskFeetOverPlatform(150, mask, platform), false, "left foot just beside the edge");

    // A platform only under the unpainted gap at x 6 to 8 carries nothing,
    // although the row above is painted there.
    const underGap = { x: 106, y: 50, w: 3, h: 10 };
    assert.equal(maskFeetOverPlatform(100, mask, underGap), false);
    assert.equal(maskFeetOverPlatform(101, mask, underGap), true);
});

test("maskFeetOverPlatform handles an empty mask", () => {
    assert.equal(maskFeetOverPlatform(0, [], { x: 0, y: 0, w: 10, h: 10 }), false);
});

test("createSoundState defaults to 100% volume and unmuted", () => {
    const state = createSoundState();

    assert.deepEqual(state, { volume: 1, muted: false, lastNonZeroVolume: 1 });
    assert.deepEqual(getEffectiveAudioVolumes(state), {
        muted: false,
        multiplier: 1,
        jump: 0.15,
        coin: 0.15,
        music: 0.125
    });
});

test("clampSoundVolume clamps out-of-range and non-finite inputs", () => {
    assert.equal(clampSoundVolume(NaN), 1);
    assert.equal(clampSoundVolume(Infinity), 1);
    assert.equal(clampSoundVolume(-0.4), 0);
    assert.equal(clampSoundVolume(1.7), 1);
    assert.equal(clampSoundVolume(0.345), 0.35);
});

test("toggleSoundMute sets effective volumes to 0 and restores previous volume on unmute", () => {
    const custom = setSoundVolume(createSoundState(), 0.4);
    const muted = toggleSoundMute(custom);

    assert.deepEqual(muted, { volume: 0.4, muted: true, lastNonZeroVolume: 0.4 });
    assert.deepEqual(getEffectiveAudioVolumes(muted), {
        muted: true,
        multiplier: 0,
        jump: 0,
        coin: 0,
        music: 0
    });

    const unmuted = toggleSoundMute(muted);
    assert.deepEqual(unmuted, { volume: 0.4, muted: false, lastNonZeroVolume: 0.4 });
    assert.deepEqual(getEffectiveAudioVolumes(unmuted), {
        muted: false,
        multiplier: 0.4,
        jump: 0.06,
        coin: 0.06,
        music: 0.05
    });
});

test("stepSoundVolume clamps, auto-mutes at 0, and unmutes when raised", () => {
    let state = setSoundVolume(createSoundState(), 0.2);

    state = stepSoundVolume(state, -0.1);
    assert.deepEqual(state, { volume: 0.1, muted: false, lastNonZeroVolume: 0.1 });

    state = stepSoundVolume(state, -0.2);
    assert.deepEqual(state, { volume: 0, muted: true, lastNonZeroVolume: 0.1 });

    // Unmuting from 0 restores lastNonZeroVolume.
    const restored = toggleSoundMute(state);
    assert.deepEqual(restored, { volume: 0.1, muted: false, lastNonZeroVolume: 0.1 });

    // Stepping up from muted state unmutes and advances from current volume.
    const steppedUpFromZero = stepSoundVolume(state, 0.2);
    assert.deepEqual(steppedUpFromZero, { volume: 0.2, muted: false, lastNonZeroVolume: 0.2 });

    const mutedMid = toggleSoundMute(setSoundVolume(createSoundState(), 0.5));
    assert.deepEqual(stepSoundVolume(mutedMid, 0.1), {
        volume: 0.6,
        muted: false,
        lastNonZeroVolume: 0.6
    });

    // Upper clamp at 1.
    assert.deepEqual(stepSoundVolume(createSoundState(), 0.5), {
        volume: 1,
        muted: false,
        lastNonZeroVolume: 1
    });
});
