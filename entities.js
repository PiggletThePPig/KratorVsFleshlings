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
        this._mats = {
            gold: new THREE.MeshStandardMaterial({ color: 0xfacc15, emissive: 0x854d0e, emissiveIntensity: 0.28, roughness: 0.25, metalness: 0.72, flatShading: true }),
            ruby: new THREE.MeshBasicMaterial({ color: 0xef4444 }),
            sapphire: new THREE.MeshBasicMaterial({ color: 0x38bdf8 }),
            emerald: new THREE.MeshBasicMaterial({ color: 0x4ade80 }),
            frameBlack: new THREE.MeshStandardMaterial({ color: 0x111118, roughness: 0.35, metalness: 0.4, flatShading: true }),
            lensDark: new THREE.MeshStandardMaterial({ color: 0x090d16, emissive: 0x1e293b, emissiveIntensity: 0.25, roughness: 0.1, metalness: 0.88, flatShading: true }),
            glintWhite: new THREE.MeshBasicMaterial({ color: 0xffffff }),
            stemGreen: new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.75, flatShading: true }),
            petalPink: new THREE.MeshStandardMaterial({ color: 0xf472b6, emissive: 0xbe185d, emissiveIntensity: 0.22, roughness: 0.55, flatShading: true }),
            pollenGold: new THREE.MeshStandardMaterial({ color: 0xfde047, emissive: 0xca8a04, emissiveIntensity: 0.3, roughness: 0.5, flatShading: true }),
            santaRed: new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.78, flatShading: true }),
            fluffWhite: new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.92, flatShading: true }),
            stacheBrown: new THREE.MeshStandardMaterial({ color: 0x3b2314, roughness: 0.85, flatShading: true }),
            bowtieRed: new THREE.MeshStandardMaterial({ color: 0xe11d48, roughness: 0.5, flatShading: true }),
            haloGlow: new THREE.MeshBasicMaterial({ color: 0xfde047 }),
            capeRed: new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.72, side: THREE.DoubleSide, flatShading: true })
        };
        return this._mats;
    },

    buildSantaHat(s = 1.0) {
        const m = this.getSharedMats();
        const g = new THREE.Group();

        const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.32 * s, 0.35 * s, 0.11 * s, 10), m.fluffWhite);
        brim.position.set(0, 0.04 * s, 0);
        brim.castShadow = true;
        g.add(brim);

        const cone = new THREE.Mesh(new THREE.ConeGeometry(0.29 * s, 0.50 * s, 9), m.santaRed);
        cone.position.set(0, 0.30 * s, 0.02 * s);
        cone.rotation.x = -0.14;
        cone.castShadow = true;
        g.add(cone);

        // Floppy drooping tip hanging off back-right so stacked crowns sit cleanly above!
        const flop = new THREE.Mesh(new THREE.ConeGeometry(0.13 * s, 0.32 * s, 7), m.santaRed);
        flop.position.set(0.14 * s, 0.48 * s, 0.14 * s);
        flop.rotation.set(-0.85, 0, -0.78);
        g.add(flop);

        const pom = new THREE.Mesh(new THREE.DodecahedronGeometry(0.11 * s, 0), m.fluffWhite);
        pom.position.set(0.25 * s, 0.42 * s, 0.25 * s);
        g.add(pom);

        return g;
    },

    buildCrownTower(count, s = 1.0, baseY = 0.6) {
        const clamped = Math.min(40, Math.max(0, parseInt(count, 10) || 0));
        if (clamped <= 0) return { root: null, tiers: [] };
        const m = this.getSharedMats();
        const root = new THREE.Group();
        root.position.set(0, baseY, 0);

        const bandGeo = new THREE.CylinderGeometry(0.24 * s, 0.20 * s, 0.15 * s, 8);
        const spikeGeo = new THREE.ConeGeometry(0.052 * s, 0.13 * s, 4);
        const gemGeo = new THREE.OctahedronGeometry(0.036 * s, 0);
        const gemMats = [m.ruby, m.sapphire, m.emerald];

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

            const band = new THREE.Mesh(bandGeo, m.gold);
            band.castShadow = i < 12;
            tier.add(band);

            for (let p = 0; p < 5; p++) {
                const ang = (p / 5) * Math.PI * 2;
                const sp = new THREE.Mesh(spikeGeo, m.gold);
                sp.position.set(Math.cos(ang) * 0.195 * s, 0.125 * s, Math.sin(ang) * 0.195 * s);
                tier.add(sp);
            }

            for (let j = 0; j < 3; j++) {
                const ang = (j / 3) * Math.PI * 2 + 0.3;
                const gem = new THREE.Mesh(gemGeo, gemMats[(i + j) % gemMats.length]);
                gem.position.set(Math.cos(ang) * 0.22 * s, 0.0, Math.sin(ang) * 0.22 * s);
                tier.add(gem);
            }

            parent.add(tier);
            tiers.push({ node: tier, baseRx, baseRz, idx: i });
            parent = tier;
        }

        return { root, tiers };
    },

    buildSunglasses(s = 1.0) {
        const m = this.getSharedMats();
        const g = new THREE.Group();

        const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.08 * s, 0.026 * s, 0.026 * s), m.frameBlack);
        bridge.position.set(0, 0.01 * s, -0.01 * s);
        g.add(bridge);

        [-1, 1].forEach(side => {
            const frame = new THREE.Mesh(new THREE.BoxGeometry(0.115 * s, 0.078 * s, 0.03 * s), m.frameBlack);
            frame.position.set(side * 0.092 * s, 0, 0);
            g.add(frame);

            const lens = new THREE.Mesh(new THREE.BoxGeometry(0.095 * s, 0.058 * s, 0.034 * s), m.lensDark);
            lens.position.set(side * 0.092 * s, 0, -0.002 * s);
            g.add(lens);

            const glint = new THREE.Mesh(new THREE.BoxGeometry(0.022 * s, 0.044 * s, 0.038 * s), m.glintWhite);
            glint.position.set(side * 0.092 * s - 0.02 * s, 0.004 * s, -0.003 * s);
            glint.rotation.z = -0.45;
            g.add(glint);

            const arm = new THREE.Mesh(new THREE.BoxGeometry(0.022 * s, 0.022 * s, 0.22 * s), m.frameBlack);
            arm.position.set(side * 0.145 * s, 0.015 * s, 0.105 * s);
            g.add(arm);
        });

        return g;
    },

    buildHandFlower(s = 1.0) {
        const m = this.getSharedMats();
        const g = new THREE.Group();

        const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.016 * s, 0.018 * s, 0.38 * s, 5), m.stemGreen);
        stem.position.set(0, 0.16 * s, 0);
        g.add(stem);

        [-1, 1].forEach(side => {
            const leaf = new THREE.Mesh(new THREE.BoxGeometry(0.09 * s, 0.022 * s, 0.045 * s), m.stemGreen);
            leaf.position.set(side * 0.045 * s, 0.14 * s + side * 0.03 * s, 0);
            leaf.rotation.z = side * 0.55;
            g.add(leaf);
        });

        const blossom = new THREE.Group();
        blossom.position.set(0, 0.36 * s, 0);
        blossom.rotation.x = -0.35;
        g.add(blossom);

        const center = new THREE.Mesh(new THREE.DodecahedronGeometry(0.055 * s, 0), m.pollenGold);
        blossom.add(center);

        const petalGeo = new THREE.DodecahedronGeometry(0.052 * s, 0);
        for (let i = 0; i < 6; i++) {
            const ang = (i / 6) * Math.PI * 2;
            const petal = new THREE.Mesh(petalGeo, m.petalPink);
            petal.scale.set(1.15, 0.5, 0.85);
            petal.position.set(Math.cos(ang) * 0.088 * s, 0, Math.sin(ang) * 0.088 * s);
            blossom.add(petal);
        }

        return g;
    },

    buildMustache(s = 1.0) {
        const m = this.getSharedMats();
        const g = new THREE.Group();

        [-1, 1].forEach(side => {
            const inner = new THREE.Mesh(new THREE.BoxGeometry(0.11 * s, 0.045 * s, 0.04 * s), m.stacheBrown);
            inner.position.set(side * 0.055 * s, 0, 0);
            inner.rotation.z = -side * 0.18;
            g.add(inner);

            const curl = new THREE.Mesh(new THREE.ConeGeometry(0.032 * s, 0.09 * s, 5), m.stacheBrown);
            curl.position.set(side * 0.125 * s, 0.015 * s, 0);
            curl.rotation.z = -side * 1.15;
            g.add(curl);
        });

        return g;
    },

    buildBowtie(s = 1.0) {
        const m = this.getSharedMats();
        const g = new THREE.Group();

        const knot = new THREE.Mesh(new THREE.BoxGeometry(0.05 * s, 0.05 * s, 0.045 * s), m.gold);
        g.add(knot);

        [-1, 1].forEach(side => {
            const wing = new THREE.Mesh(new THREE.ConeGeometry(0.068 * s, 0.12 * s, 4), m.bowtieRed);
            wing.position.set(side * 0.075 * s, 0, 0);
            wing.rotation.z = side * Math.PI * 0.5;
            wing.scale.set(1.0, 1.0, 0.42);
            g.add(wing);
        });

        return g;
    },

    buildHalo(s = 1.0) {
        const m = this.getSharedMats();
        const mesh = new THREE.Mesh(new THREE.TorusGeometry(0.24 * s, 0.03 * s, 6, 18), m.haloGlow);
        mesh.rotation.x = Math.PI * 0.5;
        return mesh;
    },

    buildCape(s = 1.0) {
        const m = this.getSharedMats();
        const pivot = new THREE.Group();

        const clasp = new THREE.Mesh(new THREE.BoxGeometry(0.36 * s, 0.06 * s, 0.06 * s), m.gold);
        clasp.position.set(0, 0, 0);
        pivot.add(clasp);

        const cloth = new THREE.Mesh(new THREE.BoxGeometry(0.46 * s, 0.56 * s, 0.03 * s), m.capeRed);
        cloth.position.set(0, -0.28 * s, 0.03 * s);
        cloth.castShadow = true;
        pivot.add(cloth);

        const trim = new THREE.Mesh(new THREE.BoxGeometry(0.48 * s, 0.05 * s, 0.035 * s), m.gold);
        trim.position.set(0, -0.55 * s, 0.03 * s);
        pivot.add(trim);

        return pivot;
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
        const faceDZ = info.faceDZ || 0;
        const faceDY = info.faceDY || 0;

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
                : (info.crownY !== undefined ? info.crownY : 1.08);
            const { root, tiers } = CosmeticsFactory.buildCrownTower(this.crownCount, 3.6, baseY);
            if (root) {
                this.headGroup.add(root);
                this.cosmeticNodes.push(root);
                this.crownTiers = tiers;
            }
        }

        if (has('sunglasses')) {
            const shades = CosmeticsFactory.buildSunglasses(4.8);
            shades.position.set(0, 0.08 + faceDY, -1.06 + faceDZ);
            this.headGroup.add(shades);
            this.cosmeticNodes.push(shades);
        }

        if (has('flower') && this.rightElbow) {
            const flower = CosmeticsFactory.buildHandFlower(4.2);
            flower.position.set(0.1, -2.35, -0.78);
            flower.rotation.set(0.32, 0.2, -0.15);
            this.rightElbow.add(flower);
            this.cosmeticNodes.push(flower);
        }

        if (has('mustache')) {
            const stache = CosmeticsFactory.buildMustache(4.8);
            stache.position.set(0, -0.22 + faceDY, -1.04 + faceDZ);
            this.headGroup.add(stache);
            this.cosmeticNodes.push(stache);
        }

        if (has('bowtie')) {
            const bow = CosmeticsFactory.buildBowtie(4.8);
            bow.position.set(0, 3.05, -1.42 + (info.chestDZ || 0));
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
            cape.position.set(0, 3.25, 1.72 + (info.backDZ || 0));
            cape.rotation.x = 0.28;
            this.torsoGroup.add(cape);
            this.cosmeticNodes.push(cape);
            this.capePivot = cape;
        }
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
            const targetAngle = 0.20 + speedFactor * 0.72 + Math.sin(t * (4.0 + speedFactor * 7.0)) * (0.05 + speedFactor * 0.14);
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

        const stoneDark = new THREE.MeshStandardMaterial({ color: darkCol, roughness: 0.92, metalness: 0.1, flatShading: true });
        const stoneMid = new THREE.MeshStandardMaterial({ color: midCol, roughness: 0.86, metalness: 0.08, flatShading: true });
        const stoneLight = new THREE.MeshStandardMaterial({ color: lightCol, roughness: 0.82, metalness: 0.08, flatShading: true });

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

        const pelvisMesh = new THREE.Mesh(new THREE.BoxGeometry(2.5, 1.2, 1.7), stoneDark);
        pelvisMesh.castShadow = true;
        this.pelvisGroup.add(pelvisMesh);
        this.parts.pelvis = pelvisMesh;

        // Torso Pivot (rotates forward when hunching in Grumble and horizontal in All-4s Gorilla Rage!)
        this.torsoGroup = new THREE.Group();
        this.torsoGroup.position.set(0, 0.5, 0);
        this.pelvisGroup.add(this.torsoGroup);

        // Lower abdomen + glowing core crack
        const bellyMesh = new THREE.Mesh(new THREE.CylinderGeometry(1.75, 1.35, 1.5, 7), stoneMid);
        bellyMesh.position.set(0, 0.75, 0);
        bellyMesh.castShadow = true;
        this.torsoGroup.add(bellyMesh);
        this.parts.belly = bellyMesh;

        // Massive Upper Chest
        const chestMesh = new THREE.Mesh(new THREE.DodecahedronGeometry(2.25, 0), stoneDark);
        chestMesh.scale.set(1.3, 1.05, 0.9);
        chestMesh.position.set(0, 2.2, 0);
        chestMesh.castShadow = true;
        this.torsoGroup.add(chestMesh);
        this.parts.chest = chestMesh;

        // Glowing Rune Core on Chest & Back Spikes
        const coreCrack = new THREE.Mesh(new THREE.OctahedronGeometry(1.1, 0), this.glowMat);
        coreCrack.scale.set(1.1, 1.35, 0.95);
        coreCrack.position.set(0, 2.0, -0.35);
        this.torsoGroup.add(coreCrack);
        this.parts.core = coreCrack;

        for (let i = 0; i < 3; i++) {
            const spike = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.6, 5), stoneLight);
            spike.position.set(0, 1.2 + i * 0.9, 1.55);
            spike.rotation.x = 1.15;
            this.torsoGroup.add(spike);
            this.parts.spikes.push(spike);
        }

        // Head Group (attached at top of chest)
        this.headGroup = new THREE.Group();
        this.headGroup.position.set(0, 3.85, -0.3);
        this.torsoGroup.add(this.headGroup);

        const cranium = new THREE.Mesh(new THREE.DodecahedronGeometry(1.15, 0), stoneMid);
        cranium.scale.set(1.05, 1.0, 1.1);
        cranium.castShadow = true;
        this.headGroup.add(cranium);
        this.parts.cranium = cranium;

        // Heavy Angry Stone Brow
        const brow = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.45, 1.1), stoneDark);
        brow.position.set(0, 0.35, -0.65);
        brow.rotation.x = 0.2;
        this.headGroup.add(brow);
        this.parts.brow = brow;

        // Glowing Eyes & Drooping Stone Eyelids
        this.eyelids = [];
        [-0.45, 0.45].forEach(ex => {
            const eye = new THREE.Mesh(new THREE.OctahedronGeometry(0.24, 0), this.glowMat);
            eye.position.set(ex, 0.08, -0.98);
            this.headGroup.add(eye);
            this.parts.eyes.push(eye);

            const lid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.36, 0.26), stoneDark);
            lid.position.set(ex, 0.28, -1.03);
            lid.scale.set(1, 0.15, 1);
            this.headGroup.add(lid);
            this.eyelids.push(lid);
        });

        // Articulated Stone Jaw (opens wide when speaking/roaring!)
        this.jawGroup = new THREE.Group();
        this.jawGroup.position.set(0, -0.35, -0.2);
        this.headGroup.add(this.jawGroup);

        const jawMesh = new THREE.Mesh(new THREE.BoxGeometry(1.45, 0.55, 1.25), stoneLight);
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
            const pauldron = new THREE.Mesh(new THREE.DodecahedronGeometry(1.1, 0), stoneLight);
            pauldron.position.set(side * 0.2, 0.2, 0);
            pauldron.castShadow = true;
            shoulderGroup.add(pauldron);
            this.parts.pauldrons.push(pauldron);

            const upperArm = new THREE.Mesh(new THREE.BoxGeometry(1.05, 2.1, 1.05), stoneMid);
            upperArm.position.set(side * 0.15, -1.1, 0);
            upperArm.castShadow = true;
            shoulderGroup.add(upperArm);
            this.parts.upperArms.push(upperArm);

            const elbowGroup = new THREE.Group();
            elbowGroup.position.set(side * 0.15, -2.1, 0);
            shoulderGroup.add(elbowGroup);

            // Massive Stone Forearm & Gorilla Knuckle Fist
            const forearm = new THREE.Mesh(new THREE.BoxGeometry(1.35, 2.3, 1.35), stoneDark);
            forearm.position.set(0, -1.1, 0);
            forearm.castShadow = true;
            elbowGroup.add(forearm);
            this.parts.forearms.push(forearm);

            const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(1.05, 0), stoneLight);
            fist.position.set(0, -2.3, -0.15);
            fist.castShadow = true;
            elbowGroup.add(fist);
            this.parts.fists.push(fist);

            // Glowing rune band on wrist
            const band = new THREE.Mesh(new THREE.BoxGeometry(1.42, 0.25, 1.42), this.glowMat);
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
            const thigh = new THREE.Mesh(new THREE.BoxGeometry(1.15, 1.6, 1.15), stoneMid);
            thigh.position.set(0, -0.8, 0);
            thigh.castShadow = true;
            hipGroup.add(thigh);
            this.parts.thighs.push(thigh);

            const kneeGroup = new THREE.Group();
            kneeGroup.position.set(0, -1.5, 0);
            hipGroup.add(kneeGroup);

            const calf = new THREE.Mesh(new THREE.BoxGeometry(1.25, 1.6, 1.35), stoneDark);
            calf.position.set(0, -0.8, 0);
            calf.castShadow = true;
            kneeGroup.add(calf);
            this.parts.calves.push(calf);

            return kneeGroup;
        };

        this.leftKnee = buildLeg(this.leftHip);
        this.rightKnee = buildLeg(this.rightHip);
    }

    // Create First-Person Stone Forearms attached to the camera so the Krator player feels the posture shift!
    createFirstPersonArms(camera) {
        this.fpGroup = new THREE.Group();
        camera.add(this.fpGroup);

        // Reuse the (possibly skinned) third-person forearm/fist materials so the first-person arms match the outfit
        const p = this.parts || {};
        const stoneDark = (p.forearms && p.forearms[1] && p.forearms[1].material)
            || new THREE.MeshStandardMaterial({ color: this.isKoloss ? 0x474540 : 0x3b3842, roughness: 0.9, metalness: 0.12, flatShading: true });
        const stoneLight = (p.fists && p.fists[1] && p.fists[1].material)
            || new THREE.MeshStandardMaterial({ color: this.isKoloss ? 0x827d73 : 0x716c7d, roughness: 0.8, metalness: 0.1, flatShading: true });

        const makeFpArm = (side) => {
            const g = new THREE.Group();
            g.position.set(side * 1.15, -0.95, -1.45);
            const arm = new THREE.Mesh(new THREE.BoxGeometry(0.52, 1.25, 0.55), stoneDark);
            arm.rotation.x = 0.95;
            g.add(arm);
            const fist = new THREE.Mesh(new THREE.DodecahedronGeometry(0.45, 0), stoneLight);
            fist.position.set(0, -0.35, -0.55);
            g.add(fist);
            const rune = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.14, 0.56), this.glowMat);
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
        const faceDZ = info.faceDZ || 0;
        const faceDY = info.faceDY || 0;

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
                : (info.crownY !== undefined ? info.crownY : 0.62);
            const { root, tiers } = CosmeticsFactory.buildCrownTower(this.crownCount, 0.92, baseY);
            if (root) {
                this.headGroup.add(root);
                this.cosmeticNodes.push(root);
                this.crownTiers = tiers;
            }
        }

        if (has('sunglasses')) {
            const shades = CosmeticsFactory.buildSunglasses(1.06);
            shades.position.set(0, 0.08 + faceDY, -0.26 + faceDZ);
            this.headGroup.add(shades);
            this.cosmeticNodes.push(shades);
        }

        if (has('flower') && this.rightArm) {
            const flower = CosmeticsFactory.buildHandFlower(0.95);
            flower.position.set(0.02, -0.14, -0.09);
            flower.rotation.set(0.35, 0.2, -0.15);
            this.rightArm.add(flower);
            this.cosmeticNodes.push(flower);
        }

        if (has('mustache')) {
            const stache = CosmeticsFactory.buildMustache(1.1);
            stache.position.set(0, -0.055 + faceDY, -0.265 + faceDZ);
            this.headGroup.add(stache);
            this.cosmeticNodes.push(stache);
        }

        if (has('bowtie')) {
            const bow = CosmeticsFactory.buildBowtie(1.05);
            bow.position.set(0, 0.56, -0.32 + (info.chestDZ || 0));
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
            cape.position.set(0, 0.64, 0.35 + (info.backDZ || 0));
            cape.rotation.x = 0.28;
            this.bodyGroup.add(cape);
            this.cosmeticNodes.push(cape);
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
            const targetAngle = 0.20 + speedFactor * 0.82 + Math.sin(t * (4.5 + speedFactor * 8.0)) * (0.06 + speedFactor * 0.16);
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

        const tunicMat = new THREE.MeshStandardMaterial({ color: 0x3b4d3b, roughness: 0.9, flatShading: true });
        const skinMat = new THREE.MeshStandardMaterial({ color: 0xf4c29f, roughness: 0.75, flatShading: true });
        const beardMat = new THREE.MeshStandardMaterial({ color: 0xf5f3eb, roughness: 0.85, flatShading: true });
        const bootMat = new THREE.MeshStandardMaterial({ color: 0x2b1e16, roughness: 0.9, flatShading: true });
        const eyeWhiteMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
        const pupilMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
        this.hatMat = new THREE.MeshStandardMaterial({ color: this.hatColor, roughness: 0.65, flatShading: true });

        // Rig references used by the skin system (skins.js)
        this.mats = { tunic: tunicMat, skin: skinMat, beard: beardMat, boot: bootMat, eyeWhite: eyeWhiteMat, pupil: pupilMat, hat: this.hatMat };
        this.parts = { eyeWhites: [], pupils: [] };

        // Stubby Boots
        this.leftFoot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.32), bootMat);
        this.leftFoot.position.set(-0.15, 0.09, -0.04);
        this.root.add(this.leftFoot);

        this.rightFoot = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.18, 0.32), bootMat);
        this.rightFoot.position.set(0.15, 0.09, -0.04);
        this.root.add(this.rightFoot);

        // Plump Gnome Tunic Belly
        const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.36, 0.52, 7), tunicMat);
        torso.position.set(0, 0.42, 0);
        torso.castShadow = true;
        this.bodyGroup.add(torso);
        this.parts.torso = torso;

        // Head Group
        this.headGroup = new THREE.Group();
        this.headGroup.position.set(0, 0.78, 0);
        this.bodyGroup.add(this.headGroup);

        const head = new THREE.Mesh(new THREE.DodecahedronGeometry(0.26, 0), skinMat);
        head.castShadow = true;
        this.headGroup.add(head);
        this.parts.head = head;

        // Funny Bulbous Gnome Nose
        const nose = new THREE.Mesh(new THREE.DodecahedronGeometry(0.09, 0), skinMat);
        nose.position.set(0, 0.0, -0.26);
        this.headGroup.add(nose);
        this.parts.nose = nose;

        // Bushy White Gnome Beard
        const beard = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.38, 6), beardMat);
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

        const hatBase = new THREE.Mesh(new THREE.ConeGeometry(0.31, 0.62, 7), this.hatMat);
        hatBase.position.set(0, 0.28, 0);
        hatBase.castShadow = true;
        this.hatGroup.add(hatBase);
        this.parts.hatBase = hatBase;

        // Crooked hat tip for extra gnome personality
        const hatTip = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.35, 6), this.hatMat);
        hatTip.position.set(0, 0.64, 0.08);
        hatTip.rotation.x = -0.38;
        this.hatGroup.add(hatTip);
        this.parts.hatTip = hatTip;

        // Stubby Arms
        this.leftArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.14), tunicMat);
        this.leftArm.position.set(-0.34, 0.45, 0);
        this.bodyGroup.add(this.leftArm);

        this.rightArm = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.34, 0.14), tunicMat);
        this.rightArm.position.set(0.34, 0.45, 0);
        this.bodyGroup.add(this.rightArm);
        this.parts.leftArm = this.leftArm;
        this.parts.rightArm = this.rightArm;
        this.parts.leftFoot = this.leftFoot;
        this.parts.rightFoot = this.rightFoot;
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
