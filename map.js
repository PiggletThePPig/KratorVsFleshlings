/* ============================================================================
   MAP.JS - Krator's Realm: Two Floating Islands, Tunnel Ramp, Ruined Castle,
            Switchback Roof Ramp, Scraggly Tower, Ribcage & Skull, Dead-End Cave
   ============================================================================ */

class RealmMap {
    constructor(scene, mapId = 'realm') {
        this.scene = scene;
        this.mapGroup = new THREE.Group();
        this.scene.add(this.mapGroup);

        this.mapId = 'realm';
        this.walkableSurfaces = [];
        this.wallBoxes = [];
        this.rampUnderColliders = [];
        this.boulders = [];
        this.flowerPatches = [];
        this.morphProps = [];
        this.shatterParticles = [];
        this.smokePuffs = [];
        this.killSpots = [];
        this.waypoints = [];
        this.floatingShards = [];
        this.runeCrystals = [];

        this.setMapMode(mapId, false);
    }

    setMapMode(mapId = 'realm', forceRebuild = false) {
        const normalized = (mapId === 'meadow' || mapId === 'koloss') ? mapId : 'realm';
        if (this.mapId === normalized && this.walkableSurfaces.length > 0 && !forceRebuild) {
            return;
        }
        this.mapId = normalized;

        // Clear all existing meshes & lights from mapGroup
        while (this.mapGroup.children.length > 0) {
            this.mapGroup.remove(this.mapGroup.children[0]);
        }

        this.walkableSurfaces = [];
        this.wallBoxes = [];
        this.rampUnderColliders = [];
        this.boulders = [];
        this.flowerPatches = [];
        this.morphProps = [];
        this.shatterParticles = [];
        this.smokePuffs = [];
        this.killSpots = [];
        this.waypoints = [];
        this.floatingShards = [];
        this.runeCrystals = [];

        if (this.mapId === 'meadow') {
            this.buildMeadowMap();
        } else if (this.mapId === 'koloss') {
            this.buildKolossMap();
        } else {
            this.buildEnvironment();
            this.buildLowerLayer();
            this.buildConnectingRampAndTunnel();
            this.buildUpperLayer();
            this.buildRuinedCastleAndSwitchback();
            this.buildScragglyTower();
            this.buildRibcageAndSkull();
            this.buildDeadEndCave();
        }
        this.buildWaypoints();
        this.applyAntiZFightingPass();
        this.applyFacetTint();
    }

    // Anti-flicker pass: grows every block outward by its own tiny fixed amount (2mm..9mm per side).
    // Touching blocks overlap by a hair instead of separating, so no gap can open between them however
    // long they are, and no two faces share exactly the same plane.
    applyAntiZFightingPass() {
        let idx = 0;
        const size = new THREE.Vector3();
        const visit = (obj) => {
            if (obj.isMesh && obj.geometry && !obj.userData.isSky) {
                if (obj.userData.isSurfaceDecal) {
                    obj.material.polygonOffset = true;
                    obj.material.polygonOffsetFactor = -2;
                    obj.material.polygonOffsetUnits = -2;
                } else if (obj.userData.isMainDeck) {
                    // Floor slabs: overlap their neighbors sideways, keep the walking height exact
                    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
                    obj.geometry.boundingBox.getSize(size);
                    obj.scale.x *= 1 + 0.02 / size.x;
                    obj.scale.z *= 1 + 0.02 / size.z;
                } else if (!obj.isInstancedMesh && obj.geometry.type !== 'BufferGeometry') {
                    const grow = 0.002 + ((idx * 0.618034) % 1) * 0.007;
                    if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
                    obj.geometry.boundingBox.getSize(size);
                    obj.scale.x *= 1 + (grow * 2) / Math.max(0.1, size.x);
                    obj.scale.y *= 1 + (grow * 2) / Math.max(0.1, size.y);
                    obj.scale.z *= 1 + (grow * 2) / Math.max(0.1, size.z);
                }
                idx++;
            }
            for (let i = 0; i < obj.children.length; i++) visit(obj.children[i]);
        };
        visit(this.mapGroup);
    }

