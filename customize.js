/* ============================================================================
   CUSTOMIZE.JS - Character Customization Window with Live 3D Preview
   ----------------------------------------------------------------------------
   Allows players (from Main Menu OR Lobby) to independently customize:
     - Krator / Koloss: 15 skins (Classic + 14 custom) + 7 toggleable blings
     - Fleshling:       15 skins (Classic + 14 custom) + 7 toggleable blings
                        + Hat Color picker (synced with lobby hat color)
   Settings are saved automatically via callbacks and synced across lobbies.
   ============================================================================ */

(function () {
    const HAT_PALETTE = [
        { hex: '#ef4444', name: 'Crimson Red' },
        { hex: '#3b82f6', name: 'Sapphire Blue' },
        { hex: '#22c55e', name: 'Emerald Green' },
        { hex: '#eab308', name: 'Sun Gold' },
        { hex: '#a855f7', name: 'Amethyst Purple' },
        { hex: '#f97316', name: 'Pumpkin Orange' },
        { hex: '#06b6d4', name: 'Glacier Cyan' },
        { hex: '#ec4899', name: 'Magenta Rose' }
    ];

    class CustomizeModal {
        constructor(opts = {}) {
            this.getCosmetics = opts.getCosmetics || (() => window.KVFCosmetics.emptyCosmetics());
            this.getHatColor = opts.getHatColor || (() => '#ef4444');
            this.getCurrentRole = opts.getCurrentRole || (() => null);
            this.getWinCount = opts.getWinCount || (() => 0);
            this.getShards = opts.getShards || (() => 0);
            this.getUnlocks = opts.getUnlocks || (() => (window.KVFCosmetics ? window.KVFCosmetics.emptyUnlocks() : { kratorSkins: ['default'], fleshlingSkins: ['default'], bling: [] }));
            this.onChange = opts.onChange || (() => {});
            this.onHatColorChange = opts.onHatColorChange || (() => {});
            this.onOpenCrate = opts.onOpenCrate || (() => null);
            this.sound = opts.sound || null;

            this.isOpen = false;
            this.activeRole = 'fleshling'; // 'krator' | 'fleshling'
            this.previewSkinId = null;     // Locked skin being previewed in 3D (never saved)
            this.previewBlingId = null;    // Locked bling being previewed in 3D (never saved)
            this.previewFocus = null;      // 'skin' | 'bling' | null
            this.kratorPose = 'calm';      // 'calm' | 'grumble' | 'rage'
            this.fleshlingPose = 'idle';   // 'idle' | 'walk' | 'crouch'

            // Loot box animation state
            this.lootOpen = false;
            this.lootWinner = null;
            this.lootPhase = 'idle'; // 'idle' | 'shake' | 'spin' | 'reveal'
            this.lootTimerId = null;
            this.lootRafId = null;
            this.autoRotate = true;
            this.previewYaw = Math.PI + 0.42; // 3/4 front view (characters face -Z)
            this.isDragging = false;
            this.lastDragX = 0;

            // Lazy 3D preview resources
            this.renderer = null;
            this.scene = null;
            this.camera = null;
            this.pedestal = null;
            this.previewKrator = null;
            this.previewFleshling = null;
            this.rafId = null;
            this.lastFrameTime = 0;

            this.el = document.getElementById('customize-modal');
            this.canvasHost = document.getElementById('customize-preview-canvas');
            this.skinsGrid = document.getElementById('customize-skins-grid');
            this.loadoutSection = document.getElementById('customize-loadout-section');
            this.loadoutGrid = document.getElementById('customize-loadout-grid');
            this.loadoutDescEl = document.getElementById('customize-loadout-desc');
            this.blingGrid = document.getElementById('customize-bling-grid');
            this.poseBar = document.getElementById('customize-pose-bar');
            this.hatRow = document.getElementById('customize-hat-color-row');
            this.hatSwatches = document.getElementById('customize-hat-swatches');
            this.skinTitleEl = document.getElementById('customize-skin-title');
            this.skinDescEl = document.getElementById('customize-skin-desc');
            this.unlockBarEl = document.getElementById('customize-unlock-bar');
            this.shardsPillEl = document.getElementById('customize-shards-pill');
            this.openCrateBtn = document.getElementById('customize-open-crate-btn');
            this.crateSubEl = document.getElementById('customize-crate-sub');
            this.lootOverlay = document.getElementById('lootbox-overlay');
            this.lootRaysEl = document.getElementById('lootbox-rays');
            this.lootParticlesEl = document.getElementById('lootbox-particles');
            this.lootFlashEl = document.getElementById('lootbox-flash');
            this.lootSkipBtn = document.getElementById('lootbox-skip-btn');
            this.lootPhaseShake = document.getElementById('lootbox-phase-shake');
            this.lootPhaseSpin = document.getElementById('lootbox-phase-spin');
            this.lootPhaseReveal = document.getElementById('lootbox-phase-reveal');
            this.lootReelWrap = document.getElementById('lootbox-reel-wrap');
            this.lootReelTrack = document.getElementById('lootbox-reel-track');
            this.lootNeedle = document.getElementById('lootbox-needle');
            this.lootRevealCard = document.getElementById('lootbox-reveal-card');
            this.lootRevealRarity = document.getElementById('lootbox-reveal-rarity');
            this.lootRevealCat = document.getElementById('lootbox-reveal-cat');
            this.lootRevealIcon = document.getElementById('lootbox-reveal-icon');
            this.lootRevealName = document.getElementById('lootbox-reveal-name');
            this.lootRevealDesc = document.getElementById('lootbox-reveal-desc');
            this.lootEquipBtn = document.getElementById('lootbox-equip-btn');
            this.lootAgainBtn = document.getElementById('lootbox-again-btn');
            this.lootCloseBtn = document.getElementById('lootbox-close-btn');
            this.tabKratorBtn = document.getElementById('customize-tab-krator');
            this.tabFleshlingBtn = document.getElementById('customize-tab-fleshling');
            this.tabKratorSub = document.getElementById('customize-tab-krator-sub');
            this.tabFleshlingSub = document.getElementById('customize-tab-fleshling-sub');
            this.autoSpinBtn = document.getElementById('customize-autospin-btn');
            this.clearBlingBtn = document.getElementById('customize-clear-bling-btn');
            this.closeBtn = document.getElementById('customize-close-btn');
            this.doneBtn = document.getElementById('customize-done-btn');

            if (this.el) {
                this.bindEvents();
                this.renderHatSwatches();
                this.updateSummaryBadges();
            }
        }

        bindEvents() {
            if (this.tabKratorBtn) {
                this.tabKratorBtn.addEventListener('click', () => this.setRole('krator'));
            }
            if (this.tabFleshlingBtn) {
                this.tabFleshlingBtn.addEventListener('click', () => this.setRole('fleshling'));
            }
            if (this.closeBtn) {
                this.closeBtn.addEventListener('click', () => this.close());
            }
            if (this.doneBtn) {
                this.doneBtn.addEventListener('click', () => this.close());
            }
            if (this.el) {
                this.el.addEventListener('click', (e) => {
                    if (e.target === this.el) this.close();
                });
            }
            window.addEventListener('keydown', (e) => {
                if (this.lootOpen && e.key === 'Escape') {
                    e.preventDefault();
                    if (this.lootPhase === 'reveal') this.closeLootBox();
                    else this.skipLootAnimation();
                    return;
                }
                if (this.isOpen && e.key === 'Escape') {
                    e.preventDefault();
                    this.close();
                }
            });
            if (this.openCrateBtn) {
                this.openCrateBtn.addEventListener('click', () => this.triggerOpenCrate());
            }
            if (this.lootSkipBtn) {
                this.lootSkipBtn.addEventListener('click', () => this.skipLootAnimation());
            }
            if (this.lootCloseBtn) {
                this.lootCloseBtn.addEventListener('click', () => this.closeLootBox());
            }
            if (this.lootAgainBtn) {
                this.lootAgainBtn.addEventListener('click', () => this.triggerOpenCrate());
            }
            if (this.lootEquipBtn) {
                this.lootEquipBtn.addEventListener('click', () => this.equipLootWinner());
            }
            if (this.autoSpinBtn) {
                this.autoSpinBtn.addEventListener('click', () => {
                    this.autoRotate = !this.autoRotate;
                    this.autoSpinBtn.classList.toggle('is-active', this.autoRotate);
                    this.autoSpinBtn.textContent = this.autoRotate ? '⟳ Spin: ON' : '⟳ Spin: OFF';
                });
            }
            if (this.clearBlingBtn) {
                this.clearBlingBtn.addEventListener('click', () => {
                    this.previewBlingId = null;
                    if (this.previewFocus === 'bling') this.previewFocus = this.previewSkinId ? 'skin' : null;
                    const cos = this._cloneCosmetics();
                    cos[this.activeRole].bling = [];
                    this.onChange(cos);
                    this.refreshUI();
                    this.syncPreviewEntities();
                });
            }

            // Interactive 360° drag-to-orbit on the preview canvas (mouse & touch)
            if (this.canvasHost) {
                const startDrag = (clientX) => {
                    this.isDragging = true;
                    this.lastDragX = clientX;
                    this.canvasHost.classList.add('is-dragging');
                };
                const moveDrag = (clientX) => {
                    if (!this.isDragging) return;
                    const dx = clientX - this.lastDragX;
                    this.lastDragX = clientX;
                    this.previewYaw += dx * 0.014;
                };
                const endDrag = () => {
                    if (!this.isDragging) return;
                    this.isDragging = false;
                    this.canvasHost.classList.remove('is-dragging');
                };

                this.canvasHost.addEventListener('mousedown', (e) => {
                    e.preventDefault();
                    startDrag(e.clientX);
                });
                window.addEventListener('mousemove', (e) => moveDrag(e.clientX));
                window.addEventListener('mouseup', endDrag);

                this.canvasHost.addEventListener('touchstart', (e) => {
                    if (e.touches && e.touches.length === 1) {
                        startDrag(e.touches[0].clientX);
                    }
                }, { passive: true });
                window.addEventListener('touchmove', (e) => {
                    if (this.isDragging && e.touches && e.touches.length === 1) {
                        moveDrag(e.touches[0].clientX);
                    }
                }, { passive: true });
                window.addEventListener('touchend', endDrag);
                window.addEventListener('touchcancel', endDrag);
            }

            window.addEventListener('resize', () => {
                if (this.isOpen) this.resizeRenderer();
            });
        }

        _cloneCosmetics() {
            const C = window.KVFCosmetics;
            return C ? C.normalizeCosmetics(this.getCosmetics()) : {
                krator: { skin: 'default', bling: [] },
                fleshling: { skin: 'default', bling: [] }
            };
        }

        open(preferredRole = null) {
            if (!this.el) return;
            const roleHint = preferredRole || this.getCurrentRole();
            if (roleHint === 'krator' || roleHint === 'fleshling') {
                this.activeRole = roleHint;
            }
            this.isOpen = true;
            this.previewSkinId = null;
            this.previewBlingId = null;
            this.previewFocus = null;
            this.el.classList.remove('hidden');
            this.previewYaw = Math.PI + 0.42;

            this.initPreview3D();
            this.refreshUI();
            this.syncPreviewEntities();
            this.resizeRenderer();
            this.startLoop();
        }

        close() {
            if (this.lootOpen) this.closeLootBox();
            if (!this.isOpen) return;
            this.isOpen = false;
            this.previewSkinId = null;
            this.previewBlingId = null;
            this.previewFocus = null;
            if (this.el) this.el.classList.add('hidden');
            this.stopLoop();
            this.updateSummaryBadges();
        }

        setRole(role) {
            if (role !== 'krator' && role !== 'fleshling') return;
            this.activeRole = role;
            this.previewSkinId = null;
            this.previewBlingId = null;
            this.previewFocus = null;
            this.previewYaw = Math.PI + 0.42;
            this.refreshUI();
            this.syncPreviewEntities();
        }

        initPreview3D() {
            if (this.renderer || !this.canvasHost || typeof THREE === 'undefined') return;

            this.scene = new THREE.Scene();
            this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 120);

            this.renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
            this.renderer.shadowMap.enabled = true;
            this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            this.canvasHost.innerHTML = '';
            this.canvasHost.appendChild(this.renderer.domElement);

            // Rich 3-point lighting so metals, lava, robes, and fur all pop cleanly!
            const hemi = new THREE.HemisphereLight(0xdfe8ff, 0x3b2f28, 0.95);
            this.scene.add(hemi);

            const keyLight = new THREE.DirectionalLight(0xfff1d6, 1.05);
            keyLight.position.set(-7, 13, 10);
            keyLight.castShadow = true;
            keyLight.shadow.mapSize.set(512, 512);
            this.scene.add(keyLight);

            const rimLight = new THREE.DirectionalLight(0x4deeea, 0.45);
            rimLight.position.set(8, 7, -9);
            this.scene.add(rimLight);

            const warmFill = new THREE.DirectionalLight(0xf59e0b, 0.28);
            warmFill.position.set(5, 2, 7);
            this.scene.add(warmFill);

            // Carved dark stone realm pedestal with subtle golden rune ring
            this.pedestal = new THREE.Group();
            const pedMat = new THREE.MeshStandardMaterial({ color: 0x262232, roughness: 0.85, flatShading: true });
            const pedTopMat = new THREE.MeshStandardMaterial({ color: 0x332d42, roughness: 0.78, flatShading: true });
            const ringMat = new THREE.MeshBasicMaterial({ color: 0xc99e52, transparent: true, opacity: 0.7 });

            const base = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.18, 0.28, 12), pedMat);
            base.position.y = -0.14;
            base.receiveShadow = true;
            this.pedestal.add(base);

            const topSlab = new THREE.Mesh(new THREE.CylinderGeometry(0.92, 0.98, 0.06, 12), pedTopMat);
            topSlab.position.y = 0.01;
            topSlab.receiveShadow = true;
            this.pedestal.add(topSlab);

            const ring = new THREE.Mesh(new THREE.RingGeometry(0.76, 0.84, 24), ringMat);
            ring.rotation.x = -Math.PI / 2;
            ring.position.y = 0.045;
            this.pedestal.add(ring);

            this.scene.add(this.pedestal);

            // Create both persistent preview entities once
            const initColor = this.getHatColor() || '#ef4444';
            this.previewKrator = new KratorEntity(this.scene, 'preview-krator', 'Krator', false, false, initColor);
            this.previewKrator.position.set(0, 0.04, 0);
            this.previewKrator.isSleeping = false;

            this.previewFleshling = new FleshlingEntity(this.scene, 'preview-fleshling', 'Fleshling', initColor, false);
            this.previewFleshling.position.set(0, 0.04, 0);
        }

        resizeRenderer() {
            if (!this.renderer || !this.canvasHost) return;
            const rect = this.canvasHost.getBoundingClientRect();
            const w = Math.max(180, Math.floor(rect.width || 300));
            const h = Math.max(180, Math.floor(rect.height || 300));
            this.renderer.setSize(w, h, false);
            this.camera.aspect = w / h;
            this.camera.updateProjectionMatrix();
        }

        syncPreviewEntities() {
            const C = window.KVFCosmetics;
            const cos = this._cloneCosmetics();
            // Overlay locked preview items ONLY on the 3D pedestal model (never saved!)
            if (this.previewSkinId && C && C.isValidSkin(this.activeRole, this.previewSkinId)) {
                cos[this.activeRole].skin = this.previewSkinId;
            }
            if (this.previewBlingId && C && C.BLING_IDS.includes(this.previewBlingId)) {
                if (!cos[this.activeRole].bling.includes(this.previewBlingId)) {
                    cos[this.activeRole].bling.push(this.previewBlingId);
                }
            }
            const flat = C ? C.encode(cos) : [];
            const hatColor = this.getHatColor() || '#ef4444';

            const previewCrowns = Math.max(3, parseInt(this.getWinCount(), 10) || 0);

            if (this.previewKrator) {
                this.previewKrator.hatColor = hatColor;
                this.previewKrator.applyCosmetics(flat, previewCrowns);
                this.previewKrator.root.visible = (this.activeRole === 'krator');
            }
            if (this.previewFleshling) {
                this.previewFleshling.hatColor = hatColor;
                if (this.previewFleshling.hatMat) this.previewFleshling.hatMat.color.set(hatColor);
                this.previewFleshling.applyCosmetics(flat, previewCrowns);
                this.previewFleshling.root.visible = (this.activeRole === 'fleshling');
            }
            if (this.pedestal) {
                const s = (this.activeRole === 'krator') ? 3.55 : 0.72;
                this.pedestal.scale.set(s, s, s);
            }
            this.updateCameraForRole();
            this.updateSummaryBadges();
        }

        updateCameraForRole() {
            if (!this.camera) return;
            if (this.activeRole === 'krator') {
                const isRage = this.kratorPose === 'rage';
                this.camera.position.set(0, isRage ? 6.0 : 6.5, isRage ? 20.8 : 18.6);
                this.camera.lookAt(0, isRage ? 3.5 : 4.5, 0);
            } else {
                this.camera.position.set(0, 1.52, 3.75);
                this.camera.lookAt(0, 0.9, 0);
            }
        }

        renderHatSwatches() {
            if (!this.hatSwatches) return;
            this.hatSwatches.innerHTML = '';
            HAT_PALETTE.forEach(item => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'hat-swatch-btn';
                btn.style.backgroundColor = item.hex;
                btn.title = item.name;
                btn.setAttribute('data-color', item.hex);
                btn.addEventListener('click', () => {
                    this.onHatColorChange(item.hex);
                    this.refreshHatSwatchSelection();
                    if (this.previewFleshling) {
                        this.previewFleshling.setHatColor(item.hex);
                    }
                    if (this.previewKrator) {
                        this.previewKrator.setHatColor(item.hex);
                    }
                });
                this.hatSwatches.appendChild(btn);
            });
            this.refreshHatSwatchSelection();
        }

        refreshHatSwatchSelection() {
            if (!this.hatSwatches) return;
            const cur = (this.getHatColor() || '#ef4444').toLowerCase();
            this.hatSwatches.querySelectorAll('.hat-swatch-btn').forEach(btn => {
                btn.classList.toggle('is-active', (btn.getAttribute('data-color') || '').toLowerCase() === cur);
            });
        }

        refreshUI() {
            const C = window.KVFCosmetics;
            if (!C) return;
            const cos = this._cloneCosmetics();
            const role = this.activeRole;
            const cur = cos[role];
            const unlocks = C.normalizeUnlocks(this.getUnlocks());
            const shards = Math.max(0, parseInt(this.getShards(), 10) || 0);
            const prog = C.getUnlockProgress(unlocks);
            const crateCost = C.CRATE_COST || 100;
            const canBuyCrate = prog.remaining > 0 && shards >= crateCost;

            if (this.previewSkinId && C.isSkinUnlocked(unlocks, role, this.previewSkinId)) {
                this.previewSkinId = null;
                if (this.previewFocus === 'skin') this.previewFocus = this.previewBlingId ? 'bling' : null;
            }
            if (this.previewBlingId && C.isBlingUnlocked(unlocks, this.previewBlingId)) {
                this.previewBlingId = null;
                if (this.previewFocus === 'bling') this.previewFocus = this.previewSkinId ? 'skin' : null;
            }

            // Header Void Shards balance & unlock progress
            if (this.shardsPillEl) {
                this.shardsPillEl.innerHTML =
                    `${C.shardIconSvg(16)} <span class="shard-pill-val">${shards.toLocaleString()}</span> <span class="shard-pill-label">Void Shards</span>` +
                    `<span class="shard-pill-prog">${prog.unlocked}/${prog.total}</span>`;
            }

            // Mystery Realm Crate Banner state
            if (this.openCrateBtn) {
                this.openCrateBtn.disabled = !canBuyCrate;
                this.openCrateBtn.classList.toggle('can-afford', canBuyCrate);
                this.openCrateBtn.classList.toggle('is-complete', prog.remaining <= 0);
                if (prog.remaining <= 0) {
                    this.openCrateBtn.innerHTML = '<span>✨ Collection Complete!</span>';
                } else if (canBuyCrate) {
                    this.openCrateBtn.innerHTML = `<span>📦 Open Crate</span><span class="unlock-btn-cost">${C.shardIconSvg(14)} ${crateCost}</span>`;
                } else {
                    this.openCrateBtn.innerHTML = `<span>🔒 Need ${crateCost - shards} more</span><span class="unlock-btn-cost">${C.shardIconSvg(14)} ${crateCost}</span>`;
                }
            }
            if (this.crateSubEl) {
                if (prog.remaining <= 0) {
                    this.crateSubEl.innerHTML = `All <strong>${prog.total}</strong> cosmetics unlocked!`;
                } else {
                    this.crateSubEl.innerHTML = `${prog.remaining} locked &bull; <span class="r-common">★ Common</span> &bull; <span class="r-uncommon">★★ Uncommon</span> &bull; <span class="r-rare">★★★ Rare</span>`;
                }
            }

            // Role tab active state + equipped skin sub-labels
            if (this.tabKratorBtn) this.tabKratorBtn.classList.toggle('is-active', role === 'krator');
            if (this.tabFleshlingBtn) this.tabFleshlingBtn.classList.toggle('is-active', role === 'fleshling');
            const kDef = C.getSkin('krator', cos.krator.skin) || C.SKINS.krator[0];
            const fDef = C.getSkin('fleshling', cos.fleshling.skin) || C.SKINS.fleshling[0];
            const lDef = C.getLoadoutDef ? C.getLoadoutDef(cos.fleshling.loadout) : null;
            if (this.tabKratorSub) this.tabKratorSub.textContent = kDef ? kDef.name : 'Classic Krator';
            if (this.tabFleshlingSub) {
                const fName = fDef ? fDef.name : 'Classic Gnome';
                this.tabFleshlingSub.textContent = lDef ? `${fName} • ${lDef.name}` : fName;
            }

            // Skin description + locked-item preview info under 3D preview
            const shownSkinId = this.previewSkinId || cur.skin;
            const activeDef = C.getSkin(role, shownSkinId) || C.SKINS[role][0];
            const previewingLockedSkin = !!(this.previewSkinId && !C.isSkinUnlocked(unlocks, role, this.previewSkinId));
            const previewingLockedBling = !!(this.previewBlingId && !C.isBlingUnlocked(unlocks, this.previewBlingId));
            const catalog = window.BLING_CATALOG || C.BLING_CATALOG || [];

            if (this.skinTitleEl && activeDef) {
                this.skinTitleEl.textContent = activeDef.icon + ' ' + activeDef.name + (previewingLockedSkin ? ' (Locked Preview)' : '');
            }
            if (this.skinDescEl && activeDef) {
                this.skinDescEl.textContent = activeDef.desc || '';
            }

            if (this.unlockBarEl) {
                const showBlingLock = previewingLockedBling && (this.previewFocus === 'bling' || !previewingLockedSkin);
                const showSkinLock = previewingLockedSkin && !showBlingLock;
                if (showBlingLock || showSkinLock) {
                    const lockedItem = showBlingLock
                        ? (() => {
                            const bDef = catalog.find(item => item.id === this.previewBlingId) || { id: this.previewBlingId, icon: '✨', label: this.previewBlingId };
                            return { label: `${bDef.icon} ${bDef.label}`, rarity: C.getBlingRarity(bDef.id) };
                        })()
                        : { label: activeDef ? activeDef.name : 'Skin', rarity: C.getSkinRarity(role, activeDef ? activeDef.id : 'default') };

                    this.unlockBarEl.classList.remove('hidden');
                    this.unlockBarEl.innerHTML = '';
                    const notice = document.createElement('div');
                    notice.className = `locked-preview-notice rarity-${lockedItem.rarity.id}`;
                    notice.innerHTML = `<span class="rarity-pill rarity-${lockedItem.rarity.id}">${lockedItem.rarity.stars} ${lockedItem.rarity.label}</span>` +
                        `<span>🔒 ${lockedItem.label} unlocks via Realm Crates</span>`;
                    this.unlockBarEl.appendChild(notice);
                } else {
                    this.unlockBarEl.classList.add('hidden');
                    this.unlockBarEl.innerHTML = '';
                }
            }

            // Show Hat / Team Color swatches for BOTH Fleshling and Krator (applies to primary color of all skins!)
            if (this.hatRow) {
                this.hatRow.classList.remove('hidden');
                this.refreshHatSwatchSelection();
            }

            // Pose selector buttons
            if (this.poseBar) {
                const poses = role === 'krator'
                    ? [
                        { id: 'calm', label: 'Calm' },
                        { id: 'grumble', label: 'Grumble' },
                        { id: 'rage', label: 'RAGE!' }
                    ]
                    : [
                        { id: 'idle', label: 'Idle' },
                        { id: 'walk', label: 'Waddle' },
                        { id: 'crouch', label: 'Crouch' }
                    ];
                const curPose = role === 'krator' ? this.kratorPose : this.fleshlingPose;
                this.poseBar.innerHTML = '';
                poses.forEach(p => {
                    const b = document.createElement('button');
                    b.type = 'button';
                    b.className = 'customize-pose-btn' + (curPose === p.id ? ' is-active' : '');
                    b.textContent = p.label;
                    b.addEventListener('click', () => {
                        if (role === 'krator') this.kratorPose = p.id;
                        else this.fleshlingPose = p.id;
                        this.refreshUI();
                        this.updateCameraForRole();
                    });
                    this.poseBar.appendChild(b);
                });
            }

            // Skins selection grid (Unlocked equips immediately; Locked shows rarity badge & previews live in 3D!)
            if (this.skinsGrid) {
                this.skinsGrid.innerHTML = '';
                const list = C.SKINS[role] || [];
                list.forEach(skin => {
                    const unlocked = C.isSkinUnlocked(unlocks, role, skin.id);
                    const rar = C.getSkinRarity(role, skin.id);
                    const isEquipped = unlocked && cur.skin === skin.id && !this.previewSkinId;
                    const isPreview = !unlocked && this.previewSkinId === skin.id;

                    const card = document.createElement('button');
                    card.type = 'button';
                    card.className = 'skin-card' +
                        (isEquipped ? ' is-active' : '') +
                        (!unlocked ? ` is-locked rarity-${rar.id}` : (skin.id !== 'default' ? ` is-owned rarity-${rar.id}` : '')) +
                        (isPreview ? ' is-previewing' : '');
                    card.setAttribute('data-skin', skin.id);
                    card.setAttribute('data-unlocked', unlocked ? '1' : '0');
                    card.setAttribute('data-rarity', rar.id);
                    const tagHtml = !unlocked
                        ? `<span class="rarity-mini-tag rarity-${rar.id}">🔒 ${rar.stars} ${rar.label}</span>`
                        : (skin.id !== 'default' ? `<span class="rarity-mini-tag is-owned rarity-${rar.id}">${rar.stars}</span>` : '');
                    card.innerHTML =
                        '<span class="skin-card-icon">' + skin.icon + '</span>' +
                        '<span class="skin-card-name">' + skin.name + '</span>' +
                        tagHtml;
                    card.addEventListener('click', () => {
                        if (unlocked) {
                            this.previewSkinId = null;
                            if (this.previewFocus === 'skin') this.previewFocus = this.previewBlingId ? 'bling' : null;
                            const next = this._cloneCosmetics();
                            next[role].skin = skin.id;
                            this.onChange(next);
                        } else {
                            this.previewSkinId = (this.previewSkinId === skin.id) ? null : skin.id;
                            this.previewFocus = this.previewSkinId ? 'skin' : (this.previewBlingId ? 'bling' : null);
                        }
                        this.refreshUI();
                        this.syncPreviewEntities();
                    });
                    this.skinsGrid.appendChild(card);
                });
            }

            // Fleshling Loadout Selector (shown on Fleshling tab)
            if (this.loadoutSection && this.loadoutGrid && C.FLESHLING_LOADOUTS) {
                const isFleshlingTab = (role === 'fleshling');
                this.loadoutSection.classList.toggle('hidden', !isFleshlingTab);
                if (isFleshlingTab) {
                    const activeLoadoutId = cos.fleshling.loadout || 'invis';
                    const activeLoadout = C.getLoadoutDef(activeLoadoutId);
                    if (this.loadoutDescEl && activeLoadout) {
                        this.loadoutDescEl.textContent = activeLoadout.desc;
                    }
                    this.loadoutGrid.innerHTML = '';
                    C.FLESHLING_LOADOUTS.forEach(item => {
                        const btn = document.createElement('button');
                        btn.type = 'button';
                        btn.className = `loadout-pill loadout-${item.id}` + (activeLoadoutId === item.id ? ' is-active' : '');
                        btn.setAttribute('data-loadout', item.id);
                        btn.title = item.desc;
                        btn.innerHTML = `<span>${item.icon} ${item.name}</span><span class="loadout-pill-sub">${item.powerName}</span>`;
                        btn.addEventListener('click', () => {
                            const next = this._cloneCosmetics();
                            next.fleshling.loadout = item.id;
                            this.onChange(next);
                            this.refreshUI();
                        });
                        this.loadoutGrid.appendChild(btn);
                    });
                }
            }

            // Bling selection pills (Unlocked toggles per role; Locked shows rarity & previews live in 3D!)
            if (this.blingGrid) {
                this.blingGrid.innerHTML = '';
                const blingSet = new Set(cur.bling || []);
                catalog.forEach(item => {
                    const unlocked = C.isBlingUnlocked(unlocks, item.id);
                    const rar = C.getBlingRarity(item.id);
                    const isEquipped = unlocked && blingSet.has(item.id);
                    const isPreview = !unlocked && this.previewBlingId === item.id;

                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = 'bling-pill' +
                        (isEquipped ? ' is-active' : '') +
                        (!unlocked ? ` is-locked rarity-${rar.id}` : '') +
                        (isPreview ? ' is-previewing' : '');
                    btn.setAttribute('data-bling', item.id);
                    btn.setAttribute('data-unlocked', unlocked ? '1' : '0');
                    btn.setAttribute('data-rarity', rar.id);
                    btn.innerHTML = unlocked
                        ? `<span>${item.icon} ${item.label}</span>`
                        : `<span>${item.icon} ${item.label}</span><span class="bling-rarity-tag rarity-${rar.id}">🔒 ${rar.stars}</span>`;
                    btn.title = unlocked
                        ? (item.title || item.label)
                        : `${item.label} (${rar.label}) — Unlock via Mystery Realm Crates! Click to preview in 3D.`;
                    btn.addEventListener('click', () => {
                        if (unlocked) {
                            const next = this._cloneCosmetics();
                            const arr = next[role].bling || [];
                            const idx = arr.indexOf(item.id);
                            if (idx >= 0) arr.splice(idx, 1);
                            else arr.push(item.id);
                            next[role].bling = arr;
                            this.onChange(next);
                        } else {
                            this.previewBlingId = (this.previewBlingId === item.id) ? null : item.id;
                            this.previewFocus = this.previewBlingId ? 'bling' : (this.previewSkinId ? 'skin' : null);
                        }
                        this.refreshUI();
                        this.syncPreviewEntities();
                    });
                    this.blingGrid.appendChild(btn);
                });
            }

            this.updateSummaryBadges();
        }

        /* ====================================================================
           MYSTERY REALM CRATE (LOOT BOX OPENING ANIMATION SEQUENCE)
           ==================================================================== */
        clearLootTimers() {
            if (this.lootTimerId) {
                clearTimeout(this.lootTimerId);
                this.lootTimerId = null;
            }
            if (this.lootRafId) {
                cancelAnimationFrame(this.lootRafId);
                this.lootRafId = null;
            }
        }

        triggerOpenCrate() {
            const C = window.KVFCosmetics;
            if (!C || !this.lootOverlay) return;
            // Purchase & unlock commits immediately so progress can never be lost mid-animation!
            const winner = this.onOpenCrate();
            if (!winner) {
                this.refreshUI();
                return;
            }
            this.clearLootTimers();
            this.lootWinner = winner;
            this.lootOpen = true;
            this.lootPhase = 'shake';

            // Refresh Customize UI behind the overlay so balance & unlocked list are immediately up to date
            this.refreshUI();

            // Reset overlay visuals
            this.lootOverlay.classList.remove('hidden', 'rarity-common', 'rarity-uncommon', 'rarity-rare', 'is-revealing');
            if (this.lootParticlesEl) this.lootParticlesEl.innerHTML = '';
            if (this.lootFlashEl) this.lootFlashEl.classList.remove('active');
            if (this.lootSkipBtn) this.lootSkipBtn.classList.remove('hidden');
            if (this.lootPhaseShake) this.lootPhaseShake.classList.remove('hidden');
            if (this.lootPhaseSpin) this.lootPhaseSpin.classList.add('hidden');
            if (this.lootPhaseReveal) this.lootPhaseReveal.classList.add('hidden');

            if (this.sound && this.sound.playCrateShake) {
                this.sound.playCrateShake();
            }

            // Phase 1 -> Phase 2 after 860ms anticipation shake
            this.lootTimerId = setTimeout(() => {
                if (!this.lootOpen) return;
                this.startLootSpinPhase(winner);
            }, 860);
        }

        startLootSpinPhase(winner) {
            const C = window.KVFCosmetics;
            this.lootPhase = 'spin';

            // Brief purple flash when crate bursts open into the spinning roulette reel!
            if (this.lootFlashEl) {
                this.lootFlashEl.classList.remove('active');
                void this.lootFlashEl.offsetWidth;
                this.lootFlashEl.classList.add('active');
            }
            if (this.lootPhaseShake) this.lootPhaseShake.classList.add('hidden');
            if (this.lootPhaseSpin) this.lootPhaseSpin.classList.remove('hidden');
            if (!this.lootReelTrack || !this.lootReelWrap) {
                this.showLootRevealPhase(winner);
                return;
            }

            // Build 42 roulette cards with winner at index 34 (plus exciting near-miss Rare/Uncommon neighbors!)
            const allItems = C.getAllCrateItems();
            const rares = allItems.filter(x => x.rarity === 'rare' && (x.id !== winner.id || x.kind !== winner.kind));
            const uncommons = allItems.filter(x => x.rarity === 'uncommon' && (x.id !== winner.id || x.kind !== winner.kind));
            const commons = allItems.filter(x => x.rarity === 'common' && (x.id !== winner.id || x.kind !== winner.kind));
            const pickWeightedDummy = () => {
                const r = Math.random();
                if (r < 0.18 && rares.length) return rares[Math.floor(Math.random() * rares.length)];
                if (r < 0.52 && uncommons.length) return uncommons[Math.floor(Math.random() * uncommons.length)];
                return (commons.length ? commons : allItems)[Math.floor(Math.random() * (commons.length ? commons.length : allItems.length))];
            };

            const totalCards = 42;
            const winIdx = 34;
            this.lootReelTrack.innerHTML = '';
            for (let i = 0; i < totalCards; i++) {
                let item;
                if (i === winIdx) {
                    item = winner;
                } else if ((i === winIdx - 1 || i === winIdx + 1) && rares.length && Math.random() < 0.55) {
                    item = rares[Math.floor(Math.random() * rares.length)];
                } else {
                    item = pickWeightedDummy();
                }
                const card = document.createElement('div');
                card.className = `lootbox-reel-card rarity-${item.rarity}`;
                card.innerHTML =
                    `<div class="reel-card-stars">${item.rarityDef.stars}</div>` +
                    `<div class="reel-card-icon">${item.icon}</div>` +
                    `<div class="reel-card-name">${item.name}</div>` +
                    `<div class="reel-card-rarity">${item.rarityDef.label}</div>`;
                this.lootReelTrack.appendChild(card);
            }

            // Compute exact pixel scroll from start to center of card #34 under the golden needle
            const cardW = 122; // 114px width + 8px gap
            const wrapW = this.lootReelWrap.clientWidth || 640;
            const jitter = (Math.random() - 0.5) * 44;
            const targetX = (winIdx * cardW + 57) - (wrapW / 2) + jitter;
            const durationMs = 2450;
            const startTime = performance.now();
            let lastTickCard = -1;

            const animateReel = (now) => {
                if (!this.lootOpen || this.lootPhase !== 'spin') return;
                const elapsed = now - startTime;
                const t = Math.min(1, elapsed / durationMs);
                // Smooth quartic ease-out (fast zip -> heart-pounding slow crawl onto winner!)
                const ease = 1 - Math.pow(1 - t, 4);
                const curX = targetX * ease;
                this.lootReelTrack.style.transform = `translate3d(${-curX}px, 0, 0)`;

                const centerCard = Math.floor((curX + wrapW / 2) / cardW);
                if (centerCard !== lastTickCard) {
                    lastTickCard = centerCard;
                    if (this.sound && this.sound.playCrateTick) {
                        this.sound.playCrateTick(t * 0.5);
                    }
                    if (this.lootNeedle) {
                        this.lootNeedle.classList.remove('tick');
                        void this.lootNeedle.offsetWidth;
                        this.lootNeedle.classList.add('tick');
                    }
                }

                if (t < 1) {
                    this.lootRafId = requestAnimationFrame(animateReel);
                } else {
                    // Brief dramatic pause on landed card before exploding into Reveal!
                    this.lootTimerId = setTimeout(() => {
                        if (this.lootOpen) this.showLootRevealPhase(winner);
                    }, 340);
                }
            };
            this.lootRafId = requestAnimationFrame(animateReel);
        }

        skipLootAnimation() {
            if (!this.lootOpen || !this.lootWinner) return;
            this.clearLootTimers();
            this.showLootRevealPhase(this.lootWinner);
        }

        showLootRevealPhase(winner) {
            const C = window.KVFCosmetics;
            if (!winner || !this.lootOverlay) return;
            this.clearLootTimers();
            this.lootPhase = 'reveal';

            if (this.lootSkipBtn) this.lootSkipBtn.classList.add('hidden');
            if (this.lootPhaseShake) this.lootPhaseShake.classList.add('hidden');
            if (this.lootPhaseSpin) this.lootPhaseSpin.classList.add('hidden');
            if (this.lootPhaseReveal) this.lootPhaseReveal.classList.remove('hidden');

            // Apply rarity styling & burst flash
            this.lootOverlay.classList.remove('rarity-common', 'rarity-uncommon', 'rarity-rare');
            this.lootOverlay.classList.add(`rarity-${winner.rarity}`, 'is-revealing');
            if (this.lootFlashEl) {
                this.lootFlashEl.classList.remove('active');
                void this.lootFlashEl.offsetWidth;
                this.lootFlashEl.classList.add('active');
            }
            if (this.lootRevealCard) {
                this.lootRevealCard.className = `lootbox-reveal-card rarity-${winner.rarity}`;
            }
            if (this.lootRevealRarity) {
                this.lootRevealRarity.textContent = `${winner.rarityDef.stars} ${winner.rarityDef.label}`;
            }
            if (this.lootRevealCat) this.lootRevealCat.textContent = winner.categoryLabel || 'COSMETIC';
            if (this.lootRevealIcon) this.lootRevealIcon.textContent = winner.icon || '✨';
            if (this.lootRevealName) this.lootRevealName.textContent = winner.name || 'Mystery Item';
            if (this.lootRevealDesc) this.lootRevealDesc.textContent = winner.desc || '';

            // Spawn celebratory rarity-colored crystal sparks & confetti!
            this.spawnLootParticles(winner.rarity);

            if (this.sound && this.sound.playCrateReveal) {
                this.sound.playCrateReveal(winner.rarity);
            }

            // Update "Open Another" button based on remaining shards & remaining locked items
            const unlocks = C.normalizeUnlocks(this.getUnlocks());
            const prog = C.getUnlockProgress(unlocks);
            const shards = Math.max(0, parseInt(this.getShards(), 10) || 0);
            const cost = C.CRATE_COST || 100;
            if (this.lootAgainBtn) {
                if (prog.remaining > 0 && shards >= cost) {
                    this.lootAgainBtn.classList.remove('hidden');
                    this.lootAgainBtn.disabled = false;
                    this.lootAgainBtn.classList.add('can-afford');
                    this.lootAgainBtn.innerHTML = `<span>📦 Open Another</span><span class="unlock-btn-cost">${C.shardIconSvg(13)} ${cost}</span>`;
                } else {
                    this.lootAgainBtn.classList.add('hidden');
                }
            }
        }

        spawnLootParticles(rarity) {
            if (!this.lootParticlesEl) return;
            this.lootParticlesEl.innerHTML = '';
            const count = rarity === 'rare' ? 42 : (rarity === 'uncommon' ? 28 : 18);
            const palettes = {
                common:   ['#e2e8f0', '#94a3b8', '#c084fc', '#cbd5e1'],
                uncommon: ['#4ade80', '#22c55e', '#38bdf8', '#bbf7d0', '#c084fc'],
                rare:     ['#facc15', '#fde047', '#f59e0b', '#c084fc', '#f5f3ff', '#fb923c']
            };
            const colors = palettes[rarity] || palettes.common;
            for (let i = 0; i < count; i++) {
                const p = document.createElement('span');
                p.className = 'lootbox-particle';
                const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
                const dist = 120 + Math.random() * (rarity === 'rare' ? 260 : 190);
                const dx = Math.cos(angle) * dist;
                const dy = Math.sin(angle) * dist;
                const size = 5 + Math.random() * (rarity === 'rare' ? 8 : 6);
                const dur = 0.65 + Math.random() * 0.55;
                p.style.setProperty('--dx', `${dx.toFixed(1)}px`);
                p.style.setProperty('--dy', `${dy.toFixed(1)}px`);
                p.style.width = `${size.toFixed(1)}px`;
                p.style.height = `${(size * 1.35).toFixed(1)}px`;
                p.style.background = colors[i % colors.length];
                p.style.animationDuration = `${dur.toFixed(2)}s`;
                p.style.animationDelay = `${(Math.random() * 0.12).toFixed(2)}s`;
                this.lootParticlesEl.appendChild(p);
            }
        }

        equipLootWinner() {
            const w = this.lootWinner;
            if (!w) {
                this.closeLootBox();
                return;
            }
            const next = this._cloneCosmetics();
            if (w.kind === 'skin' && (w.role === 'krator' || w.role === 'fleshling')) {
                this.activeRole = w.role;
                next[w.role].skin = w.id;
            } else if (w.kind === 'bling') {
                const targetRole = this.activeRole;
                if (!next[targetRole].bling.includes(w.id)) {
                    next[targetRole].bling.push(w.id);
                }
            }
            this.previewSkinId = null;
            this.previewBlingId = null;
            this.previewFocus = null;
            this.onChange(next);
            this.closeLootBox();
            this.refreshUI();
            this.syncPreviewEntities();
        }

        closeLootBox() {
            this.clearLootTimers();
            this.lootOpen = false;
            this.lootPhase = 'idle';
            this.lootWinner = null;
            if (this.lootOverlay) {
                this.lootOverlay.classList.add('hidden');
                this.lootOverlay.classList.remove('rarity-common', 'rarity-uncommon', 'rarity-rare', 'is-revealing');
            }
            if (this.lootParticlesEl) this.lootParticlesEl.innerHTML = '';
            this.refreshUI();
            this.syncPreviewEntities();
        }

        updateSummaryBadges() {
            const C = window.KVFCosmetics;
            if (!C) return;
            const cos = this._cloneCosmetics();
            const kDef = C.getSkin('krator', cos.krator.skin) || C.SKINS.krator[0];
            const fDef = C.getSkin('fleshling', cos.fleshling.skin) || C.SKINS.fleshling[0];
            const lDef = C.getLoadoutDef ? C.getLoadoutDef(cos.fleshling.loadout) : null;
            const kBling = (cos.krator.bling || []).length;
            const fBling = (cos.fleshling.bling || []).length;
            const text =
                '🗿 ' + (kDef ? kDef.name : 'Classic') + (kBling ? ' (+' + kBling + ')' : '') +
                '  •  🍄 ' + (fDef ? fDef.name : 'Classic') + (fBling ? ' (+' + fBling + ')' : '') +
                (lDef ? ' [' + lDef.icon + ' ' + lDef.name + ']' : '');

            ['menu-customize-summary', 'lobby-customize-summary'].forEach(id => {
                const el = document.getElementById(id);
                if (el) el.textContent = text;
            });
        }

        startLoop() {
            this.stopLoop();
            this.lastFrameTime = performance.now();
            const tick = (now) => {
                if (!this.isOpen) return;
                this.rafId = requestAnimationFrame(tick);
                const dt = Math.min(0.05, Math.max(0.001, (now - this.lastFrameTime) / 1000));
                this.lastFrameTime = now;

                if (this.autoRotate && !this.isDragging) {
                    this.previewYaw += dt * 0.42;
                }

                if (this.activeRole === 'krator' && this.previewKrator) {
                    const k = this.previewKrator;
                    k.isSleeping = false;
                    k.volume = this.kratorPose === 'rage' ? 0.95 : (this.kratorPose === 'grumble' ? 0.48 : 0.0);
                    k.yaw = this.previewYaw;
                    const spd = this.kratorPose === 'rage' ? 22.0 : (this.kratorPose === 'grumble' ? 11.5 : 0.0);
                    k.updateAnimation(dt, spd, null, null);
                    k.root.position.set(0, 0.04, 0);
                } else if (this.activeRole === 'fleshling' && this.previewFleshling) {
                    const f = this.previewFleshling;
                    f.isCrouching = (this.fleshlingPose === 'crouch');
                    f.yaw = this.previewYaw;
                    const spd = this.fleshlingPose === 'walk' ? 8.5 : 0.0;
                    f.updateAnimation(dt, spd, null, null);
                    f.root.position.set(0, 0.04, 0);
                }

                if (this.renderer && this.scene && this.camera) {
                    this.renderer.render(this.scene, this.camera);
                }
            };
            this.rafId = requestAnimationFrame(tick);
        }

        stopLoop() {
            if (this.rafId) {
                cancelAnimationFrame(this.rafId);
                this.rafId = null;
            }
        }
    }

    window.CustomizeModal = CustomizeModal;
})();
