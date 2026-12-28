/* ============================================================================
   SKINS.JS - Character Skin Framework (Krator & Fleshling outfits)
   ----------------------------------------------------------------------------
   Skins are registered with KVFCosmetics.registerSkin(role, def) from
   skins_fleshling.js and skins_krator.js. Each def has:
       { id, name, icon, desc, build(ctx) }
   build(ctx) decorates the live entity rig through a SkinContext so that
   every change (added meshes, material swaps, hidden parts) is fully
   reverted when the skin changes (preview window, re-apply on gloat, etc).

   Network encoding (piggy-backs on the existing per-player "bling" array):
       'K:skin:<id>'  Krator skin        'F:skin:<id>'  Fleshling skin
       'K:<blingId>'  Krator bling       'F:<blingId>'  Fleshling bling
       '<blingId>'    legacy bling (applies to both roles)
   ============================================================================ */

(function () {
    const BLING_IDS = ['sunglasses', 'flower', 'santaHat', 'mustache', 'bowtie', 'halo', 'cape', 'crowns'];
    const ROLE_PREFIX = { krator: 'K', fleshling: 'F' };

    const FLESHLING_LOADOUTS = [
        {
            id: 'invis',
            name: 'Invisiling',
            icon: '👻',
            powerName: '5s Invisibility',
            color: '#38bdf8',
            desc: 'Go invisible for 5 seconds, you still make noise! (5s Cooldown).'
        },
        {
            id: 'morph',
            name: 'Morphling',
            icon: '🎭',
            powerName: 'Prop Morph',
            color: '#a78bfa',
            desc: 'Morph into an object as long as you stay still, moving ends it.'
        },
        {
            id: 'rocket',
            name: 'Launchling',
            icon: '🚀',
            powerName: 'Rocket Launch',
            color: '#fb923c',
            desc: "Quickly launch away in the direction you're looking."
        },
        {
            id: 'litter',
            name: 'Litterling',
            icon: '🧱',
            powerName: 'Drop Cover',
            color: '#4ade80',
            desc: 'Drop up to 10 obstacles on the map per use (3s Cooldown).'
        }
    ];
    const LOADOUT_IDS = FLESHLING_LOADOUTS.map(l => l.id);

    function getLoadoutDef(id) {
        return FLESHLING_LOADOUTS.find(l => l.id === id) || FLESHLING_LOADOUTS[0];
    }

    function isValidLoadout(id) {
        return LOADOUT_IDS.includes(id);
    }

    // Small deterministic PRNG so procedural details (cracks, fur, dots) look identical on every client
    function mulberry32(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    /* ------------------------------------------------------------------------
       SkinContext: helper toolkit handed to every skin's build(ctx)
       ------------------------------------------------------------------------ */
    class SkinContext {
        constructor(ent, role) {
            this.ent = ent;
            this.role = role;
            this.THREE = THREE;
            this.parts = ent.parts || {};
            this.mats = ent.mats || {};
            this.nodes = [];      // top-level meshes/groups we attached to the rig
            this.reverts = [];    // undo functions (material swaps, hides, scales)
            this.animators = [];  // per-frame callbacks fn(t, dt, speedFactor, ent)
            this.materials = [];  // materials we created (disposed on revert)
            this.geometries = []; // fitted to this body only, so disposed with the outfit
            this.info = {};       // layout hints for bling (crownY, haloY, faceDZ, ...)
            this._hatNode = null;
        }

        // ---------- Team / Hat Color Helpers ----------
        // Returns a THREE.Color derived from the entity's selected hat/team color.
        // Options: { shade: 1.0 (multiply RGB), mix: 0xffffff (target hex), mixAmt: 0..1 }
        teamColor(o = {}) {
            const c = new THREE.Color(this.ent && this.ent.hatColor ? this.ent.hatColor : '#ef4444');
            if (o.mix !== undefined && o.mixAmt) {
                c.lerp(new THREE.Color(o.mix), o.mixAmt);
            }
            if (o.shade !== undefined && o.shade !== 1) {
                c.multiplyScalar(o.shade);
                c.r = Math.min(1, c.r);
                c.g = Math.min(1, c.g);
                c.b = Math.min(1, c.b);
            }
            return c;
        }
        teamHex(o = {}) {
            return this.teamColor(o).getHex();
        }
        teamCss(o = {}) {
            return '#' + this.teamColor(o).getHexString();
        }
        teamMat(o = {}) {
            return this.mat(this.teamHex(o), o);
        }
        teamMetal(o = {}) {
            return this.metal(this.teamHex(o), o);
        }
        teamGlow(ei = 1.2, o = {}) {
            return this.glow(this.teamHex(o), ei, o);
        }

        // ---------- Materials ----------
        mat(color, o = {}) {
            const m = new THREE.MeshStandardMaterial({
                color,
                roughness: o.rough !== undefined ? o.rough : 0.8,
                metalness: o.metal !== undefined ? o.metal : 0.05,
                flatShading: o.flat !== false,
                vertexColors: true,
                emissive: o.emissive !== undefined ? o.emissive : 0x000000,
                emissiveIntensity: o.ei !== undefined ? o.ei : 1.0,
                side: o.side !== undefined ? o.side : THREE.FrontSide,
                transparent: !!o.transparent,
                opacity: o.opacity !== undefined ? o.opacity : 1.0
            });
            this.materials.push(m);
            return m;
        }
        basic(color, o = {}) {
            const m = new THREE.MeshBasicMaterial({
                color,
                side: o.side !== undefined ? o.side : THREE.FrontSide,
                transparent: !!o.transparent,
                opacity: o.opacity !== undefined ? o.opacity : 1.0,
                depthWrite: o.depthWrite !== undefined ? o.depthWrite : true
            });
            this.materials.push(m);
            return m;
        }
        metal(color, o = {}) {
            // Three.js r128 without an envMap darkens high-metalness surfaces, so keep metalness moderate
            // with a subtle matching emissive lift so gold, steel, and bronze read brightly in-game.
            return this.mat(color, Object.assign({
                rough: 0.3,
                metal: 0.42,
                emissive: color,
                ei: 0.14
            }, o));
        }
        glow(color, ei = 1.2, o = {}) {
            return this.mat(color, Object.assign({ emissive: color, ei, rough: 0.4 }, o));
        }
        tex(w, h, drawFn, o = {}) {
            const c = document.createElement('canvas');
            c.width = w;
            c.height = h;
            const g = c.getContext('2d');
            if (g && drawFn) drawFn(g, w, h);
            const t = new THREE.CanvasTexture(c);
            t.needsUpdate = true;
            this.textures = this.textures || [];
            this.textures.push(t);
            const m = new THREE.MeshStandardMaterial({
                map: t,
                roughness: o.rough !== undefined ? o.rough : 0.75,
                metalness: o.metal !== undefined ? o.metal : 0.05,
                flatShading: o.flat !== false,
                vertexColors: true,
                emissive: o.emissive !== undefined ? o.emissive : 0x000000,
                emissiveMap: o.emissiveMap ? t : null,
                emissiveIntensity: o.ei !== undefined ? o.ei : 1.0,
                side: o.side !== undefined ? o.side : THREE.FrontSide,
                transparent: !!o.transparent,
                opacity: o.opacity !== undefined ? o.opacity : 1.0
            });
            this.materials.push(m);
            return m;
        }

        // ---------- Geometry -> Mesh helpers (not yet attached) ----------
        // Shapes come from KVFGeo's shared cache (chipped edges + facet tones), so they are not disposed per outfit
        _mesh(geo, m, o = {}) {
            const flatDecal = !!(m && (m.map || m.transparent));
            const mesh = new THREE.Mesh(KVFGeo.refine(geo, Object.assign(flatDecal ? { bevel: 0 } : {}, o)), m);
            mesh.castShadow = true;
            return mesh;
        }
        box(w, h, d, m) { return this._mesh(new THREE.BoxGeometry(w, h, d), m); }
        cyl(rt, rb, h, seg, m, open = false) { return this._mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 8, 1, open), m); }
        cone(r, h, seg, m) { return this._mesh(new THREE.ConeGeometry(r, h, seg || 8), m, { bevel: 0.035 }); } // light chip keeps points pointy
        ball(r, m, detail = 0) { return this._mesh(new THREE.DodecahedronGeometry(r, detail), m); }
        ico(r, m, detail = 0) { return this._mesh(new THREE.IcosahedronGeometry(r, detail), m); }
        octa(r, m) { return this._mesh(new THREE.OctahedronGeometry(r, 0), m); }
        tetra(r, m) { return this._mesh(new THREE.TetrahedronGeometry(r, 0), m); }
        sphere(r, m, ws = 10, hs = 8, phiStart = 0, phiLen = Math.PI * 2, thetaStart = 0, thetaLen = Math.PI) {
            return this._mesh(new THREE.SphereGeometry(r, ws, hs, phiStart, phiLen, thetaStart, thetaLen), m);
        }
        dome(r, m, seg = 10) { return this.sphere(r, m, seg, Math.max(4, Math.floor(seg / 2)), 0, Math.PI * 2, 0, Math.PI * 0.5); }
        torus(r, tube, m, rs = 6, ts = 16, arc = Math.PI * 2) { return this._mesh(new THREE.TorusGeometry(r, tube, rs, ts, arc), m); }
        loft(spine, seg, m, o = {}) { return this.shape(KVFGeo.once('loft' + JSON.stringify([spine, seg, o]), () => KVFGeo.loft(spine, seg, o)), m); }
        cloth(w, h, m, o = {}) { return this.shape(KVFGeo.once('cloth' + JSON.stringify([w, h, o]), () => KVFGeo.cloth(w, h, o)), m); }
        // Ready-made KVFGeo geometry (merged shapes etc.)
        shape(geometry, m) {
            const mesh = new THREE.Mesh(geometry, m);
            mesh.castShadow = true;
            return mesh;
        }
        // Many shapes, one mesh. parts: [geometry, [x,y,z], [rx,ry,rz], scale, tint]; key must be unique per shape
        fused(key, m, makeParts) { return this.shape(KVFGeo.once('skin|' + this.role + '|' + key, () => KVFGeo.merge(makeParts(KVFGeo))), m); }
        // Cloth, paint or cracks that follow the body. on: body part(s) to lie on; dir: -1 front, 1 back
        drape(parent, on, dir, path, m, o = {}) {
            const probe = KVFGeo.surface(parent, Array.isArray(on) ? on : [on], dir);
            const flatDecal = !!(m.map || m.transparent);
            const mesh = this.shape(KVFGeo.drape(probe, dir, path, Object.assign(flatDecal ? { flat: true, cols: 8, tone: 0 } : {}, o)), m);
            if (flatDecal) mesh.castShadow = false;
            this.geometries.push(mesh.geometry);
            parent.add(mesh);
            this.nodes.push(mesh);
            return mesh;
        }
        // Drifting sparks and auras: ignored when working out where accessories sit
        loose(obj) { obj.userData.loose = true; return obj; }
        group() { return new THREE.Group(); }

        // Set transform helper (returns obj). Scale may be a number or [x,y,z].
        at(obj, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = null) {
            obj.position.set(x, y, z);
            obj.rotation.set(rx, ry, rz);
            if (s !== null && s !== undefined) {
                if (Array.isArray(s)) obj.scale.set(s[0], s[1], s[2]);
                else obj.scale.setScalar(s);
            }
            return obj;
        }

        // Attach obj to a rig parent (tracked for removal). Same transform args as at().
        add(parent, obj, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = null) {
            this.at(obj, x, y, z, rx, ry, rz, s);
            if (parent) parent.add(obj);
            this.nodes.push(obj);
            return obj;
        }

        // Attach obj to one of YOUR OWN groups (already tracked via add()) - not tracked separately.
        put(parent, obj, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = null) {
            this.at(obj, x, y, z, rx, ry, rz, s);
            parent.add(obj);
            return obj;
        }

        // ---------- Revertable rig modifications ----------
        setMat(mesh, material) {
            if (!mesh) return;
            const prev = mesh.material;
            mesh.material = material;
            this.reverts.push(() => { mesh.material = prev; });
        }
        hide(obj) {
            if (!obj) return;
            const prev = obj.visible;
            obj.visible = false;
            this.reverts.push(() => { obj.visible = prev; });
        }
        scale(obj, x, y, z) {
            if (!obj) return;
            const prev = obj.scale.clone();
            obj.scale.set(x, y === undefined ? x : y, z === undefined ? x : z);
            this.reverts.push(() => { obj.scale.copy(prev); });
        }
        move(obj, x, y, z) {
            if (!obj) return;
            const prev = obj.position.clone();
            obj.position.set(x, y, z);
            this.reverts.push(() => { obj.position.copy(prev); });
        }
        recolor(material, hex, emissiveHex = null, ei = null) {
            if (!material) return;
            const prevC = material.color ? material.color.getHex() : null;
            const prevE = material.emissive ? material.emissive.getHex() : null;
            const prevEI = material.emissiveIntensity;
            if (material.color) material.color.setHex(hex);
            if (emissiveHex !== null && material.emissive) material.emissive.setHex(emissiveHex);
            if (ei !== null) material.emissiveIntensity = ei;
            this.reverts.push(() => {
                if (prevC !== null) material.color.setHex(prevC);
                if (prevE !== null) material.emissive.setHex(prevE);
                material.emissiveIntensity = prevEI;
            });
        }
        animate(fn) { if (typeof fn === 'function') this.animators.push(fn); }
        rng(seed) { return mulberry32(seed); }

        // ---------- Headwear ----------
        // Returns the parent node for skin headwear. Santa Hat bling hides this node.
        // Fleshling: the gnome hatGroup (default cone hidden automatically, wobbles while walking).
        // Krator: a dedicated group on the head.
        hat() {
            if (this._hatNode) return this._hatNode;
            if (this.role === 'fleshling') {
                this.hideDefaultHat();
                this._hatNode = this.ent.hatGroup;
            } else {
                const g = new THREE.Group();
                this.add(this.ent.headGroup, g);
                this._hatNode = g;
            }
            this.info.hatNode = this._hatNode;
            return this._hatNode;
        }
        hideDefaultHat() {
            if (this.role !== 'fleshling') return;
            this.hide(this.parts.hatBase);
            this.hide(this.parts.hatTip);
        }
        // Fleshling only: removes the whole hat (bald / no-hat skins)
        noHat() {
            if (this.role === 'fleshling') this.hide(this.ent.hatGroup);
        }

        dispose() {
            this.nodes.forEach(n => { if (n && n.parent) n.parent.remove(n); });
            for (let i = this.reverts.length - 1; i >= 0; i--) {
                try { this.reverts[i](); } catch (e) {}
            }
            this.geometries.forEach(g => { try { g.dispose(); } catch (e) {} });
            this.materials.forEach(m => { try { m.dispose(); } catch (e) {} });
            if (this.textures) {
                this.textures.forEach(t => { try { t.dispose(); } catch (e) {} });
                this.textures = [];
            }
            this.nodes = [];
            this.reverts = [];
            this.animators = [];
            this.materials = [];
        }
    }

    /* ------------------------------------------------------------------------
       Registry + encode/decode helpers
       ------------------------------------------------------------------------ */
    const SKINS = {
        krator: [{ id: 'default', name: 'Classic Krator', icon: '🗿', desc: 'The original angry stone giant.', build: null }],
        fleshling: [{ id: 'default', name: 'Classic Gnome', icon: '🧙', desc: 'Pointy hat, bushy beard, pure panic.', build: null }]
    };

    const BLING_CATALOG = (window.BLING_CATALOG && window.BLING_CATALOG.length)
        ? window.BLING_CATALOG
        : BLING_IDS.map(id => ({ id, icon: '✨', label: id }));

    /* ------------------------------------------------------------------------
       Void Shards Currency, Rarity Tiers & Mystery Realm Crate Progression
       36 unlockables (14 Fleshling skins + 14 Krator skins + 8 global Blings)
       100 Void Shards per Realm Crate (Guaranteed new cosmetic, zero dupes!)
       Total = 3,600 Void Shards (~3-4 four-hour sessions to unlock everything)
       ------------------------------------------------------------------------ */
    const CURRENCY_NAME = 'Void Shards';
    const CRATE_COST = 100;

    const RARITY_DEFS = {
        common:   { id: 'common',   label: 'COMMON',   stars: '★',   weight: 55, color: '#94a3b8', glow: 'rgba(148, 163, 184, 0.55)' },
        uncommon: { id: 'uncommon', label: 'UNCOMMON', stars: '★★',  weight: 32, color: '#4ade80', glow: 'rgba(74, 222, 128, 0.6)' },
        rare:     { id: 'rare',     label: 'RARE',     stars: '★★★', weight: 13, color: '#facc15', glow: 'rgba(250, 204, 21, 0.72)' }
    };

    const SKIN_RARITIES = {
        fleshling: {
            default: 'common',
            monk: 'common',
            elf: 'common',
            soldier: 'common',
            football: 'common',
            guard: 'common',
            pilot: 'uncommon',
            caesar: 'uncommon',
            mafia: 'uncommon',
            native: 'uncommon',
            clown: 'uncommon',
            wizard: 'rare',
            knight: 'rare',
            angel: 'rare',
            rook: 'rare'
        },
        krator: {
            default: 'common',
            sailor: 'common',
            football: 'common',
            santa: 'common',
            buffalo: 'common',
            devil: 'uncommon',
            demon_fist: 'uncommon',
            hazard: 'uncommon',
            clown: 'uncommon',
            rook: 'uncommon',
            lava: 'rare',
            dark_knight: 'rare',
            godzilla: 'rare',
            wendigo: 'rare',
            spartan: 'rare'
        }
    };

    const BLING_RARITIES = {
        flower: 'common',
        mustache: 'common',
        bowtie: 'common',
        sunglasses: 'common',
        santaHat: 'common',
        halo: 'uncommon',
        cape: 'uncommon',
        crowns: 'rare'
    };

    function shardIconSvg(size = 15, extraClass = '') {
        const s = Math.max(10, parseInt(size, 10) || 15);
        const cls = extraClass ? `shard-icon-svg ${extraClass}` : 'shard-icon-svg';
        return `<svg class="${cls}" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" aria-hidden="true">` +
            `<polygon points="12,1.5 19.5,10.5 12,22.5 4.5,10.5" fill="#9333ea" stroke="#e9d5ff" stroke-width="1.15" stroke-linejoin="round"/>` +
            `<polygon points="12,1.5 12,11.2 4.5,10.5" fill="#d8b4fe"/>` +
            `<polygon points="12,1.5 19.5,10.5 12,11.2" fill="#a855f7"/>` +
            `<polygon points="4.5,10.5 12,11.2 12,22.5" fill="#7e22ce"/>` +
            `<polygon points="19.5,10.5 12,22.5 12,11.2" fill="#581c87"/>` +
            `<polygon points="12,3.6 9.2,9.8 12,10.3" fill="#f5f3ff" opacity="0.72"/>` +
            `</svg>`;
    }

    function getSkinRarity(role, skinId) {
        const map = SKIN_RARITIES[role];
        const r = (map && map[skinId]) || 'common';
        return RARITY_DEFS[r] || RARITY_DEFS.common;
    }

    function getBlingRarity(blingId) {
        const r = BLING_RARITIES[blingId] || 'common';
        return RARITY_DEFS[r] || RARITY_DEFS.common;
    }

    function emptyUnlocks() {
        return {
            kratorSkins: ['default'],
            fleshlingSkins: ['default'],
            bling: []
        };
    }

    function normalizeUnlocks(raw) {
        const out = emptyUnlocks();
        if (!raw || typeof raw !== 'object') return out;
        if (Array.isArray(raw.kratorSkins)) {
            raw.kratorSkins.forEach(id => {
                if (typeof id === 'string' && isValidSkin('krator', id) && !out.kratorSkins.includes(id)) {
                    out.kratorSkins.push(id);
                }
            });
        }
        if (Array.isArray(raw.fleshlingSkins)) {
            raw.fleshlingSkins.forEach(id => {
                if (typeof id === 'string' && isValidSkin('fleshling', id) && !out.fleshlingSkins.includes(id)) {
                    out.fleshlingSkins.push(id);
                }
            });
        }
        if (Array.isArray(raw.bling)) {
            raw.bling.forEach(id => {
                if (typeof id === 'string' && BLING_IDS.includes(id) && !out.bling.includes(id)) {
                    out.bling.push(id);
                }
            });
        }
        return out;
    }

    function isSkinUnlocked(unlocks, role, skinId) {
        if (!skinId || skinId === 'default') return true;
        const u = normalizeUnlocks(unlocks);
        const key = role === 'krator' ? 'kratorSkins' : 'fleshlingSkins';
        return u[key].includes(skinId);
    }

    function isBlingUnlocked(unlocks, blingId) {
        if (!blingId) return false;
        const u = normalizeUnlocks(unlocks);
        return u.bling.includes(blingId);
    }

    function enforceUnlocksOnCosmetics(cosmetics, unlocks) {
        const c = normalizeCosmetics(cosmetics);
        const u = normalizeUnlocks(unlocks);
        if (!isSkinUnlocked(u, 'krator', c.krator.skin)) c.krator.skin = 'default';
        if (!isSkinUnlocked(u, 'fleshling', c.fleshling.skin)) c.fleshling.skin = 'default';
        c.krator.bling = c.krator.bling.filter(b => isBlingUnlocked(u, b));
        c.fleshling.bling = c.fleshling.bling.filter(b => isBlingUnlocked(u, b));
        return c;
    }

    // Build complete list of all 36 unlockable crate items (skins + blings)
    function getAllCrateItems() {
        const items = [];
        const blingCat = window.BLING_CATALOG || BLING_CATALOG || [];
        ['fleshling', 'krator'].forEach(role => {
            (SKINS[role] || []).forEach(skin => {
                if (!skin || skin.id === 'default') return;
                const rar = getSkinRarity(role, skin.id);
                items.push({
                    kind: 'skin',
                    role,
                    id: skin.id,
                    name: skin.name,
                    icon: skin.icon,
                    desc: skin.desc || '',
                    categoryLabel: role === 'krator' ? 'KRATOR / KOLOSS SKIN' : 'FLESHLING SKIN',
                    rarity: rar.id,
                    rarityDef: rar
                });
            });
        });
        BLING_IDS.forEach(bid => {
            const b = blingCat.find(x => x.id === bid) || { id: bid, icon: '✨', label: bid };
            const rar = getBlingRarity(bid);
            items.push({
                kind: 'bling',
                role: 'both',
                id: bid,
                name: b.label,
                icon: b.icon,
                desc: b.title || 'Equippable accessory for both Krator/Koloss & Fleshling!',
                categoryLabel: 'ALL-ROLES BLING',
                rarity: rar.id,
                rarityDef: rar
            });
        });
        return items;
    }

    function getLockedCrateItems(unlocks) {
        const u = normalizeUnlocks(unlocks);
        return getAllCrateItems().filter(item => {
            if (item.kind === 'skin') return !isSkinUnlocked(u, item.role, item.id);
            return !isBlingUnlocked(u, item.id);
        });
    }

    // Weighted roll across remaining locked items by rarity (Common 55% / Uncommon 32% / Rare 13%, renormalized to available tiers; zero duplicates!)
    function rollCrateItem(unlocks) {
        const locked = getLockedCrateItems(unlocks);
        if (!locked.length) return null;

        const buckets = {
            common: locked.filter(i => i.rarity === 'common'),
            uncommon: locked.filter(i => i.rarity === 'uncommon'),
            rare: locked.filter(i => i.rarity === 'rare')
        };
        const activeTiers = ['common', 'uncommon', 'rare'].filter(t => buckets[t].length > 0);
        const totalWeight = activeTiers.reduce((sum, t) => sum + RARITY_DEFS[t].weight, 0);
        let r = Math.random() * totalWeight;
        let chosenTier = activeTiers[activeTiers.length - 1];
        for (let i = 0; i < activeTiers.length; i++) {
            const t = activeTiers[i];
            r -= RARITY_DEFS[t].weight;
            if (r <= 0) {
                chosenTier = t;
                break;
            }
        }
        const pool = buckets[chosenTier];
        return pool[Math.floor(Math.random() * pool.length)];
    }

    function getUnlockProgress(unlocks) {
        const all = getAllCrateItems();
        const locked = getLockedCrateItems(unlocks);
        const total = all.length;
        const unlocked = total - locked.length;
        return {
            unlocked,
            total,
            remaining: locked.length,
            totalCost: total * CRATE_COST,
            remainingCost: locked.length * CRATE_COST
        };
    }

    function computeShardReward(opts = {}) {
        const role = opts.role === 'krator' ? 'krator' : 'fleshling';
        if (!opts.didWin) return { amount: 0, reason: '' };

        const hk = Math.max(0, parseInt(opts.humanKrators, 10) || 0);
        const ak = Math.max(0, parseInt(opts.aiKrators, 10) || 0);
        const hf = Math.max(0, parseInt(opts.humanFleshlings, 10) || 0);
        const af = Math.max(0, parseInt(opts.aiFleshlings, 10) || 0);
        const totalK = Math.max(1, hk + ak);
        const totalF = Math.max(1, hf + af);
        const duration = Math.max(60, parseInt(opts.roundDuration, 10) || 180);
        const survivors = Math.max(0, parseInt(opts.survivors, 10) || 0);

        if (role === 'krator') {
            // Hunting humans yields much more than hunting bots; splitting among multiple Koloss reduces each share.
            const preyScore = (hf * 14) + (af * 3.0);
            const hunterDivisor = Math.max(1, hk + ak * 0.55);
            const humanBonus = hf > 0 ? 10 : 1;
            const timeFactor = hf > 0
                ? Math.max(0.88, Math.min(1.12, 1.0 + (180 - duration) / 900))
                : 1.0;
            const amount = Math.max(4, Math.min(250, Math.round((humanBonus + (preyScore / hunterDivisor)) * timeFactor)));

            const parts = [];
            if (hf > 0) parts.push(`${hf} Human`);
            if (af > 0) parts.push(`${af} AI`);
            const splitTxt = totalK > 1 ? ` • ${totalK} Giants` : '';
            return {
                amount,
                reason: `Hunted ${parts.join(' + ') || '1'} Fleshling${totalF === 1 ? '' : 's'}${splitTxt}`
            };
        }

        // Fleshling survivor reward:
        // - Surviving Human Krator(s)/Koloss pays heavily; AI Krator pays very little (especially in big crowds).
        // - Fewer Fleshlings & longer match duration scale payout dramatically (solo long game vs Human Krator = huge jackpot!).
        const threatScore = (hk * 75) + (ak * 12);
        const decoyFactor = 1.0 + Math.max(0, hf - 1) * 0.32 + (af * 0.16);
        const timeFactor = Math.pow(duration / 180, 1.15);
        const soloBonus = (totalF === 1 && hk > 0) ? 1.35 : 1.0;
        const clutchBonus = (totalF >= 3 && survivors === 1 && hk > 0) ? 1.25 : 1.0;
        const aiEasyPenalty = (hk === 0 && totalF >= 3) ? 0.55 : 1.0;
        const amount = Math.max(2, Math.min(250, Math.round((threatScore / decoyFactor) * timeFactor * soloBonus * clutchBonus * aiEasyPenalty)));

        const mins = Math.floor(duration / 60);
        const secs = String(duration % 60).padStart(2, '0');
        const giantParts = [];
        if (hk > 0) giantParts.push(`${hk} Human`);
        if (ak > 0) giantParts.push(`${ak} AI`);
        const giantWord = totalK > 1 ? 'Koloss' : 'Krator';
        const tags = [];
        if (soloBonus > 1) tags.push('Solo Bonus');
        else if (clutchBonus > 1) tags.push('Lone Survivor');
        return {
            amount,
            reason: `Survived ${mins}:${secs} vs ${giantParts.join(' + ') || '1'} ${giantWord}${tags.length ? ' • ' + tags.join(', ') : ''}`
        };
    }

    function registerSkin(role, def) {
        if (!SKINS[role] || !def || !def.id) return;
        const idx = SKINS[role].findIndex(s => s.id === def.id);
        if (idx >= 0) SKINS[role][idx] = def;
        else SKINS[role].push(def);
    }

    function getSkin(role, id) {
        return (SKINS[role] || []).find(s => s.id === id) || null;
    }

    function isValidSkin(role, id) {
        return !!getSkin(role, id);
    }

    function emptyCosmetics() {
        return {
            krator: { skin: 'default', bling: [] },
            fleshling: { skin: 'default', bling: [], loadout: 'invis' }
        };
    }

    function normalizeCosmetics(raw) {
        const out = emptyCosmetics();
        if (!raw || typeof raw !== 'object') return out;
        ['krator', 'fleshling'].forEach(role => {
            const r = raw[role];
            if (!r || typeof r !== 'object') return;
            if (typeof r.skin === 'string' && isValidSkin(role, r.skin)) out[role].skin = r.skin;
            if (Array.isArray(r.bling)) {
                out[role].bling = r.bling.filter((b, i, arr) => BLING_IDS.includes(b) && arr.indexOf(b) === i);
            }
            if (role === 'fleshling' && typeof r.loadout === 'string' && isValidLoadout(r.loadout)) {
                out.fleshling.loadout = r.loadout;
            }
        });
        return out;
    }

    // { krator:{skin,bling}, fleshling:{skin,bling,loadout} } -> flat network list
    function encode(cos) {
        const c = normalizeCosmetics(cos);
        const list = [];
        ['krator', 'fleshling'].forEach(role => {
            const p = ROLE_PREFIX[role];
            if (c[role].skin && c[role].skin !== 'default') list.push(p + ':skin:' + c[role].skin);
            if (role === 'fleshling' && c.fleshling.loadout && c.fleshling.loadout !== 'invis') {
                list.push('F:loadout:' + c.fleshling.loadout);
            }
            c[role].bling.forEach(b => list.push(p + ':' + b));
        });
        return list;
    }

    // Flat list -> settings for one role (legacy plain bling applies to both roles)
    function decodeFor(list, role) {
        const p = ROLE_PREFIX[role] || 'F';
        const res = role === 'fleshling'
            ? { skin: 'default', bling: [], loadout: 'invis' }
            : { skin: 'default', bling: [] };
        if (!Array.isArray(list)) return res;
        list.forEach(raw => {
            const s = String(raw || '');
            if (BLING_IDS.includes(s)) {
                if (!res.bling.includes(s)) res.bling.push(s);
                return;
            }
            if (role === 'fleshling' && s.indexOf('F:loadout:') === 0) {
                const lid = s.slice(10);
                if (isValidLoadout(lid)) res.loadout = lid;
                return;
            }
            if (s.indexOf(p + ':skin:') === 0) {
                const id = s.slice(p.length + 6);
                if (isValidSkin(role, id)) res.skin = id;
                return;
            }
            if (s.indexOf(p + ':') === 0) {
                const id = s.slice(p.length + 1);
                if (BLING_IDS.includes(id) && !res.bling.includes(id)) res.bling.push(id);
            }
        });
        return res;
    }

    function getLoadoutFromList(list) {
        return decodeFor(list, 'fleshling').loadout || 'invis';
    }

    function decodeAll(list) {
        // Legacy plain bling lists (pre-customize) apply to both roles
        return {
            krator: decodeFor(list, 'krator'),
            fleshling: decodeFor(list, 'fleshling')
        };
    }

    // Validates and dedupes a flat network list (max one skin per role, one fleshling loadout)
    function sanitize(raw) {
        if (!Array.isArray(raw)) return [];
        const out = [];
        const skinSeen = { K: false, F: false };
        let loadoutSeen = false;
        for (let i = 0; i < raw.length && out.length < 40; i++) {
            const s = String(raw[i] || '').slice(0, 40);
            if (out.includes(s)) continue;
            if (BLING_IDS.includes(s)) { out.push(s); continue; }
            if (s.indexOf('F:loadout:') === 0) {
                const lid = s.slice(10);
                if (loadoutSeen || !isValidLoadout(lid) || lid === 'invis') continue;
                loadoutSeen = true;
                out.push(s);
                continue;
            }
            const m = /^([KF]):(?:skin:)?([A-Za-z0-9_]+)$/.exec(s);
            if (!m) continue;
            const pre = m[1];
            const role = pre === 'K' ? 'krator' : 'fleshling';
            if (s.indexOf(pre + ':skin:') === 0) {
                if (skinSeen[pre] || !isValidSkin(role, m[2]) || m[2] === 'default') continue;
                skinSeen[pre] = true;
                out.push(s);
            } else if (BLING_IDS.includes(m[2])) {
                out.push(s);
            }
        }
        return out;
    }

    // Builds the skin onto the entity, returns layout info for bling placement
    function applySkin(ent, role, skinId) {
        if (ent._skinCtx) {
            ent._skinCtx.dispose();
            ent._skinCtx = null;
        }
        const def = getSkin(role, skinId);
        if (!def || typeof def.build !== 'function') return {};
        const ctx = new SkinContext(ent, role);
        try {
            def.build(ctx);
        } catch (e) {
            console.warn('[Skins] Failed to build skin', role, skinId, e);
            ctx.dispose();
            return {};
        }
        ent._skinCtx = ctx;
        return ctx.info;
    }

    function clearSkin(ent) {
        if (ent && ent._skinCtx) {
            ent._skinCtx.dispose();
            ent._skinCtx = null;
        }
    }

    function animateSkin(ent, t, dt, speedFactor) {
        const ctx = ent && ent._skinCtx;
        if (!ctx || !ctx.animators.length) return;
        for (let i = 0; i < ctx.animators.length; i++) {
            try { ctx.animators[i](t, dt, speedFactor, ent); } catch (e) {}
        }
    }

    window.SkinContext = SkinContext;
    window.KVFCosmetics = {
        CURRENCY_NAME,
        CRATE_COST,
        RARITY_DEFS,
        SKIN_RARITIES,
        BLING_RARITIES,
        shardIconSvg,
        getSkinRarity,
        getBlingRarity,
        emptyUnlocks,
        normalizeUnlocks,
        isSkinUnlocked,
        isBlingUnlocked,
        enforceUnlocksOnCosmetics,
        getAllCrateItems,
        getLockedCrateItems,
        rollCrateItem,
        getUnlockProgress,
        computeShardReward,
        BLING_IDS,
        BLING_CATALOG,
        FLESHLING_LOADOUTS,
        LOADOUT_IDS,
        getLoadoutDef,
        isValidLoadout,
        getLoadoutFromList,
        SKINS,
        registerSkin,
        getSkin,
        isValidSkin,
        emptyCosmetics,
        normalizeCosmetics,
        encode,
        decodeFor,
        decodeAll,
        sanitize,
        applySkin,
        clearSkin,
        animateSkin,
        mulberry32
    };
})();
