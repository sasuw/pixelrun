(function (root, factory) {
    if (typeof module === "object" && module.exports) {
        module.exports = factory();
        return;
    }
    root.GameLogic = factory();
}(typeof globalThis !== "undefined" ? globalThis : this, function () {
    const defaultEnemySize = { w: 10, h: 10 };
    const defaultEnemyInset = 5;
    const defaultStarterPlatform = {
        width: 128,
        height: 10,
        topY: 132,
        leftInset: 36
    };

    function createStarterPlatform(playerSpawn, options) {
        const config = {
            ...defaultStarterPlatform,
            ...(options || {})
        };

        return {
            x: Math.max(0, playerSpawn.x - config.leftInset),
            y: config.topY,
            w: config.width,
            h: config.height
        };
    }

    function rectsOverlap(a, b) {
        return a.x < b.x + b.w &&
            a.x + a.w > b.x &&
            a.y < b.y + b.h &&
            a.y + a.h > b.y;
    }

    function createSolidMask(width, height) {
        return [{ x: 0, y: 0, w: width, h: height }];
    }

    function createSpriteMask(sprite, pixelSize) {
        const size = pixelSize === undefined ? 1 : pixelSize;
        const mask = [];

        for (let row = 0; row < sprite.length; row++) {
            let segmentStart = -1;

            for (let col = 0; col <= sprite[row].length; col++) {
                const filled = col < sprite[row].length && Boolean(sprite[row][col]);

                if (filled && segmentStart === -1) {
                    segmentStart = col;
                    continue;
                }

                if (!filled && segmentStart !== -1) {
                    mask.push({
                        x: segmentStart * size,
                        y: row * size,
                        w: (col - segmentStart) * size,
                        h: size
                    });
                    segmentStart = -1;
                }
            }
        }

        return mask;
    }

    function masksOverlap(a, aMask, b, bMask) {
        for (const aSegment of aMask) {
            const aRect = {
                x: a.x + aSegment.x,
                y: a.y + aSegment.y,
                w: aSegment.w,
                h: aSegment.h
            };

            for (const bSegment of bMask) {
                if (rectsOverlap(aRect, {
                    x: b.x + bSegment.x,
                    y: b.y + bSegment.y,
                    w: bSegment.w,
                    h: bSegment.h
                })) {
                    return true;
                }
            }
        }

        return false;
    }

    // True when a painted pixel of the mask's lowest row is above the platform.
    function maskFeetOverPlatform(x, mask, platform) {
        const bottom = Math.max(...mask.map((segment) => segment.y + segment.h));

        return mask.some((segment) =>
            segment.y + segment.h === bottom &&
            x + segment.x < platform.x + platform.w &&
            x + segment.x + segment.w > platform.x
        );
    }

    function getEnemyPatrolBounds(platform, enemyWidth) {
        const minX = platform.x;
        const maxX = Math.max(platform.x, platform.x + platform.w - enemyWidth);
        return { minX, maxX };
    }

    function createEnemyForPlatform(platform, direction, options) {
        const enemySize = options && options.enemySize ? options.enemySize : defaultEnemySize;
        const inset = options && options.inset !== undefined ? options.inset : defaultEnemyInset;
        const bounds = getEnemyPatrolBounds(platform, enemySize.w);
        const clampedStartX = Math.min(bounds.maxX, Math.max(bounds.minX, platform.x + inset));

        return {
            x: clampedStartX,
            y: platform.y - enemySize.h,
            w: enemySize.w,
            h: enemySize.h,
            dir: direction,
            patrolMinX: bounds.minX,
            patrolMaxX: bounds.maxX,
            groundY: platform.y - enemySize.h
        };
    }

    function updateEnemyPatrol(enemy, turnRoll) {
        const nextEnemy = { ...enemy };

        nextEnemy.x += nextEnemy.dir;
        if (nextEnemy.x <= nextEnemy.patrolMinX) {
            nextEnemy.x = nextEnemy.patrolMinX;
            nextEnemy.dir = 1;
        } else if (nextEnemy.x >= nextEnemy.patrolMaxX) {
            nextEnemy.x = nextEnemy.patrolMaxX;
            nextEnemy.dir = -1;
        } else if (turnRoll < 0.01) {
            nextEnemy.dir *= -1;
        }

        if (nextEnemy.groundY !== undefined) {
            nextEnemy.y = nextEnemy.groundY;
        }

        return nextEnemy;
    }

    function clampSoundVolume(volume) {
        if (!Number.isFinite(volume)) {
            return 1;
        }
        return Math.round(Math.min(1, Math.max(0, volume)) * 100) / 100;
    }

    function createSoundState(saved) {
        const volume = saved && saved.volume !== undefined
            ? clampSoundVolume(Number(saved.volume))
            : 1;
        const muted = saved && typeof saved.muted === "boolean"
            ? saved.muted
            : volume === 0;
        const savedLast = saved && saved.lastNonZeroVolume !== undefined
            ? clampSoundVolume(Number(saved.lastNonZeroVolume))
            : 0;
        const lastNonZeroVolume = volume > 0
            ? volume
            : (savedLast > 0 ? savedLast : 1);

        return { volume, muted, lastNonZeroVolume };
    }

    function setSoundVolume(state, nextVolume) {
        const current = createSoundState(state);
        const volume = clampSoundVolume(nextVolume);

        if (volume === 0) {
            return {
                volume: 0,
                muted: true,
                lastNonZeroVolume: current.volume > 0 ? current.volume : current.lastNonZeroVolume
            };
        }

        return {
            volume,
            muted: false,
            lastNonZeroVolume: volume
        };
    }

    function stepSoundVolume(state, delta) {
        const current = createSoundState(state);
        const base = current.muted && current.volume === 0 ? 0 : current.volume;
        return setSoundVolume(current, base + delta);
    }

    function toggleSoundMute(state) {
        const current = createSoundState(state);
        if (current.muted || current.volume === 0) {
            const restoredVolume = current.volume > 0
                ? current.volume
                : (current.lastNonZeroVolume > 0 ? current.lastNonZeroVolume : 1);
            return {
                volume: restoredVolume,
                muted: false,
                lastNonZeroVolume: restoredVolume
            };
        }

        return {
            volume: current.volume,
            muted: true,
            lastNonZeroVolume: current.volume
        };
    }

    function getEffectiveAudioVolumes(state, baseVolumes) {
        const current = createSoundState(state);
        const defaults = {
            jump: 0.15,
            coin: 0.15,
            music: 0.125,
            ...(baseVolumes || {})
        };
        const muted = current.muted || current.volume === 0;
        const multiplier = muted ? 0 : current.volume;

        return {
            muted,
            multiplier,
            jump: Number((defaults.jump * multiplier).toFixed(4)),
            coin: Number((defaults.coin * multiplier).toFixed(4)),
            music: Number((defaults.music * multiplier).toFixed(4))
        };
    }

    return {
        clampSoundVolume,
        createStarterPlatform,
        createEnemyForPlatform,
        createSoundState,
        getEnemyPatrolBounds,
        getEffectiveAudioVolumes,
        createSolidMask,
        createSpriteMask,
        maskFeetOverPlatform,
        masksOverlap,
        rectsOverlap,
        setSoundVolume,
        stepSoundVolume,
        toggleSoundMute,
        updateEnemyPatrol
    };
}));
