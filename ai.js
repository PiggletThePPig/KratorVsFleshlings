/* ============================================================================
   AI.JS - Intelligent Hide-and-Seek AI for Fleshlings & Boulder-Smashing
           Realm-Exploring Hunter AI for Krator
   ============================================================================ */

class AIController {
    constructor(map) {
        this.map = map;
        this.fleshlingStates = new Map();
        this.kratorStates = new Map();
        this.reset();
    }

    createDefaultKratorState() {
        return {
            mode: 'EXPLORE_SMASH', // 'EXPLORE_SMASH' | 'LISTEN_SCAN' | 'INVESTIGATE' | 'CHASE'
            targetPos: null,
            targetBoulderId: -1,
            targetEntity: null,
            chaseTargetId: null,
            chaseDuration: 0,
            chasePathTimer: 0,
            noSightTimer: 0,
            ignoredTargets: new Map(), // fleshlingId -> cooldownSeconds
            waypointPath: [],
            boulderQueue: [],
            visitedZones: [],
            modeTimer: 0,
            listenCooldown: 8.0 + Math.random() * 3.0,
            coolingDown: false,
            stuckTimer: 0,
            stuckCount: 0,
            unstickSteerTimer: 0,
            unstickAngle: 0,
            lastPos: new THREE.Vector3()
        };
    }

    getKratorState(krator) {
        const key = (krator && krator.id) ? krator.id : 'default';
        let st = this.kratorStates.get(key);
        if (!st) {
            st = this.createDefaultKratorState();
            if (krator && krator.position) st.lastPos.copy(krator.position);
            this.kratorStates.set(key, st);
        }
        this.kratorState = st;
        return st;
    }

    reset() {
        this.fleshlingStates.clear();
        if (this.kratorStates) this.kratorStates.clear();
        this.kratorState = this.createDefaultKratorState();
    }

    // Find closest waypoint index to a 3D position
    findClosestWaypoint(pos) {
        let bestIdx = 0;
        let bestScore = Infinity;
        for (let i = 0; i < this.map.waypoints.length; i++) {
            const w = this.map.waypoints[i];
            const dx = w.x - pos.x;
            const dy = (w.y - pos.y) * 3.0; // Strongly weight vertical layer difference
            const dz = w.z - pos.z;
            const score = dx * dx + dy * dy + dz * dz;
            if (score < bestScore) {
                bestScore = score;
                bestIdx = i;
            }
        }
        return bestIdx;
    }

    // BFS shortest path between two waypoint IDs
    findWaypointPath(startId, goalId) {
        if (startId === goalId) return [this.map.waypoints[goalId]];
        const queue = [[startId]];
        const visited = new Set([startId]);

        while (queue.length > 0) {
            const path = queue.shift();
            const curr = path[path.length - 1];
            const node = this.map.waypoints[curr];
            if (!node) continue;

            for (const nextId of node.links) {
                if (nextId === goalId) {
                    return [...path, nextId].map(id => this.map.waypoints[id]);
                }
                if (!visited.has(nextId)) {
                    visited.add(nextId);
                    queue.push([...path, nextId]);
                }
            }
        }
        return [this.map.waypoints[goalId]];
    }

    // Build obstacle-free waypoint path and trim first node if already passed
    computeNavigationPath(fromPos, toPos) {
        const dy = Math.abs(fromPos.y - toPos.y);
        const dx = toPos.x - fromPos.x;
        const dz = toPos.z - fromPos.z;
        const horizDist = Math.sqrt(dx * dx + dz * dz);

        // Only go direct if on the exact same elevation and very close with clear LOS
        const eyeA = new THREE.Vector3(fromPos.x, fromPos.y + 1.5, fromPos.z);
        const eyeB = new THREE.Vector3(toPos.x, toPos.y + 1.5, toPos.z);
        if (dy < 3.5 && horizDist < 22 && this.map.hasLineOfSight(eyeA, eyeB)) {
            return [toPos.clone()];
        }

        const startWp = this.findClosestWaypoint(fromPos);
        const endWp = this.findClosestWaypoint(toPos);
        const wpList = this.findWaypointPath(startWp, endWp);
        const points = wpList.map(w => {
            const v = new THREE.Vector3(w.x, w.y, w.z);
            v.isRamp = !!(w.layer === 'ramp' || (w.y > 1.5 && w.y < 32.5) || (w.y > 35.0 && w.y < 48.0));
            return v;
        });

        // If we are already between points[0] and points[1], skip points[0] so we never backtrack!
        if (points.length >= 2 && !points[0].isRamp) {
            const toFirst = new THREE.Vector2(points[0].x - fromPos.x, points[0].z - fromPos.z);
            const firstToSecond = new THREE.Vector2(points[1].x - points[0].x, points[1].z - points[0].z);
            if (toFirst.length() < 4.0 || toFirst.dot(firstToSecond) < 0) {
                points.shift();
            }
        }

        points.push(toPos.clone());
        return points;
    }

