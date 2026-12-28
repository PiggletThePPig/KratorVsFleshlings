/* ============================================================================
   ENTITIES.JS - Krator 3-Posture Stone Giant Rig (Calm / Grumble / All-4s Rage),
                 Fleshling Gnome Rig with Colored Hats, & 3D Sound Ripples
   ============================================================================ */

const HAT_COLORS = [
    '#ef4444', // Crimson Red
    '#3b82f6', // Sapphire Blue
    '#22c55e', // Emerald Green
    '#eab308', // Sun Gold
    '#a855f7', // Amethyst Purple
    '#f97316', // Pumpkin Orange
    '#06b6d4', // Glacier Cyan
    '#ec4899', // Magenta Rose
    '#84cc16', // Lime Moss
    '#14b8a6', // Teal
    '#f43f5e', // Coral
    '#6366f1'  // Indigo
];

const BLING_CATALOG = [
    { id: 'sunglasses', icon: '😎', label: 'Shades' },
    { id: 'flower',     icon: '🌸', label: 'Flower' },
    { id: 'santaHat',   icon: '🎅', label: 'Santa' },
    { id: 'mustache',   icon: '🧔', label: 'Stache' },
    { id: 'bowtie',     icon: '🎀', label: 'Bowtie' },
    { id: 'halo',       icon: '😇', label: 'Halo' },
    { id: 'cape',       icon: '🦸', label: 'Cape' },
    { id: 'crowns',     icon: '👑', label: 'Crowns', title: 'Stack your Win Crowns precariously atop your head!' }
];

/* ============================================================================
   SHARED 3D COSMETICS BUILDER (Precarious Crown Tower + 7 Character Blings)
   Works for BOTH Krator/Koloss AND Fleshlings!
   ============================================================================ */
