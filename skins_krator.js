/* ============================================================================
   SKINS_KRATOR.JS - 14 Custom Krator / Koloss Skins (Team-Color Reactive!)
   ----------------------------------------------------------------------------
   Every skin applies the player's selected Hat / Team Color to its primary
   body/armor/energy color while preserving iconic trims, props, and details.
   ============================================================================ */
(function () {
    const reg = (def) => window.KVFCosmetics.registerSkin('krator', def);

    function setAll(ctx, arr, mat) {
        if (!arr) return;
        for (let i = 0; i < arr.length; i++) ctx.setMat(arr[i], mat);
    }

    function buildLetterK(ctx, mat, s = 1.0) {
        const g = ctx.group();
        ctx.put(g, ctx.box(0.18 * s, 0.88 * s, 0.14 * s, mat), -0.22 * s, 0, 0);
        ctx.put(g, ctx.box(0.16 * s, 0.56 * s, 0.14 * s, mat), 0.08 * s, 0.19 * s, 0, 0, 0, -0.72);
        ctx.put(g, ctx.box(0.16 * s, 0.56 * s, 0.14 * s, mat), 0.08 * s, -0.19 * s, 0, 0, 0, 0.72);
        return g;
    }

    function buildCrackMat(ctx, rockHex, crackOuterHex, crackCoreHex, seed) {
        const r = ctx.rng(seed);
        return ctx.tex(256, 256, (g, w, h) => {
            g.fillStyle = rockHex;
            g.fillRect(0, 0, w, h);
            for (let i = 0; i < 65; i++) {
                g.fillStyle = r() > 0.5 ? 'rgba(0,0,0,0.28)' : 'rgba(255,255,255,0.05)';
                g.fillRect(r() * w, r() * h, 14 + r() * 34, 14 + r() * 34);
            }
            const drawVeins = (color, lw) => {
                const rr = ctx.rng(seed + 101);
                g.strokeStyle = color;
                g.lineWidth = lw;
                g.lineCap = 'round';
                for (let v = 0; v < 14; v++) {
                    let x = rr() * w, y = rr() * h;
                    g.beginPath();
                    g.moveTo(x, y);
                    for (let s = 0; s < 6; s++) {
                        x += (rr() - 0.5) * 90;
                        y += (rr() - 0.5) * 90;
                        g.lineTo(x, y);
                    }
                    g.stroke();
                }
            };
            drawVeins(crackOuterHex, 10);
            drawVeins(crackCoreHex, 4);
        }, { rough: 0.85, emissive: parseInt(crackOuterHex.slice(1), 16), emissiveMap: true, ei: 1.45 });
    }

    // Curved horn: thick root, sweeping bend, sharp tip. s = side (-1 / 1)
    function horn(ctx, s, mat, len, r) {
        return ctx.loft([[0, 0, 0, r], [s * 0.16 * len, 0.2 * len, 0, r * 0.86], [s * 0.25 * len, 0.45 * len, -0.02, r * 0.64],
            [s * 0.22 * len, 0.72 * len, -0.06, r * 0.4], [s * 0.1 * len, len, -0.14, 0]], 7, mat);
    }

    // Four claws on the fingertips (they follow the fist's four fingers)
    function claws(ctx, mat, len = 0.55) {
        [ctx.ent.leftElbow, ctx.ent.rightElbow].forEach(el => {
            [-0.54, -0.18, 0.18, 0.54].forEach(cx => {
                ctx.add(el, ctx.cone(0.13, len, 5, mat), cx, -2.95 - len * 0.32, -0.9 - len * 0.14, Math.PI + 0.42, 0, 0);
            });
        });
    }

    // ------------------------------------------------------------------
    // 1. LAVA KRATOR - volcanic basalt cracked with glowing team-colored magma!
    // ------------------------------------------------------------------
    reg({
        id: 'lava', name: 'Lava Krator', icon: '🌋', desc: 'Charred volcanic basalt split open with blazing magma cracks.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const lavaOuterCss = ctx.teamCss();
            const lavaCoreCss = ctx.teamCss({ mix: '#ffffff', mixAmt: 0.55 });
            const rock = buildCrackMat(ctx, '#18141a', lavaOuterCss, lavaCoreCss, 11);
            const lavaHot = ctx.teamGlow(1.85);
            const lavaCore = ctx.teamGlow(2.0, { mix: 0xffffff, mixAmt: 0.5 });
            const basalt = ctx.mat(0x191316, { rough: 0.95 });

            ctx.recolor(ctx.mats.dark, 0x1a1316);
            ctx.recolor(ctx.mats.mid, 0x261c20);
            ctx.recolor(ctx.mats.light, 0x35272b);
            [p.chest, p.belly, p.pelvis, p.cranium, p.jaw].forEach(m => ctx.setMat(m, rock));
            setAll(ctx, p.pauldrons, rock);
            setAll(ctx, p.upperArms, rock);
            setAll(ctx, p.forearms, rock);
            setAll(ctx, p.fists, rock);
            setAll(ctx, p.thighs, rock);
            setAll(ctx, p.calves, rock);
            setAll(ctx, p.spikes, lavaHot);

            // Jagged magma veins running over the chest (used to be loose bars in front of it)
            const chestCracks = [[[0, 3.0, 0.1], [0.12, 2.55, 0.24], [-0.1, 2.1, 0.28], [0.08, 1.6, 0.2], [0, 1.2, 0.06]]];
            [-1, 1].forEach(s => {
                chestCracks.push([[s * 0.1, 2.5, 0.16], [s * 0.6, 2.75, 0.24], [s * 1.0, 2.6, 0.2], [s * 1.5, 2.95, 0.05]]);
                chestCracks.push([[s * 0.06, 2.0, 0.16], [s * 0.55, 1.75, 0.22], [s * 0.85, 1.95, 0.18], [s * 1.35, 1.75, 0.05]]);
            });
            chestCracks.forEach(path => ctx.drape(e.torsoGroup, p.chest, -1, path, lavaHot, { lift: 0.035, thick: 0.12, step: 0.3 }));
            [-1, 1].forEach(s => {
                const sh = s < 0 ? e.leftShoulder : e.rightShoulder;
                ctx.add(sh, ctx.cone(0.58, 1.35, 5, basalt), s * 0.35, 1.25, 0.15, 0, 0, s * -0.35);
                ctx.add(sh, ctx.octa(0.45, lavaCore), s * 0.42, 1.45, 0.15);
                const el = s < 0 ? e.leftElbow : e.rightElbow;
                ctx.add(el, ctx.octa(0.5, lavaHot), 0, -0.75, 0, 0, 0, 0, [0.4, 1.5, 1.46]);
            });
            ctx.add(e.headGroup, ctx.cone(0.32, 0.95, 5, lavaHot), 0, 1.18, 0.05);
            ctx.add(e.headGroup, ctx.cone(0.24, 0.72, 5, lavaHot), -0.45, 1.05, 0.25, 0, 0, 0.35);
            ctx.add(e.headGroup, ctx.cone(0.24, 0.72, 5, lavaHot), 0.45, 1.05, 0.25, 0, 0, -0.35);

            const embers = [];
            for (let i = 0; i < 8; i++) {
                const a = (i / 8) * Math.PI * 2;
                const em = ctx.loose(ctx.add(e.torsoGroup, ctx.octa(0.18, i % 2 ? lavaCore : lavaHot),
                    Math.cos(a) * 2.8, 1.0 + i * 0.4, Math.sin(a) * 2.4));
                embers.push({ m: em, a, r: 2.5 + (i % 3) * 0.45, ph: i * 0.85 });
            }
            ctx.animate((t) => {
                lavaHot.emissiveIntensity = 1.4 + Math.sin(t * 4.2) * 0.45;
                embers.forEach(em => {
                    const cyc = (t * 0.55 + em.ph) % 1;
                    em.m.position.set(
                        Math.cos(em.a + t * 0.6) * em.r,
                        0.4 + cyc * 4.2,
                        Math.sin(em.a + t * 0.6) * em.r
                    );
                    em.m.scale.setScalar(Math.sin(cyc * Math.PI) * 1.15);
                });
            });

            ctx.info.crownY = 1.65;
            ctx.info.haloY = 2.25;
        }
    });

    // ------------------------------------------------------------------
    // 2. DARK KNIGHT - forged dark medieval armor tinted in team color + war tabard
    // ------------------------------------------------------------------
    reg({
        id: 'dark_knight', name: 'Dark Knight', icon: '🖤', desc: 'Spiked dark medieval plate armor, forged greathelm, and battle tabard.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const darkArmor = ctx.teamMetal({ shade: 0.46, mix: 0x161922, mixAmt: 0.24, rough: 0.3, metal: 0.48, ei: 0.14 });
            const trimSteel = ctx.metal(0x94a3b8, { rough: 0.25, metal: 0.5, ei: 0.16 });
            const chain = ctx.mat(0x141720, { rough: 0.72, metal: 0.35 });
            const tabard = ctx.teamMat({ shade: 0.82, rough: 0.75 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.35 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex({ shade: 0.48 }));
            ctx.recolor(ctx.mats.light, ctx.teamHex({ shade: 0.62 }));
            [p.chest, p.pelvis, p.cranium, p.jaw].forEach(m => ctx.setMat(m, darkArmor));
            ctx.setMat(p.belly, chain);
            setAll(ctx, p.pauldrons, darkArmor);
            setAll(ctx, p.forearms, darkArmor);
            setAll(ctx, p.calves, darkArmor);
            setAll(ctx, p.spikes, trimSteel);

            ctx.add(e.torsoGroup, ctx.box(3.6, 2.5, 1.35, darkArmor), 0, 2.35, -1.42);
            ctx.add(e.torsoGroup, ctx.box(0.32, 2.55, 0.32, trimSteel), 0, 2.35, -2.02);
            ctx.add(e.torsoGroup, ctx.box(3.75, 0.24, 1.5, trimSteel), 0, 3.45, -1.35);
            ctx.add(e.torsoGroup, ctx.box(3.1, 0.45, 2.3, trimSteel), 0, 0.35, 0);
            // Folded war tabard with a steel hem and a sword-cross badge
            const hemSteel = ctx.metal(0x94a3b8, { rough: 0.25, metal: 0.5, ei: 0.16, side: THREE.DoubleSide });
            const tabardCloth = ctx.teamMat({ shade: 0.82, rough: 0.75, side: THREE.DoubleSide });
            [-1, 1].forEach(dir => {
                const fold = { cols: 6, rows: 5, flare: 0.12, fold: 0.05, belly: 0.03, dir };
                ctx.add(e.pelvisGroup, ctx.cloth(1.5, 1.7, tabardCloth, fold), 0, 0.1, dir * 0.92);
                ctx.add(e.pelvisGroup, ctx.cloth(1.52, 1.72, hemSteel, Object.assign({ from: 4, lift: 0.02 }, fold)), 0, 0.1, dir * 0.92);
                ctx.add(e.pelvisGroup, ctx.box(0.14, 0.85, 0.07, trimSteel), 0, -0.62, dir * 1.03);
                ctx.add(e.pelvisGroup, ctx.box(0.52, 0.14, 0.07, trimSteel), 0, -0.4, dir * 1.03);
            });
            // Rivets and pressed plates on the breastplate
            ctx.add(e.torsoGroup, ctx.fused('dkRivets', trimSteel, G => {
                const rivet = G.refine(new THREE.DodecahedronGeometry(0.09, 0)), parts = [];
                [-1.55, -0.85, 0.85, 1.55].forEach(x => [1.35, 3.15].forEach(y => parts.push([rivet, [x, y, -2.1]])));
                return parts;
            }));
            [-1, 1].forEach(s => ctx.add(e.torsoGroup, ctx.box(1.25, 1.35, 0.2, darkArmor), s * 0.92, 2.3, -2.08));

            [-1, 1].forEach(s => {
                const sh = s < 0 ? e.leftShoulder : e.rightShoulder;
                ctx.add(sh, ctx.box(2.05, 1.5, 2.2, darkArmor), s * 0.25, 0.45, 0, 0, 0, s * -0.22);
                ctx.add(sh, ctx.box(2.15, 0.22, 2.3, trimSteel), s * 0.25, 0.0, 0, 0, 0, s * -0.22);
                ctx.add(sh, ctx.cone(0.34, 1.4, 5, trimSteel), s * 0.72, 1.45, 0, 0, 0, s * -0.5);
                const el = s < 0 ? e.leftElbow : e.rightElbow;
                ctx.add(el, ctx.box(1.52, 0.3, 1.52, trimSteel), 0, -0.45, 0);
                ctx.add(el, ctx.cone(0.28, 0.85, 4, trimSteel), s * 0.82, -0.9, 0.25, 0, 0, s * -1.35);
            });

            const hat = ctx.hat();
            ctx.add(hat, ctx.dome(1.38, darkArmor, 10), 0, 0.52, 0.05);
            ctx.add(hat, ctx.cyl(1.38, 1.42, 0.85, 10, darkArmor), 0, 0.05, 0.25, 0, 0, 0, [1.0, 1.0, 0.85]);
            ctx.add(e.headGroup, ctx.box(1.75, 0.45, 0.3, ctx.basic(0x05070c)), 0, 0.08, -1.24);
            p.eyes.forEach(ey => ctx.move(ey, ey.position.x, 0.08, -1.36));
            e.eyelids.forEach(ld => ctx.move(ld, ld.position.x, 0.28, -1.4));
            ctx.add(hat, ctx.box(0.28, 0.95, 2.35, trimSteel), 0, 1.45, 0.05);
            ctx.add(hat, ctx.box(2.35, 0.28, 0.55, trimSteel), 0, 0.42, -1.16);
            [-1, 1].forEach(s => {
                ctx.add(hat, ctx.box(0.55, 1.25, 1.35, darkArmor), s * 1.15, -0.1, -0.35);
                ctx.add(hat, ctx.cone(0.28, 1.55, 5, trimSteel), s * 1.35, 1.25, -0.1, -0.25, 0, s * -0.65);
            });

            ctx.info.crownY = 2.05;
            ctx.info.haloY = 2.55;
            ctx.info.faceDZ = -0.35;
        }
    });

    // ------------------------------------------------------------------
    // 3. GODZILLA KRATOR - team-colored kaiju scales + matching glowing dorsal fins!
    // ------------------------------------------------------------------
    reg({
        id: 'godzilla', name: 'Godzilla Krator', icon: '🦖', desc: 'Scaly kaiju suit with ribbed belly, glowing atomic dorsal fins, and a massive tail.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const scaleDark = ctx.teamMat({ shade: 0.48, rough: 0.86 });
            const scaleMid = ctx.teamMat({ shade: 0.66, rough: 0.82 });
            const bellyCream = ctx.mat(0x9ca48a, { rough: 0.85 });
            const finGlow = ctx.teamGlow(1.55, { mix: 0xffffff, mixAmt: 0.35 });
            const finEdge = ctx.teamMat({ shade: 0.38, rough: 0.45 });
            const claw = ctx.mat(0xe7e2d4, { rough: 0.65 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.46 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex({ shade: 0.64 }));
            ctx.recolor(ctx.mats.light, ctx.teamHex({ shade: 0.78 }));
            p.spikes.forEach(sp => ctx.hide(sp));
            ctx.hide(p.core);

            for (let i = 0; i < 6; i++) {
                ctx.add(e.torsoGroup, ctx.box(2.2 - Math.abs(i - 2.5) * 0.22, 0.45, 0.5, bellyCream),
                    0, 0.55 + i * 0.52, -1.85 + Math.abs(i - 3) * 0.14);
            }

            const finData = [
                [0, 3.65, 1.55, 0.9, 1.2],
                [0, 2.85, 2.05, 1.35, 1.95],
                [0, 1.85, 2.15, 1.45, 2.2],
                [0, 0.9, 1.85, 1.1, 1.55]
            ];
            finData.forEach(f => {
                ctx.add(e.torsoGroup, ctx.cone(f[3] * 0.6, f[4], 4, finGlow), f[0], f[1], f[2], 1.15, 0, 0, [0.45, 1.0, 1.1]);
                [-0.58, 0.58].forEach(ox => {
                    ctx.add(e.torsoGroup, ctx.cone(f[3] * 0.35, f[4] * 0.68, 4, finEdge), ox, f[1] - 0.1, f[2] - 0.15, 1.15, 0, ox > 0 ? -0.3 : 0.3, [0.45, 1, 1]);
                });
            });

            // Tapered snout with a brow ridge down the middle
            ctx.add(e.headGroup, ctx.fused('kaijuSnout', scaleMid, G => [
                [G.refine(new THREE.BoxGeometry(1.5, 0.58, 0.8), { bevel: 0.2 }), [0, -0.22, -1.15]],
                [G.refine(new THREE.BoxGeometry(1.24, 0.5, 0.95), { bevel: 0.24 }), [0, -0.26, -1.65], [0, 0, 0], 1, 1.06],
                [G.refine(new THREE.BoxGeometry(0.34, 0.2, 1.3), { bevel: 0.3 }), [0, 0.06, -1.3], [0.12, 0, 0], 1, 0.9]
            ]));
            p.eyes.forEach(ey => ctx.move(ey, ey.position.x, 0.22, -1.12));
            e.eyelids.forEach(ld => ctx.move(ld, ld.position.x, 0.4, -1.16));
            [-0.45, 0.45].forEach(nx => {
                ctx.add(e.headGroup, ctx.box(0.2, 0.16, 0.25, scaleDark), nx * 0.78, 0.0, -1.98);
                ctx.add(e.headGroup, ctx.cone(0.14, 0.42, 4, claw), nx, -0.62, -1.9, Math.PI, 0, 0);
            });
            [-0.45, 0, 0.45].forEach(tx => {
                ctx.add(e.jawGroup, ctx.cone(0.14, 0.4, 4, claw), tx, 0.18, -1.02);
            });
            ctx.add(e.headGroup, ctx.cone(0.32, 0.9, 4, finGlow), 0, 1.2, 0.35, -0.35, 0, 0, [0.45, 1, 1]);
            claws(ctx, claw);
            [e.leftKnee, e.rightKnee].forEach(kn => {
                [-0.36, 0, 0.36].forEach(cx => {
                    ctx.add(kn, ctx.cone(0.18, 0.6, 4, claw), cx, -1.45, -0.85, -1.2, 0, 0);
                });
            });

            const tailSegs = [];
            let parent = ctx.add(e.pelvisGroup, ctx.group(), 0, -0.3, 0.95, 1.25, 0, 0);
            for (let i = 0; i < 6; i++) {
                const seg = ctx.group();
                seg.position.set(0, i === 0 ? 0 : 1.05, 0);
                seg.rotation.x = 0.08;
                const rBot = 0.92 - i * 0.13;
                const rTop = 0.78 - i * 0.12;
                ctx.put(seg, ctx.cyl(rTop, rBot, 1.15, 7, i % 2 ? scaleMid : scaleDark), 0, 0.55, 0);
                if (i < 5) {
                    ctx.put(seg, ctx.cone(0.32 - i * 0.04, 0.85 - i * 0.1, 4, finGlow), 0, 0.55, -rBot - 0.15, -1.35, 0, 0, [0.45, 1, 1]);
                }
                parent.add(seg);
                tailSegs.push(seg);
                parent = seg;
            }
            ctx.animate((t, dt, sp) => {
                tailSegs.forEach((s, i) => {
                    s.rotation.z = Math.sin(t * (2.0 + sp * 3.5) - i * 0.55) * (0.14 + sp * 0.1);
                });
                finGlow.emissiveIntensity = 1.25 + Math.sin(t * 3.5) * 0.45;
            });

            ctx.info.faceDZ = -0.65;
            ctx.info.crownY = 1.65;
            ctx.info.haloY = 2.15;
            ctx.info.backDZ = 0.85;
        }
    });

    // ------------------------------------------------------------------
    // 4. DEVIL - team-colored demon body, black curved horns & pointy tail!
    // ------------------------------------------------------------------
    reg({
        id: 'devil', name: 'Devil', icon: '😈', desc: 'Demon hide, black curved horns, goatee, and a whipping pointy spade tail.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const bodyDark = ctx.teamMat({ shade: 0.62, rough: 0.72 });
            const bodyMid = ctx.teamMat({ shade: 0.84, rough: 0.68 });
            const bodyLight = ctx.teamMat({ shade: 1.0, rough: 0.62 });
            const hornMat = ctx.mat(0x16110f, { rough: 0.35, metal: 0.25 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.6 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex({ shade: 0.82 }));
            ctx.recolor(ctx.mats.light, ctx.teamHex({ shade: 0.98 }));
            p.spikes.forEach(s => ctx.setMat(s, hornMat));
            p.fists.forEach(f => ctx.setMat(f, bodyLight));
            ctx.setMat(p.jaw, bodyMid);
            ctx.setMat(p.brow, bodyDark);

            [-1, 1].forEach(s => {
                ctx.add(e.headGroup, horn(ctx, s, hornMat, 1.95, 0.4), s * 0.72, 0.66, -0.2, -0.12, 0, s * -0.3);
                ctx.add(e.headGroup, ctx.cyl(0.42, 0.48, 0.22, 7, bodyDark), s * 0.74, 0.72, -0.2, -0.12, 0, s * -0.6);
            });
            ctx.add(e.jawGroup, ctx.cone(0.28, 0.9, 6, hornMat), 0, -0.78, -0.88, Math.PI - 0.25, 0, 0);
            [-1, 1].forEach(s => {
                ctx.add(e.headGroup, ctx.cone(0.24, 0.78, 5, bodyLight), s * 1.25, 0.15, 0, 0, 0, s * -1.35);
            });

            // Carved muscle lines across the chest and black claws
            const crease = ctx.teamMat({ shade: 0.36, rough: 0.8 });
            [-1, 1].forEach(s => {
                ctx.drape(e.torsoGroup, p.chest, -1, [[s * 0.1, 1.95, 0.05], [s * 0.7, 1.85, 0.16], [s * 1.3, 2.15, 0.05]], crease, { lift: 0.02, step: 0.3 });
            });
            ctx.drape(e.torsoGroup, p.chest, -1, [[0, 2.9, 0.04], [0, 2.3, 0.14], [0, 1.5, 0.05]], crease, { lift: 0.02, step: 0.3 });
            claws(ctx, hornMat, 0.48);

            const segs = [];
            let parent = ctx.add(e.pelvisGroup, ctx.group(), 0, -0.05, 0.88, 1.05, 0, 0);
            for (let i = 0; i < 7; i++) {
                const seg = ctx.group();
                seg.position.set(0, i === 0 ? 0 : 0.72, 0);
                seg.rotation.x = 0.14;
                const m = ctx.cyl(0.16 - i * 0.014, 0.19 - i * 0.014, 0.78, 6, bodyMid);
                m.position.y = 0.36;
                seg.add(m);
                parent.add(seg);
                segs.push(seg);
                parent = seg;
            }
            const spade = ctx.cone(0.55, 0.95, 4, hornMat);
            spade.position.set(0, 1.05, 0);
            spade.scale.set(1.1, 1, 0.3);
            parent.add(spade);
            ctx.animate((t, dt, sp) => {
                segs.forEach((s, i) => {
                    s.rotation.z = Math.sin(t * (2.5 + sp * 3.2) - i * 0.55) * (0.14 + sp * 0.12);
                    s.rotation.x = 0.12 + Math.sin(t * 1.5 - i * 0.4) * 0.06;
                });
            });

            ctx.info.crownY = 1.4;
            ctx.info.haloY = 1.95;
        }
    });

    // ------------------------------------------------------------------
    // 5. DEMON FIST - team-colored martial gi, spiky hair, glowing crest & chi aura!
    // ------------------------------------------------------------------
    reg({
        id: 'demon_fist', name: 'Demon Fist', icon: '🥋', desc: 'Torn martial gi, giant prayer beads, spiky hair, and glowing back crest.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const skin = ctx.mat(0x8c5638, { rough: 0.78 });
            const skinDark = ctx.mat(0x6c3e26, { rough: 0.82 });
            const gi = ctx.teamMat({ shade: 0.45, rough: 0.84 });
            const rope = ctx.mat(0xd6cfc0, { rough: 0.92 });
            const beadMat = ctx.teamMat({ shade: 0.52, rough: 0.42 });
            const hairMat = ctx.teamMat({ shade: 0.95, rough: 0.7, emissive: ctx.teamHex({ shade: 0.45 }), ei: 0.25 });
            const fistWrap = ctx.teamMat({ shade: 0.56, rough: 0.85 });
            const auraGlow = ctx.teamGlow(1.45, { transparent: true, opacity: 0.52 });
            const crestCss = ctx.teamCss({ mix: '#ffffff', mixAmt: 0.15 });
            const crestEmissive = ctx.teamHex();

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.42 }));
            ctx.recolor(ctx.mats.mid, 0x8c5638);
            ctx.recolor(ctx.mats.light, 0xa26646);
            [p.chest, p.belly, p.pelvis].forEach(m => ctx.setMat(m, gi));
            setAll(ctx, p.thighs, gi);
            setAll(ctx, p.calves, gi);
            setAll(ctx, p.upperArms, skin);
            setAll(ctx, p.forearms, skin);
            setAll(ctx, p.fists, skin);
            setAll(ctx, p.pauldrons, skinDark);
            ctx.setMat(p.cranium, skin);
            ctx.setMat(p.jaw, skin);
            ctx.setMat(p.brow, hairMat);
            p.spikes.forEach(sp => ctx.hide(sp));
            ctx.hide(p.core);

            // Open gi: bare chest and folded lapels that lie on the body
            const giFold = ctx.teamMat({ shade: 0.6, rough: 0.84 });
            ctx.drape(e.torsoGroup, p.chest, -1, [[0, 3.35, 2.0], [0, 2.2, 0.95], [0, 1.2, 0.08]], skin, { cols: 6, step: 0.2, lift: 0.02 });
            [-1, 1].forEach(s => {
                ctx.drape(e.torsoGroup, p.chest, -1, [[s * 1.1, 3.35, 0.42], [s * 0.58, 2.2, 0.42], [s * 0.05, 1.05, 0.3]], giFold, { step: 0.2, lift: s < 0 ? 0.1 : 0.06, thick: 0.16 });
                ctx.drape(e.torsoGroup, p.chest, -1, [[s * 0.06, 2.35, 0.03], [s * 0.42, 2.28, 0.1], [s * 0.6, 2.4, 0.03]], skinDark, { step: 0.2, lift: 0.035 });
            });
            // Knotted rope belt hugging the waist
            ctx.add(e.torsoGroup, ctx.torus(1.68, 0.22, rope, 7, 16), 0, 0.6, 0, Math.PI / 2, 0, 0);
            ctx.add(e.torsoGroup, ctx.ball(0.36, rope), 0, 0.6, -1.86, 0, 0, 0, [1.25, 0.9, 0.8]);
            [[-0.3, 1.45, 0.2], [0.26, 1.2, -0.16]].forEach(([x, l, lean]) => {
                const tail = ctx.add(e.torsoGroup, ctx.group(), x * 0.5, 0.55, -1.9, 0.12, 0, -lean);
                ctx.put(tail, ctx.cyl(0.14, 0.17, l, 6, rope), 0, -l / 2, 0);
                ctx.put(tail, ctx.cone(0.24, 0.42, 6, rope), 0, -l - 0.1, 0);
            });

            const chestFront = KVFGeo.surface(e.torsoGroup, [p.chest], -1);
            const beadCount = 14;
            for (let i = 0; i < beadCount; i++) {
                const a = (i / beadCount) * Math.PI * 2;
                const front = Math.max(0, -Math.cos(a));
                const x = Math.sin(a) * 1.55, y = 3.6 - front * front * 0.95;
                // Beads at the front hang against the chest; the rest ring the neck
                const z = front > 0.35 ? KVFGeo.reach(chestFront, [[x, y]], -1, -1.6) - 0.2 : Math.cos(a) * 1.35 - 0.1;
                ctx.add(e.torsoGroup, ctx.ball(0.36, beadMat), x, y, z, i, i * 2, 0);
            }

            const crestMat = ctx.tex(256, 256, (g, w, h) => {
                g.clearRect(0, 0, w, h);
                g.strokeStyle = crestCss;
                g.lineWidth = 22;
                g.lineCap = 'round';
                g.beginPath(); g.moveTo(58, 56); g.lineTo(198, 56); g.stroke();
                g.beginPath(); g.moveTo(42, 118); g.lineTo(214, 118); g.stroke();
                g.beginPath(); g.moveTo(128, 56); g.lineTo(128, 128); g.lineTo(52, 224); g.stroke();
                g.beginPath(); g.moveTo(128, 128); g.lineTo(204, 224); g.stroke();
            }, { transparent: true, emissive: crestEmissive, emissiveMap: true, ei: 1.8 });
            ctx.drape(e.torsoGroup, p.chest, 1, [[0, 3.25, 2.1], [0, 1.15, 2.1]], crestMat, { step: 0.2, lift: 0.05 });

            [e.leftElbow, e.rightElbow].forEach(el => {
                ctx.add(el, ctx.box(1.52, 0.85, 1.52, fistWrap), 0, -1.65, 0);
            });

            const hat = ctx.hat();
            const spikes = [
                [0, 1.15, 0.15, -0.35, 0, 0, 0.65, 1.3],
                [-0.65, 0.95, 0.25, -0.25, 0, 0.55, 0.52, 1.25],
                [0.65, 0.95, 0.25, -0.25, 0, -0.55, 0.52, 1.25],
                [-0.95, 0.45, 0.55, 0.15, 0, 1.1, 0.48, 1.2],
                [0.95, 0.45, 0.55, 0.15, 0, -1.1, 0.48, 1.2],
                [0, 0.6, 1.05, -1.15, 0, 0, 0.62, 1.35],
                [-0.55, 0.35, 0.95, -1.1, 0, 0.5, 0.48, 1.15],
                [0.55, 0.35, 0.95, -1.1, 0, -0.5, 0.48, 1.15]
            ];
            spikes.forEach(s => {
                ctx.add(hat, ctx.cone(s[6], s[7], 5, hairMat), s[0], s[1], s[2], s[3], s[4], s[5]);
            });
            ctx.add(hat, ctx.cyl(0.32, 0.34, 0.24, 8, rope), 0, 1.48, 0.22);
            ctx.add(hat, ctx.ball(0.46, hairMat), 0, 1.85, 0.25);

            const auras = [e.leftElbow, e.rightElbow].map(el =>
                ctx.loose(ctx.add(el, ctx.torus(1.25, 0.09, auraGlow, 6, 18), 0, -2.25, -0.1, Math.PI / 2, 0, 0))
            );
            ctx.animate((t) => {
                auras.forEach((a, i) => {
                    a.rotation.z = t * (i ? -3.5 : 3.5);
                    const sc = 0.88 + Math.sin(t * 5.0 + i) * 0.18;
                    a.scale.set(sc, sc, 1);
                });
            });

            ctx.info.crownY = 2.3;
            ctx.info.haloY = 2.75;
        }
    });

    // ------------------------------------------------------------------
    // 6. WW2 SAILOR - team-colored sailor dress uniform & white Dixie-cup hat
    // ------------------------------------------------------------------
    reg({
        id: 'sailor', name: 'WW2 Sailor', icon: '⚓', desc: 'Traditional sailor jumper, striped square collar, neckerchief, and white sailor cap.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const uniform = ctx.teamMat({ shade: 0.58, rough: 0.72 });
            const uniformDark = ctx.teamMat({ shade: 0.4, rough: 0.78 });
            const white = ctx.mat(0xf8fafc, { rough: 0.62 });
            const blackSilk = ctx.mat(0x0e0f14, { rough: 0.45 });
            const gold = ctx.metal(0xfacc15, { rough: 0.28 });
            const skin = ctx.mat(0xd9a882, { rough: 0.75 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.52 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex({ shade: 0.64 }));
            ctx.recolor(ctx.mats.light, 0xd9a882);
            [p.chest, p.belly, p.pelvis].forEach(m => ctx.setMat(m, uniform));
            setAll(ctx, p.upperArms, uniform);
            setAll(ctx, p.forearms, uniform);
            setAll(ctx, p.pauldrons, uniform);
            setAll(ctx, p.thighs, uniform);
            setAll(ctx, p.calves, uniformDark);
            setAll(ctx, p.fists, skin);
            ctx.setMat(p.cranium, skin);
            ctx.setMat(p.jaw, skin);
            ctx.setMat(p.brow, skin);
            p.spikes.forEach(sp => ctx.hide(sp));
            ctx.hide(p.core);

            // Striped undershirt, wide collar and silk neckerchief, all lying on the jumper
            ctx.drape(e.torsoGroup, p.chest, -1, [[0, 3.35, 1.7], [0, 2.05, 0.1]], white, { cols: 6, step: 0.2, lift: 0.02 });
            [2.95, 2.68, 2.42].forEach((y, i) => ctx.drape(e.torsoGroup, p.chest, -1, [[-0.55 + i * 0.15, y, 0.09], [0.55 - i * 0.15, y, 0.09]], uniform, { step: 0.2, lift: 0.04 }));
            [-1, 1].forEach(s => {
                ctx.drape(e.torsoGroup, p.chest, -1, [[s * 1.15, 3.4, 0.6], [s * 0.72, 2.7, 0.5], [s * 0.1, 1.95, 0.24]], uniformDark, { step: 0.2, lift: 0.08, thick: 0.14 });
                ctx.drape(e.torsoGroup, p.chest, -1, [[s * 1.3, 3.36, 0.09], [s * 0.86, 2.64, 0.09], [s * 0.16, 1.86, 0.07]], white, { step: 0.2, lift: 0.11 });
                ctx.drape(e.torsoGroup, [p.chest, p.belly], -1, [[s * 0.08, 1.95, 0.24], [s * 0.26, 1.5, 0.36], [s * 0.3, 0.95, 0.05]], blackSilk, { step: 0.2, lift: 0.12, thick: 0.14 });
            });
            ctx.drape(e.torsoGroup, p.chest, 1, [[0, 3.4, 2.5], [0, 1.85, 2.9]], uniformDark, { cols: 8, step: 0.2, lift: 0.07, thick: 0.14 });
            [1.95, 2.14].forEach(y => ctx.drape(e.torsoGroup, p.chest, 1, [[-1.3, y, 0.09], [1.3, y, 0.09]], white, { step: 0.25, lift: 0.1 }));
            [-1, 1].forEach(s => ctx.drape(e.torsoGroup, p.chest, 1, [[s * 1.18, 3.3, 0.09], [s * 1.3, 1.95, 0.09]], white, { step: 0.25, lift: 0.1 }));
            ctx.add(e.torsoGroup, ctx.box(0.42, 0.36, 0.3, blackSilk), 0, 2.02, KVFGeo.reach(KVFGeo.surface(e.torsoGroup, [p.chest], -1), [[0, 2.02]], -1, -1.9) - 0.1);

            [e.leftElbow, e.rightElbow].forEach(el => {
                ctx.add(el, ctx.box(1.48, 0.22, 1.48, white), 0, -1.75, 0);
                ctx.add(el, ctx.box(1.48, 0.14, 1.48, white), 0, -1.42, 0);
            });
            ctx.add(e.leftShoulder, ctx.box(0.14, 0.72, 0.2, gold), -0.72, -1.0, 0);
            ctx.add(e.leftShoulder, ctx.box(0.14, 0.18, 0.62, gold), -0.72, -0.82, 0);
            ctx.add(e.leftShoulder, ctx.torus(0.24, 0.08, gold, 5, 10, Math.PI), -0.72, -1.25, 0, 0, Math.PI / 2, Math.PI);

            const hat = ctx.hat();
            const cap = ctx.add(hat, ctx.group(), 0, 0.92, 0.02, -0.1, 0, -0.06);
            ctx.put(cap, ctx.cyl(1.42, 1.15, 0.72, 14, white), 0, 0.22, 0);
            ctx.put(cap, ctx.dome(1.05, white, 12), 0, 0.28, 0);
            ctx.put(cap, ctx.torus(1.22, 0.22, white, 7, 16), 0, 0.35, 0, Math.PI / 2, 0, 0);

            ctx.info.crownY = 2.0;
            ctx.info.haloY = 2.45;
        }
    });

    // ------------------------------------------------------------------
    // 7. HAZARD KRATOR - nuclear waste cracked giant with team-colored radioactive sludge!
    // ------------------------------------------------------------------
    reg({
        id: 'hazard', name: 'Hazard Krator', icon: '☢️', desc: 'Containment stone split open with glowing radioactive waste and hazard stripes.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const oozeOuterCss = ctx.teamCss();
            const oozeCoreCss = ctx.teamCss({ mix: '#ffffff', mixAmt: 0.55 });
            const rock = buildCrackMat(ctx, '#161b1c', oozeOuterCss, oozeCoreCss, 77);
            const ooze = ctx.teamGlow(1.85);
            const oozeBright = ctx.teamGlow(2.0, { mix: 0xffffff, mixAmt: 0.45 });
            const steel = ctx.metal(0x374151, { rough: 0.45 });

            const caution = ctx.tex(128, 128, (g, w, h) => {
                g.fillStyle = '#eab308';
                g.fillRect(0, 0, w, h);
                g.fillStyle = '#111827';
                for (let i = -w; i < w * 2; i += 32) {
                    g.beginPath();
                    g.moveTo(i, 0); g.lineTo(i + 16, 0);
                    g.lineTo(i - h + 16, h); g.lineTo(i - h, h);
                    g.closePath(); g.fill();
                }
            }, { rough: 0.55 });

            const trefoil = ctx.tex(128, 128, (g, w, h) => {
                g.fillStyle = '#eab308';
                g.beginPath(); g.arc(64, 64, 60, 0, Math.PI * 2); g.fill();
                g.strokeStyle = '#111827'; g.lineWidth = 8; g.stroke();
                g.fillStyle = '#111827';
                for (let k = 0; k < 3; k++) {
                    const a0 = k * (Math.PI * 2 / 3) - Math.PI / 6;
                    g.beginPath(); g.moveTo(64, 64);
                    g.arc(64, 64, 46, a0, a0 + Math.PI / 3);
                    g.closePath(); g.fill();
                }
                g.fillStyle = '#eab308';
                g.beginPath(); g.arc(64, 64, 15, 0, Math.PI * 2); g.fill();
                g.fillStyle = '#111827';
                g.beginPath(); g.arc(64, 64, 9, 0, Math.PI * 2); g.fill();
            }, { rough: 0.42 });

            ctx.recolor(ctx.mats.dark, 0x171d20);
            ctx.recolor(ctx.mats.mid, 0x222b2e);
            ctx.recolor(ctx.mats.light, 0x2e3b3f);
            [p.chest, p.belly, p.pelvis, p.cranium, p.jaw].forEach(m => ctx.setMat(m, rock));
            setAll(ctx, p.pauldrons, rock);
            setAll(ctx, p.upperArms, rock);
            setAll(ctx, p.forearms, rock);
            setAll(ctx, p.fists, rock);
            setAll(ctx, p.thighs, rock);
            setAll(ctx, p.calves, rock);
            setAll(ctx, p.spikes, ooze);

            // Round warning sign with a steel rim (its square corners used to show black)
            const sign = ctx.add(e.torsoGroup, ctx.group(), 0, 2.25, -1.92, -Math.PI / 2, 0, 0);
            ctx.put(sign, ctx.cyl(0.78, 0.78, 0.2, 18, steel), 0, -0.03, 0);
            ctx.put(sign, ctx._mesh(new THREE.CircleGeometry(0.68, 20), trefoil), 0, 0.085, 0, -Math.PI / 2, 0, 0);
            // Ooze running out from behind the sign and dripping down
            [-1, 1].forEach(s => {
                ctx.drape(e.torsoGroup, p.chest, -1, [[s * 0.6, 2.5, 0.22], [s * 1.0, 2.8, 0.26], [s * 1.35, 2.6, 0.2], [s * 1.6, 2.85, 0.05]], ooze, { lift: 0.05, step: 0.3 });
                ctx.drape(e.torsoGroup, p.chest, -1, [[s * 0.55, 1.95, 0.2], [s * 0.85, 1.7, 0.24], [s * 0.8, 1.35, 0.1]], ooze, { lift: 0.05, step: 0.3 });
            });
            ctx.drape(e.torsoGroup, [p.chest, p.belly], -1, [[0, 1.6, 0.34], [0.06, 1.2, 0.24], [0, 0.75, 0.3], [0, 0.45, 0.06]], ooze, { lift: 0.06, step: 0.2 });
            [e.leftElbow, e.rightElbow].forEach(el => {
                ctx.add(el, ctx.box(1.5, 0.55, 1.5, caution), 0, -0.5, 0);
            });
            const barrel = ctx.add(e.torsoGroup, ctx.group(), 0.25, 2.3, 2.05, 0.25, 0, -0.45);
            ctx.put(barrel, ctx.cyl(0.85, 0.85, 2.2, 10, caution), 0, 0, 0);
            ctx.put(barrel, ctx.cyl(0.88, 0.88, 0.22, 10, steel), 0, 0.6, 0);
            ctx.put(barrel, ctx.cyl(0.88, 0.88, 0.22, 10, steel), 0, -0.6, 0);
            ctx.put(barrel, ctx.ball(0.72, ooze), 0, 1.15, 0, 0, 0, 0, [1, 0.55, 1]);

            const bubbles = [];
            for (let i = 0; i < 8; i++) {
                const a = (i / 8) * Math.PI * 2;
                const b = ctx.loose(ctx.add(e.torsoGroup, ctx.ball(0.24, i % 2 ? oozeBright : ooze),
                    Math.cos(a) * 2.6, 1.0, Math.sin(a) * 2.3));
                bubbles.push({ m: b, a, r: 2.3 + (i % 3) * 0.45, ph: i * 0.9 });
            }
            ctx.animate((t) => {
                ooze.emissiveIntensity = 1.45 + Math.sin(t * 4.5) * 0.45;
                bubbles.forEach(b => {
                    const cyc = (t * 0.48 + b.ph) % 1;
                    b.m.position.set(Math.cos(b.a + t * 0.4) * b.r, 0.5 + cyc * 4.0, Math.sin(b.a + t * 0.4) * b.r);
                    b.m.scale.setScalar(0.55 + Math.sin(cyc * Math.PI) * 0.8);
                });
            });

            ctx.info.crownY = 1.4;
            ctx.info.haloY = 1.95;
            ctx.info.backDZ = 1.0;
        }
    });

    // ------------------------------------------------------------------
    // 8. SANTA KRATOR - big jolly fat Santa giant in team-colored Santa suit!
    // ------------------------------------------------------------------
    reg({
        id: 'santa', name: 'Santa Krator', icon: '🎅', desc: 'A huge jolly round Santa giant with rosy cheeks, big white beard, and toy sack.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const suit = ctx.teamMat({ shade: 0.86, rough: 0.78 });
            const whiteFur = ctx.mat(0xfafaf9, { rough: 0.95 });
            const black = ctx.mat(0x14151a, { rough: 0.48 });
            const gold = ctx.metal(0xfacc15, { rough: 0.25 });
            const skin = ctx.mat(0xf2bfa0, { rough: 0.72 });
            const rosy = ctx.mat(0xf472b6, { rough: 0.65 });
            const sackBrown = ctx.mat(0x85532c, { rough: 0.92 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.8 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex({ shade: 0.88 }));
            ctx.recolor(ctx.mats.light, 0xf2bfa0);
            [p.chest, p.belly, p.pelvis].forEach(m => ctx.setMat(m, suit));
            setAll(ctx, p.pauldrons, suit);
            setAll(ctx, p.upperArms, suit);
            setAll(ctx, p.forearms, suit);
            setAll(ctx, p.thighs, suit);
            setAll(ctx, p.calves, black);
            setAll(ctx, p.fists, black);
            ctx.setMat(p.cranium, skin);
            ctx.setMat(p.jaw, whiteFur);
            ctx.setMat(p.brow, whiteFur);
            p.spikes.forEach(sp => ctx.hide(sp));
            ctx.hide(p.core);

            const tum = ctx.add(e.torsoGroup, ctx.sphere(2.55, suit, 12, 10), 0, 1.48, -0.45, 0, 0, 0, [1.18, 0.92, 1.12]);
            ctx.add(e.torsoGroup, ctx.cyl(3.02, 3.05, 0.52, 16, black), 0, 1.12, -0.45, 0, 0, 0, [1.0, 1.0, 0.96]);
            ctx.add(e.torsoGroup, ctx.box(1.15, 0.92, 0.35, gold), 0, 1.12, -3.32);
            ctx.add(e.torsoGroup, ctx.box(0.55, 0.5, 0.38, black), 0, 1.12, -3.34);
            ctx.drape(e.torsoGroup, [tum, p.chest], -1, [[0, 3.4, 0.56], [0, 0.2, 0.56]], whiteFur, { cols: 3, step: 0.3, lift: 0.14, thick: 0.3 }); // fur trim follows the belly
            ctx.add(e.torsoGroup, ctx.torus(2.55, 0.36, whiteFur, 7, 16), 0, 0.15, -0.35, Math.PI / 2, 0, 0);
            ctx.add(e.torsoGroup, ctx.torus(1.72, 0.34, whiteFur, 7, 14), 0, 3.22, -0.12, Math.PI / 2, 0, 0);
            [e.leftElbow, e.rightElbow].forEach(el => {
                ctx.add(el, ctx.box(1.62, 0.55, 1.62, whiteFur), 0, -1.7, 0);
            });
            [e.leftKnee, e.rightKnee].forEach(kn => {
                ctx.add(kn, ctx.box(1.48, 0.42, 1.58, whiteFur), 0, -0.15, 0);
            });

            ctx.add(e.headGroup, ctx.ball(0.28, rosy), 0, -0.18, -1.16);
            [-0.72, 0.72].forEach(cx => {
                ctx.add(e.headGroup, ctx.ball(0.25, rosy), cx, -0.22, -1.04, 0, 0, 0, [1.15, 0.75, 0.5]);
            });
            // Big beard that spills over the belly (it used to be hidden inside it)
            ctx.add(e.jawGroup, ctx.fused('santaBeard', whiteFur, G => {
                const lock = (r, seed) => G.loft([[0, 0.1, 0.2, r * 0.7], [0, -0.35, -0.65, r], [0, -0.8, -1.45, r * 0.85], [0, -1.35, -1.85, r * 0.5], [0, -1.8, -1.95, 0]], 6, { tone: 0.05, seed });
                return [
                    [lock(0.62, 1), [0, -0.12, -0.55], [0, 0, 0], [1.15, 1.05, 1]],
                    [lock(0.5, 2), [-0.55, -0.02, -0.5], [0, 0.16, -0.12], [1, 0.82, 0.95], 0.95],
                    [lock(0.5, 3), [0.55, -0.02, -0.5], [0, -0.16, 0.12], [1, 0.82, 0.95], 0.95],
                    [G.loft([[0, 0, 0, 0.12], [0.35, 0.02, 0, 0.24], [0.75, -0.12, 0.08, 0.17], [1.0, 0.02, 0.18, 0]], 6), [0, 0.1, -1.18], [0, 0, 0], 1, 1.04],
                    [G.loft([[0, 0, 0, 0.12], [-0.35, 0.02, 0, 0.24], [-0.75, -0.12, 0.08, 0.17], [-1.0, 0.02, 0.18, 0]], 6), [0, 0.1, -1.18], [0, 0, 0], 1, 1.04]
                ];
            }));
            const sack = ctx.add(e.torsoGroup, ctx.group(), 0.75, 2.1, 2.0, 0.2, 0, -0.25);
            ctx.put(sack, ctx.ball(1.55, sackBrown, 1), 0, 0, 0, 0, 0, 0, [0.95, 1.15, 0.85]);
            ctx.put(sack, ctx.cyl(0.6, 0.42, 0.5, 8, sackBrown), 0, 1.75, 0);
            ctx.put(sack, ctx.torus(0.45, 0.12, gold, 6, 12), 0, 1.5, 0, Math.PI / 2, 0, 0);

            const hat = ctx.hat();
            ctx.add(hat, CosmeticsFactory.buildSantaHat(4.2, suit, whiteFur), 0, 0.85, 0.05, 0, 0, 0, 4.2);

            ctx.info.crownY = 2.75;
            ctx.info.haloY = 3.25;
            ctx.info.chestDZ = -1.6;
            ctx.info.backDZ = 1.4;
        }
    });

    // ------------------------------------------------------------------
    // 9. WENDIGO KRATOR - team-colored cursed beast hide + bleached deer skull & antlers!
    // ------------------------------------------------------------------
    reg({
        id: 'wendigo', name: 'Wendigo Krator', icon: '🦌', desc: 'Cursed forest beast wearing a bleached deer skull with towering antlers.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const hide = ctx.teamMat({ shade: 0.46, rough: 0.94 });
            const pelt = ctx.teamMat({ shade: 0.64, rough: 0.96 });
            const bone = ctx.mat(0xe7dfd0, { rough: 0.62 });
            const boneAged = ctx.mat(0xc9bda6, { rough: 0.72 });
            const socket = ctx.basic(0x09080a);
            const antlerMat = ctx.mat(0x8a7962, { rough: 0.78 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.38 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex({ shade: 0.52 }));
            ctx.recolor(ctx.mats.light, ctx.teamHex({ shade: 0.66 }));
            [p.chest, p.belly, p.pelvis].forEach(m => ctx.setMat(m, hide));
            setAll(ctx, p.pauldrons, pelt);
            setAll(ctx, p.spikes, boneAged);
            ctx.hide(p.brow);

            ctx.add(e.torsoGroup, ctx.box(0.42, 2.35, 0.4, bone), 0, 2.1, -1.92);
            for (let i = 0; i < 4; i++) {
                [-1, 1].forEach(s => {
                    ctx.add(e.torsoGroup, ctx.torus(1.45, 0.16, bone, 5, 10, Math.PI * 0.7),
                        s * 0.15, 1.35 + i * 0.52, -0.7, Math.PI / 2, 0, s > 0 ? -Math.PI * 0.85 : Math.PI * 0.15);
                });
            }
            ctx.add(e.torsoGroup, ctx.cyl(2.0, 2.75, 0.85, 9, pelt), 0, 3.25, 0.1);
            claws(ctx, bone, 0.85);
            // Ragged pelt: two rows of shaggy tufts hanging off the shoulders
            ctx.add(e.torsoGroup, ctx.fused('wendigoPelt', pelt, G => {
                const tuft = G.refine(new THREE.ConeGeometry(0.42, 1.25, 4), { bevel: 0.04, tone: 0.1 }), parts = [];
                for (let row = 0; row < 2; row++) {
                    for (let i = 0; i < 15; i++) {
                        const a = (i + row * 0.5) / 15 * Math.PI * 2, r = 2.5 - row * 0.4, h = G.hash(i, row, 5);
                        parts.push([tuft, [Math.cos(a) * r, 2.72 + row * 0.42, 0.1 + Math.sin(a) * r], [Math.PI - 0.35, Math.PI / 2 - a, 0, 'YXZ'], [1, 0.75 + h * 0.5, 0.6], 0.8 + h * 0.4]);
                    }
                }
                return parts;
            }));

            ctx.setMat(p.cranium, bone);
            ctx.setMat(p.jaw, boneAged);
            ctx.add(e.headGroup, ctx.box(1.5, 1.05, 1.3, bone), 0, 0.2, -0.55);
            // Slim deer muzzle, low enough to leave the glowing eyes in view
            ctx.add(e.headGroup, ctx.loft([[0, -0.2, -0.95, 0.54], [0, -0.28, -1.5, 0.47], [0, -0.36, -2.05, 0.4], [0, -0.4, -2.45, 0.34]], 7, bone));
            [-0.13, 0.13].forEach(nx => ctx.add(e.headGroup, ctx.box(0.15, 0.26, 0.2, socket), nx, -0.34, -2.42, 0, 0, nx * -1.6));
            [-0.5, 0.5].forEach(ex => {
                ctx.add(e.headGroup, ctx.box(0.58, 0.54, 0.22, socket), ex, 0.08, -1.16);
                ctx.add(e.headGroup, ctx.box(0.65, 0.14, 0.45, bone), ex, 0.42, -1.15);
            });
            p.eyes.forEach(ey => ctx.move(ey, ey.position.x, 0.08, -1.24));
            [-0.38, -0.14, 0.14, 0.38].forEach(tx => {
                ctx.add(e.headGroup, ctx.cone(0.11, 0.35, 4, boneAged), tx * 0.85, -0.8, -1.95 + Math.abs(tx) * 0.5, Math.PI, 0, 0);
            });

            const hat = ctx.hat();
            [-1, 1].forEach(s => {
                const a = ctx.add(hat, ctx.group(), s * 0.62, 0.85, 0.05, -0.18, 0, s * -0.58);
                // One curved beam with tines branching off it
                ctx.put(a, ctx.loft([[0, 0, 0, 0.27], [s * -0.05, 0.8, 0.12, 0.2], [s * 0.12, 1.6, 0.1, 0.17], [s * 0.42, 2.4, -0.15, 0.13], [s * 0.55, 3.15, -0.5, 0.08], [s * 0.5, 3.7, -0.85, 0]], 6, antlerMat));
                ctx.put(a, ctx.fused('wendigoTines' + s, boneAged, G => {
                    const tine = (l) => G.loft([[0, 0, 0, 0.12], [0, l * 0.45, -0.1, 0.09], [0, l, -0.02, 0]], 5);
                    return [
                        [tine(1.05), [s * -0.03, 0.85, 0], [-0.95, 0, s * 0.25]],
                        [tine(1.15), [s * 0.12, 1.6, 0.05], [-0.35, 0, s * 0.6]],
                        [tine(1.0), [s * 0.4, 2.35, -0.12], [0.1, 0, s * -0.85]],
                        [tine(0.8), [s * 0.52, 2.95, -0.4], [0.35, 0, s * 0.45]]
                    ];
                }));
            });

            ctx.info.faceDZ = -0.85;
            ctx.info.crownY = 1.6;
            ctx.info.haloY = 2.4;
        }
    });

    // ------------------------------------------------------------------
    // 10. SPARTAN KRATOR - team-colored metallic Greek armor, cape, crest & shield!
    // ------------------------------------------------------------------
    reg({
        id: 'spartan', name: 'Spartan Krator', icon: '⚔️', desc: 'Forged Greek Spartan cuirass, crested Corinthian helm, battle cape, and lambda shield.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const armor = ctx.teamMetal({ mix: 0xd4a353, mixAmt: 0.26, rough: 0.28, metal: 0.46, ei: 0.16 });
            const armorDark = ctx.teamMetal({ shade: 0.62, mix: 0x8a5a1e, mixAmt: 0.24, rough: 0.36, metal: 0.44, ei: 0.1 });
            const capeMat = ctx.teamMat({ shade: 0.74, rough: 0.72, side: THREE.DoubleSide });
            const leather = ctx.mat(0x4a2c18, { rough: 0.85 });
            const skin = ctx.mat(0xb67a52, { rough: 0.78 });
            const shieldBg = ctx.teamCss({ mix: '#c88a32', mixAmt: 0.28 });
            const lambdaCss = ctx.teamCss({ shade: 0.45 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.62 }));
            ctx.recolor(ctx.mats.mid, 0xb67a52);
            ctx.recolor(ctx.mats.light, ctx.teamHex({ mix: 0xd4a353, mixAmt: 0.26 }));
            ctx.setMat(p.chest, armor);
            ctx.setMat(p.belly, armor);
            ctx.setMat(p.pelvis, leather);
            setAll(ctx, p.pauldrons, armor);
            setAll(ctx, p.upperArms, skin);
            setAll(ctx, p.forearms, armor);
            setAll(ctx, p.fists, skin);
            setAll(ctx, p.thighs, skin);
            setAll(ctx, p.calves, armor);
            ctx.setMat(p.cranium, skin);
            ctx.setMat(p.jaw, skin);
            p.spikes.forEach(sp => ctx.hide(sp));
            ctx.hide(p.core);

            [-0.9, 0.9].forEach(px => {
                ctx.add(e.torsoGroup, ctx.box(1.35, 1.05, 0.65, armor), px, 2.55, -1.85);
            });
            for (let r = 0; r < 2; r++) {
                [-0.52, 0.52].forEach(ax => {
                    ctx.add(e.torsoGroup, ctx.box(0.75, 0.48, 0.42, armorDark), ax, 1.55 - r * 0.56, -1.75);
                });
            }
            for (let i = 0; i < 10; i++) {
                const a = (i / 10) * Math.PI * 2;
                ctx.add(e.pelvisGroup, ctx.box(0.5, 1.35, 0.16, leather), Math.cos(a) * 1.45, -0.55, Math.sin(a) * 1.15, 0, -a + Math.PI / 2, 0);
                ctx.add(e.pelvisGroup, ctx.box(0.3, 0.24, 0.24, armor), Math.cos(a) * 1.45, -1.0, Math.sin(a) * 1.15, 0, -a + Math.PI / 2, 0);
            }

            const capePiv = ctx.add(e.torsoGroup, ctx.group(), 0, 3.35, 1.85, -0.18, 0, 0);
            const fold = { cols: 10, rows: 9, flare: 0.22, fold: 0.045, belly: 0.03 };
            ctx.put(capePiv, ctx.cloth(3.1, 4.6, capeMat, fold), 0, 0, 0);
            ctx.put(capePiv, ctx.cloth(3.12, 4.62, ctx.teamMetal({ mix: 0xd4a353, mixAmt: 0.4, side: THREE.DoubleSide }), Object.assign({ from: 8, lift: 0.03 }, fold)), 0, 0, 0);
            ctx.put(capePiv, ctx.box(3.0, 0.26, 0.24, armor), 0, 0, 0);
            [-1.35, 1.35].forEach(cx => {
                ctx.add(e.torsoGroup, ctx.ball(0.36, armor), cx, 3.48, -1.3);
            });

            ctx.add(e.pelvisGroup, ctx.cyl(1.62, 1.66, 0.34, 10, armorDark), 0, 0.12, 0, 0, 0, 0, [1, 1, 0.82]);

            const shieldTex = ctx.tex(256, 256, (g, w, h) => {
                g.fillStyle = shieldBg;
                g.fillRect(0, 0, w, h);
                g.strokeStyle = '#6b4212'; g.lineWidth = 22;
                g.beginPath(); g.arc(128, 128, 114, 0, Math.PI * 2); g.stroke();
                g.strokeStyle = lambdaCss; g.lineWidth = 28; g.lineCap = 'square';
                g.beginPath(); g.moveTo(64, 198); g.lineTo(128, 52); g.lineTo(192, 198); g.stroke();
            }, { rough: 0.3, metal: 0.4 });
            const sh = ctx.add(e.leftElbow, ctx.group(), -0.95, -1.15, -0.1, 0, 0, Math.PI / 2);
            ctx.put(sh, ctx.cyl(1.65, 1.65, 0.24, 16, shieldTex), 0, 0, 0);
            ctx.put(sh, ctx.torus(1.62, 0.14, armorDark, 6, 16), 0, 0.08, 0, Math.PI / 2, 0, 0);

            const hat = ctx.hat();
            ctx.add(hat, ctx.dome(1.38, armor, 12), 0, 0.45, 0.02);
            ctx.add(hat, ctx.cyl(1.36, 1.42, 0.9, 12, armor), 0, 0.08, 0.15);
            ctx.add(hat, ctx.box(0.24, 0.85, 0.35, armor), 0, 0.0, -1.25);
            [-1, 1].forEach(s => {
                ctx.add(hat, ctx.box(0.58, 1.1, 1.15, armor), s * 1.0, -0.25, -0.68);
            });
            ctx.add(hat, ctx.box(0.28, 0.45, 1.6, armorDark), 0, 1.85, 0.05);
            for (let i = 0; i < 7; i++) {
                const a = -0.7 + (i / 6) * 1.85;
                ctx.add(hat, ctx.box(0.36, 0.95, 0.62, capeMat),
                    0, 1.65 + Math.cos(a) * 0.95, 0.1 + Math.sin(a) * 1.35, a, 0, 0);
            }

            ctx.animate((t, dt, sp) => {
                const target = -0.16 - sp * 0.52 - Math.sin(t * (3.5 + sp * 6)) * (0.05 + sp * 0.1);
                capePiv.rotation.x += (target - capePiv.rotation.x) * Math.min(1, dt * 8);
            });

            ctx.info.faceDZ = -0.25;
            ctx.info.crownY = 2.95;
            ctx.info.haloY = 3.4;
            ctx.info.backDZ = 0.3;
        }
    });

    // ------------------------------------------------------------------
    // 11. FOOTBALL PLAYER - team-colored jersey #99 + glossy helmet with 'K' on both sides!
    // ------------------------------------------------------------------
    reg({
        id: 'football', name: 'Football Player', icon: '🏈', desc: 'Team-colored linebacker jersey #99, giant pads, and helmet with a "K" on both sides.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const jersey = ctx.teamMat({ shade: 0.78, rough: 0.65 });
            const helmGloss = ctx.teamMat({ shade: 0.82, rough: 0.24, metal: 0.24 });
            const cleatDark = ctx.mat(0x14151a, { rough: 0.65 });
            const white = ctx.mat(0xf8fafc, { rough: 0.55 });
            const gold = ctx.metal(0xfacc15, { rough: 0.28 });
            const cage = ctx.metal(0x9ca3af, { rough: 0.3, metal: 0.48, ei: 0.12 });
            const skin = ctx.mat(0x7c5c46, { rough: 0.78 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.72 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex({ shade: 0.85 }));
            ctx.recolor(ctx.mats.light, 0xf8fafc);
            [p.chest, p.belly, p.pelvis].forEach(m => ctx.setMat(m, jersey));
            setAll(ctx, p.pauldrons, jersey);
            setAll(ctx, p.upperArms, jersey);
            setAll(ctx, p.forearms, skin);
            setAll(ctx, p.fists, white);
            setAll(ctx, p.thighs, white);
            setAll(ctx, p.calves, cleatDark);
            ctx.setMat(p.cranium, skin);
            ctx.setMat(p.jaw, skin);
            p.spikes.forEach(sp => ctx.hide(sp));
            ctx.hide(p.core);

            // Shoulder pads: sloped caps instead of one flat slab
            ctx.add(e.torsoGroup, ctx.fused('pads', jersey, G => [
                [G.refine(new THREE.BoxGeometry(3.4, 1.35, 2.75), { bevel: 0.2 }), [0, 3.05, 0]],
                [G.refine(new THREE.BoxGeometry(2.0, 1.25, 2.6), { bevel: 0.26 }), [-1.75, 3.02, 0], [0, 0, 0.12]],
                [G.refine(new THREE.BoxGeometry(2.0, 1.25, 2.6), { bevel: 0.26 }), [1.75, 3.02, 0], [0, 0, -0.12]]
            ]));
            [-1, 1].forEach(s => {
                ctx.add(e.torsoGroup, ctx.box(0.55, 0.22, 2.7, white), s * 1.95, 3.58, 0, 0, 0, s * -0.12);
                ctx.add(e.torsoGroup, ctx.box(0.24, 0.25, 2.72, gold), s * 1.95, 3.58, 0, 0, 0, s * -0.12);
                const sh = s < 0 ? e.leftShoulder : e.rightShoulder;
                ctx.add(sh, ctx.box(1.22, 0.22, 1.22, white), s * 0.15, -1.4, 0);
                ctx.add(sh, ctx.box(1.22, 0.14, 1.22, gold), s * 0.15, -1.68, 0);
            });
            const numMat = ctx.tex(256, 256, (g, w, h) => {
                g.clearRect(0, 0, w, h);
                g.fillStyle = '#ffffff';
                g.strokeStyle = '#111827';
                g.lineWidth = 10;
                g.font = '900 165px sans-serif';
                g.textAlign = 'center';
                g.textBaseline = 'middle';
                g.strokeText('99', w / 2, h / 2 + 6);
                g.fillText('99', w / 2, h / 2 + 6);
            }, { transparent: true, rough: 0.45 });
            // Printed on the jersey itself (used to be floating plates)
            ctx.drape(e.torsoGroup, p.chest, -1, [[0, 2.78, 2.0], [0, 1.1, 2.0]], numMat, { step: 0.2, lift: 0.05, flipU: true });
            ctx.drape(e.torsoGroup, p.chest, 1, [[0, 2.78, 2.0], [0, 1.1, 2.0]], numMat, { step: 0.2, lift: 0.05 });
            ctx.add(e.pelvisGroup, ctx.box(2.56, 0.3, 1.76, gold), 0, 0.42, 0);

            const hat = ctx.hat();
            ctx.add(hat, ctx.dome(1.48, helmGloss, 14), 0, 0.28, 0.05);
            ctx.add(hat, ctx.cyl(1.48, 1.4, 1.05, 14, helmGloss), 0, -0.22, 0.35, 0, 0, 0, [1.0, 1.0, 0.78]);
            [-1, 1].forEach(s => {
                ctx.add(hat, ctx.box(0.42, 0.95, 1.05, helmGloss), s * 1.22, -0.28, -0.28);
            });
            ctx.add(hat, ctx.torus(1.49, 0.13, white, 5, 18, Math.PI * 1.15), 0, 0.28, 0.05, 0, Math.PI / 2, -0.2);
            ctx.add(hat, ctx.torus(1.5, 0.055, gold, 5, 18, Math.PI * 1.15), 0, 0.28, 0.05, 0, Math.PI / 2, -0.2);
            ctx.add(hat, ctx.torus(0.95, 0.085, cage, 6, 14, Math.PI), 0, -0.18, -0.82, Math.PI / 2, 0, Math.PI);
            ctx.add(hat, ctx.torus(0.92, 0.085, cage, 6, 14, Math.PI), 0, -0.52, -0.8, Math.PI / 2, 0, Math.PI);
            [-0.4, 0, 0.4].forEach(bx => {
                ctx.add(hat, ctx.cyl(0.065, 0.065, 0.7, 6, cage), bx, -0.35, -1.7);
            });
            const leftK = buildLetterK(ctx, white, 0.95);
            ctx.add(hat, leftK, -1.47, 0.62, 0.08, 0, -Math.PI / 2, 0);
            const rightK = buildLetterK(ctx, white, 0.95);
            ctx.add(hat, rightK, 1.47, 0.62, 0.08, 0, Math.PI / 2, 0);

            ctx.info.faceDZ = -0.65;
            ctx.info.crownY = 1.95;
            ctx.info.haloY = 2.45;
        }
    });

    // ------------------------------------------------------------------
    // 12. BUFFALO KRATOR - team-colored shaggy buffalo fur hump & hide!
    // ------------------------------------------------------------------
    reg({
        id: 'buffalo', name: 'Buffalo Krator', icon: '🐂', desc: 'Shaggy bison fur hump, curved horns, snout with gold nose ring, hooves, and tufted tail.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const furDark = ctx.teamMat({ shade: 0.46, mix: 0x2f1d12, mixAmt: 0.18, rough: 0.96 });
            const furShag = ctx.teamMat({ shade: 0.62, mix: 0x462b1a, mixAmt: 0.16, rough: 0.95 });
            const hide = ctx.teamMat({ shade: 0.78, mix: 0x6b472b, mixAmt: 0.15, rough: 0.88 });
            const hoof = ctx.mat(0x161414, { rough: 0.45 });
            const horn = ctx.mat(0xd6ccb8, { rough: 0.55 });
            const nostril = ctx.mat(0x4a3b36, { rough: 0.5 });
            const gold = ctx.metal(0xfacc15, { rough: 0.25 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.44 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex({ shade: 0.62 }));
            ctx.recolor(ctx.mats.light, ctx.teamHex({ shade: 0.78 }));
            ctx.setMat(p.chest, furDark);
            ctx.setMat(p.belly, hide);
            ctx.setMat(p.pelvis, hide);
            setAll(ctx, p.pauldrons, furDark);
            setAll(ctx, p.upperArms, furShag);
            setAll(ctx, p.forearms, hide);
            setAll(ctx, p.fists, hoof);
            setAll(ctx, p.thighs, hide);
            setAll(ctx, p.calves, hoof);
            ctx.setMat(p.cranium, furDark);
            ctx.setMat(p.jaw, furShag);
            p.spikes.forEach(sp => ctx.hide(sp));
            ctx.hide(p.core);

            ctx.add(e.torsoGroup, ctx.ball(2.3, furDark, 1), 0, 3.25, 0.65, 0, 0, 0, [1.2, 0.95, 1.05]);
            const r = ctx.rng(33);
            for (let i = 0; i < 16; i++) {
                const a = (i / 16) * Math.PI * 2;
                ctx.add(e.torsoGroup, ctx.ball(0.75 + r() * 0.35, i % 2 ? furDark : furShag),
                    Math.cos(a) * 2.25, 2.3 + (r() - 0.5) * 1.4, Math.sin(a) * 1.65);
            }
            // Shaggy coat over the hump
            ctx.add(e.torsoGroup, ctx.fused('bisonShag', furShag, G => {
                const tuft = G.refine(new THREE.ConeGeometry(0.42, 1.15, 4), { bevel: 0.04, tone: 0.1 }), parts = [];
                for (let row = 0; row < 5; row++) {
                    const phi = 0.5 + row * 0.36, n = 7 + row * 2;
                    for (let i = 0; i < n; i++) {
                        const a = (i + (row % 2) * 0.5) / n * Math.PI * 1.25 - 0.125 * Math.PI, h = G.hash(i, row, 9);
                        const x = Math.cos(a) * Math.sin(phi) * 2.62, z = 0.65 + Math.sin(a) * Math.sin(phi) * 2.28, y = 3.25 + Math.cos(phi) * 2.05;
                        parts.push([tuft, [x, y - 0.2, z], [Math.PI - 0.55, Math.PI / 2 - a, 0, 'YXZ'], [1, 0.8 + h * 0.5, 0.55], 0.72 + h * 0.5]);
                    }
                }
                return parts;
            }));
            [e.leftShoulder, e.rightShoulder].forEach((sh, idx) => {
                const s = idx === 0 ? -1 : 1;
                ctx.add(sh, ctx.ball(1.15, furDark), s * 0.2, 0.35, 0);
                ctx.add(sh, ctx.ball(0.85, furShag), s * 0.2, -1.65, 0);
            });

            ctx.add(e.headGroup, ctx.box(1.5, 0.75, 1.15, hoof), 0, -0.4, -1.35);
            p.eyes.forEach(ey => ctx.move(ey, ey.position.x, 0.16, -1.16));
            e.eyelids.forEach(ld => ctx.move(ld, ld.position.x, 0.35, -1.2));
            [-0.42, 0.42].forEach(nx => {
                ctx.add(e.headGroup, ctx.ball(0.16, nostril), nx, -0.32, -1.88);
            });
            ctx.add(e.headGroup, ctx.torus(0.32, 0.08, gold, 6, 14), 0, -0.82, -1.9, 0.25, 0, 0);
            ctx.add(e.headGroup, ctx.ball(1.3, furDark), 0, 0.72, 0.05, 0, 0, 0, [1.15, 0.75, 1.05]);
            ctx.add(e.jawGroup, ctx.cone(0.68, 1.3, 6, furDark), 0, -0.95, -0.82, Math.PI - 0.15, 0, 0);
            [-1, 1].forEach(s => {
                ctx.add(e.headGroup, ctx.box(0.95, 0.42, 0.38, furShag), s * 1.45, 0.15, 0.05, 0, 0, s * -0.45);
                // Horn sweeps out, then up to a dark tip
                ctx.add(e.headGroup, ctx.loft([[0, 0, 0, 0.36], [s * 0.45, 0.02, -0.02, 0.33], [s * 0.85, 0.22, -0.05, 0.27], [s * 1.08, 0.58, -0.1, 0.2]], 7, horn), s * 1.0, 0.75, -0.15);
                ctx.add(e.headGroup, ctx.loft([[s * 1.07, 0.55, -0.1, 0.205], [s * 1.14, 0.95, -0.17, 0.12], [s * 1.06, 1.4, -0.26, 0]], 7, hoof), s * 1.0, 0.75, -0.15);
            });

            const tail = ctx.add(e.pelvisGroup, ctx.group(), 0, -0.1, 0.95, 0.45, 0, 0);
            ctx.put(tail, ctx.cyl(0.14, 0.18, 2.2, 6, hide), 0, -1.1, 0.2, -0.35, 0, 0);
            ctx.put(tail, ctx.ball(0.45, furDark), 0, -2.25, 0.55, 0, 0, 0, [0.8, 1.35, 0.8]);
            ctx.animate((t, dt, sp) => {
                tail.rotation.z = Math.sin(t * (2.6 + sp * 4)) * (0.22 + sp * 0.15);
            });

            ctx.info.faceDZ = -0.8;
            ctx.info.crownY = 1.65;
            ctx.info.haloY = 2.15;
        }
    });

    // ------------------------------------------------------------------
    // 13. ROOK KRATOR - towering team-colored chess Rook castle giant!
    // ------------------------------------------------------------------
    reg({
        id: 'rook', name: 'Rook Krator', icon: '♜', desc: 'A towering Chess Rook castle with glowing eyes inside the battlement slit.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const towerMain = ctx.teamMat({ shade: 0.64, rough: 0.62 });
            const towerLight = ctx.teamMat({ shade: 0.82, rough: 0.58 });
            const slitDark = ctx.basic(0x07080d);
            const brickCss = ctx.teamCss({ shade: 0.66 });

            const masonry = ctx.tex(256, 256, (g, w, h) => {
                g.fillStyle = brickCss;
                g.fillRect(0, 0, w, h);
                g.strokeStyle = 'rgba(10, 12, 18, 0.52)';
                g.lineWidth = 6;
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
            }, { rough: 0.68 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.55 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex({ shade: 0.7 }));
            ctx.recolor(ctx.mats.light, ctx.teamHex({ shade: 0.84 }));
            [p.chest, p.belly, p.pelvis, p.cranium, p.jaw].forEach(m => ctx.setMat(m, masonry));
            setAll(ctx, p.pauldrons, towerLight);
            setAll(ctx, p.forearms, masonry);
            setAll(ctx, p.calves, masonry);
            p.spikes.forEach(sp => ctx.hide(sp));
            ctx.hide(p.core);
            ctx.hide(p.brow);

            ctx.add(e.pelvisGroup, ctx.cyl(2.25, 2.65, 0.65, 16, towerLight), 0, -0.35, 0);
            ctx.add(e.pelvisGroup, ctx.cyl(1.95, 2.25, 0.55, 16, towerMain), 0, 0.25, 0);
            ctx.add(e.torsoGroup, ctx.cyl(1.95, 2.3, 3.15, 16, masonry), 0, 1.75, 0);
            ctx.add(e.torsoGroup, ctx.torus(2.05, 0.28, towerLight, 7, 16), 0, 3.35, 0, Math.PI / 2, 0, 0);

            const hat = ctx.hat();
            ctx.add(e.headGroup, ctx.cyl(1.85, 1.48, 1.55, 16, masonry), 0, 0.22, 0); // stays on under a Santa hat
            ctx.add(e.headGroup, ctx.box(1.75, 0.62, 0.35, slitDark), 0, 0.08, -1.52);
            p.eyes.forEach(ey => ctx.move(ey, ey.position.x, 0.08, -1.65));
            e.eyelids.forEach(ld => ctx.move(ld, ld.position.x, 0.28, -1.69));

            ctx.add(hat, ctx.cyl(1.95, 1.95, 0.38, 16, towerLight), 0, 1.12, 0);
            ctx.add(hat, ctx.cyl(1.45, 1.45, 0.24, 14, slitDark), 0, 1.25, 0);
            for (let i = 0; i < 6; i++) {
                const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
                ctx.add(hat, ctx.box(0.82, 1.02, 0.55, towerMain),
                    Math.cos(a) * 1.65, 1.75, Math.sin(a) * 1.65, 0, -a + Math.PI / 2, 0);
            }

            // Studded oak gate, arrow slits and a stone course round the tower
            const oak = ctx.mat(0x3f2716, { rough: 0.86 });
            const iron = ctx.metal(0x6b7280, { rough: 0.4 });
            const wall = (y) => 1.95 + (2.3 - 1.95) * (3.325 - y) / 3.15;
            ctx.add(e.torsoGroup, ctx.fused('gate', oak, G => [-0.42, -0.14, 0.14, 0.42].map((x, i) =>
                [G.refine(new THREE.BoxGeometry(0.27, Math.abs(x) > 0.3 ? 1.3 : 1.62, 0.2), { seed: i }), [x, Math.abs(x) > 0.3 ? 1.05 : 1.21, -wall(1.1) + 0.02], [0.1, 0, 0], 1, i % 2 ? 0.88 : 1.05])));
            ctx.add(e.torsoGroup, ctx.fused('gateIron', iron, G => [0.72, 1.4].map(y =>
                [G.refine(new THREE.BoxGeometry(1.2, 0.12, 0.12)), [0, y, -wall(y) - 0.1], [0.1, 0, 0]])));
            [0.85, 2.2, -0.85, -2.2, Math.PI].forEach(a => {
                ctx.add(e.torsoGroup, ctx.box(0.2, 0.8, 0.14, slitDark), Math.sin(a) * wall(2.3) * 0.985, 2.3, -Math.cos(a) * wall(2.3) * 0.985, 0, -a, 0);
            });

            ctx.info.faceDZ = -0.68;
            ctx.info.crownY = 2.45;
            ctx.info.haloY = 2.95;
            ctx.info.crownFixed = true;
            ctx.info.santaY = 0.95;
        }
    });

    // ------------------------------------------------------------------
    // 14. CLOWN KRATOR - giant team-colored polka-dot circus clown!
    // ------------------------------------------------------------------
    reg({
        id: 'clown', name: 'Clown Krator', icon: '🤡', desc: 'White face paint, giant red nose, wild clown afro, polka-dot jumpsuit, and huge floppy shoes.',
        build(ctx) {
            const e = ctx.ent, p = ctx.parts;
            const white = ctx.mat(0xfdfdff, { rough: 0.52 });
            const noseRed = ctx.mat(0xef4444, { rough: 0.2, emissive: 0x991b1b, ei: 0.28 });
            const main = ctx.teamMat({ rough: 0.68 });
            const mainBright = ctx.teamMat({ mix: 0xffffff, mixAmt: 0.26, rough: 0.68 });
            const mainDark = ctx.teamMat({ shade: 0.68, rough: 0.68 });
            const shoeMat = ctx.teamMat({ shade: 0.84, rough: 0.42 });
            const hairMain = ctx.teamMat({ shade: 0.96, rough: 0.92 });
            const hairAlt = ctx.teamMat({ shade: 0.7, rough: 0.92 });
            const yellow = ctx.mat(0xfacc15, { rough: 0.68 });
            const primaryHex = ctx.teamCss();
            const altHex = ctx.teamCss({ shade: 0.62 });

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
                        g.arc((c + 0.5) * (w / 6), (r + 0.5) * (h / 6), 14, 0, Math.PI * 2);
                        g.fill();
                    }
                }
            }, { rough: 0.68 });

            ctx.recolor(ctx.mats.dark, ctx.teamHex({ shade: 0.7 }));
            ctx.recolor(ctx.mats.mid, ctx.teamHex());
            ctx.recolor(ctx.mats.light, 0xfdfdff);
            [p.chest, p.belly, p.pelvis].forEach(m => ctx.setMat(m, polkaMat));
            setAll(ctx, p.pauldrons, mainDark);
            setAll(ctx, p.upperArms, main);
            setAll(ctx, p.forearms, mainBright);
            setAll(ctx, p.fists, white);
            setAll(ctx, p.thighs, polkaMat);
            setAll(ctx, p.calves, shoeMat);
            ctx.setMat(p.cranium, white);
            ctx.setMat(p.jaw, white);
            ctx.setMat(p.brow, mainDark);
            p.spikes.forEach(sp => ctx.hide(sp));
            ctx.hide(p.core);

            ctx.add(e.headGroup, ctx.ball(0.42, noseRed, 1), 0, -0.05, -1.32);
            ctx.add(e.jawGroup, ctx.box(1.55, 0.34, 0.25, noseRed), 0, 0.0, -1.04);
            [-0.45, 0.45].forEach(ex => {
                ctx.add(e.headGroup, ctx.cone(0.24, 0.42, 4, mainDark), ex, 0.45, -1.06);
                ctx.add(e.headGroup, ctx.cone(0.22, 0.38, 4, mainDark), ex, -0.26, -1.06, Math.PI, 0, 0);
            });

            const rng = ctx.rng(88);
            [-1, 1].forEach(s => {
                for (let i = 0; i < 9; i++) {
                    const m = (i % 2 === 0) ? hairMain : hairAlt;
                    ctx.add(e.headGroup, ctx.ball(0.5 + rng() * 0.22, m),
                        s * (1.25 + rng() * 0.42), 0.1 + (i - 3.5) * 0.24, (rng() - 0.5) * 0.85);
                }
            });

            for (let i = 0; i < 14; i++) {
                const a = (i / 14) * Math.PI * 2;
                ctx.add(e.torsoGroup, ctx.ball(0.55, white),
                    Math.cos(a) * 1.85, 3.45, Math.sin(a) * 1.45, 0, 0, 0, [1.15, 0.55, 1.15]);
            }
            [white, yellow, noseRed].forEach((bm, i) => {
                ctx.add(e.torsoGroup, ctx.ball(0.42, bm), 0, 2.75 - i * 0.85, -1.98 + i * 0.08);
            });
            [e.leftElbow, e.rightElbow].forEach(el => {
                ctx.add(el, ctx.box(1.62, 0.34, 1.62, white), 0, -1.5, 0);
                ctx.add(el, ctx.box(1.74, 0.14, 1.74, yellow), 0, -1.68, 0);
            });
            [e.leftKnee, e.rightKnee].forEach(kn => {
                ctx.add(kn, ctx.box(1.55, 0.72, 2.45, shoeMat), 0, -1.32, -0.58);
                ctx.add(kn, ctx.ball(0.85, shoeMat), 0, -1.25, -1.65, 0, 0, 0, [1.05, 0.8, 1.25]);
                ctx.add(kn, ctx.ball(0.28, yellow), 0, -0.78, -1.45);
            });

            const hat = ctx.hat();
            const mini = ctx.add(hat, ctx.group(), 0.25, 1.02, 0, 0.1, 0, -0.28);
            ctx.put(mini, ctx.cone(0.58, 1.35, 8, polkaMat), 0, 0.65, 0);
            ctx.put(mini, ctx.cyl(0.62, 0.68, 0.16, 8, white), 0, 0.02, 0);
            ctx.put(mini, ctx.ball(0.28, yellow), 0, 1.38, 0);

            ctx.info.crownFixed = true;
            ctx.info.crownY = 2.1;
            ctx.info.haloY = 2.6;
            ctx.info.faceDZ = -0.35;
        }
    });
})();