    /* ========================================================================
       FLESHLING AI UPDATE - Separation-Aware Exploration & Hiding
       ======================================================================== */
    updateFleshlingAI(fleshling, dt, kratorOrKrators, allFleshlings = []) {
        if (!fleshling.alive || fleshling.heldByKrator || fleshling.isThrown) {
            return { moveX: 0, moveZ: 0, jump: false };
        }

        // Support either a single KratorEntity or an array of Krator/Koloss entities (Map 3: The Koloss Realm)
        const kratorList = Array.isArray(kratorOrKrators)
            ? kratorOrKrators
            : (kratorOrKrators ? [kratorOrKrators] : []);
        let krator = null;
        let distToKrator = 999;
        for (let i = 0; i < kratorList.length; i++) {
            const k = kratorList[i];
            if (!k || !k.alive) continue;
            const d = fleshling.position.distanceTo(k.position);
            // Prioritize awake threats over sleeping ones unless all are sleeping
            const effectiveD = k.isSleeping ? d + 500 : d;
            const bestEffectiveD = (krator && krator.isSleeping) ? distToKrator + 500 : distToKrator;
            if (!krator || effectiveD < bestEffectiveD) {
                krator = k;
                distToKrator = d;
            }
        }

        let state = this.fleshlingStates.get(fleshling.id);
        if (!state) {
            const idx = Math.max(0, allFleshlings.indexOf(fleshling));
            const total = Math.max(1, allFleshlings.length);
            // Assign each Fleshling a unique preferred compass sector & layer preference so they naturally spread across the entire Realm
            const baseAngle = (idx / total) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
            const prefersUpper = (idx % 3 === 0); // 1/3 prefer Upper Island, 2/3 prefer Lower Island

            state = {
                boulderId: -1,
                flowerPatchId: -1,
                path: [],
                rethinkTimer: Math.random() * 0.5,
                panicTimer: 0,
                squeakTimer: 0,
                stuckTimer: 0,
                preferredAngle: baseAngle,
                prefersUpper,
                hasExploredIntro: false,
                scoutingWaypoint: -1,
                relocateCooldown: 0,
                lastPos: fleshling.position.clone()
            };
            this.fleshlingStates.set(fleshling.id, state);
        }

        state.rethinkTimer -= dt;
        if (state.panicTimer > 0) state.panicTimer = Math.max(0, state.panicTimer - dt);
        if (state.squeakTimer > 0) state.squeakTimer = Math.max(0, state.squeakTimer - dt);
        if (state.relocateCooldown > 0) state.relocateCooldown = Math.max(0, state.relocateCooldown - dt);

        const isMeadow = !!(this.map && this.map.mapId === 'meadow');
        const currentBoulder = state.boulderId >= 0 ? this.map.boulders[state.boulderId] : null;
        const currentFlowerPatch = (isMeadow && state.flowerPatchId >= 0 && this.map.flowerPatches)
            ? this.map.flowerPatches[state.flowerPatchId]
            : null;
        const kratorAsleep = !!(krator && krator.isSleeping);
        const isIntroSleep = !!(kratorAsleep && krator.isIntroSleep);

        // Check how close the nearest other living Fleshling is (they want to separate!)
        let nearestOtherFleshlingDist = 999;
        for (let i = 0; i < allFleshlings.length; i++) {
            const other = allFleshlings[i];
            if (!other || !other.alive || other.id === fleshling.id) continue;
            const d = fleshling.position.distanceTo(other.position);
            if (d < nearestOtherFleshlingDist) {
                nearestOtherFleshlingDist = d;
            }
        }

        const isCrowded = nearestOtherFleshlingDist < 12.5 && state.relocateCooldown <= 0;
        const hasValidCover = (currentBoulder && currentBoulder.alive) || !!currentFlowerPatch;
        const boulderDestroyed = !hasValidCover;
        const kratorTooClose = !kratorAsleep && distToKrator < 17.5 && Math.abs(fleshling.position.y - krator.position.y) < 9.5;

        // Also check if another AI Fleshling somehow claimed the same boulder or flower patch
        let boulderSharedWithOther = false;
        if (state.boulderId >= 0 || state.flowerPatchId >= 0) {
            this.fleshlingStates.forEach((otherSt, otherId) => {
                if (otherId !== fleshling.id) {
                    if (state.boulderId >= 0 && otherSt.boulderId === state.boulderId) {
                        boulderSharedWithOther = true;
                    }
                    if (state.flowerPatchId >= 0 && otherSt.flowerPatchId === state.flowerPatchId) {
                        boulderSharedWithOther = true;
                    }
                }
            });
        }

        // Instant panic invisibility reflex checked every frame when Krator charges close (with a short cooldown between uses when multiple uses/game are enabled!)
        state.invisCooldown = Math.max(0, (state.invisCooldown || 0) - dt);
        if (!kratorAsleep && distToKrator < 14.5 && Math.abs(fleshling.position.y - krator.position.y) < 7.5 && fleshling.invisUsesLeft > 0 && !fleshling.isInvisible && state.invisCooldown <= 0) {
            fleshling.activateInvisibility();
            state.invisCooldown = 11.0;
            state.panicTimer = Math.max(state.panicTimer, 3.6);
            state.rethinkTimer = 0;
        }

        let squeaked = false;
        if (boulderDestroyed || boulderSharedWithOther || (kratorTooClose && state.panicTimer <= 0) || state.rethinkTimer <= 0) {
            if (kratorTooClose || (!kratorAsleep && boulderDestroyed && distToKrator < 26)) {
                state.panicTimer = 3.4;
                if (Math.random() < 0.35 && state.squeakTimer <= 0) {
                    state.squeakTimer = 0.35;
                    fleshling.volume = 0.45;
                    squeaked = true;
                }
            }

            // While Krator is sleeping during the 30s intro, Fleshlings first explore a landmark in their sector
            // before settling into a well-separated hiding boulder or flower patch!
            if (isIntroSleep && krator.sleepTimer > 12.0 && !state.hasExploredIntro && state.path.length === 0) {
                state.hasExploredIntro = true;
                const scoutWp = this.pickExplorationWaypoint(fleshling, krator, allFleshlings, state);
                if (scoutWp) {
                    state.boulderId = -1;
                    state.flowerPatchId = -1;
                    state.path = this.computeNavigationPath(fleshling.position, new THREE.Vector3(scoutWp.x, scoutWp.y, scoutWp.z));
                }
            }

            const sleepRelocate = kratorAsleep && !isIntroSleep && (distToKrator < 38 || isCrowded) && state.relocateCooldown <= 0;
            const introReadyForBoulder = isIntroSleep && (state.hasExploredIntro && state.path.length === 0 || krator.sleepTimer <= 12.0) && state.boulderId < 0 && state.flowerPatchId < 0;
            const crowdedRelocate = isCrowded && (kratorAsleep || distToKrator > 26);

            const shouldPickNew =
                boulderDestroyed ||
                boulderSharedWithOther ||
                kratorTooClose ||
                introReadyForBoulder ||
                sleepRelocate ||
                crowdedRelocate ||
                (kratorAsleep && isIntroSleep && krator.sleepTimer > 9.0 && state.path.length === 0 && Math.random() < 0.22);

            if (shouldPickNew && !(isIntroSleep && krator.sleepTimer > 12.0 && state.boulderId < 0 && state.flowerPatchId < 0 && state.path.length > 0)) {
                // In The Meadow, AI Fleshlings strongly favor hiding in a flower patch matching their hat color!
                const tryFlowerPatch = isMeadow && this.map.flowerPatches && this.map.flowerPatches.length > 0 && Math.random() < 0.68;
                const bestPatch = tryFlowerPatch ? this.pickBestFlowerPatch(fleshling, krator, allFleshlings, state) : null;

                if (bestPatch) {
                    state.flowerPatchId = bestPatch.id;
                    state.boulderId = -1;
                    state.relocateCooldown = 3.8;
                    const angle = Math.random() * Math.PI * 2;
                    const r = Math.random() * (bestPatch.radius * 0.45);
                    const hideSpot = new THREE.Vector3(
                        bestPatch.x + Math.cos(angle) * r,
                        bestPatch.y || 0,
                        bestPatch.z + Math.sin(angle) * r
                    );
                    state.path = this.computeNavigationPath(fleshling.position, hideSpot);
                } else {
                    const bestBoulder = this.pickBestSeparatedBoulder(fleshling, krator, allFleshlings, state);
                    if (bestBoulder) {
                        state.boulderId = bestBoulder.id;
                        state.flowerPatchId = -1;
                        state.relocateCooldown = 3.5;
                        const hideSpot = this.computeBoulderHideSpot(bestBoulder, krator ? krator.position : fleshling.position);
                        state.path = this.computeNavigationPath(fleshling.position, hideSpot);
                    }
                }
            } else if (currentBoulder && currentBoulder.alive && krator && state.path.length <= 1) {
                // Keep rotating around the current boulder/tree to stay on the side opposite Krator!
                const hideSpot = this.computeBoulderHideSpot(currentBoulder, krator.position);
                if (fleshling.position.distanceTo(hideSpot) > 0.7) {
                    state.path = [hideSpot];
                }
            }

            state.rethinkTimer = 0.75 + Math.random() * 0.5;
        }

        if (state.squeakTimer <= 0) {
            fleshling.volume = 0;
        }

        // Follow navigation path
        let moveX = 0;
        let moveZ = 0;
        let jump = false;

        if (state.path && state.path.length > 0) {
            const target = state.path[0];
            const dx = target.x - fleshling.position.x;
            const dz = target.z - fleshling.position.z;
            const dist2D = Math.sqrt(dx * dx + dz * dz);

            const arrivalRadius = state.path.length === 1 ? 0.65 : 2.6;
            if (dist2D <= arrivalRadius) {
                state.path.shift();
            } else {
                moveX = dx / dist2D;
                moveZ = dz / dist2D;
                fleshling.yaw = Math.atan2(-moveX, -moveZ);

                if (fleshling.position.distanceTo(state.lastPos) < 0.04) {
                    state.stuckTimer += dt;
                    if (state.stuckTimer > 0.4) {
                        jump = true;
                        state.stuckTimer = 0;
                    }
                } else {
                    state.stuckTimer = 0;
                }
            }
        }
        state.lastPos.copy(fleshling.position);

        const isAtCover = (!state.path || state.path.length === 0) && (state.boulderId >= 0 || state.flowerPatchId >= 0);
        if (isAtCover) {
            fleshling.isCrouching = true;
            fleshling.isSprinting = false;
            if (krator) {
                const kx = krator.position.x - fleshling.position.x;
                const kz = krator.position.z - fleshling.position.z;
                fleshling.yaw = Math.atan2(-kx, -kz);
            }
        } else if (state.panicTimer > 0 || kratorAsleep || isMeadow) {
            // While Krator is sleeping, panicking, or in The Meadow (where sprinting makes no noise rings!), Fleshlings sprint!
            fleshling.isCrouching = false;
            fleshling.isSprinting = true;
        } else if (distToKrator < 30 && !kratorAsleep) {
            fleshling.isCrouching = true;
            fleshling.isSprinting = false;
        } else {
            fleshling.isCrouching = false;
            fleshling.isSprinting = false;
        }

        return { moveX, moveZ, jump, squeaked };
    }