const CosmeticsFactory = {
    getSharedMats() {
        if (this._mats) return this._mats;
        const std = (color, o) => new THREE.MeshStandardMaterial(Object.assign({ color, flatShading: true, vertexColors: true }, o));
        this._mats = {
            // Without an environment map, high metalness turns gold brown: keep it low and lift it a little instead
            gold: std(0xfacc15, { emissive: 0xb07a08, emissiveIntensity: 0.3, roughness: 0.3, metalness: 0.38 }),
            gems: new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true }),
            frameBlack: std(0x15151d, { roughness: 0.35, metalness: 0.3 }),
            lensDark: std(0x0b1020, { emissive: 0x1e293b, emissiveIntensity: 0.35, roughness: 0.1, metalness: 0.6 }),
            glintWhite: new THREE.MeshBasicMaterial({ color: 0xffffff }),
            stemGreen: std(0x22a04a, { roughness: 0.75 }),
            petalPink: std(0xf472b6, { emissive: 0xbe185d, emissiveIntensity: 0.22, roughness: 0.55 }),
            pollenGold: std(0xfde047, { emissive: 0xca8a04, emissiveIntensity: 0.3, roughness: 0.5 }),
            santaRed: std(0xdc2626, { roughness: 0.78 }),
            fluffWhite: std(0xf8fafc, { roughness: 0.92 }),
            stacheBrown: std(0x54321c, { roughness: 0.85 }),
            bowtieRed: std(0xe11d48, { roughness: 0.5 }),
            haloGlow: new THREE.MeshBasicMaterial({ color: 0xfde047, vertexColors: true }),
            capeRed: std(0xc01f1f, { roughness: 0.72, side: THREE.DoubleSide })
        };
        return this._mats;
    },

    // Shapes are built once at size 1 and shared; s scales the finished accessory
    _piece(group, key, material, shape, shadow = false) {
        const mesh = new THREE.Mesh(KVFGeo.once('bling|' + key, shape), material);
        mesh.castShadow = shadow;
        group.add(mesh);
        return mesh;
    },

    // Also used by the Santa Krator outfit with its own materials
    buildSantaHat(s = 1.0, cloth = null, fluff = null) {
        const m = this.getSharedMats(), G = KVFGeo;
        const g = new THREE.Group();
        g.scale.setScalar(s);
        // One floppy cone that folds over to the back-right, so stacked crowns still sit cleanly above
        this._piece(g, 'santaCloth', cloth || m.santaRed, () => G.loft([
            [0, 0.05, 0, 0.315], [0, 0.17, 0.01, 0.255], [0.01, 0.31, 0.03, 0.185], [0.04, 0.43, 0.06, 0.135],
            [0.1, 0.505, 0.115, 0.1], [0.175, 0.505, 0.185, 0.072], [0.235, 0.45, 0.24, 0.05]
        ], 9, { tone: 0.045, flatBase: true }), true);
        this._piece(g, 'santaFluff', fluff || m.fluffWhite, () => {
            const parts = [[G.refine(new THREE.CylinderGeometry(0.335, 0.35, 0.115, 10), { bevel: 0.28, tone: 0.03 }), [0, 0.04, 0]]];
            for (let i = 0; i < 10; i++) {
                const a = (i + 0.5) / 10 * Math.PI * 2;
                parts.push([G.refine(new THREE.DodecahedronGeometry(0.07, 0)), [Math.cos(a) * 0.3, 0.04, Math.sin(a) * 0.3], [0, i, 0], [1, 0.8, 1], 0.98]);
            }
            parts.push([G.refine(new THREE.IcosahedronGeometry(0.105, 0), { bevel: 0.1 }), [0.262, 0.4, 0.262]]);
            return G.merge(parts);
        }, true);
        return g;
    },

    buildCrownTower(count, s = 1.0, baseY = 0.6) {
        const clamped = Math.min(40, Math.max(0, parseInt(count, 10) || 0));
        if (clamped <= 0) return { root: null, tiers: [] };
        const m = this.getSharedMats(), G = KVFGeo;
        const root = new THREE.Group();
        root.position.set(0, baseY, 0);

        const crownShape = () => {
            const parts = [
                [G.refine(new THREE.CylinderGeometry(0.232, 0.2, 0.13, 10), { bevel: 0 })],
                [G.refine(new THREE.CylinderGeometry(0.212, 0.212, 0.035, 10), { bevel: 0.2 }), [0, -0.058, 0], [0, 0, 0], 1, 1.1],
                [G.refine(new THREE.CylinderGeometry(0.24, 0.236, 0.024, 10), { bevel: 0.2 }), [0, 0.05, 0], [0, 0, 0], 1, 1.1]
            ];
            for (let p = 0; p < 5; p++) {
                const a = (p / 5) * Math.PI * 2, c = Math.cos(a), z = Math.sin(a);
                parts.push([G.refine(new THREE.ConeGeometry(0.075, 0.15, 4), { bevel: 0.05 }), [c * 0.205, 0.12, z * 0.205], [0, -a + Math.PI / 4, 0], [1, 1, 1]]);
                parts.push([G.refine(new THREE.DodecahedronGeometry(0.026, 0)), [c * 0.205, 0.2, z * 0.205], [0, 0, 0], 1, 1.12]);
            }
            return G.merge(parts);
        };
        const gemShape = (i) => () => {
            const colors = ['#ef4444', '#38bdf8', '#4ade80'], parts = [];
            for (let j = 0; j < 5; j++) {
                const a = ((j + 0.5) / 5) * Math.PI * 2;
                parts.push([G.refine(new THREE.OctahedronGeometry(0.038, 0), { tone: 0.12 }), [Math.cos(a) * 0.222, 0, Math.sin(a) * 0.222], [0, -a, 0], [0.7, 1, 1], colors[(i + j) % 3]]);
            }
            return G.merge(parts);
        };

        const tiers = [];
        let parent = root;
        for (let i = 0; i < clamped; i++) {
            const tier = new THREE.Group();
            const isFirst = (i === 0);
            const offX = isFirst ? 0 : Math.sin(i * 2.31 + 0.7) * 0.036 * s;
            const offZ = isFirst ? 0 : Math.cos(i * 1.87 + 1.2) * 0.036 * s;
            const baseRx = isFirst ? 0.03 : Math.sin(i * 2.13 + 0.4) * 0.105;
            const baseRz = isFirst ? -0.02 : Math.cos(i * 1.69 + 0.9) * 0.115;

            tier.position.set(offX, isFirst ? 0.075 * s : 0.205 * s, offZ);
            tier.rotation.set(baseRx, i * 0.92, baseRz);

            this._piece(tier, 'crown', m.gold, crownShape, i < 12).scale.setScalar(s);
            this._piece(tier, 'crownGems' + (i % 3), m.gems, gemShape(i % 3)).scale.setScalar(s);

            parent.add(tier);
            tiers.push({ node: tier, baseRx, baseRz, idx: i });
            parent = tier;
        }

        return { root, tiers };
    },

    buildSunglasses(s = 1.0) {
        const m = this.getSharedMats(), G = KVFGeo;
        const box = (w, h, d, bevel) => G.refine(new THREE.BoxGeometry(w, h, d), { bevel });
        const g = new THREE.Group();
        g.scale.setScalar(s);
        this._piece(g, 'shadesFrame', m.frameBlack, () => {
            const parts = [[box(0.29, 0.022, 0.032, 0.25), [0, 0.034, 0]], [box(0.06, 0.022, 0.026, 0.25), [0, 0.006, 0]]];
            [-1, 1].forEach(side => {
                parts.push([box(0.122, 0.082, 0.028, 0.62), [side * 0.092, 0, 0], [0, 0, side * 0.07]]);
                parts.push([box(0.02, 0.024, 0.22, 0.25), [side * 0.148, 0.02, 0.1]]);
                parts.push([box(0.02, 0.05, 0.03, 0.3), [side * 0.148, 0.0, 0.2], [0.35, 0, 0]]);
            });
            return G.merge(parts);
        });
        this._piece(g, 'shadesLens', m.lensDark, () => G.merge([-1, 1].map(side =>
            [box(0.096, 0.058, 0.034, 0.5), [side * 0.092, -0.003, -0.001], [0, 0, side * 0.07]])));
        this._piece(g, 'shadesGlint', m.glintWhite, () => G.merge([].concat(...[-1, 1].map(side => [
            [box(0.014, 0.04, 0.036, 0), [side * 0.092 - 0.022, 0.002, -0.002], [0, 0, -0.5]],
            [box(0.007, 0.03, 0.036, 0), [side * 0.092 - 0.004, 0.0, -0.002], [0, 0, -0.5]]
        ]))));
        return g;
    },

    buildHandFlower(s = 1.0) {
        const m = this.getSharedMats(), G = KVFGeo;
        const g = new THREE.Group();
        g.scale.setScalar(s);
        this._piece(g, 'flowerStem', m.stemGreen, () => {
            const parts = [
                [G.loft([[0, -0.05, 0, 0.014], [0.008, 0.1, 0, 0.017], [0.004, 0.24, 0.004, 0.015], [0, 0.35, 0, 0.02]], 6)],
                [G.refine(new THREE.ConeGeometry(0.05, 0.05, 6), { bevel: 0 }), [0, 0.345, 0], [Math.PI, 0, 0], 1, 0.9]
            ];
            [-1, 1].forEach(side => parts.push([
                G.loft([[0, 0, 0, 0.006], [0, 0.045, 0, 0.032], [0, 0.09, 0, 0.026], [0, 0.135, 0, 0]], 6, { flatten: 0.28 }),
                [0.004, 0.13 + side * 0.03, 0], [0, 0, side * -0.95], 1, side > 0 ? 1.12 : 0.95
            ]));
            return G.merge(parts);
        });
        const blossom = new THREE.Group();
        blossom.position.set(0, 0.36, 0);
        blossom.rotation.x = -0.35;
        g.add(blossom);
        this._piece(blossom, 'flowerPetals', m.petalPink, () => {
            const petal = G.loft([[0, 0.02, 0, 0.018], [0, 0.07, 0, 0.056], [0, 0.115, 0, 0.052], [0, 0.145, 0, 0.018]], 6, { flatten: 0.26, tone: 0.05 });
            const parts = [];
            for (let i = 0; i < 6; i++) {
                parts.push([petal, [0, 0, 0], [0, i / 6 * Math.PI * 2, -1.38, 'YXZ'], 1, i % 2 ? 1 : 0.93]);
                parts.push([petal, [0, 0.014, 0], [0, (i + 0.5) / 6 * Math.PI * 2, -1.05, 'YXZ'], 0.62, 1.14]);
            }
            return G.merge(parts);
        });
        this._piece(blossom, 'flowerHeart', m.pollenGold, () => G.merge([[G.refine(new THREE.IcosahedronGeometry(0.045, 0), { tone: 0.08 }), [0, 0.024, 0], [0, 0, 0], [1, 0.7, 1]]]));
        return g;
    },

    buildMustache(s = 1.0) {
        const m = this.getSharedMats(), G = KVFGeo;
        const g = new THREE.Group();
        g.scale.setScalar(s);
        // Full in the middle, sweeping up into waxed points
        this._piece(g, 'stache', m.stacheBrown, () => G.merge([-1, 1].map(side => [
            G.loft([[0, 0.004, 0, 0.018], [0.04, 0.002, 0, 0.036], [0.085, -0.012, 0, 0.031], [0.125, -0.008, 0, 0.022], [0.155, 0.018, 0, 0.014], [0.165, 0.052, 0, 0]], 6, { flatten: 0.72, tone: 0.09 }),
            [0, 0, 0], [0, 0, 0], [side, 1, 1]
        ])));
        return g;
    },

    buildBowtie(s = 1.0) {
        const m = this.getSharedMats(), G = KVFGeo;
        const g = new THREE.Group();
        g.scale.setScalar(s);
        this._piece(g, 'bowKnot', m.gold, () => G.merge([[G.refine(new THREE.BoxGeometry(0.052, 0.058, 0.05), { bevel: 0.25 })]]));
        this._piece(g, 'bowWings', m.bowtieRed, () => G.merge([].concat(...[-1, 1].map(side => [
            [G.loft([[0.01, 0, 0, 0.024], [0.05, 0, 0, 0.046], [0.105, 0, 0, 0.07], [0.135, 0, 0, 0.066]], 8, { flatten: 0.42, tone: 0.07 }), [0, 0, 0], [0, 0, 0], [side, 1, 1]],
            [G.refine(new THREE.BoxGeometry(0.07, 0.012, 0.012), { bevel: 0.2 }), [side * 0.062, 0.004, -0.024], [0, 0, side * 0.12], 1, 0.7]
        ]))));
        return g;
    },

    buildHalo(s = 1.0) {
        const m = this.getSharedMats(), G = KVFGeo;
        const mesh = new THREE.Mesh(G.once('bling|halo', () => G.merge([
            [G.refine(new THREE.TorusGeometry(0.24, 0.026, 6, 24), { bevel: 0, tone: 0.06 })],
            [G.refine(new THREE.TorusGeometry(0.24, 0.031, 4, 24), { bevel: 0, tone: 0.03 }), [0, 0, 0], [0, 0, 0], [1, 1, 0.42], '#fff6c2']
        ])), m.haloGlow);
        mesh.scale.setScalar(s);
        mesh.rotation.x = Math.PI * 0.5;
        return mesh;
    },

    buildCape(s = 1.0) {
        const m = this.getSharedMats(), G = KVFGeo;
        const pivot = new THREE.Group();
        pivot.scale.setScalar(s);
        const shape = { cols: 8, rows: 8, flare: 0.3, fold: 0.07, belly: 0.05 };
        this._piece(pivot, 'cape', m.capeRed, () => G.cloth(0.44, 0.57, shape), true);
        this._piece(pivot, 'capeGold', m.gold, () => {
            const parts = [
                [G.cloth(0.445, 0.575, Object.assign({}, shape, { from: 7, lift: 0.006 }))],
                [G.cloth(0.445, 0.575, Object.assign({}, shape, { from: 7, lift: -0.006 })), [0, 0, 0], [0, 0, 0], 1, 0.8],
                [G.refine(new THREE.BoxGeometry(0.42, 0.05, 0.045), { bevel: 0.3 }), [0, 0.0, 0]]
            ];
            [-1, 1].forEach(x => parts.push([G.refine(new THREE.OctahedronGeometry(0.046, 0), { bevel: 0.15 }), [x * 0.2, 0.004, 0.006], [0, 0, 0], [1, 1, 0.8], 1.1]));
            return G.merge(parts);
        });
        return pivot;
    },

    // Lets a crown slide down until it rests on the headwear instead of hovering above it
    crownSeat(head, skip, s, hint) {
        if (!s) return hint; // open-topped headwear: keep the outfit's own height
        const top = KVFGeo.surface(head, [head], 1, skip, 'y'), ring = [];
        for (let i = 0; i < 16; i++) {
            const a = i / 16 * Math.PI * 2;
            ring.push([Math.cos(a) * 0.19 * s, Math.sin(a) * 0.19 * s]);
        }
        const rest = KVFGeo.reach(top, ring, 1, hint) - 0.02 * s;
        return Math.min(hint, Math.max(rest, hint - 0.35 * s));
    },

    // Cloth yoke joining a cape's rod to the shoulders so it never hangs in mid-air
    capeYoke(capeZ, bodyZ, s) {
        const gap = capeZ - bodyZ + 0.04 * s;
        const yoke = new THREE.Mesh(KVFGeo.refine(new THREE.BoxGeometry(0.4, 0.04, 1), { bevel: 0 }), this.getSharedMats().capeRed);
        yoke.scale.set(s, s, gap);
        yoke.position.z = capeZ - gap / 2;
        return yoke;
    },

    // How far back a cape must hang so the resting cloth clears whatever is on the wearer's back
    capeSeat(probe, y, s, hint) {
        let z = null;
        for (let d = 0; d <= 0.5; d += 0.08) {
            [-0.2, -0.1, 0.001, 0.1, 0.2].forEach(x => {
                const b = probe(x * s, y - d * s);
                if (b !== null) z = Math.max(z === null ? -99 : z, b - d * s * 0.15);
            });
        }
        return z === null ? hint : Math.min(z + 0.03 * s, hint + 0.1 * s);
    },

    // Authentic map-matched 3D prop meshes for Morphling's Prop Hunt ability!
    buildMorphProp(propType = 'boulder', mapId = 'realm', hatColor = '#ef4444', isUpper = false) {
        const g = new THREE.Group();

        if (propType === 'tree') {
            const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c3d28, roughness: 0.9, metalness: 0.03, flatShading: true });
            const leafMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.85, metalness: 0.03, flatShading: true });
            const r = 1.45;
            const trunkH = 3.0;
            const trunk = new THREE.Mesh(new THREE.CylinderGeometry(r * 0.4, r * 0.58, trunkH, 7), trunkMat);
            trunk.position.set(0, trunkH * 0.5, 0);
            trunk.castShadow = true;
            trunk.receiveShadow = true;
            g.add(trunk);

            const c1 = new THREE.Mesh(new THREE.ConeGeometry(r * 1.68, 3.5, 7), leafMat);
            c1.position.set(0, trunkH + 0.85, 0);
            c1.castShadow = true;
            c1.receiveShadow = true;
            g.add(c1);

            const c2 = new THREE.Mesh(new THREE.ConeGeometry(r * 1.32, 3.1, 7), leafMat);
            c2.position.set(0, trunkH + 2.5, 0);
            c2.castShadow = true;
            c2.receiveShadow = true;
            g.add(c2);

            const c3 = new THREE.Mesh(new THREE.ConeGeometry(r * 0.88, 2.5, 7), leafMat);
            c3.position.set(0, trunkH + 3.95, 0);
            c3.castShadow = true;
            c3.receiveShadow = true;
            g.add(c3);
            return g;
        }

        if (propType === 'flower') {
            // Exact match to The Meadow's level flower geometry (pointed hat-shaped bloom + collar + stem + ground leaf)
            // using the player's selected hatColor!
            const stemMat = new THREE.MeshStandardMaterial({ color: 0x2d6a4f, roughness: 0.9, metalness: 0.02, flatShading: true });
            const bloomMat = new THREE.MeshStandardMaterial({ color: hatColor || '#ef4444', roughness: 0.58, metalness: 0.05, flatShading: true });

            const stemH = 0.52;
            const bloomH = 0.52;
            const bloomR = 0.31;

            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.09, stemH, 5), stemMat);
            stem.position.set(0, stemH * 0.5, 0);
            stem.castShadow = true;
            g.add(stem);

            const bloom = new THREE.Mesh(new THREE.ConeGeometry(bloomR, bloomH, 7), bloomMat);
            bloom.position.set(0, stemH + bloomH * 0.42, 0);
            bloom.castShadow = true;
            g.add(bloom);

            const collar = new THREE.Mesh(new THREE.CylinderGeometry(1.15 * bloomR, 0.5 * bloomR, 0.12, 6), bloomMat);
            collar.position.set(0, stemH + 0.08, 0);
            g.add(collar);

            const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.38, 0.08, 0.18), stemMat);
            leaf.position.set(0.14, 0.17, 0);
            leaf.rotation.set(0, 0.4, 0.25);
            g.add(leaf);
            return g;
        }

        if (propType === 'toadstool') {
            // Miniature Woodland Toadstool matching Map 2's red-capped mushrooms
            const stemMat = new THREE.MeshStandardMaterial({ color: 0xf5ebe0, roughness: 0.85, metalness: 0.03, flatShading: true });
            const capMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.7, metalness: 0.05, flatShading: true });
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.56, 1.55, 8), stemMat);
            stem.position.set(0, 0.775, 0);
            stem.castShadow = true;
            stem.receiveShadow = true;
            g.add(stem);
            const cap = new THREE.Mesh(new THREE.ConeGeometry(1.45, 0.95, 9), capMat);
            cap.position.set(0, 1.85, 0);
            cap.castShadow = true;
            cap.receiveShadow = true;
            g.add(cap);
            return g;
        }

        if (propType === 'crystal') {
            // Cave Crystal Pedestal matching Map 1's Dead-End Cave crystals
            const pedMat = new THREE.MeshStandardMaterial({ color: 0x281c13, roughness: 0.98, metalness: 0.02, flatShading: true });
            const crysMat = new THREE.MeshStandardMaterial({ color: 0xa855f7, emissive: 0x9333ea, emissiveIntensity: 0.85, roughness: 0.25, metalness: 0.1, flatShading: true });
            const ped = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.9, 1.6), pedMat);
            ped.position.set(0, 0.45, 0);
            ped.castShadow = true;
            ped.receiveShadow = true;
            g.add(ped);
            const crys = new THREE.Mesh(new THREE.OctahedronGeometry(0.78, 0), crysMat);
            crys.position.set(0, 1.65, 0);
            crys.castShadow = true;
            g.add(crys);
            return g;
        }

        if (propType === 'obelisk') {
            // Boneyard Obelisk matching Map 1's stepped bone/stone obelisks
            const rimMat = new THREE.MeshStandardMaterial({ color: 0x3d2d20, roughness: 0.95, metalness: 0.04, flatShading: true });
            const boneMat = new THREE.MeshStandardMaterial({ color: 0xd7ccb8, roughness: 0.75, metalness: 0.05, flatShading: true });
            const plinth = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.75, 1.35), rimMat);
            plinth.position.set(0, 0.375, 0);
            plinth.castShadow = true;
            plinth.receiveShadow = true;
            g.add(plinth);
            const shaft = new THREE.Mesh(new THREE.BoxGeometry(1.5, 2.75, 1.05), boneMat);
            shaft.position.set(0, 2.125, 0);
            shaft.castShadow = true;
            shaft.receiveShadow = true;
            g.add(shaft);
            return g;
        }

        if (propType === 'spike') {
            const isKoloss = mapId === 'koloss';
            const baseHex = isKoloss ? 0x57534e : (isUpper ? 0x5a6275 : 0x4b4259);
            const tipHex = isKoloss ? 0x78716c : 0x6d5d8a;
            const rockMat = new THREE.MeshStandardMaterial({ color: baseHex, roughness: 0.88, metalness: 0.12, flatShading: true });
            const accentMat = new THREE.MeshStandardMaterial({ color: tipHex, roughness: 0.72, metalness: 0.18, flatShading: true });

            // Jagged rocky spire / crystal spike cluster blending into Map 1 & Map 3 terrain
            const mainSpike = new THREE.Mesh(new THREE.ConeGeometry(0.58, 2.35, 5), rockMat);
            mainSpike.position.set(0, 1.12, 0);
            mainSpike.rotation.set(0.06, 0.3, -0.05);
            mainSpike.castShadow = true;
            mainSpike.receiveShadow = true;
            g.add(mainSpike);

            const side1 = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.45, 5), accentMat);
            side1.position.set(0.42, 0.68, 0.22);
            side1.rotation.set(0.22, 0.8, -0.34);
            side1.castShadow = true;
            g.add(side1);

            const side2 = new THREE.Mesh(new THREE.ConeGeometry(0.32, 1.25, 5), rockMat);
            side2.position.set(-0.38, 0.58, -0.24);
            side2.rotation.set(-0.25, 0.4, 0.32);
            side2.castShadow = true;
            g.add(side2);
            return g;
        }

        // Default: 'boulder' (exact match to Map 1 Upper/Lower & Map 3 Koloss boulders!)
        const rockHex = mapId === 'koloss' ? 0x69625a : (isUpper ? 0x88909e : 0x6e5039);
        const bMat = new THREE.MeshStandardMaterial({ color: rockHex, roughness: 0.88, metalness: 0.08, flatShading: true });
        const rad = 1.48;
        const boulder = new THREE.Mesh(new THREE.DodecahedronGeometry(rad, 0), bMat);
        boulder.scale.set(1.08, 0.84, 1.02);
        boulder.rotation.set(0.18, 0.6, 0.14);
        boulder.position.set(0, rad * 0.64, 0);
        boulder.castShadow = true;
        boulder.receiveShadow = true;
        g.add(boulder);
        return g;
    }
};

