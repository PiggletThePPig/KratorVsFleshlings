/* ============================================================================
   SKINS_FLESHLING.JS - 14 Custom Fleshling (Gnome) Skins (Team-Color Reactive!)
   ----------------------------------------------------------------------------
   Every skin applies the player's selected Hat / Team Color to its primary
   outfit color while preserving iconic trims, props, and details.
   ============================================================================ */
(function () {
    const reg = (def) => window.KVFCosmetics.registerSkin('fleshling', def);

    // Helper: 3D block letter 'F' built in the XY plane facing +Z (rotate +/-PI/2 around Y for helmet sides)
    function buildLetterF(ctx, mat, s = 1.0) {
        const g = ctx.group();
        ctx.put(g, ctx.box(0.032 * s, 0.145 * s, 0.024 * s, mat), -0.035 * s, 0, 0);
        ctx.put(g, ctx.box(0.095 * s, 0.032 * s, 0.024 * s, mat), 0.005 * s, 0.056 * s, 0);
        ctx.put(g, ctx.box(0.075 * s, 0.028 * s, 0.024 * s, mat), -0.004 * s, 0.002 * s, 0);
        return g;
    }

    // ------------------------------------------------------------------
    // 1. BRITISH GUARD - team-colored coat, big tall bearskin hat
    // ------------------------------------------------------------------
    reg({
        id: 'guard', name: 'British Guard', icon: '💂', desc: 'Royal guard coat and a towering bearskin. Will not smile.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const coat = ctx.teamMat({ shade: 0.88, rough: 0.68 });
            const gold = ctx.metal(0xfacc15, { rough: 0.28 });
            const white = ctx.mat(0xf8fafc, { rough: 0.65 });
            const black = ctx.mat(0x111318, { rough: 0.5 });
            const fur = ctx.mat(0x0c0c10, { rough: 0.96 });

            ctx.setMat(p.torso, coat);
            ctx.setMat(p.leftArm, coat);
            ctx.setMat(p.rightArm, coat);
            ctx.setMat(p.leftFoot, black);
            ctx.setMat(p.rightFoot, black);

            // White belt + brass buckle + white cross-sash + collar
            ctx.add(e.bodyGroup, ctx.cyl(0.335, 0.348, 0.065, 10, white), 0, 0.3, 0);
            ctx.add(e.bodyGroup, ctx.box(0.09, 0.075, 0.035, gold), 0, 0.3, -0.348);
            ctx.add(e.bodyGroup, ctx.cyl(0.255, 0.275, 0.065, 10, black), 0, 0.66, 0);
            ctx.add(e.bodyGroup, ctx.box(0.055, 0.44, 0.04, white), 0, 0.47, -0.30, 0.14, 0, 0.56);
            for (let i = 0; i < 4; i++) {
                ctx.add(e.bodyGroup, ctx.box(0.042, 0.042, 0.03, gold), 0, 0.38 + i * 0.075, -0.32 + i * 0.013);
            }
            [-1, 1].forEach(s => {
                ctx.add(e.bodyGroup, ctx.box(0.18, 0.048, 0.16, gold), s * 0.31, 0.64, 0);
                const arm = s < 0 ? p.leftArm : p.rightArm;
                ctx.add(arm, ctx.box(0.155, 0.085, 0.155, white), 0, -0.18, 0);
                ctx.add(arm, ctx.box(0.158, 0.028, 0.158, gold), 0, -0.13, 0);
            });

            // Tall fluffy bearskin hat + matching plume
            const hat = ctx.hat();
            ctx.add(hat, ctx.cyl(0.27, 0.3, 0.78, 10, fur), 0, 0.33, 0.01);
            ctx.add(hat, ctx.ball(0.28, fur), 0, 0.72, 0.01, 0, 0, 0, [1, 0.58, 1]);
            const r = ctx.rng(7);
            for (let i = 0; i < 14; i++) {
                const a = r() * Math.PI * 2, y = 0.04 + r() * 0.68;
                ctx.add(hat, ctx.ball(0.065, fur), Math.cos(a) * 0.28, y, Math.sin(a) * 0.28);
            }
            ctx.add(e.headGroup, ctx.torus(0.255, 0.016, gold, 5, 16, Math.PI), 0, 0.1, -0.02, 0, Math.PI / 2, Math.PI);
            ctx.add(hat, ctx.cone(0.058, 0.32, 6, coat), 0.28, 0.5, 0.0, 0, 0, -0.14);

            ctx.info.crownY = 1.05;
            ctx.info.haloY = 1.18;
        }
    });

    // ------------------------------------------------------------------
    // 2. WIZARD - team-colored wizard robe & hat + animated sparkle aura
    // ------------------------------------------------------------------
    reg({
        id: 'wizard', name: 'Wizard', icon: '🧙‍♂️', desc: 'Starry arcane robes, pointed wizard hat, and a twinkling sparkle aura.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const robe = ctx.teamMat({ shade: 0.72, rough: 0.78 });
            const robeTrim = ctx.teamMat({ shade: 0.96, rough: 0.7 });
            const gold = ctx.metal(0xfacc15, { rough: 0.25 });
            const starGlow = ctx.glow(0xfef08a, 1.4);
            const sparkTeam = ctx.teamGlow(1.55, { mix: 0xffffff, mixAmt: 0.32 });
            const sparkCyan = ctx.glow(0x67e8f9, 1.4);
            const wood = ctx.mat(0x5c3820, { rough: 0.88 });
            const silver = ctx.mat(0xe5e7eb, { rough: 0.82 });

            ctx.setMat(p.torso, robe);
            ctx.setMat(p.leftArm, robe);
            ctx.setMat(p.rightArm, robe);
            ctx.setMat(p.leftFoot, robeTrim);
            ctx.setMat(p.rightFoot, robeTrim);
            ctx.setMat(p.beard, silver);
            ctx.scale(p.beard, 1.12, 1.38, 1.12);
            ctx.move(p.beard, 0, -0.24, -0.15);

            // Flowing skirt hem with gold trim + rope sash + mystical collar
            ctx.add(e.bodyGroup, ctx.cyl(0.35, 0.42, 0.14, 9, robe), 0, 0.17, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.415, 0.428, 0.04, 9, gold), 0, 0.11, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.325, 0.34, 0.055, 9, gold), 0, 0.34, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.28, 0.34, 0.09, 8, robeTrim), 0, 0.65, 0);
            [[-0.14, 0.48, -0.28], [0.15, 0.43, -0.29], [0.02, 0.24, -0.36]].forEach(pt => {
                ctx.add(e.bodyGroup, ctx.octa(0.038, starGlow), pt[0], pt[1], pt[2]);
            });
            // Wizard staff strapped diagonally on back with team-colored glowing orb
            const staff = ctx.add(e.bodyGroup, ctx.group(), -0.34, 0.48, 0.18, 0.18, 0, 0.32);
            ctx.put(staff, ctx.cyl(0.024, 0.028, 1.1, 6, wood), 0, 0.15, 0);
            ctx.put(staff, ctx.torus(0.075, 0.018, gold, 5, 10), 0, 0.74, 0);
            const orb = ctx.put(staff, ctx.octa(0.068, sparkTeam), 0, 0.74, 0);

            // Wide-brimmed bent wizard hat with gold band & stars
            const hat = ctx.hat();
            ctx.add(hat, ctx.cyl(0.46, 0.48, 0.036, 12, robe), 0, 0.03, 0);
            ctx.add(hat, ctx.cyl(0.29, 0.31, 0.06, 10, gold), 0, 0.07, 0);
            ctx.add(hat, ctx.cone(0.29, 0.62, 9, robe), 0, 0.38, 0.01, -0.08, 0, 0);
            ctx.add(hat, ctx.cone(0.14, 0.38, 7, robe), 0.06, 0.72, 0.12, -0.68, 0, -0.35);
            ctx.add(hat, ctx.octa(0.045, starGlow), -0.14, 0.32, -0.22);
            ctx.add(hat, ctx.octa(0.04, starGlow), 0.15, 0.44, -0.17);
            ctx.add(hat, ctx.octa(0.038, starGlow), 0.02, 0.56, -0.14);

            // Animated magical sparkle aura orbiting the gnome!
            const auraGroup = ctx.add(e.bodyGroup, ctx.group(), 0, 0.55, 0);
            const sparkles = [];
            const sparkMats = [starGlow, sparkTeam, sparkCyan];
            for (let i = 0; i < 10; i++) {
                const ang = (i / 10) * Math.PI * 2;
                const rad = 0.48 + (i % 3) * 0.09;
                const y0 = -0.3 + (i % 5) * 0.22;
                const sp = ctx.put(auraGroup, ctx.octa(0.036 + (i % 2) * 0.014, sparkMats[i % 3]),
                    Math.cos(ang) * rad, y0, Math.sin(ang) * rad);
                sparkles.push({ m: sp, ang, rad, y0, spd: 1.3 + (i % 3) * 0.45, ph: i * 1.1 });
            }
            ctx.animate((t) => {
                orb.rotation.y = t * 2.5;
                orb.rotation.x = t * 1.4;
                for (let i = 0; i < sparkles.length; i++) {
                    const s = sparkles[i];
                    const a = s.ang + t * s.spd;
                    s.m.position.set(
                        Math.cos(a) * s.rad,
                        s.y0 + Math.sin(t * 3.0 + s.ph) * 0.14,
                        Math.sin(a) * s.rad
                    );
                    s.m.rotation.y = t * 4 + s.ph;
                    const pulse = 0.65 + 0.55 * Math.sin(t * 5.2 + s.ph);
                    s.m.scale.setScalar(pulse);
                }
            });

            ctx.info.crownY = 0.85;
            ctx.info.haloY = 1.05;
        }
    });

    // ------------------------------------------------------------------
    // 3. KNIGHT - shining armor tinted in team color + matching plume & shield
    // ------------------------------------------------------------------
    reg({
        id: 'knight', name: 'Knight', icon: '🛡️', desc: 'Shining enameled steel plate, plumed greathelm, and heraldic buckler.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const armor = ctx.teamMetal({ mix: 0xe2e8f0, mixAmt: 0.34, rough: 0.24, metal: 0.44, ei: 0.16 });
            const armorDark = ctx.teamMetal({ shade: 0.52, mix: 0x64748b, mixAmt: 0.3, rough: 0.35, metal: 0.44, ei: 0.08 });
            const plumeMat = ctx.teamMat({ shade: 0.94, rough: 0.68 });
            const gold = ctx.metal(0xfacc15, { rough: 0.25 });
            const slit = ctx.basic(0x0b0f17);

            ctx.setMat(p.torso, armor);
            ctx.setMat(p.leftArm, armorDark);
            ctx.setMat(p.rightArm, armorDark);
            ctx.setMat(p.leftFoot, armor);
            ctx.setMat(p.rightFoot, armor);
            ctx.hide(p.beard);

            ctx.add(e.bodyGroup, ctx.box(0.5, 0.34, 0.16, armor), 0, 0.5, -0.25);
            ctx.add(e.bodyGroup, ctx.box(0.06, 0.36, 0.06, gold), 0, 0.5, -0.32);
            ctx.add(e.bodyGroup, ctx.box(0.32, 0.055, 0.06, gold), 0, 0.54, -0.32);
            ctx.add(e.bodyGroup, ctx.cyl(0.34, 0.36, 0.07, 10, armorDark), 0, 0.28, 0);
            ctx.add(e.bodyGroup, ctx.box(0.09, 0.08, 0.04, gold), 0, 0.28, -0.355);
            [-1, 1].forEach(s => {
                ctx.add(e.bodyGroup, ctx.ball(0.14, armor), s * 0.34, 0.58, 0, 0, 0, 0, [1.1, 0.85, 1.05]);
                const arm = s < 0 ? p.leftArm : p.rightArm;
                ctx.add(arm, ctx.box(0.16, 0.12, 0.16, armor), 0, -0.14, 0);
            });
            const shield = ctx.add(p.leftArm, ctx.group(), -0.1, -0.02, -0.04, 0, Math.PI / 2, 0);
            ctx.put(shield, ctx.box(0.28, 0.34, 0.04, armor), 0, 0, 0);
            ctx.put(shield, ctx.box(0.05, 0.3, 0.05, gold), 0, 0, 0.008);
            ctx.put(shield, ctx.box(0.24, 0.05, 0.05, gold), 0, 0.04, 0.008);

            const hat = ctx.hat();
            ctx.add(hat, ctx.cyl(0.30, 0.32, 0.44, 10, armor), 0, -0.04, 0);
            ctx.add(hat, ctx.dome(0.30, armor, 10), 0, 0.17, 0);
            ctx.add(hat, ctx.box(0.42, 0.22, 0.16, armor), 0, -0.07, -0.26);
            ctx.add(hat, ctx.box(0.34, 0.05, 0.04, slit), 0, -0.04, -0.335);
            ctx.add(hat, ctx.box(0.44, 0.03, 0.18, gold), 0, 0.04, -0.26);
            for (let i = 0; i < 4; i++) {
                ctx.add(hat, ctx.ball(0.095 - i * 0.012, plumeMat), 0, 0.49 - i * 0.05, -0.02 + i * 0.11, 0, 0, 0, [0.55, 1.0, 1.25]);
            }

            ctx.info.faceDZ = -0.11;
            ctx.info.crownY = 0.65;
            ctx.info.haloY = 0.88;
        }
    });

    // ------------------------------------------------------------------
    // 4. CHRISTMAS ELF - team-colored elf outfit with holiday trim & puffy pom-poms
    // ------------------------------------------------------------------
    reg({
        id: 'elf', name: 'Christmas Elf', icon: '🧝', desc: 'Festive holiday outfit with puffy pom-poms on the hat and curled shoes.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const main = ctx.teamMat({ shade: 0.86, rough: 0.72 });
            // Pick a festive contrasting secondary color (emerald if team color is reddish, else crimson)
            const tc = ctx.teamColor();
            const isReddish = tc.r > 0.72 && tc.g < 0.45 && tc.b < 0.45;
            const trim = ctx.mat(isReddish ? 0x16803c : 0xdc2626, { rough: 0.72 });
            const white = ctx.mat(0xf8fafc, { rough: 0.94 });
            const black = ctx.mat(0x18181b, { rough: 0.6 });
            const gold = ctx.metal(0xfacc15, { rough: 0.28 });

            ctx.setMat(p.torso, main);
            ctx.setMat(p.leftArm, main);
            ctx.setMat(p.rightArm, main);
            ctx.setMat(p.leftFoot, main);
            ctx.setMat(p.rightFoot, main);

            for (let i = 0; i < 8; i++) {
                const a = (i / 8) * Math.PI * 2;
                ctx.add(e.bodyGroup, ctx.cone(0.085, 0.16, 4, trim), Math.cos(a) * 0.25, 0.63, Math.sin(a) * 0.25, Math.PI, -a, 0);
            }
            ctx.add(e.bodyGroup, ctx.cyl(0.335, 0.35, 0.07, 10, black), 0, 0.3, 0);
            ctx.add(e.bodyGroup, ctx.box(0.11, 0.095, 0.04, gold), 0, 0.3, -0.35);
            [p.leftArm, p.rightArm].forEach(arm => {
                ctx.add(arm, ctx.box(0.155, 0.055, 0.155, white), 0, -0.15, 0);
                ctx.add(arm, ctx.box(0.15, 0.05, 0.15, trim), 0, 0.02, 0);
            });
            [p.leftFoot, p.rightFoot].forEach(foot => {
                ctx.add(foot, ctx.cone(0.08, 0.2, 6, trim), 0, 0.05, -0.2, -0.85, 0, 0);
                ctx.add(foot, ctx.ball(0.068, white), 0, 0.13, -0.28);
            });
            [-1, 1].forEach(s => {
                ctx.add(e.headGroup, ctx.cone(0.065, 0.22, 5, ctx.mats.skin), s * 0.31, 0.04, 0.02, 0, 0, s * -1.35);
            });

            const hat = ctx.hat();
            ctx.add(hat, ctx.cyl(0.32, 0.34, 0.09, 10, white), 0, 0.03, 0);
            ctx.add(hat, ctx.cone(0.29, 0.56, 8, main), 0, 0.33, 0.02, -0.12, 0, 0);
            ctx.add(hat, ctx.cyl(0.20, 0.24, 0.12, 8, trim), 0, 0.22, 0.01, -0.12, 0, 0);
            ctx.add(hat, ctx.cone(0.13, 0.32, 7, main), 0.13, 0.56, 0.12, -0.7, 0, -0.75);
            ctx.add(hat, ctx.ball(0.115, white), 0.25, 0.53, 0.21);

            ctx.info.crownY = 0.76;
            ctx.info.haloY = 0.96;
        }
    });

    // ------------------------------------------------------------------
    // 5. MONK - team-colored robes, sandals, bald
    // ------------------------------------------------------------------
    reg({
        id: 'monk', name: 'Monk', icon: '🧘', desc: 'Serene monastic robes, open sandals, and a gleaming bald dome.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const robe = ctx.teamMat({ mix: 0xf4f1ea, mixAmt: 0.18, rough: 0.82 });
            const cowl = ctx.teamMat({ mix: 0xf4f1ea, mixAmt: 0.42, rough: 0.85 });
            const rope = ctx.mat(0x9a6b3e, { rough: 0.92 });
            const beadWood = ctx.mat(0x7c4a24, { rough: 0.72 });
            const leather = ctx.mat(0x6b4423, { rough: 0.85 });

            ctx.setMat(p.torso, robe);
            ctx.setMat(p.leftArm, robe);
            ctx.setMat(p.rightArm, robe);
            ctx.setMat(p.leftFoot, leather);
            ctx.setMat(p.rightFoot, leather);
            ctx.hide(p.beard);
            ctx.noHat();

            ctx.hide(p.head);
            ctx.add(e.headGroup, ctx.sphere(0.265, ctx.mats.skin, 14, 10), 0, 0.02, 0);
            p.eyeWhites.forEach(ew => ctx.move(ew, ew.position.x, 0.08, -0.24));
            p.pupils.forEach(pu => ctx.move(pu, pu.position.x, 0.08, -0.255));
            ctx.move(p.nose, 0, -0.01, -0.285);
            [-0.1, 0.1].forEach(ex => {
                ctx.add(e.headGroup, ctx.box(0.085, 0.022, 0.03, rope), ex, 0.145, -0.248, 0, 0, ex < 0 ? 0.12 : -0.12);
            });

            ctx.add(e.bodyGroup, ctx.cyl(0.35, 0.38, 0.11, 10, robe), 0, 0.22, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.28, 0.35, 0.12, 10, cowl), 0, 0.63, 0);
            ctx.add(e.bodyGroup, ctx.torus(0.335, 0.028, rope, 6, 14), 0, 0.35, 0, Math.PI / 2, 0, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.02, 0.024, 0.2, 5, rope), 0.12, 0.24, -0.32, 0.08, 0, -0.1);
            for (let i = 0; i < 10; i++) {
                const a = (i / 10) * Math.PI * 2;
                ctx.add(e.bodyGroup, ctx.ball(0.034, beadWood), Math.cos(a) * 0.25, 0.67, Math.sin(a) * 0.25);
            }
            [p.leftArm, p.rightArm].forEach(arm => {
                ctx.add(arm, ctx.box(0.11, 0.075, 0.11, ctx.mats.skin), 0, -0.19, 0);
            });

            [p.leftFoot, p.rightFoot].forEach(foot => {
                ctx.scale(foot, 1.05, 0.34, 1.25);
                ctx.add(foot, ctx.box(0.18, 0.34, 0.28, ctx.mats.skin), 0, 0.22, -0.02);
                ctx.add(foot, ctx.box(0.22, 0.12, 0.06, leather), 0, 0.38, -0.08);
                ctx.add(foot, ctx.box(0.22, 0.12, 0.06, leather), 0, 0.38, 0.05);
            });

            ctx.info.crownY = 0.32;
            ctx.info.haloY = 0.56;
            ctx.info.santaY = 0.22;
        }
    });

    // ------------------------------------------------------------------
    // 6. ANGEL - luminous team-colored outfit with gold lining, wings & hat halo
    // ------------------------------------------------------------------
    reg({
        id: 'angel', name: 'Angel', icon: '👼', desc: 'Luminous tunic with golden lining, fluttering white wings, and a halo on the hat.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const robe = ctx.teamMat({
                mix: 0xffffff, mixAmt: 0.22, rough: 0.52,
                emissive: ctx.teamHex({ mix: 0xffffff, mixAmt: 0.25 }), ei: 0.16
            });
            const wingWhite = ctx.mat(0xfcfdff, { rough: 0.55, emissive: 0xe2e8f0, ei: 0.14 });
            const gold = ctx.metal(0xfacc15, { rough: 0.22, ei: 0.25 });
            const haloGlow = ctx.glow(0xfacc15, 1.65);

            ctx.setMat(p.torso, robe);
            ctx.setMat(p.leftArm, robe);
            ctx.setMat(p.rightArm, robe);
            ctx.setMat(p.leftFoot, gold);
            ctx.setMat(p.rightFoot, gold);

            ctx.add(e.bodyGroup, ctx.cyl(0.355, 0.38, 0.055, 10, gold), 0, 0.17, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.275, 0.29, 0.05, 10, gold), 0, 0.66, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.32, 0.335, 0.048, 10, gold), 0, 0.38, 0);
            ctx.add(e.bodyGroup, ctx.box(0.085, 0.48, 0.04, gold), 0, 0.42, -0.305, 0.16, 0, 0);
            [p.leftArm, p.rightArm].forEach(arm => {
                ctx.add(arm, ctx.box(0.155, 0.048, 0.155, gold), 0, -0.145, 0);
            });

            const hat = ctx.hat();
            ctx.add(hat, ctx.cyl(0.31, 0.33, 0.06, 9, gold), 0, 0.03, 0);
            ctx.add(hat, ctx.cone(0.30, 0.58, 8, robe), 0, 0.32, 0);
            ctx.add(hat, ctx.cone(0.13, 0.3, 6, robe), 0, 0.64, 0.07, -0.35, 0, 0);
            const hatHalo = ctx.add(hat, ctx.torus(0.24, 0.028, haloGlow, 6, 18), 0, 0.52, 0, Math.PI / 2, 0, 0);

            const wings = [];
            [-1, 1].forEach(s => {
                const piv = ctx.add(e.bodyGroup, ctx.group(), s * 0.16, 0.54, 0.26, 0, s * -0.35, 0);
                ctx.put(piv, ctx.box(0.38, 0.24, 0.045, wingWhite), s * 0.2, 0.04, 0.06, 0, 0, s * 0.24);
                ctx.put(piv, ctx.box(0.30, 0.16, 0.042, wingWhite), s * 0.17, -0.1, 0.06, 0, 0, s * 0.06);
                ctx.put(piv, ctx.box(0.40, 0.04, 0.05, gold), s * 0.2, 0.16, 0.06, 0, 0, s * 0.24);
                wings.push({ piv, s });
            });
            ctx.animate((t, dt, sp) => {
                hatHalo.position.y = 0.52 + Math.sin(t * 3.5) * 0.03;
                const flap = Math.sin(t * (4.0 + sp * 6.0)) * (0.14 + sp * 0.22);
                wings.forEach(w => { w.piv.rotation.y = w.s * (-0.38 + flap); });
            });

            ctx.info.crownY = 0.72;
            ctx.info.haloY = 1.05;
            ctx.info.backDZ = 0.12;
        }
    });

    // ------------------------------------------------------------------
    // 7. WW2 PILOT - team-colored bomber jacket & flight cap + brass goggles
    // ------------------------------------------------------------------
    reg({
        id: 'pilot', name: 'WW2 Pilot', icon: '✈️', desc: 'Bomber leather jacket, shearling collar, flight cap, and brass goggles.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const leather = ctx.teamMat({ shade: 0.72, mix: 0x3b2314, mixAmt: 0.14, rough: 0.64 });
            const leatherDark = ctx.teamMat({ shade: 0.45, mix: 0x26150b, mixAmt: 0.2, rough: 0.75 });
            const fleece = ctx.mat(0xf3ebd8, { rough: 0.96 });
            const scarf = ctx.mat(0xf8fafc, { rough: 0.85 });
            const brass = ctx.metal(0xd4a024, { rough: 0.3 });
            const glass = ctx.mat(0x7dd3fc, { rough: 0.15, metal: 0.3, emissive: 0x0284c7, ei: 0.35 });

            ctx.setMat(p.torso, leather);
            ctx.setMat(p.leftArm, leather);
            ctx.setMat(p.rightArm, leather);
            ctx.setMat(p.leftFoot, leatherDark);
            ctx.setMat(p.rightFoot, leatherDark);

            ctx.add(e.bodyGroup, ctx.torus(0.26, 0.065, fleece, 6, 12), 0, 0.65, 0, Math.PI / 2, 0, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.355, 0.365, 0.065, 10, fleece), 0, 0.19, 0);
            ctx.add(e.bodyGroup, ctx.box(0.032, 0.44, 0.035, brass), 0, 0.42, -0.31, 0.18, 0, 0);
            [-0.14, 0.14].forEach(px => {
                ctx.add(e.bodyGroup, ctx.box(0.11, 0.1, 0.035, leatherDark), px, 0.34, -0.315, 0.18, 0, 0);
            });
            [p.leftArm, p.rightArm].forEach(arm => {
                ctx.add(arm, ctx.box(0.155, 0.06, 0.155, fleece), 0, -0.14, 0);
            });
            const scarfTail = ctx.add(e.bodyGroup, ctx.group(), 0.12, 0.62, 0.24, 0.25, 0.2, 0);
            ctx.put(scarfTail, ctx.box(0.13, 0.38, 0.035, scarf), 0, -0.18, 0.02);
            ctx.animate((t, dt, sp) => {
                scarfTail.rotation.x = 0.28 + sp * 0.7 + Math.sin(t * (5 + sp * 8)) * 0.14;
            });

            const hat = ctx.hat();
            ctx.add(hat, ctx.dome(0.295, leather, 10), 0, -0.1, 0);
            ctx.add(hat, ctx.cyl(0.285, 0.295, 0.12, 10, leatherDark), 0, -0.12, 0);
            [-1, 1].forEach(s => {
                ctx.add(hat, ctx.box(0.06, 0.24, 0.18, leather), s * 0.28, -0.22, 0.02, 0, 0, s * 0.1);
                ctx.add(hat, ctx.ball(0.055, leatherDark), s * 0.31, -0.2, 0.02);
            });
            ctx.add(hat, ctx.torus(0.292, 0.024, leatherDark, 5, 16), 0, 0.01, 0, Math.PI / 2, 0, 0);
            [-0.105, 0.105].forEach(gx => {
                ctx.add(hat, ctx.cyl(0.085, 0.085, 0.075, 10, brass), gx, 0.02, -0.265, Math.PI / 2, 0, 0);
                ctx.add(hat, ctx.cyl(0.066, 0.066, 0.082, 10, glass), gx, 0.02, -0.268, Math.PI / 2, 0, 0);
            });
            ctx.add(hat, ctx.box(0.06, 0.035, 0.04, leatherDark), 0, 0.02, -0.28);

            ctx.info.crownY = 0.42;
            ctx.info.haloY = 0.68;
            ctx.info.santaY = 0.22;
        }
    });

    // ------------------------------------------------------------------
    // 8. WW2 SOLDIER - team-colored army uniform & helmet + gun strapped to back
    // ------------------------------------------------------------------
    reg({
        id: 'soldier', name: 'WW2 Soldier', icon: '🎖️', desc: 'Army uniform, M1 steel helmet, and a classic rifle strapped to the back.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const uniform = ctx.teamMat({ shade: 0.74, rough: 0.84 });
            const helmMat = ctx.teamMat({ shade: 0.6, rough: 0.62, metal: 0.18 });
            const khaki = ctx.mat(0x9b8b62, { rough: 0.88 });
            const bootBrown = ctx.mat(0x382517, { rough: 0.82 });
            const slingLeather = ctx.mat(0x4e321a, { rough: 0.8 });
            const wood = ctx.mat(0x6e4120, { rough: 0.78 });
            const gunMetal = ctx.metal(0x2d333b, { rough: 0.38, metal: 0.5, ei: 0.06 });

            ctx.setMat(p.torso, uniform);
            ctx.setMat(p.leftArm, uniform);
            ctx.setMat(p.rightArm, uniform);
            ctx.setMat(p.leftFoot, bootBrown);
            ctx.setMat(p.rightFoot, bootBrown);

            ctx.add(e.bodyGroup, ctx.cyl(0.34, 0.355, 0.075, 10, khaki), 0, 0.29, 0);
            [-0.18, -0.06, 0.06, 0.18].forEach(px => {
                ctx.add(e.bodyGroup, ctx.box(0.08, 0.1, 0.06, khaki), px, 0.3, -0.34);
            });
            [-0.14, 0.14].forEach(sx => {
                ctx.add(e.bodyGroup, ctx.box(0.06, 0.38, 0.04, khaki), sx, 0.49, -0.28, 0.18, 0, 0);
                ctx.add(e.bodyGroup, ctx.box(0.06, 0.38, 0.04, khaki), sx, 0.49, 0.28, -0.18, 0, 0);
            });
            ctx.add(e.bodyGroup, ctx.cyl(0.075, 0.075, 0.13, 8, khaki), 0.36, 0.29, 0.06, 0, 0, 0.2);

            const gun = ctx.add(e.bodyGroup, ctx.group(), 0.02, 0.52, 0.33, 0, 0, -0.58);
            ctx.put(gun, ctx.box(0.07, 0.28, 0.09, wood), 0, -0.36, 0);
            ctx.put(gun, ctx.box(0.055, 0.42, 0.07, wood), 0, -0.04, 0);
            ctx.put(gun, ctx.cyl(0.022, 0.025, 0.56, 7, gunMetal), 0, 0.34, 0.01);
            ctx.put(gun, ctx.box(0.06, 0.14, 0.06, gunMetal), 0, 0.02, 0.015);
            ctx.put(gun, ctx.box(0.02, 0.05, 0.04, gunMetal), 0, 0.58, 0.03);
            ctx.add(e.bodyGroup, ctx.box(0.05, 0.56, 0.03, slingLeather), 0, 0.46, -0.31, 0.16, 0, -0.62);

            const hat = ctx.hat();
            ctx.add(hat, ctx.dome(0.32, helmMat, 11), 0, -0.01, 0);
            ctx.add(hat, ctx.cyl(0.325, 0.365, 0.10, 11, helmMat), 0, -0.045, 0.02);
            ctx.add(hat, ctx.torus(0.32, 0.018, khaki, 5, 16), 0, 0.0, 0, Math.PI / 2, 0, 0);
            ctx.add(e.headGroup, ctx.torus(0.255, 0.014, khaki, 4, 14, Math.PI), 0, 0.08, -0.02, 0, Math.PI / 2, Math.PI);

            ctx.info.crownY = 0.48;
            ctx.info.haloY = 0.72;
            ctx.info.backDZ = 0.1;
            ctx.info.santaY = 0.22;
        }
    });

    // ------------------------------------------------------------------
    // 9. CAESAR - team-colored Roman toga & imperial sash + olive wreath crown
    // ------------------------------------------------------------------
    reg({
        id: 'caesar', name: 'Caesar', icon: '🏛️', desc: 'Imperial Roman toga with draped sash and a golden olive-branch wreath.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const toga = ctx.teamMat({ mix: 0xf7f2e6, mixAmt: 0.2, rough: 0.78 });
            const sash = ctx.teamMat({ shade: 0.52, rough: 0.68 });
            const gold = ctx.metal(0xfacc15, { rough: 0.25 });
            const olive = ctx.mat(0x3f8f29, { rough: 0.55 });
            const oliveGold = ctx.metal(0xa3e635, { rough: 0.32, ei: 0.22 });
            const hair = ctx.mat(0x6b6760, { rough: 0.88 });
            const sandal = ctx.mat(0x6b4423, { rough: 0.82 });

            ctx.setMat(p.torso, toga);
            ctx.setMat(p.leftArm, toga);
            ctx.setMat(p.rightArm, toga);
            ctx.setMat(p.leftFoot, sandal);
            ctx.setMat(p.rightFoot, sandal);
            ctx.hide(p.beard);

            ctx.add(e.bodyGroup, ctx.cyl(0.35, 0.39, 0.12, 10, toga), 0, 0.21, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.385, 0.395, 0.04, 10, gold), 0, 0.16, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.325, 0.34, 0.05, 10, gold), 0, 0.34, 0);
            ctx.add(e.bodyGroup, ctx.box(0.11, 0.48, 0.045, sash), -0.02, 0.45, -0.305, 0.16, 0, -0.52);
            ctx.add(e.bodyGroup, ctx.box(0.11, 0.48, 0.045, sash), -0.02, 0.45, 0.305, -0.16, 0, 0.52);
            ctx.add(e.bodyGroup, ctx.box(0.13, 0.08, 0.32, sash), -0.18, 0.65, 0);
            ctx.add(e.bodyGroup, ctx.ball(0.06, gold), -0.19, 0.65, -0.19);
            [p.leftArm, p.rightArm].forEach(arm => {
                ctx.add(arm, ctx.box(0.148, 0.14, 0.148, ctx.mats.skin), 0, -0.11, 0);
                ctx.add(arm, ctx.box(0.156, 0.038, 0.156, gold), 0, -0.05, 0);
            });
            [p.leftFoot, p.rightFoot].forEach(foot => {
                ctx.scale(foot, 1.0, 0.36, 1.05);
                ctx.add(foot, ctx.box(0.18, 0.32, 0.25, ctx.mats.skin), 0, 0.2, 0);
                ctx.add(foot, ctx.box(0.21, 0.12, 0.06, gold), 0, 0.35, -0.04);
            });

            const hat = ctx.hat();
            ctx.add(hat, ctx.dome(0.268, hair, 10), 0, -0.14, 0.01);
            const wreath = ctx.add(hat, ctx.group(), 0, -0.03, 0);
            ctx.put(wreath, ctx.torus(0.285, 0.02, gold, 5, 16), 0, 0, 0, Math.PI / 2, 0, 0);
            for (let i = 0; i < 14; i++) {
                const a = (i / 14) * Math.PI * 2;
                const leafMat = (i % 2 === 0) ? olive : oliveGold;
                ctx.put(wreath, ctx.octa(0.052, leafMat),
                    Math.cos(a) * 0.295, 0.025 + (i % 2) * 0.018, Math.sin(a) * 0.295,
                    0.2, -a, 0.45, [0.55, 1.4, 0.35]);
            }

            ctx.info.crownY = 0.38;
            ctx.info.haloY = 0.64;
            ctx.info.santaY = 0.2;
        }
    });

    // ------------------------------------------------------------------
    // 10. MAFIA - team-colored tuxedo & fedora + red rose + curly mustache
    // ------------------------------------------------------------------
    reg({
        id: 'mafia', name: 'Mafia', icon: '🎩', desc: 'Sharp mobster tuxedo with a red lapel rose, curly handlebar stache, and fedora.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const suit = ctx.teamMat({ shade: 0.6, rough: 0.48 });
            const lapel = ctx.teamMat({ shade: 0.36, rough: 0.35, metal: 0.18 });
            const shoe = ctx.mat(0x111216, { rough: 0.45 });
            const white = ctx.mat(0xf8fafc, { rough: 0.6 });
            const roseRed = ctx.mat(0xe11d48, { rough: 0.5, emissive: 0x881337, ei: 0.2 });
            const leafGreen = ctx.mat(0x16a34a, { rough: 0.7 });
            const stacheMat = ctx.mat(0x1a1412, { rough: 0.75 });
            const gold = ctx.metal(0xfacc15, { rough: 0.28 });

            ctx.setMat(p.torso, suit);
            ctx.setMat(p.leftArm, suit);
            ctx.setMat(p.rightArm, suit);
            ctx.setMat(p.leftFoot, shoe);
            ctx.setMat(p.rightFoot, shoe);
            ctx.hide(p.beard);

            ctx.add(e.bodyGroup, ctx.cone(0.15, 0.34, 4, white), 0, 0.52, -0.275, Math.PI + 0.18, Math.PI / 4, 0, [1.0, 1.0, 0.32]);
            [-1, 1].forEach(s => {
                ctx.add(e.bodyGroup, ctx.box(0.08, 0.34, 0.04, lapel), s * 0.11, 0.51, -0.295, 0.18, 0, s * -0.26);
            });
            ctx.add(e.bodyGroup, ctx.box(0.13, 0.045, 0.035, lapel), 0, 0.63, -0.295);
            ctx.add(e.bodyGroup, ctx.box(0.03, 0.03, 0.04, gold), 0, 0.52, -0.31);
            ctx.add(e.bodyGroup, ctx.box(0.03, 0.03, 0.04, gold), 0, 0.43, -0.325);
            [p.leftArm, p.rightArm].forEach(arm => {
                ctx.add(arm, ctx.box(0.148, 0.05, 0.148, white), 0, -0.155, 0);
            });
            const rose = ctx.add(e.bodyGroup, ctx.group(), 0.15, 0.55, -0.315);
            ctx.put(rose, ctx.ball(0.052, roseRed), 0, 0, 0);
            ctx.put(rose, ctx.box(0.075, 0.025, 0.025, leafGreen), 0.03, -0.045, 0.005, 0, 0, -0.6);

            const stache = ctx.add(e.headGroup, ctx.group(), 0, -0.055, -0.26);
            [-1, 1].forEach(s => {
                ctx.put(stache, ctx.box(0.12, 0.046, 0.045, stacheMat), s * 0.06, 0, 0, 0, 0, -s * 0.16);
                ctx.put(stache, ctx.torus(0.045, 0.019, stacheMat, 5, 10, Math.PI * 1.45),
                    s * 0.155, 0.022, 0, 0, 0, s > 0 ? -Math.PI * 0.75 : Math.PI * 0.3);
            });

            const hat = ctx.hat();
            const fed = ctx.add(hat, ctx.group(), 0, -0.01, 0, -0.05, 0, -0.09);
            ctx.put(fed, ctx.cyl(0.45, 0.47, 0.034, 14, suit), 0, 0, 0);
            ctx.put(fed, ctx.cyl(0.24, 0.285, 0.24, 10, suit), 0, 0.13, 0);
            ctx.put(fed, ctx.cyl(0.282, 0.292, 0.055, 10, white), 0, 0.05, 0);
            ctx.put(fed, ctx.box(0.08, 0.04, 0.34, lapel), 0, 0.25, 0);

            ctx.info.crownY = 0.5;
            ctx.info.haloY = 0.74;
        }
    });

    // ------------------------------------------------------------------
    // 11. FOOTBALL PLAYER - team-colored jersey + helmet with 'F' on both sides
    // ------------------------------------------------------------------
    reg({
        id: 'football', name: 'Football Player', icon: '🏈', desc: 'Hat-colored padded jersey and helmet with an "F" on both sides.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const teamMat = ctx.mats.hat;
            const white = ctx.mat(0xf8fafc, { rough: 0.6 });
            const cage = ctx.metal(0x9ca3af, { rough: 0.32, metal: 0.5, ei: 0.12 });
            const cleat = ctx.mat(0x18181b, { rough: 0.7 });

            ctx.setMat(p.torso, teamMat);
            ctx.setMat(p.leftArm, teamMat);
            ctx.setMat(p.rightArm, teamMat);
            ctx.setMat(p.leftFoot, cleat);
            ctx.setMat(p.rightFoot, cleat);
            ctx.hide(p.beard);

            ctx.add(e.bodyGroup, ctx.box(0.76, 0.18, 0.44, teamMat), 0, 0.6, 0);
            [-1, 1].forEach(s => {
                ctx.add(e.bodyGroup, ctx.ball(0.145, teamMat), s * 0.35, 0.61, 0, 0, 0, 0, [1.15, 0.85, 1.1]);
                const arm = s < 0 ? p.leftArm : p.rightArm;
                ctx.add(arm, ctx.box(0.155, 0.05, 0.155, white), 0, 0.02, 0);
                ctx.add(arm, ctx.box(0.145, 0.11, 0.145, ctx.mats.skin), 0, -0.12, 0);
            });
            const numMat = ctx.tex(128, 128, (g, w, h) => {
                g.clearRect(0, 0, w, h);
                g.fillStyle = '#ffffff';
                g.font = '900 84px sans-serif';
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.fillText('11', w / 2, h / 2 + 4);
            }, { transparent: true, rough: 0.5 });
            ctx.add(e.bodyGroup, ctx.box(0.28, 0.24, 0.015, numMat), 0, 0.45, -0.32, 0.18, 0, 0);
            ctx.add(e.bodyGroup, ctx.box(0.28, 0.24, 0.015, numMat), 0, 0.45, 0.32, -0.18, Math.PI, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.34, 0.37, 0.16, 10, white), 0, 0.21, 0);
            [p.leftFoot, p.rightFoot].forEach(f => {
                ctx.add(f, ctx.box(0.23, 0.04, 0.12, white), 0, 0.04, 0);
            });

            const hat = ctx.hat();
            ctx.add(hat, ctx.dome(0.325, teamMat, 12), 0, -0.06, 0.01);
            ctx.add(hat, ctx.cyl(0.325, 0.31, 0.24, 12, teamMat), 0, -0.16, 0.09, 0, 0, 0, [1.0, 1.0, 0.78]);
            [-1, 1].forEach(s => {
                ctx.add(hat, ctx.box(0.09, 0.22, 0.24, teamMat), s * 0.27, -0.18, -0.05);
            });
            ctx.add(hat, ctx.torus(0.326, 0.028, white, 5, 16, Math.PI * 1.15), 0, -0.06, 0.01, 0, Math.PI / 2, -0.2);
            p.eyeWhites.forEach(ew => ctx.move(ew, ew.position.x, 0.08, -0.25));
            p.pupils.forEach(pu => ctx.move(pu, pu.position.x, 0.08, -0.265));
            ctx.add(hat, ctx.torus(0.21, 0.016, cage, 5, 12, Math.PI), 0, -0.17, -0.18, Math.PI / 2, 0, Math.PI);
            ctx.add(hat, ctx.torus(0.2, 0.016, cage, 5, 12, Math.PI), 0, -0.24, -0.17, Math.PI / 2, 0, Math.PI);
            [-0.08, 0.08].forEach(bx => {
                ctx.add(hat, ctx.cyl(0.014, 0.014, 0.14, 5, cage), bx, -0.205, -0.36);
            });
            const leftF = buildLetterF(ctx, white, 1.25);
            ctx.add(hat, leftF, -0.33, -0.07, 0.02, 0, -Math.PI / 2, 0);
            const rightF = buildLetterF(ctx, white, 1.25);
            ctx.add(hat, rightF, 0.33, -0.07, 0.02, 0, Math.PI / 2, 0);

            ctx.info.faceDZ = -0.14;
            ctx.info.crownY = 0.45;
            ctx.info.haloY = 0.68;
            ctx.info.santaY = 0.24;
        }
    });

    // ------------------------------------------------------------------
    // 12. NATIVE AMERICAN - team-tinted deerskin robes, beadwork & eagle feathers
    // ------------------------------------------------------------------
    reg({
        id: 'native', name: 'Native American', icon: '🦅', desc: 'Deerskin robes with fringe, team beadwork, and eagle feathers.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const deerskin = ctx.teamMat({ mix: 0xf2ead9, mixAmt: 0.24, rough: 0.86 });
            const beadMain = ctx.teamMat({ shade: 0.84, rough: 0.5 });
            const tanFringe = ctx.mat(0xd8c39e, { rough: 0.92 });
            const moccasin = ctx.mat(0xb88b5a, { rough: 0.85 });
            const turquoise = ctx.mat(0x14b8a6, { rough: 0.45, emissive: 0x0f766e, ei: 0.15 });
            const hairBlack = ctx.mat(0x141317, { rough: 0.8 });
            const featherWhite = ctx.mat(0xfafaf9, { rough: 0.72 });
            const featherTip = ctx.mat(0x18181b, { rough: 0.75 });

            ctx.setMat(p.torso, deerskin);
            ctx.setMat(p.leftArm, deerskin);
            ctx.setMat(p.rightArm, deerskin);
            ctx.setMat(p.leftFoot, moccasin);
            ctx.setMat(p.rightFoot, moccasin);
            ctx.hide(p.beard);

            for (let i = 0; i < 14; i++) {
                const a = (i / 14) * Math.PI * 2;
                ctx.add(e.bodyGroup, ctx.box(0.04, 0.12, 0.03, tanFringe), Math.cos(a) * 0.365, 0.16, Math.sin(a) * 0.365, 0, -a, 0);
            }
            ctx.add(e.bodyGroup, ctx.cyl(0.285, 0.34, 0.11, 10, beadMain), 0, 0.61, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.31, 0.325, 0.045, 10, turquoise), 0, 0.56, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.335, 0.35, 0.055, 10, moccasin), 0, 0.31, 0);
            ctx.add(e.bodyGroup, ctx.box(0.08, 0.07, 0.035, beadMain), 0, 0.31, -0.345);
            [p.leftArm, p.rightArm].forEach(arm => {
                ctx.add(arm, ctx.box(0.155, 0.045, 0.155, beadMain), 0, -0.1, 0);
                ctx.add(arm, ctx.box(0.145, 0.07, 0.145, tanFringe), 0, -0.16, 0);
            });
            [-1, 1].forEach(s => {
                ctx.add(e.headGroup, ctx.cyl(0.045, 0.038, 0.34, 6, hairBlack), s * 0.25, -0.12, 0.04, 0, 0, s * 0.1);
                ctx.add(e.headGroup, ctx.cyl(0.052, 0.052, 0.045, 6, beadMain), s * 0.26, -0.24, 0.04);
            });

            const hat = ctx.hat();
            ctx.add(hat, ctx.dome(0.275, hairBlack, 10), 0, -0.12, 0.01);
            ctx.add(hat, ctx.cyl(0.288, 0.292, 0.08, 12, beadMain), 0, -0.04, 0);
            ctx.add(hat, ctx.cyl(0.293, 0.293, 0.035, 12, turquoise), 0, -0.04, 0);
            const featherCount = 7;
            for (let i = 0; i < featherCount; i++) {
                const t = (i / (featherCount - 1)) - 0.5;
                const f = ctx.add(hat, ctx.group(), Math.sin(t * 2.1) * 0.22, 0.02, 0.08 - Math.cos(t * 2.1) * 0.04, -0.18, 0, -t * 1.45);
                ctx.put(f, ctx.cyl(0.024, 0.024, 0.08, 5, beadMain), 0, 0.04, 0);
                ctx.put(f, ctx.box(0.085, 0.28, 0.024, featherWhite), 0, 0.2, 0);
                ctx.put(f, ctx.cone(0.052, 0.14, 4, featherTip), 0, 0.4, 0, 0, Math.PI / 4, 0, [1.1, 1.0, 0.35]);
            }

            ctx.info.crownY = 0.62;
            ctx.info.haloY = 0.85;
        }
    });

    // ------------------------------------------------------------------
    // 13. ROOK - team-colored chess rook castle costume!
    // ------------------------------------------------------------------
    reg({
        id: 'rook', name: 'Rook', icon: '♜', desc: 'A full chess Rook tower with castle battlements and peeking googly eyes.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const towerMain = ctx.teamMat({ mix: 0xede8dc, mixAmt: 0.18, rough: 0.55 });
            const stoneTrim = ctx.teamMat({ shade: 0.78, mix: 0xd5cec0, mixAmt: 0.16, rough: 0.65 });
            const slitDark = ctx.basic(0x11131a);
            const baseHex = ctx.teamCss({ mix: '#ece6d8', mixAmt: 0.18 });

            const masonry = ctx.tex(256, 256, (g, w, h) => {
                g.fillStyle = baseHex;
                g.fillRect(0, 0, w, h);
                g.strokeStyle = 'rgba(20, 18, 24, 0.36)';
                g.lineWidth = 4;
                const rows = 6, cols = 4;
                for (let r = 0; r < rows; r++) {
                    const y = (r / rows) * h;
                    g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke();
                    const off = (r % 2) * (w / cols / 2);
                    for (let c = 0; c <= cols; c++) {
                        const x = (c * w / cols + off) % w;
                        g.beginPath(); g.moveTo(x, y); g.lineTo(x, y + h / rows); g.stroke();
                    }
                }
            }, { rough: 0.62 });

            ctx.setMat(p.torso, masonry);
            ctx.setMat(p.leftArm, towerMain);
            ctx.setMat(p.rightArm, towerMain);
            ctx.setMat(p.leftFoot, stoneTrim);
            ctx.setMat(p.rightFoot, stoneTrim);
            ctx.hide(p.beard);

            ctx.add(e.bodyGroup, ctx.cyl(0.41, 0.46, 0.1, 14, towerMain), 0, 0.17, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.36, 0.41, 0.08, 14, stoneTrim), 0, 0.25, 0);
            ctx.add(e.bodyGroup, ctx.cyl(0.30, 0.36, 0.56, 14, masonry), 0, 0.52, 0);
            ctx.add(e.bodyGroup, ctx.torus(0.315, 0.045, stoneTrim, 6, 14), 0, 0.77, 0, Math.PI / 2, 0, 0);

            const hat = ctx.hat();
            ctx.setMat(p.head, towerMain);
            ctx.add(hat, ctx.cyl(0.37, 0.30, 0.26, 14, towerMain), 0, -0.05, 0);
            ctx.add(e.headGroup, ctx.box(0.36, 0.13, 0.08, slitDark), 0, 0.08, -0.25);
            p.eyeWhites.forEach(ew => ctx.move(ew, ew.position.x, 0.08, -0.285));
            p.pupils.forEach(pu => ctx.move(pu, pu.position.x, 0.08, -0.298));
            ctx.move(p.nose, 0, -0.01, -0.32);

            ctx.add(hat, ctx.cyl(0.38, 0.38, 0.08, 14, stoneTrim), 0, 0.12, 0);
            ctx.add(hat, ctx.cyl(0.28, 0.28, 0.05, 12, slitDark), 0, 0.15, 0);
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
                ctx.add(hat, ctx.box(0.15, 0.2, 0.11, towerMain),
                    Math.cos(a) * 0.325, 0.24, Math.sin(a) * 0.325, 0, -a + Math.PI / 2, 0);
            }

            ctx.info.faceDZ = -0.1;
            ctx.info.crownY = 0.56;
            ctx.info.haloY = 0.8;
            ctx.info.santaY = 0.28;
        }
    });

    // ------------------------------------------------------------------
    // 14. CLOWN - team-colored polka-dot jumpsuit, afro, floppy shoes & party hat
    // ------------------------------------------------------------------
    reg({
        id: 'clown', name: 'Clown', icon: '🤡', desc: 'Polka-dot circus suit, ruffled collar, giant floppy shoes, and honk-ready red nose.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const faceWhite = ctx.mat(0xfdfdff, { rough: 0.55 });
            const noseRed = ctx.mat(0xef4444, { rough: 0.22, emissive: 0x991b1b, ei: 0.25 });
            const main = ctx.teamMat({ rough: 0.72 });
            const mainBright = ctx.teamMat({ mix: 0xffffff, mixAmt: 0.25, rough: 0.72 });
            const shoeMat = ctx.teamMat({ shade: 0.85, rough: 0.45 });
            const hairMain = ctx.teamMat({ shade: 0.95, rough: 0.92 });
            const hairAlt = ctx.teamMat({ shade: 0.72, rough: 0.92 });
            const yellow = ctx.mat(0xfacc15, { rough: 0.72 });
            const eyeBlue = ctx.mat(0x2563eb, { rough: 0.6 });
            const primaryHex = ctx.teamCss();
            const altHex = ctx.teamCss({ shade: 0.65 });

            const polkaMat = ctx.tex(256, 256, (g, w, h) => {
                g.fillStyle = primaryHex;
                g.fillRect(0, 0, w / 2, h);
                g.fillStyle = altHex;
                g.fillRect(w / 2, 0, w / 2, h);
                const cols = ['#ffffff', '#facc15', '#38bdf8', '#f472b6', '#4ade80'];
                for (let r = 0; r < 6; r++) {
                    for (let c = 0; c < 6; c++) {
                        g.fillStyle = cols[(r * 3 + c) % cols.length];
                        g.beginPath();
                        g.arc((c + 0.5) * (w / 6), (r + 0.5) * (h / 6), 13, 0, Math.PI * 2);
                        g.fill();
                    }
                }
            }, { rough: 0.72 });

            ctx.setMat(p.torso, polkaMat);
            ctx.setMat(p.leftArm, main);
            ctx.setMat(p.rightArm, mainBright);
            ctx.setMat(p.head, faceWhite);
            ctx.setMat(p.nose, noseRed);
            ctx.scale(p.nose, 1.48, 1.48, 1.48);
            ctx.hide(p.beard);

            ctx.add(e.headGroup, ctx.torus(0.11, 0.025, noseRed, 5, 10, Math.PI), 0, -0.06, -0.24, 0, 0, Math.PI);
            [-0.1, 0.1].forEach(ex => {
                ctx.add(e.headGroup, ctx.cone(0.048, 0.07, 3, eyeBlue), ex, 0.145, -0.235);
            });

            const rng = ctx.rng(42);
            [-1, 1].forEach(s => {
                for (let i = 0; i < 7; i++) {
                    const m = (i % 2 === 0) ? hairMain : hairAlt;
                    ctx.add(e.headGroup, ctx.ball(0.105 + rng() * 0.03, m),
                        s * (0.24 + rng() * 0.09), 0.02 + (i - 2.5) * 0.055, (rng() - 0.5) * 0.18);
                }
            });

            for (let i = 0; i < 12; i++) {
                const a = (i / 12) * Math.PI * 2;
                ctx.add(e.bodyGroup, ctx.ball(0.08, faceWhite), Math.cos(a) * 0.27, 0.65, Math.sin(a) * 0.27, 0, 0, 0, [1.1, 0.55, 1.1]);
            }
            [faceWhite, yellow, noseRed].forEach((bm, i) => {
                ctx.add(e.bodyGroup, ctx.ball(0.062, bm), 0, 0.53 - i * 0.13, -0.315 - i * 0.02);
            });

            [p.leftFoot, p.rightFoot].forEach(foot => {
                ctx.setMat(foot, shoeMat);
                ctx.scale(foot, 1.15, 1.05, 1.65);
                ctx.add(foot, ctx.ball(0.125, shoeMat), 0, 0.02, -0.17, 0, 0, 0, [1.05, 0.85, 1.15]);
                ctx.add(foot, ctx.ball(0.048, yellow), 0, 0.11, -0.14);
            });

            const hat = ctx.hat();
            const mini = ctx.add(hat, ctx.group(), 0.05, 0.04, 0, 0.08, 0, -0.26);
            ctx.put(mini, ctx.cone(0.14, 0.34, 8, polkaMat), 0, 0.17, 0);
            ctx.put(mini, ctx.ball(0.065, yellow), 0, 0.35, 0);

            ctx.info.crownY = 0.58;
            ctx.info.haloY = 0.84;
        }
    });
})();