    pickBestFlowerPatch(fleshling, krator, allFleshlings, state) {
        if (!this.map || !this.map.flowerPatches || this.map.flowerPatches.length === 0) return null;
        let bestPatch = null;
        let bestScore = -Infinity;
        const kratorAsleep = !!(krator && krator.isSleeping);
        const normHat = String(fleshling.hatColor || '').toLowerCase();

        for (let i = 0; i < this.map.flowerPatches.length; i++) {
            const fp = this.map.flowerPatches[i];
            const fpPos = new THREE.Vector3(fp.x, fp.y || 0, fp.z);
            const dKrator = krator ? fpPos.distanceTo(krator.position) : 50;
            if (!kratorAsleep && dKrator < 20) continue;
            if (kratorAsleep && dKrator < 15) continue;

            let claimedByOther = false;
            let minOtherDist = 999;
            for (let j = 0; j < allFleshlings.length; j++) {
                const other = allFleshlings[j];
                if (!other || !other.alive || other.id === fleshling.id) continue;
                const dOther = fpPos.distanceTo(other.position);
                if (dOther < minOtherDist) minOtherDist = dOther;
                const otherSt = this.fleshlingStates.get(other.id);
                if (otherSt && otherSt.flowerPatchId === fp.id) {
                    claimedByOther = true;
                }
            }

            const colorMatch = String(fp.color || '').toLowerCase() === normHat;
            const colorBonus = colorMatch ? 85.0 : 0.0;
            const sepScore = claimedByOther ? -500 : (minOtherDist < 14 ? -120 : Math.min(minOtherDist, 45) * 0.6);
            const safeKratorScore = Math.min(dKrator, 50) * 0.65;
            const dSelf = fpPos.distanceTo(fleshling.position);
            const score = colorBonus + sepScore + safeKratorScore - dSelf * 0.3 + Math.random() * 14;
            if (score > bestScore) {
                bestScore = score;
                bestPatch = fp;
            }
        }
        return bestPatch;
    }