/* ============================================================================
   BODY SHAPES - built once and shared by every giant / gnome on the map.
   Each one stays inside the size of the plain block it is based on, so outfits,
   animations and hit detection all line up exactly as before.
   ============================================================================ */
const BodyShapes = {
    stone(w, h, d, seed, extra = {}) {
        return KVFGeo.refine(new THREE.BoxGeometry(w, h, d), Object.assign({ bevel: 0.13, jag: 0.09, tone: 0.055, edge: 0.13, seed }, extra));
    },
    rock(r, seed, extra = {}) {
        return KVFGeo.refine(new THREE.DodecahedronGeometry(r, 0), Object.assign({ bevel: 0.075, jag: 0.05, tone: 0.055, edge: 0.13, seed }, extra));
    },
    slab(rt, rb, h, seg, seed) {
        return KVFGeo.refine(new THREE.CylinderGeometry(rt, rb, h, seg), { bevel: 0.14, jag: 0.04, tone: 0.055, edge: 0.12, seed });
    },

    // Curled fist: palm boulder, four finger blocks and a thumb. s = 1 fits the 1.05 radius fist.
    fist(side, s = 1) {
        return KVFGeo.once(`fist|${side}|${s}`, () => {
            const parts = [[this.rock(0.98 * s, 5)]];
            for (let i = 0; i < 4; i++) {
                const x = (i - 1.5) * 0.36 * s;
                parts.push([this.stone(0.34 * s, 0.62 * s, 0.5 * s, 20 + i), [x, -0.42 * s + Math.abs(i - 1.4) * 0.05 * s, -0.62 * s], [0.42, 0, 0], 1, 1.05]);
            }
            parts.push([this.stone(0.34 * s, 0.66 * s, 0.42 * s, 31), [-side * 0.66 * s, 0.02 * s, -0.56 * s], [0.3, 0, side * 0.5], 1, 1.02]);
            return KVFGeo.merge(parts);
        });
    },

    // Glowing wrist band: a thin ring with carved rune ticks (half = half width of the wrist)
    runeBand(half, h) {
        return KVFGeo.once(`band|${half}|${h}`, () => {
            const parts = [[KVFGeo.refine(new THREE.BoxGeometry(half * 1.97, h * 0.42, half * 1.97), { bevel: 0.2 })]];
            const tick = KVFGeo.refine(new THREE.BoxGeometry(h * 0.42, h, 0.06), { bevel: 0.2 });
            for (let f = 0; f < 4; f++) {
                const a = f * Math.PI / 2;
                [-0.62, -0.2, 0.2, 0.62].forEach((u, i) => {
                    const x = u * half, z = half - 0.03, y = (i % 2 ? 0.14 : -0.14) * h;
                    parts.push([tick, [Math.cos(a) * x + Math.sin(a) * z, y, -Math.sin(a) * x + Math.cos(a) * z], [0, a, 0], [1, 0.86, 1]]);
                });
            }
            return KVFGeo.merge(parts);
        });
    }
};

class KratorEntity {
    constructor(scene, id = 'krator', name = 'Krator', isAI = false, isKoloss = false, hatColor = '#ef4444') {
        this.scene = scene;
        this.id = id;
        this.name = name;
        this.role = 'krator';
        this.hatColor = hatColor || '#ef4444';
        this.isAI = isAI;
        this.isKoloss = !!isKoloss;
        this.alive = true;

        // Transform & Physics
        this.position = new THREE.Vector3(0, 34, -45);
        this.velocity = new THREE.Vector3();
        this.yaw = 0;
        this.pitch = 0;
        this.onGround = true;

        // Voice / Rage State (0.0 = Calm, 0.25..0.65 = Grumble, 0.65..1.0 = Rage)
        this.volume = 0;
        this.rageBlend = 0;     // Smoothly interpolated 0..1
        this.postureState = 'CALM'; // 'CALM' | 'GRUMBLE' | 'RAGE' | 'SLEEPING'

        // Exhaustion & Sleep State (30s intro sleep at match start, or 5s exhaustion sleep at 100%)
        this.exhaustion = 0;    // 0.0 to 1.0
        this.isSleeping = false;
        this.isIntroSleep = false;
        this.sleepTimer = 0;
        this.sleepTotalDuration = 5.0;
        this.eyelidClose = 0;   // 0.0 (open) to 1.0 (drooped shut)

        // Held Boulder or Fleshling ({ type: 'boulder' | 'fleshling', id })
        this.heldItem = null;

        // Configurable-uses 3s Tremor Sense ability (pings all Fleshlings for 3 seconds)
        this.tremorUsesMax = 1;
        this.tremorUsesLeft = 1;
        this.tremorAvailable = true;
        this.isTremorActive = false;
        this.tremorTimer = 0;
        this.tremorPulseCooldown = 0;

        // Animation timers
        this.animPhase = 0;
        this.stepAccumulator = 0;
        this.smashCooldown = 0;
        this.smashAnimTimer = 0;

        // Cosmetics (Crowns Tower + Bling)
        this.bling = [];
        this.crownCount = 0;
        this.cosmeticNodes = [];
        this.crownTiers = [];
        this.haloMesh = null;
        this.haloBaseY = 0;
        this.capePivot = null;
        this.cosmeticTime = Math.random() * 10;

        this.buildMesh();
    }

    clearCosmetics() {
        this.cosmeticNodes.forEach(n => {
            if (n && n.parent) n.parent.remove(n);
        });
        this.cosmeticNodes = [];
        this.crownTiers = [];
        this.haloMesh = null;
        this.capePivot = null;
        if (window.KVFCosmetics) window.KVFCosmetics.clearSkin(this);
        this.parts.spikes.forEach(sp => { sp.visible = true; });
    }

    applyCosmetics(blingList = [], crownCount = 0) {
        this.clearCosmetics();
        this.bling = Array.isArray(blingList) ? [...blingList] : [];
        this.crownCount = Math.max(0, parseInt(crownCount, 10) || 0);

        // Decode this role's skin + bling from the shared network list (K:/F: prefixes)
        const C = window.KVFCosmetics;
        const parsed = C ? C.decodeFor(this.bling, 'krator') : { skin: 'default', bling: this.bling };
        this.skinId = parsed.skin;
        this.activeBling = parsed.bling;
        const info = C ? (C.applySkin(this, 'krator', parsed.skin) || {}) : {};
        this.classicTrim.forEach(m => { m.visible = !parsed.skin || parsed.skin === 'default'; });
        const faceDZ = info.faceDZ || 0;
        const faceDY = info.faceDY || 0;

        // Measure the dressed body so accessories rest on it, whatever outfit is worn
        const jaw = this.jawGroup.rotation.x;
        this.jawGroup.rotation.x = 0;
        const face = () => KVFGeo.surface(this.headGroup, [this.headGroup], -1, this.cosmeticNodes);
        const trunk = (dir) => KVFGeo.surface(this.torsoGroup, [this.torsoGroup], dir,
            this.cosmeticNodes.concat(this.headGroup, this.leftShoulder, this.rightShoulder, ...this.parts.spikes));

        const has = (id) => this.activeBling.includes(id);
        const hasSanta = has('santaHat');

        if (hasSanta) {
            // Santa Hat bling replaces any skin headwear
            if (info.hatNode) info.hatNode.visible = false;
            const santa = CosmeticsFactory.buildSantaHat(4.1);
            santa.position.set(0, info.santaY !== undefined ? info.santaY : 0.85, 0.05);
            this.headGroup.add(santa);
            this.cosmeticNodes.push(santa);
        } else if (info.hatNode) {
            info.hatNode.visible = true;
        }

        if (has('crowns') && this.crownCount > 0) {
            // Crowns sit precariously ON TOP of the Santa Hat (if worn), skin headwear, or cranium!
            const baseY = hasSanta
                ? (info.santaY !== undefined ? info.santaY + 1.8 : 2.65)
                : CosmeticsFactory.crownSeat(this.headGroup, this.cosmeticNodes, info.crownFixed ? 0 : 3.6, info.crownY !== undefined ? info.crownY : 1.08);
            const { root, tiers } = CosmeticsFactory.buildCrownTower(this.crownCount, 3.6, baseY);
            if (root) {
                this.headGroup.add(root);
                this.cosmeticNodes.push(root);
                this.crownTiers = tiers;
            }
        }

        if (has('sunglasses')) {
            const shades = CosmeticsFactory.buildSunglasses(4.8);
            const y = 0.08 + faceDY;
            shades.position.set(0, y, KVFGeo.reach(face(), [-1, 1].flatMap(x => [[x * 0.25, y], [x * 0.62, y], [x * 0.44, y + 0.15]]), -1, -1.06 + faceDZ) - 0.08);
            this.headGroup.add(shades);
            this.cosmeticNodes.push(shades);
        }

        if (has('flower') && this.rightElbow) {
            const flower = CosmeticsFactory.buildHandFlower(4.2);
            // Gripped in the fist, leaning away from the forearm
            flower.position.set(0.05, -2.62, -0.92);
            flower.rotation.set(-0.5, 0.2, 0.1);
            this.rightElbow.add(flower);
            this.cosmeticNodes.push(flower);
        }

        if (has('mustache')) {
            const stache = CosmeticsFactory.buildMustache(4.8);
            const y = -0.22 + faceDY;
            stache.position.set(0, y, KVFGeo.reach(face(), [-1, 1].flatMap(x => [[x * 0.12, y], [x * 0.4, y], [x * 0.6, y]]), -1, -1.04 + faceDZ) - 0.03);
            this.headGroup.add(stache);
            this.cosmeticNodes.push(stache);
        }

        if (has('bowtie')) {
            const bow = CosmeticsFactory.buildBowtie(4.8);
            const y = 2.86;
            bow.position.set(0, y, KVFGeo.reach(trunk(-1), [-1, 1].flatMap(x => [[x * 0.02, y], [x * 0.3, y], [x * 0.58, y]]), -1, -1.42 + (info.chestDZ || 0)) - 0.06);
            this.torsoGroup.add(bow);
            this.cosmeticNodes.push(bow);
        }

        if (has('halo')) {
            const halo = CosmeticsFactory.buildHalo(4.3);
            this.haloBaseY = hasSanta
                ? (info.santaY !== undefined ? info.santaY + 2.35 : 3.2)
                : (info.haloY !== undefined ? info.haloY : 1.82);
            halo.position.set(0, this.haloBaseY, 0);
            this.headGroup.add(halo);
            this.cosmeticNodes.push(halo);
            this.haloMesh = halo;
        }

        if (has('cape')) {
            const cape = CosmeticsFactory.buildCape(5.4);
            // The back spikes tuck away under the cloth instead of stabbing through it
            this.parts.spikes.forEach(sp => { sp.visible = false; });
            cape.position.set(0, 3.3, CosmeticsFactory.capeSeat(trunk(1), 3.3, 5.4, 1.72 + (info.backDZ || 0)));
            cape.rotation.x = -0.28;
            const yoke = CosmeticsFactory.capeYoke(cape.position.z, KVFGeo.reach(trunk(1), [[-0.15 * 5.4, 3.3], [0.15 * 5.4, 3.3]], 1, 0), 5.4);
            yoke.position.y = 3.3;
            this.torsoGroup.add(cape, yoke);
            this.cosmeticNodes.push(cape, yoke);
            this.capePivot = cape;
        }
        this.jawGroup.rotation.x = jaw;
    }

    setHatColor(color) {
        if (!color) return;
        this.hatColor = color;
        if (this.skinId && this.skinId !== 'default') {
            this.applyCosmetics(this.bling || [], this.crownCount || 0);
        }
    }

    animateCosmetics(dt, horizSpeed) {
        this.cosmeticTime += dt;
        const t = this.cosmeticTime;
        const speedFactor = Math.min(1.0, horizSpeed / 20.0);

        if (this.crownTiers && this.crownTiers.length > 0) {
            const swayAmp = 0.018 + speedFactor * 0.065;
            const freq = 2.8 + speedFactor * 3.8;
            for (let i = 0; i < this.crownTiers.length; i++) {
                const ct = this.crownTiers[i];
                const phase = t * freq - ct.idx * 0.42;
                ct.node.rotation.x = ct.baseRx + Math.sin(phase) * swayAmp;
                ct.node.rotation.z = ct.baseRz + Math.cos(phase * 0.87) * swayAmp * 1.15;
            }
        }

        if (this.haloMesh) {
            this.haloMesh.position.y = this.haloBaseY + Math.sin(t * 3.0) * 0.14;
            this.haloMesh.rotation.z = Math.sin(t * 1.6) * 0.08;
        }

        if (this.capePivot) {
            // Negative = away from the back (it used to swing forwards, through the body)
            const targetAngle = -(0.20 + speedFactor * 0.72 * (1 - this.rageBlend * 0.5) + Math.sin(t * (4.0 + speedFactor * 7.0)) * (0.05 + speedFactor * 0.14));
            this.capePivot.rotation.x += (targetAngle - this.capePivot.rotation.x) * Math.min(1, dt * 9);
        }

        if (this._skinCtx && window.KVFCosmetics) {
            window.KVFCosmetics.animateSkin(this, t, dt, speedFactor);
        }
    }