    // Soft gradient sky in the map's own colors (sits behind everything, ignores fog)
    addSkyDome(top, horizon, below) {
        const mat = new THREE.ShaderMaterial({
            uniforms: {
                top: { value: new THREE.Color(top) },
                horizon: { value: new THREE.Color(horizon) },
                below: { value: new THREE.Color(below) }
            },
            // The gradient is worked out per corner of the dome, not per pixel, to keep it nearly free
            vertexShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 below; varying vec3 vCol;
                void main() {
                    float h = normalize(position).y;
                    vCol = h > 0.0 ? mix(horizon, top, pow(min(1.0, h * 1.7), 0.6)) : mix(horizon, below, min(1.0, -h * 3.0));
                    gl_Position = (projectionMatrix * vec4(mat3(modelViewMatrix) * position, 1.0)).xyww;
                }`,
            fragmentShader: `varying vec3 vCol;
                void main() { gl_FragColor = vec4(vCol + (fract(dot(gl_FragCoord.xy, vec2(0.7548777, 0.5698403))) - 0.5) / 255.0, 1.0); }`,
            side: THREE.BackSide,
            depthWrite: false,
            fog: false
        });
        const sky = new THREE.Mesh(new THREE.SphereGeometry(100, 16, 48), mat);
        sky.userData = { isSky: true };
        sky.renderOrder = 10; // after the scenery, so only visible sky pixels are drawn
        sky.frustumCulled = false;
        this.skyDome = sky;
        this.mapGroup.add(sky);
    }

    // Break up the big flat floors and walls with faint low-poly facets.
    // Only touches large scenery: boulders, trees, spikes and other morph props keep their plain look,
    // so a disguised Morphling never stands out.
    applyFacetTint() {
        const cache = new Map();
        const size = new THREE.Vector3();
        this.mapGroup.children.forEach(obj => {
            if (!obj.isMesh || obj.isInstancedMesh || obj.userData.isSky || !obj.material.isMeshStandardMaterial) return;
            if (!obj.geometry.boundingBox) obj.geometry.computeBoundingBox();
            obj.geometry.boundingBox.getSize(size);
            if (Math.max(size.x, size.y, size.z) < 9.5 || obj.geometry.type === 'DodecahedronGeometry') return;
            let m = cache.get(obj.material);
            if (!m) {
                m = obj.material.clone();
                m.onBeforeCompile = (sh) => {
                    sh.vertexShader = sh.vertexShader
                        .replace('#include <common>', '#include <common>\nvarying vec2 vFacetUv;')
                        .replace('#include <begin_vertex>', `#include <begin_vertex>
                            vec3 fPos = (modelMatrix * vec4(position, 1.0)).xyz;
                            vec3 fN = abs(mat3(modelMatrix) * normal);
                            vec2 fPlane = (fN.y >= fN.x && fN.y >= fN.z) ? fPos.xz : (fN.x > fN.z ? fPos.zy : fPos.xy);
                            vFacetUv = vec2(fPlane.x + fPlane.y * 0.5, fPlane.y) / 4.2 + 0.37;`);
                    sh.fragmentShader = sh.fragmentShader
                        .replace('#include <common>', `#include <common>
                            varying vec2 vFacetUv;`)
                        .replace('#include <color_fragment>', `#include <color_fragment>
                            vec2 fIn = fract(vFacetUv);
                            vec3 fP = fract(vec3(vFacetUv - fIn, step(1.0, fIn.x + fIn.y) * 7.0) * vec3(0.1031, 0.1030, 0.0973));
                            fP += dot(fP, fP.yzx + 33.33);
                            diffuseColor.rgb *= 0.945 + 0.11 * fract((fP.x + fP.y) * fP.z);`);
                };
                m.customProgramCacheKey = () => 'facet-tint';
                cache.set(obj.material, m);
            }
            obj.material = m;
        });
    }

    // Add a sloped ramp underside collider: blocks ground-level entities from walking sideways/underneath
    // the solid wedge, while NEVER blocking entities actively walking up or down the ramp!
    addRampUnderCollider(minX, maxX, zBottom, yBottom, zTop, yTop, baseY) {
        this.rampUnderColliders.push({
            minX,
            maxX,
            minZ: Math.min(zBottom, zTop),
            maxZ: Math.max(zBottom, zTop),
            zBottom,
            yBottom,
            zTop,
            yTop,
            baseY
        });
    }

    // Helper to create flat-shaded low-poly materials
    mat(color, roughness = 0.88, metalness = 0.08, emissive = 0x000000, emissiveIntensity = 0) {
        return new THREE.MeshStandardMaterial({
            color,
            roughness,
            metalness,
            flatShading: true,
            // Cast shadows from the sun-facing side, so light cannot leak in where a roof rests on a wall
            shadowSide: THREE.FrontSide,
            emissive,
            emissiveIntensity
        });
    }

    // Add a solid wall / pillar / obstacle box
    addWallBox(cx, cy, cz, sx, sy, sz, material, rotY = 0, addCollider = true) {
        const geo = new THREE.BoxGeometry(sx, sy, sz);
        const mesh = new THREE.Mesh(geo, material);
        mesh.position.set(cx, cy, cz);
        mesh.rotation.y = rotY;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.mapGroup.add(mesh);

        if (addCollider) {
            // Compute axis-aligned bounding box (handles 0 or 90 deg or slight angles conservatively)
            const cos = Math.abs(Math.cos(rotY));
            const sin = Math.abs(Math.sin(rotY));
            const halfX = (sx * cos + sz * sin) * 0.5;
            const halfZ = (sx * sin + sz * cos) * 0.5;
            this.wallBoxes.push({
                minX: cx - halfX,
                maxX: cx + halfX,
                minY: cy - sy * 0.5,
                maxY: cy + sy * 0.5,
                minZ: cz - halfZ,
                maxZ: cz + halfZ
            });
        }
        return mesh;
    }

    // Add a round (optionally tapered) solid: r0 = radius at the bottom, r1 = radius at the top.
    // smallOnly = blocks Fleshlings but not giants (they step over spikes and under toadstool caps).
    addRoundCollider(x, z, minY, maxY, r0, r1 = r0, smallOnly = false) {
        const r = Math.max(r0, r1);
        this.wallBoxes.push({
            minX: x - r, maxX: x + r, minY, maxY, minZ: z - r, maxZ: z + r,
            round: { x, z, r0, r1 }, smallOnly
        });
    }

    // Closest point of a solid to (x, z), for a body reaching from footY to headY
    closestPointOnSolid(b, x, z, footY, headY, out) {
        if (!b.round) {
            out.x = Math.max(b.minX, Math.min(x, b.maxX));
            out.z = Math.max(b.minZ, Math.min(z, b.maxZ));
            return out;
        }
        const c = b.round;
        const h = b.maxY - b.minY;
        const tLow = Math.max(0, Math.min(1, (footY - b.minY) / h));
        const tHigh = Math.max(0, Math.min(1, (headY - b.minY) / h));
        const r = c.r0 + (c.r1 - c.r0) * (c.r1 > c.r0 ? tHigh : tLow);
        const dx = x - c.x;
        const dz = z - c.z;
        const d = Math.sqrt(dx * dx + dz * dz);
        const k = d > r ? r / d : 1;
        out.x = c.x + dx * k;
        out.z = c.z + dz * k;
        out.r = r;
        return out;
    }

    // Height of a solid's top at z (guard walls beside the tunnel ramp slope down with it)
    solidTopAt(b, z) {
        if (!b.slope) return b.maxY;
        const t = Math.max(0, Math.min(1, (z - b.slope.z0) / (b.slope.z1 - b.slope.z0)));
        return b.slope.y0 + (b.slope.y1 - b.slope.y0) * t;
    }

    // Flat top of a solid block directly under (x, z), so landing on a roof, wall or rock holds you
    // up instead of dropping you inside it and throwing you out of the side.
    getSolidTopHeight(x, z, footY) {
        let best = -Infinity;
        for (let i = 0; i < this.wallBoxes.length; i++) {
            const b = this.wallBoxes[i];
            if (b.round || x < b.minX || x > b.maxX || z < b.minZ || z > b.maxZ) continue;
            const top = this.solidTopAt(b, z);
            if (top <= footY + 0.2 && top > best) best = top;
        }
        return best;
    }

    // Add a walkable flat deck or sloped ramp
    addWalkableRect(minX, maxX, minZ, maxZ, heightFn, priority = 1, ceilingY = Infinity, tag = '') {
        this.walkableSurfaces.push({
            minX,
            maxX,
            minZ,
            maxZ,
            getHeight: typeof heightFn === 'function' ? heightFn : () => heightFn,
            priority,
            ceilingY,
            tag
        });
    }

    // Create a single solid 3D wedge/prism mesh for a ramp from (z1, y1) to (z2, y2) with solid base down to bottomY.
    // Eliminates stair-step boxes, overhang poking through landings, and coplanar Z-fighting.
    createRampWedgeMesh(cx, width, z1, y1, z2, y2, bottomY, material) {
        const x0 = cx - width * 0.5;
        const x1 = cx + width * 0.5;
        const zMin = Math.min(z1, z2);
        const zMax = Math.max(z1, z2);
        const yNorth = Math.max(bottomY + 0.02, (z1 < z2) ? y1 : y2);
        const ySouth = Math.max(bottomY + 0.02, (z1 < z2) ? y2 : y1);

        const NBW = [x0, bottomY, zMin];
        const NBE = [x1, bottomY, zMin];
        const NTW = [x0, yNorth,  zMin];
        const NTE = [x1, yNorth,  zMin];
        const SBW = [x0, bottomY, zMax];
        const SBE = [x1, bottomY, zMax];
        const STW = [x0, ySouth,  zMax];
        const STE = [x1, ySouth,  zMax];

        const positions = [];
        const pushTri = (a, b, c) => {
            positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
        };

        // Top sloped face (+Y)
        pushTri(NTW, STW, STE);
        pushTri(NTW, STE, NTE);
        // Bottom face (-Y)
        pushTri(NBW, NBE, SBE);
        pushTri(NBW, SBE, SBW);
        // West face (-X)
        pushTri(NBW, SBW, STW);
        pushTri(NBW, STW, NTW);
        // East face (+X)
        pushTri(SBE, NBE, NTE);
        pushTri(SBE, NTE, STE);
        // North face (-Z)
        pushTri(NBE, NBW, NTW);
        pushTri(NBE, NTW, NTE);
        // South face (+Z)
        pushTri(SBW, SBE, STE);
        pushTri(SBW, STE, STW);

        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
        geo.computeVertexNormals();

        const mesh = new THREE.Mesh(geo, material);
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        this.mapGroup.add(mesh);
        return mesh;
    }

    /* ========================================================================
       1. SKYBOX, LIGHTING & FLOATING VOID OF ETERNITY
       ======================================================================== */
    buildEnvironment() {
        this.scene.background = new THREE.Color(0x090710);
        this.scene.fog = new THREE.FogExp2(0x0d0a16, 0.0038);
        this.addSkyDome(0x090710, 0x2b1d47, 0x06040c);

        // Ambient & Hemisphere light so both upper stone ruins and lower gritty cavities are readable
        const hemi = new THREE.HemisphereLight(0xb8c7ff, 0x4d3624, 0.68);
        hemi.position.set(0, 120, 0);
        this.mapGroup.add(hemi);

        // Dramatic eternal sun / moon directional light
        const dirLight = new THREE.DirectionalLight(0xffe6bd, 0.95);
        dirLight.position.set(85, 145, -65);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.width = 2048;
        dirLight.shadow.mapSize.height = 2048;
        dirLight.shadow.camera.near = 10;
        dirLight.shadow.camera.far = 340;
        const d = 135;
        dirLight.shadow.camera.left = -d;
        dirLight.shadow.camera.right = d;
        dirLight.shadow.camera.top = d;
        dirLight.shadow.camera.bottom = -d;
        dirLight.shadow.bias = -0.0005;
        dirLight.shadow.normalBias = 0.32;
        this.mapGroup.add(dirLight);

        // Secondary rim light from the void below
        const voidLight = new THREE.DirectionalLight(0x5b3fa6, 0.35);
        voidLight.position.set(-60, -80, 50);
        this.mapGroup.add(voidLight);

        // Starfield in the Space of Eternity
        const starCount = 1400;
        const starGeo = new THREE.BufferGeometry();
        const starPos = new Float32Array(starCount * 3);
        const starCols = new Float32Array(starCount * 3);
        for (let i = 0; i < starCount; i++) {
            const r = 260 + Math.random() * 240;
            const theta = Math.random() * Math.PI * 2;
            const phi = Math.acos(2 * Math.random() - 1);
            starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
            starPos[i * 3 + 1] = r * Math.cos(phi);
            starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

            const tint = 0.75 + Math.random() * 0.25;
            starCols[i * 3] = tint;
            starCols[i * 3 + 1] = tint * (0.85 + Math.random() * 0.15);
            starCols[i * 3 + 2] = 1.0;
        }
        starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
        starGeo.setAttribute('color', new THREE.BufferAttribute(starCols, 3));
        const starMat = new THREE.PointsMaterial({ size: 1.9, vertexColors: true, transparent: true, opacity: 0.85 });
        this.mapGroup.add(new THREE.Points(starGeo, starMat));

        // Distant floating asteroids / rock shards in eternity
        const shardMat = this.mat(0x2a2338, 0.9, 0.1);
        for (let i = 0; i < 28; i++) {
            const angle = (i / 28) * Math.PI * 2 + (i % 3) * 0.2;
            const dist = 135 + (i * 19) % 95;
            const y = -35 + ((i * 29) % 120);
            const size = 4 + (i % 5) * 2.8;
            const geo = new THREE.DodecahedronGeometry(size, 0);
            const mesh = new THREE.Mesh(geo, shardMat);
            mesh.position.set(Math.cos(angle) * dist, y, Math.sin(angle) * dist);
            mesh.rotation.set(i * 0.7, i * 1.1, i * 0.4);
            this.mapGroup.add(mesh);
            this.floatingShards.push({ mesh, baseY: y, phase: i * 0.9, speed: 0.4 + (i % 4) * 0.15 });
        }
    }

    /* ========================================================================
       2. LOWER LAYER ("THE LONG DEAD" - BROWN AND GRITTY FLOATING ISLAND)
       ======================================================================== */
    buildLowerLayer() {
        const earthMat = this.mat(0x4b382a, 0.96, 0.03);
        const underRockMat = this.mat(0x2e2219, 0.98, 0.02);
        const gritPatchMat = this.mat(0x5c4433, 0.95, 0.02);
        const boneMat = this.mat(0xd7ccb8, 0.75, 0.05);

        // Main Lower Layer Deck: X in [-86, 86], Z in [-52, 94], top surface at Y = 0
        const deckGeo = new THREE.BoxGeometry(172, 6, 146);
        const deckMesh = new THREE.Mesh(deckGeo, earthMat);
        deckMesh.position.set(0, -3, 21);
        deckMesh.receiveShadow = true;
        deckMesh.userData = { isMainDeck: true };
        this.mapGroup.add(deckMesh);

        // Walkable surface for Lower Layer (matches deckMesh top at Y = 0.0 so feet never sink or float)
        this.addWalkableRect(-85, 85, -51, 93, 0.0, 1, 29.8, 'lower_layer');

        // Jagged underside stalactite crags so the Lower Island looks like a colossal floating rock mass
        // Radii and positions are kept strictly inside the [-84, 84] x [-50, 92] island perimeter so cones never jut past the rims!
        for (let ix = -3; ix <= 3; ix++) {
            for (let iz = -2; iz <= 2; iz++) {
                const maxRad = (Math.abs(ix) === 3 || Math.abs(iz) === 2) ? 14 : 22;
                const rad = maxRad - ((Math.abs(ix * 7 + iz * 13)) % 5);
                const height = 20 + ((Math.abs(ix * 11 + iz * 5)) % 18);
                const coneGeo = new THREE.ConeGeometry(rad, height, 6);
                const cone = new THREE.Mesh(coneGeo, underRockMat);
                cone.rotation.x = Math.PI;
                cone.position.set(ix * 22, -6 - height * 0.5, 21 + iz * 24);
                this.mapGroup.add(cone);
            }
        }

        // Gritty brown dirt mounds & raised rocky border crags along the perimeter (keeps players from accidentally slipping off while leaving dramatic views)
        const rimMat = this.mat(0x3d2d20, 0.95, 0.04);
        const perimeterSegments = [
            // North rim of lower layer (underneath the upper layer overhang)
            { x: 0, z: -50, sx: 164.0, sy: 4.5, sz: 4 },
            // South rim
            { x: 0, z: 92, sx: 164.0, sy: 4.5, sz: 4 },
            // East rim
            { x: 84, z: 21, sx: 4, sy: 4.5, sz: 146 },
            // West rim
            { x: -84, z: 21, sx: 4, sy: 4.5, sz: 146 }
        ];
        perimeterSegments.forEach(s => {
            this.addWallBox(s.x, s.sy * 0.5, s.z, s.sx, s.sy, s.sz, rimMat, 0, true);
        });

        // Flush gritty ground flagstones in the Boneyard & Courtyards
        for (let i = 0; i < 16; i++) {
            const px = -66 + ((i * 37) % 132);
            const pz = -32 + ((i * 29) % 110);
            if (Math.abs(px) < 18 && pz < 54) continue; // Keep tunnel ramp approach clear
            if (px < -30 && pz > 6) continue;           // Keep cave interior floor clean
            if (px > 26 && pz > -6) continue;           // Keep ribcage & skull floor clean
            const patchGeo = new THREE.CylinderGeometry(3.8 + (i % 4), 4.4 + (i % 4), 0.12, 7);
            const patch = new THREE.Mesh(patchGeo, gritPatchMat);
            patch.position.set(px, 0.02, pz);
            patch.receiveShadow = true;
            patch.userData = { isSurfaceDecal: true };
            this.mapGroup.add(patch);
        }

        // Ancient stepped stone/bone obelisks in the South-Central Boneyard (X in [-22, 18], Z in [56, 84])
        // Aligned cleanly with their AABB colliders and anchored with stone plinth bases (shaft sits atop plinth, zero overlap!)
        const deadWoodMat = this.mat(0x2b211b, 0.95, 0.02);
        const boneyardSpots = [
            [-18, 60], [14, 62], [-8, 76], [10, 80], [-22, 82], [2, 66]
        ];
        boneyardSpots.forEach(([bx, bz], idx) => {
            const mMat = idx % 2 === 0 ? boneMat : deadWoodMat;
            // Base plinth (Y = 0..1.2)
            this.addWallBox(bx, 0.6, bz, 2.8, 1.2, 2.0, rimMat, 0, false);
            // Obelisk shaft sitting cleanly on top of plinth (Y = 1.2..5.6) + full collider from Y = 0..5.6
            this.addWallBox(bx, 3.4, bz, 2.4, 4.4, 1.6, mMat, 0, false);
            this.wallBoxes.push({
                minX: bx - 1.35, maxX: bx + 1.35,
                minY: 0.0, maxY: 5.6,
                minZ: bz - 0.95, maxZ: bz + 0.95
            });
            this.morphProps.push({ type: 'obelisk', label: 'Obelisk', x: bx, y: 0, z: bz, centerY: 2.4, radius: 1.8, isUpper: false });
        });

        // Authentic jagged Stone Spikes tucked around Lower Boneyard & ruins edges (targetable by Morphlings!)
        const lowerSpikeMat = this.mat(0x4b4259, 0.88, 0.12);
        const lowerSpikeTipMat = this.mat(0x6d5d8a, 0.72, 0.18);
        const lowerSpikes = [
            [-28, 56], [24, 52], [-30, -10], [28, -14], [12, 34]
        ];
        lowerSpikes.forEach(([sx, sz], idx) => {
            const sg = new THREE.Group();
            const main = new THREE.Mesh(new THREE.ConeGeometry(0.58, 2.35, 5), lowerSpikeMat);
            main.position.set(0, 1.12, 0);
            main.rotation.set(0.06, 0.3 + idx, -0.05);
            main.castShadow = true;
            sg.add(main);
            const s1 = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.45, 5), lowerSpikeTipMat);
            s1.position.set(0.42, 0.68, 0.22);
            s1.rotation.set(0.22, 0.8, -0.34);
            sg.add(s1);
            const s2 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.25, 5), lowerSpikeMat);
            s2.position.set(-0.38, 0.58, -0.24);
            s2.rotation.set(-0.25, 0.4, 0.32);
            sg.add(s2);
            sg.position.set(sx, 0, sz);
            this.mapGroup.add(sg);
            this.addRoundCollider(sx, sz, 0, 0 + 2.3, 0.55, 0, true);
            this.morphProps.push({ type: 'spike', label: 'Stone Spike', x: sx, y: 0, z: sz, centerY: 1.1, radius: 1.3, isUpper: false });
        });
    }

    /* ========================================================================
       3. CONNECTING RAMP & TUNNEL THROUGH THE UPPER LAYER
          - Starts on Lower Layer at Z = 48 (Y = 0), climbs North to Z = -22 (Y = 34)
          - Passes beneath the Upper Layer overhang (Z = 32) and tunnels through
            the rock mass of the Upper Layer to emerge out of a Hole in the Ground!
       ======================================================================== */
    buildConnectingRampAndTunnel() {
        const rampStoneMat = this.mat(0x6e685f, 0.88, 0.08);
        const tunnelWallMat = this.mat(0x4a4640, 0.92, 0.06);
        const runeTorchMat = this.mat(0x4deeea, 0.3, 0.1, 0x22b8cf, 0.9);

        // Single solid stone wedge from Z = 48 (Y = 0) to Z = -22 (Y = 34), solid all the way down to Y = 0.02
        // Zero stair-steps, zero overhang at top/bottom, and zero overlapping faces!
        this.createRampWedgeMesh(0, 21.96, 48.0, 0.02, -22.0, 33.98, 0.02, rampStoneMat);

        // The wedge is solid rock underneath, like every other ramp
        this.addRampUnderCollider(-11.0, 11.0, 48.0, 0.0, -22.0, 34.0, 0.0);

        // Register walkable surfaces for the Connecting Ramp:
        // - Inside the covered tunnel (Z in [13.5, 32.0]), ceilingY = 29.8 keeps players beneath the Upper Layer South Overhang!
        // - In the open Hole & Lower approach (Z in [-23.5, 13.5] and [32.0, 49.0]), ceilingY = 46.8 (below the top Stone Archway).
        this.addWalkableRect(-11.0, 11.0, 13.5, 32.0, (x, z) => {
            const t = Math.max(0, Math.min(1, (48 - z) / 70));
            return t * 34.0;
        }, 5, 29.8, 'connecting_ramp_tunnel');

        this.addWalkableRect(-11.0, 11.0, -23.5, 13.5, (x, z) => {
            const t = Math.max(0, Math.min(1, (48 - z) / 70));
            return t * 34.0;
        }, 5, 46.8, 'connecting_ramp_upper');

        this.addWalkableRect(-11.0, 11.0, 32.0, 49.0, (x, z) => {
            const t = Math.max(0, Math.min(1, (48 - z) / 70));
            return t * 34.0;
        }, 5, Infinity, 'connecting_ramp_lower');

        // 1A. West & East Hole Parapet & Tunnel Walls around the Upper Layer Hole (Z in [-22.0, 14.4], Y in [0.02, 37.6])
        // Forms the clean 3.6m guard curbs around the open Hole on the Upper Layer!
        this.addWallBox(-12.2, 18.81, -3.8, 2.4, 37.58, 36.4, tunnelWallMat, 0, true);
        this.addWallBox(12.2, 18.81, -3.8, 2.4, 37.58, 36.4, tunnelWallMat, 0, true);

        // 1B. West & East Tunnel Walls underneath the Upper Layer South Overhang (Z in [14.4, 32.0], Y in [0.02, 30.0])
        // Stops flush with the underside of the Upper Layer deck (Y = 30.0) so nothing juts out of the flat Upper Layer plaza!
        this.addWallBox(-12.2, 15.01, 23.2, 2.4, 29.98, 17.6, tunnelWallMat, 0, true);
        this.addWallBox(12.2, 15.01, 23.2, 2.4, 29.98, 17.6, tunnelWallMat, 0, true);

        // 2. Continuous sloped West & East Guard Walls on the Lower Layer approach (Z in [32.0, 48.0], bottom at Y = 0.02)
        this.createRampWedgeMesh(-12.2, 2.4, 48.0, 3.6, 32.0, 14.5, 0.02, tunnelWallMat);
        this.createRampWedgeMesh(12.2, 2.4, 48.0, 3.6, 32.0, 14.5, 0.02, tunnelWallMat);
        this.wallBoxes.push(
            { minX: -13.4, maxX: -11.0, minY: 0, maxY: 14.5, minZ: 32.0, maxZ: 48.0, slope: { z0: 32.0, y0: 14.5, z1: 48.0, y1: 3.6 } },
            { minX: 11.0, maxX: 13.4, minY: 0, maxY: 14.5, minZ: 32.0, maxZ: 48.0, slope: { z0: 32.0, y0: 14.5, z1: 48.0, y1: 3.6 } }
        );

        // Lower Tunnel Portal Archway at Z = 32.0 framing the tunnel entrance into the Upper Island rock mass
        // Leaves 15.2m of vertical clearance above the ramp surface (Y = 7.8 at Z = 32) for giant Krator!
        // Placed cleanly South of Z = 32.05 and below Y = 29.95 so there is zero coplanar overlap with the Upper Deck!
        this.addWallBox(-12.2, 22.2, 33.4, 2.5, 15.4, 2.5, tunnelWallMat, 0, true);
        this.addWallBox(12.2, 22.2, 33.4, 2.5, 15.4, 2.5, tunnelWallMat, 0, true);
        this.addWallBox(0, 26.4, 33.4, 21.8, 7.0, 2.5, tunnelWallMat, 0, true);

        // Glowing ancient guide runes inside the tunnel
        const steps = 14;
        for (let i = 0; i < steps; i++) {
            const t = (i + 0.5) / steps;
            const zMid = 48 - t * 70;
            const yBase = t * 34;
            const isInsideTunnel = zMid <= 32 && zMid >= -22;
            if (isInsideTunnel && i % 3 === 1) {
                const crystalGeo = new THREE.OctahedronGeometry(0.75, 0);
                const cLeft = new THREE.Mesh(crystalGeo, runeTorchMat);
                cLeft.position.set(-10.6, yBase + 4.5, zMid);
                this.mapGroup.add(cLeft);

                const cRight = new THREE.Mesh(crystalGeo, runeTorchMat);
                cRight.position.set(10.6, yBase + 4.5, zMid);
                this.mapGroup.add(cRight);
                this.runeCrystals.push(cLeft, cRight);
            }
        }

        // South parapet curb of the Hole in the Ground on the Upper Layer (Z = 13.2, Y = 34.0..37.6)
        this.addWallBox(0, 35.8, 13.2, 22.0, 3.6, 2.4, rampStoneMat, 0, true);

        // Solid supporting stone back wall under the North end of the ramp on the Lower Layer (Z in [-24.5, -22.02], Y = 0.02..29.98)
        this.addWallBox(0, 15.0, -23.26, 26.8, 29.96, 2.48, tunnelWallMat, 0, true);

        // Monumental Stone Archway framing the Hole emergence at the top of the stairway/ramp (Z = -22)
        // Full 3D collision on both pillars (Y = 37.6..47.0) and the overhead arch lintel (Y = 47.0..50.2), plus walkable top!
        this.addWallBox(-12.2, 42.3, -22, 2.8, 9.4, 3.0, rampStoneMat, 0, true);
        this.addWallBox(12.2, 42.3, -22, 2.8, 9.4, 3.0, rampStoneMat, 0, true);
        this.addWallBox(0, 48.6, -22, 27.2, 3.2, 3.4, rampStoneMat, 0, true);
        this.addWalkableRect(-13.6, 13.6, -23.7, -20.3, 50.2, 6, Infinity, 'tunnel_arch_top');
    }

    /* ========================================================================
       4. UPPER LAYER ("ANCIENT STONE RUINS" - Y = 34)
          - Partially directly above the Lower Layer (overlaps Z in [-52, 32])
          - Has a cutout Hole in the Ground at X in [-11.2, 11.2], Z in [-22, 12]
       ======================================================================== */
    buildUpperLayer() {
        const upperStoneMat = this.mat(0x747982, 0.85, 0.1);
        const upperUnderMat = this.mat(0x464952, 0.92, 0.08);
        const ruinPillarMat = this.mat(0x8b9099, 0.82, 0.12);

        // We build the Upper Layer deck cleanly around the Tunnel Walls & Hole in the Ground (zero overlapping faces!)
        // Upper Layer spans X in [-78, 78], Z in [-94, 32], top at Y = 34 (slab Y in [30, 34])
        const deckPieces = [
            // West wing: X in [-78, -13.4], Z in [-94, 32]
            { cx: -45.7, cz: -31, sx: 64.6, sz: 126, walkMinX: -78, walkMaxX: -11.0, walkMinZ: -94, walkMaxZ: 32 },
            // East wing: X in [13.4, 78], Z in [-94, 32]
            { cx: 45.7, cz: -31, sx: 64.6, sz: 126, walkMinX: 11.0, walkMaxX: 78, walkMinZ: -94, walkMaxZ: 32 },
            // Center North (north of the ramp hole): X in [-13.4, 13.4], Z in [-94, -22.0]
            { cx: 0, cz: -58.0, sx: 26.8, sz: 72.0, walkMinX: -11.0, walkMaxX: 11.0, walkMinZ: -94, walkMaxZ: -22 },
            // Center South Overhang (south of the ramp hole, above the tunnel entrance): X in [-13.4, 13.4], Z in [14.4, 32]
            { cx: 0, cz: 23.2, sx: 26.8, sz: 17.6, walkMinX: -11.0, walkMaxX: 11.0, walkMinZ: 12, walkMaxZ: 32 }
        ];

        deckPieces.forEach(p => {
            const geo = new THREE.BoxGeometry(p.sx, 4, p.sz);
            // Leave out the side walls buried between neighboring slabs: they showed as a dotted line at the joints
            // (box faces are 6 indices each, in the order +X, -X, then the rest)
            const buried = p.cx < 0 ? [0] : (p.cx > 0 ? [1] : [0, 1]);
            geo.setIndex(Array.from(geo.index.array).filter((_, i) => !buried.includes(Math.floor(i / 6))));
            const mesh = new THREE.Mesh(geo, upperStoneMat);
            mesh.position.set(p.cx, 32, p.cz);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            mesh.userData = { isMainDeck: true };
            this.mapGroup.add(mesh);

            // Register deck slab in wallBoxes (Y in [30.0, 34.0]) so jumping underneath or colliding with the overhang edge is 100% solid
            this.wallBoxes.push({
                minX: p.cx - p.sx * 0.5,
                maxX: p.cx + p.sx * 0.5,
                minY: 30.0,
                maxY: 34.0,
                minZ: p.cz - p.sz * 0.5,
                maxZ: p.cz + p.sz * 0.5
            });

            this.addWalkableRect(
                p.walkMinX,
                p.walkMaxX,
                p.walkMinZ,
                p.walkMaxZ,
                34.0,
                3,
                Infinity,
                'upper_layer'
            );
        });

        // Craggy stone underside cones on the Upper Island (placed over the northern void & clear of Lower Layer structures!)
        const underSpots = [
            [-55, -75], [0, -78], [55, -75], [-56, -24], [56, -24], [56, 14]
        ];
        underSpots.forEach(([ux, uz]) => {
            const isOverVoid = uz < -52;
            const h = isOverVoid ? 24 : 8;
            const r = isOverVoid ? 18 : 13;
            const coneGeo = new THREE.ConeGeometry(r, h, 6);
            const cone = new THREE.Mesh(coneGeo, upperUnderMat);
            cone.rotation.x = Math.PI;
            cone.position.set(ux, 30 - h * 0.5, uz);
            this.mapGroup.add(cone);
        });

        // Low ancient stone perimeter parapets on the Upper Layer (with gaps for dramatic views)
        const rimSegments = [
            { x: 0, z: -93, sx: 151.4, sy: 3.5, sz: 2.5 },
            { x: -46, z: 31, sx: 59.4, sy: 3.2, sz: 2.5 },
            { x: 46, z: 31, sx: 59.4, sy: 3.2, sz: 2.5 },
            { x: -77, z: -31, sx: 2.5, sy: 3.5, sz: 124 },
            { x: 77, z: -31, sx: 2.5, sy: 3.5, sz: 124 }
        ];
        rimSegments.forEach(s => {
            this.addWallBox(s.x, 34.0 + s.sy * 0.5, s.z, s.sx, s.sy, s.sz, ruinPillarMat, 0, true);
        });

        // 1. East Aqueduct Colonnade Pillars (uniform 11.0m height so the overhead aqueduct beams rest cleanly on top!)
        const aqueductPillars = [
            [32, -8], [47, -8], [62, -8],
            [32, 12], [47, 12], [62, 12]
        ];
        aqueductPillars.forEach(([px, pz]) => {
            const h = 11.0;
            // Base plinth
            this.addWallBox(px, 34.5, pz, 4.4, 1.0, 4.4, upperUnderMat, 0, false);
            // Column shaft
            const cylGeo = new THREE.CylinderGeometry(1.75, 1.95, h, 8);
            const cyl = new THREE.Mesh(cylGeo, ruinPillarMat);
            cyl.position.set(px, 34.0 + h * 0.5, pz);
            cyl.castShadow = true;
            cyl.receiveShadow = true;
            this.mapGroup.add(cyl);
            // Column capital
            this.addWallBox(px, 44.6, pz, 4.2, 0.8, 4.2, ruinPillarMat, 0, false);

            this.wallBoxes.push({
                minX: px - 2.1, maxX: px + 2.1,
                minY: 34.0, maxY: 45.0,
                minZ: pz - 2.1, maxZ: pz + 2.1
            });
        });

        // Connect aqueduct lintel beams overhead on East colonnade (Y in [45.0, 47.4], resting directly on the 45.0m capitals with solid collision!)
        this.addWallBox(47, 46.2, -8, 34.6, 2.4, 3.4, ruinPillarMat, 0, true);
        this.addWallBox(47, 46.2, 12, 34.6, 2.4, 3.4, ruinPillarMat, 0, true);

        // 2. Standalone Weathered Ruin Pillars on West & Northeast Upper Layer
        const ruinPillars = [
            [-32, 12, 8.5], [-48, 12, 10.5], [-62, 12, 7.5],
            [-62, -16, 9.5], [62, -45, 10.5], [62, -68, 8.5]
        ];
        ruinPillars.forEach(([px, pz, h]) => {
            this.addWallBox(px, 34.5, pz, 4.4, 1.0, 4.4, upperUnderMat, 0, false);
            const cylGeo = new THREE.CylinderGeometry(1.75, 2.0, h, 8);
            const cyl = new THREE.Mesh(cylGeo, ruinPillarMat);
            cyl.position.set(px, 34.0 + h * 0.5, pz);
            cyl.castShadow = true;
            cyl.receiveShadow = true;
            this.mapGroup.add(cyl);

            this.wallBoxes.push({
                minX: px - 2.1, maxX: px + 2.1,
                minY: 34.0, maxY: 34.0 + h,
                minZ: pz - 2.1, maxZ: pz + 2.1
            });
        });

        // Authentic jagged Upper-Layer Stone Spikes near ruin edges (targetable by Morphlings!)
        const upperSpikeMat = this.mat(0x5a6275, 0.88, 0.12);
        const upperSpikeTipMat = this.mat(0x6d5d8a, 0.72, 0.18);
        const upperSpikes = [
            [-28, 22], [28, 22], [-56, -24], [56, -24], [0, -84]
        ];
        upperSpikes.forEach(([sx, sz], idx) => {
            const sg = new THREE.Group();
            const main = new THREE.Mesh(new THREE.ConeGeometry(0.58, 2.35, 5), upperSpikeMat);
            main.position.set(0, 1.12, 0);
            main.rotation.set(0.06, 0.5 + idx, -0.05);
            main.castShadow = true;
            sg.add(main);
            const s1 = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.45, 5), upperSpikeTipMat);
            s1.position.set(0.42, 0.68, 0.22);
            s1.rotation.set(0.22, 0.8, -0.34);
            sg.add(s1);
            const s2 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.25, 5), upperSpikeMat);
            s2.position.set(-0.38, 0.58, -0.24);
            s2.rotation.set(-0.25, 0.4, 0.32);
            sg.add(s2);
            sg.position.set(sx, 34.0, sz);
            this.mapGroup.add(sg);
            this.addRoundCollider(sx, sz, 34.0, 34.0 + 2.3, 0.55, 0, true);
            this.morphProps.push({ type: 'spike', label: 'Stone Spike', x: sx, y: 34.0, z: sz, centerY: 35.1, radius: 1.3, isUpper: true });
        });
    }

    /* ========================================================================
       5. LANDMARK: RUINED CASTLE IN CENTER OF UPPER LAYER
          + LARGE RAMP WITH 1 SWITCHBACK LEADING TO THE ROOF (Y = 50.2)
       ======================================================================== */
    buildRuinedCastleAndSwitchback() {
        const castleMat = this.mat(0x636875, 0.85, 0.12);
        const castleTrimMat = this.mat(0x828896, 0.8, 0.14);
        const roofMat = this.mat(0x555a66, 0.88, 0.1);

        // Castle footprint: X in [-24, 24], Z in [-72, -34], Ground at Y = 34, Roof at Y = 50.2
        // Bastions rise from Y = 34.0 to Y = 47.8 (sitting cleanly underneath the roof slab Y = 47.8..50.2!)
        const wallH = 13.8;
        const wallY = 34.0 + wallH * 0.5;

        // 4 Massive Corner Bastions (X in [-24, -16] / [16, 24], Z in [-42, -34] / [-72, -64])
        const bastions = [
            [-20, -38], [20, -38], [-20, -68], [20, -68]
        ];
        bastions.forEach(([bx, bz]) => {
            this.addWallBox(bx, wallY, bz, 8, wallH, 8, castleMat, 0, true);
        });

        // High Arch Lintels connecting between the bastions (Y in [44.0, 47.8], leaving 10m archway clearance below!)
        // Enabled addCollider = true so jumping or climbing near the arches collides accurately!
        this.addWallBox(0, 45.9, -36, 32.0, 3.8, 4.0, castleTrimMat, 0, true); // South arch
        this.addWallBox(0, 45.9, -70, 32.0, 3.8, 4.0, castleTrimMat, 0, true); // North arch
        this.addWallBox(-22, 45.9, -53, 4.0, 3.8, 22.0, castleTrimMat, 0, true); // West arch
        this.addWallBox(22, 45.9, -53, 4.0, 3.8, 22.0, castleTrimMat, 0, true);  // East arch

        // Castle Roof Slab at Y = 47.8..50.2: X in [-25, 25], Z in [-73, -33]
        this.addWallBox(0, 49.0, -53, 50, 2.4, 40, roofMat, 0, true);

        // Register Castle Roof walkable surface (Y = 50.2)
        this.addWalkableRect(-25, 25, -73, -33, 50.2, 6, Infinity, 'castle_roof');

        // Ground floor inside the castle has ceilingY = 47.5 so players below stay on ground floor
        this.addWalkableRect(-24, 24, -72, -34, 34.0, 4, 47.5, 'castle_hall');

        // Broken battlements / crenellations along the Castle Roof edges (leaving West jumping ledge and South-East ramp bridge entrance open!)
        const crenellations = [
            { x: -14, z: -72, sx: 14, sy: 2.6, sz: 2 },
            { x: 14, z: -72, sx: 14, sy: 2.6, sz: 2 },
            { x: -14, z: -34, sx: 14, sy: 2.6, sz: 2 },
            { x: -24, z: -66, sx: 2, sy: 3.0, sz: 10 },
            { x: -24, z: -40, sx: 2, sy: 3.0, sz: 10 },
            { x: 24, z: -66, sx: 2, sy: 2.6, sz: 10 }
        ];
        crenellations.forEach(c => {
            this.addWallBox(c.x, 50.2 + c.sy * 0.5, c.z, c.sx, c.sy, c.sz, castleTrimMat, 0, true);
        });

        // West Jumping Ledge protruding from Castle Roof toward the Tall Scraggly Tower!
        // Extends from X = -25.0 out to X = -30.5 at Z in [-57, -49], Y = 48.2..50.2, with stone corbel support underneath
        this.addWallBox(-27.75, 49.2, -53, 5.5, 2.0, 8.0, castleTrimMat, 0, true);
        this.addWallBox(-25.8, 46.8, -53, 3.2, 2.8, 6.4, castleMat, 0, true);
        this.addWalkableRect(-30.5, -24.5, -57, -49, 50.2, 6, Infinity, 'castle_jump_ledge');

        // ====================================================================
        // LARGE RAMP WITH 1 SWITCHBACK LEADING TO THE CASTLE ROOF
        // Built with clean non-overlapping solid wedges & exact sloped under-colliders!
        // ====================================================================
        // 1. Ramp Leg 1 Solid Wedge (South -> North, rising from 34.02 at Z=-34 to 42.1 at Z=-64)
        this.createRampWedgeMesh(30.45, 10.8, -34.0, 34.02, -64.0, 42.1, 34.02, castleTrimMat);
        this.addRampUnderCollider(25.05, 35.85, -34.0, 34.0, -64.0, 42.1, 34.0);

        // ceilingY = 47.5 so players walking up Leg 1 underneath the overhead roof bridge stay on Leg 1!
        this.addWalkableRect(25.0, 36.2, -64.5, -33.5, (x, z) => {
            const t = Math.max(0, Math.min(1, (-34 - z) / 30));
            return 34.0 + t * 8.1;
        }, 6, 47.5, 'castle_ramp_leg1');

        // 2. Switchback Landing Solid Block (North end, X in [25.05, 48.0], Z in [-75.0, -64.0], Y = 34.02..42.1)
        const landingGeo = new THREE.BoxGeometry(22.95, 8.08, 11.0);
        const landingMesh = new THREE.Mesh(landingGeo, castleMat);
        landingMesh.position.set(36.525, 38.06, -69.5);
        landingMesh.castShadow = true;
        landingMesh.receiveShadow = true;
        this.mapGroup.add(landingMesh);
        // Ground-floor collider under landing (blocks ground players at Y=34; smooth step-up handles Leg 1 top!)
        this.wallBoxes.push({
            minX: 25.05, maxX: 48.0,
            minY: 34.0, maxY: 42.1,
            minZ: -75.0, maxZ: -64.0
        });
        // North parapet wall on the Switchback Landing (Z = -74.4, Y = 42.1..44.5) so it looks intentional and guards the turn
        this.addWallBox(36.525, 43.3, -74.4, 22.95, 2.4, 1.2, castleTrimMat, 0, true);

        this.addWalkableRect(25.0, 48.0, -75.0, -64.0, 42.1, 6, Infinity, 'castle_switchback_landing');

        // 3. Divider wall between Leg 1 and Leg 2 so players make the true 1-switchback turn
        this.addWallBox(36.5, 41.26, -49.0, 1.2, 14.48, 30.0, castleMat, 0, true);

        // 4. Ramp Leg 2 Solid Wedge (North -> South, rising from 42.1 at Z=-64 to 50.2 at Z=-34, solid down to Y = 34.02)
        this.createRampWedgeMesh(42.55, 10.85, -64.0, 42.1, -34.0, 50.2, 34.02, castleTrimMat);
        this.addRampUnderCollider(37.1, 48.0, -64.0, 42.1, -34.0, 50.2, 34.0);

        this.addWalkableRect(36.8, 48.0, -64.5, -33.5, (x, z) => {
            const t = Math.max(0, Math.min(1, (z - (-64)) / 30));
            return 42.1 + t * 8.1;
        }, 6, Infinity, 'castle_ramp_leg2');

        // 5. Top Roof Connection Bridge & Stone Arch Overhang above Ramp Leg 1 (Z in [-34.0, -25.0], Y = 50.2)
        // - East Pier under Leg 2 top landing (X in [37.1, 48.0], Z in [-34.0, -25.0], Y = 34.0..47.8 — sits cleanly UNDER bridge slab!)
        const eastBridgeGeo = new THREE.BoxGeometry(10.9, 13.8, 9.0);
        const eastBridgeMesh = new THREE.Mesh(eastBridgeGeo, castleMat);
        eastBridgeMesh.position.set(42.55, 40.9, -29.5);
        eastBridgeMesh.castShadow = true;
        eastBridgeMesh.receiveShadow = true;
        this.mapGroup.add(eastBridgeMesh);
        this.wallBoxes.push({
            minX: 37.1, maxX: 48.0,
            minY: 34.0, maxY: 47.8,
            minZ: -34.0, maxZ: -25.0
        });

        // - West Arch Buttress Pier tucked cleanly against the Southeast Castle Bastion (X in [20.0, 24.0], Z in [-33.9, -30.5], Y = 34.0..47.8)
        //   Leaves a wide-open 10m+ walkway along Z = -27 between the Tunnel Hole and East Plaza so giant Krator never gets snagged!
        this.addWallBox(22.0, 40.9, -32.2, 4.0, 13.8, 3.4, castleMat, 0, true);

        // - Overhead Stone Arch-Bridge Slab spanning cleanly from Castle Roof East edge (X = 25.0) to X = 48.0 (Y in [47.8, 50.2], Z in [-34.0, -25.0])
        //   Zero overlap with the Castle Roof Slab (maxX = 25.0) and zero Z-fighting!
        this.addWallBox(36.5, 49.0, -29.5, 23.0, 2.4, 9.0, castleTrimMat, 0, true);
        // - South entry extension slab connecting cleanly onto the South edge of the Castle Roof (X in [10.0, 25.0], Z in [-33.0, -25.0], Y in [47.8, 50.2])
        this.addWallBox(17.5, 49.0, -29.0, 15.0, 2.4, 8.0, castleTrimMat, 0, true);
        // - Low South parapet curb along the outer edge of the high roof bridge (Z = -25.6, Y = 50.2..52.2)
        this.addWallBox(29.0, 51.2, -25.6, 36.0, 2.0, 1.2, castleTrimMat, 0, true);

        // Walkable surface on top of the Stone Arch-Bridge (Y = 50.2) connecting Leg 2 seamlessly onto the Castle Roof!
        this.addWalkableRect(10.0, 48.0, -34.5, -25.0, 50.2, 6, Infinity, 'castle_roof_bridge');
    }

    /* ========================================================================
       6. LANDMARK: TALL SCRAGGLY TOWER (JUMPING DISTANCE FROM CASTLE ROOF)
          - Positioned at X = -47, Z = -53 (Just West of the Castle Jump Ledge!)
          - Gap between Castle Jump Ledge (X = -30.5) and Tower East Ledge (X = -35.5)
            is 5.0m — an exciting jump across the gap for both Krator & Fleshlings!
          - Also features a wrap-around base ramp from Y = 34 so Krator/AI can always
            reach the top even if they miss a jump!
       ======================================================================== */
    buildScragglyTower() {
        const towerMat = this.mat(0x525663, 0.9, 0.1);
        const cragMat = this.mat(0x6b7080, 0.85, 0.12);
        const beaconMat = this.mat(0xf59e0b, 0.2, 0.1, 0xf59e0b, 0.95);

        const tx = -47;
        const tz = -53;

        // Multi-tiered stone tower shaft rising from Y = 34.0 to Y = 47.8 (sits cleanly beneath the Crown slab Y = 47.8..49.6)
        const tier1 = new THREE.Mesh(new THREE.CylinderGeometry(8.6, 10.2, 5.2, 8), towerMat);
        tier1.position.set(tx, 36.6, tz);
        tier1.castShadow = true;
        tier1.receiveShadow = true;
        this.mapGroup.add(tier1);

        const tier2 = new THREE.Mesh(new THREE.CylinderGeometry(7.8, 8.6, 5.0, 8), cragMat);
        tier2.position.set(tx, 41.7, tz);
        tier2.castShadow = true;
        tier2.receiveShadow = true;
        this.mapGroup.add(tier2);

        const tier3 = new THREE.Mesh(new THREE.CylinderGeometry(9.2, 7.8, 3.6, 8), towerMat);
        tier3.position.set(tx, 46.0, tz);
        tier3.castShadow = true;
        tier3.receiveShadow = true;
        this.mapGroup.add(tier3);

        // Solid collider for the Scraggly Tower shaft (Y in [34.0, 47.8]) so players on the ground at Y=34 cannot walk through the tower base!
        // Three round tiers matching the visible stone (it flares out at the foot and under the crown)
        this.addRoundCollider(tx, tz, 34.0, 39.2, 9.8, 8.3);
        this.addRoundCollider(tx, tz, 39.2, 44.2, 8.3, 7.5);
        this.addRoundCollider(tx, tz, 44.2, 47.8, 7.5, 8.8);

        // Tower Crown Walkable Platform at Y = 47.8..49.6: X in [-56.5, -35.5], Z in [-62, -44]
        // East edge is at X = -35.5, only 5.0m from Castle Roof Jump Ledge at X = -30.5!
        this.addWallBox(-46.0, 48.7, tz, 21.0, 1.8, 18.0, cragMat, 0, true);

        this.addWalkableRect(-56.5, -35.5, -62.0, -44.0, 49.6, 7, Infinity, 'scraggly_tower_top');

        // Scraggly jagged spires around the tower crown (with solid wallBoxes colliders on each spire!)
        const spireOffsets = [
            [-54.5, -60.0, 7.0], [-54.5, -46.0, 5.5], [-46.0, -60.5, 8.5], [-46.0, -45.5, 6.0]
        ];
        spireOffsets.forEach(([sx, sz, sh]) => {
            this.addWallBox(sx, 50.0, sz, 3.2, 0.8, 3.2, cragMat, 0, true);
            const spireGeo = new THREE.ConeGeometry(1.65, sh, 6);
            const spire = new THREE.Mesh(spireGeo, towerMat);
            spire.position.set(sx, 49.6 + sh * 0.5, sz);
            spire.castShadow = true;
            spire.receiveShadow = true;
            this.mapGroup.add(spire);

            this.addRoundCollider(sx, sz, 49.6, 49.6 + sh, 1.6, 0);
        });

        // Glowing ancient beacon crystal floating atop the Scraggly Tower
        const beaconGeo = new THREE.OctahedronGeometry(1.6, 0);
        const beacon = new THREE.Mesh(beaconGeo, beaconMat);
        beacon.position.set(tx, 54.5, tz);
        this.mapGroup.add(beacon);
        this.runeCrystals.push(beacon);

        // Wrap-around Scraggly Stone Ramp on the West side of the Tower (X in [-66.7, -56.54], Z from -26 to -58)
        // Single solid stone wedge climbing from Y = 34.02 at Z = -26 to Y = 49.6 at Z = -58!
        this.createRampWedgeMesh(-61.62, 10.16, -26.0, 34.02, -58.0, 49.6, 34.02, cragMat);
        this.addRampUnderCollider(-66.7, -56.54, -26.0, 34.0, -58.0, 49.6, 34.0);

        this.addWalkableRect(-66.8, -56.2, -59.0, -25.5, (x, z) => {
            const t = Math.max(0, Math.min(1, (-26 - z) / 32));
            return 34.0 + t * 15.6;
        }, 7, Infinity, 'scraggly_tower_ramp');

        // Solid bridge block connecting top of Tower Ramp (X in [-66.7, -56.54], Z in [-62.0, -58.0], Y = 34.02..49.6) onto Tower Crown
        const tBridgeGeo = new THREE.BoxGeometry(10.16, 15.58, 4.0);
        const tBridge = new THREE.Mesh(tBridgeGeo, cragMat);
        tBridge.position.set(-61.62, 41.81, -60.0);
        tBridge.castShadow = true;
        tBridge.receiveShadow = true;
        this.mapGroup.add(tBridge);
        this.wallBoxes.push({
            minX: -66.7, maxX: -56.54,
            minY: 34.0, maxY: 49.6,
            minZ: -62.0, maxZ: -58.0
        });
        // North parapet curb at the top of the Tower Ramp turn (Z = -61.5, Y = 49.6..51.8)
        this.addWallBox(-61.62, 50.7, -61.5, 10.16, 2.2, 1.0, towerMat, 0, true);
        this.addWalkableRect(-66.8, -56.0, -62.0, -52.0, 49.6, 7, Infinity, 'scraggly_tower_bridge');
    }

    /* ========================================================================
       7. LOWER LAYER LANDMARK 1: LARGE BONE RIBCAGE & CAVERNOUS SKULL AT THE END
          - Located on the East side of the Lower Layer (X in [26, 66], Z in [-8, 84])
          - 7 pairs of giant curved ribs arch over a gritty spine road (Z = -4 to 50)
          - Terminates at a massive hollow Cavernous Skull (Z = 52 to 82) that
            both Fleshlings and giant Krator can walk right into!
       ======================================================================== */
    buildRibcageAndSkull() {
        const boneMat = this.mat(0xd8ccb8, 0.72, 0.06);
        const agedBoneMat = this.mat(0xb8a992, 0.82, 0.05);
        const eyeGlowMat = this.mat(0xef4444, 0.2, 0.1, 0xdc2626, 0.85);

        const centerX = 46;

        // Low ground-level vertebrae flagstones along the spine road from Z = -2 to Z = 48 (top at Y = 0.14m so crouching Fleshlings never clip)
        for (let z = -2; z <= 48; z += 5.5) {
            const vertGeo = new THREE.CylinderGeometry(2.6, 3.0, 0.24, 6);
            const vert = new THREE.Mesh(vertGeo, agedBoneMat);
            vert.position.set(centerX, 0.02, z);
            vert.receiveShadow = true;
            vert.userData = { isSurfaceDecal: true };
            this.mapGroup.add(vert);
        }

        // Overhead dorsal spine beam connecting all 7 rib arches at the crown (X = 46, Y = 17.2, Z in [-1, 48])
        this.addWallBox(centerX, 17.2, 23.4, 3.2, 2.0, 49.0, agedBoneMat, 0, true);

        // 7 Pairs of Giant Curved Ribs arching seamlessly from the ground up into the dorsal spine at Y = 17.2m
        for (let i = 0; i < 7; i++) {
            const rz = 0 + i * 7.8;
            [-1, 1].forEach(side => {
                // 1. Lower rib pillar (vertical base anchored in bone socket: socket Y = 0..1.2, shaft Y = 1.2..9.2 -> zero overlap!)
                const baseX = centerX + side * 14.5;
                this.addWallBox(baseX, 0.6, rz, 3.0, 1.2, 3.0, agedBoneMat, 0, false);
                this.addWallBox(baseX, 5.2, rz, 2.2, 8.0, 2.2, boneMat, 0, false);
                this.wallBoxes.push({
                    minX: baseX - 1.35, maxX: baseX + 1.35,
                    minY: 0.0, maxY: 9.2,
                    minZ: rz - 1.35, maxZ: rz + 1.35
                });

                // 2. Mid rib segment angling inward from (baseX, 8.8) to (centerX + side*9.8, 15.2)
                const midGeo = new THREE.BoxGeometry(2.1, 8.2, 2.1);
                const midMesh = new THREE.Mesh(midGeo, boneMat);
                midMesh.position.set(centerX + side * 12.15, 12.0, rz);
                midMesh.rotation.z = side * 0.58;
                midMesh.castShadow = true;
                midMesh.receiveShadow = true;
                this.mapGroup.add(midMesh);
                // Four short stacked solids follow the slant of the bone
                for (let k = 0; k < 4; k++) {
                    const segY = 8.5 + (k + 0.5) * 1.775;
                    const segX = centerX + side * (12.15 - (segY - 12.0) * Math.tan(0.58));
                    this.wallBoxes.push({
                        minX: segX - 1.55, maxX: segX + 1.55,
                        minY: segY - 0.89, maxY: segY + 0.89,
                        minZ: rz - 1.1, maxZ: rz + 1.1
                    });
                }

                // 3. Upper rib arch segment sloping upward toward the central dorsal spine (rotation.z = -side * 0.24 so center is highest!)
                const topGeo = new THREE.BoxGeometry(9.2, 1.9, 2.0);
                const topMesh = new THREE.Mesh(topGeo, agedBoneMat);
                topMesh.position.set(centerX + side * 5.6, 16.1, rz);
                topMesh.rotation.z = -side * 0.24;
                topMesh.castShadow = true;
                topMesh.receiveShadow = true;
                this.mapGroup.add(topMesh);
                for (let k = 0; k < 3; k++) {
                    const off = 1.1 + (k + 0.5) * 3.0;
                    const segY = 16.1 - (off - 5.6) * Math.tan(0.24);
                    this.wallBoxes.push({
                        minX: centerX + side * off - 1.5, maxX: centerX + side * off + 1.5,
                        minY: segY - 1.15, maxY: segY + 1.15,
                        minZ: rz - 1.1, maxZ: rz + 1.1
                    });
                }
            });
        }

        // ====================================================================
        // THE CAVERNOUS SKULL AT THE END OF THE RIBCAGE (X = 46, Z in [52, 82])
        // Hollow interior chamber: X in [33, 59] (26m wide), Z in [54, 79] (25m deep),
        // Ceiling height = 18.8m so giant Krator can walk right through the jaws!
        // ====================================================================
        // Left & Right Cranium Cheek/Temple Walls (Y in [0, 19])
        this.addWallBox(centerX - 15, 9.5, 67, 4.0, 19, 28, boneMat, 0, true);
        this.addWallBox(centerX + 15, 9.5, 67, 4.0, 19, 28, boneMat, 0, true);
        // Back Occipital Skull Wall (Z = 81, fitted cleanly between cheek walls)
        this.addWallBox(centerX, 9.5, 80, 26.0, 19, 4.0, agedBoneMat, 0, true);

        // Cranium Dome Roof (Y in [19.0, 23.5], with full collision!)
        this.addWallBox(centerX, 21.25, 67, 34, 4.5, 30, boneMat, 0, true);
        this.addWalkableRect(centerX - 15, centerX + 15, 52, 81, 0.0, 2, 18.8, 'skull_chamber');

        // Brow Ridge & Nasal Bridge over the North Jaw Entrance (Z = 53, Y = 14.0..19.0, with full collision!)
        // Leaves a 14.0m tall x 26m wide jaw entrance below it!
        this.addWallBox(centerX, 16.5, 53, 26.0, 5.0, 4.4, boneMat, 0, true);
        // Central nasal septum pillar above the jaw (Y = 13.5..18.5)
        this.addWallBox(centerX, 16.0, 50.6, 2.8, 5.0, 2.4, agedBoneMat, 0, true);

        // Two Glowing Red/Amber Eye Sockets framed in the Skull Brow (X = 38.5 and X = 53.5, Y = 16.8, Z = 50.8)
        [-7.5, 7.5].forEach(ox => {
            const eyeGeo = new THREE.OctahedronGeometry(1.9, 0);
            const eye = new THREE.Mesh(eyeGeo, eyeGlowMat);
            eye.position.set(centerX + ox, 16.8, 50.6);
            this.mapGroup.add(eye);
            this.runeCrystals.push(eye);
        });

        // Giant Fang Teeth flanking the Skull Jaw Entrance (with solid colliders on the lower fangs!)
        const fangMat = this.mat(0xf3ead8, 0.6, 0.05);
        [-10.5, 10.5].forEach(fx => {
            // Lower jaw fang pointing up (Y in [0, 4.5])
            const lowFang = new THREE.Mesh(new THREE.ConeGeometry(1.5, 4.5, 6), fangMat);
            lowFang.position.set(centerX + fx, 2.25, 53);
            lowFang.castShadow = true;
            lowFang.receiveShadow = true;
            this.mapGroup.add(lowFang);
            this.addRoundCollider(centerX + fx, 53, 0.0, 4.5, 1.45, 0);
            this.morphProps.push({ type: 'spike', label: 'Bone Spike', x: centerX + fx, y: 0, z: 53, centerY: 1.8, radius: 1.8, isUpper: false });

            // Upper jaw fang pointing down (Y in [10.0, 14.2])
            const highFang = new THREE.Mesh(new THREE.ConeGeometry(1.35, 4.2, 6), fangMat);
            highFang.rotation.x = Math.PI;
            highFang.position.set(centerX + fx * 0.75, 12.1, 53);
            highFang.castShadow = true;
            this.mapGroup.add(highFang);
            this.addRoundCollider(centerX + fx * 0.75, 53, 10.0, 14.2, 0, 1.3);
        });
    }

    /* ========================================================================
       8. LOWER LAYER LANDMARK 2: LARGE DEAD-END CAVE
          - Located on the West/Southwest side of the Lower Layer (X in [-75, -33], Z in [10, 82])
          - Entrance faces North at Z = 10 (X = -54), 24m wide and 15m high
          - Extends South into a deep, atmospheric Dead-End Chamber at Z = 78
       ======================================================================== */
    buildDeadEndCave() {
        const caveRockMat = this.mat(0x3a2a1d, 0.96, 0.03);
        const darkRockMat = this.mat(0x281c13, 0.98, 0.02);
        const crystalMat = this.mat(0xa855f7, 0.25, 0.1, 0x9333ea, 0.9);

        const cx = -54;

        // West Cave Wall (X = -72, Z in [10, 80], Y in [0, 19])
        this.addWallBox(-72, 9.5, 45, 6, 19, 70, caveRockMat, 0, true);
        // East Cave Wall (X = -36, Z in [10, 80], Y in [0, 19])
        this.addWallBox(-36, 9.5, 45, 6, 19, 70, caveRockMat, 0, true);
        // South Dead-End Back Wall (fitted cleanly between West & East cave walls at Z = 79)
        this.addWallBox(cx, 9.5, 79, 30.0, 19, 6, darkRockMat, 0, true);

        // Cave Entrance Arch Lintel at Z = 11.5 (Y in [15.0, 19.0], leaving 15m tall x 30m wide opening below!)
        this.addWallBox(cx, 17.0, 11.5, 30.0, 4.0, 3.0, darkRockMat, 0, true);

        // Cave Ceiling Slab (Y in [19.0, 25.0], sitting cleanly above the 19m walls with full collision!)
        this.addWallBox(cx, 22.0, 45, 42, 6, 72, caveRockMat, 0, true);
        this.addWalkableRect(-71, -37, 10, 78, 0.0, 2, 18.8, 'dead_end_cave');

        // Where the northern Cave Roof (Z in [10, 32], Y = 25.0) tucks beneath the Upper Layer West Wing (Y = 30.0),
        // bridge the 5m vertical gap with a solid rock abutment so the cave looks carved right into the island base!
        this.addWallBox(cx, 27.5, 21, 40, 5.0, 22, darkRockMat, 0, true);

        // Craggy Mountain Peaks on top of the Southern Cave Mound (strictly South of the Upper Layer overhang Z > 34
        // so they never poke through the Upper Layer floor at Z <= 32!)
        const moundPeaks = [
            [-61, 46, 13, 12], [-47, 56, 14, 15], [-57, 68, 13, 13]
        ];
        moundPeaks.forEach(([px, pz, pr, ph]) => {
            const peakGeo = new THREE.ConeGeometry(pr, ph, 6);
            const peak = new THREE.Mesh(peakGeo, caveRockMat);
            peak.position.set(px, 25.0 + ph * 0.5, pz);
            peak.castShadow = true;
            peak.receiveShadow = true;
            this.mapGroup.add(peak);
            this.addRoundCollider(px, pz, 25.0, 25.0 + ph, pr * 0.94, 0);
        });

        // Interior Stalactites hanging from Cave Ceiling & Glowing Cave Crystals on Stone Pedestals
        for (let i = 0; i < 10; i++) {
            const sx = cx - 12 + ((i * 11) % 24);
            const sz = 18 + i * 5.8;
            const sh = 3.2 + (i % 3) * 1.2;
            const stalGeo = new THREE.ConeGeometry(1.2, sh, 5);
            const stal = new THREE.Mesh(stalGeo, darkRockMat);
            stal.rotation.x = Math.PI;
            stal.position.set(sx, 19.0 - sh * 0.5, sz);
            this.mapGroup.add(stal);

            if (i % 2 === 0) {
                const pedX = cx + (i % 4 === 0 ? -13.0 : 13.0);
                // Rock pedestal base sitting firmly on the cave floor (Y in [0, 1.2]) with collider
                this.addWallBox(pedX, 0.6, sz, 2.4, 1.2, 2.4, darkRockMat, 0, true);
                const crysGeo = new THREE.OctahedronGeometry(1.05, 0);
                const crys = new THREE.Mesh(crysGeo, crystalMat);
                crys.position.set(pedX, 2.1, sz);
                this.mapGroup.add(crys);
                this.runeCrystals.push(crys);
                this.morphProps.push({ type: 'crystal', label: 'Cave Crystal', x: pedX, y: 0, z: sz, centerY: 1.6, radius: 1.7, isUpper: false });
            }
        }
    }

    /* ========================================================================
       MAP 2: THE MEADOW (FLESHLING HOME REALM)
       - Sweet wooded area with a sunlit Flower Glade opening in the center.
       - Patches of colored flowers matching all Hat Colors (Fleshlings can crouch
         inside them to blend in — especially when their hat matches the flower color!).
       - Trees are the destructible environment (spawned in spawnBoulders).
       ======================================================================== */
    buildMeadowMap() {
        this.scene.background = new THREE.Color(0x1f3842);
        this.scene.fog = new THREE.FogExp2(0x244247, 0.0032);
        this.addSkyDome(0x1f3842, 0x5f9187, 0x1b3036);

        const hemi = new THREE.HemisphereLight(0xe6f7d4, 0x2d4c1e, 0.82);
        hemi.position.set(0, 120, 0);
        this.mapGroup.add(hemi);

        const dirLight = new THREE.DirectionalLight(0xfff1c7, 1.0);
        dirLight.position.set(75, 140, -55);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.width = 2048;
        dirLight.shadow.mapSize.height = 2048;
        dirLight.shadow.camera.near = 10;
        dirLight.shadow.camera.far = 340;
        const d = 135;
        dirLight.shadow.camera.left = -d;
        dirLight.shadow.camera.right = d;
        dirLight.shadow.camera.top = d;
        dirLight.shadow.camera.bottom = -d;
        dirLight.shadow.bias = -0.0005;
        dirLight.shadow.normalBias = 0.32;
        this.mapGroup.add(dirLight);

        const rimLight = new THREE.DirectionalLight(0x74c69d, 0.35);
        rimLight.position.set(-65, 50, 70);
        this.mapGroup.add(rimLight);

        // Floating golden woodland fireflies / pollen motes
        const fireflyMat = this.mat(0xfef08a, 0.2, 0.0, 0xfacc15, 0.95);
        for (let i = 0; i < 36; i++) {
            const ang = (i / 36) * Math.PI * 2 + (i % 5) * 0.25;
            const dist = 14 + (i * 17) % 68;
            const y = 2.2 + (i % 6) * 1.8;
            const geo = new THREE.OctahedronGeometry(0.28 + (i % 3) * 0.08, 0);
            const mesh = new THREE.Mesh(geo, fireflyMat);
            mesh.position.set(Math.cos(ang) * dist, y, Math.sin(ang) * dist);
            this.mapGroup.add(mesh);
            this.floatingShards.push({ mesh, baseY: y, phase: i * 0.8, speed: 0.9 + (i % 4) * 0.25 });
        }

        const grassMat = this.mat(0x3a6b33, 0.92, 0.03);
        const gladeGrassMat = this.mat(0x4b833d, 0.9, 0.03);
        const cliffRockMat = this.mat(0x525b56, 0.92, 0.06);
        const barkMat = this.mat(0x543824, 0.94, 0.03);
        const heartwoodMat = this.mat(0x785235, 0.9, 0.04);
        const mossStoneMat = this.mat(0x6c7a6b, 0.88, 0.06);

        // Main Meadow Island Deck: X in [-90, 90], Z in [-90, 90], top at Y = 0.0
        const deckGeo = new THREE.BoxGeometry(180, 8, 180);
        const deckMesh = new THREE.Mesh(deckGeo, grassMat);
        deckMesh.position.set(0, -4, 0);
        deckMesh.receiveShadow = true;
        deckMesh.userData = { isMainDeck: true };
        this.mapGroup.add(deckMesh);

        this.addWalkableRect(-88, 88, -88, 88, 0.0, 1, Infinity, 'meadow_ground');

        // Sunlit Central Flower Glade Lawn Circle (radius 38m around center)
        const gladeLawn = new THREE.Mesh(new THREE.CylinderGeometry(38, 39, 0.08, 24), gladeGrassMat);
        gladeLawn.position.set(0, 0.02, 0);
        gladeLawn.receiveShadow = true;
        gladeLawn.userData = { isSurfaceDecal: true };
        this.mapGroup.add(gladeLawn);

        // Perimeter Woodland Cliff & Hedgerow Border (N/S fit cleanly between E/W with zero corner overlap!)
        const hedgeMat = this.mat(0x284e26, 0.94, 0.02);
        const borderWalls = [
            { x: 0, z: -88, sx: 172, sy: 5.5, sz: 4 },
            { x: 0, z: 88, sx: 172, sy: 5.5, sz: 4 },
            { x: -88, z: 0, sx: 4, sy: 5.5, sz: 180 },
            { x: 88, z: 0, sx: 4, sy: 5.5, sz: 180 }
        ];
        borderWalls.forEach(b => {
            this.addWallBox(b.x, b.sy * 0.5, b.z, b.sx, b.sy, b.sz, hedgeMat, 0, true);
        });

        // 1. Central Glade Wishing Shrine / Mossy Stone Well (X = 0, Z = 0)
        this.addWallBox(0, 1.4, 0, 5.6, 2.8, 5.6, mossStoneMat, 0, true);
        this.addWallBox(-2.2, 4.2, 0, 1.0, 2.8, 1.0, barkMat, 0, true);
        this.addWallBox(2.2, 4.2, 0, 1.0, 2.8, 1.0, barkMat, 0, true);
        this.addWallBox(0, 6.2, 0, 6.6, 1.2, 4.2, heartwoodMat, 0, true);

        // 2. North Landmark: Colossal Ancient Hollow Oak Stump & Root Ramp (X in [-18, 18], Z in [-70, -44], Y = 12.2m)
        //    Walls stop cleanly at Y = 11.2 right underneath the Y = 11.2..12.2 Canopy Deck (zero Z-fighting!)
        this.addWallBox(-15, 5.6, -57, 4.0, 11.2, 22.0, barkMat, 0, true);
        this.addWallBox(15, 5.6, -57, 4.0, 11.2, 22.0, barkMat, 0, true);
        this.addWallBox(0, 5.6, -67, 26.0, 11.2, 4.0, barkMat, 0, true);
        // Archway over the South Stump Hollow entrance (Z = -47, Y in [9.2, 11.2], leaving 9.2m clearance for Krator!)
        this.addWallBox(0, 10.2, -47, 26.0, 2.0, 4.0, barkMat, 0, true);
        // Top Stump Canopy Overlook Deck (Y in [11.2, 12.2])
        this.addWallBox(0, 11.7, -57, 34.0, 1.0, 24.0, heartwoodMat, 0, true);
        this.addWalkableRect(-17, 17, -69, -45, 12.2, 5, Infinity, 'meadow_stump_top');
        this.addWalkableRect(-13, 13, -65, -46, 0.0, 2, 9.1, 'meadow_stump_hollow');

        // Sloped Mossy Root Ramp climbing up the West side of the Giant Stump (X in [-27, -17], Z from -25 to -55, Y = 0 -> 12.2)
        this.createRampWedgeMesh(-22.0, 10.0, -25.0, 0.02, -55.0, 12.2, 0.02, barkMat);
        this.addRampUnderCollider(-27.0, -17.0, -25.0, 0.0, -55.0, 12.2, 0.0);
        this.addWalkableRect(-27.2, -16.8, -56.0, -24.5, (x, z) => {
            const t = Math.max(0, Math.min(1, (-25.0 - z) / 30.0));
            return t * 12.2;
        }, 5, Infinity, 'meadow_root_ramp');

        // Landing connecting top of Root Ramp onto the Stump Overlook Deck (X in [-27, -17], Z in [-65, -55])
        this.addWallBox(-22.0, 6.1, -60.0, 10.0, 12.2, 10.0, barkMat, 0, true);
        this.addWalkableRect(-27.2, -16.8, -65.0, -55.0, 12.2, 5, Infinity, 'meadow_root_landing');

        // 3. West Landmark: Giant Hollow Fallen Redwood Log Tunnel (X in [-64, -44], Z in [-24, 28])
        //    14m tall interior so both Krator and Fleshlings can charge right through it!
        this.addWallBox(-62, 7.0, 2, 3.6, 14.0, 50.0, barkMat, 0, true);
        this.addWallBox(-44, 7.0, 2, 3.6, 14.0, 50.0, barkMat, 0, true);
        this.addWallBox(-53, 15.2, 2, 21.6, 2.4, 50.0, barkMat, 0, true);
        this.addWalkableRect(-60.2, -45.8, -23, 27, 0.0, 2, 13.8, 'meadow_log_tunnel');

        // 4. East Landmark: Mossy Stone Arch Bridge & Giant Toadstools (X in [44, 62], Z in [-30, 30])
        //    North Ramp (Z = -28 to -10, Y = 0 -> 7.5), Bridge Deck (Z = -10 to 10, Y = 7.5), South Ramp (Z = 28 to 10, Y = 0 -> 7.5)
        this.createRampWedgeMesh(53.0, 10.0, -28.0, 0.02, -10.0, 7.5, 0.02, mossStoneMat);
        this.createRampWedgeMesh(53.0, 10.0, 28.0, 0.02, 10.0, 7.5, 0.02, mossStoneMat);
        this.addRampUnderCollider(48.0, 58.0, -28.0, 0.0, -10.0, 7.5, 0.0);
        this.addRampUnderCollider(48.0, 58.0, 28.0, 0.0, 10.0, 7.5, 0.0);
        // Bridge piers sit cleanly UNDER the Y=6.3..7.5 bridge deck at Z = ±8.5 (zero ramp/deck overlap!)
        this.addWallBox(53.0, 3.15, -8.5, 9.8, 6.3, 3.0, mossStoneMat, 0, true);
        this.addWallBox(53.0, 3.15, 8.5, 9.8, 6.3, 3.0, mossStoneMat, 0, true);
        // Bridge deck span at Y in [6.3, 7.5]
        this.addWallBox(53.0, 6.9, 0.0, 10.4, 1.2, 20.0, mossStoneMat, 0, true);
        this.addWalkableRect(47.8, 58.2, -28.5, -10.0, (x, z) => {
            const t = Math.max(0, Math.min(1, (z - (-28.0)) / 18.0));
            return t * 7.5;
        }, 5, Infinity, 'meadow_bridge_north');
        this.addWalkableRect(47.8, 58.2, -10.5, 10.5, 7.5, 5, Infinity, 'meadow_bridge_top');
        this.addWalkableRect(47.8, 58.2, 10.0, 28.5, (x, z) => {
            const t = Math.max(0, Math.min(1, (28.0 - z) / 18.0));
            return t * 7.5;
        }, 5, Infinity, 'meadow_bridge_south');

        // Giant Spotted Woodland Toadstools near East & South glade edges (solid stem colliders!)
        const capRedMat = this.mat(0xdc2626, 0.7, 0.05);
        const stemMat = this.mat(0xf5ebe0, 0.85, 0.03);
        const toadstools = [
            [36, -24, 5.5, 3.8], [36, 24, 6.2, 4.2], [-28, 48, 5.8, 4.0], [28, 48, 5.5, 3.8]
        ];
        toadstools.forEach(([tx, tz, th, tr]) => {
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.4, th, 8), stemMat);
            stem.position.set(tx, th * 0.5, tz);
            stem.castShadow = true;
            stem.receiveShadow = true;
            this.mapGroup.add(stem);
            const cap = new THREE.Mesh(new THREE.ConeGeometry(tr, 2.6, 9), capRedMat);
            cap.position.set(tx, th + 1.1, tz);
            cap.castShadow = true;
            cap.receiveShadow = true;
            this.mapGroup.add(cap);
            this.wallBoxes.push({
                minX: tx - 1.35, maxX: tx + 1.35,
                minY: 0.0, maxY: th,
                minZ: tz - 1.35, maxZ: tz + 1.35
            });
            this.addRoundCollider(tx, tz, th - 0.2, th + 2.4, tr * 0.95, 0, true);
            this.morphProps.push({ type: 'toadstool', label: 'Toadstool', x: tx, y: 0, z: tz, centerY: 2.5, radius: 2.6, isUpper: false });
        });

        // ====================================================================
        // 5. COLORED FLOWER PATCHES (MATCHING ALL HAT SELECTION COLORS!)
        //    When a Fleshling crouches (presses C) in a flower patch, their
        //    pointed hat sits at Y = 0.45..0.85m — right among the flower blooms!
        // ====================================================================
        const hatPalette = [
            '#ef4444', // Red
            '#3b82f6', // Blue
            '#22c55e', // Green
            '#eab308', // Yellow
            '#a855f7', // Purple
            '#f97316', // Orange
            '#ec4899', // Pink
            '#14b8a6', // Teal
            '#06b6d4', // Cyan
            '#84cc16', // Lime
            '#f43f5e', // Coral
            '#6366f1'  // Indigo
        ];

        const patchLocations = [
            // Inner Flower Glade Ring (8 primary hat colors right around the sunlit glade!)
            [-14, -12, 3.8, '#ef4444'],
            [14, -12, 3.8, '#3b82f6'],
            [-18, 4, 3.8, '#22c55e'],
            [18, 4, 3.8, '#eab308'],
            [-12, 18, 3.8, '#a855f7'],
            [12, 18, 3.8, '#f97316'],
            [0, -22, 3.9, '#ec4899'],
            [0, 24, 3.9, '#14b8a6'],
            // Outer Glade & Woodland Clearing Patches (all 12 hat colors + duplicates of primary 8)
            [-28, -22, 3.6, '#3b82f6'],
            [26, -20, 3.6, '#ef4444'],
            [-30, 18, 3.6, '#eab308'],
            [28, 18, 3.6, '#a855f7'],
            [-10, 38, 3.7, '#ec4899'],
            [12, 38, 3.7, '#22c55e'],
            [-36, -4, 3.5, '#f97316'],
            [34, -4, 3.5, '#14b8a6'],
            [-48, -42, 3.6, '#06b6d4'],
            [44, -44, 3.6, '#84cc16'],
            [-48, 48, 3.6, '#f43f5e'],
            [46, 48, 3.6, '#6366f1'],
            [0, 58, 3.8, '#ef4444'],
            [-22, 66, 3.6, '#3b82f6'],
            [22, 66, 3.6, '#eab308'],
            [0, -36, 3.6, '#a855f7']
        ];

        const stemGreenMat = this.mat(0x2d6a4f, 0.9, 0.02);
        const leafBedMat = this.mat(0x345e2c, 0.94, 0.02);
        const bloomInstMat = this.mat(0xffffff, 0.58, 0.05);

        const FLOWERS_PER_PATCH = 57; // 3x as dense as the original 19 flowers/patch!
        const totalFlowers = patchLocations.length * FLOWERS_PER_PATCH;
        const totalLeaves = patchLocations.length * Math.ceil(FLOWERS_PER_PATCH / 2);

        const stemGeo = new THREE.CylinderGeometry(0.06, 0.09, 1.0, 5);
        const bloomGeo = new THREE.ConeGeometry(1.0, 1.0, 7);
        const collarGeo = new THREE.CylinderGeometry(1.15, 0.5, 0.12, 6);
        const leafGeo = new THREE.BoxGeometry(0.38, 0.08, 0.18);

        const stemInst = new THREE.InstancedMesh(stemGeo, stemGreenMat, totalFlowers);
        const bloomInst = new THREE.InstancedMesh(bloomGeo, bloomInstMat, totalFlowers);
        const collarInst = new THREE.InstancedMesh(collarGeo, bloomInstMat, totalFlowers);
        const leafInst = new THREE.InstancedMesh(leafGeo, stemGreenMat, totalLeaves);
        bloomInst.castShadow = true;

        const dummy = new THREE.Object3D();
        const tmpColor = new THREE.Color();
        let flowerIdx = 0;
        let leafIdx = 0;

        patchLocations.forEach(([px, pz, rad, hexColor], pIdx) => {
            this.flowerPatches.push({ id: pIdx, x: px, y: 0, z: pz, radius: rad, color: hexColor });

            // Soft foliage bed disc
            const bed = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.06, 0.08, 14), leafBedMat);
            bed.position.set(px, 0.05, pz);
            bed.receiveShadow = true;
            bed.userData = { isSurfaceDecal: true };
            this.mapGroup.add(bed);

            // 57 lush flowers packed organically via golden-angle Vogel spiral (3x density!),
            // with large majority (~84%) in the patch's main color and a few random hat colors mixed around!
            for (let f = 0; f < FLOWERS_PER_PATCH; f++) {
                // Mix ~16% scattered accent flowers from other hat colors into each patch
                const isAccentMix = (f > 2) && (((f * 13 + pIdx * 7) % 6) === 0);
                if (isAccentMix) {
                    const altIdx = (pIdx + f * 5 + 3) % hatPalette.length;
                    const altHex = hatPalette[altIdx] === hexColor ? hatPalette[(altIdx + 1) % hatPalette.length] : hatPalette[altIdx];
                    tmpColor.set(altHex);
                } else {
                    tmpColor.set(hexColor);
                }
                const normR = Math.sqrt((f + 0.45) / FLOWERS_PER_PATCH);
                const ang = f * 2.3999632 + pIdx * 0.71;
                const rDist = normR * (rad - 0.24);
                const jitterX = (((f * 17 + pIdx * 11) % 7) - 3) * 0.035;
                const jitterZ = (((f * 23 + pIdx * 5) % 7) - 3) * 0.035;
                const fx = px + Math.cos(ang) * rDist + jitterX;
                const fz = pz + Math.sin(ang) * rDist + jitterZ;

                const stemH = 0.40 + ((f * 7 + pIdx * 3) % 6) * 0.048;
                const bloomH = 0.40 + ((f + pIdx) % 4) * 0.065;
                const bloomR = 0.27 + ((f * 3) % 4) * 0.025;
                const tiltX = (((f * 5 + pIdx) % 5) - 2) * 0.075;
                const tiltZ = (((f * 3 + pIdx * 2) % 5) - 2) * 0.075;

                // Stem
                dummy.position.set(fx, stemH * 0.5, fz);
                dummy.rotation.set(tiltX * 0.35, ang, tiltZ * 0.35);
                dummy.scale.set(1, stemH, 1);
                dummy.updateMatrix();
                stemInst.setMatrixAt(flowerIdx, dummy.matrix);

                // Pointed hat-shaped flower bloom
                dummy.position.set(fx, stemH + bloomH * 0.42, fz);
                dummy.rotation.set(tiltX, ang, tiltZ);
                dummy.scale.set(bloomR, bloomH, bloomR);
                dummy.updateMatrix();
                bloomInst.setMatrixAt(flowerIdx, dummy.matrix);
                bloomInst.setColorAt(flowerIdx, tmpColor);

                // Petal collar
                dummy.position.set(fx, stemH + 0.08, fz);
                dummy.rotation.set(tiltX * 0.5, ang, tiltZ * 0.5);
                dummy.scale.set(bloomR, 1, bloomR);
                dummy.updateMatrix();
                collarInst.setMatrixAt(flowerIdx, dummy.matrix);
                collarInst.setColorAt(flowerIdx, tmpColor);

                flowerIdx++;

                // Lush ground foliage leaves
                if (f % 2 === 0 && leafIdx < totalLeaves) {
                    dummy.position.set(fx + Math.cos(ang) * 0.14, 0.17, fz + Math.sin(ang) * 0.14);
                    dummy.rotation.set(0, f * 0.9 + pIdx, 0.25);
                    dummy.scale.set(1, 1, 1);
                    dummy.updateMatrix();
                    leafInst.setMatrixAt(leafIdx, dummy.matrix);
                    leafIdx++;
                }
            }
        });

        stemInst.instanceMatrix.needsUpdate = true;
        bloomInst.instanceMatrix.needsUpdate = true;
        if (bloomInst.instanceColor) bloomInst.instanceColor.needsUpdate = true;
        collarInst.instanceMatrix.needsUpdate = true;
        if (collarInst.instanceColor) collarInst.instanceColor.needsUpdate = true;
        leafInst.instanceMatrix.needsUpdate = true;

        this.mapGroup.add(stemInst);
        this.mapGroup.add(bloomInst);
        this.mapGroup.add(collarInst);
        this.mapGroup.add(leafInst);
    }

    // Check if (x, z) is inside a flower patch in The Meadow (and whether the Fleshling's hat matches the flower color!)
    getFlowerPatchCover(x, z, hatColor = '', isCrouching = false) {
        if (this.mapId !== 'meadow' || !this.flowerPatches || this.flowerPatches.length === 0) {
            return { inPatch: false, isHidden: false, colorMatch: false, patchColor: null };
        }
        const normHat = String(hatColor || '').trim().toLowerCase();
        for (let i = 0; i < this.flowerPatches.length; i++) {
            const fp = this.flowerPatches[i];
            const dx = x - fp.x;
            const dz = z - fp.z;
            if (dx * dx + dz * dz <= (fp.radius + 0.35) * (fp.radius + 0.35)) {
                const colorMatch = normHat.length > 0 && fp.color.toLowerCase() === normHat;
                return {
                    inPatch: true,
                    isHidden: !!isCrouching,
                    colorMatch,
                    patchColor: fp.color
                };
            }
        }
        return { inPatch: false, isHidden: false, colorMatch: false, patchColor: null };
    }

    /* ========================================================================
       MAP 3: THE KOLOSS REALM (BARREN PLAIN OF ETERNAL ROCK)
       - Barren plain full of rocky croppings, mesas, arches, and boulders.
       - Where the Koloss are born of the eternal rock.
       ======================================================================== */
    buildKolossMap() {
        this.scene.background = new THREE.Color(0x110e12);
        this.scene.fog = new THREE.FogExp2(0x19151a, 0.0034);
        this.addSkyDome(0x110e12, 0x2e1f1c, 0x0c090c);

        const hemi = new THREE.HemisphereLight(0xcbd5e1, 0x3b2f26, 0.72);
        hemi.position.set(0, 120, 0);
        this.mapGroup.add(hemi);

        const dirLight = new THREE.DirectionalLight(0xf1e4d1, 0.96);
        dirLight.position.set(-80, 145, -60);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.width = 2048;
        dirLight.shadow.mapSize.height = 2048;
        dirLight.shadow.camera.near = 10;
        dirLight.shadow.camera.far = 350;
        const d = 140;
        dirLight.shadow.camera.left = -d;
        dirLight.shadow.camera.right = d;
        dirLight.shadow.camera.top = d;
        dirLight.shadow.camera.bottom = -d;
        dirLight.shadow.bias = -0.0005;
        dirLight.shadow.normalBias = 0.32;
        this.mapGroup.add(dirLight);

        const rimLight = new THREE.DirectionalLight(0xd97706, 0.32);
        rimLight.position.set(70, -50, 65);
        this.mapGroup.add(rimLight);

        // Floating eternal rock monolith shards in the barren sky
        const shardMat = this.mat(0x3a3532, 0.92, 0.08);
        for (let i = 0; i < 30; i++) {
            const ang = (i / 30) * Math.PI * 2 + (i % 3) * 0.2;
            const dist = 128 + (i * 19) % 80;
            const y = -15 + ((i * 23) % 95);
            const size = 4.5 + (i % 4) * 2.5;
            const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(size, 0), shardMat);
            mesh.position.set(Math.cos(ang) * dist, y, Math.sin(ang) * dist);
            mesh.rotation.set(i * 0.5, i * 0.9, i * 0.3);
            this.mapGroup.add(mesh);
            this.floatingShards.push({ mesh, baseY: y, phase: i * 0.7, speed: 0.35 + (i % 4) * 0.12 });
        }

        const plainMat = this.mat(0x3e3a37, 0.95, 0.04);
        const basaltMat = this.mat(0x4f4a45, 0.9, 0.07);
        const darkBasaltMat = this.mat(0x2e2b28, 0.96, 0.04);
        const ridgeMat = this.mat(0x5c5650, 0.88, 0.08);
        const lithicGlowMat = this.mat(0xf59e0b, 0.25, 0.1, 0xd97706, 0.9);

        // Main Barren Plain Deck: X in [-96, 96], Z in [-96, 96], top at Y = 0.0
        const deckGeo = new THREE.BoxGeometry(192, 8, 192);
        const deckMesh = new THREE.Mesh(deckGeo, plainMat);
        deckMesh.position.set(0, -4, 0);
        deckMesh.receiveShadow = true;
        deckMesh.userData = { isMainDeck: true };
        this.mapGroup.add(deckMesh);

        this.addWalkableRect(-94, 94, -94, 94, 0.0, 1, Infinity, 'koloss_plain');

        // Jagged Basalt Border Cliffs around [-94, 94] (N/S fit cleanly between E/W with zero corner overlap!)
        const borderCliffs = [
            { x: 0, z: -94, sx: 184, sy: 6.5, sz: 4 },
            { x: 0, z: 94, sx: 184, sy: 6.5, sz: 4 },
            { x: -94, z: 0, sx: 4, sy: 6.5, sz: 192 },
            { x: 94, z: 0, sx: 4, sy: 6.5, sz: 192 }
        ];
        borderCliffs.forEach(c => {
            this.addWallBox(c.x, c.sy * 0.5, c.z, c.sx, c.sy, c.sz, darkBasaltMat, 0, true);
        });

        // 1. Central Birth Crater & Ring of Eternal Rock Monoliths (wide-open N/S/E/W cardinal gateways!)
        const craterRing = new THREE.Mesh(new THREE.CylinderGeometry(16, 18, 0.18, 16), darkBasaltMat);
        craterRing.position.set(0, 0.02, 0);
        craterRing.receiveShadow = true;
        craterRing.userData = { isSurfaceDecal: true };
        this.mapGroup.add(craterRing);

        // 4 monumental diagonal monoliths at 45/135/225/315 deg (radius 20.5m) -> 24m-wide open gateways N, S, E, and W!
        for (let i = 0; i < 4; i++) {
            const ang = (i / 4) * Math.PI * 2 + Math.PI / 4;
            const mx = Math.cos(ang) * 20.5;
            const mz = Math.sin(ang) * 20.5;
            const mh = 12.0 + (i % 2) * 2.5;
            // Plinth (Y = 0..1.6), Shaft sits cleanly ON TOP of plinth (Y = 1.6..mh) -> zero Z-fighting!
            this.addWallBox(mx, 0.8, mz, 5.2, 1.6, 5.2, darkBasaltMat, 0, false);
            this.addWallBox(mx, 1.6 + (mh - 1.6) * 0.5, mz, 4.0, mh - 1.6, 4.0, basaltMat, 0, false);
            this.wallBoxes.push({
                minX: mx - 2.4, maxX: mx + 2.4,
                minY: 0.0, maxY: mh,
                minZ: mz - 2.4, maxZ: mz + 2.4
            });
            const rune = new THREE.Mesh(new THREE.OctahedronGeometry(0.95, 0), lithicGlowMat);
            rune.position.set(mx, mh + 1.4, mz);
            this.mapGroup.add(rune);
            this.runeCrystals.push(rune);
        }

        // 2. North Shattered Basalt Mesa & Twin Causeway Ramps (X in [-36, 36], Z in [-76, -46], Y = 14.0m)
        //    Features a 22m-wide central Stone Archway pass-through underneath (X in [-11, 11], Y = 0..11.2m)
        this.addWallBox(-23.5, 7.0, -61.0, 25.0, 14.0, 30.0, basaltMat, 0, true);
        this.addWallBox(23.5, 7.0, -61.0, 25.0, 14.0, 30.0, basaltMat, 0, true);
        // Central Mesa Arch Bridge Slab (X in [-11, 11], Y in [11.2, 14.0], Z in [-76, -46])
        this.addWallBox(0.0, 12.6, -61.0, 22.0, 2.8, 30.0, ridgeMat, 0, true);
        this.addWalkableRect(-36.0, 36.0, -76.0, -46.0, 14.0, 5, Infinity, 'koloss_north_mesa');
        this.addWalkableRect(-11.0, 11.0, -76.0, -46.0, 0.0, 2, 11.0, 'koloss_mesa_arch');

        // West & East Sloped Rock Causeways climbing onto the North Mesa (Z from -16 to -46, Y = 0 -> 14.0)
        this.createRampWedgeMesh(-30.0, 10.0, -16.0, 0.02, -46.0, 14.0, 0.02, ridgeMat);
        this.createRampWedgeMesh(30.0, 10.0, -16.0, 0.02, -46.0, 14.0, 0.02, ridgeMat);
        this.addRampUnderCollider(-35.0, -25.0, -16.0, 0.0, -46.0, 14.0, 0.0);
        this.addRampUnderCollider(25.0, 35.0, -16.0, 0.0, -46.0, 14.0, 0.0);
        this.addWalkableRect(-35.2, -24.8, -46.5, -15.5, (x, z) => {
            const t = Math.max(0, Math.min(1, (-16.0 - z) / 30.0));
            return t * 14.0;
        }, 5, Infinity, 'koloss_west_causeway');
        this.addWalkableRect(24.8, 35.2, -46.5, -15.5, (x, z) => {
            const t = Math.max(0, Math.min(1, (-16.0 - z) / 30.0));
            return t * 14.0;
        }, 5, Infinity, 'koloss_east_causeway');

        // 3. South Basalt Ridge & Central Ramp (X in [-40, 40], Z in [50, 76], Y = 11.0m)
        this.addWallBox(0.0, 5.5, 63.0, 80.0, 11.0, 26.0, basaltMat, 0, true);
        this.addWalkableRect(-40.0, 40.0, 50.0, 76.0, 11.0, 5, Infinity, 'koloss_south_ridge');
        // Central Sloped Ramp climbing South onto the Ridge (X in [-9, 9], Z from 26 to 50, Y = 0 -> 11.0)
        this.createRampWedgeMesh(0.0, 18.0, 26.0, 0.02, 50.0, 11.0, 0.02, ridgeMat);
        this.addRampUnderCollider(-9.0, 9.0, 26.0, 0.0, 50.0, 11.0, 0.0);
        this.addWalkableRect(-9.2, 9.2, 25.5, 50.5, (x, z) => {
            const t = Math.max(0, Math.min(1, (z - 26.0) / 24.0));
            return t * 11.0;
        }, 5, Infinity, 'koloss_south_ramp');

        // 4. Distinct Stepped Rocky Croppings across East & West Plains (upper block starts cleanly at Y = 3.6!)
        const croppings = [
            // West Rocky Croppings
            { x: -62, z: -38, sx: 14, sy: 10, sz: 12 },
            { x: -66, z: 0,   sx: 16, sy: 12, sz: 18 },
            { x: -58, z: 36,  sx: 14, sy: 9.5, sz: 14 },
            // East Rocky Croppings
            { x: 62,  z: -38, sx: 14, sy: 10, sz: 12 },
            { x: 66,  z: 0,   sx: 16, sy: 12, sz: 18 },
            { x: 58,  z: 36,  sx: 14, sy: 9.5, sz: 14 }
        ];
        croppings.forEach((c, idx) => {
            // Stepped lower terrace (Y = 0..3.6) + main rock outcropping block cleanly above it (Y = 3.6..sy)
            this.addWallBox(c.x, 1.8, c.z, c.sx + 4.0, 3.6, c.sz + 4.0, darkBasaltMat, 0, true);
            this.addWallBox(c.x, 3.6 + (c.sy - 3.6) * 0.5, c.z, c.sx, c.sy - 3.6, c.sz, idx % 2 === 0 ? basaltMat : ridgeMat, 0, true);
        });

        // Authentic small Basalt Rock Spikes around the Koloss Plain (targetable by Morphlings!)
        const kSpikeMat = this.mat(0x57534e, 0.88, 0.12);
        const kSpikeTipMat = this.mat(0x78716c, 0.72, 0.18);
        const kolossSpikes = [
            [-18, -8, 0], [18, -8, 0], [-20, 26, 0], [20, 26, 0],
            [-42, -34, 0], [42, -34, 0], [-14, -56, 14.0], [14, 60, 11.0]
        ];
        kolossSpikes.forEach(([sx, sz, sy], idx) => {
            const sg = new THREE.Group();
            const main = new THREE.Mesh(new THREE.ConeGeometry(0.58, 2.35, 5), kSpikeMat);
            main.position.set(0, 1.12, 0);
            main.rotation.set(0.06, 0.4 + idx, -0.05);
            main.castShadow = true;
            sg.add(main);
            const s1 = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.45, 5), kSpikeTipMat);
            s1.position.set(0.42, 0.68, 0.22);
            s1.rotation.set(0.22, 0.8, -0.34);
            sg.add(s1);
            const s2 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.25, 5), kSpikeMat);
            s2.position.set(-0.38, 0.58, -0.24);
            s2.rotation.set(-0.25, 0.4, 0.32);
            sg.add(s2);
            sg.position.set(sx, sy, sz);
            this.mapGroup.add(sg);
            this.addRoundCollider(sx, sz, sy, sy + 2.3, 0.55, 0, true);
            this.morphProps.push({ type: 'spike', label: 'Basalt Spike', x: sx, y: sy, z: sz, centerY: sy + 1.1, radius: 1.3, isUpper: false });
        });
    }

    /* ========================================================================
       9. DESTRUCTIBLE BOULDERS (REALM & KOLOSS) OR DESTRUCTIBLE TREES (MEADOW)
          - Deterministically spawned using match seed so all peers share exact IDs
       ======================================================================== */
    spawnBoulders(seed = 1337) {
        // Clear existing boulders/trees & kill spots
        this.boulders.forEach(b => {
            if (b.mesh) this.mapGroup.remove(b.mesh);
        });
        this.boulders = [];
        this.clearKillSpots();

        // Deterministic PRNG from seed
        let s = seed >>> 0;
        const rand = () => {
            s = (s * 1664525 + 1013904223) >>> 0;
            return (s & 0xfffffff) / 0xfffffff;
        };

        if (this.mapId === 'meadow') {
            // ================================================================
            // MEADOW MODE: DESTRUCTIBLE TREES!
            // ================================================================
            const trunkMat = this.mat(0x5c3d28, 0.92, 0.03);
            const leafMats = [
                this.mat(0x2d6a4f, 0.86, 0.03),
                this.mat(0x40916c, 0.85, 0.03),
                this.mat(0x3a7d44, 0.88, 0.03)
            ];

            const treeCoords = [
                // Inner Wooded Ring around the Central Flower Glade
                [-34, -30], [-20, -34], [20, -34], [34, -30],
                [-40, -14], [40, -14], [-40, 12], [40, 12],
                [-34, 32], [-18, 34], [18, 34], [34, 32],
                // North Woods & Around Giant Hollow Stump
                [-72, -72], [-54, -72], [-36, -72], [36, -72], [54, -72], [72, -72],
                [-72, -52], [-42, -54], [28, -54], [48, -54], [70, -52],
                [-36, -40], [28, -40], [52, -38], [72, -34],
                // West Woods (around Fallen Redwood Log Tunnel)
                [-76, -32], [-76, -12], [-76, 12], [-76, 32],
                [-34, -22], [-34, 24], [-72, 52], [-56, 40],
                // East Woods (around Stone Creek Bridge & Toadstools)
                [72, -18], [72, 0], [72, 18], [72, 38],
                [66, -36], [66, 36], [38, -36], [38, 36],
                // South Woods & Glade Approaches
                [-72, 72], [-52, 72], [-34, 72], [-14, 72], [14, 72], [34, 72], [52, 72], [72, 72],
                [-62, 58], [-38, 62], [-16, 54], [16, 54], [46, 62], [62, 58],
                // Scattered Accent Trees on the Stump Top & Glade Fringe
                [-10, -58, 'stump'], [10, -58, 'stump'], [-24, -8], [24, -8], [-24, 12], [24, 12]
            ];

            treeCoords.forEach(([bx, bz, zone], idx) => {
                const radius = 1.55 + rand() * 0.55;
                const jx = bx + (rand() - 0.5) * 1.8;
                const jz = bz + (rand() - 0.5) * 1.8;
                const refY = zone === 'stump' ? 12.2 : 0.0;

                const groundY = this.getGroundHeight(jx, jz, refY + 2);
                const bPos = new THREE.Vector3(jx, groundY, jz);
                this.resolveHorizontalCollisions(bPos, radius * 1.1, groundY, groundY + 6.0, false, null);
                const finalX = bPos.x;
                const finalZ = bPos.z;

                const treeGroup = new THREE.Group();
                const yOffset = radius * 0.68;
                const trunkH = 3.2 + rand() * 1.2;
                const trunk = new THREE.Mesh(
                    new THREE.CylinderGeometry(radius * 0.42, radius * 0.62, trunkH, 7),
                    trunkMat
                );
                trunk.position.set(0, -yOffset + trunkH * 0.5, 0);
                trunk.castShadow = true;
                trunk.receiveShadow = true;
                treeGroup.add(trunk);

                const lMat = leafMats[idx % leafMats.length];
                const cone1 = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.75, 3.8, 7), lMat);
                cone1.position.set(0, -yOffset + trunkH + 0.9, 0);
                cone1.castShadow = true;
                cone1.receiveShadow = true;
                treeGroup.add(cone1);

                const cone2 = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.38, 3.4, 7), lMat);
                cone2.position.set(0, -yOffset + trunkH + 2.7, 0);
                cone2.castShadow = true;
                cone2.receiveShadow = true;
                treeGroup.add(cone2);

                const cone3 = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.95, 2.8, 7), lMat);
                cone3.position.set(0, -yOffset + trunkH + 4.3, 0);
                cone3.castShadow = true;
                cone3.receiveShadow = true;
                treeGroup.add(cone3);

                const baseScale = new THREE.Vector3(1, 1, 1);
                treeGroup.rotation.y = rand() * Math.PI * 2;
                treeGroup.position.set(finalX, groundY + yOffset, finalZ);
                this.mapGroup.add(treeGroup);

                this.boulders.push({
                    id: idx,
                    x: finalX,
                    y: groundY,
                    z: finalZ,
                    radius: radius * 0.95,
                    baseScale,
                    isTree: true,
                    alive: true,
                    isHeld: false,
                    isThrown: false,
                    vx: 0,
                    vy: 0,
                    vz: 0,
                    mesh: treeGroup,
                    zone: zone || 'meadow'
                });
            });
            return;
        }

        const upperBoulderMat = this.mat(0x88909e, 0.85, 0.1);
        const lowerBoulderMat = this.mat(0x6e5039, 0.92, 0.05);
        const kolossBoulderMat = this.mat(0x69625a, 0.9, 0.08);

        const boulderCoords = (this.mapId === 'koloss') ? [
            // --- KOLOSS REALM: Barren Plain, Rocky Croppings, North Mesa & South Ridge ---
            [-24, -18, 'plain'], [24, -18, 'plain'], [-24, 18, 'plain'], [24, 18, 'plain'],
            [-28, -8, 'plain'], [28, -8, 'plain'], [-28, 12, 'plain'], [28, 12, 'plain'],
            [-44, -22, 'plain'], [44, -22, 'plain'], [-44, 20, 'plain'], [44, 20, 'plain'],
            [-18, -32, 'plain'], [18, -32, 'plain'], [-10, -36, 'plain'], [14, 38, 'plain'],
            [-24, 34, 'plain'], [24, 34, 'plain'], [-32, 44, 'plain'], [32, 44, 'plain'],
            [-78, -68, 'plain'], [-54, -68, 'plain'], [54, -68, 'plain'], [78, -68, 'plain'],
            [-80, -22, 'plain'], [-80, 22, 'plain'], [80, -22, 'plain'], [80, 22, 'plain'],
            [-76, 62, 'plain'], [-54, 68, 'plain'], [54, 68, 'plain'], [76, 62, 'plain'],
            [-46, -4, 'plain'], [46, -4, 'plain'], [-48, -52, 'plain'], [48, -52, 'plain'],
            // North Mesa Top (Y = 14)
            [-24, -58, 'mesa'], [0, -58, 'mesa'], [24, -58, 'mesa'], [-14, -68, 'mesa'], [14, -68, 'mesa'],
            // South Ridge Top (Y = 11)
            [-28, 62, 'ridge'], [-10, 66, 'ridge'], [10, 66, 'ridge'], [28, 62, 'ridge'],
            // Outer Barren Plain Ring
            [-32, -82, 'plain'], [14, -84, 'plain'], [32, -82, 'plain'],
            [-26, 84, 'plain'], [0, 84, 'plain'], [26, 84, 'plain']
        ] : [
            // --- UPPER LAYER: Around Ruined Castle & Courtyard (clear of upstairs ramp exit & walkways!) ---
            [-26, -16, 'upper'], [24, -18, 'upper'], [-34, -38, 'upper'], [-34, -66, 'upper'],
            [-11, -46, 'upper'], [11, -60, 'upper'], [0, -64, 'upper'], [-18, -82, 'upper'],
            [18, -82, 'upper'], [42, -82, 'upper'], [-42, -82, 'upper'],
            // --- UPPER LAYER: Castle Roof & Switchback Ramp ---
            [-12, -44, 'roof'], [12, -62, 'roof'], [0, -52, 'roof'], [12, -44, 'roof'],
            // --- UPPER LAYER: Tall Scraggly Tower & West Ruins ---
            [-48, -58, 'tower'], [-42, -48, 'tower'], [-54, -14, 'upper'], [-42, -20, 'upper'],
            [-54, 4, 'upper'], [-36, 22, 'upper'], [-64, 22, 'upper'],
            // --- UPPER LAYER: East Aqueduct & Ancient Stones ---
            [26, -12, 'upper'], [40, -2, 'upper'], [56, 2, 'upper'], [38, 22, 'upper'],
            [58, 22, 'upper'], [66, -28, 'upper'], [66, -56, 'upper'], [22, 22, 'upper'],

            // --- LOWER LAYER: Giant Bone Ribcage & Cavernous Skull ---
            [40, 8, 'lower'], [52, 18, 'lower'], [39, 32, 'lower'], [52, 42, 'lower'],
            [38, 60, 'lower'], [54, 62, 'lower'], [53, 73, 'lower'], [40, 74, 'lower'],
            [24, 26, 'lower'], [68, 30, 'lower'], [70, 58, 'lower'], [21, 42, 'lower'],

            // --- LOWER LAYER: Large Dead-End Cave (offset from center aisle so Krator never wedges!) ---
            [-61, 20, 'lower'], [-62, 30, 'lower'], [-45, 34, 'lower'], [-60, 46, 'lower'],
            [-46, 54, 'lower'], [-62, 64, 'lower'], [-46, 68, 'lower'], [-58, 72, 'lower'],

            // --- LOWER LAYER: Boneyard, Ramp Base & Northern Under-Overhang ---
            [-18, 52, 'lower'], [18, 52, 'lower'], [-6, 62, 'lower'], [8, 72, 'lower'],
            [-24, 72, 'lower'], [22, 80, 'lower'], [-22, 22, 'lower'], [22, 12, 'lower'],
            [-28, -18, 'lower'], [26, -22, 'lower'], [-46, -34, 'lower'], [48, -34, 'lower'],
            [-68, -12, 'lower'], [70, -10, 'lower']
        ];

        boulderCoords.forEach(([bx, bz, zone], idx) => {
            const radius = 1.65 + rand() * 0.75;
            const jx = bx + (rand() - 0.5) * 2.2;
            const jz = bz + (rand() - 0.5) * 2.2;

            let refY = 0;
            if (zone === 'upper') refY = 34;
            else if (zone === 'roof') refY = 50.2;
            else if (zone === 'switchback') refY = 42.1;
            else if (zone === 'tower') refY = 49.6;
            else if (zone === 'mesa') refY = 14.0;
            else if (zone === 'ridge') refY = 11.0;

            const groundY = this.getGroundHeight(jx, jz, refY + 2);
            const bPos = new THREE.Vector3(jx, groundY, jz);
            this.resolveHorizontalCollisions(bPos, radius * 1.1, groundY, groundY + radius * 1.8, false, null);
            const finalX = bPos.x;
            const finalZ = bPos.z;

            const geo = new THREE.DodecahedronGeometry(radius, 0);
            const isUpper = groundY > 20;
            const bMat = (this.mapId === 'koloss') ? kolossBoulderMat : (isUpper ? upperBoulderMat : lowerBoulderMat);
            const mesh = new THREE.Mesh(geo, bMat);

            const baseScale = new THREE.Vector3(1.05 + rand() * 0.25, 0.82 + rand() * 0.2, 1.0 + rand() * 0.25);
            mesh.scale.copy(baseScale);
            mesh.rotation.set(rand() * 0.4, rand() * Math.PI * 2, rand() * 0.4);
            mesh.position.set(finalX, groundY + radius * 0.68, finalZ);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.mapGroup.add(mesh);

            this.boulders.push({
                id: idx,
                x: finalX,
                y: groundY,
                z: finalZ,
                radius: radius * 1.05,
                baseScale,
                isTree: false,
                alive: true,
                isHeld: false,
                isThrown: false,
                vx: 0,
                vy: 0,
                vz: 0,
                mesh,
                zone
            });
        });
    }

    // Spawn a real destructible boulder or tree dynamically placed by a Litterling!
    spawnDynamicBoulder(opts) {
        if (!opts || !this.mapGroup) return null;
        const id = typeof opts.id === 'number' ? opts.id : this.boulders.length;
        if (this.boulders[id] && this.boulders[id].mesh) {
            return this.boulders[id];
        }

        const isTree = opts.isTree !== undefined ? !!opts.isTree : (this.mapId === 'meadow');
        const x = Number(opts.x) || 0;
        const y = Number(opts.y) || 0;
        const z = Number(opts.z) || 0;
        const radius = Number(opts.radius) || (isTree ? 1.48 : 1.55);
        const rotY = Number(opts.rotY) || 0;
        const variant = (parseInt(opts.variant, 10) || 0) % 3;
        const animatePop = opts.animatePop !== false;

        let mesh = null;
        let baseScale = new THREE.Vector3(1, 1, 1);
        let colliderRadius = radius;

        if (isTree) {
            const trunkMat = this.mat(0x5c3d28, 0.9, 0.03);
            const leafHexes = [0x2d6a4f, 0x40916c, 0x3a7d44];
            const lMat = this.mat(leafHexes[variant], 0.86, 0.03);

            const treeGroup = new THREE.Group();
            const yOffset = radius * 0.68;
            const trunkH = 3.1 + variant * 0.35;
            const trunk = new THREE.Mesh(
                new THREE.CylinderGeometry(radius * 0.42, radius * 0.62, trunkH, 7),
                trunkMat
            );
            trunk.position.set(0, -yOffset + trunkH * 0.5, 0);
            trunk.castShadow = true;
            trunk.receiveShadow = true;
            treeGroup.add(trunk);

            const cone1 = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.72, 3.6, 7), lMat);
            cone1.position.set(0, -yOffset + trunkH + 0.85, 0);
            cone1.castShadow = true;
            cone1.receiveShadow = true;
            treeGroup.add(cone1);

            const cone2 = new THREE.Mesh(new THREE.ConeGeometry(radius * 1.35, 3.2, 7), lMat);
            cone2.position.set(0, -yOffset + trunkH + 2.55, 0);
            cone2.castShadow = true;
            cone2.receiveShadow = true;
            treeGroup.add(cone2);

            const cone3 = new THREE.Mesh(new THREE.ConeGeometry(radius * 0.92, 2.6, 7), lMat);
            cone3.position.set(0, -yOffset + trunkH + 4.05, 0);
            cone3.castShadow = true;
            cone3.receiveShadow = true;
            treeGroup.add(cone3);

            treeGroup.rotation.y = rotY;
            treeGroup.position.set(x, y + yOffset, z);
            if (animatePop) treeGroup.scale.setScalar(0.08);
            this.mapGroup.add(treeGroup);
            mesh = treeGroup;
            colliderRadius = radius * 0.95;
        } else {
            const isUpper = y > 20;
            const matHex = this.mapId === 'koloss' ? 0x69625a : (isUpper ? 0x88909e : 0x6e5039);
            const bMat = this.mat(matHex, 0.88, 0.08);
            const geo = new THREE.DodecahedronGeometry(radius, 0);
            mesh = new THREE.Mesh(geo, bMat);
            baseScale = new THREE.Vector3(1.06, 0.86, 1.04);
            mesh.scale.copy(animatePop ? baseScale.clone().multiplyScalar(0.08) : baseScale);
            mesh.rotation.set(0.15, rotY, 0.12);
            mesh.position.set(x, y + radius * 0.68, z);
            mesh.castShadow = true;
            mesh.receiveShadow = true;
            this.mapGroup.add(mesh);
            colliderRadius = radius * 1.04;
        }

        const entry = {
            id,
            x,
            y,
            z,
            radius: colliderRadius,
            baseScale,
            isTree,
            isDynamic: true,
            popTimer: animatePop ? 0.24 : 0,
            spawnParams: { id, x, y, z, radius, rotY, isTree, variant },
            alive: true,
            isHeld: false,
            isThrown: false,
            vx: 0,
            vy: 0,
            vz: 0,
            mesh,
            zone: isTree ? 'meadow' : (this.mapId === 'koloss' ? 'plain' : (y > 20 ? 'upper' : 'lower'))
        };

        while (this.boulders.length < id) {
            this.boulders.push({ id: this.boulders.length, alive: false, isHeld: false, isThrown: false, x: 0, y: -999, z: 0, radius: 1, mesh: null });
        }
        this.boulders[id] = entry;
        return entry;
    }

    // Clear all squish spots on the ground
    clearKillSpots() {
        if (!this.killSpots) return;
        this.killSpots.forEach(spot => {
            this.mapGroup.remove(spot);
        });
        this.killSpots = [];
    }

    // Leave a persistent squish/splat spot on the ground when a Fleshling is killed
    spawnKillSpot(x, y, z, hatColor = '#ef4444') {
        let floorY = this.getGroundHeight(x, z, y + 2.5, 4.5);
        if (floorY < -900) floorY = y;

        const spotGroup = new THREE.Group();
        spotGroup.position.set(x, floorY + 0.03, z);

        // If on the main connecting ramp in Krator's Realm, tilt the spot to match the ramp slope!
        if (this.mapId === 'realm' && Math.abs(x) <= 11.2 && z >= -23.5 && z <= 49.0 && Math.abs(floorY - ((48 - z) / 70) * 34) < 2.5) {
            spotGroup.rotation.x = Math.atan2(34, 70);
        }

        const outerMat = this.mat(0x7f1d1d, 0.72, 0.05);
        const innerMat = this.mat(0x450a0a, 0.65, 0.08);
        const accentMat = this.mat(hatColor, 0.75, 0.05);
        [outerMat, innerMat, accentMat].forEach(m => {
            m.polygonOffset = true;
            m.polygonOffsetFactor = -2;
            m.polygonOffsetUnits = -2;
        });

        const puddleGeo = new THREE.CylinderGeometry(1.45, 1.65, 0.04, 9);
        const puddle = new THREE.Mesh(puddleGeo, outerMat);
        puddle.scale.set(1.15, 1.0, 0.92);
        puddle.rotation.y = (x + z) * 0.7;
        puddle.receiveShadow = true;
        spotGroup.add(puddle);

        const coreGeo = new THREE.CylinderGeometry(0.92, 1.05, 0.05, 7);
        const core = new THREE.Mesh(coreGeo, innerMat);
        core.position.set(0.08, 0.01, -0.06);
        spotGroup.add(core);

        for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2 + (i % 2) * 0.35;
            const dist = 1.35 + (i % 3) * 0.42;
            const rad = 0.22 + (i % 3) * 0.11;
            const dropGeo = new THREE.CylinderGeometry(rad, rad * 1.15, 0.04, 6);
            const drop = new THREE.Mesh(dropGeo, i === 0 ? accentMat : outerMat);
            drop.position.set(Math.cos(ang) * dist, 0.0, Math.sin(ang) * dist);
            spotGroup.add(drop);
        }

        this.mapGroup.add(spotGroup);
        this.killSpots.push(spotGroup);
    }

    // Shatter a boulder or tree by ID and spawn angled debris particles
    destroyBoulder(id) {
        const b = this.boulders[id];
        if (!b || !b.alive) return false;
        b.alive = false;
        b.isHeld = false;
        b.isThrown = false;
        if (b.mesh) {
            b.mesh.visible = false;
        }

        const barkMat = b.isTree ? this.mat(0x5c3d28, 0.9, 0.03) : null;
        const leafMat = b.isTree ? this.mat(0x2d6a4f, 0.85, 0.03) : null;
        const shardMat = (!b.isTree && b.mesh && b.mesh.material) ? b.mesh.material : this.mat(0x777777);

        for (let i = 0; i < 12; i++) {
            const size = 0.35 + Math.random() * 0.48;
            const geo = new THREE.DodecahedronGeometry(size, 0);
            const mat = b.isTree ? (i % 2 === 0 ? leafMat : barkMat) : shardMat;
            const shard = new THREE.Mesh(geo, mat);
            shard.position.set(
                b.x + (Math.random() - 0.5) * b.radius,
                b.y + 0.8 + Math.random() * (b.isTree ? 3.5 : b.radius),
                b.z + (Math.random() - 0.5) * b.radius
            );
            const angle = Math.random() * Math.PI * 2;
            const speed = 4 + Math.random() * 9;
            this.mapGroup.add(shard);
            this.shatterParticles.push({
                mesh: shard,
                vx: Math.cos(angle) * speed,
                vy: 5 + Math.random() * 8,
                vz: Math.sin(angle) * speed,
                rx: (Math.random() - 0.5) * 8,
                ry: (Math.random() - 0.5) * 8,
                life: 1.4
            });
        }
        return true;
    }

    // Spawn a dramatic swirling puff of smoke when a Fleshling activates Invisibility!
    spawnSmokePuff(pos, hatColor = '#38bdf8') {
        if (!pos || !this.mapGroup) return;
        const baseY = (pos.y || 0) + 0.65;
        const puffCount = 16;

        for (let i = 0; i < puffCount; i++) {
            const isTinted = (i % 4 === 0);
            const mat = new THREE.MeshBasicMaterial({
                color: isTinted ? hatColor : (i % 2 === 0 ? 0xe2f2ff : 0xcbd5e1),
                transparent: true,
                opacity: isTinted ? 0.68 : 0.78,
                depthWrite: false
            });
            const rad = 0.24 + (i % 4) * 0.11;
            const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 1), mat);
            const ang = (i / puffCount) * Math.PI * 2 + (Math.random() - 0.5) * 0.45;
            const spreadR = 0.15 + Math.random() * 0.45;
            mesh.position.set(
                pos.x + Math.cos(ang) * spreadR,
                baseY + (Math.random() - 0.35) * 0.75,
                pos.z + Math.sin(ang) * spreadR
            );
            this.mapGroup.add(mesh);
            const outSpeed = 1.4 + Math.random() * 2.4;
            this.smokePuffs.push({
                mesh,
                mat,
                vx: Math.cos(ang) * outSpeed,
                vy: 1.0 + Math.random() * 2.1,
                vz: Math.sin(ang) * outSpeed,
                baseOpacity: mat.opacity,
                age: 0,
                maxLife: 0.72 + Math.random() * 0.48,
                isRing: false
            });
        }

        // Expanding wispy smoke ring on the ground where the Fleshling vanished
        const ringMat = new THREE.MeshBasicMaterial({
            color: 0xbae6fd,
            transparent: true,
            opacity: 0.72,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.25, 0.62, 18), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(pos.x, (pos.y || 0) + 0.12, pos.z);
        this.mapGroup.add(ring);
        this.smokePuffs.push({
            mesh: ring,
            mat: ringMat,
            vx: 0,
            vy: 0.25,
            vz: 0,
            baseOpacity: 0.72,
            age: 0,
            maxLife: 0.62,
            isRing: true
        });
    }

    // Swirling magical transform burst when a Morphling morphs into or out of a prop!
    spawnMorphBurst(pos, colorHex = '#a78bfa', entering = true) {
        if (!pos || !this.mapGroup) return;
        const baseY = (pos.y || 0) + 0.85;
        const count = 14;
        for (let i = 0; i < count; i++) {
            const mat = new THREE.MeshBasicMaterial({
                color: i % 3 === 0 ? 0xfef08a : (i % 2 === 0 ? colorHex : 0xe9d5ff),
                transparent: true,
                opacity: 0.85,
                depthWrite: false
            });
            const mesh = new THREE.Mesh(new THREE.OctahedronGeometry(0.18 + (i % 3) * 0.07, 0), mat);
            const ang = (i / count) * Math.PI * 2;
            const r = entering ? 0.55 : 0.22;
            mesh.position.set(pos.x + Math.cos(ang) * r, baseY + ((i % 4) - 1.5) * 0.28, pos.z + Math.sin(ang) * r);
            this.mapGroup.add(mesh);
            const spd = entering ? (1.8 + Math.random() * 1.8) : (2.4 + Math.random() * 2.2);
            this.smokePuffs.push({
                mesh,
                mat,
                vx: Math.cos(ang) * spd,
                vy: 1.4 + Math.random() * 2.2,
                vz: Math.sin(ang) * spd,
                baseOpacity: 0.85,
                age: 0,
                maxLife: 0.52 + Math.random() * 0.25,
                isRing: false
            });
        }
        const ringMat = new THREE.MeshBasicMaterial({
            color: colorHex,
            transparent: true,
            opacity: 0.78,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.78, 18), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(pos.x, (pos.y || 0) + 0.14, pos.z);
        this.mapGroup.add(ring);
        this.smokePuffs.push({
            mesh: ring,
            mat: ringMat,
            vx: 0,
            vy: 0.3,
            vz: 0,
            baseOpacity: 0.78,
            age: 0,
            maxLife: 0.48,
            isRing: true
        });
    }

    // Fiery burst + exhaust trail when an Escapeling launches with Rocket Escape!
    spawnRocketBurst(pos) {
        if (!pos || !this.mapGroup) return;
        const baseY = (pos.y || 0) + 0.5;
        for (let i = 0; i < 16; i++) {
            const col = i % 3 === 0 ? 0xfef08a : (i % 3 === 1 ? 0xf97316 : 0xef4444);
            const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.9, depthWrite: false });
            const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24 + (i % 3) * 0.1, 0), mat);
            const ang = (i / 16) * Math.PI * 2;
            mesh.position.set(pos.x + Math.cos(ang) * 0.35, baseY + (Math.random() - 0.5) * 0.4, pos.z + Math.sin(ang) * 0.35);
            this.mapGroup.add(mesh);
            const spd = 2.6 + Math.random() * 3.0;
            this.smokePuffs.push({
                mesh,
                mat,
                vx: Math.cos(ang) * spd,
                vy: 0.8 + Math.random() * 2.2,
                vz: Math.sin(ang) * spd,
                baseOpacity: 0.9,
                age: 0,
                maxLife: 0.45 + Math.random() * 0.28,
                isRing: false
            });
        }
        const ringMat = new THREE.MeshBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false });
        const ring = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.75, 18), ringMat);
        ring.rotation.x = -Math.PI / 2;
        ring.position.set(pos.x, (pos.y || 0) + 0.14, pos.z);
        this.mapGroup.add(ring);
        this.smokePuffs.push({ mesh: ring, mat: ringMat, vx: 0, vy: 0.25, vz: 0, baseOpacity: 0.82, age: 0, maxLife: 0.5, isRing: true });
    }

    spawnRocketTrail(pos) {
        if (!pos || !this.mapGroup) return;
        for (let i = 0; i < 2; i++) {
            const isFlame = i === 0;
            const mat = new THREE.MeshBasicMaterial({
                color: isFlame ? (Math.random() > 0.45 ? 0xf97316 : 0xfde047) : 0xd6d3d1,
                transparent: true,
                opacity: isFlame ? 0.88 : 0.62,
                depthWrite: false
            });
            const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(isFlame ? 0.22 : 0.3, 0), mat);
            mesh.position.set(
                pos.x + (Math.random() - 0.5) * 0.32,
                (pos.y || 0) + 0.45 + (Math.random() - 0.5) * 0.28,
                pos.z + (Math.random() - 0.5) * 0.32
            );
            this.mapGroup.add(mesh);
            this.smokePuffs.push({
                mesh,
                mat,
                vx: (Math.random() - 0.5) * 1.4,
                vy: 0.6 + Math.random() * 1.1,
                vz: (Math.random() - 0.5) * 1.4,
                baseOpacity: mat.opacity,
                age: 0,
                maxLife: isFlame ? 0.28 : 0.48,
                isRing: false
            });
        }
    }

    // Earthy dust / leaf pop when a Litterling drops a boulder or tree behind them
    spawnCoverDropDust(pos, isTree = false) {
        if (!pos || !this.mapGroup) return;
        const count = 10;
        for (let i = 0; i < count; i++) {
            const col = isTree ? (i % 2 === 0 ? 0x40916c : 0x7c5c3e) : (i % 2 === 0 ? 0xa8a29e : 0x78716c);
            const mat = new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.78, depthWrite: false });
            const mesh = new THREE.Mesh(new THREE.DodecahedronGeometry(0.24 + (i % 3) * 0.08, 0), mat);
            const ang = (i / count) * Math.PI * 2;
            mesh.position.set(pos.x + Math.cos(ang) * 0.9, (pos.y || 0) + 0.35, pos.z + Math.sin(ang) * 0.9);
            this.mapGroup.add(mesh);
            this.smokePuffs.push({
                mesh,
                mat,
                vx: Math.cos(ang) * (2.2 + Math.random() * 1.4),
                vy: 1.2 + Math.random() * 1.6,
                vz: Math.sin(ang) * (2.2 + Math.random() * 1.4),
                baseOpacity: 0.78,
                age: 0,
                maxLife: 0.48 + Math.random() * 0.24,
                isRing: false
            });
        }
    }

    /* ========================================================================
       10. AI WAYPOINT GRAPH (Tailored per Map Mode)
       ======================================================================== */
    buildWaypoints() {
        if (this.mapId === 'meadow') {
            this.waypoints = [
                { id: 0,  x: 0,     y: 0,    z: 28,    name: 'South Glade Lawn',          links: [1, 2, 7, 8, 11] },
                { id: 1,  x: -22,   y: 0,    z: 0,     name: 'West Flower Glade',         links: [0, 3, 9, 10] },
                { id: 2,  x: 22,    y: 0,    z: 0,     name: 'East Flower Glade',         links: [0, 3, 12, 13] },
                { id: 3,  x: 0,     y: 0,    z: -24,   name: 'North Flower Glade',        links: [1, 2, 4, 9, 12] },
                { id: 4,  x: 0,     y: 0,    z: -56,   name: 'Ancient Stump Hollow',      links: [3] },
                { id: 5,  x: -53,   y: 0,    z: 0,     name: 'Hollow Redwood Log Mid',    links: [10, 11] },
                { id: 6,  x: 53,    y: 7.5,  z: 0,     name: 'Mossy Creek Bridge Top',    links: [12, 13] },
                { id: 7,  x: -36,   y: 0,    z: 56,    name: 'Southwest Woodland Trail',  links: [0, 8, 11] },
                { id: 8,  x: 36,    y: 0,    z: 56,    name: 'Southeast Woodland Trail',  links: [0, 7, 13] },
                { id: 9,  x: -22,   y: 0,    z: -22,   name: 'Stump Root Ramp Base',      links: [3, 1, 14] },
                { id: 10, x: -53,   y: 0,    z: -32,   name: 'Northwest Woods',           links: [1, 5, 9] },
                { id: 11, x: -53,   y: 0,    z: 34,    name: 'Southwest Log Exit',        links: [0, 5, 7] },
                { id: 12, x: 53,    y: 0,    z: -32,   name: 'Northeast Creek Approach',  links: [2, 3, 6] },
                { id: 13, x: 53,    y: 0,    z: 32,    name: 'Southeast Creek Approach',  links: [2, 8, 6] },
                { id: 14, x: -22,   y: 12.2, z: -58,   name: 'Stump Root Ramp Top',       links: [9, 15] },
                { id: 15, x: 0,     y: 12.2, z: -57,   name: 'Canopy Stump Overlook',     links: [14] }
            ];
            return;
        }

        if (this.mapId === 'koloss') {
            this.waypoints = [
                { id: 0,  x: 0,     y: 0,    z: 0,     name: 'Central Birth Crater',      links: [1, 2, 3, 4] },
                { id: 1,  x: 0,     y: 0,    z: -32,   name: 'North Plain Approach',      links: [0, 5, 6, 7] },
                { id: 2,  x: 0,     y: 0,    z: 24,    name: 'South Plain Approach',      links: [0, 8, 9, 10] },
                { id: 3,  x: -38,   y: 0,    z: 0,     name: 'West Barren Corridor',      links: [0, 6, 8] },
                { id: 4,  x: 38,    y: 0,    z: 0,     name: 'East Barren Corridor',      links: [0, 7, 9] },
                { id: 5,  x: 0,     y: 0,    z: -61,   name: 'Mesa Under-Arch Tunnel',    links: [1, 15] },
                { id: 6,  x: -30,   y: 0,    z: -14,   name: 'West Causeway Base',        links: [1, 3, 13] },
                { id: 7,  x: 30,    y: 0,    z: -14,   name: 'East Causeway Base',        links: [1, 4, 14] },
                { id: 8,  x: -38,   y: 0,    z: 34,    name: 'Southwest Outcroppings',    links: [2, 3, 16] },
                { id: 9,  x: 38,    y: 0,    z: 34,    name: 'Southeast Outcroppings',    links: [2, 4, 17] },
                { id: 10, x: 0,     y: 11.0, z: 60,    name: 'South Basalt Ridge Top',    links: [2] },
                { id: 11, x: -78,   y: 0,    z: 52,    name: 'Far West Basalt Plain',     links: [16] },
                { id: 12, x: 78,    y: 0,    z: 52,    name: 'Far East Basalt Plain',     links: [17] },
                { id: 13, x: -26,   y: 14.0, z: -56,   name: 'North Mesa West Deck',      links: [6, 14] },
                { id: 14, x: 26,    y: 14.0, z: -56,   name: 'North Mesa East Deck',      links: [7, 13] },
                { id: 15, x: 0,     y: 0,    z: -84,   name: 'North Canyon Behind Mesa',  links: [5] },
                { id: 16, x: -46,   y: 0,    z: 52,    name: 'Southwest Plain Bypass',    links: [8, 11] },
                { id: 17, x: 46,    y: 0,    z: 52,    name: 'Southeast Plain Bypass',    links: [9, 12] }
            ];
            return;
        }

        // Default: Map 1 (Krator's Realm)
        this.waypoints = [
            // --- LOWER LAYER (Y = 0) ---
            { id: 0,  x: 0,     y: 0,    z: 55,    name: 'Ramp Base Center',             links: [1, 19, 20] },
            { id: 1,  x: 0,     y: 17,   z: 13,    name: 'Connecting Tunnel Mid',        links: [0, 9] },
            { id: 2,  x: 38,    y: 0,    z: 2,     name: 'Ribcage North',                links: [19, 3, 8] },
            { id: 3,  x: 46,    y: 0,    z: 36,    name: 'Ribcage Spine',                links: [2, 4, 19] },
            { id: 4,  x: 46,    y: 0,    z: 68,    name: 'Cavernous Skull Interior',     links: [3] },
            { id: 5,  x: -54,   y: 0,    z: 4,     name: 'Dead-End Cave Mouth',          links: [27, 6, 8] },
            { id: 6,  x: -54,   y: 0,    z: 42,    name: 'Dead-End Cave Mid',            links: [5, 7] },
            { id: 7,  x: -54,   y: 0,    z: 70,    name: 'Dead-End Cave Chamber',        links: [6] },
            { id: 8,  x: 0,     y: 0,    z: -34,   name: 'Lower Under-Overhang',         links: [2, 5, 27] },

            // --- UPPER LAYER (Y = 34 & Roof Y = 50.2) ---
            { id: 9,  x: 0,     y: 34,   z: -27,   name: 'Tunnel Hole North Plaza',      links: [1, 10, 21, 22] },
            { id: 10, x: 0,     y: 34,   z: -53,   name: 'Ruined Castle Hall',           links: [9, 23] },
            { id: 11, x: 52,    y: 34,   z: -10,   name: 'East Aqueduct Ruins',          links: [21, 28] },
            { id: 12, x: -50,   y: 34,   z: -10,   name: 'West Ruins Plaza',             links: [22, 23, 17] },
            { id: 13, x: 30.5,  y: 34,   z: -32,   name: 'Castle Ramp Leg 1 Base',       links: [21, 14] },
            { id: 14, x: 30.5,  y: 42.1, z: -69.5, name: 'Castle Switchback West',       links: [13, 24] },
            { id: 15, x: 42.5,  y: 50.2, z: -29.5, name: 'Castle Ramp Leg 2 Top',        links: [24, 25] },
            { id: 16, x: -8,    y: 50.2, z: -53,   name: 'Ruined Castle Roof',           links: [25] },
            { id: 17, x: -61.5, y: 34,   z: -24,   name: 'Scraggly Tower Ramp Base',     links: [22, 12, 26] },
            { id: 18, x: -46,   y: 49.6, z: -53,   name: 'Scraggly Tower Crown',         links: [26] },

            // --- CORRIDOR JUNCTION NODES (Avoid ramp walls, hole curbs & bastions) ---
            { id: 19, x: 24,    y: 0,    z: 55,    name: 'Lower South-East Corridor',    links: [0, 2, 3] },
            { id: 20, x: -24,   y: 0,    z: 55,    name: 'Lower South-West Corridor',    links: [0, 27] },
            { id: 21, x: 28,    y: 34,   z: -27,   name: 'Upper South-East Plaza',       links: [9, 11, 13] },
            { id: 22, x: -30,   y: 34,   z: -27,   name: 'Upper South-West Plaza',       links: [9, 12, 17] },
            { id: 23, x: 0,     y: 34,   z: -80,   name: 'Upper North Courtyard',        links: [10, 12, 28] },
            { id: 24, x: 42.5,  y: 42.1, z: -69.5, name: 'Castle Switchback East',       links: [14, 15] },
            { id: 25, x: 14,    y: 50.2, z: -29.5, name: 'Castle Roof Entrance Bridge',  links: [15, 16] },
            { id: 26, x: -61.5, y: 49.6, z: -57,   name: 'Scraggly Tower Ramp Top',      links: [17, 18] },
            { id: 27, x: -24,   y: 0,    z: 4,     name: 'Lower West Corridor Junction', links: [20, 5, 8] },
            { id: 28, x: 56,    y: 34,   z: -78,   name: 'Upper North-East Bypass',      links: [23, 11] }
        ];
    }

    /* ========================================================================
       11. PHYSICS & COLLISION QUERIES
       ======================================================================== */

    // Get highest valid floor height at (x, z) reachable from currentY
    getGroundHeight(x, z, currentY = 0, stepHeight = 3.2) {
        let bestH = -Infinity;
        let bestPriority = -1;

        for (let i = 0; i < this.walkableSurfaces.length; i++) {
            const s = this.walkableSurfaces[i];
            if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ) {
                if (currentY > s.ceilingY) continue;
                const h = s.getHeight(x, z);
                // Must be below or within step-up tolerance of the entity's current foot height
                if (h <= currentY + stepHeight) {
                    if (h > bestH + 0.25 || (Math.abs(h - bestH) <= 0.25 && s.priority > bestPriority)) {
                        bestH = h;
                        bestPriority = s.priority;
                    }
                }
            }
        }
        return bestH;
    }

    // Get lowest solid ceiling height above footY that overlaps (x, z) within radius
    getCeilingHeight(x, z, footY, radius = 0.4) {
        let lowestCeiling = Infinity;
        for (let i = 0; i < this.wallBoxes.length; i++) {
            const b = this.wallBoxes[i];
            // Must be an overhead structure whose underside (minY) is above the entity's feet
            if (b.minY < footY + 0.6 || (b.smallOnly && radius > 1)) continue;
            if (b.round) {
                const reach = radius + b.round.r0;
                const rdx = x - b.round.x;
                const rdz = z - b.round.z;
                if (rdx * rdx + rdz * rdz >= reach * reach) continue;
            }
            if (x + radius > b.minX && x - radius < b.maxX && z + radius > b.minZ && z - radius < b.maxZ) {
                if (b.minY < lowestCeiling) {
                    lowestCeiling = b.minY;
                }
            }
        }
        return lowestCeiling;
    }

    // Check whether a point (x, z) lies on a walkable platform/deck near targetY
    // (used to allow smooth ramp-to-deck step-up without bumping into deck lips!)
    hasWalkableSurfaceAt(x, z, targetY) {
        for (let i = 0; i < this.walkableSurfaces.length; i++) {
            const s = this.walkableSurfaces[i];
            if (x >= s.minX - 0.15 && x <= s.maxX + 0.15 && z >= s.minZ - 0.15 && z <= s.maxZ + 0.15) {
                const h = s.getHeight(x, z);
                if (Math.abs(h - targetY) <= 0.45) {
                    return true;
                }
            }
        }
        return false;
    }

    // Resolve horizontal cylinder collision against wallBoxes, sloped ramp undersides, and intact boulders
    resolveHorizontalCollisions(pos, radius, footY, headY, isKratorRaging = false, onBoulderHit = null) {
        const near = { x: 0, z: 0, r: 0 };
        // Run 2 projection passes so brushing into corners (two walls or wall + boulder) slides smoothly without snagging!
        for (let pass = 0; pass < 2; pass++) {
            // 1. Check wall boxes
            for (let i = 0; i < this.wallBoxes.length; i++) {
                const b = this.wallBoxes[i];
                if (headY <= b.minY + 0.15 || footY >= b.maxY - 0.15 || (b.smallOnly && radius > 1)) continue;

                this.closestPointOnSolid(b, pos.x, pos.z, footY, headY, near);
                const closestX = near.x;
                const closestZ = near.z;
                if (b.slope && footY >= this.solidTopAt(b, closestZ) - 0.15) continue;
                const dx = pos.x - closestX;
                const dz = pos.z - closestZ;
                const distSq = dx * dx + dz * dz;

                if (distSq < radius * radius) {
                    // Smooth step-up / ramp-top transition: if the box's top is within step-up height
                    // and has a valid walkable surface at (closestX, closestZ), let the player walk smoothly onto it!
                    if (b.maxY <= footY + 1.55 && this.hasWalkableSurfaceAt(closestX, closestZ, b.maxY)) {
                        continue;
                    }

                    const dist = Math.sqrt(distSq);
                    if (dist > 0.0001) {
                        const overlap = radius - dist;
                        pos.x += (dx / dist) * overlap;
                        pos.z += (dz / dist) * overlap;
                    } else if (b.round) {
                        // Center is inside a round solid: push straight out from its middle
                        const cx = pos.x - b.round.x;
                        const cz = pos.z - b.round.z;
                        const cd = Math.sqrt(cx * cx + cz * cz);
                        const k = (near.r + radius) / Math.max(cd, 0.0001);
                        pos.x = cd > 0.0001 ? b.round.x + cx * k : b.round.x + near.r + radius;
                        pos.z = b.round.z + cz * k;
                    } else {
                        // Center is inside the box: push out to the nearest of the 4 box faces
                        const dLeft = pos.x - b.minX;
                        const dRight = b.maxX - pos.x;
                        const dNorth = pos.z - b.minZ;
                        const dSouth = b.maxZ - pos.z;
                        const minFace = Math.min(dLeft, dRight, dNorth, dSouth);
                        if (minFace === dLeft) pos.x = b.minX - radius;
                        else if (minFace === dRight) pos.x = b.maxX + radius;
                        else if (minFace === dNorth) pos.z = b.minZ - radius;
                        else pos.z = b.maxZ + radius;
                    }
                }
            }

            // 2. Check exact sloped ramp underside colliders (blocks ground players beside/behind ramps,
            //    while NEVER blocking players actively walking up or down the ramp!)
            for (let i = 0; i < this.rampUnderColliders.length; i++) {
                const r = this.rampUnderColliders[i];
                if (headY <= r.baseY + 0.15 || footY >= r.yTop - 0.15) continue;

                const closestX = Math.max(r.minX, Math.min(pos.x, r.maxX));
                const closestZ = Math.max(r.minZ, Math.min(pos.z, r.maxZ));
                const dx = pos.x - closestX;
                const dz = pos.z - closestZ;
                const distSq = dx * dx + dz * dz;
                if (distSq >= radius * radius) continue;

                const span = (r.zTop - r.zBottom) || 1;
                const tCenter = Math.max(0, Math.min(1, (pos.z - r.zBottom) / span));
                const surfAtCenter = r.yBottom + tCenter * (r.yTop - r.yBottom);

                // If entity is aligned with the ramp lane and on/entering the ramp surface, never obstruct them!
                if (pos.x >= r.minX - 0.25 && pos.x <= r.maxX + 0.25 && footY >= surfAtCenter - 1.65) {
                    continue;
                }

                // Compute ramp surface height at the closest contact point
                const tClosest = Math.max(0, Math.min(1, (closestZ - r.zBottom) / span));
                const surfAtClosest = r.yBottom + tClosest * (r.yTop - r.yBottom);
                if (footY >= surfAtClosest - 1.35) continue;

                const dist = Math.sqrt(distSq);
                if (dist > 0.0001) {
                    const overlap = radius - dist;
                    pos.x += (dx / dist) * overlap;
                    pos.z += (dz / dist) * overlap;
                } else {
                    const dLeft = pos.x - r.minX;
                    const dRight = r.maxX - pos.x;
                    if (dLeft < dRight) pos.x = r.minX - radius;
                    else pos.x = r.maxX + radius;
                }
            }

            // 3. Check destructible boulders / trees
            for (let i = 0; i < this.boulders.length; i++) {
                const b = this.boulders[i];
                if (!b.alive || b.isHeld || b.isThrown) continue;
                if (headY < b.y || footY > b.y + b.radius * 2.0) continue;

                const dx = pos.x - b.x;
                const dz = pos.z - b.z;
                const minDist = radius + b.radius;
                const distSq = dx * dx + dz * dz;

                if (distSq < minDist * minDist) {
                    if (isKratorRaging && onBoulderHit) {
                        // Krator in Rage/Grumble smashes right through the boulder!
                        onBoulderHit(b.id);
                    } else {
                        const dist = Math.sqrt(distSq) || 0.01;
                        const overlap = minDist - dist;
                        pos.x += (dx / dist) * overlap;
                        pos.z += (dz / dist) * overlap;
                    }
                }
            }
        }
    }

    // Line-of-Sight check (used by AI and visibility checks)
    hasLineOfSight(p1, p2) {
        const dx = p2.x - p1.x;
        const dy = p2.y - p1.y;
        const dz = p2.z - p1.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist < 1.0) return true;

        const steps = Math.min(40, Math.ceil(dist / 1.5));
        for (let s = 1; s < steps; s++) {
            const t = s / steps;
            const x = p1.x + dx * t;
            const y = p1.y + dy * t;
            const z = p1.z + dz * t;

            // Check Upper Layer deck slab obstruction (Y in [30, 34]) outside tunnel hole in Krator's Realm
            if (this.mapId === 'realm' && y >= 30 && y <= 34.2 && x >= -78 && x <= 78 && z >= -94 && z <= 32) {
                const inHole = Math.abs(x) < 11.2 && z >= -22 && z <= 12;
                if (!inHole) return false;
            }

            // Check wall boxes
            for (let i = 0; i < this.wallBoxes.length; i++) {
                const b = this.wallBoxes[i];
                if (x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY && z >= b.minZ && z <= b.maxZ) {
                    if (b.slope && y > this.solidTopAt(b, z)) continue;
                    if (b.round) {
                        const r = b.round.r0 + (b.round.r1 - b.round.r0) * ((y - b.minY) / (b.maxY - b.minY));
                        if ((x - b.round.x) * (x - b.round.x) + (z - b.round.z) * (z - b.round.z) > r * r) continue;
                    }
                    return false;
                }
            }

            // Check intact boulders
            for (let i = 0; i < this.boulders.length; i++) {
                const b = this.boulders[i];
                if (!b.alive) continue;
                if (y >= b.y && y <= b.y + b.radius * 1.9) {
                    const bdx = x - b.x;
                    const bdz = z - b.z;
                    if (bdx * bdx + bdz * bdz <= b.radius * b.radius) {
                        return false;
                    }
                }
            }
        }
        return true;
    }

    // Return human-readable landmark zone name & description for the HUD
    getLocationInfo(pos) {
        const { x, y, z } = pos;
        if (this.mapId === 'meadow') {
            if (y >= 8.0 && z < -40) {
                return { title: 'THE MEADOW — ANCIENT OAK STUMP OVERLOOK', sub: 'High Canopy Vantage Above the Woods' };
            }
            if (x < -42 && Math.abs(z) < 28) {
                return { title: 'THE MEADOW — HOLLOW REDWOOD LOG', sub: 'Fallen Timber Tunnel in the West Woods' };
            }
            if (x > 42 && Math.abs(z) < 30) {
                return { title: 'THE MEADOW — MOSSY CREEK BRIDGE', sub: 'Stone Archway & Giant Toadstool Ring' };
            }
            if (x * x + z * z <= 38 * 38) {
                return { title: 'THE MEADOW — SUNLIT FLOWER GLADE', sub: 'Crouch in Matching Colored Flowers to Hide!' };
            }
            return { title: 'THE MEADOW — FLESHLING WOODLANDS', sub: 'Native Realm • Silent Sprinting • Destructible Trees' };
        }

        if (this.mapId === 'koloss') {
            if (y >= 9.0 && z < -40) {
                return { title: 'KOLOSS REALM — SHATTERED NORTH MESA', sub: 'High Basalt Overlook Above the Archway' };
            }
            if (y >= 8.0 && z > 45) {
                return { title: 'KOLOSS REALM — SOUTH BASALT RIDGE', sub: 'Elevated Crag Overlooking the Barren Plain' };
            }
            if (x * x + z * z <= 22 * 22) {
                return { title: 'KOLOSS REALM — CRATER OF ETERNAL ROCK', sub: 'Ancient Monolith Ring Where Koloss Are Born' };
            }
            return { title: 'KOLOSS REALM — BARREN ROCKY PLAIN', sub: 'Jagged Outcroppings & Boulders of Eternal Stone' };
        }

        if (Math.abs(x) < 12.5 && z >= -23 && z <= 48 && y > 1 && y < 33.8) {
            return { title: 'CONNECTING TUNNEL RAMP', sub: 'Passage Through the Upper Island' };
        }
        if (y >= 26) {
            if (x < -34 && z >= -64 && z <= -42 && y >= 44) {
                return { title: 'UPPER LAYER — TALL SCRAGGLY TOWER', sub: 'Precarious Spire Over the Void' };
            }
            if (x >= -31 && x <= 48 && z >= -75 && z <= -24 && y >= 39) {
                return { title: 'UPPER LAYER — CASTLE ROOF & SWITCHBACK', sub: 'High Battlements of the Ruined Keep' };
            }
            if (x >= -26 && x <= 26 && z >= -74 && z <= -32) {
                return { title: 'UPPER LAYER — RUINED CASTLE', sub: 'Central Keep of Ancient Stone' };
            }
            if (Math.abs(x) < 15 && z >= -25 && z <= 15) {
                return { title: 'UPPER LAYER — THE TUNNEL HOLE', sub: 'Chasm Opening to the Lower Realm' };
            }
            return { title: 'UPPER LAYER — ANCIENT STONE RUINS', sub: 'Weathered Pillars & Broken Aqueducts' };
        } else {
            if (x >= 28 && z >= 50) {
                return { title: 'LOWER LAYER — CAVERNOUS SKULL', sub: 'Hollow Cranium of the Fallen Titan' };
            }
            if (x >= 28 && z >= -6 && z < 50) {
                return { title: 'LOWER LAYER — GIANT BONE RIBCAGE', sub: 'Cathedral of Ancient Ribs' };
            }
            if (x <= -34 && z >= 8) {
                return { title: 'LOWER LAYER — LARGE DEAD-END CAVE', sub: 'Shadowy Cavern of Glowing Crystals' };
            }
            return { title: 'LOWER LAYER — REALM OF THE LONG DEAD', sub: 'Gritty Wasteland & Boneyard' };
        }
    }

    update(dt, time) {
        // Animate floating eternity shards
        for (let i = 0; i < this.floatingShards.length; i++) {
            const s = this.floatingShards[i];
            s.mesh.position.y = s.baseY + Math.sin(time * s.speed + s.phase) * 1.8;
            s.mesh.rotation.y += dt * 0.12;
        }

        // Pulse glowing rune crystals
        for (let i = 0; i < this.runeCrystals.length; i++) {
            const c = this.runeCrystals[i];
            c.rotation.y += dt * 1.1;
        }

        // Update flying boulder shatter debris
        for (let i = this.shatterParticles.length - 1; i >= 0; i--) {
            const p = this.shatterParticles[i];
            p.life -= dt;
            if (p.life <= 0) {
                this.mapGroup.remove(p.mesh);
                this.shatterParticles.splice(i, 1);
                continue;
            }
            p.vy -= 24 * dt;
            p.mesh.position.x += p.vx * dt;
            p.mesh.position.y += p.vy * dt;
            p.mesh.position.z += p.vz * dt;
            p.mesh.rotation.x += p.rx * dt;
            p.mesh.rotation.y += p.ry * dt;
            p.mesh.scale.setScalar(Math.max(0.01, p.life / 1.4));
        }

        // Animate dynamic Litterling boulders/trees popping smoothly into the world
        for (let i = 0; i < this.boulders.length; i++) {
            const b = this.boulders[i];
            if (!b || !b.alive || !b.popTimer || b.popTimer <= 0 || !b.mesh || !b.baseScale) continue;
            b.popTimer = Math.max(0, b.popTimer - dt);
            const p = 1.0 - (b.popTimer / 0.24);
            // Elastic pop overshoot: 0.08 -> 1.12 -> 1.0
            const sc = p < 0.75 ? (0.08 + (p / 0.75) * 1.04) : (1.12 - ((p - 0.75) / 0.25) * 0.12);
            b.mesh.scale.copy(b.baseScale).multiplyScalar(b.popTimer <= 0 ? 1.0 : sc);
        }

        // Update Fleshling invisibility, morph, rocket & drop smoke puffs
        for (let i = this.smokePuffs.length - 1; i >= 0; i--) {
            const s = this.smokePuffs[i];
            s.age += dt;
            if (s.age >= s.maxLife) {
                this.mapGroup.remove(s.mesh);
                if (s.mesh.geometry && s.mesh.geometry.dispose) s.mesh.geometry.dispose();
                if (s.mat && s.mat.dispose) s.mat.dispose();
                this.smokePuffs.splice(i, 1);
                continue;
            }
            const t = s.age / s.maxLife;
            if (s.isRing) {
                const sc = 1.0 + t * 4.2;
                s.mesh.scale.set(sc, sc, 1);
                s.mesh.position.y += s.vy * dt;
                s.mat.opacity = s.baseOpacity * (1.0 - t) * (1.0 - t);
            } else {
                const drag = Math.max(0, 1.0 - dt * 2.6);
                s.vx *= drag;
                s.vz *= drag;
                s.vy *= Math.max(0, 1.0 - dt * 1.1);
                s.mesh.position.x += s.vx * dt;
                s.mesh.position.y += s.vy * dt;
                s.mesh.position.z += s.vz * dt;
                s.mesh.rotation.x += dt * 1.4;
                s.mesh.rotation.y += dt * 1.8;
                const sc = 0.7 + t * 2.3;
                s.mesh.scale.setScalar(sc);
                s.mat.opacity = s.baseOpacity * (1.0 - t) * (1.0 - t);
            }
        }
    }
}

window.RealmMap = RealmMap;