    pickExplorationWaypoint(fleshling, krator, allFleshlings, state) {
        let bestWp = null;
        let bestScore = -Infinity;

        for (let i = 0; i < this.map.waypoints.length; i++) {
            const w = this.map.waypoints[i];
            const wPos = new THREE.Vector3(w.x, w.y, w.z);
            const dKrator = krator ? wPos.distanceTo(krator.position) : 50;
            if (dKrator < 24) continue;

            // Sector alignment with this Fleshling's unique preferred angle
            const angle = Math.atan2(w.z, w.x);
            const angleDiff = Math.abs(Math.atan2(Math.sin(angle - state.preferredAngle), Math.cos(angle - state.preferredAngle)));
            const sectorBonus = (Math.PI - angleDiff) * 14.0;

            const isUpper = w.y >= 30;
            const layerBonus = (isUpper === state.prefersUpper) ? 18.0 : 0.0;

            // Separation from other Fleshlings
            let minOtherDist = 999;
            for (let j = 0; j < allFleshlings.length; j++) {
                const other = allFleshlings[j];
                if (!other || !other.alive || other.id === fleshling.id) continue;
                const d = wPos.distanceTo(other.position);
                if (d < minOtherDist) minOtherDist = d;
            }
            const sepBonus = Math.min(35, minOtherDist) * 0.9;
            const score = sectorBonus + layerBonus + sepBonus + Math.random() * 12;

            if (score > bestScore) {
                bestScore = score;
                bestWp = w;
            }
        }
        return bestWp;
    }