    setTremorUses(left, max = null) {
        const cleanLeft = Math.max(0, Math.min(10, parseInt(left, 10) || 0));
        if (max !== null && max !== undefined) {
            this.tremorUsesMax = Math.max(0, Math.min(10, parseInt(max, 10) || 0));
        }
        this.tremorUsesLeft = cleanLeft;
        this.tremorAvailable = this.tremorUsesLeft > 0;
    }

    activateTremorSense() {
        if (!this.alive || this.isSleeping || this.tremorUsesLeft <= 0 || this.isTremorActive) return false;
        this.tremorUsesLeft = Math.max(0, this.tremorUsesLeft - 1);
        this.tremorAvailable = this.tremorUsesLeft > 0;
        this.isTremorActive = true;
        this.tremorTimer = 3.0;
        this.tremorPulseCooldown = 0;
        this.smashAnimTimer = 0.45;
        return true;
    }

    buildMesh() {
        this.root = new THREE.Group();
        this.scene.add(this.root);

        const darkCol = this.isKoloss ? 0x474540 : 0x3b3842;
        const midCol = this.isKoloss ? 0x646058 : 0x565261;
        const lightCol = this.isKoloss ? 0x827d73 : 0x716c7d;

        const stoneDark = new THREE.MeshStandardMaterial({ color: darkCol, roughness: 0.92, metalness: 0.1, flatShading: true, vertexColors: true });
        const stoneMid = new THREE.MeshStandardMaterial({ color: midCol, roughness: 0.86, metalness: 0.08, flatShading: true, vertexColors: true });
        const stoneLight = new THREE.MeshStandardMaterial({ color: lightCol, roughness: 0.82, metalness: 0.08, flatShading: true, vertexColors: true });

        // Dynamic glowing rune/magma material (changes color with Calm -> Grumble -> Rage)
        this.glowMat = new THREE.MeshStandardMaterial({
            color: 0x4deeea,
            emissive: 0x22b8cf,
            emissiveIntensity: 0.9,
            roughness: 0.3,
            flatShading: true
        });

        // Pelvis / Hip Pivot
        this.pelvisGroup = new THREE.Group();
        this.pelvisGroup.position.set(0, 3.1, 0);
        this.root.add(this.pelvisGroup);

        // Rig references used by the skin system (skins.js)
        this.mats = { dark: stoneDark, mid: stoneMid, light: stoneLight, glow: this.glowMat };
        this.parts = {
            spikes: [], eyes: [], pauldrons: [], upperArms: [], forearms: [], fists: [], bands: [],
            thighs: [], calves: []
        };

        const B = BodyShapes, G = KVFGeo;

        const pelvisMesh = new THREE.Mesh(G.once('k-pelvis', () => G.merge([
            [B.stone(2.5, 0.92, 1.56, 1), [0, 0.14, 0]],
            [B.stone(1.15, 1.2, 1.7, 2), [0, 0, 0], [0, 0, 0], 1, 1.06]
        ])), stoneDark);
        pelvisMesh.castShadow = true;
        this.pelvisGroup.add(pelvisMesh);
        this.parts.pelvis = pelvisMesh;

        // Torso Pivot (rotates forward when hunching in Grumble and horizontal in All-4s Gorilla Rage!)
        this.torsoGroup = new THREE.Group();
        this.torsoGroup.position.set(0, 0.5, 0);
        this.pelvisGroup.add(this.torsoGroup);

        // Lower abdomen + glowing core crack
        const bellyMesh = new THREE.Mesh(G.once('k-belly', () => G.merge([
            [B.slab(1.75, 1.62, 0.56, 7, 1), [0, 0.47, 0]],
            [B.slab(1.62, 1.5, 0.52, 7, 2), [0, 0, 0], [0, 0.12, 0], 1, 0.95],
            [B.slab(1.5, 1.35, 0.54, 7, 3), [0, -0.48, 0]]
        ])), stoneMid);
        bellyMesh.position.set(0, 0.75, 0);
        bellyMesh.castShadow = true;
        this.torsoGroup.add(bellyMesh);
        this.parts.belly = bellyMesh;

        // Massive Upper Chest
        const chestMesh = new THREE.Mesh(B.rock(2.25, 8, { bevel: 0.055, jag: 0.025 }), stoneDark);
        chestMesh.scale.set(1.3, 1.05, 0.9);
        chestMesh.position.set(0, 2.2, 0);
        chestMesh.castShadow = true;
        this.torsoGroup.add(chestMesh);
        this.parts.chest = chestMesh;

        // Glowing Rune Core on Chest & Back Spikes
        const coreCrack = new THREE.Mesh(G.refine(new THREE.OctahedronGeometry(1.1, 0)), this.glowMat);
        coreCrack.scale.set(1.1, 1.35, 0.95);
        coreCrack.position.set(0, 2.0, -0.35);
        this.torsoGroup.add(coreCrack);
        this.parts.core = coreCrack;

        for (let i = 0; i < 3; i++) {
            const spike = new THREE.Mesh(G.once('k-spike', () => G.merge([
                [G.refine(new THREE.ConeGeometry(0.52, 1.6, 5), { bevel: 0.035, tone: 0.06, edge: 0.14 })],
                [B.slab(0.4, 0.55, 0.42, 5, 4), [0, -0.59, 0], [0, 0.5, 0], 1, 0.88]
            ])), stoneLight);
            spike.position.set(0, 1.2 + i * 0.9, 1.55);
            spike.rotation.x = 1.15;
            this.torsoGroup.add(spike);
            this.parts.spikes.push(spike);
        }

        // Head Group (attached at top of chest)
        this.headGroup = new THREE.Group();
        this.headGroup.position.set(0, 3.85, -0.3);
        this.torsoGroup.add(this.headGroup);

        const cranium = new THREE.Mesh(B.rock(1.15, 12), stoneMid);
        cranium.scale.set(1.05, 1.0, 1.1);
        cranium.castShadow = true;
        this.headGroup.add(cranium);
        this.parts.cranium = cranium;

        // Heavy Angry Stone Brow
        const brow = new THREE.Mesh(G.once('k-brow', () => G.merge([
            [B.stone(1.0, 0.4, 1.1, 14), [-0.46, 0.02, 0], [0, 0, -0.1]],
            [B.stone(1.0, 0.4, 1.1, 15), [0.46, 0.02, 0], [0, 0, 0.1]]
        ])), stoneDark);
        brow.position.set(0, 0.35, -0.65);
        brow.rotation.x = 0.2;
        this.headGroup.add(brow);
        this.parts.brow = brow;

        // Glowing Eyes & Drooping Stone Eyelids
        this.eyelids = [];
        [-0.45, 0.45].forEach(ex => {
            const eye = new THREE.Mesh(G.refine(new THREE.OctahedronGeometry(0.24, 0)), this.glowMat);
            eye.position.set(ex, 0.08, -0.98);
            this.headGroup.add(eye);
            this.parts.eyes.push(eye);

            const lid = new THREE.Mesh(B.stone(0.46, 0.36, 0.26, 16, { jag: 0 }), stoneDark);
            lid.position.set(ex, 0.28, -1.03);
            lid.scale.set(1, 0.15, 1);
            this.headGroup.add(lid);
            this.eyelids.push(lid);
        });

        // Articulated Stone Jaw (opens wide when speaking/roaring!)
        this.jawGroup = new THREE.Group();
        this.jawGroup.position.set(0, -0.35, -0.2);
        this.headGroup.add(this.jawGroup);

        const jawMesh = new THREE.Mesh(G.once('k-jaw', () => G.merge([
            [B.stone(1.45, 0.42, 1.2, 17), [0, 0.06, 0.02]],
            [B.stone(0.92, 0.5, 1.02, 18), [0, -0.02, -0.11], [0, 0, 0], 1, 0.94]
        ])), stoneLight);
        jawMesh.position.set(0, -0.2, -0.45);
        this.jawGroup.add(jawMesh);
        this.parts.jaw = jawMesh;

        // Left & Right Arms (Colossal Gorilla-Proportioned Stone Arms!)
        this.leftShoulder = new THREE.Group();
        this.leftShoulder.position.set(-2.55, 2.75, 0);
        this.torsoGroup.add(this.leftShoulder);

        this.rightShoulder = new THREE.Group();
        this.rightShoulder.position.set(2.55, 2.75, 0);
        this.torsoGroup.add(this.rightShoulder);

        const buildArm = (shoulderGroup, side) => {
            const pauldron = new THREE.Mesh(B.rock(1.1, side < 0 ? 21 : 22, { jag: 0.06 }), stoneLight);
            pauldron.position.set(side * 0.2, 0.2, 0);
            pauldron.castShadow = true;
            shoulderGroup.add(pauldron);
            this.parts.pauldrons.push(pauldron);

            const upperArm = new THREE.Mesh(G.once('k-upper' + side, () => G.merge([
                [B.stone(1.05, 1.35, 1.05, 24), [0, 0.37, 0]],
                [B.stone(0.92, 1.05, 0.92, 25), [0, -0.52, 0], [0, 0, 0], 1, 0.93]
            ])), stoneMid);
            upperArm.position.set(side * 0.15, -1.1, 0);
            upperArm.castShadow = true;
            shoulderGroup.add(upperArm);
            this.parts.upperArms.push(upperArm);

            const elbowGroup = new THREE.Group();
            elbowGroup.position.set(side * 0.15, -2.1, 0);
            shoulderGroup.add(elbowGroup);

            // Massive Stone Forearm & Gorilla Knuckle Fist
            const forearm = new THREE.Mesh(G.once('k-fore' + side, () => G.merge([
                [B.stone(1.16, 1.2, 1.16, 26), [0, 0.55, 0], [0, 0, 0], 1, 0.95],
                [B.stone(1.35, 1.5, 1.35, 27), [0, -0.4, 0]],
                [B.stone(0.5, 1.3, 0.9, 28), [side * 0.42, 0.3, 0.02], [0, 0, 0], 1, 1.08]
            ])), stoneDark);
            forearm.position.set(0, -1.1, 0);
            forearm.castShadow = true;
            elbowGroup.add(forearm);
            this.parts.forearms.push(forearm);

            const fist = new THREE.Mesh(B.fist(side), stoneLight);
            fist.position.set(0, -2.3, -0.15);
            fist.castShadow = true;
            elbowGroup.add(fist);
            this.parts.fists.push(fist);

            // Glowing rune band on wrist
            const band = new THREE.Mesh(B.runeBand(0.71, 0.3), this.glowMat);
            band.position.set(0, -1.5, 0);
            elbowGroup.add(band);
            this.parts.bands.push(band);

            return elbowGroup;
        };

        this.leftElbow = buildArm(this.leftShoulder, -1);
        this.rightElbow = buildArm(this.rightShoulder, 1);

        // Left & Right Legs
        this.leftHip = new THREE.Group();
        this.leftHip.position.set(-1.05, -0.3, 0);
        this.pelvisGroup.add(this.leftHip);

        this.rightHip = new THREE.Group();
        this.rightHip.position.set(1.05, -0.3, 0);
        this.pelvisGroup.add(this.rightHip);

        const buildLeg = (hipGroup) => {
            const thigh = new THREE.Mesh(G.once('k-thigh', () => G.merge([
                [B.stone(1.15, 1.15, 1.15, 33), [0, 0.22, 0]],
                [B.stone(0.98, 0.7, 1.0, 34), [0, -0.45, -0.04], [0, 0, 0], 1, 1.06]
            ])), stoneMid);
            thigh.position.set(0, -0.8, 0);
            thigh.castShadow = true;
            hipGroup.add(thigh);
            this.parts.thighs.push(thigh);

            const kneeGroup = new THREE.Group();
            kneeGroup.position.set(0, -1.5, 0);
            hipGroup.add(kneeGroup);

            const calf = new THREE.Mesh(G.once('k-calf', () => G.merge([
                [B.stone(1.08, 1.2, 1.12, 35), [0, 0.2, 0.06]],
                [B.stone(1.25, 0.52, 1.35, 36), [0, -0.54, 0], [0, 0, 0], 1, 0.95],
                [B.stone(0.36, 0.36, 0.36, 37), [-0.42, -0.62, -0.62], [0, 0, 0], 1, 1.12],
                [B.stone(0.38, 0.4, 0.4, 38), [0, -0.6, -0.65], [0, 0, 0], 1, 1.12],
                [B.stone(0.36, 0.36, 0.36, 39), [0.42, -0.62, -0.62], [0, 0, 0], 1, 1.12]
            ])), stoneDark);
            calf.position.set(0, -0.8, 0);
            calf.castShadow = true;
            kneeGroup.add(calf);
            this.parts.calves.push(calf);

            return kneeGroup;
        };

        this.leftKnee = buildLeg(this.leftHip);
        this.rightKnee = buildLeg(this.rightHip);

        // Details only the classic giant wears; outfits hide them (see applyCosmetics)
        this.classicTrim = [];
        const trim = (parent, geometry, material) => {
            const mesh = new THREE.Mesh(geometry, material);
            parent.add(mesh);
            this.classicTrim.push(mesh);
        };
        // Rune cracks across the chest that share the mood colour (cyan / amber / red)
        const front = G.surface(this.torsoGroup, [chestMesh], -1);
        trim(this.torsoGroup, G.once('k-cracks', () => {
            const parts = [];
            const crack = (probe, dir, pts, w) => {
                for (let i = 0; i < pts.length - 1; i++) {
                    const a = new THREE.Vector3(pts[i][0], pts[i][1], 0), b = new THREE.Vector3(pts[i + 1][0], pts[i + 1][1], 0);
                    a.z = probe(a.x, a.y); b.z = probe(b.x, b.y);
                    const d = new THREE.Vector3().subVectors(b, a), n = d.length();
                    const taper = w * (1 - i / pts.length * 0.6);
                    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
                    parts.push([G.refine(new THREE.BoxGeometry(1, 1, 1), { bevel: 0 }), [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2 - dir * 0.02], [e.x, e.y, e.z], [taper, n + taper * 0.5, 0.12]]);
                }
            };
            [-1, 1].forEach(s => {
                crack(front, -1, [[s * 0.14, 2.5], [s * 0.5, 2.18], [s * 0.4, 1.86], [s * 0.7, 1.55]], 0.1);
                crack(front, -1, [[s * 0.5, 2.18], [s * 0.88, 2.3], [s * 1.04, 2.58]], 0.075);
            });
            crack(front, -1, [[0.14, 2.5], [-0.14, 2.5]], 0.1);
            return G.merge(parts);
        }), this.glowMat);
        // Blunt lower tusks
        trim(this.jawGroup, G.once('k-tusks', () => G.merge([-1, 1].map(s =>
            [G.refine(new THREE.ConeGeometry(0.15, 0.46, 5), { bevel: 0.12 }), [s * 0.52, 0.16, -0.94], [0.12, 0, s * -0.12]]
        ))), stoneLight);
    }

    // Create First-Person Stone Forearms attached to the camera so the Krator player feels the posture shift!
    createFirstPersonArms(camera) {
        this.fpGroup = new THREE.Group();
        camera.add(this.fpGroup);

        // Reuse the (possibly skinned) third-person forearm/fist materials so the first-person arms match the outfit
        const p = this.parts || {};
        const stoneDark = (p.forearms && p.forearms[1] && p.forearms[1].material)
            || new THREE.MeshStandardMaterial({ color: this.isKoloss ? 0x474540 : 0x3b3842, roughness: 0.9, metalness: 0.12, flatShading: true, vertexColors: true });
        const stoneLight = (p.fists && p.fists[1] && p.fists[1].material)
            || new THREE.MeshStandardMaterial({ color: this.isKoloss ? 0x827d73 : 0x716c7d, roughness: 0.8, metalness: 0.1, flatShading: true, vertexColors: true });

        const makeFpArm = (side) => {
            const g = new THREE.Group();
            g.position.set(side * 1.15, -0.95, -1.45);
            const arm = new THREE.Mesh(KVFGeo.once('k-fparm' + side, () => KVFGeo.merge([
                [BodyShapes.stone(0.52, 0.8, 0.55, 27), [0, 0.22, 0]],
                [BodyShapes.stone(0.45, 0.6, 0.47, 26), [0, -0.32, 0], [0, 0, 0], 1, 0.95],
                [BodyShapes.stone(0.2, 0.7, 0.36, 28), [side * 0.16, 0.1, 0.07], [0, 0, 0], 1, 1.08]
            ])), stoneDark);
            arm.rotation.x = 0.95;
            g.add(arm);
            const fist = new THREE.Mesh(BodyShapes.fist(side, 0.43), stoneLight);
            fist.position.set(0, -0.35, -0.55);
            g.add(fist);
            const rune = new THREE.Mesh(BodyShapes.runeBand(0.29, 0.15), this.glowMat);
            rune.position.set(0, -0.1, -0.25);
            rune.rotation.x = 0.95;
            g.add(rune);
            this.fpGroup.add(g);
            return g;
        };

        this.fpLeftArm = makeFpArm(-1);
        this.fpRightArm = makeFpArm(1);

        if (this.activeBling && this.activeBling.includes('flower')) {
            const fpFlower = CosmeticsFactory.buildHandFlower(1.45);
            fpFlower.position.set(-0.18, -0.22, -0.78);
            fpFlower.rotation.set(0.18, 0.25, 0.2);
            this.fpRightArm.add(fpFlower);
        }
    }

    getMoveSpeed() {
        if (this.isKoloss) {
            // Koloss Mode: No berserk all-4s sprint!
            // Calm: 9.5..13.2 m/s | Grumble (up to max volume 1.0): 13.2..19.0 m/s (faster than Fleshling 12.6 m/s sprint!)
            if (this.rageBlend < 0.25) {
                return 9.5 + (this.rageBlend / 0.25) * 3.7;
            }
            const t = (this.rageBlend - 0.25) / 0.75;
            return 13.2 + t * 5.8;
        }
        // Krator Mode: Calm: 9.5 m/s | Grumble: 12..18.5 m/s | Rage (All-4s Gorilla Sprint): 21.5..27.5 m/s
        if (this.rageBlend < 0.25) {
            return 9.5 + (this.rageBlend / 0.25) * 2.5;
        } else if (this.rageBlend < 0.65) {
            const t = (this.rageBlend - 0.25) / 0.4;
            return 12.0 + t * 6.5;
        } else {
            const t = (this.rageBlend - 0.65) / 0.35;
            return 21.5 + t * 6.0;
        }
    }

    getEyeHeight() {
        if (this.isKoloss) {
            // Koloss stays bipedal (Calm 6.2m -> Hunched Grumble 4.6m at max volume)
            if (this.rageBlend < 0.25) {
                return 6.2 - (this.rageBlend / 0.25) * 0.4;
            }
            const t = (this.rageBlend - 0.25) / 0.75;
            return 5.8 - t * 1.2;
        }
        // Upright Calm = 6.2m | Hunched Grumble = 4.7m | All-4s Gorilla Rage = 3.2m
        if (this.rageBlend < 0.25) {
            const t = this.rageBlend / 0.25;
            return 6.2 - t * 0.4;
        } else if (this.rageBlend < 0.65) {
            const t = (this.rageBlend - 0.25) / 0.4;
            return 5.8 - t * 1.4;
        } else {
            const t = (this.rageBlend - 0.65) / 0.35;
            return 4.4 - t * 1.25;
        }
    }

    getTargetFOV() {
        if (this.isKoloss) {
            // Koloss: Calm = 86 deg -> Grumble max = 70 deg
            if (this.rageBlend < 0.25) {
                return 86 - (this.rageBlend / 0.25) * 4;
            }
            const t = (this.rageBlend - 0.25) / 0.75;
            return 82 - t * 12;
        }
        // Calm = 86 deg wide observant POV | Grumble = 72 deg | Rage = 52 deg narrow tunnel-vision POV
        if (this.rageBlend < 0.25) {
            return 86 - (this.rageBlend / 0.25) * 4;
        } else if (this.rageBlend < 0.65) {
            const t = (this.rageBlend - 0.25) / 0.4;
            return 82 - t * 14;
        } else {
            const t = (this.rageBlend - 0.65) / 0.35;
            return 68 - t * 16;
        }
    }