    pickBestSeparatedBoulder(fleshling, krator, allFleshlings, state) {
        let bestBoulder = null;
        let bestScore = -Infinity;
        const kratorAsleep = !!(krator && krator.isSleeping);

        for (let i = 0; i < this.map.boulders.length; i++) {
            const b = this.map.boulders[i];
            if (!b.alive || b.isHeld || b.isThrown) continue;

            const bPos = new THREE.Vector3(b.x, b.y, b.z);
            const dKrator = krator ? bPos.distanceTo(krator.position) : 50;
            if (!kratorAsleep && dKrator < 22) continue;
            if (kratorAsleep && dKrator < 18) continue;

            // 1. Check separation from ALL other living Fleshlings and their claimed boulders
            let claimedByOther = false;
            let minOtherDist = 999;

            for (let j = 0; j < allFleshlings.length; j++) {
                const other = allFleshlings[j];
                if (!other || !other.alive || other.id === fleshling.id) continue;

                const dOtherPos = bPos.distanceTo(other.position);
                if (dOtherPos < minOtherDist) minOtherDist = dOtherPos;

                const otherSt = this.fleshlingStates.get(other.id);
                if (otherSt && otherSt.boulderId >= 0) {
                    if (otherSt.boulderId === b.id) {
                        claimedByOther = true;
                    }
                    const ob = this.map.boulders[otherSt.boulderId];
                    if (ob && ob.alive) {
                        const dTarget = Math.hypot(b.x - ob.x, b.z - ob.z) + Math.abs(b.y - ob.y) * 1.5;
                        if (dTarget < minOtherDist) minOtherDist = dTarget;
                    }
                }
            }

            let separationScore = 0;
            if (claimedByOther) {
                separationScore -= 600;
            }
            if (minOtherDist < 14) {
                separationScore -= 180 + (14 - minOtherDist) * 8.0;
            } else if (minOtherDist < 34) {
                separationScore -= (34 - minOtherDist) * 3.8;
            } else {
                separationScore += Math.min(minOtherDist, 55) * 0.65;
            }

            // 2. Cap Krator distance reward so Fleshlings don't all pile into the 2 furthest map corners
            const safeKratorScore = Math.min(dKrator, 50) * 0.72;

            // 3. Sector & Layer diversity so every part of the Upper and Lower islands gets used
            const bAngle = Math.atan2(b.z, b.x);
            const angleDiff = Math.abs(Math.atan2(Math.sin(bAngle - state.preferredAngle), Math.cos(bAngle - state.preferredAngle)));
            const sectorScore = (Math.PI - angleDiff) * 12.5;

            const isUpper = b.y >= 30;
            const layerScore = (isUpper === state.prefersUpper) ? 16.0 : 0.0;

            // 4. Distance from self (when Krator is asleep, Fleshlings don't mind traveling further for a great spot!)
            const dSelf = bPos.distanceTo(fleshling.position);
            const travelWeight = kratorAsleep ? 0.14 : 0.42;

            const score =
                separationScore +
                safeKratorScore +
                sectorScore +
                layerScore -
                dSelf * travelWeight +
                (Math.random() * 16);

            if (score > bestScore) {
                bestScore = score;
                bestBoulder = b;
            }
        }

        return bestBoulder;
    }

    computeBoulderHideSpot(boulder, threatPos) {
        let dx = boulder.x - threatPos.x;
        let dz = boulder.z - threatPos.z;
        const len = Math.sqrt(dx * dx + dz * dz) || 1;
        dx /= len;
        dz /= len;
        const offset = boulder.radius + 0.72;
        const spot = new THREE.Vector3(
            boulder.x + dx * offset,
            boulder.y,
            boulder.z + dz * offset
        );
        // Ensure the hide spot is pushed outside of any adjacent wall or cave boundary
        if (this.map && this.map.resolveHorizontalCollisions) {
            this.map.resolveHorizontalCollisions(spot, 0.58, spot.y, spot.y + 1.2, false, null);
        }
        return spot;
    }