    updateAnimation(dt, horizSpeed, soundSys, listenerPos) {
        // Smoothly blend rageBlend toward current voice volume (0 while sleeping)
        const targetVol = this.isSleeping ? 0 : this.volume;
        const blendRate = targetVol > this.rageBlend ? 6.5 : 3.2;
        this.rageBlend += (targetVol - this.rageBlend) * Math.min(1, dt * blendRate);

        if (this.isSleeping) {
            this.postureState = 'SLEEPING';
        } else if (this.rageBlend < 0.25) {
            this.postureState = 'CALM';
        } else if (this.isKoloss || this.rageBlend < 0.65) {
            this.postureState = 'GRUMBLE';
        } else {
            this.postureState = 'RAGE';
        }

        // Eyelids droop as exhaustion rises above 65% and shut completely (1.0) during sleep
        const targetLid = this.isSleeping
            ? 1.0
            : Math.max(0, (this.exhaustion - 0.65) / 0.35) * 0.55;
        this.eyelidClose += (targetLid - this.eyelidClose) * Math.min(1, dt * 6.5);
        if (this.eyelids) {
            this.eyelids.forEach(lid => {
                lid.position.y = 0.28 - this.eyelidClose * 0.20;
                lid.scale.y = 0.15 + this.eyelidClose * 1.05;
            });
        }

        // Update dynamic glow color (Sleepy Dim -> Cyan -> Amber -> Crimson Red)
        if (this.postureState === 'SLEEPING') {
            this.glowMat.color.setHex(0x334155);
            this.glowMat.emissive.setHex(0x1e293b);
            this.glowMat.emissiveIntensity = 0.18;
        } else if (this.postureState === 'CALM') {
            this.glowMat.color.setHex(0x4deeea);
            this.glowMat.emissive.setHex(0x22b8cf);
            this.glowMat.emissiveIntensity = 0.85;
        } else if (this.postureState === 'GRUMBLE') {
            this.glowMat.color.setHex(0xf59e0b);
            this.glowMat.emissive.setHex(0xd97706);
            this.glowMat.emissiveIntensity = 1.25;
        } else {
            this.glowMat.color.setHex(0xef4444);
            this.glowMat.emissive.setHex(0xdc2626);
            this.glowMat.emissiveIntensity = 1.9;
        }

        // Sync root transform
        this.root.position.copy(this.position);
        this.root.rotation.y = this.yaw;

        // Open jaw downward (-X rotation drops -Z jaw) with voice volume, or gentle snore breathing while asleep
        if (this.isSleeping) {
            this.jawGroup.rotation.x = -0.14 - Math.max(0, Math.sin(this.animPhase * 1.7)) * 0.24;
        } else {
            this.jawGroup.rotation.x = -this.rageBlend * 0.68;
        }

        // Advance walk/gallop cycle
        const isMoving = !this.isSleeping && horizSpeed > 0.6;
        const cycleRate = isMoving ? (0.42 + this.rageBlend * 0.35) * horizSpeed : 1.5;
        this.animPhase += dt * cycleRate;

        // Trigger heavy footsteps & vocal rumble SFX
        if (isMoving && this.onGround) {
            this.stepAccumulator += dt * horizSpeed;
            const stepThreshold = this.postureState === 'RAGE' ? 5.2 : 4.2;
            if (this.stepAccumulator >= stepThreshold) {
                this.stepAccumulator = 0;
                if (soundSys) {
                    soundSys.playKratorStep(this.position, listenerPos, this.rageBlend);
                }
            }
        }
        if (!this.isSleeping && this.rageBlend > 0.32 && soundSys) {
            soundSys.playKratorRoar(this.position, listenerPos, this.rageBlend);
        }

        if (this.smashAnimTimer > 0) {
            this.smashAnimTimer = Math.max(0, this.smashAnimTimer - dt);
        }

        // ====================================================================
        // POSTURE RIG TRANSFORMATION:
        // Note: In Three.js right-handed coordinates (-Z is forward),
        // NEGATIVE rotation.x bends the +Y torso FORWARD toward -Z (movement direction)!
        // For Koloss (isKoloss = true), posture lean caps at 0.56 so they stay in bipedal Grumble stance!
        // ====================================================================
        const r = this.isKoloss ? Math.min(0.56, this.rageBlend * 0.56) : this.rageBlend;
        const sleepSlump = this.isSleeping ? 0.52 : 0;
        const torsoLean = 0.06 + Math.pow(r, 1.15) * 1.12 + sleepSlump;
        this.torsoGroup.rotation.x = -torsoLean;

        // Counter-rotate head (+X pitches head up) so Krator looks forward while hunched/galloping, or droops down when sleeping!
        const sleepHeadDroop = this.isSleeping ? -0.75 : 0;
        this.headGroup.rotation.x = torsoLean * 0.85 + sleepHeadDroop + Math.sin(this.animPhase * 2) * (0.04 * r);

        // Pelvis height lowers as Krator drops to all 4s or slumps asleep
        const basePelvisY = 3.1 - r * 0.95 - (this.isSleeping ? 0.65 : 0);
        const bounce = isMoving
            ? Math.abs(Math.sin(this.animPhase)) * (0.18 + r * 0.42)
            : Math.sin(this.animPhase) * (this.isSleeping ? 0.09 : 0.05);
        this.pelvisGroup.position.y = basePelvisY + bounce;

        if (r >= 0.62 && !this.isSleeping) {
            // ALL-4S GORILLA GALLOP (Arms bound forward & down in phase, opposite hind legs!)
            // For downward-hanging limbs (-Y), +rotation.x swings forward (-Z)
            const gallopSin = Math.sin(this.animPhase);
            const gallopCos = Math.cos(this.animPhase);

            const armPitch = 1.25 + gallopSin * 0.65;
            this.leftShoulder.rotation.x = armPitch;
            this.rightShoulder.rotation.x = armPitch - 0.12;
            this.leftElbow.rotation.x = 0.35 + Math.max(0, gallopCos) * 0.4;
            this.rightElbow.rotation.x = 0.35 + Math.max(0, gallopCos) * 0.4;

            const legPitch = -gallopSin * 0.72 + 0.25;
            this.leftHip.rotation.x = legPitch;
            this.rightHip.rotation.x = legPitch - 0.15;
            this.leftKnee.rotation.x = -0.55 - Math.max(0, -gallopCos) * 0.45;
            this.rightKnee.rotation.x = -0.55 - Math.max(0, -gallopCos) * 0.45;
        } else {
            // BIPEDAL WALK (Calm upright, Grumble hunched momentum, or Sleeping slump)
            const swingAmp = isMoving ? (0.38 + r * 0.55) : 0.04;
            const s = Math.sin(this.animPhase);

            // Compensate for forward-leaning torso (+torsoLean) + swing or carrying pose
            const holdBoost = this.heldItem ? 0.85 : 0;
            const baseArmPitch = torsoLean * 0.85 + holdBoost + (this.smashAnimTimer > 0 ? 1.1 : 0);
            this.leftShoulder.rotation.x = baseArmPitch + (this.heldItem ? 0.1 : s * swingAmp);
            this.rightShoulder.rotation.x = baseArmPitch + (this.heldItem ? 0.1 : -s * swingAmp);
            this.leftElbow.rotation.x = 0.25 + r * 0.35 + (this.heldItem ? 0.55 : 0);
            this.rightElbow.rotation.x = 0.25 + r * 0.35 + (this.heldItem ? 0.55 : 0);

            this.leftHip.rotation.x = -s * swingAmp;
            this.rightHip.rotation.x = s * swingAmp;
            this.leftKnee.rotation.x = -Math.max(0, s) * 0.45;
            this.rightKnee.rotation.x = -Math.max(0, -s) * 0.45;
        }

        // Update First-Person Viewmodel Arms if present
        if (this.fpGroup) {
            const smashOffset = this.smashAnimTimer > 0 ? Math.sin(this.smashAnimTimer * 18) * 0.55 : 0;
            if (this.heldItem) {
                // Carrying a Boulder or Fleshling in front of view
                const bob = Math.sin(this.animPhase) * (isMoving ? 0.08 : 0.02);
                this.fpLeftArm.position.set(-0.78, -0.58 + bob, -1.35);
                this.fpRightArm.position.set(0.78, -0.58 - bob, -1.35);
                this.fpLeftArm.rotation.x = 0.42;
                this.fpRightArm.rotation.x = 0.42;
            } else if (r >= 0.62 && !this.isSleeping) {
                // Gorilla gallop fists slamming in view
                const gSin = Math.sin(this.animPhase);
                this.fpLeftArm.position.set(-0.92, -0.68 + gSin * 0.28, -1.25 - Math.cos(this.animPhase) * 0.22);
                this.fpRightArm.position.set(0.92, -0.68 + Math.sin(this.animPhase + 0.4) * 0.28, -1.25 - Math.cos(this.animPhase + 0.4) * 0.22);
                this.fpLeftArm.rotation.x = 0.35 + gSin * 0.3;
                this.fpRightArm.rotation.x = 0.35 + gSin * 0.3;
            } else {
                // Calm / Grumble hunched fists
                const s = Math.sin(this.animPhase) * (isMoving ? 0.16 : 0.02);
                const liftY = -1.05 + r * 0.42 + smashOffset * 0.3 - (this.isSleeping ? 0.35 : 0);
                const pushZ = -1.35 - smashOffset * 0.6;
                this.fpLeftArm.position.set(-1.05, liftY + s, pushZ);
                this.fpRightArm.position.set(1.05, liftY - s, pushZ);
                this.fpLeftArm.rotation.x = -r * 0.35 - smashOffset;
                this.fpRightArm.rotation.x = -r * 0.35 - smashOffset;
            }
        }

        this.animateCosmetics(dt, horizSpeed);
    }

    destroy() {
        if (this.root) this.scene.remove(this.root);
        if (this.fpGroup && this.fpGroup.parent) {
            this.fpGroup.parent.remove(this.fpGroup);
        }
    }
}

/* ============================================================================
   FLESHLING ENTITY - Funny Gnome-like Creature with Pointed Colored Hat
   ============================================================================ */
class FleshlingEntity {
    constructor(scene, id, name, hatColor = '#ef4444', isAI = false) {
        this.scene = scene;
        this.id = id;
        this.name = name;
        this.role = 'fleshling';
        this.hatColor = hatColor;
        this.isAI = isAI;
        this.alive = true;

        // Transform & Physics
        this.position = new THREE.Vector3(0, 0, 60);
        this.velocity = new THREE.Vector3();
        this.yaw = 0;
        this.pitch = 0;
        this.onGround = true;

        // Posture, Grab/Throw, Loadout Ability & Death State
        this.isCrouching = false;
        this.isSprinting = false;
        this.heldByKrator = false;
        this.isThrown = false;
        this.throwGraceTimer = 0;
        this.loadout = 'invis'; // 'invis' | 'morph' | 'rocket' | 'litter'
        this.invisUsesMax = 1;
        this.invisUsesLeft = 1;
        this.invisAvailable = true;
        this.isInvisible = false;
        this.invisTimer = 0;
        this.abilityCooldown = 0;

        // Morphling (Prop Hunt) state
        this.isMorphed = false;
        this.morphPropType = 'boulder'; // 'boulder' | 'spike' | 'tree' | 'flower'
        this.morphMapId = 'realm';
        this.morphUpper = false;
        this.morphYaw = 0;
        this.morphMoveDist = 0;
        this.morphMaxMoveDist = 5.5;
        this.morphAnimTimer = 0;
        this.morphAnimDir = 0; // +1 entering morph, -1 exiting morph
        this.morphPropRoot = null;
        this.morphPropKey = '';
        this.morphToggleIndex = 0;

        // Escapeling (Rocket Escape) state
        this.rocketTimer = 0;
        this.rocketDir = new THREE.Vector3(0, 0.35, -1);
        this.rocketTrailAccum = 0;

        this.deathType = null; // null | 'CRUSHED' | 'BOULDER_SQUISH' | 'THROW_SPLAT' | 'VOID_DOOM'
        this.volume = 0;
        this.animPhase = Math.random() * 10;
        this.stepAccumulator = 0;
        this.rippleCooldown = 0;

        // Cosmetics (Crowns Tower + Bling)
        this.bling = [];
        this.crownCount = 0;
        this.cosmeticNodes = [];
        this.crownTiers = [];
        this.haloMesh = null;
        this.haloBaseY = 0;
        this.capePivot = null;
        this.cosmeticTime = Math.random() * 10;

        this.buildMesh();
    }

    clearCosmetics() {
        this.cosmeticNodes.forEach(n => {
            if (n && n.parent) n.parent.remove(n);
        });
        this.cosmeticNodes = [];
        this.crownTiers = [];
        this.haloMesh = null;
        this.capePivot = null;
        if (window.KVFCosmetics) window.KVFCosmetics.clearSkin(this);
        if (this.hatGroup) this.hatGroup.visible = true;
    }

    applyCosmetics(blingList = [], crownCount = 0) {
        this.clearCosmetics();
        this.bling = Array.isArray(blingList) ? [...blingList] : [];
        this.crownCount = Math.max(0, parseInt(crownCount, 10) || 0);

        // Decode this role's skin + bling + loadout from the shared network list (K:/F: prefixes)
        const C = window.KVFCosmetics;
        const parsed = C ? C.decodeFor(this.bling, 'fleshling') : { skin: 'default', bling: this.bling, loadout: 'invis' };
        this.skinId = parsed.skin;
        this.activeBling = parsed.bling;
        if (parsed.loadout) this.loadout = parsed.loadout;
        const info = C ? (C.applySkin(this, 'fleshling', parsed.skin) || {}) : {};
        this.classicTrim.forEach(m => { m.visible = !parsed.skin || parsed.skin === 'default'; });
        const faceDZ = info.faceDZ || 0;
        const faceDY = info.faceDY || 0;

        // Measure the dressed body so accessories rest on it, whatever outfit is worn
        const face = () => KVFGeo.surface(this.headGroup, [this.headGroup], -1, this.cosmeticNodes);
        const trunk = (dir) => KVFGeo.surface(this.bodyGroup, [this.bodyGroup], dir,
            this.cosmeticNodes.concat(this.leftArm, this.rightArm, dir > 0 ? this.headGroup : []));

        const has = (id) => this.activeBling.includes(id);
        const hasSanta = has('santaHat');

        // Santa Hat REPLACES the standard colored gnome hat / skin headwear (and sits cleanly under any crowns!)
        if (this.hatGroup && hasSanta) {
            this.hatGroup.visible = false;
        }
        if (hasSanta) {
            const santa = CosmeticsFactory.buildSantaHat(1.02);
            santa.position.set(0, info.santaY !== undefined ? info.santaY : 0.18, 0);
            this.headGroup.add(santa);
            this.cosmeticNodes.push(santa);
        }

        if (has('crowns') && this.crownCount > 0) {
            // Crowns stack precariously ON TOP of Santa Hat (if equipped), skin headwear, or Gnome Hat!
            const baseY = hasSanta
                ? (info.santaY !== undefined ? info.santaY + 0.5 : 0.68)
                : CosmeticsFactory.crownSeat(this.headGroup, this.cosmeticNodes, info.crownFixed ? 0 : 0.92, info.crownY !== undefined ? info.crownY : 0.62);
            const { root, tiers } = CosmeticsFactory.buildCrownTower(this.crownCount, 0.92, baseY);
            if (root) {
                this.headGroup.add(root);
                this.cosmeticNodes.push(root);
                this.crownTiers = tiers;
            }
        }

        if (has('sunglasses')) {
            const shades = CosmeticsFactory.buildSunglasses(1.06);
            const y = 0.08 + faceDY;
            shades.position.set(0, y, KVFGeo.reach(face(), [-1, 1].flatMap(x => [[x * 0.07, y + 0.02], [x * 0.1, y], [x * 0.15, y + 0.02]]), -1, -0.26 + faceDZ) - 0.017);
            this.headGroup.add(shades);
            this.cosmeticNodes.push(shades);
        }

        if (has('flower') && this.rightArm) {
            const flower = CosmeticsFactory.buildHandFlower(0.95);
            // Held in the mitten, leaning away from the sleeve
            flower.position.set(0, -0.2, -0.066);
            flower.rotation.set(-0.42, 0.2, -0.12);
            this.rightArm.add(flower);
            this.cosmeticNodes.push(flower);
        }

        if (has('mustache')) {
            const stache = CosmeticsFactory.buildMustache(1.1);
            const y = -0.055 + faceDY;
            stache.position.set(0, y, KVFGeo.reach(face(), [-1, 1].flatMap(x => [[x * 0.1, y], [x * 0.14, y]]), -1, -0.265 + faceDZ) - 0.014);
            this.headGroup.add(stache);
            this.cosmeticNodes.push(stache);
        }

        if (has('bowtie')) {
            const bow = CosmeticsFactory.buildBowtie(1.05);
            const y = 0.56;
            bow.position.set(0, y, KVFGeo.reach(trunk(-1), [-1, 1].flatMap(x => [[x * 0.005, y], [x * 0.07, y], [x * 0.13, y]]), -1, -0.32 + (info.chestDZ || 0)) - 0.012);
            this.bodyGroup.add(bow);
            this.cosmeticNodes.push(bow);
        }

        if (has('halo')) {
            const halo = CosmeticsFactory.buildHalo(1.05);
            this.haloBaseY = hasSanta
                ? (info.santaY !== undefined ? info.santaY + 0.74 : 0.92)
                : (info.haloY !== undefined ? info.haloY : 0.98);
            halo.position.set(0, this.haloBaseY, 0);
            this.headGroup.add(halo);
            this.cosmeticNodes.push(halo);
            this.haloMesh = halo;
        }

        if (has('cape')) {
            const cape = CosmeticsFactory.buildCape(1.05);
            cape.position.set(0, 0.65, CosmeticsFactory.capeSeat(trunk(1), 0.65, 1.05, 0.35 + (info.backDZ || 0)));
            cape.rotation.x = -0.28;
            const yoke = CosmeticsFactory.capeYoke(cape.position.z, KVFGeo.reach(trunk(1), [[-0.15 * 1.05, 0.65], [0.15 * 1.05, 0.65]], 1, 0), 1.05);
            yoke.position.y = 0.65;
            this.bodyGroup.add(cape, yoke);
            this.cosmeticNodes.push(cape, yoke);
            this.capePivot = cape;
        }
    }