    /* ========================================================================
       KRATOR AI UPDATE - Explores Both Layers, Smashes Boulders & Hunts Prey
       ======================================================================== */
    updateKratorAI(krator, dt, fleshlings, ripples) {
        if (krator.isSleeping) {
            krator.volume = 0;
            return { moveX: 0, moveZ: 0, jump: false };
        }
        const st = this.getKratorState(krator);
        st.modeTimer -= dt;
        st.listenCooldown -= dt;
        if (st.chasePathTimer > 0) st.chasePathTimer -= dt;
        if (st.unstickSteerTimer > 0) st.unstickSteerTimer -= dt;

        // Tick down ignored target cooldowns (Fleshlings that Krator chased for 15s and couldn't kill)
        if (st.ignoredTargets && st.ignoredTargets.size > 0) {
            st.ignoredTargets.forEach((timeLeft, fId) => {
                if (timeLeft - dt <= 0) {
                    st.ignoredTargets.delete(fId);
                } else {
                    st.ignoredTargets.set(fId, timeLeft - dt);
                }
            });
        }

        // 1. Visual & Auditory Perception
        let spottedTarget = null;
        let bestSpotDist = Infinity;

        const sightRange = krator.postureState === 'CALM' ? 75 : krator.postureState === 'GRUMBLE' ? 54 : 34;
        const eyePos = krator.position.clone().add(new THREE.Vector3(0, krator.getEyeHeight(), 0));
        const bodyPos = krator.position.clone().add(new THREE.Vector3(0, 1.8, 0));

        for (let i = 0; i < fleshlings.length; i++) {
            const f = fleshlings[i];
            if (!f.alive) continue;
            if (st.ignoredTargets && st.ignoredTargets.has(f.id)) continue;

            const d = krator.position.distanceTo(f.position);

            // During Krator's 3-second Tremor Sense, all living Fleshlings ping their location globally!
            if (krator.isTremorActive) {
                if (d < bestSpotDist) {
                    bestSpotDist = d;
                    spottedTarget = f;
                }
                continue;
            }

            // Skip invisible Fleshlings when Tremor Sense is not active!
            if (f.isInvisible) continue;
            if (d > sightRange) continue;

            let detectCap = (f.isCrouching && f.volume < 0.1) ? Math.max(15, sightRange * 0.5) : sightRange;
            // In The Meadow, crouching inside a flower patch camouflages the Fleshling (especially if hat color matches!)
            if (f.isCrouching && f.volume < 0.1 && this.map && this.map.mapId === 'meadow' && this.map.getFlowerPatchCover) {
                const cover = this.map.getFlowerPatchCover(f.position.x, f.position.z, f.hatColor, f.isCrouching);
                if (cover && cover.inPatch) {
                    detectCap = cover.colorMatch ? 5.5 : 11.5;
                }
            }
            if (d <= detectCap) {
                const fCenter = f.position.clone().add(new THREE.Vector3(0, 0.65, 0));
                // Require true line-of-sight from both eye level and body level so Krator never tries to charge through solid cave/castle walls!
                if (this.map.hasLineOfSight(eyePos, fCenter) && this.map.hasLineOfSight(bodyPos, fCenter)) {
                    if (d < bestSpotDist) {
                        bestSpotDist = d;
                        spottedTarget = f;
                    }
                }
            }
        }

        // Track how long AI Krator has gone without spotting a Fleshling; use Tremor Sense after 18s of searching!
        let triggerTremor = false;
        if (spottedTarget) {
            st.noSightTimer = 0;
        } else {
            st.noSightTimer = (st.noSightTimer || 0) + dt;
            if (krator.tremorUsesLeft > 0 && !krator.isTremorActive && st.noSightTimer >= 18.0) {
                triggerTremor = true;
                st.noSightTimer = 0;
            }
        }

        // Check sound ripples (when not in full blind rage, or within close earshot)
        let heardRipplePos = null;
        if (ripples && ripples.length > 0) {
            const hearRange = krator.postureState === 'CALM' ? 125 : krator.postureState === 'GRUMBLE' ? 68 : 24;
            for (let i = ripples.length - 1; i >= 0; i--) {
                const r = ripples[i];
                // AI Krator / Koloss only investigates Fleshling noise rings (never its own or another Koloss's rings!)
                if (r.sourceRole === 'krator' || r.sourceId === krator.id) continue;
                if (r.age < 1.1) {
                    const d = krator.position.distanceTo(r.origin);
                    if (d <= hearRange) {
                        heardRipplePos = r.origin.clone();
                        break;
                    }
                }
            }
        }

        // 2. Priority 1: Direct Fleshling Chase (with 15-Second Give-Up Timeout!)
        if (spottedTarget) {
            if (st.chaseTargetId === spottedTarget.id) {
                st.chaseDuration += dt;
            } else {
                st.chaseTargetId = spottedTarget.id;
                st.chaseDuration = 0;
                st.stuckCount = 0;
            }

            // If Krator has been chasing this one Fleshling for 15s and couldn't kill them (or got stuck repeatedly), switch goals/targets!
            if (st.chaseDuration >= 15.0 || st.stuckCount >= 4) {
                st.ignoredTargets.set(spottedTarget.id, 20.0);
                st.chaseTargetId = null;
                st.chaseDuration = 0;
                st.stuckCount = 0;
                st.targetEntity = null;
                spottedTarget = null;
                st.mode = 'EXPLORE_SMASH';
                this.selectNextExploreOrBoulderTarget(krator);
            } else {
                st.mode = 'CHASE';
                st.targetEntity = spottedTarget;
                st.modeTimer = 3.8;

                const dy = Math.abs(krator.position.y - spottedTarget.position.y);
                const fCenter = spottedTarget.position.clone().add(new THREE.Vector3(0, 0.65, 0));
                const clearDirectPath =
                    dy < 3.0 &&
                    bestSpotDist < 15.0 &&
                    st.unstickSteerTimer <= 0 &&
                    this.map.hasLineOfSight(bodyPos, fCenter);

                if (clearDirectPath) {
                    st.waypointPath = [spottedTarget.position.clone()];
                } else if (st.waypointPath.length === 0 || st.chasePathTimer <= 0) {
                    st.waypointPath = this.computeNavigationPath(krator.position, spottedTarget.position);
                    st.chasePathTimer = 0.85;
                } else {
                    st.waypointPath[st.waypointPath.length - 1].copy(spottedTarget.position);
                }
            }
        } else if (heardRipplePos && st.mode !== 'CHASE') {
            // Priority 2: Investigate heard sound ripple & smash boulders there!
            st.mode = 'INVESTIGATE';
            st.targetPos = heardRipplePos;
            st.waypointPath = this.computeNavigationPath(krator.position, heardRipplePos);
            st.modeTimer = 8.0;
        }

        // 3. Stamina / Exhaustion Pacing:
        // If AI Krator's exhaustion reaches 78%, enter a brief Calm breath-recovery state (until exhaustion < 30%)
        // unless a visible Fleshling is within immediate kill reach (< 9.5m)!
        if ((krator.exhaustion || 0) >= 0.78) {
            st.coolingDown = true;
        } else if ((krator.exhaustion || 0) <= 0.30) {
            st.coolingDown = false;
        }
        const canSprintOrSmash = !st.coolingDown || (spottedTarget && bestSpotDist < 9.5);

        // 4. State Machine Execution
        if (st.mode === 'CHASE') {
            // If chased target became invisible (without Tremor Sense), died, or chase timer expired, switch goals!
            if (!st.targetEntity || !st.targetEntity.alive || (st.targetEntity.isInvisible && !krator.isTremorActive) || st.modeTimer <= 0) {
                st.mode = 'LISTEN_SCAN';
                st.modeTimer = 1.5;
                st.targetEntity = null;
                st.chaseTargetId = null;
                st.chaseDuration = 0;
                st.waypointPath = [];
            } else {
                st.chaseDuration += spottedTarget ? 0 : dt;
                if (st.chaseDuration >= 15.0) {
                    st.ignoredTargets.set(st.targetEntity.id, 20.0);
                    st.targetEntity = null;
                    st.chaseTargetId = null;
                    st.chaseDuration = 0;
                    st.mode = 'EXPLORE_SMASH';
                    this.selectNextExploreOrBoulderTarget(krator);
                } else if (!canSprintOrSmash) {
                    krator.volume = 0.05; // Catch breath in Calm posture while continuing pursuit!
                } else {
                    krator.volume = bestSpotDist < 26 ? 0.92 : 0.60;
                }
            }
        } else if (st.mode === 'INVESTIGATE') {
            krator.volume = canSprintOrSmash ? 0.56 : 0.05;
            if (st.waypointPath.length === 0 || st.modeTimer <= 0) {
                // Arrived at sound location: queue nearby boulders to smash!
                this.queueNearbyBouldersToSmash(krator.position, 28, 3, st);
                st.mode = 'EXPLORE_SMASH';
                st.modeTimer = 12.0;
            }
        } else if (st.mode === 'LISTEN_SCAN') {
            // Brief Calm & Observant pause to detect ripples across the map
            krator.volume = 0.04;
            if (st.modeTimer <= 0) {
                st.mode = 'EXPLORE_SMASH';
                st.modeTimer = 14.0;
                st.listenCooldown = 9.0 + Math.random() * 4.0;
            }
        } else {
            // 'EXPLORE_SMASH': Actively roam landmarks across both layers & smash boulders!
            if (st.listenCooldown <= 0) {
                st.mode = 'LISTEN_SCAN';
                st.modeTimer = 2.0;
                return { moveX: 0, moveZ: 0, jump: false, triggerTremor };
            }

            // Check if current target boulder was already destroyed
            if (st.targetBoulderId >= 0) {
                const tb = this.map.boulders[st.targetBoulderId];
                if (!tb || !tb.alive) {
                    st.targetBoulderId = -1;
                    st.waypointPath = [];
                }
            }

            // If we have no current path, pull next boulder from queue or pick a new landmark zone to explore & smash!
            if (st.waypointPath.length === 0 || st.modeTimer <= 0) {
                this.selectNextExploreOrBoulderTarget(krator);
            }

            // Determine voice/posture during exploration:
            // When cooling down exhaustion, stay in Calm (0.05) so exhaustion drops fast and sound sense is maxed!
            if (!canSprintOrSmash) {
                krator.volume = 0.05;
            } else {
                const nearBoulder = this.findIntactBoulderWithin(krator.position, 9.0);
                if (nearBoulder) {
                    krator.volume = 0.85; // Rage-smash through the boulder!
                } else {
                    // Move at brisk Grumble momentum (0.48) when traversing long corridors so he covers ground fast!
                    krator.volume = 0.48;
                }
            }
        }

        // 5. Follow current waypointPath
        let moveX = 0;
        let moveZ = 0;
        let jump = false;

        const currentWpIsRamp = !!(st.waypointPath && st.waypointPath.length > 0 && st.waypointPath[0].isRamp);
        const onRampHeight = (krator.position.y > 1.5 && krator.position.y < 32.5) || (krator.position.y > 35.0 && krator.position.y < 48.0);

        // Opportunistic boulder magnet: if an intact boulder is right next to Krator (< 5.8m on same layer), swerve through it!
        // (Disabled while on ramps or while cooling down exhaustion so he stays centered on ramps and doesn't pass out!)
        const adjacentBoulder = (canSprintOrSmash && !currentWpIsRamp && !onRampHeight)
            ? this.findIntactBoulderWithin(krator.position, 5.8)
            : null;
        if (adjacentBoulder && st.mode !== 'LISTEN_SCAN') {
            krator.volume = Math.max(krator.volume, 0.86);
            const bdx = adjacentBoulder.x - krator.position.x;
            const bdz = adjacentBoulder.z - krator.position.z;
            const bDist = Math.hypot(bdx, bdz) || 1;
            moveX = bdx / bDist;
            moveZ = bdz / bDist;
            krator.yaw = Math.atan2(-moveX, -moveZ);
        } else if (st.waypointPath && st.waypointPath.length > 0) {
            const wp = st.waypointPath[0];
            const dx = wp.x - krator.position.x;
            const dz = wp.z - krator.position.z;
            const dist2D = Math.sqrt(dx * dx + dz * dz);

            const arrivalTol = wp.isRamp ? 2.0 : (st.waypointPath.length === 1 ? 2.4 : 3.4);
            if (dist2D <= arrivalTol) {
                st.waypointPath.shift();
            } else {
                moveX = dx / dist2D;
                moveZ = dz / dist2D;

                // Apply temporary unstick steering if blocked by a corner
                if (st.unstickSteerTimer > 0) {
                    const cos = Math.cos(st.unstickAngle);
                    const sin = Math.sin(st.unstickAngle);
                    const rx = moveX * cos - moveZ * sin;
                    const rz = moveX * sin + moveZ * cos;
                    moveX = rx;
                    moveZ = rz;
                }

                krator.yaw = Math.atan2(-moveX, -moveZ);
            }
        }

        // 5. Stuck detection & automatic recovery
        const movedDist = krator.position.distanceTo(st.lastPos);
        st.lastPos.copy(krator.position);

        if ((Math.abs(moveX) > 0.1 || Math.abs(moveZ) > 0.1) && movedDist < 0.06) {
            st.stuckTimer += dt;
            if (st.stuckTimer > 0.35) {
                jump = true;
                st.stuckCount = (st.stuckCount || 0) + 1;
                st.unstickSteerTimer = 0.65;
                st.unstickAngle = (Math.random() < 0.5 ? 1 : -1) * 1.25;
                st.stuckTimer = 0;

                // If repeatedly stuck on an exploration or chase goal, pick a fresh target altogether!
                if (st.stuckCount >= 4) {
                    if (st.chaseTargetId) {
                        st.ignoredTargets.set(st.chaseTargetId, 20.0);
                    }
                    st.chaseTargetId = null;
                    st.chaseDuration = 0;
                    st.targetEntity = null;
                    st.stuckCount = 0;
                    st.boulderQueue = [];
                    this.selectNextExploreOrBoulderTarget(krator);
                } else if (st.waypointPath.length > 0) {
                    const finalGoal = st.waypointPath[st.waypointPath.length - 1];
                    st.waypointPath = this.computeNavigationPath(krator.position, finalGoal);
                    st.chasePathTimer = 1.2;
                }
            }
        } else if (movedDist > 0.12) {
            st.stuckTimer = 0;
            if (st.unstickSteerTimer <= 0) {
                st.stuckCount = 0;
            }
        }

        return { moveX, moveZ, jump, triggerTremor };
    }