    animateCosmetics(dt, horizSpeed) {
        this.cosmeticTime += dt;
        const t = this.cosmeticTime;
        const speedFactor = Math.min(1.0, horizSpeed / 12.0);

        if (this.crownTiers && this.crownTiers.length > 0) {
            const swayAmp = 0.022 + speedFactor * 0.075;
            const freq = 3.2 + speedFactor * 4.5;
            for (let i = 0; i < this.crownTiers.length; i++) {
                const ct = this.crownTiers[i];
                const phase = t * freq - ct.idx * 0.45;
                ct.node.rotation.x = ct.baseRx + Math.sin(phase) * swayAmp;
                ct.node.rotation.z = ct.baseRz + Math.cos(phase * 0.85) * swayAmp * 1.18;
            }
        }

        if (this.haloMesh) {
            this.haloMesh.position.y = this.haloBaseY + Math.sin(t * 3.4) * 0.045;
            this.haloMesh.rotation.z = Math.sin(t * 1.8) * 0.08;
        }

        if (this.capePivot) {
            // Negative = away from the back (it used to swing forwards, through the body)
            const targetAngle = -(0.20 + speedFactor * 0.82 + Math.sin(t * (4.5 + speedFactor * 8.0)) * (0.06 + speedFactor * 0.16));
            this.capePivot.rotation.x += (targetAngle - this.capePivot.rotation.x) * Math.min(1, dt * 10);
        }

        if (this._skinCtx && window.KVFCosmetics) {
            window.KVFCosmetics.animateSkin(this, t, dt, speedFactor);
        }
    }

    setInvisUses(left, max = null) {
        const cleanLeft = Math.max(0, Math.min(100, parseInt(left, 10) || 0));
        if (max !== null && max !== undefined) {
            this.invisUsesMax = Math.max(0, Math.min(100, parseInt(max, 10) || 0));
        }
        this.invisUsesLeft = cleanLeft;
        this.invisAvailable = this.invisUsesLeft > 0;
    }

    activateInvisibility() {
        if (!this.alive || this.invisUsesLeft <= 0 || this.isInvisible || this.abilityCooldown > 0) return false;
        this.invisUsesLeft = Math.max(0, this.invisUsesLeft - 1);
        this.invisAvailable = this.invisUsesLeft > 0;
        this.isInvisible = true;
        this.invisTimer = 5.0;
        return true;
    }

    syncMorphPropMesh(mapId = 'realm') {
        const propType = this.morphPropType || (mapId === 'meadow' ? 'tree' : 'boulder');
        const key = `${propType}|${mapId}|${this.morphUpper ? 'U' : 'L'}|${this.hatColor || ''}`;
        if (this.morphPropRoot && this.morphPropKey === key) return;
        if (this.morphPropRoot && this.morphPropRoot.parent) {
            this.morphPropRoot.parent.remove(this.morphPropRoot);
        }
        this.morphPropRoot = CosmeticsFactory.buildMorphProp(propType, mapId, this.hatColor, !!this.morphUpper);
        this.morphPropKey = key;
        this.morphPropRoot.visible = !!this.isMorphed;
        if (this.root) this.root.add(this.morphPropRoot);
    }

    buildMesh() {
        this.root = new THREE.Group();
        this.scene.add(this.root);

        this.bodyGroup = new THREE.Group();
        this.root.add(this.bodyGroup);

        const tunicMat = new THREE.MeshStandardMaterial({ color: 0x3b4d3b, roughness: 0.9, flatShading: true, vertexColors: true });
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4c29f, roughness: 0.75, flatShading: true, vertexColors: true });
        const beardMat = new THREE.MeshStandardMaterial({ color: 0xf5f3eb, roughness: 0.85, flatShading: true, vertexColors: true });
        const bootMat = new THREE.MeshStandardMaterial({ color: 0x2b1e16, roughness: 0.9, flatShading: true, vertexColors: true });
        const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const pupilMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
        this.hatMat = new THREE.MeshStandardMaterial({ color: this.hatColor, roughness: 0.65, flatShading: true, vertexColors: true });

        // Rig references used by the skin system (skins.js)
        this.mats = { tunic: tunicMat, skin: skinMat, beard: beardMat, boot: bootMat, eyeWhite: eyeWhiteMat, pupil: pupilMat, hat: this.hatMat };
        this.parts = { eyeWhites: [], pupils: [] };

        const G = KVFGeo;
        const soft = (w, h, d, seed) => G.refine(new THREE.BoxGeometry(w, h, d), { bevel: 0.2, tone: 0.03, edge: 0.06, seed });

        // Stubby Boots (rounded toe, darker sole, turned-down cuff)
        const bootGeo = G.once('f-boot', () => G.merge([
            [soft(0.205, 0.125, 0.31, 1), [0, -0.012, 0.0]],
            [soft(0.22, 0.045, 0.32, 2), [0, -0.0675, 0], [0, 0, 0], 1, 0.62],
            [soft(0.2, 0.09, 0.19, 3), [0, 0.045, 0.06], [0, 0, 0], 1, 1.2]
        ]));
        this.leftFoot = new THREE.Mesh(bootGeo, bootMat);
        this.leftFoot.position.set(-0.15, 0.09, -0.04);
        this.root.add(this.leftFoot);

        this.rightFoot = new THREE.Mesh(bootGeo, bootMat);
        this.rightFoot.position.set(0.15, 0.09, -0.04);
        this.root.add(this.rightFoot);

        // Plump Gnome Tunic Belly
        const torso = new THREE.Mesh(G.once('f-torso', () => G.shade(G.refine(new THREE.CylinderGeometry(0.26, 0.342, 0.52, 7), { bevel: 0.04, tone: 0.045 }), 0.12)), tunicMat);
        torso.position.set(0, 0.42, 0);
        torso.castShadow = true;
        this.bodyGroup.add(torso);
        this.parts.torso = torso;

        // Head Group
        this.headGroup = new THREE.Group();
        this.headGroup.position.set(0, 0.78, 0);
        this.bodyGroup.add(this.headGroup);

        const head = new THREE.Mesh(G.refine(new THREE.DodecahedronGeometry(0.26, 0), { bevel: 0.1, tone: 0.025, edge: 0.03 }), skinMat);
        head.castShadow = true;
        this.headGroup.add(head);
        this.parts.head = head;

        // Funny Bulbous Gnome Nose
        const nose = new THREE.Mesh(G.refine(new THREE.DodecahedronGeometry(0.09, 0), { bevel: 0.12, edge: 0.05 }), skinMat);
        nose.position.set(0, 0.0, -0.26);
        this.headGroup.add(nose);
        this.parts.nose = nose;

        // Bushy White Gnome Beard
        const beard = new THREE.Mesh(G.once('f-beard', () => {
            // Overlapping tufts instead of one flat cone (tip points down once rotated below)
            const tuft = (r, h, seed) => G.refine(new THREE.ConeGeometry(r, h, 6), { bevel: 0.04, tone: 0.04, edge: 0.02, seed });
            return G.merge([
                [tuft(0.23, 0.38, 0)],
                [tuft(0.135, 0.3, 1), [-0.095, -0.045, 0.04], [0, 0, 0.1], 1, 0.95],
                [tuft(0.135, 0.3, 2), [0.095, -0.045, 0.04], [0, 0, -0.1], 1, 0.95],
                [tuft(0.125, 0.33, 3), [0, -0.02, 0.095], [0.06, 0.5, 0], 1, 1.03]
            ]);
        }), beardMat);
        beard.rotation.x = Math.PI - 0.2;
        beard.position.set(0, -0.18, -0.14);
        this.headGroup.add(beard);
        this.parts.beard = beard;

        // Big Googly Gnome Eyes
        [-0.1, 0.1].forEach(ex => {
            const eyeW = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.09, 0.06), eyeWhiteMat);
            eyeW.position.set(ex, 0.08, -0.22);
            this.headGroup.add(eyeW);
            this.parts.eyeWhites.push(eyeW);

            const pupil = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.07), pupilMat);
            pupil.position.set(ex, 0.08, -0.23);
            this.headGroup.add(pupil);
            this.parts.pupils.push(pupil);
        });

        // Tall Pointed Colored Gnome Hat!
        this.hatGroup = new THREE.Group();
        this.hatGroup.position.set(0, 0.18, 0);
        this.headGroup.add(this.hatGroup);

        const hatBase = new THREE.Mesh(G.once('f-hat', () => G.merge([
            // One bent felt cone (it used to be two cones with a gap between them) plus a rolled hem
            [G.loft([[0, -0.31, 0, 0.3], [0, -0.14, 0, 0.225], [0, 0.03, 0.008, 0.158], [0, 0.17, 0.03, 0.112], [0, 0.265, 0.056, 0.082]], 7, { tone: 0.04, flatBase: true })],
            [G.refine(new THREE.CylinderGeometry(0.292, 0.31, 0.07, 7), { bevel: 0.2 }), [0, -0.275, 0], [0, 0, 0], 1, 0.84]
        ])), this.hatMat);
        hatBase.position.set(0, 0.28, 0);
        hatBase.castShadow = true;
        this.hatGroup.add(hatBase);
        this.parts.hatBase = hatBase;

        // Crooked hat tip for extra gnome personality
        const hatTip = new THREE.Mesh(G.once('f-hattip', () =>
            G.loft([[0, -0.1, 0.055, 0.084], [0, -0.03, 0.068, 0.08], [0, 0.04, 0.062, 0.058], [0, 0.1, 0.035, 0.032], [0, 0.17, -0.02, 0]], 7, { tone: 0.04 })
        ), this.hatMat);
        hatTip.position.set(0, 0.64, 0);
        this.hatGroup.add(hatTip);
        this.parts.hatTip = hatTip;

        // Stubby Arms (tapered sleeve, cuff and a mitten hand)
        const sleeveGeo = G.once('f-sleeve', () => G.merge([
            [soft(0.13, 0.32, 0.13, 5), [0, 0.01, 0]],
            [soft(0.14, 0.06, 0.14, 6), [0, -0.14, 0], [0, 0, 0], 1, 0.84]
        ]));
        const handGeo = side => G.once('f-hand' + side, () => G.merge([
            [soft(0.1, 0.09, 0.115, 7)],
            [soft(0.04, 0.06, 0.045, 8), [-side * 0.045, 0.004, -0.05], [0.2, 0, side * 0.35]]
        ]));
        this.leftArm = new THREE.Mesh(sleeveGeo, tunicMat);
        this.leftArm.position.set(-0.34, 0.45, 0);
        this.bodyGroup.add(this.leftArm);

        this.rightArm = new THREE.Mesh(sleeveGeo, tunicMat);
        this.rightArm.position.set(0.34, 0.45, 0);
        this.bodyGroup.add(this.rightArm);
        this.parts.hands = [[-1, this.leftArm], [1, this.rightArm]].map(([side, arm]) => {
            const hand = new THREE.Mesh(handGeo(side), skinMat);
            hand.position.set(0, -0.205, -0.005);
            arm.add(hand);
            return hand;
        });
        this.parts.leftArm = this.leftArm;
        this.parts.rightArm = this.rightArm;
        this.parts.leftFoot = this.leftFoot;
        this.parts.rightFoot = this.rightFoot;

        // Details only the classic gnome wears; outfits hide them (see applyCosmetics)
        const paint = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, flatShading: true, vertexColors: true });
        this.classicTrim = [];
        const trim = (parent, geometry, material = paint) => {
            const mesh = new THREE.Mesh(geometry, material);
            parent.add(mesh);
            this.classicTrim.push(mesh);
        };
        trim(this.bodyGroup, G.once('f-hem', () => G.merge([
            [G.refine(new THREE.CylinderGeometry(0.336, 0.36, 0.06, 7), { bevel: 0.15 }), [0, 0.19, 0], [0, 0, 0], 1, 0.8]
        ])), tunicMat);
        trim(this.bodyGroup, G.once('f-belt', () => G.merge([
            [G.refine(new THREE.CylinderGeometry(0.33, 0.342, 0.065, 7), { bevel: 0.15 }), [0, 0.31, 0], [0, 0, 0], 1, '#5b3a22'],
            [soft(0.12, 0.09, 0.03, 9), [0, 0.31, -0.325], [0, 0, 0], 1, '#e0b23c'],
            [soft(0.062, 0.042, 0.036, 9), [0, 0.31, -0.327], [0, 0, 0], 1, '#4a2f1b'],
            [soft(0.085, 0.1, 0.06, 10), [0.2, 0.275, -0.255], [0.1, -0.65, 0], 1, '#74492a'],
            [soft(0.09, 0.035, 0.066, 10), [0.2, 0.31, -0.258], [0.1, -0.65, 0], 1, '#5b3a22']
        ])));
        trim(this.headGroup, G.once('f-face', () => {
            const parts = [];
            [-1, 1].forEach(s => {
                parts.push([soft(0.105, 0.032, 0.05, 11), [s * 0.105, 0.152, -0.236], [0, 0, s * -0.14], 1, '#f5f3eb']);
                parts.push([G.refine(new THREE.ConeGeometry(0.05, 0.13, 5), { bevel: 0.12 }), [s * 0.265, 0.03, 0.01], [0, 0, s * -1.25], [1, 1, 0.6], '#eeb692']);
                parts.push([G.refine(new THREE.DodecahedronGeometry(0.045, 0)), [s * 0.152, 0.005, -0.2], [0, s * -0.6, 0], [1, 0.75, 0.5], '#ec9a86']);
            });
            return G.merge(parts);
        }));
    }

    setHatColor(color) {
        this.hatColor = color;
        if (this.hatMat) {
            this.hatMat.color.set(color);
        }
        if (this.skinId && this.skinId !== 'default') {
            this.applyCosmetics(this.bling || [], this.crownCount || 0);
        }
    }

    getMoveSpeed() {
        if (this.isMorphed) return 3.1; // Slow stealth prop creep
        if (this.isCrouching) return 4.2; // Quiet sneak
        if (this.isSprinting) return 12.6; // Panicked sprint
        return 8.8; // Normal scurry
    }

    getEyeHeight() {
        return this.isCrouching ? 0.56 : 1.05;
    }

    updateAnimation(dt, horizSpeed, soundSys, listenerPos) {
        if (!this.alive) {
            this.isMorphed = false;
            if (this.morphPropRoot) this.morphPropRoot.visible = false;
            if (this.bodyGroup) this.bodyGroup.visible = true;
            if (this.leftFoot) this.leftFoot.visible = true;
            if (this.rightFoot) this.rightFoot.visible = true;
            if (this.deathType === 'VOID_DOOM') {
                this.root.visible = false;
                return;
            }
            // Squished flat on the ground!
            this.root.visible = true;
            this.root.position.copy(this.position);
            this.root.rotation.y = this.yaw;
            this.root.scale.x += (1.68 - this.root.scale.x) * Math.min(1, dt * 16);
            this.root.scale.y += (0.11 - this.root.scale.y) * Math.min(1, dt * 18);
            this.root.scale.z += (1.68 - this.root.scale.z) * Math.min(1, dt * 16);
            this.bodyGroup.scale.y = 1.0;
            this.bodyGroup.rotation.set(0, 0, 0);
            this.leftArm.rotation.set(0, 0, 1.35);
            this.rightArm.rotation.set(0, 0, -1.35);
            return;
        }

        // Advance morph squash-spin-pop animation timer
        let morphPopScale = 1.0;
        let morphSpinYaw = 0;
        if (this.morphAnimTimer > 0) {
            this.morphAnimTimer = Math.max(0, this.morphAnimTimer - dt);
            const p = 1.0 - (this.morphAnimTimer / 0.34);
            // Bouncy pop curve: 0.18 -> 1.18 -> 1.0 with swirling spin!
            morphPopScale = p < 0.72
                ? (0.18 + (p / 0.72) * 1.0)
                : (1.18 - ((p - 0.72) / 0.28) * 0.18);
            morphSpinYaw = (1.0 - p) * (1.0 - p) * Math.PI * 2.4 * (this.morphAnimDir || 1);
            if (this.morphAnimTimer <= 0) {
                morphPopScale = 1.0;
                morphSpinYaw = 0;
            }
        }

        // Morphling Prop Hunt Form (visible to ALL players AND local 3rd-person Prop Hunt camera!)
        if (this.isMorphed) {
            this.syncMorphPropMesh(this.morphMapId || 'realm');
            this.root.visible = !this.isInvisible;
            this.bodyGroup.visible = false;
            this.leftFoot.visible = false;
            this.rightFoot.visible = false;
            if (this.morphPropRoot) {
                this.morphPropRoot.visible = true;
                this.morphPropRoot.scale.setScalar(morphPopScale);
                const creepWobble = horizSpeed > 0.25 ? Math.sin(this.animPhase * 1.4) * 0.045 : 0;
                if (horizSpeed > 0.25) this.animPhase += dt * horizSpeed * 2.2;
                this.morphPropRoot.rotation.set(creepWobble, morphSpinYaw, -creepWobble * 0.8);
            }
            this.root.scale.set(1, 1, 1);
            this.root.position.copy(this.position);
            // Morph model turns WITH the player as they turn their camera so they must stay still to avoid looking obvious!
            this.root.rotation.y = this.yaw;
            return;
        }

        // Standard Fleshling Body Form
        if (this.morphPropRoot) this.morphPropRoot.visible = false;
        this.bodyGroup.visible = true;
        this.leftFoot.visible = true;
        this.rightFoot.visible = true;

        if (!this.isLocalFirstPerson) {
            this.root.visible = !this.isInvisible;
        } else {
            this.root.visible = false;
        }
        this.root.scale.setScalar(morphPopScale);
        this.root.position.copy(this.position);
        this.root.rotation.y = this.yaw + morphSpinYaw;
        this.leftArm.rotation.z = 0;
        this.rightArm.rotation.z = 0;

        // Escapeling Rocket Flight Pose!
        if (this.rocketTimer > 0) {
            this.animPhase += dt * 26;
            this.bodyGroup.scale.y = 1.0;
            this.bodyGroup.rotation.x = -0.88;
            this.bodyGroup.rotation.z = Math.sin(this.animPhase) * 0.08;
            this.leftArm.rotation.x = 1.15;
            this.rightArm.rotation.x = 1.15;
            this.leftFoot.position.z = 0.08;
            this.rightFoot.position.z = 0.08;
            this.animateCosmetics(dt, Math.max(12, horizSpeed));
            return;
        }

        // If grabbed or thrown by Krator, flail limbs in panic!
        if (this.heldByKrator || this.isThrown) {
            this.animPhase += dt * 24;
            const flail = Math.sin(this.animPhase);
            this.leftFoot.position.z = -0.04 + flail * 0.22;
            this.rightFoot.position.z = -0.04 - flail * 0.22;
            this.leftArm.rotation.x = -2.2 + flail * 0.8;
            this.rightArm.rotation.x = -2.2 - flail * 0.8;
            this.bodyGroup.rotation.x = this.isThrown ? Math.sin(this.animPhase * 0.5) * 0.5 : 0;
            this.bodyGroup.rotation.z = Math.cos(this.animPhase) * 0.18;
            return;
        }

        // Crouch squish & sneak posture (-X rotation leans forward toward -Z)
        const targetScaleY = this.isCrouching ? 0.58 : 1.0;
        this.bodyGroup.scale.y += (targetScaleY - this.bodyGroup.scale.y) * Math.min(1, dt * 12);
        this.bodyGroup.rotation.x = this.isCrouching ? -0.25 : 0.0;

        // Waddle & footstep animation
        const isMoving = horizSpeed > 0.4;
        if (isMoving) {
            this.animPhase += dt * horizSpeed * 1.8;
            const s = Math.sin(this.animPhase);
            this.leftFoot.position.z = -0.04 + s * 0.16;
            this.rightFoot.position.z = -0.04 - s * 0.16;
            this.leftArm.rotation.x = -s * 0.6;
            this.rightArm.rotation.x = s * 0.6;
            this.bodyGroup.rotation.z = Math.cos(this.animPhase) * (this.isCrouching ? 0.04 : 0.1);
            this.hatGroup.rotation.z = -Math.cos(this.animPhase) * 0.12;

            if (this.onGround) {
                this.stepAccumulator += dt * horizSpeed;
                if (this.stepAccumulator >= 2.3) {
                    this.stepAccumulator = 0;
                    if (soundSys && !this.isCrouching) {
                        soundSys.playFleshlingStep(this.position, listenerPos, this.isSprinting);
                    }
                }
            }
        } else {
            this.leftFoot.position.z = -0.04;
            this.rightFoot.position.z = -0.04;
            this.leftArm.rotation.x = 0;
            this.rightArm.rotation.x = 0;
            this.bodyGroup.rotation.z = 0;
        }

        // Tremble & squeak if making microphone noise
        if (this.volume > 0.15) {
            this.headGroup.position.x = (Math.random() - 0.5) * 0.04 * this.volume;
            if (soundSys && this.volume > 0.32) {
                soundSys.playFleshlingSqueak(this.position, listenerPos, this.volume);
            }
        } else {
            this.headGroup.position.x = 0;
        }

        this.animateCosmetics(dt, horizSpeed);
    }

    destroy() {
        if (this.root) this.scene.remove(this.root);
        if (this.fpGroup && this.fpGroup.parent) {
            this.fpGroup.parent.remove(this.fpGroup);
        }
    }
}

/* ============================================================================
   3D SOUND RIPPLE MANAGER (Universal Synced Noise Rings!)
   ============================================================================ */
class SoundRippleManager {
    constructor(scene) {
        this.scene = scene;
        this.ripples = [];
    }

    spawnRipple(pos, intensity = 0.5, sourceId = '', label = 'NOISE', sourceRole = 'fleshling') {
        const maxRadius = 6 + intensity * 24;
        const ringGeo = new THREE.RingGeometry(0.68, 1.0, 28);
        let color = 0x4deeea;
        if (label === 'TREMOR') {
            color = 0xfbbf24;
        } else if (label === 'ROCKET') {
            color = 0xf97316;
        } else if (label === 'SNORE') {
            color = 0xc084fc;
        } else if (label === 'GRUMBLE' || label === 'SQUEAK') {
            color = 0xf59e0b;
        } else if (sourceRole === 'krator' || label === 'RAGE' || label === 'SQUISHED' || intensity > 0.65) {
            color = 0xef4444;
        } else if (intensity > 0.5) {
            color = 0xf59e0b;
        }
        const ringMat = new THREE.MeshBasicMaterial({
            color,
            side: THREE.DoubleSide,
            transparent: true,
            opacity: 0.92,
            depthTest: false // Visible through terrain universally!
        });
        const mesh = new THREE.Mesh(ringGeo, ringMat);
        mesh.rotation.x = -Math.PI * 0.5;
        mesh.position.set(pos.x, pos.y + 0.35, pos.z);
        mesh.renderOrder = 999;
        this.scene.add(mesh);

        this.ripples.push({
            mesh,
            origin: pos.clone(),
            intensity,
            maxRadius,
            age: 0,
            duration: 1.6 + intensity * 0.9,
            sourceId,
            label,
            sourceRole: sourceRole || 'fleshling'
        });
    }

    update(dt, clarity = 1.0, hiddenSourceId = null) {
        for (let i = this.ripples.length - 1; i >= 0; i--) {
            const r = this.ripples[i];
            r.age += dt;
            if (r.age >= r.duration) {
                this.scene.remove(r.mesh);
                r.mesh.geometry.dispose();
                r.mesh.material.dispose();
                this.ripples.splice(i, 1);
                continue;
            }
            const t = r.age / r.duration;
            const scale = 1.0 + t * r.maxRadius;
            r.mesh.scale.set(scale, scale, 1);
            // Hide Krator's own noise rings from himself; show all other rings at full clarity
            const hideSelf = !!(hiddenSourceId && r.sourceId === hiddenSourceId);
            r.mesh.material.opacity = hideSelf ? 0 : (1.0 - t) * 0.9 * clarity;
            r.mesh.visible = !hideSelf && clarity > 0.05;
        }
    }

    clear() {
        this.ripples.forEach(r => {
            this.scene.remove(r.mesh);
            if (r.mesh.geometry) r.mesh.geometry.dispose();
            if (r.mesh.material) r.mesh.material.dispose();
        });
        this.ripples = [];
    }
}

window.HAT_COLORS = HAT_COLORS;
window.BLING_CATALOG = BLING_CATALOG;
window.CosmeticsFactory = CosmeticsFactory;
window.KratorEntity = KratorEntity;
window.FleshlingEntity = FleshlingEntity;
window.SoundRippleManager = SoundRippleManager;