    findIntactBoulderWithin(pos, radius) {
        let best = null;
        let bestDistSq = radius * radius;
        for (let i = 0; i < this.map.boulders.length; i++) {
            const b = this.map.boulders[i];
            if (!b.alive || b.isHeld || b.isThrown) continue;
            if (Math.abs(b.y - pos.y) > 4.5) continue;
            const dx = b.x - pos.x;
            const dz = b.z - pos.z;
            const dSq = dx * dx + dz * dz;
            if (dSq < bestDistSq) {
                bestDistSq = dSq;
                best = b;
            }
        }
        return best;
    }

    queueNearbyBouldersToSmash(centerPos, searchRadius = 36, maxCount = 3, stArg = null) {
        const st = stArg || this.kratorState;
        const candidates = [];
        for (let i = 0; i < this.map.boulders.length; i++) {
            const b = this.map.boulders[i];
            if (!b.alive || b.isHeld || b.isThrown) continue;
            if (Math.abs(b.y - centerPos.y) > 6.5) continue;
            const d = Math.hypot(b.x - centerPos.x, b.z - centerPos.z);
            if (d <= searchRadius) {
                candidates.push({ boulder: b, dist: d });
            }
        }
        candidates.sort((a, b) => a.dist - b.dist);
        for (let i = 0; i < Math.min(maxCount, candidates.length); i++) {
            st.boulderQueue.push(candidates[i].boulder.id);
        }
    }

    selectNextExploreOrBoulderTarget(krator) {
        const st = this.getKratorState(krator);

        // 1. If we already have queued boulders in the current area, go smash the next one!
        while (st.boulderQueue.length > 0) {
            const nextBId = st.boulderQueue.shift();
            const b = this.map.boulders[nextBId];
            if (b && b.alive) {
                st.targetBoulderId = b.id;
                const bPos = new THREE.Vector3(b.x, b.y, b.z);
                st.targetPos = bPos;
                st.waypointPath = this.computeNavigationPath(krator.position, bPos);
                st.modeTimer = 9.0;
                return;
            }
        }

        // 2. Look for intact boulders across the map, favoring landmarks we haven't visited recently!
        const intactBoulders = this.map.boulders.filter(b => b.alive);
        if (intactBoulders.length > 0) {
            // Pick a target boulder—62% chance to clear nearby area or 38% chance to migrate to the other layer/landmark!
            const migrateLayer = Math.random() < 0.38;
            let bestB = null;
            let bestScore = -Infinity;

            for (let i = 0; i < intactBoulders.length; i++) {
                const b = intactBoulders[i];
                const d = Math.hypot(b.x - krator.position.x, b.z - krator.position.z);
                const sameLayer = Math.abs(b.y - krator.position.y) < 10;
                const layerBonus = migrateLayer ? (!sameLayer ? 65 : 0) : (sameLayer ? 45 : 0);
                // Avoid targeting the exact same boulder as another AI Koloss
                let claimedPenalty = 0;
                if (this.kratorStates && this.kratorStates.size > 1) {
                    this.kratorStates.forEach((otherSt, otherKey) => {
                        if (otherSt !== st && otherSt.targetBoulderId === b.id) {
                            claimedPenalty = 80;
                        }
                    });
                }
                const score = layerBonus - claimedPenalty - d * 0.45 + Math.random() * 35;
                if (score > bestScore) {
                    bestScore = score;
                    bestB = b;
                }
            }

            if (bestB) {
                st.targetBoulderId = bestB.id;
                const bPos = new THREE.Vector3(bestB.x, bestB.y, bestB.z);
                st.targetPos = bPos;
                st.waypointPath = this.computeNavigationPath(krator.position, bPos);
                st.modeTimer = 14.0;
                // Also queue 2 neighboring boulders around bestB so he smashes a whole cluster when he gets there!
                this.queueNearbyBouldersToSmash(bPos, 24, 2, st);
                return;
            }
        }

        // 3. Fallback: pick an unvisited landmark waypoint
        const wp = this.map.waypoints[Math.floor(Math.random() * this.map.waypoints.length)];
        st.targetBoulderId = -1;
        st.targetPos = new THREE.Vector3(wp.x, wp.y, wp.z);
        st.waypointPath = this.computeNavigationPath(krator.position, st.targetPos);
        st.modeTimer = 12.0;
    }
}

window.AIController = AIController;
