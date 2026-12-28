/* ============================================================================
   MAIN.JS - Game Loop, First-Person Controller, Krator Senses & UI Orchestrator
   ============================================================================ */

class GameApp {
    constructor() {
        this.state = 'MENU'; // 'MENU' | 'LOBBY' | 'PLAYING' | 'ROUND_OVER'

        // Systems
        this.sound = new SoundSystem();
        this.initThree();
        this.map = new RealmMap(this.scene);
        this.map.spawnBoulders(1337);
        this.ripples = new SoundRippleManager(this.scene);
        this.ai = new AIController(this.map);

        this.net = new NetworkManager(this.sound, {
            onNetStatus: (txt) => this.updateNetStatusUI(txt),
            onBrowserStatus: (txt, color) => this.updateBrowserStatusUI(txt, color),
            onActiveLobbiesChanged: (lobbies) => this.renderActiveLobbiesList(lobbies),
            onLobbyUpdated: (lobby) => this.renderLobbyUI(lobby),
            onLobbyChatMessage: (entry) => this.appendLobbyChatMessage(entry),
            onJoinRejected: (reason) => this.handleJoinRejected(reason),
            onKickedFromLobby: (reason) => this.handleKickedFromLobby(reason),
            onLeaderStartMatchReq: () => { if (this.net.isHost) this.hostInitiateMatch(); },
            onMatchStart: (payload) => this.startMatchFromPayload(payload),
            onMatchRejoin: (payload) => this.startMatchFromPayload(payload, true),
            onPlayerDisconnectedInMatch: (playerId, name, role) => this.handlePlayerDisconnectedInMatchAuthority(playerId, name, role),
            onPlayerRejoinedInMatch: (oldId, newId, name, role, hatColor) => this.handlePlayerRejoinedInMatchAuthority(oldId, newId, name, role, hatColor),
            onEntityControlChanged: (msg) => this.applyEntityControlChangedLocal(msg),
            onClientStateUpdate: (peerId, st) => this.applyClientStateOnHost(peerId, st),
            onClientBoulderHit: (bId, peerId) => this.handleBoulderDestroyAuthority(bId, peerId),
            onClientKratorAction: (peerId, yaw, pitch) => this.handleKratorActionAuthority(yaw, pitch, peerId),
            onClientKratorTremor: (peerId) => this.handleKratorTremorAuthority(peerId),
            onClientRipple: (peerId, pos, intensity, label, sourceRole) => this.handleRippleAuthority(pos, intensity, peerId, label, sourceRole),
            onClientWiggleFree: (peerId) => this.handleClientWiggleFreeAuthority(peerId),
            onClientPlaceBoulder: (peerId, yaw, x, y, z) => this.handleClientPlaceBoulderAuthority(peerId, yaw, x, y, z),
            onWorldSnapshot: (snap) => this.applyWorldSnapshotOnClient(snap),
            onBoulderDestroy: (bId, destroyerId) => this.onBoulderDestroyedLocal(bId, destroyerId),
            onBoulderSpawned: (boulder, placerId, placerName) => this.onBoulderSpawnedLocal(boulder, placerId, placerName),
            onFleshlingCrushed: (fId, name, deathType, x, y, z) => this.onFleshlingCrushedLocal(fId, name, deathType, x, y, z),
            onFleshlingEscapedGrip: (fId, name, reason) => this.onFleshlingEscapedGripLocal(fId, name, reason),
            onSoundRipple: (pos, intensity, sourceId, label, sourceRole) => this.onSoundRippleLocal(pos, intensity, sourceId, label, sourceRole),
            onKratorTremor: (actorId) => this.onKratorTremorLocal(actorId),
            onRoundOver: (res) => this.startGloatPhase(res),
            onHostDisconnected: () => this.handleHostDisconnected()
        });

        // Entities
        this.krator = null;
        this.krators = []; // Array<KratorEntity> (1 in realm/meadow, 1..N in koloss)
        this.fleshlings = []; // Array<FleshlingEntity>
        this.entityMap = new Map();
        this.myEntity = null;
        this.isSpectating = false;
        this.spectatorReason = 'OBSERVER'; // 'OBSERVER' | 'CRUSHED'
        this.spectatorPos = new THREE.Vector3(0, 48, 0);
        this.spectatorVel = new THREE.Vector3();
        this.spectatorSpeed = 30;
        this.spectatorCycleIdx = 0;
        this.spectatorKratorCycleIdx = 0;
        this.spectatorFollowTarget = null;
        this.spectatorOrbitRadius = 12;

        // Match & Gloat stats
        this.currentMatchSeed = 1337;
        this.roundTimer = 180;
        this.totalFleshlingsCount = 6;
        this.bouldersShatteredCount = 0;
        this.snapshotSendTimer = 0;
        this.gloatTimer = 0;
        this.gloatDuration = 5.5;
        this.gloatResult = null;
        this.gloatCells = [];

        // Input state (Default strictly to Mouse & Keyboard; only switch to touch on actual screen touch)
        this.keys = {};
        this.inputState = {
            holdGrumble: false,
            holdRage: false
        };
        this.crouchToggle = false;
        this.pointerLocked = false;
        this.camYaw = 0;
        this.camPitch = 0;
        this.cameraShake = 0;

        // Mobile / Touch Input State (Default: false)
        this.isMobileTouch = false;
        this.lastTouchTime = 0;
        this.touchMoveX = 0;
        this.touchMoveY = 0;
        this.touchJump = false;
        this.touchSprint = false;
        this.touchCrouchHold = false;
        this.touchCrouchToggle = false;
        this.joystickTouchId = null;
        this.lookTouchId = null;
        this.lastLookTouchX = 0;
        this.lastLookTouchY = 0;
        this.pinchStartDist = null;
        this._lastWiggleBannerHtml = '';

        // Active UI sound ping markers for Calm Krator
        this.uiSoundPings = [];
        this.myCosmetics = window.KVFCosmetics
            ? window.KVFCosmetics.emptyCosmetics()
            : { krator: { skin: 'default', bling: [] }, fleshling: { skin: 'default', bling: [] } };
        this.myBling = [];
        this.voidShards = 0;
        this.unlockedCosmetics = window.KVFCosmetics
            ? window.KVFCosmetics.emptyUnlocks()
            : { kratorSkins: ['default'], fleshlingSkins: ['default'], bling: [] };
        this.lastAwardedRoundId = null;
        this.lastRoundShardAward = null;

        this.loadSavedUserSettings();
        this.bindUIEvents();
        this.bindInputEvents();
        this.bindMobileTouchEvents();

        // Auto-enable touch mode on touch-primary phones/tablets so mobile users never see desktop pointer-lock prompts
        const isCoarsePrimary = !!(window.matchMedia &&
            window.matchMedia('(pointer: coarse)').matches &&
            !window.matchMedia('(pointer: fine)').matches);
        const isSmallTouchScreen = ('ontouchstart' in window || navigator.maxTouchPoints > 0) &&
            Math.min(window.innerWidth, window.innerHeight) <= 768;
        if (isCoarsePrimary || isSmallTouchScreen) {
            this.setInputMode(true);
        }

        this.checkURLInviteCode();
        this.syncMicControlsUI();

        this.lastTime = performance.now();
        requestAnimationFrame((t) => this.animate(t));
    }

    loadSavedUserSettings() {
        try {
            // 1. Load persistent Void Shards & Cosmetic Unlocks (survives browser sessions on this device!)
            const progRaw = localStorage.getItem('kvf_progression_v1');
            if (progRaw) {
                const prog = JSON.parse(progRaw);
                if (prog && typeof prog === 'object') {
                    const parsedShards = parseInt(prog.voidShards, 10);
                    if (Number.isFinite(parsedShards) && parsedShards >= 0) {
                        this.voidShards = parsedShards;
                    }
                    if (window.KVFCosmetics && prog.unlockedCosmetics) {
                        this.unlockedCosmetics = window.KVFCosmetics.normalizeUnlocks(prog.unlockedCosmetics);
                    }
                }
            }

            const raw = localStorage.getItem('kvf_user_settings_v1');
            if (!raw) return;
            const cfg = JSON.parse(raw);
            if (!cfg || typeof cfg !== 'object') return;
            if (!progRaw) {
                const fallbackShards = parseInt(cfg.voidShards, 10);
                if (Number.isFinite(fallbackShards) && fallbackShards >= 0) {
                    this.voidShards = fallbackShards;
                }
                if (window.KVFCosmetics && cfg.unlockedCosmetics) {
                    this.unlockedCosmetics = window.KVFCosmetics.normalizeUnlocks(cfg.unlockedCosmetics);
                }
            }
            if (cfg.username && typeof cfg.username === 'string') {
                const nameInput = document.getElementById('username-input');
                if (nameInput) nameInput.value = cfg.username.slice(0, 18);
            }
            if (cfg.hatColor && typeof cfg.hatColor === 'string') {
                const hatSelect = document.getElementById('hat-color-select');
                if (hatSelect) hatSelect.value = cfg.hatColor;
            }
            if (window.KVFCosmetics) {
                if (cfg.cosmetics && typeof cfg.cosmetics === 'object') {
                    this.myCosmetics = window.KVFCosmetics.normalizeCosmetics(cfg.cosmetics);
                } else if (Array.isArray(cfg.bling)) {
                    const cleanB = window.KVFCosmetics.sanitize(cfg.bling);
                    this.myCosmetics = window.KVFCosmetics.decodeAll(cleanB);
                }
                // Strip any cosmetics that are locked behind Realm Crates!
                this.myCosmetics = window.KVFCosmetics.enforceUnlocksOnCosmetics(this.myCosmetics, this.unlockedCosmetics);
                this.myBling = window.KVFCosmetics.encode(this.myCosmetics);
                if (this.net) {
                    this.net.myBling = [...this.myBling];
                }
            } else if (Array.isArray(cfg.bling) && this.net) {
                this.myBling = this.net.sanitizeBlingList(cfg.bling);
                this.net.myBling = [...this.myBling];
            }
            if (this.sound) {
                if (typeof cfg.micGain === 'number' && cfg.micGain >= 0.5 && cfg.micGain <= 4.5) {
                    this.sound.micGain = cfg.micGain;
                }
                if (typeof cfg.noiseGate === 'number' && cfg.noiseGate >= 0 && cfg.noiseGate <= 0.25) {
                    this.sound.noiseGate = cfg.noiseGate;
                }
                if (typeof cfg.masterOutputVolume === 'number' && cfg.masterOutputVolume >= 0.2 && cfg.masterOutputVolume <= 2.0) {
                    this.sound.setMasterOutputVolume(cfg.masterOutputVolume);
                }
                if (cfg.selectedDeviceId && typeof cfg.selectedDeviceId === 'string') {
                    this.sound.selectedDeviceId = cfg.selectedDeviceId;
                }
            }
        } catch (e) {}
    }

    saveUserSettings() {
        try {
            const nameInput = document.getElementById('username-input');
            const hatSelect = document.getElementById('hat-color-select');
            const cleanShards = Math.max(0, parseInt(this.voidShards, 10) || 0);
            const cleanUnlocks = window.KVFCosmetics
                ? window.KVFCosmetics.normalizeUnlocks(this.unlockedCosmetics)
                : this.unlockedCosmetics;
            const cfg = {
                username: nameInput ? (nameInput.value || '').trim() : '',
                hatColor: hatSelect ? hatSelect.value : '#ef4444',
                bling: Array.isArray(this.myBling) ? this.myBling : [],
                cosmetics: this.myCosmetics || null,
                voidShards: cleanShards,
                unlockedCosmetics: cleanUnlocks,
                micGain: this.sound ? this.sound.micGain : 2.0,
                noiseGate: this.sound ? this.sound.noiseGate : 0.03,
                masterOutputVolume: this.sound ? this.sound.masterOutputVolume : 1.0,
                selectedDeviceId: this.sound ? (this.sound.selectedDeviceId || '') : ''
            };
            localStorage.setItem('kvf_user_settings_v1', JSON.stringify(cfg));
            localStorage.setItem('kvf_progression_v1', JSON.stringify({
                voidShards: cleanShards,
                unlockedCosmetics: cleanUnlocks
            }));
        } catch (e) {}
    }

    updateShardBalanceUI() {
        const C = window.KVFCosmetics;
        const shards = Math.max(0, parseInt(this.voidShards, 10) || 0);
        const html = C
            ? `${C.shardIconSvg(14)} <span>${shards.toLocaleString()}</span>`
            : String(shards);
        ['menu-shards-pill', 'lobby-shards-pill'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.innerHTML = html;
        });
        if (this.customizeModal && this.customizeModal.isOpen) {
            this.customizeModal.refreshUI();
        }
    }

    openMysteryCrate() {
        const C = window.KVFCosmetics;
        if (!C) return null;
        const cost = C.CRATE_COST || 100;
        const shards = Math.max(0, parseInt(this.voidShards, 10) || 0);
        if (shards < cost) return null;

        const unlocks = C.normalizeUnlocks(this.unlockedCosmetics);
        const winner = C.rollCrateItem(unlocks);
        if (!winner) return null;

        // Deduct Void Shards & permanently record unlock immediately
        this.voidShards = shards - cost;
        if (winner.kind === 'skin') {
            const key = winner.role === 'krator' ? 'kratorSkins' : 'fleshlingSkins';
            if (!unlocks[key].includes(winner.id)) unlocks[key].push(winner.id);
        } else if (winner.kind === 'bling') {
            if (!unlocks.bling.includes(winner.id)) unlocks.bling.push(winner.id);
        }
        this.unlockedCosmetics = unlocks;
        this.saveUserSettings();
        this.updateShardBalanceUI();
        return winner;
    }

    initThree() {
        this.container = document.getElementById('game-canvas-container');
        this.scene = new THREE.Scene();

        this.camera = new THREE.PerspectiveCamera(78, window.innerWidth / window.innerHeight, 0.25, 480);
        this.camera.rotation.order = 'YXZ';
        this.camera.up.set(0, 1, 0);
        this.scene.add(this.camera);

        // Close-up camera for Victory Gloat Pop-Up
        this.gloatCamera = new THREE.PerspectiveCamera(48, 16 / 9, 0.25, 420);
        this.gloatCamera.up.set(0, 1, 0);
        this.scene.add(this.gloatCamera);

        this.renderer = new THREE.WebGLRenderer({
            antialias: true,
            powerPreference: 'high-performance',
            logarithmicDepthBuffer: true
        });
        this.renderer.setSize(window.innerWidth, window.innerHeight);
        // Start at 1.0 pixel ratio on Menu/Lobby so 4K/fullscreen menus never lag; raised during PLAYING
        this.renderer.setPixelRatio(1.0);
        this.renderer.shadowMap.enabled = true;
        this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        this.renderer.shadowMap.autoUpdate = false;
        this.renderer.shadowMap.needsUpdate = true;
        this.container.appendChild(this.renderer.domElement);

        window.addEventListener('resize', () => this.handleViewportResize());
        window.addEventListener('orientationchange', () => {
            this.handleViewportResize();
            setTimeout(() => this.handleViewportResize(), 120);
        });
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', () => this.handleViewportResize());
        }
        this.handleViewportResize();
    }

    getAdjustedFOV(baseFov) {
        const aspect = (this.camera && this.camera.aspect)
            ? this.camera.aspect
            : (window.innerWidth / Math.max(1, window.innerHeight));
        if (aspect >= 1.0) return baseFov;
        // Compensate vertical FOV on portrait mobile viewports so horizontal FOV doesn't feel tunnel-zoomed
        return Math.min(106, baseFov + (1.0 - aspect) * 34);
    }

    handleViewportResize() {
        if (!this.camera || !this.renderer) return;
        const w = Math.max(1, window.innerWidth);
        const h = Math.max(1, window.innerHeight);
        this.camera.aspect = w / h;
        if (this.state !== 'PLAYING') {
            this.camera.fov = this.getAdjustedFOV(78);
        }
        this.camera.updateProjectionMatrix();
        this.renderer.setSize(w, h);
    }

    checkURLInviteCode() {
        const params = new URLSearchParams(window.location.search);
        const room = params.get('room') || params.get('code') || params.get('join');
        if (room) {
            const codeInput = document.getElementById('join-code-input');
            if (codeInput) codeInput.value = room.toUpperCase().slice(0, 6);
        }
        if (params.get('touch') === '1') {
            this.forceTouchMode = true;
            this.setInputMode(true);
        }
        const nameInput = document.getElementById('username-input');
        if (nameInput && !nameInput.value) {
            nameInput.value = 'Explorer' + Math.floor(10 + Math.random() * 89);
        }
    }

    async refreshAudioDeviceSelects() {
        if (!this.sound) return;
        const devices = await this.sound.listAudioInputDevices();
        const selectedId = this.sound.selectedDeviceId || '';
        ['mic-device-select', 'lobby-mic-device-select'].forEach(id => {
            const sel = document.getElementById(id);
            if (!sel) return;
            sel.innerHTML = '';
            const defOpt = document.createElement('option');
            defOpt.value = '';
            defOpt.textContent = 'Default Microphone Input';
            sel.appendChild(defOpt);
            devices.forEach((d, idx) => {
                if (!d.deviceId || d.deviceId === 'default') return;
                const opt = document.createElement('option');
                opt.value = d.deviceId;
                opt.textContent = d.label || `Microphone #${idx + 1}`;
                sel.appendChild(opt);
            });
            sel.value = selectedId;
        });
    }

    syncMicControlsUI() {
        const active = !!(this.sound && this.sound.micEnabled);
        const loopback = !!(this.sound && this.sound.micTestLoopback);
        const gain = this.sound ? this.sound.micGain : 2.0;
        const gate = this.sound ? this.sound.noiseGate : 0.03;
        const outVol = this.sound ? this.sound.masterOutputVolume : 1.0;

        ['mic-toggle-btn', 'lobby-mic-toggle-btn'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn) {
                btn.textContent = active ? 'Mic Active ✓' : 'Enable Mic';
                btn.className = active ? 'btn btn-primary btn-sm' : 'btn btn-secondary btn-sm';
            }
        });

        ['mic-loopback-btn', 'lobby-mic-loopback-btn'].forEach(id => {
            const btn = document.getElementById(id);
            if (btn) {
                btn.textContent = loopback ? '🎧 Stop Hearing' : '🎧 Hear Myself';
                btn.className = 'btn btn-secondary btn-sm' + (loopback ? ' btn-loopback-active' : '');
            }
        });

        ['mic-gain-slider', 'lobby-mic-gain-slider'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = String(gain);
        });
        ['mic-gain-val', 'lobby-mic-gain-val'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = gain.toFixed(1) + 'x';
        });

        ['mic-gate-slider', 'lobby-mic-gate-slider'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = String(gate);
        });
        ['mic-gate-val', 'lobby-mic-gate-val'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = Math.round(gate * 100) + '%';
        });

        // Position yellow Noise Gate marker on the mic bar so players can visually see if their voice clears the gate
        const gatePct = Math.min(96, Math.max(2, Math.round(gate * gain * 3.2 * 100)));
        ['menu-gate-marker', 'lobby-gate-marker'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.style.left = gatePct + '%';
        });

        ['output-vol-slider', 'lobby-output-vol-slider'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.value = String(outVol);
        });
        ['output-vol-val', 'lobby-output-vol-val'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.textContent = Math.round(outVol * 100) + '%';
        });

        ['mic-device-select', 'lobby-mic-device-select'].forEach(id => {
            const sel = document.getElementById(id);
            if (sel && this.sound) sel.value = this.sound.selectedDeviceId || '';
        });

        const mobMicBtn = document.getElementById('mob-btn-mic');
        if (mobMicBtn) {
            mobMicBtn.classList.toggle('mic-on', active);
            if (!active) {
                mobMicBtn.classList.remove('mic-speaking');
                mobMicBtn.textContent = '🔇 MIC';
            } else if (!mobMicBtn.classList.contains('mic-speaking')) {
                mobMicBtn.textContent = '🎤 MIC';
            }
        }
    }

    async toggleLocalMicrophone() {
        const active = await this.sound.toggleMicrophone();
        await this.refreshAudioDeviceSelects();
        this.syncMicControlsUI();
        if (active) {
            this.net.notifyMicEnabled();
        } else {
            this.net.notifyMicSettingsChanged();
        }
        return active;
    }

    /* ========================================================================
       UI & LOBBY EVENTS
       ======================================================================== */
    bindUIEvents() {
        const usernameInput = document.getElementById('username-input');
        const hatSelect = document.getElementById('hat-color-select');
        const errorMsg = document.getElementById('menu-error-msg');

        this.refreshAudioDeviceSelects();
        if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) {
            navigator.mediaDevices.addEventListener('devicechange', () => {
                this.refreshAudioDeviceSelects();
            });
        }

        // Microphone toggle & sliders (shared between Main Menu, Lobby Screen & Mobile In-Game HUD)
        const handleMicToggle = async () => {
            await this.toggleLocalMicrophone();
        };

        const micToggleBtn = document.getElementById('mic-toggle-btn');
        if (micToggleBtn) micToggleBtn.addEventListener('click', handleMicToggle);
        const lobbyMicToggleBtn = document.getElementById('lobby-mic-toggle-btn');
        if (lobbyMicToggleBtn) lobbyMicToggleBtn.addEventListener('click', handleMicToggle);

        // "Hear Myself" Mic Loopback Test (Main Menu & Lobby)
        const handleLoopbackToggle = async () => {
            this.sound.ensureContext();
            if (!this.sound.micEnabled) {
                const ok = await this.sound.toggleMicrophone();
                await this.refreshAudioDeviceSelects();
                if (!ok) {
                    this.syncMicControlsUI();
                    return;
                }
                this.net.notifyMicEnabled();
            }
            this.sound.setMicLoopback(!this.sound.micTestLoopback);
            this.syncMicControlsUI();
        };
        const micLoopbackBtn = document.getElementById('mic-loopback-btn');
        if (micLoopbackBtn) micLoopbackBtn.addEventListener('click', handleLoopbackToggle);
        const lobbyMicLoopbackBtn = document.getElementById('lobby-mic-loopback-btn');
        if (lobbyMicLoopbackBtn) lobbyMicLoopbackBtn.addEventListener('click', handleLoopbackToggle);

        // "Test Sound" Stereo Speaker Output Chime (Main Menu & Lobby)
        const handleAudioTestTone = () => {
            this.sound.playAudioTestTone();
            ['audio-test-btn', 'lobby-audio-test-btn'].forEach(id => {
                const btn = document.getElementById(id);
                if (btn) {
                    btn.textContent = '🔊 Playing...';
                    setTimeout(() => { btn.textContent = '🔊 Test Sound'; }, 900);
                }
            });
        };
        const audioTestBtn = document.getElementById('audio-test-btn');
        if (audioTestBtn) audioTestBtn.addEventListener('click', handleAudioTestTone);
        const lobbyAudioTestBtn = document.getElementById('lobby-audio-test-btn');
        if (lobbyAudioTestBtn) lobbyAudioTestBtn.addEventListener('click', handleAudioTestTone);

        // Microphone Input Device Selector
        const handleDeviceChange = async (e) => {
            const devId = e.target.value || '';
            await this.sound.selectAudioInputDevice(devId);
            await this.refreshAudioDeviceSelects();
            this.syncMicControlsUI();
            this.saveUserSettings();
            if (this.sound.micEnabled) {
                this.net.notifyMicEnabled();
            }
        };
        const micDeviceSelect = document.getElementById('mic-device-select');
        if (micDeviceSelect) micDeviceSelect.addEventListener('change', handleDeviceChange);
        const lobbyMicDeviceSelect = document.getElementById('lobby-mic-device-select');
        if (lobbyMicDeviceSelect) lobbyMicDeviceSelect.addEventListener('change', handleDeviceChange);

        const handleGainInput = (e) => {
            this.sound.micGain = parseFloat(e.target.value);
            this.syncMicControlsUI();
            this.saveUserSettings();
            this.net.notifyMicSettingsChanged();
        };
        const gainSlider = document.getElementById('mic-gain-slider');
        if (gainSlider) gainSlider.addEventListener('input', handleGainInput);
        const lobbyGainSlider = document.getElementById('lobby-mic-gain-slider');
        if (lobbyGainSlider) lobbyGainSlider.addEventListener('input', handleGainInput);

        const handleGateInput = (e) => {
            this.sound.noiseGate = parseFloat(e.target.value);
            this.syncMicControlsUI();
            this.saveUserSettings();
        };
        const gateSlider = document.getElementById('mic-gate-slider');
        if (gateSlider) gateSlider.addEventListener('input', handleGateInput);
        const lobbyGateSlider = document.getElementById('lobby-mic-gate-slider');
        if (lobbyGateSlider) lobbyGateSlider.addEventListener('input', handleGateInput);

        const handleOutputVolInput = (e) => {
            this.sound.setMasterOutputVolume(parseFloat(e.target.value));
            this.syncMicControlsUI();
            this.saveUserSettings();
        };
        const outputVolSlider = document.getElementById('output-vol-slider');
        if (outputVolSlider) outputVolSlider.addEventListener('input', handleOutputVolInput);
        const lobbyOutputVolSlider = document.getElementById('lobby-output-vol-slider');
        if (lobbyOutputVolSlider) lobbyOutputVolSlider.addEventListener('input', handleOutputVolInput);

        if (usernameInput) {
            usernameInput.addEventListener('change', () => this.saveUserSettings());
        }

        // Host Game Button
        document.getElementById('host-btn').addEventListener('click', () => {
            this.sound.ensureContext();
            errorMsg.textContent = '';
            const name = (usernameInput.value || '').trim() || 'RealmLeader';
            this.saveUserSettings();
            this.showScreen('LOBBY');
            this.net.hostGame(name, hatSelect.value, this.myBling || []);
        });

        // Join Game Button
        document.getElementById('join-btn').addEventListener('click', () => {
            this.sound.ensureContext();
            const code = document.getElementById('join-code-input').value.trim().toUpperCase();
            const name = (usernameInput.value || '').trim() || 'GnomeRunner';
            if (!code) {
                errorMsg.textContent = 'Please enter a 5-character lobby code to join.';
                return;
            }
            this.saveUserSettings();
            errorMsg.textContent = 'Connecting to lobby ' + code + '...';
            this.net.joinGame(code, name, hatSelect.value, (err) => {
                errorMsg.textContent = err;
                this.showScreen('MENU');
            }, this.myBling || []);
        });

        // Copy Lobby Code & Copy Invite Link
        const copyCodeBtn = document.getElementById('copy-code-btn');
        copyCodeBtn.addEventListener('click', () => {
            navigator.clipboard.writeText(this.net.lobbyState.roomCode || '').catch(() => {});
            copyCodeBtn.textContent = 'Copied!';
            setTimeout(() => { copyCodeBtn.textContent = 'Copy Code'; }, 1500);
        });

        const copyLinkBtn = document.getElementById('copy-link-btn');
        copyLinkBtn.addEventListener('click', () => {
            const url = new URL(window.location.href);
            url.searchParams.set('room', this.net.lobbyState.roomCode || '');
            navigator.clipboard.writeText(url.toString()).catch(() => {});
            copyLinkBtn.textContent = 'Link Copied!';
            setTimeout(() => { copyLinkBtn.textContent = 'Copy Link'; }, 1500);
        });

        // Lobby Role Selection Buttons
        document.getElementById('select-krator-btn').addEventListener('click', () => {
            this.net.requestRoleChange('krator', hatSelect.value);
        });

        document.getElementById('select-fleshling-btn').addEventListener('click', () => {
            this.net.requestRoleChange('fleshling', hatSelect.value);
        });

        document.getElementById('select-spectator-btn').addEventListener('click', () => {
            this.net.requestRoleChange('spectator', hatSelect.value);
        });

        hatSelect.addEventListener('change', () => {
            this.saveUserSettings();
            if (this.customizeModal) this.customizeModal.refreshHatSwatchSelection();
            const me = this.net.lobbyState.players.find(p => p.id === this.net.myId);
            const currentRole = me ? me.role : 'fleshling';
            this.net.requestRoleChange(currentRole, hatSelect.value);
        });

        // Lobby Display Name Change (supports Enter, Change button, or blur/change; resolves duplicates automatically)
        const lobbyNameInput = document.getElementById('lobby-name-input');
        const lobbyNameSaveBtn = document.getElementById('lobby-name-save-btn');
        const submitLobbyName = (showFeedback = true) => {
            if (!lobbyNameInput) return;
            const me = (this.net.lobbyState && this.net.lobbyState.players || []).find(p => p.id === this.net.myId);
            const trimmed = (lobbyNameInput.value || '').trim().slice(0, 18);
            if (!trimmed) {
                lobbyNameInput.value = (me && me.name) || this.net.myName || '';
                return;
            }
            if (usernameInput) {
                usernameInput.value = trimmed;
            }
            this.saveUserSettings();
            if (!me || me.name !== trimmed) {
                this.net.requestNameChange(trimmed);
            }
            if (showFeedback && lobbyNameSaveBtn) {
                lobbyNameSaveBtn.textContent = 'Saved!';
                setTimeout(() => { lobbyNameSaveBtn.textContent = 'Change'; }, 1200);
            }
        };
        if (lobbyNameSaveBtn) {
            lobbyNameSaveBtn.addEventListener('click', () => {
                if (lobbyNameInput) lobbyNameInput.blur();
                submitLobbyName(true);
            });
        }
        if (lobbyNameInput) {
            lobbyNameInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    lobbyNameInput.blur();
                    submitLobbyName(true);
                }
            });
            lobbyNameInput.addEventListener('change', () => {
                submitLobbyName(false);
            });
        }

        // Leader Settings: Map & Gamemode, Koloss Count Stepper, Total Players Stepper, Power Uses & Survival Timer
        const mapSelect = document.getElementById('lobby-map-select');
        const decKolossBtn = document.getElementById('decrease-koloss-btn');
        const incKolossBtn = document.getElementById('increase-koloss-btn');
        const decPlayersBtn = document.getElementById('decrease-players-btn');
        const incPlayersBtn = document.getElementById('increase-players-btn');
        const tremorUsesSelect = document.getElementById('lobby-tremor-uses-select');
        const invisUsesSelect = document.getElementById('lobby-invis-uses-select');
        const privateCheckbox = document.getElementById('lobby-private-checkbox');
        const timeSelect = document.getElementById('round-time-select');

        const pushLeaderSettings = (overrides = {}) => {
            if (!this.net.isLobbyLeader()) return;
            const curMax = overrides.maxPlayers !== undefined ? overrides.maxPlayers : (this.net.lobbyState.maxPlayers || 7);
            const curTime = overrides.roundDuration !== undefined ? overrides.roundDuration : timeSelect.value;
            const curMap = overrides.mapId !== undefined ? overrides.mapId : (this.net.lobbyState.mapId || 'realm');
            const curKoloss = overrides.kolossCount !== undefined ? overrides.kolossCount : (this.net.lobbyState.kolossCount || 2);
            const curTremor = overrides.tremorUsesPerGame !== undefined
                ? overrides.tremorUsesPerGame
                : (tremorUsesSelect ? parseInt(tremorUsesSelect.value, 10) : this.net.lobbyState.tremorUsesPerGame);
            const curInvis = overrides.invisUsesPerGame !== undefined
                ? overrides.invisUsesPerGame
                : (invisUsesSelect ? parseInt(invisUsesSelect.value, 10) : this.net.lobbyState.invisUsesPerGame);
            const curPrivate = overrides.isPrivate !== undefined
                ? !!overrides.isPrivate
                : (privateCheckbox ? !!privateCheckbox.checked : !!this.net.lobbyState.isPrivate);
            this.net.requestUpdateLeaderSettings(curMax, curTime, curMap, curKoloss, curTremor, curInvis, curPrivate);
        };

        if (mapSelect) {
            mapSelect.addEventListener('change', () => {
                const nextMap = mapSelect.value;
                // Default Tremor Uses to 0 on Map 2 (Meadow) & Map 3 (Koloss), and 1 on Map 1 (Krator's Realm)
                const defaultTremor = nextMap === 'realm' ? 1 : 0;
                pushLeaderSettings({ mapId: nextMap, tremorUsesPerGame: defaultTremor });
            });
        }

        if (incKolossBtn) {
            incKolossBtn.addEventListener('click', () => {
                if (!this.net.isLobbyLeader()) return;
                const curMax = this.net.lobbyState.maxPlayers || 7;
                const curKoloss = this.net.lobbyState.kolossCount || 2;
                if (curKoloss >= curMax - 1) return;
                pushLeaderSettings({ mapId: 'koloss', kolossCount: curKoloss + 1 });
            });
        }

        if (decKolossBtn) {
            decKolossBtn.addEventListener('click', () => {
                if (!this.net.isLobbyLeader()) return;
                const curKoloss = this.net.lobbyState.kolossCount || 2;
                if (curKoloss <= 1) return;
                pushLeaderSettings({ mapId: 'koloss', kolossCount: curKoloss - 1 });
            });
        }

        if (incPlayersBtn) {
            incPlayersBtn.addEventListener('click', () => {
                if (!this.net.isLobbyLeader()) return;
                const curMax = this.net.lobbyState.maxPlayers || 7;
                if (curMax >= 13) return;
                pushLeaderSettings({ maxPlayers: curMax + 1 });
            });
        }

        if (decPlayersBtn) {
            decPlayersBtn.addEventListener('click', () => {
                if (!this.net.isLobbyLeader()) return;
                const curMax = this.net.lobbyState.maxPlayers || 7;
                if (curMax <= 2) return;
                // Decreasing below active human count automatically converts the last active player into a Spectator!
                pushLeaderSettings({ maxPlayers: curMax - 1 });
            });
        }

        if (tremorUsesSelect) {
            tremorUsesSelect.addEventListener('change', () => {
                pushLeaderSettings({ tremorUsesPerGame: parseInt(tremorUsesSelect.value, 10) });
            });
        }

        if (invisUsesSelect) {
            invisUsesSelect.addEventListener('change', () => {
                pushLeaderSettings({ invisUsesPerGame: parseInt(invisUsesSelect.value, 10) });
            });
        }

        if (privateCheckbox) {
            privateCheckbox.addEventListener('change', () => {
                pushLeaderSettings({ isPrivate: !!privateCheckbox.checked });
            });
        }

        // Character Customization Modal (Skins + Bling + Loadout + Live 3D Preview — Main Menu & Lobby)
        const syncBlingBarUI = () => {
            if (this.customizeModal) {
                this.customizeModal.updateSummaryBadges();
            }
            const C = window.KVFCosmetics;
            const curLoadout = (this.myCosmetics && this.myCosmetics.fleshling && this.myCosmetics.fleshling.loadout)
                || (C ? C.getLoadoutFromList(this.myBling || []) : 'invis');
            const lDef = C ? C.getLoadoutDef(curLoadout) : null;
            const lobbyLoadoutBar = document.getElementById('lobby-loadout-bar');
            if (lobbyLoadoutBar) {
                lobbyLoadoutBar.querySelectorAll('.loadout-pill').forEach(btn => {
                    btn.classList.toggle('is-active', btn.getAttribute('data-loadout') === curLoadout);
                });
            }
            const lobbyLoadoutDesc = document.getElementById('lobby-loadout-desc');
            if (lobbyLoadoutDesc && lDef) {
                lobbyLoadoutDesc.textContent = lDef.desc || '';
            }
        };
        this.syncBlingBarUI = syncBlingBarUI;

        const applyCosmeticsChange = (nextCosmetics) => {
            const C = window.KVFCosmetics;
            this.myCosmetics = C
                ? C.enforceUnlocksOnCosmetics(nextCosmetics, this.unlockedCosmetics)
                : nextCosmetics;
            this.myBling = C ? C.encode(this.myCosmetics) : [];
            if (this.net) {
                this.net.myBling = [...this.myBling];
                this.net.requestBlingChange(this.myBling);
            }
            this.saveUserSettings();
            syncBlingBarUI();
        };

        // Quick Lobby Fleshling Loadout Selector (synced bidirectionally with Customize Modal!)
        const lobbyLoadoutBar = document.getElementById('lobby-loadout-bar');
        if (lobbyLoadoutBar) {
            lobbyLoadoutBar.querySelectorAll('.loadout-pill').forEach(btn => {
                btn.addEventListener('click', () => {
                    const lid = btn.getAttribute('data-loadout');
                    const C = window.KVFCosmetics;
                    if (!lid || (C && !C.isValidLoadout(lid))) return;
                    const next = C ? C.normalizeCosmetics(this.myCosmetics) : { krator: { skin: 'default', bling: [] }, fleshling: { skin: 'default', bling: [], loadout: 'invis' } };
                    next.fleshling.loadout = lid;
                    applyCosmeticsChange(next);
                    if (this.customizeModal && this.customizeModal.isOpen) {
                        this.customizeModal.refreshUI();
                    }
                });
            });
        }

        if (window.CustomizeModal) {
            this.customizeModal = new window.CustomizeModal({
                getCosmetics: () => this.myCosmetics,
                getHatColor: () => (hatSelect ? hatSelect.value : '#ef4444'),
                getCurrentRole: () => {
                    if (this.state === 'LOBBY' && this.net && this.net.lobbyState) {
                        const me = (this.net.lobbyState.players || []).find(p => p.id === this.net.myId);
                        if (me && (me.role === 'krator' || me.role === 'fleshling')) return me.role;
                    }
                    return null;
                },
                getWinCount: () => {
                    if (this.net && this.net.lobbyState) {
                        const me = (this.net.lobbyState.players || []).find(p => p.id === this.net.myId);
                        if (me && typeof me.wins === 'number') return me.wins;
                    }
                    return 0;
                },
                getShards: () => this.voidShards,
                getUnlocks: () => this.unlockedCosmetics,
                onOpenCrate: () => this.openMysteryCrate(),
                sound: this.sound,
                onChange: (nextCosmetics) => {
                    applyCosmeticsChange(nextCosmetics);
                },
                onHatColorChange: (hex) => {
                    if (hatSelect) hatSelect.value = hex;
                    this.saveUserSettings();
                    if (this.net && this.net.roomCode) {
                        const me = (this.net.lobbyState && this.net.lobbyState.players || []).find(p => p.id === this.net.myId);
                        const currentRole = me ? me.role : 'fleshling';
                        this.net.requestRoleChange(currentRole, hex);
                    }
                }
            });
        }

        const menuCustomizeBtn = document.getElementById('menu-customize-btn');
        if (menuCustomizeBtn) {
            menuCustomizeBtn.addEventListener('click', () => {
                if (this.customizeModal) this.customizeModal.open();
            });
        }
        const lobbyCustomizeBtn = document.getElementById('lobby-customize-btn');
        if (lobbyCustomizeBtn) {
            lobbyCustomizeBtn.addEventListener('click', () => {
                if (this.customizeModal) this.customizeModal.open();
            });
        }
        syncBlingBarUI();
        this.updateShardBalanceUI();

        const kickCancelBtn = document.getElementById('kick-decrease-cancel-btn');
        if (kickCancelBtn) {
            kickCancelBtn.addEventListener('click', () => {
                this.closeKickToDecreaseModal();
            });
        }

        timeSelect.addEventListener('change', () => {
            pushLeaderSettings({ roundDuration: timeSelect.value });
        });

        // Lobby Text Chat (Enter to send + Send button)
        const lobbyChatInput = document.getElementById('lobby-chat-input');
        const lobbyChatSendBtn = document.getElementById('lobby-chat-send-btn');
        const submitLobbyChat = () => {
            if (!lobbyChatInput) return;
            const text = lobbyChatInput.value;
            if (this.net.sendLobbyChat(text)) {
                lobbyChatInput.value = '';
            }
            lobbyChatInput.focus();
        };
        if (lobbyChatSendBtn) {
            lobbyChatSendBtn.addEventListener('click', submitLobbyChat);
        }
        if (lobbyChatInput) {
            lobbyChatInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    submitLobbyChat();
                }
            });
        }

        // Leave Lobby
        document.getElementById('leave-lobby-btn').addEventListener('click', () => {
            this.closeKickToDecreaseModal();
            this.resetLobbyChatUI();
            this.net.cleanup();
            this.showScreen('MENU');
        });

        // Start Match (Leader Only — works for Host or transferred Leader!)
        document.getElementById('start-match-btn').addEventListener('click', () => {
            if (!this.net.isLobbyLeader()) return;
            this.net.requestStartMatch();
        });

        // Return to Lobby from Round Over
        document.getElementById('return-lobby-btn').addEventListener('click', () => {
            this.showScreen('LOBBY');
            this.renderLobbyUI(this.net.lobbyState);
        });
    }

    openKickToDecreaseModal() {
        const modal = document.getElementById('kick-decrease-modal');
        const listEl = document.getElementById('kick-decrease-list');
        if (!modal || !listEl) return;

        const players = (this.net.lobbyState.players || []).filter(p => p.id !== this.net.myId);
        listEl.innerHTML = '';

        if (players.length === 0) {
            modal.classList.add('hidden');
            return;
        }

        const curMax = this.net.lobbyState.maxPlayers || 7;
        players.forEach(p => {
            const row = document.createElement('div');
            row.className = 'player-row';
            const roleLabel = p.role === 'krator' ? 'KRATOR' : p.role === 'spectator' ? 'SPECTATOR' : 'FLESHLING';
            row.innerHTML = `
                <div class="player-info">
                    <strong>${this.escapeHtml(p.name)}</strong>
                    <span class="role-badge ${p.role}" style="font-size:0.68rem; padding:2px 7px;">${roleLabel}</span>
                </div>
                <button class="btn btn-danger btn-sm">Kick &amp; Set to ${curMax - 1}</button>
            `;
            const kickBtn = row.querySelector('button');
            kickBtn.addEventListener('click', () => {
                this.closeKickToDecreaseModal();
                this.net.requestKickPlayer(p.id, true);
            });
            listEl.appendChild(row);
        });

        modal.classList.remove('hidden');
    }

    closeKickToDecreaseModal() {
        const modal = document.getElementById('kick-decrease-modal');
        if (modal) modal.classList.add('hidden');
    }

    handleJoinRejected(reason) {
        this.closeKickToDecreaseModal();
        this.showScreen('MENU');
        const errorMsg = document.getElementById('menu-error-msg');
        if (errorMsg) {
            errorMsg.textContent = reason || 'Could not join lobby (Lobby is full).';
        }
    }

    handleKickedFromLobby(reason) {
        this.closeKickToDecreaseModal();
        this.resetLobbyChatUI();
        this.showScreen('MENU');
        const errorMsg = document.getElementById('menu-error-msg');
        if (errorMsg) {
            errorMsg.textContent = reason || 'You were removed from the lobby by the Leader.';
        }
    }

    updateNetStatusUI(txt) {
        const pill = document.getElementById('net-status-pill');
        if (pill) pill.textContent = txt;
    }

    updateBrowserStatusUI(txt, color = '#4ade80') {
        const badge = document.getElementById('browser-status-badge');
        if (badge) {
            badge.textContent = txt;
            badge.style.color = color;
        }
    }

    renderActiveLobbiesList(lobbies) {
        const listEl = document.getElementById('active-lobbies-list');
        if (!listEl) return;
        listEl.innerHTML = '';

        if (!lobbies || lobbies.length === 0) {
            listEl.innerHTML = `
                <div style="color:var(--text-muted); font-size:0.84rem; text-align:center; padding: 24px 10px;">
                    No open lobbies found right now — click <strong style="color:var(--border-gold);">Host Game</strong> to open one!
                </div>
            `;
            return;
        }

        // Deterministic sort: 1) Active players in lobby (desc), 2) Lobby size (desc), 3) Alphanumerical by roomCode (asc)
        const sortedLobbies = [...lobbies].sort((a, b) => {
            const maxA = a.maxPlayers || ((a.fleshlingCount || 6) + 1);
            const maxB = b.maxPlayers || ((b.fleshlingCount || 6) + 1);
            const actA = a.activeCount !== undefined ? a.activeCount : Math.min(a.humanCount || 1, maxA);
            const actB = b.activeCount !== undefined ? b.activeCount : Math.min(b.humanCount || 1, maxB);
            if (actB !== actA) return actB - actA;
            if (maxB !== maxA) return maxB - maxA;
            return String(a.roomCode || '').localeCompare(String(b.roomCode || ''), undefined, { numeric: true, sensitivity: 'base' });
        });

        sortedLobbies.forEach(item => {
            const row = document.createElement('div');
            row.className = 'player-row';
            const humanCount = item.humanCount || 1;
            const maxPlayers = item.maxPlayers || ((item.fleshlingCount || 6) + 1);
            const activeCount = item.activeCount !== undefined ? item.activeCount : Math.min(humanCount, maxPlayers);
            const specCount = Math.max(0, humanCount - activeCount);
            const isFullActive = activeCount >= maxPlayers;
            const statusText = item.inMatch ? 'IN MATCH (SPECTATE)' : (isFullActive ? 'FULL (JOIN AS SPECTATOR)' : 'OPEN LOBBY');
            const statusClass = item.inMatch ? 'krator' : (isFullActive ? 'spectator' : 'fleshling');
            const btnText = (item.inMatch || isFullActive) ? 'Spectate' : 'Join';
            const mapName = item.mapId === 'meadow' ? 'The Meadow' : (item.mapId === 'koloss' ? 'The Koloss Realm' : "Krator's Realm");
            row.innerHTML = `
                <div class="player-info" style="flex-direction:column; align-items:flex-start; gap:2px;">
                    <div>
                        <strong style="color:#fff;">${this.escapeHtml(item.hostName)}'s Lobby</strong>
                        <span style="font-family:var(--font-mono); color:var(--border-gold); font-size:0.82rem; margin-left:6px;">[${this.escapeHtml(item.roomCode)}]</span>
                        <span style="font-size:0.74rem; color:#fde047; margin-left:6px;">&bull; ${mapName}</span>
                    </div>
                    <div style="font-size:0.75rem; color:var(--text-muted);">
                        ${activeCount}/${maxPlayers} Active${specCount > 0 ? ` (+${specCount} Spec)` : ''} &bull; ${item.fleshlingCount || (maxPlayers - 1)} Fleshlings &bull; <span class="role-badge ${statusClass}" style="padding:1px 6px; font-size:0.68rem;">${statusText}</span>
                    </div>
                </div>
                <button class="btn btn-primary btn-sm" data-code="${this.escapeHtml(item.roomCode)}">${btnText}</button>
            `;
            const joinBtn = row.querySelector('button');
            joinBtn.addEventListener('click', () => {
                this.sound.ensureContext();
                const codeInput = document.getElementById('join-code-input');
                if (codeInput) codeInput.value = item.roomCode;
                const name = (document.getElementById('username-input').value || '').trim() || 'GnomeRunner';
                const hat = document.getElementById('hat-color-select').value;
                this.saveUserSettings();
                const errorMsg = document.getElementById('menu-error-msg');
                errorMsg.textContent = 'Connecting to lobby ' + item.roomCode + '...';
                this.net.joinGame(item.roomCode, name, hat, (err) => {
                    errorMsg.textContent = err;
                    this.showScreen('MENU');
                }, this.myBling || []);
            });
            listEl.appendChild(row);
        });
    }

    showScreen(screenName) {
        this.state = screenName;
        document.getElementById('menu-screen').classList.toggle('hidden', screenName !== 'MENU');
        document.getElementById('lobby-screen').classList.toggle('hidden', screenName !== 'LOBBY');
        document.getElementById('game-hud').classList.toggle('hidden', screenName !== 'PLAYING');
        document.getElementById('round-over-screen').classList.toggle('hidden', screenName !== 'ROUND_OVER');
        const gloatEl = document.getElementById('gloat-popup');
        if (gloatEl) gloatEl.classList.toggle('hidden', screenName !== 'GLOAT');
        if (screenName !== 'LOBBY') {
            this.closeKickToDecreaseModal();
        }
        if (screenName !== 'MENU' && screenName !== 'LOBBY' && this.customizeModal) {
            this.customizeModal.close();
        }

        if (this.renderer) {
            this.renderer.setScissorTest(false);
            this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
            if (screenName === 'PLAYING') {
                this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.isMobileTouch ? 1.25 : 1.5));
                // Shadows refresh every 2nd frame while playing (see animate), which pays for the sky
                this.renderer.shadowMap.autoUpdate = false;
                this.renderer.shadowMap.needsUpdate = true;
            } else if (screenName === 'GLOAT') {
                this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
                this.renderer.shadowMap.autoUpdate = false;
                this.renderer.shadowMap.needsUpdate = true;
            } else {
                // MENU, LOBBY, ROUND_OVER: use 1.0 pixel ratio & static shadow map for zero fullscreen lag!
                this.renderer.setPixelRatio(1.0);
                this.renderer.shadowMap.autoUpdate = false;
                this.renderer.shadowMap.needsUpdate = true;
            }
        }

        // Reset any active touch holds/drags on screen transitions so buttons never get stuck
        this.resetMobileTouchInputs();

        if (screenName === 'PLAYING' || screenName === 'GLOAT') {
            // Automatically disable mic self-test loopback during active gameplay so players don't echo themselves
            if (this.sound && this.sound.micTestLoopback) {
                this.sound.setMicLoopback(false);
            }
        } else {
            // Revert all audio, spectator, and HUD settings to normal lobby settings on ROUND_OVER (Stat Screen), LOBBY, and MENU
            // (while keeping each player's personal micGain and noiseGate settings untouched!)
            this.isSpectating = false;
            this.spectatorFollowTarget = null;
            this.sound.setKratorSleepDeafened(false);
            this.sound.updateKratorSnore(0, false);
            this.sound.scrollBaseVolume = 0;
            this.sound.updateNonSpatialVoice();
            this.syncMicControlsUI();
            this.resetSleepOverlayUI();
            const specBanner = document.getElementById('spectator-banner');
            if (specBanner) specBanner.classList.add('hidden');
            const wiggleBanner = document.getElementById('grabbed-wiggle-banner');
            if (wiggleBanner) wiggleBanner.classList.add('hidden');
            const rageVig = document.getElementById('rage-vignette');
            if (rageVig) rageVig.style.opacity = '0';
            const calmVig = document.getElementById('calm-sense-vignette');
            if (calmVig) calmVig.style.opacity = '0';
            const dangerVig = document.getElementById('danger-vignette');
            if (dangerVig) dangerVig.style.opacity = '0';
            const invisVig = document.getElementById('invis-vignette');
            if (invisVig) invisVig.style.opacity = '0';
            const morphVig = document.getElementById('morph-vignette');
            if (morphVig) morphVig.style.opacity = '0';
            const morphHint = document.getElementById('morph-target-hint');
            if (morphHint) morphHint.classList.add('hidden');
            const crosshair = document.getElementById('crosshair');
            if (crosshair) crosshair.classList.remove('morph-locked');
            this.updateMobileControlsUI();
            if (document.pointerLockElement) {
                document.exitPointerLock();
            }
        }
    }

    renderLobbyUI(lobby) {
        if (this.state === 'MENU') {
            this.showScreen('LOBBY');
        }
        this.syncMicControlsUI();
        this.updateShardBalanceUI();
        document.getElementById('lobby-code-display').textContent = lobby.roomCode || '-----';
        document.getElementById('round-time-select').value = String(lobby.roundDuration);

        const mapId = ['realm', 'meadow', 'koloss'].includes(lobby.mapId) ? lobby.mapId : 'realm';
        const isKolossMode = mapId === 'koloss';
        const isMeadowMode = mapId === 'meadow';

        // Update background 3D map preview when in Lobby
        if (this.state === 'LOBBY' && this.map && this.map.mapId !== mapId) {
            this.map.setMapMode(mapId);
            this.map.spawnBoulders(1337);
            if (this.renderer) this.renderer.shadowMap.needsUpdate = true;
        }

        const parsedTremor = parseInt(lobby.tremorUsesPerGame, 10);
        const tremorUses = Number.isFinite(parsedTremor) ? Math.max(0, Math.min(10, parsedTremor)) : 1;
        const parsedInvis = parseInt(lobby.invisUsesPerGame, 10);
        const invisUses = Number.isFinite(parsedInvis) ? Math.max(0, Math.min(10, parsedInvis)) : 1;

        const mapSelect = document.getElementById('lobby-map-select');
        if (mapSelect) mapSelect.value = mapId;
        const mapDesc = document.getElementById('lobby-map-desc');
        if (mapDesc) {
            if (isMeadowMode) {
                mapDesc.innerHTML = `<strong>The Meadow:</strong> Wooded flower glade. Fleshlings sprint silently and hide in matching flower patches; trees are destructible.`;
            } else if (isKolossMode) {
                mapDesc.innerHTML = `<strong>The Koloss Realm:</strong> Any split of Koloss &amp; Fleshlings (1+ each). No all-4s rage; max volume drives fast Grumble pursuit.`;
            } else {
                mapDesc.innerHTML = `<strong>Krator's Realm:</strong> 1 Krator vs Fleshlings on two floating islands. Sprinting emits noise rings; Krator smashes boulders.`;
            }
        }

        const maxPlayers = Math.max(2, Math.min(13, parseInt(lobby.maxPlayers, 10) || ((lobby.fleshlingCount || 6) + 1)));
        const activeHumans = lobby.players.filter(p => p.role === 'krator' || p.role === 'fleshling');
        const spectatorCount = lobby.players.filter(p => p.role === 'spectator').length;
        const humanKrators = lobby.players.filter(p => p.role === 'krator');
        const humanKrator = humanKrators[0] || null;
        const humanFleshlingsCount = lobby.players.filter(p => p.role === 'fleshling').length;
        const isFullActive = activeHumans.length >= maxPlayers;

        // Compute Koloss/Krator and Fleshling slot counts
        let targetKolossCount = 1;
        if (isKolossMode) {
            const rawKoloss = parseInt(lobby.kolossCount, 10) || 2;
            const minKoloss = Math.max(1, humanKrators.length);
            const maxKoloss = Math.max(1, maxPlayers - Math.max(1, humanFleshlingsCount));
            targetKolossCount = Math.max(minKoloss, Math.min(maxKoloss, rawKoloss));
        }
        const fleshlingSlots = Math.max(1, maxPlayers - targetKolossCount);

        const kolossStepperGroup = document.getElementById('lobby-koloss-stepper-group');
        if (kolossStepperGroup) {
            kolossStepperGroup.classList.toggle('hidden', !isKolossMode);
        }
        const kolossLabel = document.getElementById('koloss-count-label');
        if (kolossLabel) {
            kolossLabel.textContent = `${targetKolossCount} Koloss + ${fleshlingSlots} Fleshling${fleshlingSlots === 1 ? '' : 's'}`;
        }
        const kolossSub = document.getElementById('koloss-count-sub');
        if (kolossSub) {
            kolossSub.textContent = `${humanKrators.length} Human Koloss • ${humanFleshlingsCount} Human Fleshling${humanFleshlingsCount === 1 ? '' : 's'}`;
        }

        // Update Role Selector Card titles (keep descriptions concise & single-line)
        const kratorTitleEl = document.getElementById('select-krator-title');
        const kratorDescEl = document.getElementById('select-krator-desc');
        const fleshlingDescEl = document.getElementById('select-fleshling-desc');
        if (kratorTitleEl) kratorTitleEl.textContent = isKolossMode ? 'Koloss' : 'Krator';
        if (kratorDescEl) kratorDescEl.textContent = 'Destroy Fleshlings';
        if (fleshlingDescEl) fleshlingDescEl.textContent = 'Quiet, Hide, Live';

        // If active slots are full and no one picked Krator/Koloss, 1 active human will be randomly assigned!
        // Otherwise, unclaimed Krator/Koloss slots are assigned to AI.
        const randomHumanKratorOnStart = (humanKrators.length === 0) && isFullActive && activeHumans.length > 0;
        const effectiveHumanKrators = randomHumanKratorOnStart ? 1 : humanKrators.length;
        const aiKratorCount = Math.max(0, targetKolossCount - effectiveHumanKrators);
        const effectiveHumanFleshlings = randomHumanKratorOnStart ? Math.max(0, humanFleshlingsCount - 1) : humanFleshlingsCount;
        const aiFleshlingsCount = Math.max(0, fleshlingSlots - effectiveHumanFleshlings);
        const totalBots = aiKratorCount + aiFleshlingsCount;

        const maxPlayersLabel = document.getElementById('max-players-label');
        if (maxPlayersLabel) {
            const giantName = isKolossMode ? `${targetKolossCount} Koloss` : '1 Krator';
            maxPlayersLabel.textContent = `${maxPlayers} Players (${giantName} + ${fleshlingSlots} Fleshling${fleshlingSlots === 1 ? '' : 's'})`;
        }
        const maxPlayersSub = document.getElementById('max-players-sub');
        if (maxPlayersSub) {
            maxPlayersSub.textContent = `${activeHumans.length} / ${maxPlayers} Active${isFullActive ? ' (FULL)' : ''}${spectatorCount > 0 ? ` • ${spectatorCount} Spectating` : ''} • ${totalBots} AI`;
            maxPlayersSub.style.color = isFullActive ? '#fbbf24' : '';
        }

        // Enable/disable leader controls based on transferable Leader role
        const isLeader = this.net.isLobbyLeader();
        const decBtn = document.getElementById('decrease-players-btn');
        const incBtn = document.getElementById('increase-players-btn');
        const decKolossBtn = document.getElementById('decrease-koloss-btn');
        const incKolossBtn = document.getElementById('increase-koloss-btn');
        if (decBtn) decBtn.disabled = !isLeader || maxPlayers <= 2;
        if (incBtn) incBtn.disabled = !isLeader || maxPlayers >= 13;
        if (decKolossBtn) decKolossBtn.disabled = !isLeader || targetKolossCount <= Math.max(1, humanKrators.length);
        if (incKolossBtn) incKolossBtn.disabled = !isLeader || targetKolossCount >= Math.max(1, maxPlayers - Math.max(1, humanFleshlingsCount));
        if (mapSelect) mapSelect.disabled = !isLeader;
        const tremorUsesGroup = document.getElementById('lobby-tremor-uses-group');
        const tremorUsesSelect = document.getElementById('lobby-tremor-uses-select');
        const invisUsesSelect = document.getElementById('lobby-invis-uses-select');
        if (tremorUsesGroup) {
            tremorUsesGroup.classList.remove('hidden');
        }
        if (tremorUsesSelect) {
            tremorUsesSelect.value = String(tremorUses);
            tremorUsesSelect.disabled = !isLeader;
        }
        if (invisUsesSelect) {
            invisUsesSelect.value = String(invisUses);
            invisUsesSelect.disabled = !isLeader;
        }
        const privateCheckbox = document.getElementById('lobby-private-checkbox');
        if (privateCheckbox) {
            const isPrivate = !!lobby.isPrivate;
            privateCheckbox.checked = isPrivate;
            privateCheckbox.disabled = !isLeader;
            const pill = privateCheckbox.closest('.private-toggle-pill');
            if (pill) {
                pill.classList.toggle('is-active', isPrivate);
                pill.classList.toggle('is-disabled', !isLeader);
            }
        }
        document.getElementById('round-time-select').disabled = !isLeader;
        document.getElementById('start-match-btn').disabled = !isLeader;
        document.getElementById('leader-lock-badge').textContent = isLeader ? 'LEADER' : 'VIEW ONLY';

        const me = lobby.players.find(p => p.id === this.net.myId);
        const lobbyNameInput = document.getElementById('lobby-name-input');
        if (me && me.name) {
            if (lobbyNameInput && document.activeElement !== lobbyNameInput) {
                lobbyNameInput.value = me.name;
            }
            const menuNameInput = document.getElementById('username-input');
            if (menuNameInput && document.activeElement !== menuNameInput) {
                menuNameInput.value = me.name;
            }
        }
        if (me && Array.isArray(me.bling)) {
            this.myBling = this.net.sanitizeBlingList(me.bling);
            if (window.KVFCosmetics) {
                this.myCosmetics = window.KVFCosmetics.decodeAll(this.myBling);
            }
            if (this.syncBlingBarUI) this.syncBlingBarUI();
        }
        const kratorBtn = document.getElementById('select-krator-btn');
        const fleshlingBtn = document.getElementById('select-fleshling-btn');
        const spectatorBtn = document.getElementById('select-spectator-btn');

        const iAmKrator = me && me.role === 'krator';
        const otherKratorsCount = lobby.players.filter(p => p.role === 'krator' && p.id !== this.net.myId).length;
        const otherFleshlingsCount = lobby.players.filter(p => p.role === 'fleshling' && p.id !== this.net.myId).length;
        const kratorTakenByOther = isKolossMode
            ? (otherKratorsCount >= maxPlayers - 1)
            : (otherKratorsCount >= 1);
        const fleshlingCapReached = isKolossMode && (otherFleshlingsCount >= maxPlayers - 1);
        const activeOthersCount = lobby.players.filter(
            p => p.id !== this.net.myId && (p.role === 'krator' || p.role === 'fleshling')
        ).length;
        const canClaimActiveSlot = activeOthersCount < maxPlayers;

        kratorBtn.disabled = !!(kratorTakenByOther || !canClaimActiveSlot);
        fleshlingBtn.disabled = !!(!canClaimActiveSlot || fleshlingCapReached);
        kratorBtn.classList.toggle('active-krator', !!iAmKrator);
        fleshlingBtn.classList.toggle('active-fleshling', !!(me && me.role === 'fleshling'));
        if (spectatorBtn) {
            spectatorBtn.disabled = false;
            spectatorBtn.classList.toggle('active-spectator', !!(me && me.role === 'spectator'));
        }

        const statusBannerEl = document.getElementById('lobby-status-text');
        if (statusBannerEl) {
            const giantLabel = isKolossMode ? 'Koloss' : 'Krator';
            if (me && me.role === 'spectator' && !canClaimActiveSlot) {
                statusBannerEl.textContent = `Active slots full (${maxPlayers}/${maxPlayers}) — You are Spectating! A player can switch to Spectator to free a slot.`;
            } else if (randomHumanKratorOnStart) {
                statusBannerEl.textContent = `Lobby full (${maxPlayers}/${maxPlayers}) with no ${giantLabel} selected — a random active player will become ${giantLabel}!`;
            } else {
                statusBannerEl.textContent = isLeader
                    ? 'Ready to start the hunt'
                    : 'Waiting for leader to start...';
            }
        }

        // Render full roster (Human Players + AI Bots preview)
        const listEl = document.getElementById('lobby-player-list');
        listEl.innerHTML = '';

        document.getElementById('lobby-player-count').textContent =
            `${activeHumans.length}/${maxPlayers} Active${spectatorCount > 0 ? ` • ${spectatorCount} Spectating` : ''}`;

        // 1. Human Players
        lobby.players.forEach(p => {
            const row = document.createElement('div');
            row.className = 'player-row' + (p.id === this.net.myId ? ' is-me' : '');
            let swatch = `<span class="hat-swatch" style="background:${p.hatColor || (isKolossMode ? '#38bdf8' : '#ef4444')}; border-radius:50%;"></span>`;
            if (p.role === 'fleshling') {
                swatch = `<span class="hat-swatch" style="background:${p.hatColor};"></span>`;
            } else if (p.role === 'spectator') {
                swatch = `<span class="hat-swatch" style="background:#38bdf8; border-radius:50%;"></span>`;
            }
            const isPlayerLeader = this.net.isPlayerLeader(p.id);
            const leaderTag = isPlayerLeader ? ' <span title="Lobby Leader" style="color:var(--border-gold); font-size:0.78rem;">👑</span>' : '';
            const hostTag = (p.isHostPeer && !isPlayerLeader) ? ' <span title="Room Host" style="color:#38bdf8; font-size:0.7rem;">[HOST]</span>' : '';
            const meTag = '';
            const hasMic = p.id === this.net.myId ? !!(this.sound && this.sound.micEnabled) : !!p.micEnabled;
            const isSpeaking = p.id === this.net.myId
                ? !!(this.sound && this.sound.micEnabled && this.sound.rawMicLevel > 0.02)
                : !!(hasMic && (p.isSpeaking || (this.sound && this.sound.isPeerSpeaking(p.id))));

            const speakerClass = isSpeaking ? 'speaker-badge is-speaking' : (hasMic ? 'speaker-badge mic-ready' : 'speaker-badge');
            const speakerText = isSpeaking ? '🔊 TALK' : (hasMic ? '🎤 Ready' : '🔇 Off');
            const speakerBadge = `<span class="${speakerClass}" data-player-speaker="${this.escapeHtml(p.id)}" data-has-mic="${hasMic ? '1' : '0'}">${speakerText}</span>`;

            const winsCount = p.wins || 0;
            const winBadge = `<span class="win-badge" title="${winsCount} Win${winsCount === 1 ? '' : 's'}">🏆 ${winsCount}</span>`;
            const badgeLabel = p.role === 'krator' ? (isKolossMode ? 'KOLOSS' : 'KRATOR') : p.role === 'spectator' ? 'SPECTATOR' : 'FLESHLING';
            let skinBadgePrefix = '';
            let skinTitleAttr = '';
            if (window.KVFCosmetics && (p.role === 'krator' || p.role === 'fleshling')) {
                const dec = window.KVFCosmetics.decodeFor(p.bling || [], p.role);
                if (dec.skin && dec.skin !== 'default') {
                    const sDef = window.KVFCosmetics.getSkin(p.role, dec.skin);
                    if (sDef) {
                        skinBadgePrefix = sDef.icon + ' ';
                        skinTitleAttr = ` title="Skin: ${this.escapeHtml(sDef.name)}"`;
                    }
                }
            }

            const kickBtnHtml = !p.isHostPeer
                ? `<button class="btn btn-danger btn-xs" data-kick-player="${this.escapeHtml(p.id)}" title="Kick ${this.escapeHtml(p.name)} from Lobby">✕</button>`
                : '';
            const leaderActionsHtml = (isLeader && p.id !== this.net.myId)
                ? `<span class="leader-row-actions">
                       <button class="btn btn-secondary btn-xs" data-make-leader="${this.escapeHtml(p.id)}" title="Make ${this.escapeHtml(p.name)} the Lobby Leader">👑 Lead</button>
                       ${kickBtnHtml}
                   </span>`
                : '';

            const pLoadoutId = window.KVFCosmetics ? window.KVFCosmetics.getLoadoutFromList(p.bling || []) : 'invis';
            const pLoadoutDef = window.KVFCosmetics ? window.KVFCosmetics.getLoadoutDef(pLoadoutId) : { id: 'invis', name: 'Invisiling', icon: '👻', powerName: 'Invisibility' };
            const loadoutTagHtml = `<span class="roster-loadout-tag loadout-${pLoadoutDef.id}${p.role !== 'fleshling' ? ' is-dimmed' : ''}" title="Fleshling Loadout: ${this.escapeHtml(pLoadoutDef.name)} (${this.escapeHtml(pLoadoutDef.powerName)})">${pLoadoutDef.icon} ${this.escapeHtml(pLoadoutDef.name)}</span>`;

            row.innerHTML = `
                <div class="player-info">
                    ${swatch}
                    <span class="player-name-wrap"><strong>${this.escapeHtml(p.name)}</strong>${leaderTag}${hostTag}${meTag}</span>
                    ${loadoutTagHtml}
                </div>
                <div class="player-right-group">
                    ${leaderActionsHtml}
                    ${speakerBadge}
                    ${winBadge}
                    <span class="role-badge ${p.role}"${skinTitleAttr}>${skinBadgePrefix}${badgeLabel}</span>
                </div>
            `;

            const makeLeaderBtn = row.querySelector('[data-make-leader]');
            if (makeLeaderBtn) {
                makeLeaderBtn.addEventListener('click', () => {
                    this.net.requestTransferLeader(p.id);
                });
            }
            const kickBtn = row.querySelector('[data-kick-player]');
            if (kickBtn) {
                kickBtn.addEventListener('click', () => {
                    this.net.requestKickPlayer(p.id, false);
                });
            }

            listEl.appendChild(row);
        });

        // 2. Render Random Krator/Koloss notice or AI Krator/Koloss Bots
        const giantRoleLabel = isKolossMode ? 'KOLOSS' : 'KRATOR';
        if (randomHumanKratorOnStart) {
            const randKratorRow = document.createElement('div');
            randKratorRow.className = 'player-row';
            randKratorRow.style.borderColor = 'var(--border-gold)';
            randKratorRow.innerHTML = `
                <div class="player-info">
                    <span class="hat-swatch" style="background:#ef4444; border-radius:50%;"></span>
                    <span class="player-name-wrap" style="color:var(--border-gold); font-weight:600;">🎲 Random Active Player becomes ${giantRoleLabel} (Lobby Full)</span>
                </div>
                <div class="player-right-group">
                    <span class="role-badge krator">RANDOM</span>
                </div>
            `;
            listEl.appendChild(randKratorRow);
        }
        for (let i = 0; i < aiKratorCount; i++) {
            const aiKratorRow = document.createElement('div');
            aiKratorRow.className = 'player-row';
            aiKratorRow.style.opacity = '0.82';
            const botTitle = isKolossMode ? `[AI] Koloss #${i + 1} (Eternal Rock Bot)` : `[AI] Krator (Stone Giant Bot)`;
            aiKratorRow.innerHTML = `
                <div class="player-info">
                    <span class="hat-swatch" style="background:${isKolossMode ? '#38bdf8' : '#ef4444'}; border-radius:50%;"></span>
                    <span class="player-name-wrap">${botTitle}</span>
                </div>
                <div class="player-right-group">
                    <span class="role-badge krator">AI ${giantRoleLabel}</span>
                </div>
            `;
            listEl.appendChild(aiKratorRow);
        }

        // 3. Remaining AI Fleshling Bots
        for (let i = 0; i < aiFleshlingsCount; i++) {
            const col = HAT_COLORS[(i + effectiveHumanFleshlings) % HAT_COLORS.length];
            const aiRow = document.createElement('div');
            aiRow.className = 'player-row';
            aiRow.style.opacity = '0.78';
            aiRow.innerHTML = `
                <div class="player-info">
                    <span class="hat-swatch" style="background:${col};"></span>
                    <span class="player-name-wrap">[AI] Gnome #${i + 1}</span>
                </div>
                <div class="player-right-group">
                    <span class="role-badge fleshling">AI FLESHLING</span>
                </div>
            `;
            listEl.appendChild(aiRow);
        }

        // Sync lobby text chat messages (without disrupting scroll/selection if unchanged)
        this.renderLobbyChat(Array.isArray(lobby.chatMessages) ? lobby.chatMessages : []);
    }

    resetLobbyChatUI() {
        this.renderedLobbyChatKey = '';
        const box = document.getElementById('lobby-chat-messages');
        if (box) {
            box.innerHTML = '<div class="chat-empty-hint">No messages yet...</div>';
        }
        const input = document.getElementById('lobby-chat-input');
        if (input) input.value = '';
    }

    formatChatTime(ts) {
        try {
            const d = new Date(ts || Date.now());
            const h = d.getHours();
            const m = String(d.getMinutes()).padStart(2, '0');
            return `${h}:${m}`;
        } catch (e) {
            return '';
        }
    }

    createLobbyChatRowEl(entry) {
        const line = document.createElement('div');
        const isSys = !entry || entry.role === 'system' || entry.senderId === 'system';
        line.className = 'lobby-chat-line' + (isSys ? ' is-system' : '');
        const timeStr = this.formatChatTime(entry.ts);
        if (isSys) {
            line.innerHTML = `<span class="lobby-chat-time">[${timeStr}]</span>${this.escapeHtml(entry.text)}`;
            return line;
        }
        const isKoloss = this.net && this.net.lobbyState && this.net.lobbyState.mapId === 'koloss';
        let nameColor = '#4ade80';
        if (entry.role === 'krator') {
            nameColor = isKoloss ? '#38bdf8' : '#f87171';
        } else if (entry.role === 'spectator') {
            nameColor = '#38bdf8';
        } else if (entry.hatColor) {
            nameColor = entry.hatColor;
        }
        line.innerHTML = `<span class="lobby-chat-time">[${timeStr}]</span><span class="lobby-chat-sender" style="color:${this.escapeHtml(nameColor)};">${this.escapeHtml(entry.senderName)}:</span><span>${this.escapeHtml(entry.text)}</span>`;
        return line;
    }

    renderLobbyChat(messages) {
        const box = document.getElementById('lobby-chat-messages');
        if (!box) return;
        const list = Array.isArray(messages) ? messages : [];
        const key = list.map(m => m.id).join(',');
        if (this.renderedLobbyChatKey === key) return;

        const wasNearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 42;
        this.renderedLobbyChatKey = key;
        box.innerHTML = '';

        if (list.length === 0) {
            box.innerHTML = '<div class="chat-empty-hint">No messages yet...</div>';
            return;
        }

        const frag = document.createDocumentFragment();
        list.forEach(entry => {
            frag.appendChild(this.createLobbyChatRowEl(entry));
        });
        box.appendChild(frag);
        const last = list[list.length - 1];
        if (wasNearBottom || (last && last.senderId === this.net.myId)) {
            box.scrollTop = box.scrollHeight;
        }
    }

    appendLobbyChatMessage(entry) {
        const box = document.getElementById('lobby-chat-messages');
        if (!box || !entry) return;
        const list = (this.net && this.net.lobbyState && Array.isArray(this.net.lobbyState.chatMessages))
            ? this.net.lobbyState.chatMessages
            : [entry];
        const newKey = list.map(m => m.id).join(',');
        if (this.renderedLobbyChatKey === newKey) return;

        const wasNearBottom = (box.scrollHeight - box.scrollTop - box.clientHeight) < 42;
        const emptyHint = box.querySelector('.chat-empty-hint');
        if (emptyHint) emptyHint.remove();

        box.appendChild(this.createLobbyChatRowEl(entry));
        while (box.children.length > 60) {
            box.removeChild(box.firstChild);
        }
        this.renderedLobbyChatKey = newKey;
        if (wasNearBottom || entry.senderId === this.net.myId) {
            box.scrollTop = box.scrollHeight;
        }
    }

    escapeHtml(str) {
        return String(str).replace(/[&<>"']/g, s => ({
            '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
        }[s]));
    }

    getNearestKrator(pos, onlyAwake = false) {
        if (!this.krators || this.krators.length === 0) return this.krator;
        let best = null;
        let bestDist = Infinity;
        for (let i = 0; i < this.krators.length; i++) {
            const k = this.krators[i];
            if (!k || !k.alive) continue;
            if (onlyAwake && k.isSleeping) continue;
            const d = pos ? pos.distanceTo(k.position) : 0;
            if (d < bestDist) {
                bestDist = d;
                best = k;
            }
        }
        return best || (!onlyAwake ? this.krators[0] : null);
    }

    areAllKratorsSleeping() {
        if (!this.krators || this.krators.length === 0) {
            return !!(this.krator && this.krator.isSleeping);
        }
        return this.krators.every(k => !k || k.isSleeping);
    }

    isAnyKratorIntroSleeping() {
        if (!this.krators || this.krators.length === 0) {
            return !!(this.krator && this.krator.isIntroSleep && this.krator.isSleeping);
        }
        return this.krators.some(k => k && k.isIntroSleep && k.isSleeping);
    }

    /* ========================================================================
       MATCH INITIALIZATION & SPAWNING
       ======================================================================== */
    hostInitiateMatch() {
        this.net.ensureAllLobbyPlayersValid();
        const lobby = this.net.lobbyState;
        const mapId = ['realm', 'meadow', 'koloss'].includes(lobby.mapId) ? lobby.mapId : 'realm';
        const isKolossMode = mapId === 'koloss';
        const seed = Math.floor(1000 + Math.random() * 900000);
        const maxPlayers = Math.max(2, Math.min(13, parseInt(lobby.maxPlayers, 10) || 7));

        const activeHumans = lobby.players.filter(p => p.role === 'krator' || p.role === 'fleshling');
        let humanKrators = lobby.players.filter(p => p.role === 'krator');
        let randomKratorName = null;

        // Rule: There must always be at least 1 Krator/Koloss!
        // - If the lobby's active slots are full (activeHumans.length >= maxPlayers) and no one is Krator/Koloss,
        //   1 active human is assigned randomly.
        if (humanKrators.length === 0 && activeHumans.length >= maxPlayers && activeHumans.length > 0) {
            const randIdx = Math.floor(Math.random() * activeHumans.length);
            const chosen = activeHumans[randIdx];
            chosen.role = 'krator';
            humanKrators = [chosen];
            randomKratorName = chosen.name;
            this.net.broadcastLobbyState();
        }

        const humanFleshlings = lobby.players.filter(p => p.role === 'fleshling');

        let targetKolossCount = 1;
        if (isKolossMode) {
            const rawKoloss = parseInt(lobby.kolossCount, 10) || 2;
            const minKoloss = Math.max(1, humanKrators.length);
            const maxKoloss = Math.max(1, maxPlayers - Math.max(1, humanFleshlings.length));
            targetKolossCount = Math.max(minKoloss, Math.min(maxKoloss, rawKoloss));
        }

        const kratorEntries = [];
        if (isKolossMode) {
            humanKrators.forEach(hk => {
                kratorEntries.push({
                    id: hk.id,
                    name: hk.name,
                    hatColor: hk.hatColor || '#ef4444',
                    isAI: false,
                    isKoloss: true,
                    wins: hk.wins || 0,
                    bling: this.net.sanitizeBlingList(hk.bling)
                });
            });
            const kolossNames = ['Bouldercrag', 'Granitejaw', 'Basaltborn', 'Ironstone', 'Obsidian', 'Slatefist', 'Monolith', 'Cragwalker'];
            const aiKolossNeeded = Math.max(0, targetKolossCount - humanKrators.length);
            for (let i = 0; i < aiKolossNeeded; i++) {
                kratorEntries.push({
                    id: i === 0 && humanKrators.length === 0 ? 'ai-krator' : ('ai-koloss-' + (i + 1)),
                    name: kolossNames[i % kolossNames.length] + ' [AI]',
                    isAI: true,
                    isKoloss: true,
                    wins: 0,
                    bling: []
                });
            }
        } else {
            const hk = humanKrators[0] || null;
            kratorEntries.push(
                hk
                    ? { id: hk.id, name: hk.name, hatColor: hk.hatColor || '#ef4444', isAI: false, isKoloss: false, wins: hk.wins || 0, bling: this.net.sanitizeBlingList(hk.bling) }
                    : { id: 'ai-krator', name: 'Krator [AI]', isAI: true, isKoloss: false, wins: 0, bling: [] }
            );
        }

        const fleshlingEntries = [];
        humanFleshlings.forEach(hf => {
            fleshlingEntries.push({
                id: hf.id,
                name: hf.name,
                hatColor: hf.hatColor || '#22c55e',
                isAI: false,
                wins: hf.wins || 0,
                bling: this.net.sanitizeBlingList(hf.bling)
            });
        });

        const configuredFleshlings = Math.max(1, maxPlayers - kratorEntries.length);
        const totalFleshlings = Math.max(humanFleshlings.length, configuredFleshlings);
        const gnomeNames = ['Bramble', 'Pebble', 'Mossy', 'Snicker', 'Toadstool', 'Turnip', 'Fizzle', 'Cobble', 'Wobble', 'Acorn', 'Thistle', 'Nibble'];
        const aiNeeded = Math.max(0, totalFleshlings - humanFleshlings.length);
        for (let i = 0; i < aiNeeded; i++) {
            fleshlingEntries.push({
                id: 'ai-fleshling-' + (i + 1),
                name: gnomeNames[i % gnomeNames.length] + ' [AI]',
                hatColor: HAT_COLORS[(i + humanFleshlings.length) % HAT_COLORS.length],
                isAI: true,
                wins: 0,
                bling: []
            });
        }

        const parsedTremor = parseInt(lobby.tremorUsesPerGame, 10);
        const tremorUsesPerGame = Number.isFinite(parsedTremor)
            ? Math.max(0, Math.min(10, parsedTremor))
            : (mapId === 'realm' ? 1 : 0);
        const parsedInvis = parseInt(lobby.invisUsesPerGame, 10);
        const invisUsesPerGame = Number.isFinite(parsedInvis) ? Math.max(0, Math.min(10, parsedInvis)) : 1;

        const payload = {
            seed,
            mapId,
            roundDuration: lobby.roundDuration,
            tremorUsesPerGame,
            invisUsesPerGame,
            krator: kratorEntries[0],
            krators: kratorEntries,
            fleshlings: fleshlingEntries,
            randomKratorName
        };

        this.net.broadcastToClients({
            type: 'MATCH_START',
            payload
        });

        this.startMatchFromPayload(payload);
    }

    startMatchFromPayload(payload, isRejoin = false) {
        // Clear previous entities
        if (this.krators && this.krators.length > 0) {
            this.krators.forEach(k => k.destroy());
        } else if (this.krator) {
            this.krator.destroy();
        }
        this.krators = [];
        this.krator = null;
        this.fleshlings.forEach(f => f.destroy());
        this.fleshlings = [];
        this.entityMap.clear();
        this.ripples.clear();
        this.ai.reset();
        this.uiSoundPings = [];
        document.getElementById('event-feed').innerHTML = '';

        // Switch 3D Map Mode & Respawn obstacles deterministically
        const mapId = ['realm', 'meadow', 'koloss'].includes(payload.mapId)
            ? payload.mapId
            : ((this.net.lobbyState && ['realm', 'meadow', 'koloss'].includes(this.net.lobbyState.mapId)) ? this.net.lobbyState.mapId : 'realm');
        const isMeadowMode = mapId === 'meadow';
        const isKolossMode = mapId === 'koloss';

        this.map.setMapMode(mapId);
        this.currentMatchSeed = payload.seed || 1337;
        this.map.spawnBoulders(this.currentMatchSeed);
        if (Array.isArray(payload.dynamicBoulders)) {
            payload.dynamicBoulders.forEach(db => {
                if (db) this.map.spawnDynamicBoulder({ ...db, animatePop: false });
            });
        }
        if (Array.isArray(payload.destroyedBoulderIds)) {
            payload.destroyedBoulderIds.forEach(bId => {
                this.map.destroyBoulder(bId);
            });
        }
        if (this.renderer) {
            this.renderer.shadowMap.needsUpdate = true;
        }

        const hudObsLabel = document.getElementById('hud-obstacles-label');
        if (hudObsLabel) hudObsLabel.textContent = isMeadowMode ? 'Intact Trees:' : 'Intact Boulders:';
        const statObsLabel = document.getElementById('stat-boulders-label');
        if (statObsLabel) statObsLabel.textContent = isMeadowMode ? 'Trees Shattered:' : 'Boulders Shattered:';

        this.bouldersShatteredCount = payload.bouldersShatteredCount || 0;
        this.roundTimer = payload.roundTimer !== undefined ? payload.roundTimer : (payload.roundDuration || 180);
        this.totalFleshlingsCount = payload.fleshlings.length;
        const pTremor = parseInt(payload.tremorUsesPerGame, 10);
        this.matchTremorUses = Number.isFinite(pTremor)
            ? Math.max(0, Math.min(10, pTremor))
            : (mapId === 'realm' ? 1 : 0);
        const pInvis = parseInt(payload.invisUsesPerGame, 10);
        this.matchInvisUses = Number.isFinite(pInvis) ? Math.max(0, Math.min(10, pInvis)) : 1;
        this.isSpectating = false;
        document.getElementById('spectator-banner').classList.add('hidden');

        // 1. Spawn Krator(s) / Koloss
        const kratorInfoList = Array.isArray(payload.krators) && payload.krators.length > 0
            ? payload.krators
            : (payload.krator ? [payload.krator] : []);

        const kratorSpawnSpots = isKolossMode
            ? [
                [0, 0, 0],
                [-9, 0, -5],
                [9, 0, -5],
                [-9, 0, 5],
                [9, 0, 5],
                [0, 0, -10],
                [0, 0, 10],
                [-24, 0, 0],
                [24, 0, 0],
                [-14, 0, -24],
                [14, 0, -24],
                [0, 0, -30]
            ]
            : (isMeadowMode
                ? [[0, 0, -56]]
                : [[0, 34, -52]]);

        kratorInfoList.forEach((kInfo, idx) => {
            const kSpot = kratorSpawnSpots[idx % kratorSpawnSpots.length];
            const k = new KratorEntity(this.scene, kInfo.id, kInfo.name, kInfo.isAI, isKolossMode || !!kInfo.isKoloss, kInfo.hatColor || '#ef4444');
            k.position.set(
                kInfo.x !== undefined ? kInfo.x : kSpot[0],
                kInfo.y !== undefined ? kInfo.y : kSpot[1],
                kInfo.z !== undefined ? kInfo.z : kSpot[2]
            );
            k.yaw = kInfo.yaw !== undefined ? kInfo.yaw : 0;
            k.pitch = kInfo.pitch || 0;
            k.isSleeping = kInfo.isSleeping !== undefined ? !!kInfo.isSleeping : true;
            k.isIntroSleep = kInfo.isIntroSleep !== undefined ? !!kInfo.isIntroSleep : true;
            k.sleepTotalDuration = kInfo.sleepTotalDuration !== undefined ? kInfo.sleepTotalDuration : 30.0;
            k.sleepTimer = kInfo.sleepTimer !== undefined ? kInfo.sleepTimer : 30.0;
            k.exhaustion = kInfo.exhaustion || 0.0;
            const initialTremorLeft = typeof kInfo.tremorUsesLeft === 'number'
                ? kInfo.tremorUsesLeft
                : (kInfo.tremorAvailable !== undefined ? (kInfo.tremorAvailable ? this.matchTremorUses : 0) : this.matchTremorUses);
            k.setTremorUses(initialTremorLeft, this.matchTremorUses);
            k.isTremorActive = !!kInfo.isTremorActive;
            k.tremorTimer = kInfo.tremorTimer || 0;
            k.volume = 0;
            k.wins = kInfo.wins || 0;
            k.applyCosmetics(Array.isArray(kInfo.bling) ? kInfo.bling : [], k.wins);
            this.krators.push(k);
            this.entityMap.set(k.id, k);
        });

        // 2. Spawn Fleshlings across distinct landmarks for the active Map (or restore live positions on rejoin)
        const spawnSpots = isMeadowMode
            ? [
                [0, 0, 0],       // Central Sunlit Flower Glade
                [-18, 0, 12],    // West Glade Flower Ring
                [18, 0, 12],     // East Glade Flower Ring
                [0, 0, 22],      // South Glade Flower Ring
                [-52, 0, 10],    // West Hollow Fallen Log Tunnel
                [56, 7.5, 4],    // East Mossy Stone Creek Bridge Deck
                [-34, 0, -34],   // NW Woodland Clearing
                [34, 0, -34],    // NE Woodland Clearing
                [-38, 0, 44],    // SW Woodland Flower Patch
                [38, 0, 44],     // SE Woodland Flower Patch
                [0, 0, 62],      // South Forest Edge
                [0, 12.2, -56]   // Ancient Hollow Oak Canopy
            ]
            : (isKolossMode
                ? [
                    [0, 14.0, -56],   // North Shattered Mesa Summit
                    [-24, 14.0, -56], // North Mesa West Overlook
                    [24, 14.0, -56],  // North Mesa East Overlook
                    [0, 11.0, 58],    // South Basalt Ridge Top
                    [-48, 0, 0],      // West Basalt Outcrop Corridor
                    [48, 0, 0],       // East Basalt Outcrop Corridor
                    [-62, 0, -52],    // NW Barren Plain
                    [62, 0, -52],     // NE Barren Plain
                    [-62, 0, 52],     // SW Barren Plain
                    [62, 0, 52],      // SE Barren Plain
                    [-44, 0, 26],     // West Boulder Field
                    [44, 0, -26]      // East Boulder Field
                ]
                : [
                    [44, 0, 26],      // Lower Layer: Giant Bone Ribcage
                    [46, 0, 68],      // Lower Layer: Inside Cavernous Skull
                    [-54, 0, 32],     // Lower Layer: Dead-End Cave Mid
                    [-52, 0, 66],     // Lower Layer: Dead-End Cave Deep Chamber
                    [-14, 0, 64],     // Lower Layer: Necropolis Boneyard
                    [18, 0, 60],      // Lower Layer: South Boneyard
                    [48, 34, 6],      // Upper Layer: East Aqueduct Ruins
                    [-50, 34, -14],   // Upper Layer: West Ruins Plaza
                    [-46, 49.6, -53], // Upper Layer: Tall Scraggly Tower Crown
                    [38, 42.1, -69],  // Upper Layer: Castle Switchback Landing
                    [-28, 0, -24],    // Lower Layer: Under Upper Island Overhang
                    [56, 34, -42]     // Upper Layer: Northeast Pillars
                ]);

        payload.fleshlings.forEach((fInfo, idx) => {
            const f = new FleshlingEntity(this.scene, fInfo.id, fInfo.name, fInfo.hatColor, fInfo.isAI);
            const spot = spawnSpots[idx % spawnSpots.length];
            const fx = fInfo.x !== undefined ? fInfo.x : (spot[0] + (idx % 3 - 1) * 1.8);
            const fy = fInfo.y !== undefined ? fInfo.y : spot[1];
            const fz = fInfo.z !== undefined ? fInfo.z : (spot[2] + (idx % 2) * 1.8);
            f.position.set(fx, fy, fz);
            f.yaw = fInfo.yaw !== undefined ? fInfo.yaw : (Math.random() * Math.PI * 2);
            if (fInfo.alive !== undefined) f.alive = !!fInfo.alive;
            f.wins = fInfo.wins || 0;
            f.applyCosmetics(Array.isArray(fInfo.bling) ? fInfo.bling : [], f.wins);
            if (fInfo.loadout && window.KVFCosmetics && window.KVFCosmetics.isValidLoadout(fInfo.loadout)) {
                f.loadout = fInfo.loadout;
            }
            const loadoutMaxUses = f.loadout === 'litter' ? (this.matchInvisUses * 10) : this.matchInvisUses;
            const initialInvisLeft = typeof fInfo.invisUsesLeft === 'number'
                ? fInfo.invisUsesLeft
                : (fInfo.invisAvailable !== undefined ? (fInfo.invisAvailable ? loadoutMaxUses : 0) : loadoutMaxUses);
            f.setInvisUses(initialInvisLeft, loadoutMaxUses);
            if (fInfo.isInvisible !== undefined) f.isInvisible = !!fInfo.isInvisible;
            if (fInfo.invisTimer !== undefined) f.invisTimer = fInfo.invisTimer;
            if (fInfo.abilityCooldown !== undefined) f.abilityCooldown = Math.max(0, fInfo.abilityCooldown);
            if (fInfo.isMorphed !== undefined) f.isMorphed = !!fInfo.isMorphed;
            if (fInfo.morphPropType) f.morphPropType = fInfo.morphPropType;
            f.morphMapId = mapId;
            if (fInfo.morphUpper !== undefined) f.morphUpper = !!fInfo.morphUpper;
            if (typeof fInfo.morphYaw === 'number') f.morphYaw = fInfo.morphYaw;
            if (typeof fInfo.rocketTimer === 'number') f.rocketTimer = Math.max(0, fInfo.rocketTimer);
            f._wasInvisible = !!f.isInvisible;
            f._wasMorphed = !!f.isMorphed;
            f._wasRocket = (f.rocketTimer || 0) > 0;
            f.morphToggleIndex = Math.floor(Math.random() * 2);
            if (fInfo.deathType) f.deathType = fInfo.deathType;
            if (!f.alive && f.deathType === 'VOID_DOOM') {
                f.root.visible = false;
            }
            this.fleshlings.push(f);
            this.entityMap.set(f.id, f);
        });

        // Identify local player's controlled entity (null if player selected Spectator!)
        this.myEntity = this.entityMap.get(this.net.myId) || null;
        // Point `this.krator` to local player's Krator/Koloss entity if playing as Krator/Koloss, or `this.krators[0]` otherwise
        this.krator = (this.myEntity && this.myEntity.role === 'krator') ? this.myEntity : (this.krators[0] || null);
        this.spectatorVel.set(0, 0, 0);
        this.crouchToggle = false;
        this.touchCrouchToggle = false;
        this.touchSprint = false;

        const controlsHelp = document.getElementById('hud-controls-help');

        if (!this.myEntity || !this.myEntity.alive) {
            // Player chose Spectator role (or rejoined after their Fleshling was squished)!
            this.enterSpectatorMode(this.myEntity && !this.myEntity.alive ? 'CRUSHED' : 'OBSERVER');
            this.spectatorPos.set(0, isMeadowMode || isKolossMode ? 32 : 56, -16);
            this.camYaw = 0;
            this.camPitch = -0.32;
        } else if (this.myEntity.role === 'krator') {
            this.myEntity.root.visible = false;
            this.myEntity.createFirstPersonArms(this.camera);
            document.getElementById('hud-role-label').textContent = isKolossMode ? 'KOLOSS (ROCK GIANT)' : 'KRATOR (GIANT)';
            document.getElementById('hud-role-label').style.color = isKolossMode ? '#38bdf8' : '#f87171';
            this.camYaw = this.myEntity.yaw;
            this.camPitch = this.myEntity.pitch || 0;
            if (controlsHelp) {
                const tremorControlStr = this.matchTremorUses > 0
                    ? ` &bull; <span class="key-cap">E</span> / <span class="key-cap">RMB</span> Tremor Sense (3s, ${this.matchTremorUses}x/Game)`
                    : '';
                if (isKolossMode) {
                    controlsHelp.innerHTML = `
                        <div><span class="key-cap">W</span><span class="key-cap">A</span><span class="key-cap">S</span><span class="key-cap">D</span> Move &bull; <span class="key-cap">Space</span> Jump &bull; <span class="key-cap">LMB</span> Pick Up / Throw${tremorControlStr}</div>
                        <div><span class="key-cap">Mic</span> or Hold <span class="key-cap">V</span> / <span class="key-cap">Shift</span> Grumble Pursuit (No All-4s Rage &bull; Max Vol = Top Grumble Speed!)</div>
                        <div><span class="key-cap">Scroll Wheel</span> Adjust Base Voice Level (Watch Exhaustion!)</div>
                    `;
                } else if (isMeadowMode) {
                    controlsHelp.innerHTML = `
                        <div><span class="key-cap">W</span><span class="key-cap">A</span><span class="key-cap">S</span><span class="key-cap">D</span> Move &bull; <span class="key-cap">Space</span> Jump &bull; <span class="key-cap">LMB</span> Pick Up / Throw${tremorControlStr}</div>
                        <div><span class="key-cap">Mic</span> or Hold <span class="key-cap">V</span> Grumble &bull; Hold <span class="key-cap">R</span> / <span class="key-cap">Shift</span> RAGE &bull; Smash Trees &amp; Check Flower Patches!</div>
                        <div><span class="key-cap">Scroll Wheel</span> Adjust Base Voice Level</div>
                    `;
                } else {
                    controlsHelp.innerHTML = `
                        <div><span class="key-cap">W</span><span class="key-cap">A</span><span class="key-cap">S</span><span class="key-cap">D</span> Move &bull; <span class="key-cap">Space</span> Jump &bull; <span class="key-cap">LMB</span> Pick Up / Throw${tremorControlStr}</div>
                        <div><span class="key-cap">Mic</span> or Hold <span class="key-cap">V</span> Grumble &bull; Hold <span class="key-cap">R</span> / <span class="key-cap">Shift</span> RAGE (Watch Exhaustion!)</div>
                        <div><span class="key-cap">Scroll Wheel</span> Adjust Base Voice Level</div>
                    `;
                }
            }
        } else {
            this.myEntity.isLocalFirstPerson = true;
            this.myEntity.root.visible = false;
            const lDef = window.KVFCosmetics
                ? window.KVFCosmetics.getLoadoutDef(this.myEntity.loadout)
                : { id: 'invis', name: 'Invisiling', icon: '👻', color: '#4ade80' };
            document.getElementById('hud-role-label').textContent = `${lDef.name.toUpperCase()} (GNOME)`;
            document.getElementById('hud-role-label').style.color = lDef.color || '#4ade80';
            this.camYaw = this.myEntity.yaw;
            this.camPitch = 0;
            if (controlsHelp) {
                const maxU = this.myEntity.invisUsesMax || 0;
                const obsWord = isMeadowMode ? 'Tree' : 'Boulder';
                let abilityControlStr = `Power Disabled (0x/Game)`;
                if (maxU > 0) {
                    if (this.myEntity.loadout === 'morph') {
                        abilityControlStr = `<span class="key-cap">E</span> / <span class="key-cap">RMB</span> Aim at Prop &amp; Morph (${maxU}x/Game &bull; Turns w/ look)`;
                    } else if (this.myEntity.loadout === 'rocket') {
                        abilityControlStr = `<span class="key-cap">E</span> / <span class="key-cap">RMB</span> Rocket Launch (${maxU}x/Game &bull; Steer where you look!)`;
                    } else if (this.myEntity.loadout === 'litter') {
                        abilityControlStr = `<span class="key-cap">E</span> / <span class="key-cap">RMB</span> Drop ${obsWord} In Front (${maxU}x &bull; 3s CD)`;
                    } else {
                        abilityControlStr = `<span class="key-cap">E</span> / <span class="key-cap">RMB</span> Go Invisible (5s, ${maxU}x &bull; 5s CD)`;
                    }
                }
                if (isMeadowMode) {
                    controlsHelp.innerHTML = `
                        <div><span class="key-cap">W</span><span class="key-cap">A</span><span class="key-cap">S</span><span class="key-cap">D</span> Move &bull; <span class="key-cap">Space</span> Jump &bull; <span class="key-cap">C</span> Toggle Crouch &bull; <span class="key-cap">Shift</span> Silent Sprint!</div>
                        <div>${abilityControlStr} &bull; <span class="key-cap">LMB</span> Squeak (Emits Sound Ring!)</div>
                        <div>Crouch inside colored flower patches (especially matching your hat color) to camouflage!</div>
                    `;
                } else {
                    controlsHelp.innerHTML = `
                        <div><span class="key-cap">W</span><span class="key-cap">A</span><span class="key-cap">S</span><span class="key-cap">D</span> Move &bull; <span class="key-cap">Space</span> Jump &bull; <span class="key-cap">C</span> Toggle Crouch &bull; <span class="key-cap">Shift</span> Sprint</div>
                        <div>${abilityControlStr} &bull; <span class="key-cap">LMB</span> Squeak (Emits Sound Ring!)</div>
                        <div>Stay quiet &amp; crouch behind boulders to hide! (Sprint/Jump breaks crouch)</div>
                    `;
                }
            }
        }

        this.camera.up.set(0, 1, 0);
        this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');

        this.showScreen('PLAYING');
        this.updateMobileControlsUI();
        if (isRejoin) {
            if (payload.isMidMatchSpectator) {
                this.addFeedToast('Joined match in progress as Spectator! You can join the hunt next round.');
            } else {
                this.addFeedToast('Rejoined active match and reclaimed control of your character!');
            }
        } else {
            const giantTitle = isKolossMode ? 'Koloss' : 'Krator';
            if (payload.randomKratorName) {
                this.addFeedToast(`Full lobby had no ${giantTitle} — ${payload.randomKratorName} was randomly assigned as ${giantTitle}!`);
            }
            if (isMeadowMode) {
                this.addFeedToast('THE MEADOW: Sprinting makes NO noise rings! Crouch in flower patches matching your hat color to hide!');
            } else if (isKolossMode) {
                this.addFeedToast(`THE KOLOSS REALM: ${this.krators.length} Koloss slumber for 30s! Scatter across the barren plain!`);
            } else {
                this.addFeedToast('Krator is asleep for 30s! Fleshlings, scatter and hide before the hunt begins!');
            }
        }

        // Request pointer lock on desktop for immediate first-person control
        if (!this.isMobileTouch) {
            try {
                const p = this.renderer.domElement.requestPointerLock?.();
                if (p && typeof p.catch === 'function') p.catch(() => {});
            } catch (_) {}
        }
    }

    handlePlayerDisconnectedInMatchAuthority(playerId, name, role) {
        if (!this.net.isHost) return;
        const ent = this.entityMap.get(playerId);
        if (!ent) return;

        ent.isAI = true;
        const toast = `${name || ent.name} disconnected — AI took over control!`;
        this.addFeedToast(toast);
        this.net.broadcastToClients({
            type: 'ENTITY_CONTROL_CHANGED',
            oldId: ent.id,
            newId: ent.id,
            isAI: true,
            name: ent.name,
            toast
        });
    }

    handlePlayerRejoinedInMatchAuthority(oldId, newId, name, role, hatColor) {
        if (!this.net.isHost || (this.state !== 'PLAYING' && this.state !== 'GLOAT')) return;

        const normName = (name || '').trim().toLowerCase();
        let targetEnt = this.entityMap.get(newId) || (oldId ? this.entityMap.get(oldId) : null);

        // Fallback lookup by matching player name if oldId was already remapped or AI-controlled
        if (!targetEnt && normName) {
            this.entityMap.forEach(e => {
                if (!targetEnt && (e.name || '').trim().toLowerCase() === normName) {
                    targetEnt = e;
                }
            });
        }

        if (targetEnt) {
            const prevEntityId = targetEnt.id;
            const wasChanged = (prevEntityId !== newId || targetEnt.isAI);
            if (prevEntityId !== newId) {
                this.entityMap.delete(prevEntityId);
                this.ai.fleshlingStates.delete(prevEntityId);
                if (this.ai.kratorStates) this.ai.kratorStates.delete(prevEntityId);
            }
            targetEnt.id = newId;
            targetEnt.name = name || targetEnt.name;
            targetEnt.isAI = false;
            this.entityMap.set(newId, targetEnt);

            // Ensure their lobby player record also has the role of the entity they reclaimed
            const lobbyPlayer = this.net.lobbyState.players.find(p => p.id === newId);
            if (lobbyPlayer && targetEnt.role) {
                lobbyPlayer.role = targetEnt.role;
            }

            for (let i = 0; i < this.krators.length; i++) {
                const k = this.krators[i];
                if (k && k.heldItem && k.heldItem.type === 'fleshling' && k.heldItem.id === prevEntityId) {
                    k.heldItem.id = newId;
                }
            }

            if (wasChanged) {
                const toast = `${targetEnt.name} rejoined the realm and took back control from AI!`;
                this.addFeedToast(toast);
                this.net.broadcastToClients({
                    type: 'ENTITY_CONTROL_CHANGED',
                    oldId: prevEntityId,
                    newId,
                    isAI: false,
                    name: targetEnt.name,
                    toast
                });
            }
        } else if (name) {
            this.addFeedToast(`${name} joined the lobby and is spectating this round!`);
        }

        // Send full live match state to the rejoining client so they instantly step into their entity
        const destroyedBoulderIds = [];
        const dynamicBoulders = [];
        for (let i = 0; i < this.map.boulders.length; i++) {
            const b = this.map.boulders[i];
            if (!b) continue;
            if (b.isDynamic && b.spawnParams) {
                dynamicBoulders.push(b.spawnParams);
            }
            if (!b.alive) {
                destroyedBoulderIds.push(b.id);
            }
        }

        const serializedKrators = this.krators.map(k => ({
            id: k.id,
            name: k.name,
            hatColor: k.hatColor || '#ef4444',
            isAI: k.isAI,
            isKoloss: !!k.isKoloss,
            x: k.position.x,
            y: k.position.y,
            z: k.position.z,
            yaw: k.yaw,
            pitch: k.pitch || 0,
            exhaustion: k.exhaustion || 0,
            isSleeping: !!k.isSleeping,
            isIntroSleep: !!k.isIntroSleep,
            sleepTotalDuration: k.sleepTotalDuration || 5.0,
            sleepTimer: k.sleepTimer || 0,
            tremorAvailable: k.tremorUsesLeft > 0,
            tremorUsesLeft: k.tremorUsesLeft || 0,
            isTremorActive: !!k.isTremorActive,
            tremorTimer: k.tremorTimer || 0,
            wins: k.wins || 0,
            bling: Array.isArray(k.bling) ? k.bling : []
        }));

        const payload = {
            seed: this.currentMatchSeed,
            mapId: this.map.mapId || 'realm',
            roundDuration: this.net.lobbyState.roundDuration,
            tremorUsesPerGame: this.matchTremorUses !== undefined ? this.matchTremorUses : 1,
            invisUsesPerGame: this.matchInvisUses !== undefined ? this.matchInvisUses : 1,
            roundTimer: this.roundTimer,
            bouldersShatteredCount: this.bouldersShatteredCount,
            destroyedBoulderIds,
            dynamicBoulders,
            isMidMatchSpectator: !targetEnt,
            krator: serializedKrators[0],
            krators: serializedKrators,
            fleshlings: this.fleshlings.map(f => ({
                id: f.id,
                name: f.name,
                hatColor: f.hatColor,
                isAI: f.isAI,
                loadout: f.loadout || 'invis',
                x: f.position.x,
                y: f.position.y,
                z: f.position.z,
                yaw: f.yaw,
                alive: f.alive,
                deathType: f.deathType,
                invisAvailable: f.invisUsesLeft > 0,
                invisUsesLeft: f.invisUsesLeft || 0,
                isInvisible: !!f.isInvisible,
                invisTimer: f.invisTimer || 0,
                abilityCooldown: f.abilityCooldown || 0,
                isMorphed: !!f.isMorphed,
                morphPropType: f.morphPropType || 'boulder',
                morphUpper: !!f.morphUpper,
                morphYaw: f.morphYaw || 0,
                rocketTimer: f.rocketTimer || 0,
                wins: f.wins || 0,
                bling: Array.isArray(f.bling) ? f.bling : []
            }))
        };

        this.net.sendToClient(newId, {
            type: 'MATCH_REJOIN',
            payload
        });
    }

    applyEntityControlChangedLocal(msg) {
        if (!msg) return;
        const ent = this.entityMap.get(msg.oldId) || this.entityMap.get(msg.newId);
        if (ent) {
            if (msg.oldId && msg.newId && msg.oldId !== msg.newId) {
                this.entityMap.delete(msg.oldId);
                ent.id = msg.newId;
                this.entityMap.set(msg.newId, ent);
                this.sound.remapPeerStreamId(msg.oldId, msg.newId);
            }
            if (msg.name) ent.name = msg.name;
            ent.isAI = !!msg.isAI;
        }
        this.net.syncVoiceMesh(false);
        if (msg.toast) {
            this.addFeedToast(msg.toast);
        }
    }

    setInputMode(useTouch) {
        if (!useTouch && this.forceTouchMode) return;
        if (this.isMobileTouch === useTouch) return;
        this.isMobileTouch = useTouch;
        document.body.classList.toggle('touch-mode', useTouch);
        if (this.renderer && this.state === 'PLAYING') {
            this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, useTouch ? 1.25 : 1.5));
        }
        this.updateMobileControlsUI();
        if (this.isSpectating && this.state === 'PLAYING') {
            this.updateSpectatorBannerUI();
        }
        const prompt = document.getElementById('pointer-lock-prompt');
        if (prompt && (this.state === 'PLAYING' || this.state === 'GLOAT')) {
            prompt.classList.toggle('hidden', this.pointerLocked || this.isMobileTouch);
        }
    }

    enterSpectatorMode(reason = 'OBSERVER') {
        this.isSpectating = true;
        this.spectatorReason = reason;
        this.spectatorFollowTarget = null;
        this.updateSpectatorBannerUI();
        this.updateMobileControlsUI();

        const giantLabel = (this.map && this.map.mapId === 'koloss') ? 'Koloss' : 'Krator';
        const controlsHelp = document.getElementById('hud-controls-help');
        if (controlsHelp) {
            controlsHelp.innerHTML = `
                <div><span class="key-cap">1</span>/<span class="key-cap">RMB</span> Follow ${giantLabel} &bull; <span class="key-cap">2</span>/<span class="key-cap">LMB</span> Follow Fleshlings (Mouse Swings 360&deg;)</div>
                <div><span class="key-cap">WASD</span> Detach &amp; Free-Fly &bull; <span class="key-cap">Space</span>/<span class="key-cap">E</span> Up &bull; <span class="key-cap">C</span>/<span class="key-cap">Q</span> Down</div>
                <div>Hold <span class="key-cap">Shift</span> Boost &bull; <span class="key-cap">Scroll Wheel</span> Zoom Orbit / Fly Speed</div>
            `;
        }
    }

    updateSpectatorBannerUI() {
        const roleLabel = document.getElementById('hud-role-label');
        const banner = document.getElementById('spectator-banner');
        if (!banner) return;
        banner.classList.remove('hidden');
        const giantLabel = (this.map && this.map.mapId === 'koloss') ? 'Koloss' : 'Krator';
        const giantCaps = giantLabel.toUpperCase();

        if (this.spectatorFollowTarget) {
            if (roleLabel) {
                roleLabel.textContent = `FOLLOWING: ${this.spectatorFollowTarget.name}`;
                roleLabel.style.color = '#38bdf8';
            }
            banner.style.background = 'rgba(12, 74, 110, 0.9)';
            banner.style.borderColor = '#38bdf8';
            banner.innerHTML = this.isMobileTouch
                ? `FOLLOWING <strong>${this.escapeHtml(this.spectatorFollowTarget.name)}</strong> &bull; Drag to Orbit &bull; Pinch to Zoom &bull; Move Stick to Free-Fly`
                : `FOLLOWING <strong>${this.escapeHtml(this.spectatorFollowTarget.name)}</strong> &bull; Move Mouse to Swing 360&deg; Around &bull; <span class="key-cap">Scroll</span> Radius &bull; <span class="key-cap">WASD</span> Free-Fly`;
        } else {
            if (roleLabel) {
                roleLabel.textContent = 'SPECTATOR (FREE CAM)';
                roleLabel.style.color = '#38bdf8';
            }
            if (this.spectatorReason === 'CRUSHED') {
                banner.style.background = 'rgba(127, 29, 29, 0.88)';
                banner.style.borderColor = '#f87171';
                banner.innerHTML = this.isMobileTouch
                    ? `CRUSHED! Free-Cam &bull; Stick to Fly &bull; Tap <strong>${giantCaps}</strong> / <strong>FLESHLING</strong> to Follow`
                    : `YOU WERE CRUSHED! Free-Cam &bull; <span class="key-cap">WASD</span> Fly &bull; <span class="key-cap">1</span>/<span class="key-cap">RMB</span> Follow ${giantLabel} &bull; <span class="key-cap">2</span>/<span class="key-cap">LMB</span> Follow Fleshlings`;
            } else {
                banner.style.background = 'rgba(12, 74, 110, 0.88)';
                banner.style.borderColor = '#38bdf8';
                banner.innerHTML = this.isMobileTouch
                    ? `SPECTATOR &bull; Stick to Fly &bull; Tap <strong>${giantCaps}</strong> / <strong>FLESHLING</strong> to Follow`
                    : `SPECTATOR FREE CAM &bull; <span class="key-cap">WASD</span> Fly &bull; <span class="key-cap">1</span>/<span class="key-cap">RMB</span> Follow ${giantLabel} &bull; <span class="key-cap">2</span>/<span class="key-cap">LMB</span> Follow Fleshlings`;
            }
        }
    }

    snapSpectatorToEntity(ent) {
        if (!ent) return;
        this.spectatorFollowTarget = ent;
        this.spectatorOrbitRadius = ent.role === 'krator' ? 14.0 : 6.0;
        this.spectatorVel.set(0, 0, 0);
        this.camYaw = ent.yaw;
        this.camPitch = -0.35;
        this.updateSpectatorBannerUI();
    }

    cycleSpectatorKrator() {
        const list = (this.krators && this.krators.length > 0) ? this.krators : (this.krator ? [this.krator] : []);
        if (list.length === 0) return;
        this.spectatorKratorCycleIdx = ((this.spectatorKratorCycleIdx || 0) + 1) % list.length;
        const target = list[this.spectatorKratorCycleIdx];
        this.snapSpectatorToEntity(target);
        this.addFeedToast(this.isMobileTouch
            ? `Following ${target.name} (Drag screen to orbit)`
            : `Following ${target.name} (Move mouse to swing around)`);
    }

    cycleSpectatorFleshling() {
        const alive = this.fleshlings.filter(f => f.alive);
        if (alive.length === 0) {
            this.cycleSpectatorKrator();
            return;
        }
        this.spectatorCycleIdx = (this.spectatorCycleIdx + 1) % alive.length;
        const target = alive[this.spectatorCycleIdx];
        this.snapSpectatorToEntity(target);
        this.addFeedToast(this.isMobileTouch
            ? `Following ${target.name} (Drag screen to orbit)`
            : `Following ${target.name} (Move mouse to swing around)`);
    }

    /* ========================================================================
       INPUT HANDLING (KEYBOARD, MOUSE LOOK, SCROLL VOLUME)
       ======================================================================== */
    bindInputEvents() {
        window.addEventListener('keydown', (e) => {
            // Never intercept typing inside text inputs, textareas, or dropdowns (e.g. Lobby Chat / Display Name)
            const activeTag = document.activeElement && document.activeElement.tagName;
            if (activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT') {
                return;
            }

            // Using keyboard guarantees Mouse & Keyboard mode
            if (this.isMobileTouch) {
                this.setInputMode(false);
            }

            // Toggle crouch on 'C' for Fleshling (no Ctrl key needed, preventing Chrome Ctrl+W/A/S/D shortcuts!)
            if (!e.repeat && e.code === 'KeyC' && this.state === 'PLAYING' && !this.isSpectating && this.myEntity && this.myEntity.role === 'fleshling') {
                this.crouchToggle = !this.crouchToggle;
                this.touchCrouchToggle = this.crouchToggle;
            }

            // Activate once-per-game ability on 'E', 'Q', or 'F' (5s Invisibility for Fleshling / 3s Tremor Sense for Krator)!
            if (!e.repeat && (e.code === 'KeyE' || e.code === 'KeyQ' || e.code === 'KeyF') && this.state === 'PLAYING' && !this.isSpectating && this.myEntity) {
                if (this.myEntity.role === 'fleshling') {
                    this.triggerLocalFleshlingInvisibility();
                } else if (this.myEntity.role === 'krator') {
                    this.triggerLocalKratorTremorSense();
                }
            }

            // Sprinting or jumping automatically breaks a Fleshling out of crouch or Prop Morph!
            if ((e.code === 'Space' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') && this.myEntity && this.myEntity.role === 'fleshling') {
                this.crouchToggle = false;
                this.touchCrouchToggle = false;
                if (this.state === 'PLAYING' && !this.isSpectating && this.myEntity.isMorphed) {
                    this.exitLocalMorph(e.code === 'Space' ? 'JUMP' : 'SPRINT');
                }
            }

            // If grabbed by Krator, pressing Space wiggles to break free faster!
            if (!e.repeat && e.code === 'Space' && this.state === 'PLAYING' && !this.isSpectating && this.myEntity && this.myEntity.heldByKrator) {
                this.triggerLocalWiggleFree();
            }

            this.keys[e.code] = true;
            if (e.code === 'KeyV') this.inputState.holdGrumble = true;
            if (e.code === 'KeyR' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
                this.inputState.holdRage = true;
            }
            if (this.state === 'PLAYING' && this.isSpectating) {
                if (e.code === 'Digit1') {
                    this.cycleSpectatorKrator();
                } else if (e.code === 'Digit2' || e.code === 'Tab') {
                    if (e.code === 'Tab') e.preventDefault();
                    this.cycleSpectatorFleshling();
                }
            }
        });

        window.addEventListener('keyup', (e) => {
            this.keys[e.code] = false;
            if (e.code === 'KeyV') this.inputState.holdGrumble = false;
            if (e.code === 'KeyR' || e.code === 'ShiftLeft' || e.code === 'ShiftRight') {
                this.inputState.holdRage = false;
            }
        });

        window.addEventListener('wheel', (e) => {
            if (this.state === 'PLAYING') {
                if (this.isSpectating) {
                    if (this.spectatorFollowTarget) {
                        const zoomStep = e.deltaY < 0 ? -1.4 : 1.4;
                        this.spectatorOrbitRadius = Math.max(2.5, Math.min(36.0, this.spectatorOrbitRadius + zoomStep));
                    } else {
                        const delta = e.deltaY < 0 ? 4 : -4;
                        this.spectatorSpeed = Math.max(8, Math.min(95, this.spectatorSpeed + delta));
                    }
                } else {
                    this.sound.adjustScrollVolume(e.deltaY);
                }
            }
        });

        this.renderer.domElement.addEventListener('contextmenu', (e) => {
            if (this.state === 'PLAYING') e.preventDefault();
        });

        // Clicking anywhere on the game window during PLAYING or GLOAT locks the mouse pointer & triggers actions
        window.addEventListener('mousedown', (e) => {
            if (this.state !== 'PLAYING' && this.state !== 'GLOAT') return;
            // Ignore synthetic mousedown events generated by touch screens on mobile
            if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
            if (performance.now() - this.lastTouchTime < 650) return;

            // Ignore clicks on UI buttons/inputs
            if (e.target && e.target.closest && e.target.closest('button, input, select, #mobile-controls')) {
                return;
            }

            if (this.isMobileTouch) {
                this.setInputMode(false);
            }

            this.sound.ensureContext();
            if (!this.pointerLocked) {
                try {
                    const p = this.renderer.domElement.requestPointerLock?.();
                    if (p && typeof p.catch === 'function') p.catch(() => {});
                } catch (_) {}
                return;
            }
            if (this.isSpectating && this.state === 'PLAYING') {
                if (e.button === 0) {
                    this.cycleSpectatorFleshling();
                } else if (e.button === 2) {
                    this.cycleSpectatorKrator();
                }
                return;
            }
            if (e.button === 0 && this.myEntity && this.myEntity.alive) {
                this.triggerLocalPrimaryAction();
            } else if (e.button === 2 && this.myEntity && this.myEntity.alive) {
                if (this.myEntity.role === 'fleshling') {
                    this.triggerLocalFleshlingInvisibility();
                } else if (this.myEntity.role === 'krator') {
                    this.triggerLocalKratorTremorSense();
                }
            }
        });

        document.addEventListener('pointerlockchange', () => {
            this.pointerLocked = document.pointerLockElement === this.renderer.domElement;
            const prompt = document.getElementById('pointer-lock-prompt');
            if (prompt) {
                prompt.classList.toggle('hidden', this.pointerLocked || this.isMobileTouch);
            }
        });

        document.addEventListener('mousemove', (e) => {
            if (e.sourceCapabilities && e.sourceCapabilities.firesTouchEvents) return;
            if (performance.now() - this.lastTouchTime > 650 && this.isMobileTouch && (Math.abs(e.movementX) > 2 || Math.abs(e.movementY) > 2)) {
                this.setInputMode(false);
            }
            if (!this.pointerLocked || (this.state !== 'PLAYING' && this.state !== 'GLOAT')) return;
            const sensitivity = 0.0022;
            this.camYaw -= e.movementX * sensitivity;
            this.camPitch = Math.max(-1.42, Math.min(1.42, this.camPitch - e.movementY * sensitivity));
        });
    }

    triggerLocalPrimaryAction() {
        if (!this.myEntity || !this.myEntity.alive) return;
        this.sound.ensureContext();
        if (this.myEntity.role === 'krator') {
            if (this.myEntity.isSleeping) return;
            this.myEntity.smashAnimTimer = 0.38;
            if (this.net.isHost) {
                this.handleKratorActionAuthority(this.camYaw, this.camPitch, this.myEntity.id);
            } else {
                this.net.sendToHost({
                    type: 'CLIENT_KRATOR_ACTION',
                    yaw: this.camYaw,
                    pitch: this.camPitch
                });
            }
        } else {
            if (this.myEntity.heldByKrator) {
                this.triggerLocalWiggleFree();
            }
            if (this.myEntity.isMorphed) {
                this.exitLocalMorph('SQUEAK');
            }
            // Fleshling squeak taunt: plays squeak AND reveals a sound ring to tease Krator!
            this.sound.triggerVoiceBurst(0.45);
            this.sound.playFleshlingSqueak(this.myEntity.position, this.camera.position, 0.75);
            this.emitLocalFleshlingRipple(0.65, 'SQUEAK');
        }
    }

    triggerLocalWiggleFree() {
        if (!this.myEntity || !this.myEntity.alive || !this.myEntity.heldByKrator) return;
        this.myEntity.heldTimer = Math.max(0, (typeof this.myEntity.heldTimer === 'number' ? this.myEntity.heldTimer : 5.5) - 0.55);
        if (this.net.isHost) {
            this.handleClientWiggleFreeAuthority(this.myEntity.id);
        } else {
            this.net.sendToHost({ type: 'CLIENT_WIGGLE_FREE' });
        }
    }

    triggerLocalFleshlingInvisibility() {
        return this.triggerLocalFleshlingAbility();
    }

    exitLocalMorph(reason = 'MANUAL') {
        const ent = this.myEntity;
        if (!ent || ent.role !== 'fleshling' || !ent.isMorphed) return;
        ent.isMorphed = false;
        ent.morphMoveDist = 0;
        ent.morphAnimTimer = 0.34;
        ent.morphAnimDir = -1;
        ent.abilityCooldown = Math.max(ent.abilityCooldown || 0, 1.5);
        this.map.spawnMorphBurst(ent.position, ent.hatColor || '#a78bfa', false);
        this.sound.playMorphTransform(ent.position, this.camera.position, false);
        ent._wasMorphed = false;
        if (reason === 'MOVED') {
            this.addFeedToast('Moved too far — transformed back into a Fleshling!');
        } else if (reason === 'SPRINT') {
            this.addFeedToast('Sprinted — transformed back into a Fleshling!');
        } else if (reason === 'JUMP') {
            this.addFeedToast('Jumped — transformed back into a Fleshling!');
        } else if (reason === 'SQUEAK') {
            this.addFeedToast('Squeaked — transformed back into a Fleshling!');
        } else if (reason === 'MANUAL') {
            this.addFeedToast('Morphed back into a Fleshling!');
        }
        this.updateMobileControlsUI();
    }

    // Find the nearby map prop (destructible boulder/tree, flower patch, spike, crystal, obelisk, toadstool)
    // that the Morphling is near to AND looking at!
    findMorphTarget(pos, yaw, pitch) {
        if (!pos || !this.map) return null;
        const eyeX = pos.x;
        const eyeY = pos.y + (this.myEntity ? this.myEntity.getEyeHeight() : 1.05);
        const eyeZ = pos.z;

        const cosP = Math.cos(pitch);
        const lookX = -Math.sin(yaw) * cosP;
        const lookY = Math.sin(pitch);
        const lookZ = -Math.cos(yaw) * cosP;

        let best = null;
        let bestScore = -Infinity;

        const consider = (type, label, tx, ty, tz, hitRadius, maxRange, isUpper = false, standingBonus = false) => {
            const dx = tx - eyeX;
            const dy = ty - eyeY;
            const dz = tz - eyeZ;
            const dist = Math.hypot(dx, dy, dz);
            if (dist > maxRange || dist < 0.01) return;

            const dot = (dx * lookX + dy * lookY + dz * lookZ) / dist;
            // Perpendicular distance from camera aim ray to object center
            const perpDist = dist * Math.sqrt(Math.max(0, 1 - dot * dot));
            const rayHits = dot > 0.25 && perpDist <= (hitRadius + 0.85);
            const coneHits = dot >= 0.64;
            const standHits = standingBonus && dot >= 0.15;
            if (!rayHits && !coneHits && !standHits) return;

            const score = dot * 14.0 - dist * 0.48 + (rayHits ? 3.5 : 0) + (standHits ? 2.5 : 0);
            if (score > bestScore) {
                bestScore = score;
                best = { type, label, isUpper: !!isUpper, dist };
            }
        };

        // 1. Destructible Boulders (Map 1 & 3) or Destructible Trees (Map 2)
        if (Array.isArray(this.map.boulders)) {
            for (let i = 0; i < this.map.boulders.length; i++) {
                const b = this.map.boulders[i];
                if (!b || !b.alive || b.isHeld || b.isThrown) continue;
                const cy = b.y + (b.isTree ? 2.6 : b.radius * 0.72);
                const hitR = b.isTree ? (b.radius * 1.55) : (b.radius * 1.25);
                consider(
                    b.isTree ? 'tree' : 'boulder',
                    b.isTree ? 'Tree' : 'Boulder',
                    b.x, cy, b.z,
                    hitR,
                    18.0,
                    b.y > 20,
                    false
                );
            }
        }

        // 2. Flower Patches on Map 2 (The Meadow) -> morphs into exact level flower in player's selected color!
        if (this.map.mapId === 'meadow' && Array.isArray(this.map.flowerPatches)) {
            for (let i = 0; i < this.map.flowerPatches.length; i++) {
                const fp = this.map.flowerPatches[i];
                const hDist = Math.hypot(fp.x - pos.x, fp.z - pos.z);
                if (hDist > fp.radius + 11.5) continue;
                const insidePatch = hDist <= fp.radius + 0.8;
                // Aim target point: if standing inside patch, target just ahead of feet on patch; otherwise nearest edge/center
                const tx = insidePatch ? (pos.x + lookX * 1.8) : fp.x;
                const tz = insidePatch ? (pos.z + lookZ * 1.8) : fp.z;
                consider('flower', 'Flower', tx, (fp.y || 0) + 0.55, tz, fp.radius * 0.95, fp.radius + 12.0, false, insidePatch && pitch < -0.05);
            }
        }

        // 3. Small authentic map models (Stone Spikes, Cave Crystals, Boneyard Obelisks, Toadstools, Basalt Spikes)
        if (Array.isArray(this.map.morphProps)) {
            for (let i = 0; i < this.map.morphProps.length; i++) {
                const mp = this.map.morphProps[i];
                if (!mp) continue;
                consider(mp.type, mp.label || 'Prop', mp.x, mp.centerY, mp.z, mp.radius || 1.4, 17.0, !!mp.isUpper, false);
            }
        }

        return best;
    }

    computeLitterDropPos(px, py, pz, yaw, isTree = false) {
        const radius = isTree ? 1.48 : 1.55;
        // Place RIGHT IN FRONT of the Fleshling and closer (forward is -sin(yaw), -cos(yaw))
        const fwdX = -Math.sin(yaw);
        const fwdZ = -Math.cos(yaw);
        const rightX = Math.cos(yaw);
        const rightZ = -Math.sin(yaw);
        const candidates = [
            [px + fwdX * 2.18, pz + fwdZ * 2.18],
            [px + fwdX * 2.45, pz + fwdZ * 2.45],
            [px + fwdX * 2.25 + rightX * 0.85, pz + fwdZ * 2.25 + rightZ * 0.85],
            [px + fwdX * 2.25 - rightX * 0.85, pz + fwdZ * 2.25 - rightZ * 0.85]
        ];

        for (let i = 0; i < candidates.length; i++) {
            const [cx, cz] = candidates[i];
            const groundY = this.map.getGroundHeight(cx, cz, py + 1.8, 2.8);
            if (groundY < -900 || Math.abs(groundY - py) > 4.0) continue;

            const testPos = new THREE.Vector3(cx, groundY, cz);
            this.map.resolveHorizontalCollisions(testPos, radius * 1.02, groundY, groundY + (isTree ? 5.2 : radius * 1.8), false, null);
            const resolvedGround = this.map.getGroundHeight(testPos.x, testPos.z, groundY + 1.5, 2.5);
            if (resolvedGround < -900) continue;

            const distToPlayer = Math.hypot(testPos.x - px, testPos.z - pz);
            if (distToPlayer < radius + 0.42) continue;

            return { x: testPos.x, y: resolvedGround, z: testPos.z, radius };
        }
        return null;
    }

    triggerLocalFleshlingAbility() {
        const ent = this.myEntity;
        if (!ent || !ent.alive || ent.role !== 'fleshling') return;
        this.sound.ensureContext();

        const loadout = ent.loadout || 'invis';
        const mapId = (this.map && this.map.mapId) || 'realm';
        const isMeadow = mapId === 'meadow';

        // 1. MORPHLING: allow pressing ability again to manually un-morph!
        if (loadout === 'morph' && ent.isMorphed) {
            this.exitLocalMorph('MANUAL');
            return;
        }

        // Common disabled check
        if ((ent.invisUsesMax || 0) <= 0) {
            this.addFeedToast('Fleshling powers are disabled for this match (0 uses/game)!');
            return;
        }

        // 2. INVISILING (5s Invisibility + 5s Cooldown after wearing off)
        if (loadout === 'invis') {
            if (ent.isInvisible) return;
            if ((ent.abilityCooldown || 0) > 0) {
                this.addFeedToast(`Invisibility recharging! Ready in ${ent.abilityCooldown.toFixed(1)}s`);
                return;
            }
            if ((ent.invisUsesLeft || 0) <= 0) {
                const maxU = ent.invisUsesMax || 1;
                this.addFeedToast(`No Invisibility uses left this game! (${maxU} ${maxU === 1 ? 'use' : 'uses'} per match)`);
                return;
            }
            if (ent.activateInvisibility()) {
                if (ent.heldByKrator) {
                    if (this.net.isHost) {
                        this.releaseHeldFleshlingAuthority(ent, 'CLOAK_ESCAPE');
                    } else {
                        this.net.sendToHost({ type: 'CLIENT_WIGGLE_FREE' });
                    }
                }
                const rem = ent.invisUsesLeft || 0;
                const remTxt = (ent.invisUsesMax || 1) > 1 ? ` [${rem} ${rem === 1 ? 'use' : 'uses'} left]` : '';
                this.addFeedToast(`INVISIBLE FOR 5 SECONDS!${remTxt} (5s cooldown starts when it wears off)`);
                this.updateMobileControlsUI();
            }
            return;
        }

        // 3. MORPHLING (Prop Hunt — Aim at a nearby map Boulder / Tree / Spike / Crystal / Obelisk / Flower to Morph!)
        if (loadout === 'morph') {
            if (ent.heldByKrator || ent.isThrown) {
                this.addFeedToast('Cannot morph while grabbed or airborne!');
                return;
            }
            if ((ent.abilityCooldown || 0) > 0) {
                this.addFeedToast(`Prop Morph recharging! Ready in ${ent.abilityCooldown.toFixed(1)}s`);
                return;
            }
            if ((ent.invisUsesLeft || 0) <= 0) {
                const maxU = ent.invisUsesMax || 1;
                this.addFeedToast(`No Prop Morph uses left this game! (${maxU} ${maxU === 1 ? 'use' : 'uses'} per match)`);
                return;
            }

            const target = this.findMorphTarget(ent.position, this.camYaw, this.camPitch);
            if (!target) {
                const mapHint = isMeadow ? 'tree, flower patch, or toadstool' : 'boulder, spike, crystal, or obelisk';
                this.addFeedToast(`Look closely at a nearby ${mapHint} to morph into it!`);
                return;
            }

            ent.setInvisUses((ent.invisUsesLeft || 1) - 1);
            ent.isMorphed = true;
            ent.morphPropType = target.type;
            ent.morphMapId = mapId;
            ent.morphUpper = !!target.isUpper;
            ent.morphYaw = this.camYaw;
            ent.morphMoveDist = 0;
            ent.morphAnimTimer = 0.34;
            ent.morphAnimDir = 1;
            ent._wasMorphed = true;

            // Break crouch & sprint cleanly
            this.crouchToggle = false;
            this.touchCrouchToggle = false;
            this.touchSprint = false;
            ent.isCrouching = false;
            ent.isSprinting = false;

            ent.syncMorphPropMesh(mapId);
            this.map.spawnMorphBurst(ent.position, ent.hatColor || '#a78bfa', true);
            this.sound.playMorphTransform(ent.position, this.camera.position, true);

            const rem = ent.invisUsesLeft || 0;
            const remTxt = (ent.invisUsesMax || 1) > 1 ? ` [${rem} left]` : '';
            this.addFeedToast(`MORPHED INTO A ${(target.label || 'PROP').toUpperCase()}!${remTxt} Stay still — turning rotates your prop!`);
            this.updateMobileControlsUI();
            return;
        }

        // 4. LAUNCHLING (Rocket Launch — Initial Burst + Sustained Aim-Steerable Acceleration!)
        if (loadout === 'rocket') {
            if (ent.heldByKrator) {
                this.addFeedToast('Wiggle free from grip first before launching!');
                return;
            }
            if (ent.rocketTimer > 0) return;
            if ((ent.abilityCooldown || 0) > 0) {
                this.addFeedToast(`Rocket Launch recharging! Ready in ${ent.abilityCooldown.toFixed(1)}s`);
                return;
            }
            if ((ent.invisUsesLeft || 0) <= 0) {
                const maxU = ent.invisUsesMax || 1;
                this.addFeedToast(`No Rocket Launch uses left this game! (${maxU} ${maxU === 1 ? 'use' : 'uses'} per match)`);
                return;
            }

            // Initial burst along aim direction, followed by ~1s of live camera-steered acceleration!
            const cosP = Math.cos(this.camPitch);
            const rawX = -Math.sin(this.camYaw) * cosP;
            const rawY = Math.max(0.20, Math.sin(this.camPitch));
            const rawZ = -Math.cos(this.camYaw) * cosP;
            const launchVec = new THREE.Vector3(rawX, rawY, rawZ).normalize();

            ent.setInvisUses((ent.invisUsesLeft || 1) - 1);
            ent.rocketTimer = 1.15;
            ent.rocketDir.copy(launchVec);
            ent.rocketTrailAccum = 0;
            ent.abilityCooldown = 2.0;
            ent.onGround = false;
            ent.isThrown = false;
            ent._wasRocket = true;

            this.crouchToggle = false;
            this.touchCrouchToggle = false;
            ent.isCrouching = false;

            ent.velocity.set(launchVec.x * 26.0, launchVec.y * 23.0 + 4.5, launchVec.z * 26.0);
            this.cameraShake = Math.max(this.cameraShake, 0.24);
            this.map.spawnRocketBurst(ent.position);
            this.sound.playRocketLaunch(ent.position, this.camera.position);
            this.emitLocalFleshlingRipple(0.85, 'ROCKET');

            const rem = ent.invisUsesLeft || 0;
            const remTxt = (ent.invisUsesMax || 1) > 1 ? ` [${rem} left]` : '';
            this.addFeedToast(`🚀 LAUNCHED!${remTxt} Look where you want to steer as you accelerate!`);
            this.updateMobileControlsUI();
            return;
        }

        // 5. LITTERLING (Drop a Real Destructible Rock/Tree Right In Front of You — 10x uses, 3s Cooldown!)
        if (loadout === 'litter') {
            if (ent.heldByKrator || ent.isThrown) {
                this.addFeedToast('Cannot drop cover while grabbed or airborne!');
                return;
            }
            if ((ent.abilityCooldown || 0) > 0) {
                this.addFeedToast(`Cover drop recharging! Ready in ${ent.abilityCooldown.toFixed(1)}s`);
                return;
            }
            if ((ent.invisUsesLeft || 0) <= 0) {
                this.addFeedToast(`Out of ${isMeadow ? 'trees' : 'boulders'} to drop this game!`);
                return;
            }

            const dropCheck = this.computeLitterDropPos(ent.position.x, ent.position.y, ent.position.z, this.camYaw, isMeadow);
            if (!dropCheck) {
                this.addFeedToast(`No clear ground in front of you to drop a ${isMeadow ? 'tree' : 'boulder'}!`);
                return;
            }

            if (this.net.isHost) {
                this.handleClientPlaceBoulderAuthority(ent.id, this.camYaw, ent.position.x, ent.position.y, ent.position.z);
            } else {
                ent.setInvisUses((ent.invisUsesLeft || 1) - 1);
                ent.abilityCooldown = 3.0;
                this.net.sendToHost({
                    type: 'CLIENT_PLACE_BOULDER',
                    yaw: this.camYaw,
                    x: ent.position.x,
                    y: ent.position.y,
                    z: ent.position.z
                });
                const rem = ent.invisUsesLeft || 0;
                this.addFeedToast(`Dropped a ${isMeadow ? 'tree' : 'boulder'} in front of you! [${rem} left • 3s CD]`);
                this.updateMobileControlsUI();
            }
        }
    }

    handleClientPlaceBoulderAuthority(peerId, yaw, px, py, pz) {
        if (!this.net.isHost || this.state !== 'PLAYING') return;
        const ent = this.entityMap.get(peerId);
        if (!ent || !ent.alive || ent.role !== 'fleshling' || ent.heldByKrator || ent.isThrown) return;
        if (ent.loadout !== 'litter') return;
        if ((ent.invisUsesMax || 0) <= 0) return;

        // Enforce uses and 3s cooldown authoritatively (with tiny 0.4s network slack for remote clients)
        const nowMs = performance.now();
        const minIntervalMs = ent === this.myEntity ? 2900 : 2500;
        if (ent._lastLitterPlaceMs && (nowMs - ent._lastLitterPlaceMs) < minIntervalMs) return;
        if (ent === this.myEntity && (ent.invisUsesLeft || 0) <= 0) return;
        if (ent !== this.myEntity) {
            ent._hostLitterPlaced = (ent._hostLitterPlaced || 0);
            if (ent._hostLitterPlaced >= (ent.invisUsesMax || 0)) return;
        }

        const isMeadow = !!(this.map && this.map.mapId === 'meadow');
        const useX = typeof px === 'number' ? px : ent.position.x;
        const useY = typeof py === 'number' ? py : ent.position.y;
        const useZ = typeof pz === 'number' ? pz : ent.position.z;
        const useYaw = typeof yaw === 'number' ? yaw : ent.yaw;

        const dropPos = this.computeLitterDropPos(useX, useY, useZ, useYaw, isMeadow);
        if (!dropPos) return;

        ent._lastLitterPlaceMs = nowMs;
        if (ent === this.myEntity) {
            ent.setInvisUses((ent.invisUsesLeft || 1) - 1);
            ent.abilityCooldown = 3.0;
        } else {
            ent._hostLitterPlaced = (ent._hostLitterPlaced || 0) + 1;
        }

        const boulderData = {
            id: this.map.boulders.length,
            x: dropPos.x,
            y: dropPos.y,
            z: dropPos.z,
            radius: dropPos.radius,
            rotY: (useYaw + Math.PI) % (Math.PI * 2),
            isTree: isMeadow,
            variant: Math.floor(Math.random() * 3),
            animatePop: true
        };

        this.onBoulderSpawnedLocal(boulderData, ent.id, ent.name);
        this.net.broadcastToClients({
            type: 'BOULDER_SPAWNED',
            boulder: boulderData,
            placerId: ent.id,
            placerName: ent.name
        });

        if (ent === this.myEntity) {
            const rem = ent.invisUsesLeft || 0;
            this.addFeedToast(`Dropped a ${isMeadow ? 'tree' : 'boulder'} in front of you! [${rem} left • 3s CD]`);
            this.updateMobileControlsUI();
        }
    }

    onBoulderSpawnedLocal(boulderData, placerId, placerName) {
        if (!boulderData || !this.map) return;
        const created = this.map.spawnDynamicBoulder(boulderData);
        if (!created) return;
        this.map.spawnCoverDropDust({ x: created.x, y: created.y, z: created.z }, created.isTree);
        this.sound.playCoverDrop({ x: created.x, y: created.y, z: created.z }, this.camera.position, created.isTree);
        if (this.renderer) {
            this.renderer.shadowMap.needsUpdate = true;
        }
    }

    triggerLocalKratorTremorSense() {
        if (!this.myEntity || !this.myEntity.alive || this.myEntity.role !== 'krator') return;
        this.sound.ensureContext();
        if ((this.myEntity.tremorUsesMax || 0) <= 0) {
            this.addFeedToast('Tremor Sense is disabled for this match (0 uses/game)!');
            return;
        }
        if (this.myEntity.isSleeping) {
            this.addFeedToast('Cannot use Tremor Sense while sleeping!');
            return;
        }
        if (this.myEntity.isTremorActive) {
            return;
        }
        if ((this.myEntity.tremorUsesLeft || 0) <= 0) {
            const maxU = this.myEntity.tremorUsesMax || 1;
            this.addFeedToast(`No Tremor Sense uses left this game! (${maxU} ${maxU === 1 ? 'use' : 'uses'} per match)`);
            return;
        }
        if (this.net.isHost) {
            this.handleKratorTremorAuthority(this.myEntity.id);
        } else {
            this.onKratorTremorLocal(this.myEntity.id);
            this.net.sendToHost({ type: 'CLIENT_KRATOR_TREMOR' });
        }
    }

    handleKratorTremorAuthority(peerId = null) {
        const actor = (peerId && this.entityMap.get(peerId)) || this.krator;
        if (!this.net.isHost || !actor || !actor.alive || actor.isSleeping) return;
        if ((actor.tremorUsesLeft || 0) <= 0 || actor.isTremorActive) return;
        this.onKratorTremorLocal(actor.id);
        this.net.broadcastToClients({ type: 'KRATOR_TREMOR', actorId: actor.id });
        // Emit synced seismic origin ring at Krator/Koloss's feet (visible to Fleshlings & Spectators, hidden from self!)
        this.handleRippleAuthority(
            { x: actor.position.x, y: actor.position.y, z: actor.position.z },
            0.95,
            actor.id,
            'TREMOR',
            'krator'
        );
    }

    onKratorTremorLocal(actorId = null) {
        const actor = (actorId && this.entityMap.get(actorId)) || this.krator;
        if (!actor || actor.isTremorActive) return;
        if ((actor.tremorUsesLeft || 0) <= 0) return;
        actor.setTremorUses((actor.tremorUsesLeft || 0) - 1);
        actor.isTremorActive = true;
        actor.tremorTimer = 3.0;
        actor.tremorPulseCooldown = 0;
        actor.smashAnimTimer = 0.45;

        this.sound.playTremorSense();
        this.cameraShake = Math.max(this.cameraShake, 0.42);

        const rem = actor.tremorUsesLeft || 0;
        const remTxt = (actor.tremorUsesMax || 1) > 1 ? ` [${rem} ${rem === 1 ? 'use' : 'uses'} left]` : '';
        const giantLabel = actor.isKoloss ? 'KOLOSS' : 'KRATOR';
        if (this.myEntity && this.myEntity === actor) {
            this.addFeedToast(`TREMOR SENSE ACTIVE (3s)!${remTxt} All Fleshlings are pinging their locations!`);
        } else {
            this.addFeedToast(`${giantLabel} USED TREMOR SENSE! All Fleshling locations are pinging for 3 seconds!`);
        }
        this.updateMobileControlsUI();
    }

    isLocalKratorController(kratorEnt = this.krator) {
        if (!kratorEnt) return false;
        if (this.myEntity && this.myEntity === kratorEnt) return true;
        if (this.net.isHost && kratorEnt.isAI) return true;
        return false;
    }

    updateKratorTremorSense(dt) {
        const kratorList = (this.krators && this.krators.length > 0)
            ? this.krators
            : (this.krator ? [this.krator] : []);
        let anyActiveOnHost = false;

        for (let ki = 0; ki < kratorList.length; ki++) {
            const k = kratorList[ki];
            if (!k || !k.isTremorActive) continue;

            if (this.isLocalKratorController(k)) {
                k.tremorTimer = Math.max(0, (k.tremorTimer || 0) - dt);
                if (k.tremorTimer <= 0) {
                    k.isTremorActive = false;
                    k.tremorTimer = 0;
                    this.updateMobileControlsUI();
                    continue;
                }
            } else {
                k.tremorTimer = Math.max(0.05, (k.tremorTimer || 0) - dt);
            }

            if (this.net.isHost) anyActiveOnHost = true;
        }

        // Host authoritatively broadcasts synced TREMOR noise rings for every living Fleshling on every pulse
        if (!this.net.isHost || !anyActiveOnHost) return;

        this._sharedTremorPulseCooldown = Math.max(0, (this._sharedTremorPulseCooldown || 0) - dt);
        if (this._sharedTremorPulseCooldown <= 0) {
            this._sharedTremorPulseCooldown = 0.55;
            for (let i = 0; i < this.fleshlings.length; i++) {
                const f = this.fleshlings[i];
                if (!f || !f.alive) continue;
                this.handleRippleAuthority(
                    { x: f.position.x, y: f.position.y, z: f.position.z },
                    0.95,
                    f.id,
                    'TREMOR',
                    'fleshling'
                );
            }
        }
    }

    resetMobileTouchInputs() {
        this.joystickTouchId = null;
        this.lookTouchId = null;
        this.pinchStartDist = null;
        this.touchMoveX = 0;
        this.touchMoveY = 0;
        this.touchJump = false;
        this.touchCrouchHold = false;
        this.touchSprint = false;
        this.touchCrouchToggle = false;
        this.crouchToggle = false;
        if (this.inputState) {
            this.inputState.holdGrumble = false;
            this.inputState.holdRage = false;
        }
        const joyKnob = document.getElementById('mobile-joystick-knob');
        if (joyKnob) joyKnob.style.transform = 'translate(0px, 0px)';
        const joyBase = document.getElementById('mobile-joystick-base');
        if (joyBase) joyBase.classList.remove('is-active');
        ['mob-btn-ability', 'mob-btn-sprint', 'mob-btn-crouch', 'mob-btn-action', 'mob-btn-jump'].forEach(id => {
            const el = document.getElementById(id);
            if (el) el.classList.remove('active-hold', 'krator-grumble-active', 'mob-btn-wiggle-urgent');
        });
    }

    bindMobileTouchEvents() {
        const joyZone = document.getElementById('mobile-joystick-zone');
        const joyBase = document.getElementById('mobile-joystick-base');
        const joyKnob = document.getElementById('mobile-joystick-knob');
        const btnAbility = document.getElementById('mob-btn-ability');
        const btnSprint = document.getElementById('mob-btn-sprint');
        const btnCrouch = document.getElementById('mob-btn-crouch');
        const btnAction = document.getElementById('mob-btn-action');
        const btnJump = document.getElementById('mob-btn-jump');
        const btnMic = document.getElementById('mob-btn-mic');

        const enableMobileMode = () => {
            this.lastTouchTime = performance.now();
            if (!this.isMobileTouch) {
                this.setInputMode(true);
            }
            this.sound.ensureContext();
        };

        window.addEventListener('touchstart', () => {
            enableMobileMode();
        }, { passive: true });

        // Reset any held touch inputs if the mobile browser loses focus, switches apps, or hides the tab
        window.addEventListener('blur', () => this.resetMobileTouchInputs());
        document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.resetMobileTouchInputs();
        });

        // 0. Quick In-Game Mobile Microphone Toggle Pill
        if (btnMic) {
            let lastMicTapMs = 0;
            const handleMobMicTap = async () => {
                const now = performance.now();
                if (now - lastMicTapMs < 260) return;
                lastMicTapMs = now;
                enableMobileMode();
                await this.toggleLocalMicrophone();
            };
            btnMic.addEventListener('touchstart', (e) => {
                e.preventDefault();
                e.stopPropagation();
                handleMobMicTap();
            }, { passive: false });
            btnMic.addEventListener('click', (e) => {
                e.stopPropagation();
                handleMobMicTap();
            });
        }

        // 1. Virtual Thumbstick (Bottom-Left) with Radial Deadzone & Dynamic Radius
        if (joyZone && joyKnob) {
            const deadzone = 0.12;
            const updateJoystick = (touch) => {
                const rect = joyZone.getBoundingClientRect();
                const maxR = Math.max(28, rect.width * 0.31);
                const cx = rect.left + rect.width * 0.5;
                const cy = rect.top + rect.height * 0.5;
                let dx = touch.clientX - cx;
                let dy = touch.clientY - cy;
                const dist = Math.hypot(dx, dy);
                if (dist > maxR) {
                    dx = (dx / dist) * maxR;
                    dy = (dy / dist) * maxR;
                }
                joyKnob.style.transform = `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px)`;
                const normDist = Math.min(1, dist / maxR);
                if (normDist <= deadzone) {
                    this.touchMoveX = 0;
                    this.touchMoveY = 0;
                } else {
                    const scaled = (normDist - deadzone) / (1 - deadzone);
                    const invDist = dist > 0.0001 ? (1 / dist) : 0;
                    this.touchMoveX = (dx * invDist) * scaled;
                    this.touchMoveY = -(dy * invDist) * scaled; // Up on screen is +Forward
                }
            };

            const resetJoystick = () => {
                this.joystickTouchId = null;
                this.touchMoveX = 0;
                this.touchMoveY = 0;
                joyKnob.style.transform = 'translate(0px, 0px)';
                if (joyBase) joyBase.classList.remove('is-active');
            };

            joyZone.addEventListener('touchstart', (e) => {
                enableMobileMode();
                e.preventDefault();
                e.stopPropagation();
                if (this.joystickTouchId === null && e.changedTouches.length > 0) {
                    const t = e.changedTouches[0];
                    this.joystickTouchId = t.identifier;
                    if (joyBase) joyBase.classList.add('is-active');
                    updateJoystick(t);
                }
            }, { passive: false });

            joyZone.addEventListener('touchmove', (e) => {
                if (this.joystickTouchId === null) return;
                e.preventDefault();
                e.stopPropagation();
                for (let i = 0; i < e.changedTouches.length; i++) {
                    const t = e.changedTouches[i];
                    if (t.identifier === this.joystickTouchId) {
                        updateJoystick(t);
                        break;
                    }
                }
            }, { passive: false });

            const onJoyEnd = (e) => {
                if (this.joystickTouchId === null) return;
                for (let i = 0; i < e.changedTouches.length; i++) {
                    if (e.changedTouches[i].identifier === this.joystickTouchId) {
                        resetJoystick();
                        break;
                    }
                }
            };
            joyZone.addEventListener('touchend', onJoyEnd, { passive: false });
            joyZone.addEventListener('touchcancel', onJoyEnd, { passive: false });
        }

        // 2. Touch-Drag Camera Look + Two-Finger Spectator Pinch-Zoom on the 3D Canvas
        const canvasEl = this.renderer.domElement;
        const getCanvasLookTouches = (touchList) => {
            const arr = [];
            for (let i = 0; i < touchList.length; i++) {
                const t = touchList[i];
                if (t.identifier !== this.joystickTouchId) {
                    arr.push(t);
                }
            }
            return arr;
        };

        canvasEl.addEventListener('touchstart', (e) => {
            if (this.state !== 'PLAYING' && this.state !== 'GLOAT') return;
            enableMobileMode();
            e.preventDefault();
            const lookTouches = getCanvasLookTouches(e.touches);
            if (this.isSpectating && this.state === 'PLAYING' && lookTouches.length >= 2) {
                this.pinchStartDist = Math.hypot(
                    lookTouches[0].clientX - lookTouches[1].clientX,
                    lookTouches[0].clientY - lookTouches[1].clientY
                );
                this.lookTouchId = null;
                return;
            }
            for (let i = 0; i < e.changedTouches.length; i++) {
                const t = e.changedTouches[i];
                if (this.lookTouchId === null && t.identifier !== this.joystickTouchId) {
                    this.lookTouchId = t.identifier;
                    this.lastLookTouchX = t.clientX;
                    this.lastLookTouchY = t.clientY;
                    break;
                }
            }
        }, { passive: false });

        canvasEl.addEventListener('touchmove', (e) => {
            if (this.state !== 'PLAYING' && this.state !== 'GLOAT') return;
            e.preventDefault();
            const lookTouches = getCanvasLookTouches(e.touches);
            if (this.isSpectating && this.state === 'PLAYING' && lookTouches.length >= 2) {
                const dist = Math.hypot(
                    lookTouches[0].clientX - lookTouches[1].clientX,
                    lookTouches[0].clientY - lookTouches[1].clientY
                );
                if (this.pinchStartDist !== null && Math.abs(dist - this.pinchStartDist) > 1.5) {
                    const delta = dist - this.pinchStartDist;
                    if (this.spectatorFollowTarget) {
                        this.spectatorOrbitRadius = Math.max(2.5, Math.min(36.0, this.spectatorOrbitRadius - delta * 0.065));
                    } else {
                        this.spectatorSpeed = Math.max(8, Math.min(95, this.spectatorSpeed + delta * 0.14));
                    }
                }
                this.pinchStartDist = dist;
                return;
            }
            if (this.lookTouchId === null) return;
            for (let i = 0; i < e.changedTouches.length; i++) {
                const t = e.changedTouches[i];
                if (t.identifier === this.lookTouchId) {
                    const dx = t.clientX - this.lastLookTouchX;
                    const dy = t.clientY - this.lastLookTouchY;
                    this.lastLookTouchX = t.clientX;
                    this.lastLookTouchY = t.clientY;
                    if (Math.abs(dx) < 220 && Math.abs(dy) < 220) {
                        const touchSens = 0.0054;
                        this.camYaw -= dx * touchSens;
                        this.camPitch = Math.max(-1.42, Math.min(1.42, this.camPitch - dy * touchSens));
                    }
                    break;
                }
            }
        }, { passive: false });

        const onLookEnd = (e) => {
            const lookTouches = getCanvasLookTouches(e.touches);
            if (lookTouches.length < 2) {
                this.pinchStartDist = null;
            }
            if (this.lookTouchId === null) {
                // Smoothly resume single-finger look if one finger stays down after a pinch
                if (lookTouches.length === 1) {
                    this.lookTouchId = lookTouches[0].identifier;
                    this.lastLookTouchX = lookTouches[0].clientX;
                    this.lastLookTouchY = lookTouches[0].clientY;
                }
                return;
            }
            for (let i = 0; i < e.changedTouches.length; i++) {
                if (e.changedTouches[i].identifier === this.lookTouchId) {
                    this.lookTouchId = null;
                    break;
                }
            }
        };
        canvasEl.addEventListener('touchend', onLookEnd, { passive: false });
        canvasEl.addEventListener('touchcancel', onLookEnd, { passive: false });

        // 3. Right-Side Touch Action Cluster Buttons
        if (btnAbility) {
            btnAbility.addEventListener('touchstart', (e) => {
                enableMobileMode();
                e.preventDefault();
                e.stopPropagation();
                btnAbility.classList.add('active-hold');
                if (!this.isSpectating && this.myEntity) {
                    if (this.myEntity.role === 'krator') {
                        this.triggerLocalKratorTremorSense();
                    } else if (this.myEntity.role === 'fleshling') {
                        this.triggerLocalFleshlingInvisibility();
                    }
                }
            }, { passive: false });
            const endAbility = (e) => {
                e.preventDefault();
                e.stopPropagation();
                btnAbility.classList.remove('active-hold');
            };
            btnAbility.addEventListener('touchend', endAbility, { passive: false });
            btnAbility.addEventListener('touchcancel', endAbility, { passive: false });
        }

        if (btnAction) {
            btnAction.addEventListener('touchstart', (e) => {
                enableMobileMode();
                e.preventDefault();
                e.stopPropagation();
                btnAction.classList.add('active-hold');
                if (this.isSpectating) {
                    this.cycleSpectatorKrator();
                } else {
                    this.triggerLocalPrimaryAction();
                }
            }, { passive: false });
            const endAction = (e) => {
                e.preventDefault();
                e.stopPropagation();
                btnAction.classList.remove('active-hold');
            };
            btnAction.addEventListener('touchend', endAction, { passive: false });
            btnAction.addEventListener('touchcancel', endAction, { passive: false });
        }

        if (btnJump) {
            btnJump.addEventListener('touchstart', (e) => {
                enableMobileMode();
                e.preventDefault();
                e.stopPropagation();
                if (!this.isSpectating && this.myEntity && this.myEntity.role === 'fleshling' && this.myEntity.heldByKrator) {
                    this.triggerLocalWiggleFree();
                }
                this.touchJump = true;
                btnJump.classList.add('active-hold');
            }, { passive: false });
            const endJump = (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.touchJump = false;
                btnJump.classList.remove('active-hold');
            };
            btnJump.addEventListener('touchend', endJump, { passive: false });
            btnJump.addEventListener('touchcancel', endJump, { passive: false });
        }

        if (btnCrouch) {
            btnCrouch.addEventListener('touchstart', (e) => {
                enableMobileMode();
                e.preventDefault();
                e.stopPropagation();
                this.touchCrouchHold = true;
                if (this.myEntity && this.myEntity.role === 'krator' && !this.isSpectating) {
                    // Toggle Grumble posture on mobile (mutually exclusive with Rage) so Krator/Koloss can steer while grumbling!
                    const nextGrumble = !this.inputState.holdGrumble;
                    this.inputState.holdGrumble = nextGrumble;
                    if (nextGrumble) {
                        this.inputState.holdRage = false;
                        if (btnSprint) btnSprint.classList.remove('active-hold');
                    }
                    btnCrouch.classList.toggle('active-hold', nextGrumble);
                    btnCrouch.classList.toggle('krator-grumble-active', nextGrumble);
                } else if (!this.isSpectating) {
                    // Toggle crouch for Fleshling so players can comfortably stay hidden behind boulders/flowers!
                    this.touchCrouchToggle = !this.touchCrouchToggle;
                    this.crouchToggle = this.touchCrouchToggle;
                    if (this.touchCrouchToggle) {
                        this.touchSprint = false;
                        if (btnSprint) btnSprint.classList.remove('active-hold');
                    }
                    btnCrouch.classList.toggle('active-hold', this.touchCrouchToggle);
                } else {
                    btnCrouch.classList.add('active-hold');
                }
            }, { passive: false });
            const endCrouch = (e) => {
                e.preventDefault();
                e.stopPropagation();
                this.touchCrouchHold = false;
                if (this.isSpectating) {
                    btnCrouch.classList.remove('active-hold');
                }
            };
            btnCrouch.addEventListener('touchend', endCrouch, { passive: false });
            btnCrouch.addEventListener('touchcancel', endCrouch, { passive: false });
        }

        if (btnSprint) {
            btnSprint.addEventListener('touchstart', (e) => {
                enableMobileMode();
                e.preventDefault();
                e.stopPropagation();
                if (this.isSpectating) {
                    btnSprint.classList.add('active-hold');
                    this.cycleSpectatorFleshling();
                } else if (this.myEntity && this.myEntity.role === 'krator') {
                    // Toggle Rage/Max Grumble on mobile (mutually exclusive with Grumble) so Krator/Koloss can steer smoothly!
                    const nextRage = !this.inputState.holdRage;
                    this.inputState.holdRage = nextRage;
                    if (nextRage) {
                        this.inputState.holdGrumble = false;
                        if (btnCrouch) btnCrouch.classList.remove('active-hold', 'krator-grumble-active');
                    }
                    btnSprint.classList.toggle('active-hold', nextRage);
                } else {
                    // Toggle Sprint on mobile so Fleshling players can steer with their right thumb while sprinting!
                    this.touchSprint = !this.touchSprint;
                    if (this.touchSprint) {
                        this.touchCrouchToggle = false;
                        this.crouchToggle = false;
                        if (btnCrouch) btnCrouch.classList.remove('active-hold');
                    }
                    btnSprint.classList.toggle('active-hold', this.touchSprint);
                }
            }, { passive: false });
            const endSprint = (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (this.isSpectating) {
                    btnSprint.classList.remove('active-hold');
                }
            };
            btnSprint.addEventListener('touchend', endSprint, { passive: false });
            btnSprint.addEventListener('touchcancel', endSprint, { passive: false });
        }
    }

    updateMobileControlsUI() {
        const mobLayer = document.getElementById('mobile-controls');
        const prompt = document.getElementById('pointer-lock-prompt');
        if (prompt && this.isMobileTouch) {
            prompt.classList.add('hidden');
        }
        if (!mobLayer) return;

        const showMob = this.isMobileTouch && (this.state === 'PLAYING' || this.state === 'GLOAT');
        mobLayer.classList.toggle('hidden', !showMob);
        if (!showMob) return;

        const btnAbility = document.getElementById('mob-btn-ability');
        const btnSprint = document.getElementById('mob-btn-sprint');
        const btnCrouch = document.getElementById('mob-btn-crouch');
        const btnAction = document.getElementById('mob-btn-action');
        const btnJump = document.getElementById('mob-btn-jump');
        const mapId = (this.map && this.map.mapId) || 'realm';

        if (this.isSpectating) {
            if (btnAbility) btnAbility.classList.add('hidden');
            if (btnSprint) {
                btnSprint.textContent = 'FLESHLING';
                btnSprint.classList.remove('active-hold');
            }
            if (btnCrouch) {
                btnCrouch.textContent = 'FLY DOWN';
                btnCrouch.classList.remove('krator-grumble-active');
                btnCrouch.classList.toggle('active-hold', !!this.touchCrouchHold);
            }
            if (btnAction) {
                btnAction.textContent = mapId === 'koloss' ? 'KOLOSS' : 'KRATOR';
                btnAction.classList.remove('mob-btn-wiggle-urgent');
            }
            if (btnJump) {
                btnJump.textContent = 'FLY UP';
                btnJump.classList.remove('mob-btn-wiggle-urgent');
            }
        } else if (this.myEntity && this.myEntity.role === 'krator') {
            // Auto-clear toggled Grumble/Rage when sleeping so Krator/Koloss wakes up calmly without burning exhaustion!
            if (this.myEntity.isSleeping && (this.inputState.holdRage || this.inputState.holdGrumble)) {
                this.inputState.holdRage = false;
                this.inputState.holdGrumble = false;
            }
            if (btnAbility) {
                const maxT = this.myEntity.tremorUsesMax || 0;
                const leftT = this.myEntity.tremorUsesLeft || 0;
                if (maxT <= 0) {
                    btnAbility.classList.add('hidden');
                } else {
                    btnAbility.classList.remove('hidden');
                    if (this.myEntity.isTremorActive) {
                        btnAbility.textContent = `TREMOR (${Math.ceil(this.myEntity.tremorTimer)}s)`;
                        btnAbility.classList.remove('used');
                    } else if (leftT > 0) {
                        btnAbility.textContent = maxT > 1 ? `TREMOR (${leftT}/${maxT})` : 'TREMOR SENSE (3s)';
                        btnAbility.classList.remove('used');
                    } else {
                        btnAbility.textContent = 'TREMOR USED';
                        btnAbility.classList.add('used');
                    }
                }
            }
            if (btnSprint) {
                btnSprint.textContent = mapId === 'koloss' ? 'MAX GRUMBLE' : 'RAGE';
                btnSprint.classList.toggle('active-hold', !!this.inputState.holdRage);
            }
            if (btnCrouch) {
                btnCrouch.textContent = 'GRUMBLE';
                btnCrouch.classList.toggle('active-hold', !!this.inputState.holdGrumble);
                btnCrouch.classList.toggle('krator-grumble-active', !!this.inputState.holdGrumble);
            }
            if (btnAction) {
                btnAction.textContent = (this.myEntity && this.myEntity.heldItem) ? 'THROW' : 'GRAB';
                btnAction.classList.remove('mob-btn-wiggle-urgent');
            }
            if (btnJump) {
                btnJump.textContent = 'JUMP';
                btnJump.classList.remove('mob-btn-wiggle-urgent');
            }
        } else {
            if (btnAbility) {
                const ent = this.myEntity;
                const maxI = (ent && ent.invisUsesMax) || 0;
                const leftI = (ent && ent.invisUsesLeft) || 0;
                const cd = (ent && ent.abilityCooldown) || 0;
                const loadout = (ent && ent.loadout) || 'invis';
                const obsCaps = mapId === 'meadow' ? 'TREE' : 'ROCK';

                btnAbility.classList.remove('used', 'on-cooldown', 'is-active-power');
                if (maxI <= 0) {
                    btnAbility.classList.add('hidden');
                } else {
                    btnAbility.classList.remove('hidden');
                    if (loadout === 'morph') {
                        if (ent && ent.isMorphed) {
                            const pctLeft = Math.max(0, Math.round((1 - (ent.morphMoveDist || 0) / (ent.morphMaxMoveDist || 5.5)) * 100));
                            btnAbility.textContent = `UN-MORPH (${pctLeft}%)`;
                            btnAbility.classList.add('is-active-power');
                        } else if (cd > 0 && leftI > 0) {
                            btnAbility.textContent = `MORPH CD (${Math.ceil(cd)}s)`;
                            btnAbility.classList.add('on-cooldown');
                        } else if (leftI > 0) {
                            const t = this.morphAimTarget;
                            if (t) {
                                btnAbility.textContent = `MORPH: ${t.label.toUpperCase()}`;
                            } else {
                                btnAbility.textContent = maxI > 1 ? `AIM PROP (${leftI}/${maxI})` : 'AIM AT PROP';
                            }
                        } else {
                            btnAbility.textContent = 'MORPH USED';
                            btnAbility.classList.add('used');
                        }
                    } else if (loadout === 'rocket') {
                        if (ent && ent.rocketTimer > 0) {
                            btnAbility.textContent = '🚀 LAUNCHING!';
                            btnAbility.classList.add('is-active-power');
                        } else if (cd > 0 && leftI > 0) {
                            btnAbility.textContent = `LAUNCH CD (${Math.ceil(cd)}s)`;
                            btnAbility.classList.add('on-cooldown');
                        } else if (leftI > 0) {
                            btnAbility.textContent = maxI > 1 ? `LAUNCH (${leftI}/${maxI})` : 'ROCKET LAUNCH';
                        } else {
                            btnAbility.textContent = 'LAUNCH USED';
                            btnAbility.classList.add('used');
                        }
                    } else if (loadout === 'litter') {
                        if (leftI <= 0) {
                            btnAbility.textContent = `NO ${obsCaps}S LEFT`;
                            btnAbility.classList.add('used');
                        } else if (cd > 0) {
                            btnAbility.textContent = `DROP CD (${Math.ceil(cd)}s) • ${leftI}`;
                            btnAbility.classList.add('on-cooldown');
                        } else {
                            btnAbility.textContent = `DROP ${obsCaps} (${leftI}/${maxI})`;
                        }
                    } else {
                        if (ent && ent.isInvisible) {
                            btnAbility.textContent = `INVISIBLE (${Math.ceil(ent.invisTimer)}s)`;
                            btnAbility.classList.add('is-active-power');
                        } else if (cd > 0 && leftI > 0) {
                            btnAbility.textContent = `INVIS CD (${Math.ceil(cd)}s)`;
                            btnAbility.classList.add('on-cooldown');
                        } else if (leftI > 0) {
                            btnAbility.textContent = maxI > 1 ? `INVISIBLE (${leftI}/${maxI})` : 'GO INVISIBLE (5s)';
                        } else {
                            btnAbility.textContent = 'INVIS USED';
                            btnAbility.classList.add('used');
                        }
                    }
                }
            }
            if (btnSprint) {
                btnSprint.textContent = 'SPRINT';
                btnSprint.classList.toggle('active-hold', !!this.touchSprint);
            }
            if (btnCrouch) {
                btnCrouch.textContent = 'CROUCH';
                btnCrouch.classList.remove('krator-grumble-active');
                btnCrouch.classList.toggle('active-hold', !!this.touchCrouchToggle);
            }
            const isGrabbed = !!(this.myEntity && this.myEntity.heldByKrator);
            if (isGrabbed) {
                if (btnAction) {
                    btnAction.textContent = 'WIGGLE!';
                    btnAction.classList.add('mob-btn-wiggle-urgent');
                }
                if (btnJump) {
                    btnJump.textContent = 'WIGGLE!';
                    btnJump.classList.add('mob-btn-wiggle-urgent');
                }
            } else {
                if (btnAction) {
                    btnAction.textContent = 'SQUEAK';
                    btnAction.classList.remove('mob-btn-wiggle-urgent');
                }
                if (btnJump) {
                    btnJump.textContent = 'JUMP';
                    btnJump.classList.remove('mob-btn-wiggle-urgent');
                }
            }
        }
    }

    getKratorHoldPosition(yaw, pitch = 0, kratorEnt = this.krator) {
        if (!kratorEnt) return new THREE.Vector3();
        const eyeH = kratorEnt.getEyeHeight();
        const forwardX = -Math.sin(yaw) * Math.cos(pitch);
        const forwardY = Math.sin(pitch);
        const forwardZ = -Math.cos(yaw) * Math.cos(pitch);
        const rightX = Math.cos(yaw);
        const rightZ = -Math.sin(yaw);
        return new THREE.Vector3(
            kratorEnt.position.x + forwardX * 2.85 + rightX * 1.15,
            kratorEnt.position.y + eyeH - 0.85 + forwardY * 2.1,
            kratorEnt.position.z + forwardZ * 2.85 + rightZ * 1.15
        );
    }

    handleKratorActionAuthority(aimYaw, aimPitch, peerId = null) {
        const actor = (peerId && this.entityMap.get(peerId)) || this.krator;
        if (!this.net.isHost || !actor || actor.role !== 'krator' || actor.isSleeping) return;
        actor.smashAnimTimer = 0.38;

        const dirX = -Math.sin(aimYaw) * Math.cos(aimPitch);
        const dirY = Math.sin(aimPitch);
        const dirZ = -Math.cos(aimYaw) * Math.cos(aimPitch);
        const holdPos = this.getKratorHoldPosition(aimYaw, aimPitch, actor);
        const actorName = actor.name || (actor.isKoloss ? 'Koloss' : 'Krator');
        const isMeadow = !!(this.map && this.map.mapId === 'meadow');

        // 1. If Krator/Koloss is already holding a Boulder/Tree or Fleshling -> THROW IT!
        if (actor.heldItem) {
            const held = actor.heldItem;
            actor.heldItem = null;

            if (held.type === 'boulder') {
                const b = this.map.boulders[held.id];
                if (b && b.alive) {
                    b.isHeld = false;
                    b.isThrown = true;
                    b.x = holdPos.x;
                    b.y = holdPos.y;
                    b.z = holdPos.z;
                    const throwSpeed = 38.0;
                    b.vx = dirX * throwSpeed;
                    b.vy = dirY * throwSpeed + (aimPitch > -0.25 ? 2.5 : 0);
                    b.vz = dirZ * throwSpeed;
                    this.sound.triggerVoiceBurst(0.62);
                    this.addFeedToast(`${actorName} hurled a ${b.isTree ? 'tree' : 'boulder'}!`);
                    return;
                }
            } else if (held.type === 'fleshling') {
                const f = this.entityMap.get(held.id);
                if (f && f.alive) {
                    f.heldByKrator = false;
                    f.isThrown = true;
                    f.thrownElapsed = 0;
                    f.throwGraceTimer = 0.45;
                    f.onGround = false;
                    f.position.copy(holdPos);
                    const throwSpeed = 32.0;
                    f.velocity.set(
                        dirX * throwSpeed,
                        dirY * throwSpeed + (aimPitch > -0.26 ? 2.0 : 0),
                        dirZ * throwSpeed
                    );
                    this.sound.triggerVoiceBurst(0.65);
                    this.sound.playFleshlingSqueak(f.position, this.camera.position, 0.9);
                    this.addFeedToast(`${actorName} threw ${f.name}!`);
                    return;
                }
            }
        }

        // 2. Not holding anything -> Search for nearby Fleshling or Boulder/Tree to PICK UP!
        const eyePos = new THREE.Vector3(
            actor.position.x,
            actor.position.y + actor.getEyeHeight(),
            actor.position.z
        );
        const lookVec = new THREE.Vector3(dirX, dirY, dirZ).normalize();

        let bestTarget = null;
        let bestScore = -Infinity;

        // Check living, visible, non-grace Fleshlings within grab reach (10.5m)
        for (let i = 0; i < this.fleshlings.length; i++) {
            const f = this.fleshlings[i];
            if (!f.alive || f.heldByKrator || f.isInvisible || f.throwGraceTimer > 0) continue;
            const dy = Math.abs(f.position.y - actor.position.y);
            if (dy > 7.0) continue;
            const dx = f.position.x - actor.position.x;
            const dz = f.position.z - actor.position.z;
            const horizDist = Math.hypot(dx, dz);
            if (horizDist > 10.5) continue;

            // In The Meadow, crouching inside a matching flower patch camouflages the Fleshling unless Krator is right on top of them!
            if (isMeadow && f.isCrouching && this.map.getFlowerPatchCover) {
                const cover = this.map.getFlowerPatchCover(f.position.x, f.position.z, f.hatColor, true);
                if (cover.inPatch) {
                    const maxGrabDist = cover.colorMatch ? 4.2 : 6.8;
                    if (horizDist > maxGrabDist) continue;
                }
            }

            const toF = new THREE.Vector3(
                f.position.x - eyePos.x,
                (f.position.y + 0.6) - eyePos.y,
                f.position.z - eyePos.z
            ).normalize();
            const dot = lookVec.dot(toF);
            if (dot < 0.2 && horizDist > 4.8) continue;

            const score = dot * 12.0 - horizDist * 0.65 + 2.5;
            if (score > bestScore) {
                bestScore = score;
                bestTarget = { type: 'fleshling', entity: f };
            }
        }

        // Check intact Boulders/Trees within grab reach (10.5m)
        for (let i = 0; i < this.map.boulders.length; i++) {
            const b = this.map.boulders[i];
            if (!b.alive || b.isHeld || b.isThrown) continue;
            const dy = Math.abs(b.y - actor.position.y);
            if (dy > 7.0) continue;
            const dx = b.x - actor.position.x;
            const dz = b.z - actor.position.z;
            const horizDist = Math.hypot(dx, dz);
            if (horizDist > 10.5) continue;

            const toB = new THREE.Vector3(
                b.x - eyePos.x,
                (b.y + b.radius * 0.7) - eyePos.y,
                b.z - eyePos.z
            ).normalize();
            const dot = lookVec.dot(toB);
            if (dot < 0.2 && horizDist > 4.8) continue;

            const score = dot * 12.0 - horizDist * 0.65;
            if (score > bestScore) {
                bestScore = score;
                bestTarget = { type: 'boulder', boulder: b };
            }
        }

        if (bestTarget) {
            if (bestTarget.type === 'fleshling') {
                const f = bestTarget.entity;
                if (f.isMorphed) {
                    f.isMorphed = false;
                    f.morphAnimTimer = 0.28;
                    f.morphAnimDir = -1;
                }
                actor.heldItem = { type: 'fleshling', id: f.id };
                f.heldByKrator = true;
                f.heldTimer = 5.5;
                f.isThrown = false;
                f.velocity.set(0, 0, 0);
                this.sound.playFleshlingSqueak(f.position, this.camera.position, 0.85);
                this.addFeedToast(`${actorName} grabbed ${f.name}! Click to throw before they wiggle free!`);
                return;
            } else if (bestTarget.type === 'boulder') {
                const b = bestTarget.boulder;
                actor.heldItem = { type: 'boulder', id: b.id };
                b.isHeld = true;
                b.isThrown = false;
                this.addFeedToast(`${actorName} ${b.isTree ? 'uprooted a tree' : 'picked up a boulder'}! Click to toss!`);
                return;
            }
        }

        // 3. Nothing within grab reach -> Roar burst (emits synced Krator ROAR ring, hidden from Krator himself!)
        this.sound.triggerVoiceBurst(0.68);
        this.handleRippleAuthority(
            { x: actor.position.x, y: actor.position.y, z: actor.position.z },
            0.78,
            actor.id,
            'ROAR',
            'krator'
        );
    }

    handleClientWiggleFreeAuthority(peerId) {
        if (!this.net.isHost) return;
        const holder = this.krators.find(k => k && k.heldItem && k.heldItem.type === 'fleshling' && k.heldItem.id === peerId);
        if (!holder) return;
        const f = this.entityMap.get(peerId);
        if (!f || !f.alive) return;
        if (f.isInvisible) {
            this.releaseHeldFleshlingAuthority(f, 'CLOAK_ESCAPE');
            return;
        }
        f.heldTimer = (typeof f.heldTimer === 'number' ? f.heldTimer : 5.5) - 0.55;
        if (f.heldTimer <= 0) {
            this.releaseHeldFleshlingAuthority(f, 'WIGGLE_FREE');
        }
    }

    releaseHeldFleshlingAuthority(f, reason = 'WIGGLE_FREE') {
        if (!this.net.isHost || !f) return;
        for (let i = 0; i < this.krators.length; i++) {
            const k = this.krators[i];
            if (k && k.heldItem && k.heldItem.type === 'fleshling' && k.heldItem.id === f.id) {
                k.heldItem = null;
            }
        }
        this.onFleshlingEscapedGripLocal(f.id, f.name, reason);
        this.net.broadcastToClients({
            type: 'FLESHLING_ESCAPED_GRIP',
            fleshlingId: f.id,
            name: f.name,
            reason
        });
    }

    onFleshlingEscapedGripLocal(fleshlingId, name, reason = 'WIGGLE_FREE') {
        const f = this.entityMap.get(fleshlingId);
        let holder = null;
        for (let i = 0; i < this.krators.length; i++) {
            const k = this.krators[i];
            if (k && k.heldItem && k.heldItem.type === 'fleshling' && k.heldItem.id === fleshlingId) {
                holder = k;
                k.heldItem = null;
            }
        }
        if (f && f.alive) {
            f.heldByKrator = false;
            f.heldTimer = 0;
            f.isThrown = false;
            f.throwGraceTimer = 1.25;
            f.onGround = false;
            const refK = holder || this.getNearestKrator(f.position) || this.krator;
            const kYaw = refK ? refK.yaw : 0;
            const pushX = -Math.sin(kYaw) * 8.5;
            const pushZ = -Math.cos(kYaw) * 8.5;
            f.velocity.set(pushX, 8.2, pushZ);
            this.sound.playFleshlingSqueak(f.position, this.camera.position, 0.7);
        }
        const labelName = name || (f ? f.name : 'Fleshling');
        const giantTitle = (this.map && this.map.mapId === 'koloss') ? 'Koloss' : 'Krator';
        if (reason === 'CLOAK_ESCAPE') {
            this.addFeedToast(`${labelName} cloaked invisible and slipped out of ${giantTitle}'s grip!`);
        } else {
            this.addFeedToast(`${labelName} wiggled free from ${giantTitle}'s grip!`);
        }
    }

    releaseHeldItemOnSleep(kratorEnt = this.krator) {
        if (!kratorEnt || !kratorEnt.heldItem) return;
        const held = kratorEnt.heldItem;
        kratorEnt.heldItem = null;
        if (held.type === 'boulder') {
            const b = this.map.boulders[held.id];
            if (b && b.alive) {
                b.isHeld = false;
                b.isThrown = true;
                b.vx = 0;
                b.vy = -2;
                b.vz = 0;
            }
        } else if (held.type === 'fleshling') {
            const f = this.entityMap.get(held.id);
            if (f && f.alive) {
                f.heldByKrator = false;
                f.isThrown = false;
                f.throwGraceTimer = 0.8;
                const gY = this.map.getGroundHeight(f.position.x, f.position.z, kratorEnt.position.y + 2, 4.0);
                if (gY > -999) f.position.y = gY;
                f.velocity.set(0, 0, 0);
            }
        }
    }

    updateKratorExhaustion(dt) {
        const list = (this.krators && this.krators.length > 0) ? this.krators : (this.krator ? [this.krator] : []);
        const isKolossMode = !!(this.map && this.map.mapId === 'koloss');
        let wokeIntroThisFrame = false;

        for (let i = 0; i < list.length; i++) {
            const k = list[i];
            if (!k) continue;

            if (!this.isLocalKratorController(k)) {
                // Smooth visual countdown between 25Hz snapshots without flipping isSleeping locally
                if (k.isSleeping) {
                    k.sleepTimer = Math.max(0.05, (k.sleepTimer || 0) - dt);
                }
                continue;
            }

            if (k.isSleeping) {
                k.sleepTimer -= dt;
                k.volume = 0;
                if (k.isIntroSleep) {
                    k.exhaustion = 0;
                } else {
                    const dur = k.sleepTotalDuration || 5.0;
                    k.exhaustion = Math.max(0, k.sleepTimer / dur);
                }
                if (k.sleepTimer <= 0) {
                    const wasIntro = !!k.isIntroSleep;
                    k.isSleeping = false;
                    k.isIntroSleep = false;
                    k.sleepTimer = 0;
                    k.exhaustion = 0;
                    if (wasIntro) {
                        wokeIntroThisFrame = true;
                    } else {
                        this.addFeedToast(`${k.name} woke up from their nap!`);
                    }
                }
                continue;
            }

            const r = k.rageBlend;
            if (r > 0.25) {
                // Exhaustion builds up more the more Krator/Koloss exerts!
                const rageIntensity = (r - 0.25) / 0.75;
                const buildRate = 0.032 + Math.pow(rageIntensity, 1.35) * 0.105;
                k.exhaustion = Math.min(1.0, k.exhaustion + buildRate * dt);
            } else {
                // Exhaustion goes down as Krator/Koloss calms down!
                const calmFactor = 1.0 - (r / 0.25);
                const coolRate = 0.085 + calmFactor * 0.115;
                k.exhaustion = Math.max(0.0, k.exhaustion - coolRate * dt);
            }

            if (k.exhaustion >= 1.0) {
                k.exhaustion = 1.0;
                k.isSleeping = true;
                k.isIntroSleep = false;
                k.sleepTotalDuration = 5.0;
                k.sleepTimer = 5.0;
                k.volume = 0;
                if (this.myEntity && this.myEntity === k) {
                    this.inputState.holdRage = false;
                    this.inputState.holdGrumble = false;
                    this.sound.scrollBaseVolume = 0;
                }
                this.releaseHeldItemOnSleep(k);
                this.addFeedToast(`${k.name} maxed out exhaustion and fell asleep for 5 seconds!`);
            }
        }

        if (wokeIntroThisFrame) {
            // Clear any noise ripples from the 30s scatter phase so Krator/Koloss doesn't hear/see them upon waking!
            this.ripples.clear();
            this.uiSoundPings = [];
            this.addFeedToast(isKolossMode ? 'THE KOLOSS HAVE AWOKEN! The Hunt Begins!' : 'KRATOR HAS AWOKEN! The Hunt Begins!');
        }
    }

    updateHeldAndThrownObjects(dt) {
        const list = (this.krators && this.krators.length > 0) ? this.krators : (this.krator ? [this.krator] : []);

        // 1. Update Held Boulder/Tree or Fleshling in each Krator/Koloss's Grip
        for (let i = 0; i < list.length; i++) {
            const k = list[i];
            if (!k || !k.heldItem) continue;
            const yaw = (this.myEntity === k) ? this.camYaw : k.yaw;
            const pitch = (this.myEntity === k) ? this.camPitch : (k.pitch || 0);
            const holdPos = this.getKratorHoldPosition(yaw, pitch, k);
            const held = k.heldItem;

            if (held.type === 'boulder') {
                const b = this.map.boulders[held.id];
                if (b && b.alive) {
                    b.isHeld = true;
                    b.isThrown = false;
                    b.x = holdPos.x;
                    b.y = holdPos.y;
                    b.z = holdPos.z;
                    if (b.mesh) {
                        b.mesh.position.set(b.x, b.y, b.z);
                        // Appear smaller in Krator's hand TO THIS KRATOR ONLY so it never blocks his vision;
                        // looks normal-sized everywhere else (Fleshlings, Spectators, Gloat cam, or when thrown)!
                        const isLocalKratorView = (this.myEntity && this.myEntity === k && !this.isSpectating && this.state === 'PLAYING');
                        if (b.baseScale) {
                            if (isLocalKratorView) {
                                b.mesh.scale.copy(b.baseScale).multiplyScalar(0.25);
                            } else {
                                b.mesh.scale.copy(b.baseScale);
                            }
                        }
                    }
                } else {
                    k.heldItem = null;
                }
            } else if (held.type === 'fleshling') {
                const f = this.entityMap.get(held.id);
                if (f && f.alive) {
                    f.heldByKrator = true;
                    f.isThrown = false;
                    f.position.copy(holdPos);
                    f.yaw = yaw + Math.PI;
                    f.root.visible = !f.isInvisible && !f.isLocalFirstPerson;
                    if (typeof f.heldTimer !== 'number' || f.heldTimer <= 0) {
                        f.heldTimer = 5.5;
                    }
                    f.heldTimer = Math.max(0, f.heldTimer - dt * (f.isAI ? 1.35 : 1.0));
                    if (this.net.isHost) {
                        if (f.isInvisible) {
                            this.releaseHeldFleshlingAuthority(f, 'CLOAK_ESCAPE');
                        } else if (f.heldTimer <= 0) {
                            this.releaseHeldFleshlingAuthority(f, 'WIGGLE_FREE');
                        }
                    }
                } else {
                    k.heldItem = null;
                }
            }
        }

        // Ensure any boulder/tree that is no longer held by ANY Krator/Koloss is restored to its normal baseScale
        for (let i = 0; i < this.map.boulders.length; i++) {
            const b = this.map.boulders[i];
            if (!b || !b.alive || !b.mesh || !b.baseScale) continue;
            const isCurrentlyHeld = list.some(k => k && k.heldItem && k.heldItem.type === 'boulder' && k.heldItem.id === b.id);
            if (!isCurrentlyHeld) {
                b.isHeld = false;
                if (!b.popTimer || b.popTimer <= 0) {
                    b.mesh.scale.copy(b.baseScale);
                }
            }
        }

        // 2. Update Thrown Boulders in Flight
        for (let i = 0; i < this.map.boulders.length; i++) {
            const b = this.map.boulders[i];
            if (!b.alive || !b.isThrown) continue;

            b.vy -= 26.0 * dt;
            b.x += b.vx * dt;
            b.y += b.vy * dt;
            b.z += b.vz * dt;
            if (b.mesh) {
                b.mesh.position.set(b.x, b.y, b.z);
                b.mesh.rotation.x += 6.0 * dt;
                b.mesh.rotation.z += 4.5 * dt;
            }

            if (!this.net.isHost) continue;

            // Host Authoritative Impact Checks for Thrown Boulder:
            // a) Check if thrown boulder hits a living Fleshling -> Squish them!
            for (let j = 0; j < this.fleshlings.length; j++) {
                const f = this.fleshlings[j];
                if (!f.alive) continue;
                const dx = f.position.x - b.x;
                const dy = (f.position.y + 0.6) - b.y;
                const dz = f.position.z - b.z;
                const hitR = b.radius + 1.25;
                if (dx * dx + dy * dy + dz * dz <= hitR * hitR) {
                    this.handleFleshlingCrushedAuthority(f, 'BOULDER_SQUISH');
                    this.handleBoulderDestroyAuthority(b.id);
                    break;
                }
            }
            if (!b.alive) continue;

            // b) Check if thrown boulder hits another intact boulder -> Both break!
            for (let j = 0; j < this.map.boulders.length; j++) {
                const other = this.map.boulders[j];
                if (!other.alive || other.id === b.id || other.isHeld) continue;
                const dx = other.x - b.x;
                const dy = (other.y + other.radius * 0.7) - b.y;
                const dz = other.z - b.z;
                const hitR = b.radius + other.radius + 0.35;
                if (dx * dx + dy * dy + dz * dz <= hitR * hitR) {
                    this.handleBoulderDestroyAuthority(other.id);
                    this.handleBoulderDestroyAuthority(b.id);
                    break;
                }
            }
            if (!b.alive) continue;

            // c) Check if thrown boulder hits a wallBox
            for (let j = 0; j < this.map.wallBoxes.length; j++) {
                const wb = this.map.wallBoxes[j];
                if (b.y + b.radius * 0.6 <= wb.minY || b.y - b.radius * 0.6 >= wb.maxY) continue;
                const { x: cx, z: cz } = this.map.closestPointOnSolid(wb, b.x, b.z, b.y - b.radius * 0.6, b.y + b.radius * 0.6, {});
                if (wb.slope && b.y - b.radius * 0.6 >= this.map.solidTopAt(wb, cz)) continue;
                const dx = b.x - cx;
                const dz = b.z - cz;
                if (dx * dx + dz * dz <= (b.radius * 0.75) * (b.radius * 0.75)) {
                    this.handleBoulderDestroyAuthority(b.id);
                    break;
                }
            }
            if (!b.alive) continue;

            // d) Check if thrown boulder hits the ground or falls into the void -> Breaks on impact!
            const gY = this.map.getGroundHeight(b.x, b.z, b.y + 2.2, 4.2);
            if ((gY > -999 && b.y - b.radius * 0.55 <= gY && b.vy <= 0) || b.y < -35) {
                if (gY > -999) b.y = gY;
                this.handleBoulderDestroyAuthority(b.id);
            }
        }
    }

    emitLocalRipple(intensity, label = 'NOISE', sourceRole = null) {
        if (!this.myEntity || !this.myEntity.alive) return;
        const pos = {
            x: this.myEntity.position.x,
            y: this.myEntity.position.y,
            z: this.myEntity.position.z
        };
        const role = sourceRole || this.myEntity.role || 'fleshling';
        if (this.net.isHost) {
            this.handleRippleAuthority(pos, intensity, this.myEntity.id, label, role);
        } else {
            this.net.sendToHost({
                type: 'CLIENT_RIPPLE',
                pos,
                intensity,
                label,
                sourceRole: role
            });
        }
    }

    emitLocalFleshlingRipple(intensity, label = 'NOISE') {
        this.emitLocalRipple(intensity, label, 'fleshling');
    }

    /* ========================================================================
       AUTHORITATIVE WORLD EVENTS & MULTIPLAYER SYNC
       ======================================================================== */
    handleBoulderDestroyAuthority(boulderId, destroyerId = null) {
        if (!this.net.isHost) return;
        const b = this.map.boulders[boulderId];
        if (!b || !b.alive) return;
        const bx = b.x, by = b.y, bz = b.z;
        this.onBoulderDestroyedLocal(boulderId, destroyerId);
        this.net.broadcastToClients({
            type: 'BOULDER_DESTROY',
            boulderId,
            destroyerId
        });
        const srcId = destroyerId || (this.krator && this.krator.id) || '';
        this.handleRippleAuthority({ x: bx, y: by, z: bz }, 0.72, srcId, 'SMASH', 'krator');
    }

    onBoulderDestroyedLocal(boulderId, destroyerId = null) {
        const b = this.map.boulders[boulderId];
        if (!b || !b.alive) return;
        const pos = new THREE.Vector3(b.x, b.y, b.z);
        if (this.map.destroyBoulder(boulderId)) {
            this.bouldersShatteredCount++;
            // Smashing a boulder/tree increases that Krator/Koloss's exhaustion by 5% (applied only on its authoritative controller)
            const destroyer = destroyerId ? this.entityMap.get(destroyerId) : this.getNearestKrator(pos, true);
            if (destroyer && destroyer.role === 'krator' && !destroyer.isSleeping && this.isLocalKratorController(destroyer)) {
                destroyer.exhaustion = Math.min(1.0, (destroyer.exhaustion || 0) + 0.05);
            }
            this.sound.playBoulderSmash(pos, this.camera.position);
            const dist = pos.distanceTo(this.camera.position);
            if (dist < 28) {
                this.cameraShake = Math.max(this.cameraShake, (1 - dist / 28) * 0.45);
            }
        }
    }

    handleRippleAuthority(pos, intensity, sourceId, label = 'NOISE', sourceRole = null) {
        if (!this.net.isHost) return;
        const srcEnt = sourceId ? this.entityMap.get(sourceId) : null;
        const role = sourceRole || (srcEnt ? srcEnt.role : 'fleshling');
        // While all Krators/Koloss are sleeping, they hear/detect no noise rings from Fleshlings
        if (role !== 'krator' && this.areAllKratorsSleeping()) return;
        this.onSoundRippleLocal(pos, intensity, sourceId, label, role);
        this.net.broadcastToClients({
            type: 'SOUND_RIPPLE',
            pos,
            intensity,
            sourceId,
            label,
            sourceRole: role
        });
    }

    onSoundRippleLocal(pos, intensity, sourceId, label = 'NOISE', sourceRole = null) {
        const srcEnt = sourceId ? this.entityMap.get(sourceId) : null;
        const role = sourceRole || (srcEnt ? srcEnt.role : 'fleshling');
        const vPos = new THREE.Vector3(pos.x, pos.y, pos.z);
        if (label === 'SQUEAK' && sourceId && sourceId !== this.net.myId) {
            this.sound.playFleshlingSqueak(vPos, this.camera.position, intensity);
        }

        // Always register the 3D ripple in SoundRippleManager (visibility per-viewer & self-Krator hiding are enforced in update())
        this.ripples.spawnRipple(vPos, intensity, sourceId || '', label, role);

        // Hide Krator's own noise rings from himself (and hide all rings while local Krator is asleep & deafened)
        const isLocalKrator = !!(this.myEntity && this.myEntity.role === 'krator');
        if (isLocalKrator && (this.myEntity.isSleeping || (sourceId && sourceId === this.myEntity.id))) {
            return;
        }

        // Smoothly refresh live TREMOR pings per entity instead of stacking duplicate markers
        if (label === 'TREMOR' && sourceId) {
            for (let i = 0; i < this.uiSoundPings.length; i++) {
                const existing = this.uiSoundPings[i];
                if (existing.label === 'TREMOR' && existing.sourceId === sourceId) {
                    existing.origin.copy(vPos);
                    existing.age = 0;
                    existing.maxAge = 0.72;
                    return;
                }
            }
        }

        // Universal 2D world/directional sound ring marker (seen by Krator, Fleshlings, and Spectators!)
        this.uiSoundPings.push({
            origin: vPos,
            intensity,
            sourceId: sourceId || '',
            sourceRole: role,
            label: label || 'NOISE',
            age: 0,
            maxAge: (label === 'TREMOR' && role !== 'krator') ? 0.72 : (1.5 + intensity * 0.8)
        });
    }

    handleFleshlingCrushedAuthority(fleshling, deathType = 'CRUSHED') {
        if (!this.net.isHost || !fleshling || !fleshling.alive) return;
        const x = fleshling.position.x;
        const y = fleshling.position.y;
        const z = fleshling.position.z;
        this.onFleshlingCrushedLocal(fleshling.id, fleshling.name, deathType, x, y, z);
        this.net.broadcastToClients({
            type: 'FLESHLING_CRUSHED',
            fleshlingId: fleshling.id,
            name: fleshling.name,
            deathType,
            x,
            y,
            z
        });
    }

    onFleshlingCrushedLocal(fleshlingId, name, deathType = 'CRUSHED', x = null, y = null, z = null) {
        const f = this.entityMap.get(fleshlingId);
        if (!f || !f.alive) return;

        // If any Krator/Koloss was holding this fleshling, clear their heldItem
        for (let i = 0; i < this.krators.length; i++) {
            const k = this.krators[i];
            if (k && k.heldItem && k.heldItem.type === 'fleshling' && k.heldItem.id === fleshlingId) {
                k.heldItem = null;
            }
        }

        f.alive = false;
        f.volume = 0;
        f.heldByKrator = false;
        f.isThrown = false;
        f.isInvisible = false;
        f.invisTimer = 0;
        f.deathType = deathType || 'CRUSHED';

        if (x !== null && y !== null && z !== null) {
            f.position.set(x, y, z);
        }

        const isKolossMode = !!(this.map && this.map.mapId === 'koloss');
        const isMeadowMode = !!(this.map && this.map.mapId === 'meadow');
        const killerLabel = isKolossMode ? 'A Koloss' : 'Krator';

        if (f.deathType === 'VOID_DOOM') {
            f.root.visible = false;
            this.sound.playFleshlingSqueak(f.position, this.camera.position, 0.95);
            this.addFeedToast(`${name || f.name} fell to their doom in the eternal void!`);
        } else {
            // Snap squished body onto the ground surface and leave a spot on the ground!
            const floorY = this.map.getGroundHeight(f.position.x, f.position.z, f.position.y + 3.0, 4.5);
            if (floorY > -900) {
                f.position.y = floorY;
            }
            f.root.visible = true;
            this.map.spawnKillSpot(f.position.x, f.position.y, f.position.z, f.hatColor);
            this.sound.playFleshlingCrush(f.position, this.camera.position);

            if (f.deathType === 'BOULDER_SQUISH') {
                this.addFeedToast(`${killerLabel} squished ${name || f.name} with a thrown ${isMeadowMode ? 'tree' : 'boulder'}!`);
            } else if (f.deathType === 'THROW_SPLAT') {
                this.addFeedToast(`${name || f.name} splatted on the ground after being thrown!`);
            } else {
                this.addFeedToast(`${killerLabel} squished ${name || f.name}!`);
            }
            this.onSoundRippleLocal(
                { x: f.position.x, y: f.position.y, z: f.position.z },
                0.9,
                fleshlingId,
                'SQUISHED',
                'fleshling'
            );
        }

        // If local player was killed, enter Spectator Free-Cam (while leaving their squished body visible!)
        if (this.myEntity && this.myEntity.id === fleshlingId) {
            f.isLocalFirstPerson = false;
            this.spectatorPos.copy(this.camera.position).add(new THREE.Vector3(0, 4, 0));
            this.spectatorVel.set(0, 0, 0);
            this.enterSpectatorMode('CRUSHED');
        }
    }

    addFeedToast(text) {
        const feed = document.getElementById('event-feed');
        if (!feed) return;
        const maxItems = this.isMobileTouch ? 3 : 6;
        while (feed.children.length >= maxItems) {
            feed.removeChild(feed.firstChild);
        }
        const item = document.createElement('div');
        item.className = 'feed-item';
        item.textContent = text;
        feed.appendChild(item);
        setTimeout(() => {
            if (item.parentNode) item.parentNode.removeChild(item);
        }, 4200);
    }

    /* ========================================================================
       PHYSICS & ENTITY MOVEMENT STEP
       ======================================================================== */
    stepEntityPhysics(entity, moveX, moveZ, jump, dt) {
        if (entity.role === 'krator' && entity.isSleeping) {
            moveX = 0;
            moveZ = 0;
            jump = false;
        }

        if (entity.role === 'fleshling') {
            if (entity.heldByKrator) {
                return;
            }
        }

        if (entity.role === 'fleshling' && entity.isThrown) {
            // Flying through the air after being thrown by Krator/Koloss!
            const drag = Math.max(0, 1.0 - 0.25 * dt);
            entity.velocity.x = entity.velocity.x * drag + moveX * 2.0 * dt;
            entity.velocity.z = entity.velocity.z * drag + moveZ * 2.0 * dt;
        } else if (entity.role === 'fleshling' && entity.rocketTimer > 0) {
            // Launchling sustained aim-steered rocket acceleration!
            // Accelerates continuously in the direction the player is currently looking so they go faster, farther, and can curve mid-air!
            const pitch = entity.pitch || 0;
            const cosP = Math.cos(pitch);
            const lx = -Math.sin(entity.yaw) * cosP;
            const ly = Math.max(0.06, Math.sin(pitch));
            const lz = -Math.cos(entity.yaw) * cosP;
            const invL = 1 / Math.max(0.001, Math.hypot(lx, ly, lz));
            const dirX = lx * invL;
            const dirY = ly * invL;
            const dirZ = lz * invL;
            entity.rocketDir.set(dirX, dirY, dirZ);

            if (entity.rocketTimer > 0.18) {
                const accel = 38.0;
                // Add continuous forward acceleration in current look direction
                entity.velocity.x += dirX * accel * dt;
                entity.velocity.y += (dirY * accel + 3.5) * dt;
                entity.velocity.z += dirZ * accel * dt;

                // Smoothly redirect part of current momentum toward live look direction so turning camera steers flight path!
                const curSpeed = Math.hypot(entity.velocity.x, entity.velocity.y, entity.velocity.z);
                const maxSpeed = 46.0;
                const clampedSpeed = Math.min(maxSpeed, curSpeed);
                const steerBlend = Math.min(1, dt * 4.2);
                const desiredVx = dirX * clampedSpeed;
                const desiredVy = dirY * clampedSpeed;
                const desiredVz = dirZ * clampedSpeed;
                entity.velocity.x += (desiredVx - entity.velocity.x) * steerBlend;
                entity.velocity.y += (desiredVy - entity.velocity.y) * steerBlend * 0.65;
                entity.velocity.z += (desiredVz - entity.velocity.z) * steerBlend;

                // Final speed clamp so velocity builds smoothly without wall tunneling
                const newSpeed = Math.hypot(entity.velocity.x, entity.velocity.y, entity.velocity.z);
                if (newSpeed > maxSpeed) {
                    const s = maxSpeed / newSpeed;
                    entity.velocity.multiplyScalar(s);
                }
            } else {
                const drag = Math.max(0, 1.0 - 0.38 * dt);
                entity.velocity.x = entity.velocity.x * drag + moveX * 5.0 * dt;
                entity.velocity.z = entity.velocity.z * drag + moveZ * 5.0 * dt;
            }
        } else {
            const speed = entity.getMoveSpeed();
            entity.velocity.x = moveX * speed;
            entity.velocity.z = moveZ * speed;

            if (jump && entity.onGround) {
                entity.velocity.y = entity.role === 'krator' ? 13.8 : 11.4;
                entity.onGround = false;
                // Fleshlings emit JUMP noise rings; Krator/Koloss emits STOMP rings (hidden from himself!)
                if (entity.role === 'fleshling') {
                    if (entity === this.myEntity) {
                        this.emitLocalRipple(0.45, 'JUMP', 'fleshling');
                    } else if (this.net.isHost && entity.isAI && !this.areAllKratorsSleeping()) {
                        this.handleRippleAuthority(
                            { x: entity.position.x, y: entity.position.y, z: entity.position.z },
                            0.45,
                            entity.id,
                            'JUMP',
                            'fleshling'
                        );
                    }
                } else if (entity.role === 'krator' && !entity.isSleeping) {
                    if (entity === this.myEntity) {
                        this.emitLocalRipple(0.62, 'STOMP', 'krator');
                    } else if (this.net.isHost && entity.isAI) {
                        this.handleRippleAuthority(
                            { x: entity.position.x, y: entity.position.y, z: entity.position.z },
                            0.62,
                            entity.id,
                            'STOMP',
                            'krator'
                        );
                    }
                }
            }
        }

        // Apply gravity (lighter during active rocket acceleration for soaring curved arc)
        const grav = (entity.role === 'fleshling' && entity.rocketTimer > 0.18) ? 10.5 : 28.0;
        entity.velocity.y -= grav * dt;
        const preImpactVy = entity.velocity.y;

        const radius = entity.role === 'krator' ? 1.75 : 0.48;
        const height = entity.role === 'krator' ? 6.5 : (entity.isCrouching ? 0.65 : 1.15);
        const canBreakBoulders = entity.role === 'krator' && entity.rageBlend >= 0.35 && !entity.isSleeping;

        // Advance horizontal position. Very fast moves (rocket launches, throws) are split into short
        // steps so nobody can skip through a wall between two frames; normal walking is a single step.
        const travel = Math.hypot(entity.velocity.x, entity.velocity.z) * dt;
        const moveSteps = Math.max(1, Math.min(8, Math.ceil(travel / 0.4)));
        for (let ms = 0; ms < moveSteps; ms++) {
            entity.position.x += entity.velocity.x * dt / moveSteps;
            entity.position.z += entity.velocity.z * dt / moveSteps;
            this.map.resolveHorizontalCollisions(
                entity.position,
                radius,
                entity.position.y,
                entity.position.y + height,
                canBreakBoulders,
                (boulderId) => {
                    if (this.net.isHost) {
                        this.handleBoulderDestroyAuthority(boulderId, entity.id);
                    } else if (entity === this.myEntity) {
                        this.net.sendToHost({ type: 'CLIENT_BOULDER_HIT', boulderId });
                    }
                }
            );
        }

        // Advance vertical position & check overhead ceiling collision first
        const prevFootY = entity.position.y;
        entity.position.y += entity.velocity.y * dt;

        if (entity.velocity.y > 0) {
            const ceilY = this.map.getCeilingHeight(entity.position.x, entity.position.z, prevFootY, radius * 0.8);
            if (entity.position.y + height > ceilY) {
                entity.position.y = Math.max(prevFootY - 0.05, ceilY - height);
                entity.velocity.y = 0;
            }
        }

        // Use 1.8m step-up tolerance while walking on ground/ramps, and 0.65m when airborne so jumping under an overhang never teleports onto its roof!
        // When falling (velocity.y <= 0), query ground from max(prevFootY, position.y) so fast falls NEVER tunnel through elevated decks!
        const stepUpTol = entity.onGround ? 1.8 : 0.65;
        const groundQueryY = entity.velocity.y <= 0 ? Math.max(prevFootY, entity.position.y) : entity.position.y;
        const groundY = Math.max(
            this.map.getGroundHeight(entity.position.x, entity.position.z, groundQueryY, stepUpTol),
            this.map.getSolidTopHeight(entity.position.x, entity.position.z, groundQueryY)
        );

        if (groundY > -999 && entity.position.y <= groundY && (entity.velocity.y <= 0 || entity.onGround || (groundY - entity.position.y) <= 0.65)) {
            const wasThrown = entity.role === 'fleshling' && entity.isThrown;
            entity.position.y = groundY;
            entity.velocity.y = 0;
            entity.onGround = true;

            if (wasThrown) {
                entity.isThrown = false;
                entity.velocity.set(0, 0, 0);
                const impactForceVy = -preImpactVy;
                // If thrown downward into the ground or thrown up high so they fall fast -> Splat & Die!
                // If thrown at a flatter sideways angle and landing on the map -> Survive!
                if (impactForceVy >= 20.5) {
                    if (this.net.isHost) {
                        this.handleFleshlingCrushedAuthority(entity, 'THROW_SPLAT');
                    }
                } else if (entity === this.myEntity) {
                    const giantLabel = (this.map && this.map.mapId === 'koloss') ? 'the Koloss' : 'Krator';
                    this.addFeedToast(`You survived ${giantLabel}'s throw! Run and hide!`);
                }
            }
        } else if (groundY > -999 && entity.onGround && !entity.isThrown && entity.velocity.y <= 0 && (entity.position.y - groundY) < 1.35) {
            // Smooth downhill ramp adhesion so walking down the tunnel ramp or switchback doesn't hop
            entity.position.y = groundY;
            entity.velocity.y = 0;
        } else {
            entity.onGround = false;
        }

        // Check if entity fell off the side of the map into the eternal void
        if (entity.position.y < -28) {
            if (entity.role === 'fleshling') {
                // Fleshlings thrown or falling off the map fall to their doom and die!
                if (this.net.isHost && entity.alive) {
                    this.handleFleshlingCrushedAuthority(entity, 'VOID_DOOM');
                }
            } else {
                // Krator/Koloss safety recovery back onto the map
                const mapId = (this.map && this.map.mapId) || 'realm';
                if (mapId === 'koloss') {
                    entity.position.set(0, 4, 0);
                } else if (mapId === 'meadow') {
                    entity.position.set(0, 2, -45);
                } else {
                    entity.position.set(0, 2, 54);
                }
                entity.velocity.set(0, 0, 0);
            }
        }
    }

    updateLiveAudioAndSpeakingUI(dt, vol) {
        const active = !!(this.sound && this.sound.micEnabled);
        const gatedPct = Math.round(vol * 100) + '%';
        const rawRms = this.sound ? (this.sound.rawUngatedMicRms || 0) : 0;
        const gain = this.sound ? (this.sound.micGain || 2.0) : 2.0;
        const rawPct = active ? (Math.min(100, Math.round(rawRms * gain * 3.2 * 100)) + '%') : '0%';
        const isLocalSpeaking = active && (this.sound.rawMicLevel > 0.02 || vol > 0.04);
        const isBelowGate = active && !isLocalSpeaking && rawRms > 0.0035;

        let statusText = 'MIC OFF';
        let statusClass = 'mic-status-text';
        if (active) {
            if (isLocalSpeaking) {
                statusText = '🔊 SPEAKING!';
                statusClass = 'mic-status-text status-speaking';
            } else if (isBelowGate) {
                statusText = 'BELOW GATE';
                statusClass = 'mic-status-text status-gated';
            } else {
                statusText = 'MIC READY';
                statusClass = 'mic-status-text';
            }
        }

        if (this.state === 'MENU') {
            const menuMicFill = document.getElementById('menu-mic-fill');
            if (menuMicFill) menuMicFill.style.width = gatedPct;
            const menuRawFill = document.getElementById('menu-mic-raw-fill');
            if (menuRawFill) menuRawFill.style.width = rawPct;
            const menuStatus = document.getElementById('menu-mic-status-badge');
            if (menuStatus) {
                menuStatus.textContent = statusText;
                menuStatus.className = statusClass;
            }
        } else if (this.state === 'LOBBY') {
            const lobbyMicFill = document.getElementById('lobby-mic-fill');
            if (lobbyMicFill) lobbyMicFill.style.width = gatedPct;
            const lobbyRawFill = document.getElementById('lobby-mic-raw-fill');
            if (lobbyRawFill) lobbyRawFill.style.width = rawPct;
            const lobbyStatus = document.getElementById('lobby-mic-status-badge');
            if (lobbyStatus) {
                lobbyStatus.textContent = statusText;
                lobbyStatus.className = statusClass;
            }
        } else if (this.state === 'PLAYING' || this.state === 'GLOAT') {
            const mobMicBtn = document.getElementById('mob-btn-mic');
            if (mobMicBtn && this.isMobileTouch) {
                mobMicBtn.classList.toggle('mic-on', active);
                mobMicBtn.classList.toggle('mic-speaking', active && isLocalSpeaking);
                const nextTxt = !active ? '🔇 MIC' : (isLocalSpeaking ? '🎙️ LIVE' : '🎤 MIC');
                if (mobMicBtn.textContent !== nextTxt) mobMicBtn.textContent = nextTxt;
            }
        }

        // Update live speaker icons next to player names in Lobby, Round Over, HUD & Gloat screens (~15Hz)
        this.speakerUiAccum = (this.speakerUiAccum || 0) + dt;
        if (this.speakerUiAccum >= 0.065) {
            this.speakerUiAccum = 0;
            const lobbyPlayers = (this.net && this.net.lobbyState && this.net.lobbyState.players) || [];
            if (this.state === 'LOBBY' || this.state === 'ROUND_OVER') {
                const badges = document.querySelectorAll('[data-player-speaker]');
                badges.forEach(badge => {
                    const pid = badge.getAttribute('data-player-speaker');
                    if (!pid) return;
                    let hasMic = false;
                    let speaking = false;
                    if (pid === this.net.myId) {
                        hasMic = active;
                        speaking = isLocalSpeaking;
                    } else {
                        const pRec = lobbyPlayers.find(p => p.id === pid);
                        hasMic = pRec ? !!pRec.micEnabled : (badge.getAttribute('data-has-mic') === '1');
                        speaking = hasMic && !!((pRec && pRec.isSpeaking) || (this.sound && this.sound.isPeerSpeaking(pid)));
                    }
                    const targetClass = speaking ? 'speaker-badge is-speaking' : (hasMic ? 'speaker-badge mic-ready' : 'speaker-badge');
                    const targetText = speaking ? '🔊 TALK' : (hasMic ? '🎤 Ready' : '🔇 Off');
                    if (badge.className !== targetClass) badge.className = targetClass;
                    if (badge.textContent !== targetText) badge.textContent = targetText;
                });
            } else if (this.state === 'PLAYING' || this.state === 'GLOAT') {
                const hudSpkEl = document.getElementById('hud-speaking-list');
                const gloatSpkEl = document.getElementById('gloat-speaking-list');
                const localIsDeadOrSpectator = !!(this.isSpectating || !this.myEntity || !this.myEntity.alive);
                const pills = [];
                lobbyPlayers.forEach(p => {
                    let speaking = false;
                    if (p.id === this.net.myId) {
                        speaking = isLocalSpeaking;
                    } else {
                        speaking = !!p.micEnabled && !!(p.isSpeaking || (this.sound && this.sound.isPeerSpeaking(p.id)));
                    }
                    if (!speaking) return;

                    const ent = this.entityMap ? this.entityMap.get(p.id) : null;
                    const isDeadOrSpec = !ent || !ent.alive;
                    // During active PLAYING, living players cannot hear dead/spectating players
                    if (this.state === 'PLAYING' && !localIsDeadOrSpectator && isDeadOrSpec) return;

                    const giantTag = (this.map && this.map.mapId === 'koloss') ? 'KOLOSS' : 'KRATOR';
                    const roleTag = isDeadOrSpec ? 'SPECTATOR' : (ent.role === 'krator' ? giantTag : 'FLESHLING');
                    const pillClass = isDeadOrSpec ? 'hud-speaking-pill spectator-voice' : 'hud-speaking-pill';
                    pills.push(`<div class="${pillClass}">🔊 ${this.escapeHtml(p.name)} <span style="opacity:0.75;font-size:0.65rem;">(${roleTag})</span></div>`);
                });
                const html = pills.join('');
                if (this.state === 'PLAYING' && hudSpkEl && hudSpkEl.innerHTML !== html) {
                    hudSpkEl.innerHTML = html;
                }
                if (this.state === 'GLOAT' && gloatSpkEl && gloatSpkEl.innerHTML !== html) {
                    gloatSpkEl.innerHTML = html;
                }
            }
        }
    }

    /* ========================================================================
       MAIN GAMEPLAY UPDATE LOOP
       ======================================================================== */
    animate(now) {
        requestAnimationFrame((t) => this.animate(t));
        const dt = Math.min(0.05, (now - this.lastTime) / 1000);
        this.lastTime = now;
        const elapsed = now * 0.001;

        // 1. Update Microphone, Effective Voice Volume & Live Speaking Indicators
        const vol = this.sound.updateVolume(dt, this.inputState);
        this.updateLiveAudioAndSpeakingUI(dt, vol);

        // If in Menu, Lobby, or Round Over Stat Screen, keep full non-spatial voice & throttle background orbit render to ~24 FPS
        if (this.state !== 'PLAYING' && this.state !== 'GLOAT') {
            this.sound.setKratorSleepDeafened(false);
            this.sound.updateKratorSnore(dt, false);
            this.sound.updateNonSpatialVoice();

            this.menuRenderAccum = (this.menuRenderAccum || 0) + dt;
            if (this.menuRenderAccum < 0.041) {
                return;
            }
            const stepDt = this.menuRenderAccum;
            this.menuRenderAccum = 0;

            this.map.update(stepDt, elapsed);
            const angle = elapsed * 0.11;
            this.camera.position.set(
                Math.cos(angle) * 98,
                46 + Math.sin(elapsed * 0.25) * 14,
                -10 + Math.sin(angle) * 98
            );
            this.camera.lookAt(0, 22, -10);
            this.renderer.render(this.scene, this.camera);
            return;
        }

        // 2. Update Map Ambient Animations & Shatter Particles
        this.map.update(dt, elapsed);

        // ====================================================================
        // IN-GAME PLAYING OR GLOAT LOOP
        // ====================================================================
        // Authoritatively update exhaustion & sleep timers for every locally-controlled Krator/Koloss
        // (and smooth visual sleep countdowns for remote ones without flipping isSleeping locally).
        this.updateKratorExhaustion(dt);

        // Deafen Krator/Koloss player whenever their giant is asleep (both 30s opening sleep & 5s exhaustion sleep)
        const isKratorPlayerAsleep = !!(
            this.myEntity &&
            this.myEntity.role === 'krator' &&
            this.myEntity.isSleeping
        );
        this.sound.setKratorSleepDeafened(isKratorPlayerAsleep);
        if (isKratorPlayerAsleep) {
            // Clear local 2D directional pings so sleeping giant sees/hears nothing (3D rings are hidden via clarity = 0)
            this.uiSoundPings.length = 0;
        }

        // Play snoring globally whenever any Krator/Koloss is asleep!
        const anyGiantSleeping = this.krators.length > 0
            ? this.krators.some(k => k && k.isSleeping)
            : !!(this.krator && this.krator.isSleeping);
        this.sound.updateKratorSnore(
            dt,
            !!(this.state === 'PLAYING' && anyGiantSleeping)
        );

        // Update Krator's 3-second Tremor Sense ability (pings all living Fleshlings!)
        this.updateKratorTremorSense(dt);

        this.updateLocalPlayer(dt, vol);

        // Update 3D audio listener before computing peer voice proximity distances
        this.sound.updateListener(this.camera);

        if (this.net.isHost) {
            this.updateHostAuthority(dt);
        } else {
            this.sendClientStateToHost(dt);
        }

        // Smoothly interpolate all remote entities between 25Hz network snapshots at full monitor refresh rate!
        this.interpolateRemoteEntities(dt);

        this.updateHeldAndThrownObjects(dt);

        // Update all entity animations, grace timers, loadout cooldowns, morph VFX & rocket trails
        const curMapId = (this.map && this.map.mapId) || 'realm';
        this.entityMap.forEach(entity => {
            if (entity.role === 'fleshling') {
                // Always tick down throw/wiggle-free invulnerability grace timer for EVERY Fleshling (Host, Client, AI)
                // so remote human Fleshlings who wiggle free or survive a throw ALWAYS become killable again!
                if (entity.throwGraceTimer > 0) {
                    entity.throwGraceTimer = Math.max(0, entity.throwGraceTimer - dt);
                }
                if (entity.abilityCooldown > 0) {
                    entity.abilityCooldown = Math.max(0, entity.abilityCooldown - dt);
                }
                if (entity.isThrown) {
                    entity.thrownElapsed = (entity.thrownElapsed || 0) + dt;
                    if (entity.thrownElapsed > 5.5) {
                        entity.isThrown = false;
                        entity.thrownElapsed = 0;
                    }
                } else {
                    entity.thrownElapsed = 0;
                }
                if (entity.isInvisible && !entity._wasInvisible) {
                    this.map.spawnSmokePuff(entity.position, entity.hatColor);
                    this.sound.playInvisibilityPoof(entity.position, this.camera.position);
                }
                entity._wasInvisible = !!entity.isInvisible;

                // Morphling transition VFX & animation (for remote players & authoritative grab-reverts!)
                entity.morphMapId = curMapId;
                if (!!entity.isMorphed !== !!entity._wasMorphed) {
                    entity.morphAnimTimer = 0.34;
                    entity.morphAnimDir = entity.isMorphed ? 1 : -1;
                    this.map.spawnMorphBurst(entity.position, entity.hatColor || '#a78bfa', !!entity.isMorphed);
                    this.sound.playMorphTransform(entity.position, this.camera.position, !!entity.isMorphed);
                    entity._wasMorphed = !!entity.isMorphed;
                }

                // Escapeling rocket countdown, ignition VFX/SFX & continuous exhaust trail
                const isRocketNow = (entity.rocketTimer || 0) > 0;
                if (isRocketNow && !entity._wasRocket) {
                    this.map.spawnRocketBurst(entity.position);
                    this.sound.playRocketLaunch(entity.position, this.camera.position);
                }
                entity._wasRocket = isRocketNow;
                if (isRocketNow) {
                    entity.rocketTrailAccum = (entity.rocketTrailAccum || 0) + dt;
                    if (entity.rocketTrailAccum >= 0.035) {
                        entity.rocketTrailAccum = 0;
                        this.map.spawnRocketTrail(entity.position);
                    }
                    if (entity === this.myEntity || (this.net.isHost && entity.isAI)) {
                        entity.rocketTimer = Math.max(0, entity.rocketTimer - dt);
                    }
                }
            }
            if (entity.role === 'fleshling' && entity.isInvisible) {
                if (entity === this.myEntity || (this.net.isHost && entity.isAI)) {
                    entity.invisTimer = Math.max(0, (entity.invisTimer || 0) - dt);
                    if (entity.invisTimer <= 0) {
                        entity.isInvisible = false;
                        entity.invisTimer = 0;
                        // 5-second cooldown starts from when invisibility wears off!
                        entity.abilityCooldown = 5.0;
                        if (entity === this.myEntity) {
                            const hasMore = (entity.invisUsesLeft || 0) > 0;
                            this.addFeedToast(hasMore
                                ? 'Invisibility wore off! 5s cooldown before next use.'
                                : 'Your 5s invisibility wore off! You are visible again!');
                            this.updateMobileControlsUI();
                        }
                    }
                }
            }
            const vx = entity.velocity ? entity.velocity.x : 0;
            const vz = entity.velocity ? entity.velocity.z : 0;
            const hSpeed = Math.hypot(vx, vz);
            entity.updateAnimation(dt, hSpeed, this.sound, this.camera.position);
        });

        // Update voice chat for all connected peers:
        // - During GLOAT (5.5s Victory Gloat screen), revert immediately to full non-spatial lobby voice
        //   so winners, squished players, and spectators can all hear each other celebrate!
        // - During PLAYING:
        //   - Dead players (!ent.alive) and spectators (!ent) can ONLY be heard by other dead players/spectators,
        //     and CANNOT be heard by living players!
        //   - Both living players and dead players/spectators hear living players based on game proximity rules!
        if (this.state === 'GLOAT') {
            this.sound.setKratorSleepDeafened(false);
            this.sound.updateNonSpatialVoice();
        } else {
            const localIsDeadOrSpectator = !!(this.isSpectating || !this.myEntity || !this.myEntity.alive);
            this.sound.peerVoiceNodes.forEach((_, peerId) => {
                if (peerId === this.net.myId) return;
                const ent = this.entityMap.get(peerId);
                const peerIsAlivePlayer = !!(ent && ent.alive);
                if (!peerIsAlivePlayer) {
                    this.sound.setPeerSpectatorVoice(peerId, localIsDeadOrSpectator);
                } else {
                    this.sound.updatePeerPosition(peerId, ent.position, ent.volume, ent.role);
                }
            });
        }

        // Compute Krator/Koloss sense clarity & universal noise ring visibility:
        // - Noise rings are universal (Fleshlings see ALL synced rings including their own, Spectators see all,
        //   and awake Krator/Koloss sees all Fleshling rings scaled by Calm/Tremor sense clarity).
        // - The ONLY noise rings hidden are Krator/Koloss's own rings from himself!
        let senseClarity = 0.0;
        let universalRingClarity = 1.0;
        const hiddenRippleSourceId = (this.myEntity && this.myEntity.role === 'krator') ? this.myEntity.id : null;
        if (this.myEntity && this.myEntity.role === 'krator') {
            if (this.myEntity.isSleeping) {
                senseClarity = 0.0;
            } else if (this.myEntity.isTremorActive) {
                senseClarity = 1.0;
            } else {
                senseClarity = Math.max(0, 1.0 - (this.myEntity.rageBlend / 0.65));
            }
            universalRingClarity = senseClarity;
        } else if (this.isSpectating) {
            senseClarity = 0.9;
            universalRingClarity = 0.95;
        } else {
            // Living Fleshling: full universal noise ring visibility!
            universalRingClarity = 1.0;
        }
        this.ripples.update(dt, universalRingClarity, hiddenRippleSourceId);

        // Update HUD, Vignettes, Sleep Overlay, Mobile Controls & Universal Sound Ring Indicators
        this.updateHUDAndSenses(dt, senseClarity, universalRingClarity, hiddenRippleSourceId);
        this.updateSleepOverlayUI();
        this.updateMobileControlsUI();

        // Update 3D audio listener
        this.sound.updateListener(this.camera);

        if (this.state === 'GLOAT') {
            this.updateAndRenderGloatPopup(dt, elapsed);
        } else {
            // On a struggling computer (under ~33 FPS for a few seconds) drop the gradient sky and fall
            // back to the plain sky color, which is cheaper to draw
            this.frameAvg = (this.frameAvg || 0.016) + (dt - (this.frameAvg || 0.016)) * 0.015;
            if (this.frameAvg > 0.030 && this.map.skyDome) this.map.skyDome.visible = false;

            this.shadowFrame = !this.shadowFrame;
            if (this.shadowFrame) this.renderer.shadowMap.needsUpdate = true;
            this.renderer.render(this.scene, this.camera);
        }
    }

    updateLocalPlayer(dt, vol) {
        if (this.isSpectating || !this.myEntity || !this.myEntity.alive) {
            const lookForward = new THREE.Vector3(
                -Math.sin(this.camYaw) * Math.cos(this.camPitch),
                Math.sin(this.camPitch),
                -Math.cos(this.camYaw) * Math.cos(this.camPitch)
            );
            const right = new THREE.Vector3(Math.cos(this.camYaw), 0, -Math.sin(this.camYaw));

            const targetDir = new THREE.Vector3();
            if (this.keys['KeyW'] || this.keys['ArrowUp']) targetDir.add(lookForward);
            if (this.keys['KeyS'] || this.keys['ArrowDown']) targetDir.sub(lookForward);
            if (this.keys['KeyD'] || this.keys['ArrowRight']) targetDir.add(right);
            if (this.keys['KeyA'] || this.keys['ArrowLeft']) targetDir.sub(right);
            if (Math.abs(this.touchMoveY) > 0.05) targetDir.addScaledVector(lookForward, this.touchMoveY);
            if (Math.abs(this.touchMoveX) > 0.05) targetDir.addScaledVector(right, this.touchMoveX);
            if (this.keys['Space'] || this.keys['KeyE'] || this.touchJump) targetDir.y += 1.0;
            if (this.keys['KeyC'] || this.keys['KeyQ'] || this.keys['ControlLeft'] || this.keys['ControlRight'] || this.touchCrouchHold) {
                targetDir.y -= 1.0;
            }

            // If user presses WASD/Up/Down while following a player, detach back into Free-Fly Mode!
            if (this.spectatorFollowTarget && targetDir.lengthSq() > 0.01) {
                this.spectatorFollowTarget = null;
                this.updateSpectatorBannerUI();
            }

            // If followed Fleshling was crushed, automatically detach or switch
            if (this.spectatorFollowTarget && !this.spectatorFollowTarget.alive) {
                this.spectatorFollowTarget = null;
                this.updateSpectatorBannerUI();
            }

            if (this.spectatorFollowTarget) {
                // FOLLOW-ORBIT CAMERA: Follows target & swings around them in a 3D radius using mouse look!
                this.camPitch = Math.max(-1.42, Math.min(0.45, this.camPitch));
                const orbitForward = new THREE.Vector3(
                    -Math.sin(this.camYaw) * Math.cos(this.camPitch),
                    Math.sin(this.camPitch),
                    -Math.cos(this.camYaw) * Math.cos(this.camPitch)
                );

                const pivotH = this.spectatorFollowTarget.role === 'krator' ? 3.8 : 0.85;
                const pivot = new THREE.Vector3(
                    this.spectatorFollowTarget.position.x,
                    this.spectatorFollowTarget.position.y + pivotH,
                    this.spectatorFollowTarget.position.z
                );

                // Place camera on sphere of radius `spectatorOrbitRadius` around `pivot` looking straight at `pivot`
                this.spectatorPos.copy(pivot).addScaledVector(orbitForward, -this.spectatorOrbitRadius);

                // Prevent low orbit angles from clipping under the floor surface
                const floorY = this.map.getGroundHeight(this.spectatorPos.x, this.spectatorPos.z, pivot.y, 4.0);
                if (floorY > -999 && this.spectatorPos.y < floorY + 0.6) {
                    this.spectatorPos.y = floorY + 0.6;
                }
            } else {
                // FREE-FLYING CAMERA
                if (targetDir.lengthSq() > 1.0) {
                    targetDir.normalize();
                }
                const boost = (this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touchSprint) ? 2.5 : 1.0;
                const desiredVel = targetDir.multiplyScalar(this.spectatorSpeed * boost);
                this.spectatorVel.lerp(desiredVel, Math.min(1, dt * 11.0));
                this.spectatorPos.addScaledVector(this.spectatorVel, dt);
            }

            this.camera.position.copy(this.spectatorPos);
            this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
            this.camera.fov = this.getAdjustedFOV(82);
            this.camera.updateProjectionMatrix();
            return;
        }

        const ent = this.myEntity;
        ent.yaw = this.camYaw;
        ent.pitch = this.camPitch;
        ent.volume = vol;

        // Movement vector from WASD + Mobile Virtual Thumbstick
        let forwardInput = 0;
        let rightInput = 0;
        if (this.keys['KeyW'] || this.keys['ArrowUp']) forwardInput += 1;
        if (this.keys['KeyS'] || this.keys['ArrowDown']) forwardInput -= 1;
        if (this.keys['KeyD'] || this.keys['ArrowRight']) rightInput += 1;
        if (this.keys['KeyA'] || this.keys['ArrowLeft']) rightInput -= 1;
        if (Math.abs(this.touchMoveY) > 0.05) forwardInput += this.touchMoveY;
        if (Math.abs(this.touchMoveX) > 0.05) rightInput += this.touchMoveX;

        const forwardX = -Math.sin(this.camYaw);
        const forwardZ = -Math.cos(this.camYaw);
        const rightX = Math.cos(this.camYaw);
        const rightZ = -Math.sin(this.camYaw);

        let moveX = forwardX * forwardInput + rightX * rightInput;
        let moveZ = forwardZ * forwardInput + rightZ * rightInput;
        const len = Math.hypot(moveX, moveZ);
        if (len > 1.0) {
            moveX /= len;
            moveZ /= len;
        }

        const jump = !!(this.keys['Space'] || this.touchJump);

        const prevPosX = ent.position.x;
        const prevPosZ = ent.position.z;

        if (ent.role === 'fleshling') {
            const wantSprint = len > 0.1 && !!(this.keys['ShiftLeft'] || this.keys['ShiftRight'] || this.touchSprint);
            if (ent.isMorphed) {
                // Sprinting or jumping immediately reverts a Morphling back into a Fleshling!
                if (wantSprint) {
                    this.exitLocalMorph('SPRINT');
                } else if (jump) {
                    this.exitLocalMorph('JUMP');
                }
            }
            // Automatically break out of crouch if the Fleshling sprints, jumps, or is morphed!
            if (wantSprint || jump || ent.isMorphed) {
                this.crouchToggle = false;
                this.touchCrouchToggle = false;
                const btnCrouch = document.getElementById('mob-btn-crouch');
                if (btnCrouch) btnCrouch.classList.remove('active-hold');
            }
            ent.isCrouching = !ent.isMorphed && !!(this.crouchToggle || this.touchCrouchToggle);
            ent.isSprinting = !ent.isMorphed && !ent.isCrouching && wantSprint;
        }

        this.stepEntityPhysics(ent, moveX, moveZ, jump, dt);

        // Track cumulative creep movement while morphed — moving too far reverts Morphling!
        if (ent.role === 'fleshling' && ent.isMorphed) {
            const stepMoved = Math.hypot(ent.position.x - prevPosX, ent.position.z - prevPosZ);
            if (stepMoved > 0.002) {
                ent.morphMoveDist = (ent.morphMoveDist || 0) + stepMoved;
                if (ent.morphMoveDist >= (ent.morphMaxMoveDist || 5.5)) {
                    this.exitLocalMorph('MOVED');
                }
            }
        }

        // Fleshlings emit noise rings when sprinting (EXCEPT in The Meadow, where sprinting is completely silent!)
        // Krator/Koloss emits synced noise rings ANY TIME they are not in CALM mode (SNORE / GRUMBLE / RAGE),
        // hidden from themselves and visible universally to Fleshlings, Spectators, and other Koloss!
        ent.rippleCooldown = Math.max(0, (ent.rippleCooldown || 0) - dt);
        if (ent.role === 'fleshling') {
            const hSpeed = Math.hypot(ent.velocity.x, ent.velocity.z);
            const isMeadow = !!(this.map && this.map.mapId === 'meadow');
            if (!isMeadow && ent.isSprinting && ent.onGround && hSpeed > 2.0 && ent.rippleCooldown <= 0) {
                ent.rippleCooldown = 0.42;
                this.emitLocalRipple(0.55, 'SPRINT', 'fleshling');
            }
        } else if (ent.role === 'krator') {
            this.maybeEmitKratorPostureRipple(ent, true);
        }

        // First-Person Camera Position, Bob & FOV
        const eyeH = ent.getEyeHeight();
        const hSpeed = Math.hypot(ent.velocity.x, ent.velocity.z);
        let bobY = 0;
        let bobX = 0;

        if (ent.role === 'krator') {
            const r = ent.isKoloss ? Math.min(0.56, ent.rageBlend * 0.56) : ent.rageBlend;
            if (hSpeed > 0.5 && ent.onGround) {
                // Gorilla gallop camera bound in Rage, heavy step bob in Calm/Grumble (Koloss stays bipedal Grumble)
                bobY = Math.sin(ent.animPhase) * (0.12 + r * 0.28);
                bobX = Math.cos(ent.animPhase * 0.5) * (0.06 + r * 0.14);
            }
            const targetFov = this.getAdjustedFOV(ent.getTargetFOV());
            this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
            this.camera.updateProjectionMatrix();
        } else {
            if (hSpeed > 0.5 && ent.onGround && !ent.isMorphed) {
                bobY = Math.sin(ent.animPhase) * (ent.isCrouching ? 0.02 : 0.06);
            }
            const rocketFovBoost = (ent.rocketTimer || 0) > 0 ? (13 * Math.min(1, ent.rocketTimer / 0.45)) : 0;
            const targetFov = this.getAdjustedFOV(82 + rocketFovBoost);
            this.camera.fov += (targetFov - this.camera.fov) * Math.min(1, dt * 8);
            this.camera.updateProjectionMatrix();
        }

        // Decay camera shake
        if (this.cameraShake > 0) {
            this.cameraShake = Math.max(0, this.cameraShake - dt * 1.8);
        }
        const shakeX = (Math.random() - 0.5) * this.cameraShake;
        const shakeY = (Math.random() - 0.5) * this.cameraShake;

        // 3rd-Person Prop Hunt Orbit Camera while Morphed so player sees their disguised prop & can look around 360°!
        if (ent.role === 'fleshling' && ent.isMorphed) {
            this.camPitch = Math.max(-1.22, Math.min(0.42, this.camPitch));
            const orbitForward = new THREE.Vector3(
                -Math.sin(this.camYaw) * Math.cos(this.camPitch),
                Math.sin(this.camPitch),
                -Math.cos(this.camYaw) * Math.cos(this.camPitch)
            );
            const pivotY = ent.position.y + (ent.morphPropType === 'tree' ? 2.15 : (ent.morphPropType === 'flower' ? 0.65 : 1.15));
            const maxDist = ent.morphPropType === 'tree' ? 6.2 : (ent.morphPropType === 'flower' ? 3.2 : 4.5);
            let safeDist = maxDist;
            // Short pullback ray check against wall boxes so camera stays clear of walls
            if (this.map && Array.isArray(this.map.wallBoxes)) {
                for (let step = 1; step <= 6; step++) {
                    const testD = (step / 6) * maxDist;
                    const tx = ent.position.x - orbitForward.x * testD;
                    const ty = pivotY - orbitForward.y * testD;
                    const tz = ent.position.z - orbitForward.z * testD;
                    let hit = false;
                    for (let wi = 0; wi < this.map.wallBoxes.length; wi++) {
                        const wb = this.map.wallBoxes[wi];
                        if (tx >= wb.minX - 0.35 && tx <= wb.maxX + 0.35 && ty >= wb.minY - 0.2 && ty <= wb.maxY + 0.2 && tz >= wb.minZ - 0.35 && tz <= wb.maxZ + 0.35) {
                            hit = true;
                            break;
                        }
                    }
                    if (hit) {
                        safeDist = Math.max(1.4, ((step - 1) / 6) * maxDist);
                        break;
                    }
                }
            }
            let camX = ent.position.x - orbitForward.x * safeDist + shakeX;
            let camY = pivotY - orbitForward.y * safeDist + shakeY;
            let camZ = ent.position.z - orbitForward.z * safeDist;
            const floorY = this.map.getGroundHeight(camX, camZ, pivotY, 3.5);
            if (floorY > -999 && camY < floorY + 0.48) {
                camY = floorY + 0.48;
            }
            this.camera.position.set(camX, camY, camZ);
            this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
            return;
        }

        this.camera.position.set(
            ent.position.x + bobX + shakeX,
            ent.position.y + eyeH + bobY + shakeY,
            ent.position.z
        );
        this.camera.rotation.set(this.camPitch, this.camYaw, 0, 'YXZ');
    }

    maybeEmitKratorPostureRipple(k, isLocalPlayer = false) {
        if (!k || !k.alive || k.rippleCooldown > 0) return;
        const level = Math.max(k.volume || 0, k.rageBlend || 0);
        let label = null;
        let intensity = 0.5;
        let cooldown = 0.75;

        if (k.isSleeping || k.postureState === 'SLEEPING') {
            label = 'SNORE';
            intensity = 0.42;
            cooldown = 1.75;
        } else if (!k.isKoloss && (k.postureState === 'RAGE' || level >= 0.65)) {
            label = 'RAGE';
            intensity = Math.max(0.8, Math.min(0.98, level));
            cooldown = 0.55;
        } else if (k.postureState === 'GRUMBLE' || level >= 0.25) {
            label = 'GRUMBLE';
            intensity = Math.max(0.48, Math.min(0.85, level));
            cooldown = 0.75;
        }

        if (!label) return;
        k.rippleCooldown = cooldown;
        if (isLocalPlayer) {
            this.emitLocalRipple(intensity, label, 'krator');
        } else if (this.net.isHost) {
            this.handleRippleAuthority(
                { x: k.position.x, y: k.position.y, z: k.position.z },
                intensity,
                k.id,
                label,
                'krator'
            );
        }
    }

    /* ========================================================================
       HOST AUTHORITATIVE AI, COLLISIONS & TIMER
       ======================================================================== */
    updateHostAuthority(dt) {
        const isMeadow = !!(this.map && this.map.mapId === 'meadow');
        const kratorList = (this.krators && this.krators.length > 0)
            ? this.krators
            : (this.krator ? [this.krator] : []);

        if (this.state !== 'GLOAT') {
            // 1. Update ALL AI Krator / Koloss entities
            for (let ki = 0; ki < kratorList.length; ki++) {
                const k = kratorList[ki];
                if (!k || !k.isAI) continue;
                const aiCmd = this.ai.updateKratorAI(k, dt, this.fleshlings, this.ripples.ripples);
                if (aiCmd.triggerTremor) {
                    this.handleKratorTremorAuthority(k.id);
                }
                this.stepEntityPhysics(k, aiCmd.moveX, aiCmd.moveZ, aiCmd.jump, dt);

                // Emit synced noise ring ANY TIME AI Krator/Koloss is not in CALM mode (SNORE / GRUMBLE / RAGE)
                k.rippleCooldown = Math.max(0, (k.rippleCooldown || 0) - dt);
                this.maybeEmitKratorPostureRipple(k, false);

                // Allow AI Krator/Koloss to smash nearby boulders/trees when grumbling or raging
                if (!k.isSleeping && (k.volume >= 0.42 || k.rageBlend >= 0.30)) {
                    for (let i = 0; i < this.map.boulders.length; i++) {
                        const b = this.map.boulders[i];
                        if (!b.alive || b.isHeld || b.isThrown) continue;
                        if (Math.abs(b.y - k.position.y) > 5.0) continue;
                        const dx = b.x - k.position.x;
                        const dz = b.z - k.position.z;
                        const smashDist = b.radius + 3.4;
                        if (dx * dx + dz * dz <= smashDist * smashDist) {
                            k.smashAnimTimer = 0.35;
                            this.handleBoulderDestroyAuthority(b.id, k.id);
                        }
                    }
                }
            }

            // 2. Update AI Fleshlings (and authoritatively step any non-local thrown human Fleshlings)
            const allSleeping = this.areAllKratorsSleeping();
            for (let i = 0; i < this.fleshlings.length; i++) {
                const f = this.fleshlings[i];
                if (!f.alive) continue;

                if (!f.isAI) {
                    if (f !== this.myEntity && f.isThrown) {
                        this.stepEntityPhysics(f, 0, 0, false, dt);
                    }
                    continue;
                }

                const aiCmd = this.ai.updateFleshlingAI(f, dt, kratorList, this.fleshlings);
                this.stepEntityPhysics(f, aiCmd.moveX, aiCmd.moveZ, aiCmd.jump, dt);

                // Emit footstep & panic-squeak ripples when AI Fleshling sprints or squeaks
                f.rippleCooldown = Math.max(0, (f.rippleCooldown || 0) - dt);
                if (aiCmd.squeaked && !allSleeping) {
                    this.handleRippleAuthority(
                        { x: f.position.x, y: f.position.y, z: f.position.z },
                        0.65,
                        f.id,
                        'SQUEAK',
                        'fleshling'
                    );
                }
                if (!isMeadow && f.isSprinting && f.rippleCooldown <= 0 && !allSleeping) {
                    f.rippleCooldown = 0.55;
                    this.handleRippleAuthority(
                        { x: f.position.x, y: f.position.y, z: f.position.z },
                        0.48,
                        f.id,
                        'SPRINT',
                        'fleshling'
                    );
                }
            }

            // 3. Check EVERY awake Krator / Koloss crushing Fleshlings!
            for (let ki = 0; ki < kratorList.length; ki++) {
                const k = kratorList[ki];
                if (!k || k.isSleeping) continue;
                // Capture radius increases when Krator/Koloss is charging in Grumble/Rage
                const effectiveBlend = k.isKoloss ? Math.min(0.62, k.rageBlend * 0.62) : k.rageBlend;
                const crushRadius = 2.4 + effectiveBlend * 1.65;
                for (let i = 0; i < this.fleshlings.length; i++) {
                    const f = this.fleshlings[i];
                    if (!f.alive || f.heldByKrator || f.throwGraceTimer > 0) continue;
                    const dx = f.position.x - k.position.x;
                    const dz = f.position.z - k.position.z;
                    const dy = Math.abs(f.position.y - k.position.y);
                    if (dy < 5.2 && (dx * dx + dz * dz) <= crushRadius * crushRadius) {
                        this.handleFleshlingCrushedAuthority(f, 'CRUSHED');
                    }
                }
            }

            // 4. Countdown Survival Timer & Check Win Conditions
            // Do NOT count down the match timer during the 30-second opening sleep!
            const isOpeningSleep = this.isAnyKratorIntroSleeping();
            if (!isOpeningSleep) {
                this.roundTimer = Math.max(0, this.roundTimer - dt);
            }
            const aliveFleshlings = this.fleshlings.filter(f => f.alive).length;

            if (aliveFleshlings === 0) {
                this.finishRoundAuthority('KRATOR', 0);
                return;
            } else if (this.roundTimer <= 0) {
                this.finishRoundAuthority('FLESHLINGS', aliveFleshlings);
                return;
            }
        }

        // 5. Broadcast world snapshot to clients at 25Hz (including during GLOAT so winners' live celebration moves sync!)
        this.snapshotSendTimer += dt;
        if (this.snapshotSendTimer >= 0.04) {
            this.snapshotSendTimer = 0;
            const thrownBoulders = [];
            for (let i = 0; i < this.map.boulders.length; i++) {
                const b = this.map.boulders[i];
                if (b.alive && (b.isHeld || b.isThrown)) {
                    thrownBoulders.push({
                        id: b.id,
                        x: b.x,
                        y: b.y,
                        z: b.z,
                        vx: b.vx,
                        vy: b.vy,
                        vz: b.vz,
                        isHeld: b.isHeld,
                        isThrown: b.isThrown
                    });
                }
            }

            const serializedKrators = kratorList.map(k => {
                const useTarget = (k.id !== this.net.myId && !k.isAI && k.netTargetPos);
                const kPos = useTarget ? k.netTargetPos : k.position;
                const kYaw = (useTarget && typeof k.netTargetYaw === 'number') ? k.netTargetYaw : k.yaw;
                return {
                    id: k.id,
                    x: kPos.x,
                    y: kPos.y,
                    z: kPos.z,
                    vx: k.velocity.x,
                    vy: k.velocity.y,
                    vz: k.velocity.z,
                    yaw: kYaw,
                    pitch: k.pitch || 0,
                    volume: k.volume,
                    micGain: (k.id === this.net.myId) ? this.sound.micGain : (k.micGain || 2.0),
                    exhaustion: k.exhaustion,
                    isSleeping: k.isSleeping,
                    isIntroSleep: !!k.isIntroSleep,
                    sleepTotalDuration: k.sleepTotalDuration || 5.0,
                    sleepTimer: k.sleepTimer,
                    tremorAvailable: k.tremorUsesLeft > 0,
                    tremorUsesLeft: k.tremorUsesLeft || 0,
                    isTremorActive: !!k.isTremorActive,
                    tremorTimer: k.tremorTimer || 0,
                    heldItem: k.heldItem
                };
            });

            const snap = {
                timer: this.roundTimer,
                krator: serializedKrators[0] || null,
                krators: serializedKrators,
                fleshlings: this.fleshlings.map(f => {
                    const useTarget = (f.id !== this.net.myId && !f.isAI && !f.heldByKrator && !f.isThrown && f.netTargetPos);
                    const fPos = useTarget ? f.netTargetPos : f.position;
                    const fYaw = (useTarget && typeof f.netTargetYaw === 'number') ? f.netTargetYaw : f.yaw;
                    return {
                        id: f.id,
                        x: fPos.x,
                        y: fPos.y,
                        z: fPos.z,
                        vx: f.velocity.x,
                        vy: f.velocity.y,
                        vz: f.velocity.z,
                        yaw: fYaw,
                        alive: f.alive,
                        deathType: f.deathType,
                        heldByKrator: f.heldByKrator,
                        heldTimer: f.heldTimer || 0,
                        isThrown: f.isThrown,
                        isCrouching: f.isCrouching,
                        isSprinting: f.isSprinting,
                        invisAvailable: f.invisUsesLeft > 0,
                        invisUsesLeft: f.invisUsesLeft || 0,
                        isInvisible: !!f.isInvisible,
                        invisTimer: f.invisTimer || 0,
                        abilityCooldown: f.abilityCooldown || 0,
                        isMorphed: !!f.isMorphed,
                        morphPropType: f.morphPropType || 'boulder',
                        morphUpper: !!f.morphUpper,
                        morphYaw: f.morphYaw || 0,
                        rocketTimer: f.rocketTimer || 0,
                        volume: f.volume,
                        micGain: (f.id === this.net.myId) ? this.sound.micGain : (f.micGain || 2.0)
                    };
                }),
                thrownBoulders
            };
            this.net.broadcastToClients({
                type: 'WORLD_SNAPSHOT',
                snapshot: snap
            });
        }
    }

    sendClientStateToHost(dt) {
        if (!this.myEntity || !this.myEntity.alive) return;
        this.snapshotSendTimer += dt;
        if (this.snapshotSendTimer >= 0.04) {
            this.snapshotSendTimer = 0;
            this.net.sendToHost({
                type: 'PLAYER_STATE',
                state: {
                    x: this.myEntity.position.x,
                    y: this.myEntity.position.y,
                    z: this.myEntity.position.z,
                    vx: this.myEntity.velocity.x,
                    vy: this.myEntity.velocity.y,
                    vz: this.myEntity.velocity.z,
                    yaw: this.myEntity.yaw,
                    pitch: this.myEntity.pitch || 0,
                    volume: this.myEntity.volume,
                    micGain: this.sound.micGain,
                    exhaustion: this.myEntity.exhaustion || 0,
                    isSleeping: !!this.myEntity.isSleeping,
                    isIntroSleep: !!this.myEntity.isIntroSleep,
                    sleepTotalDuration: this.myEntity.sleepTotalDuration || 5.0,
                    sleepTimer: this.myEntity.sleepTimer || 0,
                    tremorAvailable: (this.myEntity.tremorUsesLeft || 0) > 0,
                    tremorUsesLeft: this.myEntity.tremorUsesLeft || 0,
                    isTremorActive: !!this.myEntity.isTremorActive,
                    tremorTimer: this.myEntity.tremorTimer || 0,
                    isCrouching: !!this.myEntity.isCrouching,
                    isSprinting: !!this.myEntity.isSprinting,
                    invisAvailable: (this.myEntity.invisUsesLeft || 0) > 0,
                    invisUsesLeft: this.myEntity.invisUsesLeft || 0,
                    isInvisible: !!this.myEntity.isInvisible,
                    invisTimer: this.myEntity.invisTimer || 0,
                    abilityCooldown: this.myEntity.abilityCooldown || 0,
                    isMorphed: !!this.myEntity.isMorphed,
                    morphPropType: this.myEntity.morphPropType || 'boulder',
                    morphUpper: !!this.myEntity.morphUpper,
                    morphYaw: this.myEntity.morphYaw || 0,
                    rocketTimer: this.myEntity.rocketTimer || 0
                }
            });
        }
    }

    setEntityNetTarget(ent, x, y, z, vx, vy, vz, yaw, pitch = 0) {
        if (!ent.netTargetPos) {
            ent.netTargetPos = new THREE.Vector3(x, y, z);
        } else {
            ent.netTargetPos.set(x, y, z);
        }
        ent.velocity.set(vx || 0, vy || 0, vz || 0);
        ent.netTargetYaw = typeof yaw === 'number' ? yaw : ent.yaw;
        ent.pitch = pitch || 0;

        // Snap immediately on first network packet or if teleported > 6m
        if (!ent.hasNetState || ent.position.distanceToSquared(ent.netTargetPos) > 36.0) {
            ent.position.copy(ent.netTargetPos);
            ent.yaw = ent.netTargetYaw;
            ent.hasNetState = true;
        }
    }

    interpolateRemoteEntities(dt) {
        const posBlend = Math.min(1.0, dt * 18.0);
        const yawBlend = Math.min(1.0, dt * 20.0);

        this.entityMap.forEach(ent => {
            if (!ent || ent === this.myEntity) return;
            if (this.net.isHost && ent.isAI) return;
            if (ent.role === 'fleshling' && (ent.heldByKrator || (this.net.isHost && ent.isThrown))) return;

            if (ent.netTargetPos) {
                if (ent.alive && !(ent.role === 'krator' && ent.isSleeping)) {
                    ent.netTargetPos.x += (ent.velocity.x || 0) * dt * 0.45;
                    ent.netTargetPos.z += (ent.velocity.z || 0) * dt * 0.45;
                }
                ent.position.lerp(ent.netTargetPos, posBlend);
            }
            if (typeof ent.netTargetYaw === 'number') {
                let diff = ent.netTargetYaw - ent.yaw;
                while (diff > Math.PI) diff -= Math.PI * 2;
                while (diff < -Math.PI) diff += Math.PI * 2;
                ent.yaw += diff * yawBlend;
            }
        });
    }

    applyClientStateOnHost(peerId, st) {
        if (!st) return;
        const ent = this.entityMap.get(peerId);
        if (!ent || !ent.alive) return;
        if (typeof st.micGain === 'number') {
            ent.micGain = st.micGain;
            this.sound.setPeerMicGain(peerId, st.micGain);
        }
        if (ent.role === 'fleshling') {
            if (typeof st.invisUsesLeft === 'number') {
                ent.setInvisUses(st.invisUsesLeft);
            } else if (typeof st.invisAvailable === 'boolean') {
                ent.invisAvailable = st.invisAvailable;
                if (!st.invisAvailable) ent.invisUsesLeft = 0;
            }
            ent.isInvisible = !!st.isInvisible;
            ent.invisTimer = st.invisTimer || 0;
            if (typeof st.abilityCooldown === 'number') ent.abilityCooldown = Math.max(0, st.abilityCooldown);
            if (!ent.heldByKrator && !ent.isThrown) {
                ent.isMorphed = !!st.isMorphed;
                if (st.morphPropType) ent.morphPropType = st.morphPropType;
                if (st.morphUpper !== undefined) ent.morphUpper = !!st.morphUpper;
                if (typeof st.morphYaw === 'number') ent.morphYaw = st.morphYaw;
            }
            if (typeof st.rocketTimer === 'number') ent.rocketTimer = Math.max(0, st.rocketTimer);
        }
        // If a Fleshling is currently grabbed or thrown by Krator, Host controls their trajectory
        if (ent.role === 'fleshling' && (ent.heldByKrator || ent.isThrown)) {
            ent.volume = st.volume || 0;
            return;
        }
        this.setEntityNetTarget(ent, st.x, st.y, st.z, st.vx, st.vy, st.vz, st.yaw, st.pitch);
        ent.volume = st.volume || 0;
        if (ent.role === 'krator') {
            ent.exhaustion = st.exhaustion || 0;
            ent.isSleeping = !!st.isSleeping;
            ent.isIntroSleep = !!st.isIntroSleep;
            ent.sleepTotalDuration = st.sleepTotalDuration || (st.isIntroSleep ? 30.0 : 5.0);
            ent.sleepTimer = st.sleepTimer || 0;
            // Let CLIENT_KRATOR_TREMOR authoritatively trigger Tremor Sense & decrement uses on Host;
            // PLAYER_STATE only syncs countdown/completion while already active!
            if (ent.isTremorActive) {
                if (!st.isTremorActive) {
                    ent.isTremorActive = false;
                    ent.tremorTimer = 0;
                } else if (typeof st.tremorTimer === 'number') {
                    ent.tremorTimer = st.tremorTimer;
                }
            }
        } else if (ent.role === 'fleshling') {
            ent.isCrouching = !!st.isCrouching;
            ent.isSprinting = !!st.isSprinting;
        }
    }

    applyWorldSnapshotOnClient(snap) {
        if (!snap || (this.state !== 'PLAYING' && this.state !== 'GLOAT')) return;
        this.roundTimer = snap.timer;

        const kratorSnaps = Array.isArray(snap.krators) && snap.krators.length > 0
            ? snap.krators
            : (snap.krator ? [snap.krator] : []);

        kratorSnaps.forEach(ks => {
            const k = this.entityMap.get(ks.id) || (kratorSnaps.length === 1 ? this.krator : null);
            if (!k) return;
            k.heldItem = ks.heldItem || null;
            if (k.id !== this.net.myId) {
                this.setEntityNetTarget(
                    k,
                    ks.x,
                    ks.y,
                    ks.z,
                    ks.vx,
                    ks.vy || 0,
                    ks.vz,
                    ks.yaw,
                    ks.pitch
                );
                k.volume = ks.volume;
                if (typeof ks.micGain === 'number') {
                    k.micGain = ks.micGain;
                    this.sound.setPeerMicGain(k.id, ks.micGain);
                }
                k.exhaustion = ks.exhaustion || 0;
                k.isSleeping = !!ks.isSleeping;
                k.isIntroSleep = !!ks.isIntroSleep;
                k.sleepTotalDuration = ks.sleepTotalDuration || (ks.isIntroSleep ? 30.0 : 5.0);
                k.sleepTimer = ks.sleepTimer || 0;
                if (typeof ks.tremorUsesLeft === 'number') {
                    k.setTremorUses(ks.tremorUsesLeft);
                } else if (typeof ks.tremorAvailable === 'boolean') {
                    k.tremorAvailable = ks.tremorAvailable;
                    if (!ks.tremorAvailable) k.tremorUsesLeft = 0;
                }
                k.isTremorActive = !!ks.isTremorActive;
                k.tremorTimer = ks.tremorTimer || 0;
            }
        });

        if (snap.thrownBoulders) {
            snap.thrownBoulders.forEach(tb => {
                const b = this.map.boulders[tb.id];
                if (b && b.alive) {
                    b.x = tb.x;
                    b.y = tb.y;
                    b.z = tb.z;
                    b.vx = tb.vx || 0;
                    b.vy = tb.vy || 0;
                    b.vz = tb.vz || 0;
                    b.isHeld = !!tb.isHeld;
                    b.isThrown = !!tb.isThrown;
                    if (b.mesh) b.mesh.position.set(b.x, b.y, b.z);
                }
            });
        }

        if (snap.fleshlings) {
            snap.fleshlings.forEach(fs => {
                const f = this.entityMap.get(fs.id);
                if (!f) return;
                f.alive = fs.alive;
                if (fs.deathType) f.deathType = fs.deathType;
                f.heldByKrator = !!fs.heldByKrator;
                if (typeof fs.heldTimer === 'number') f.heldTimer = fs.heldTimer;
                f.isThrown = !!fs.isThrown;
                if (f.heldByKrator || (f.id === this.net.myId && f.isThrown)) {
                    f.position.set(fs.x, fs.y, fs.z);
                    f.velocity.set(fs.vx || 0, fs.vy || 0, fs.vz || 0);
                    if (f.netTargetPos) f.netTargetPos.set(fs.x, fs.y, fs.z);
                } else if (f.id !== this.net.myId) {
                    this.setEntityNetTarget(f, fs.x, fs.y, fs.z, fs.vx, fs.vy, fs.vz, fs.yaw, 0);
                    f.isCrouching = fs.isCrouching;
                    f.isSprinting = fs.isSprinting;
                    if (typeof fs.invisUsesLeft === 'number') {
                        f.setInvisUses(fs.invisUsesLeft);
                    } else if (typeof fs.invisAvailable === 'boolean') {
                        f.invisAvailable = fs.invisAvailable;
                        if (!fs.invisAvailable) f.invisUsesLeft = 0;
                    }
                    f.isInvisible = !!fs.isInvisible;
                    f.invisTimer = fs.invisTimer || 0;
                    if (typeof fs.abilityCooldown === 'number') f.abilityCooldown = Math.max(0, fs.abilityCooldown);
                    f.isMorphed = !!fs.isMorphed;
                    if (fs.morphPropType) f.morphPropType = fs.morphPropType;
                    if (fs.morphUpper !== undefined) f.morphUpper = !!fs.morphUpper;
                    if (typeof fs.morphYaw === 'number') f.morphYaw = fs.morphYaw;
                    if (typeof fs.rocketTimer === 'number') f.rocketTimer = Math.max(0, fs.rocketTimer);
                    f.volume = fs.volume;
                    if (typeof fs.micGain === 'number') {
                        f.micGain = fs.micGain;
                        this.sound.setPeerMicGain(f.id, fs.micGain);
                    }
                }
            });
        }
    }

    finishRoundAuthority(winner, survivorsCount) {
        if (this.state !== 'PLAYING') return;

        const kratorList = (this.krators && this.krators.length > 0) ? this.krators : (this.krator ? [this.krator] : []);
        const humanKrators = kratorList.filter(k => k && !k.isAI).length;
        const aiKrators = kratorList.filter(k => k && k.isAI).length;
        const humanFleshlings = this.fleshlings.filter(f => f && !f.isAI).length;
        const aiFleshlings = this.fleshlings.filter(f => f && f.isAI).length;
        const roundDuration = (this.net && this.net.lobbyState && parseInt(this.net.lobbyState.roundDuration, 10)) || 180;
        const shardAwards = {};
        const C = window.KVFCosmetics;

        // Award wins & Void Shards in lobbyState:
        // - If Krator/Koloss wins, every human Krator/Koloss player gets +1 win + scaled Void Shards.
        // - If Fleshlings win, each Fleshling player ONLY gets +1 win + scaled Void Shards if their Fleshling SURVIVED!
        if (winner === 'KRATOR') {
            kratorList.forEach(k => {
                if (k && !k.isAI) {
                    const kp = this.net.lobbyState.players.find(p => p.id === k.id);
                    if (kp) kp.wins = (kp.wins || 0) + 1;
                    if (C && C.computeShardReward) {
                        shardAwards[k.id] = C.computeShardReward({
                            role: 'krator',
                            didWin: true,
                            humanKrators,
                            aiKrators,
                            humanFleshlings,
                            aiFleshlings,
                            roundDuration,
                            survivors: survivorsCount
                        });
                    }
                }
            });
        } else if (winner === 'FLESHLINGS') {
            this.fleshlings.forEach(f => {
                if (f.alive && !f.isAI) {
                    const fp = this.net.lobbyState.players.find(p => p.id === f.id);
                    if (fp) fp.wins = (fp.wins || 0) + 1;
                    if (C && C.computeShardReward) {
                        shardAwards[f.id] = C.computeShardReward({
                            role: 'fleshling',
                            didWin: true,
                            humanKrators,
                            aiKrators,
                            humanFleshlings,
                            aiFleshlings,
                            roundDuration,
                            survivors: survivorsCount
                        });
                    }
                }
            });
        }

        const result = {
            roundId: `${Date.now()}-${Math.floor(Math.random() * 1000000)}`,
            winner, // 'KRATOR' | 'FLESHLINGS'
            mapId: (this.map && this.map.mapId) || 'realm',
            survivors: survivorsCount,
            totalFleshlings: this.totalFleshlingsCount,
            bouldersShattered: this.bouldersShatteredCount,
            timeRemaining: Math.ceil(this.roundTimer),
            shardAwards,
            lobbyPlayers: this.net.lobbyState.players
        };
        this.net.broadcastToClients({
            type: 'ROUND_OVER',
            result
        });
        this.startGloatPhase(result);
    }

    startGloatPhase(result) {
        this.gloatResult = result;
        this.gloatDuration = 5.5;
        this.gloatTimer = 5.5;
        this.resetSleepOverlayUI();

        // Grant Void Shards earned this round once per roundId (persists across sessions via localStorage!)
        const rid = (result && result.roundId) || `local-${Date.now()}`;
        if (this.lastAwardedRoundId !== rid) {
            this.lastAwardedRoundId = rid;
            const myAward = (result && result.shardAwards && this.net && result.shardAwards[this.net.myId]) || { amount: 0, reason: '' };
            this.lastRoundShardAward = myAward;
            if (myAward.amount > 0) {
                this.voidShards = (parseInt(this.voidShards, 10) || 0) + myAward.amount;
                this.saveUserSettings();
                this.updateShardBalanceUI();
                if (this.sound && this.sound.playShardReward) {
                    this.sound.playShardReward();
                }
            }
        }

        const isKolossMode = ((result && result.mapId) || (this.map && this.map.mapId)) === 'koloss';
        const kratorList = (this.krators && this.krators.length > 0) ? this.krators : (this.krator ? [this.krator] : []);

        // Ensure all models are visible in the 3D scene for the Close-Up Pop-Up
        kratorList.forEach(k => {
            if (!k) return;
            k.root.visible = true;
            k.isSleeping = false;
            if (k.fpGroup) k.fpGroup.visible = false;
        });
        this.fleshlings.forEach(f => {
            f.isLocalFirstPerson = false;
            f.isInvisible = false;
            f.invisTimer = 0;
            f.isMorphed = false;
            f.rocketTimer = 0;
            if (f.morphPropRoot) f.morphPropRoot.visible = false;
            if (f.alive || f.deathType !== 'VOID_DOOM') {
                f.root.visible = true;
            }
        });

        const badge = document.getElementById('gloat-winner-badge');
        const title = document.getElementById('gloat-winner-title');
        const sub = document.getElementById('gloat-winner-sub');
        const gridEl = document.getElementById('gloat-split-grid');
        this.gloatCells = [];

        if (result.winner === 'KRATOR') {
            if (badge) {
                badge.textContent = isKolossMode ? 'KOLOSS WIN' : 'KRATOR WINS';
                badge.className = 'role-badge krator';
            }
            if (title) title.textContent = isKolossMode ? 'THE KOLOSS TRIUMPH!' : 'KRATOR TRIUMPHS!';
            if (sub) {
                sub.textContent = isKolossMode
                    ? 'Every brave Fleshling was crushed beneath the eternal rock! Winner Close-Up — Grumble & Gloat!'
                    : 'Every Fleshling was squished! Winner Close-Up — Roar, Jump & Gloat!';
            }

            if (gridEl && kratorList.length > 0) {
                const count = kratorList.length;
                let cols = 1;
                let rows = 1;
                if (count === 2) {
                    cols = 2; rows = 1;
                } else if (count <= 4) {
                    cols = 2; rows = 2;
                } else if (count <= 6) {
                    cols = 3; rows = 2;
                } else if (count <= 9) {
                    cols = 3; rows = 3;
                } else {
                    cols = 4; rows = Math.ceil(count / 4);
                }

                gridEl.innerHTML = '';
                gridEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
                gridEl.style.gridTemplateRows = `repeat(${rows}, 1fr)`;

                kratorList.forEach(k => {
                    const cell = document.createElement('div');
                    cell.className = 'gloat-split-cell';

                    const tag = document.createElement('div');
                    tag.className = 'gloat-spotlight-tag';
                    tag.textContent = isKolossMode
                        ? `🏆 ${k.name} — ETERNAL KOLOSS`
                        : `🏆 ${k.name} — THE STONE GIANT`;

                    cell.appendChild(tag);
                    gridEl.appendChild(cell);

                    this.gloatCells.push({
                        entity: k,
                        el: cell
                    });
                });
            }
        } else {
            if (badge) {
                badge.textContent = 'SURVIVORS WIN';
                badge.className = 'role-badge fleshling';
            }
            if (title) title.textContent = 'FLESHLINGS SURVIVE!';
            if (sub) {
                sub.textContent = `${result.survivors} Fleshling${result.survivors === 1 ? '' : 's'} survived! Split-Screen Victory — All Fleshlings Visible at Once!`;
            }

            // Build split-screen grid so all Fleshlings are visible at once!
            const survivors = this.fleshlings.filter(f => f.alive);
            const nonVoidAll = this.fleshlings.filter(f => f.alive || f.deathType !== 'VOID_DOOM');
            const displayFleshlings = survivors.length > 0 ? this.fleshlings : (nonVoidAll.length > 0 ? nonVoidAll : this.fleshlings);
            const count = Math.max(1, displayFleshlings.length);

            let cols = 1;
            let rows = 1;
            if (count === 2) {
                cols = 2; rows = 1;
            } else if (count <= 4) {
                cols = 2; rows = 2;
            } else if (count <= 6) {
                cols = 3; rows = 2;
            } else if (count <= 9) {
                cols = 3; rows = 3;
            } else {
                cols = 4; rows = Math.ceil(count / 4);
            }

            if (gridEl) {
                gridEl.innerHTML = '';
                gridEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
                gridEl.style.gridTemplateRows = `repeat(${rows}, 1fr)`;

                displayFleshlings.forEach((f) => {
                    const cell = document.createElement('div');
                    cell.className = 'gloat-split-cell';

                    const tag = document.createElement('div');
                    tag.className = 'gloat-spotlight-tag';
                    const statusIcon = f.alive ? '🏆' : '💀';
                    const statusLabel = f.alive ? 'SURVIVED' : 'SQUISHED';
                    tag.style.borderColor = f.alive ? 'var(--border-gold)' : 'rgba(248, 113, 113, 0.6)';
                    tag.innerHTML = `<span class="nametag-mic-dot" style="background:${f.hatColor};"></span><span>${statusIcon} ${this.escapeHtml(f.name)} (${statusLabel})</span>`;

                    cell.appendChild(tag);
                    gridEl.appendChild(cell);

                    this.gloatCells.push({
                        entity: f,
                        el: cell
                    });
                });
            }
        }

        // Refresh each player's crown tower for the Victory Gloat (only shown for players who equipped Crowns bling in Customize!)
        if (result && Array.isArray(result.lobbyPlayers)) {
            result.lobbyPlayers.forEach(lp => {
                const ent = this.entityMap.get(lp.id);
                if (ent && typeof ent.applyCosmetics === 'function') {
                    ent.wins = lp.wins || 0;
                    ent.applyCosmetics(ent.bling || [], ent.wins);
                }
            });
        }

        this.showScreen('GLOAT');
    }

    updateAndRenderGloatPopup(dt, elapsed) {
        this.gloatTimer = Math.max(0, this.gloatTimer - dt);

        const pill = document.getElementById('gloat-countdown-pill');
        if (pill) {
            pill.textContent = `GLOAT TIME: ${this.gloatTimer.toFixed(1)}s`;
        }
        const prog = document.getElementById('gloat-progress-fill');
        if (prog) {
            prog.style.width = `${Math.round((this.gloatTimer / this.gloatDuration) * 100)}%`;
        }

        // Render every split-screen cell directly on the WebGL canvas using hardware viewport/scissor (zero CPU readbacks!)
        const winH = window.innerHeight;
        const winW = window.innerWidth;
        this.renderer.setScissorTest(false);
        this.renderer.setViewport(0, 0, winW, winH);
        this.renderer.clear();

        if (this.gloatCells && this.gloatCells.length > 0) {
            this.renderer.setScissorTest(true);
            for (let i = 0; i < this.gloatCells.length; i++) {
                const cell = this.gloatCells[i];
                const ent = cell.entity;
                if (!ent || !cell.el) continue;

                const rect = cell.el.getBoundingClientRect();
                const w = Math.max(1, Math.round(rect.width));
                const h = Math.max(1, Math.round(rect.height));
                const left = Math.round(rect.left);
                const bottom = Math.round(winH - rect.bottom);

                this.renderer.setViewport(left, bottom, w, h);
                this.renderer.setScissor(left, bottom, w, h);

                this.gloatCamera.aspect = w / h;
                this.gloatCamera.updateProjectionMatrix();

                if (ent.role === 'krator') {
                    const crownBoost = Math.min(15, ent.crownCount || 0) * 0.42;
                    const pivot = new THREE.Vector3(
                        ent.position.x,
                        ent.position.y + 4.3 + crownBoost * 0.45,
                        ent.position.z
                    );
                    const swingAngle = ent.yaw + Math.sin(elapsed * 1.1) * 0.42;
                    const frontX = -Math.sin(swingAngle);
                    const frontZ = -Math.cos(swingAngle);
                    const dist = 8.2 + crownBoost * 1.15;
                    this.gloatCamera.position.set(
                        pivot.x + frontX * dist,
                        pivot.y + 0.6 + crownBoost * 0.2,
                        pivot.z + frontZ * dist
                    );
                    this.gloatCamera.lookAt(pivot);
                } else {
                    // Let surviving AI Fleshlings do celebratory victory hops/spins during the gloat screen!
                    if (ent.alive && ent.isAI) {
                        ent.yaw += dt * 1.4;
                        if (ent.onGround && Math.sin(elapsed * 6.5 + i * 1.9) > 0.75) {
                            this.stepEntityPhysics(ent, 0, 0, true, dt);
                        } else {
                            this.stepEntityPhysics(ent, 0, 0, false, dt);
                        }
                    }

                    // If this Fleshling fell into the void, show their last island overlook
                    const focusX = ent.position.x;
                    const focusY = ent.deathType === 'VOID_DOOM' ? 2.0 : ent.position.y;
                    const focusZ = ent.position.z;

                    const crownBoost = ent.alive ? Math.min(15, ent.crownCount || 0) * 0.14 : 0;
                    const pivot = new THREE.Vector3(
                        focusX,
                        focusY + (ent.alive ? 0.82 + crownBoost * 0.45 : 0.35),
                        focusZ
                    );
                    const swingAngle = ent.yaw + Math.sin(elapsed * 1.3 + i * 0.85) * 0.48;
                    const frontX = -Math.sin(swingAngle);
                    const frontZ = -Math.cos(swingAngle);
                    const dist = 2.55 + crownBoost * 1.1;
                    this.gloatCamera.position.set(
                        pivot.x + frontX * dist,
                        pivot.y + (ent.alive ? 0.32 + crownBoost * 0.2 : 0.95),
                        pivot.z + frontZ * dist
                    );
                    this.gloatCamera.lookAt(pivot);
                }

                this.renderer.render(this.scene, this.gloatCamera);
            }
            this.renderer.setScissorTest(false);
            this.renderer.setViewport(0, 0, winW, winH);
        }

        // When Gloat Timer finishes, transition to the Stat Screen!
        if (this.gloatTimer <= 0) {
            this.openStatScreen(this.gloatResult);
        }
    }

    openStatScreen(result) {
        if (!result) return;
        this.showScreen('ROUND_OVER');
        const title = document.getElementById('round-winner-title');
        const sub = document.getElementById('round-winner-subtitle');
        const isKolossMode = ((result && result.mapId) || (this.map && this.map.mapId)) === 'koloss';

        if (result.winner === 'KRATOR') {
            title.textContent = isKolossMode ? 'THE KOLOSS TRIUMPH!' : 'KRATOR TRIUMPHS!';
            sub.textContent = isKolossMode
                ? 'Every last Fleshling who dared enter the Koloss Realm was crushed beneath eternal stone!'
                : 'Every last Fleshling was hunted down and squished beneath eternal stone!';
        } else {
            title.textContent = 'FLESHLINGS SURVIVE!';
            sub.textContent = isKolossMode
                ? `${result.survivors} brave Fleshling${result.survivors === 1 ? '' : 's'} outlasted the Koloss!`
                : `${result.survivors} sneaky Fleshling${result.survivors === 1 ? '' : 's'} outlasted Krator's wrath!`;
        }

        document.getElementById('stat-survivors').textContent = `${result.survivors} / ${result.totalFleshlings}`;
        document.getElementById('stat-boulders').textContent = String(result.bouldersShattered);
        document.getElementById('stat-time-left').textContent = this.formatTime(result.timeRemaining);

        // Render Void Shards earned this round + total crystal balance
        const shardsBanner = document.getElementById('stat-shards-banner');
        if (shardsBanner && window.KVFCosmetics) {
            const C = window.KVFCosmetics;
            const award = this.lastRoundShardAward || (result.shardAwards && this.net && result.shardAwards[this.net.myId]) || { amount: 0, reason: '' };
            const totalShards = Math.max(0, parseInt(this.voidShards, 10) || 0);
            const crateCost = C.CRATE_COST || 100;
            const prog = C.getUnlockProgress(this.unlockedCosmetics);
            const readyNote = (prog.remaining > 0 && totalShards >= crateCost)
                ? ' • 📦 Ready to open a Realm Crate!'
                : '';

            shardsBanner.classList.remove('hidden');
            if (award.amount > 0) {
                shardsBanner.classList.remove('no-reward');
                shardsBanner.innerHTML =
                    `<div class="stat-shards-top">` +
                        `<span class="stat-shards-gain">+${award.amount} ${C.shardIconSvg(16)} Void Shards Earned!</span>` +
                        `<span class="stat-shards-total">Total: ${C.shardIconSvg(13)} ${totalShards.toLocaleString()}</span>` +
                    `</div>` +
                    `<div class="stat-shards-reason">${this.escapeHtml(award.reason || 'Round Victory')}${readyNote}</div>`;
            } else {
                shardsBanner.classList.add('no-reward');
                shardsBanner.innerHTML =
                    `<div class="stat-shards-top">` +
                        `<span style="color:var(--text-muted); font-size:0.8rem;">0 Void Shards this round</span>` +
                        `<span class="stat-shards-total">Total: ${C.shardIconSvg(13)} ${totalShards.toLocaleString()}</span>` +
                    `</div>` +
                    `<div class="stat-shards-reason" style="color:var(--text-muted);">Win as Krator/Koloss or survive as a Fleshling to earn Void Shards${readyNote}</div>`;
            }
        }

        // Populate Lobby Win Standings on the Stat Screen (with live speaker indicators!)
        const standingsEl = document.getElementById('stat-standings-list');
        if (standingsEl) {
            standingsEl.innerHTML = '';
            const players = [...(this.net.lobbyState.players || [])].sort((a, b) => (b.wins || 0) - (a.wins || 0));
            players.forEach(p => {
                const row = document.createElement('div');
                row.className = 'player-row' + (p.id === this.net.myId ? ' is-me' : '');
                const winsCount = p.wins || 0;
                const hasMic = p.id === this.net.myId ? !!(this.sound && this.sound.micEnabled) : !!p.micEnabled;
                const isSpeaking = p.id === this.net.myId
                    ? !!(this.sound && this.sound.micEnabled && this.sound.rawMicLevel > 0.02)
                    : !!(hasMic && (p.isSpeaking || (this.sound && this.sound.isPeerSpeaking(p.id))));
                const speakerClass = isSpeaking ? 'speaker-badge is-speaking' : (hasMic ? 'speaker-badge mic-ready' : 'speaker-badge');
                const speakerText = isSpeaking ? '🔊 TALK' : (hasMic ? '🎤 Ready' : '🔇 Off');
                const speakerBadge = `<span class="${speakerClass}" data-player-speaker="${this.escapeHtml(p.id)}" data-has-mic="${hasMic ? '1' : '0'}">${speakerText}</span>`;
                const roleLabel = p.role === 'krator' ? (isKolossMode ? 'KOLOSS' : 'KRATOR') : p.role.toUpperCase();

                row.innerHTML = `
                    <div class="player-info">
                        <span class="player-name-wrap"><strong>${this.escapeHtml(p.name)}</strong></span>
                    </div>
                    <div class="player-right-group">
                        ${speakerBadge}
                        <span class="role-badge ${p.role}">${roleLabel}</span>
                        <span class="win-badge">🏆 ${winsCount} Win${winsCount === 1 ? '' : 's'}</span>
                    </div>
                `;
                standingsEl.appendChild(row);
            });
        }
    }

    resetSleepOverlayUI() {
        const topLid = document.getElementById('sleep-eyelid-top');
        const botLid = document.getElementById('sleep-eyelid-bottom');
        const statusBox = document.getElementById('sleep-status-box');
        if (topLid) topLid.style.transform = 'translateY(-102%)';
        if (botLid) botLid.style.transform = 'translateY(102%)';
        if (statusBox) statusBox.classList.add('hidden');
    }

    updateSleepOverlayUI() {
        const topLid = document.getElementById('sleep-eyelid-top');
        const botLid = document.getElementById('sleep-eyelid-bottom');
        const statusBox = document.getElementById('sleep-status-box');
        const titleTxt = document.getElementById('sleep-title-text');
        const timerTxt = document.getElementById('sleep-timer-text');
        if (!topLid || !botLid || !statusBox) return;

        // Only transition the Krator/Koloss player's screen to black when their eyes droop closed!
        if (!this.myEntity || this.myEntity.role !== 'krator' || this.state !== 'PLAYING') {
            this.resetSleepOverlayUI();
            return;
        }

        const myK = this.myEntity;
        const giantCaps = myK.isKoloss ? 'KOLOSS' : 'KRATOR';
        let closeAmt = 0;
        if (myK.isSleeping) {
            const totalDur = myK.sleepTotalDuration || (myK.isIntroSleep ? 30.0 : 5.0);
            const elapsedSleep = Math.max(0, totalDur - myK.sleepTimer);
            if (elapsedSleep < 0.65) {
                // Eyelids droop closed over first 0.65s
                closeAmt = Math.min(1.0, elapsedSleep / 0.65);
            } else if (myK.sleepTimer < 0.65) {
                // Eyelids open back up over final 0.65s
                closeAmt = Math.max(0.0, myK.sleepTimer / 0.65);
            } else {
                closeAmt = 1.0;
            }
            statusBox.classList.remove('hidden');
            if (myK.isIntroSleep) {
                if (titleTxt) titleTxt.textContent = `${giantCaps} IS SLUMBERING (HIDE PHASE)`;
                if (timerTxt) {
                    timerTxt.textContent = `Snoring loudly • Deafened to all Realm noise • Waking up in ${Math.max(0, myK.sleepTimer).toFixed(1)}s`;
                }
            } else {
                if (titleTxt) titleTxt.textContent = `${giantCaps} IS EXHAUSTED & ASLEEP`;
                if (timerTxt) {
                    timerTxt.textContent = `Snoring loudly • Deafened to all Realm noise • Waking up in ${Math.max(0, myK.sleepTimer).toFixed(1)}s`;
                }
            }
        } else {
            statusBox.classList.add('hidden');
            // Subtle heavy-eyelid warning when exhaustion > 72%
            if (myK.exhaustion > 0.72) {
                closeAmt = ((myK.exhaustion - 0.72) / 0.28) * 0.24;
            }
        }

        topLid.style.transform = `translateY(${-102 + closeAmt * 102}%)`;
        botLid.style.transform = `translateY(${102 - closeAmt * 102}%)`;
    }

    handleHostDisconnected() {
        this.resetLobbyChatUI();
        this.showScreen('MENU');
        const err = document.getElementById('menu-error-msg');
        if (err) err.textContent = 'Disconnected from host lobby.';
    }

    /* ========================================================================
       HUD, VIGNETTES & CALM KRATOR DIRECTIONAL SOUND SENSE INDICATORS
       ======================================================================== */
    updateHUDAndSenses(dt, senseClarity, universalRingClarity = senseClarity, hiddenRippleSourceId = null) {
        const mapId = (this.map && this.map.mapId) || 'realm';
        const isMeadow = mapId === 'meadow';
        const isKolossMode = mapId === 'koloss';
        const kratorList = (this.krators && this.krators.length > 0) ? this.krators : (this.krator ? [this.krator] : []);

        // Timer & Counts
        const isOpeningSleep = this.isAnyKratorIntroSleeping();
        let maxIntroSleepTimer = 0;
        for (let i = 0; i < kratorList.length; i++) {
            const k = kratorList[i];
            if (k && k.isIntroSleep && k.isSleeping && k.sleepTimer > maxIntroSleepTimer) {
                maxIntroSleepTimer = k.sleepTimer;
            }
        }
        const timerLabelEl = document.getElementById('hud-timer-label');
        if (timerLabelEl) {
            if (isOpeningSleep) {
                timerLabelEl.textContent = `HIDE PHASE (${Math.ceil(maxIntroSleepTimer)}s)`;
                timerLabelEl.style.color = '#c084fc';
            } else {
                timerLabelEl.textContent = 'SURVIVAL TIMER';
                timerLabelEl.style.color = '';
            }
        }
        document.getElementById('hud-timer-display').textContent = this.formatTime(Math.ceil(this.roundTimer));
        const aliveCount = this.fleshlings.filter(f => f.alive).length;
        document.getElementById('hud-fleshlings-alive').textContent = `${aliveCount} / ${this.totalFleshlingsCount}`;
        const intactBoulders = this.map.boulders.filter(b => b.alive).length;
        document.getElementById('hud-boulders-left').textContent = String(intactBoulders);

        // Current Realm Location Banner
        const loc = this.map.getLocationInfo(this.camera.position);
        document.getElementById('hud-zone-name').textContent = loc.title;
        document.getElementById('hud-zone-desc').textContent = loc.sub;

        // Voice / Posture Bar & Vignettes
        const vol = this.sound.effectiveVolume;
        document.getElementById('hud-volume-fill').style.width = Math.round(vol * 100) + '%';
        document.getElementById('hud-vol-percent').textContent = Math.round(vol * 100) + '% VOL';

        // Pick which giant to display in the Exhaustion Bar UI
        const hudGiant = (this.myEntity && this.myEntity.role === 'krator')
            ? this.myEntity
            : ((this.isSpectating && this.spectatorFollowTarget && this.spectatorFollowTarget.role === 'krator')
                ? this.spectatorFollowTarget
                : this.krator);

        const exhContainer = document.getElementById('hud-exhaustion-container');
        const exhFill = document.getElementById('hud-exhaustion-fill');
        const exhVal = document.getElementById('hud-exhaustion-val');
        const exhTitle = document.getElementById('hud-exhaustion-title');
        if (exhContainer && hudGiant) {
            const showExh = (this.myEntity && this.myEntity.role === 'krator') || this.isSpectating;
            exhContainer.classList.toggle('hidden', !showExh);
            const exhPct = Math.round((hudGiant.exhaustion || 0) * 100);
            if (exhFill) exhFill.style.width = `${exhPct}%`;
            if (hudGiant.isSleeping) {
                if (exhTitle) {
                    exhTitle.textContent = hudGiant.isIntroSleep
                        ? 'OPENING SLUMBER (SNORING & DEAFENED)'
                        : 'SLEEPING (SNORING & DEAFENED)';
                }
                if (exhVal) exhVal.textContent = `${hudGiant.sleepTimer.toFixed(1)}s`;
            } else {
                if (exhTitle) exhTitle.textContent = hudGiant.isKoloss ? 'KOLOSS EXHAUSTION' : 'KRATOR EXHAUSTION';
                if (exhVal) exhVal.textContent = `${exhPct}%`;
            }
        }

        const badge = document.getElementById('hud-posture-badge');
        const desc = document.getElementById('hud-posture-desc');
        const rageVig = document.getElementById('rage-vignette');
        const calmVig = document.getElementById('calm-sense-vignette');
        const dangerVig = document.getElementById('danger-vignette');
        const invisVig = document.getElementById('invis-vignette');
        const morphVig = document.getElementById('morph-vignette');
        const wiggleBanner = document.getElementById('grabbed-wiggle-banner');

        const showInvisVig = !this.isSpectating && this.myEntity && this.myEntity.role === 'fleshling' && this.myEntity.isInvisible;
        if (invisVig) invisVig.style.opacity = showInvisVig ? '0.92' : '0';

        const showMorphVig = !this.isSpectating && this.myEntity && this.myEntity.role === 'fleshling' && this.myEntity.isMorphed;
        if (morphVig) morphVig.style.opacity = showMorphVig ? '0.86' : '0';

        // Live Morphling Aim-to-Select Target Reticle & Hint Pill
        const morphHintEl = document.getElementById('morph-target-hint');
        const crosshairEl = document.getElementById('crosshair');
        const canAimMorph = !this.isSpectating && this.myEntity && this.myEntity.alive &&
            this.myEntity.role === 'fleshling' && this.myEntity.loadout === 'morph' &&
            !this.myEntity.isMorphed && !this.myEntity.heldByKrator && !this.myEntity.isThrown &&
            (this.myEntity.invisUsesLeft || 0) > 0 && (this.myEntity.abilityCooldown || 0) <= 0;
        this.morphAimTarget = canAimMorph ? this.findMorphTarget(this.myEntity.position, this.camYaw, this.camPitch) : null;
        if (crosshairEl) crosshairEl.classList.toggle('morph-locked', !!this.morphAimTarget);
        if (morphHintEl) {
            if (this.morphAimTarget) {
                const keyTxt = this.isMobileTouch ? 'Tap MORPH' : '[E / RMB] Morph';
                const nextHint = `🎭 ${keyTxt} → ${this.morphAimTarget.label}`;
                if (morphHintEl.textContent !== nextHint) morphHintEl.textContent = nextHint;
                morphHintEl.classList.remove('hidden');
            } else {
                morphHintEl.classList.add('hidden');
            }
        }

        const showWiggleBanner = !this.isSpectating && this.myEntity && this.myEntity.role === 'fleshling' && this.myEntity.heldByKrator;
        if (wiggleBanner) {
            wiggleBanner.classList.toggle('hidden', !showWiggleBanner);
            if (showWiggleBanner) {
                const rem = Math.max(0, this.myEntity.heldTimer || 0);
                const giantCaps = isKolossMode ? 'KOLOSS' : 'KRATOR';
                const nextHtml = this.isMobileTouch
                    ? `GRABBED BY ${giantCaps}! Tap <strong>WIGGLE!</strong> rapidly (${rem.toFixed(1)}s)`
                    : `GRABBED BY ${giantCaps}! Press <span class="key-cap">SPACE</span> or <span class="key-cap">LMB</span> rapidly to Wiggle Free! (${rem.toFixed(1)}s)`;
                if (this._lastWiggleBannerHtml !== nextHtml) {
                    this._lastWiggleBannerHtml = nextHtml;
                    wiggleBanner.innerHTML = nextHtml;
                }
            }
        }

        if (this.isSpectating) {
            rageVig.style.opacity = '0';
            calmVig.style.opacity = '0';
            dangerVig.style.opacity = '0';

            const refK = hudGiant || this.krator;
            const kVol = refK ? Math.round(refK.rageBlend * 100) : 0;
            const kState = refK ? refK.postureState : 'CALM';
            const giantLabel = isKolossMode ? `KOLOSS (${kratorList.length})` : 'KRATOR';
            document.getElementById('hud-volume-fill').style.width = kVol + '%';
            document.getElementById('hud-vol-percent').textContent = `FLY SPD ${Math.round(this.spectatorSpeed)} • ${giantLabel} ${kVol}%`;

            badge.textContent = `SPECTATOR FREE CAM (${giantLabel}: ${kState})`;
            badge.style.color = '#38bdf8';
            desc.textContent = isKolossMode
                ? 'Observing all sound ripples & entity tags • Press [1] Cycle Koloss or [2] Cycle Fleshlings'
                : 'Observing all sound ripples & entity tags • Press [1] Krator or [2] Cycle Fleshlings';
        } else if (this.myEntity && this.myEntity.role === 'krator') {
            const myK = this.myEntity;
            const r = myK.isKoloss ? Math.min(0.62, myK.rageBlend * 0.62) : myK.rageBlend;
            rageVig.style.opacity = String(Math.max(0, (r - 0.3) / 0.7));
            calmVig.style.opacity = String(senseClarity * 0.85);
            dangerVig.style.opacity = '0';

            const maxT = myK.tremorUsesMax || 0;
            const leftT = myK.tremorUsesLeft || 0;
            const tremorHint = maxT <= 0
                ? ''
                : (myK.isTremorActive
                    ? ` • TREMOR SENSE (${myK.tremorTimer.toFixed(1)}s)`
                    : (leftT > 0
                        ? ` • [E/RMB] 3s Tremor (${leftT}/${maxT})`
                        : ` • Tremor Used (0/${maxT})`));

            const heldTypeLabel = myK.heldItem
                ? (myK.heldItem.type === 'boulder' && isMeadow ? 'TREE' : myK.heldItem.type.toUpperCase())
                : '';
            const heldHint = (myK.heldItem
                ? ` • HOLDING ${heldTypeLabel} (Click to Throw!)`
                : ' • LMB Grab') + tremorHint;
            const obstacleWord = isMeadow ? 'tree' : 'boulder';

            if (myK.isSleeping) {
                badge.textContent = myK.isIntroSleep
                    ? `SLUMBERING — HIDE PHASE (${myK.sleepTimer.toFixed(1)}s)`
                    : `ASLEEP & DEAFENED (${myK.sleepTimer.toFixed(1)}s)`;
                badge.style.color = '#c084fc';
                desc.textContent = myK.isIntroSleep
                    ? 'Snoring loudly! Fleshlings have 30s to scatter & hide — you are deafened until you wake up...'
                    : 'Exhaustion maxed out! Snoring loudly & deafened to all Realm noise while recovering energy...';
            } else if (myK.isTremorActive) {
                badge.textContent = `TREMOR SENSE ACTIVE (${myK.tremorTimer.toFixed(1)}s)`;
                badge.style.color = '#fbbf24';
                desc.textContent = 'Seismic pulse active! All living Fleshlings are pinging their exact locations for 3 seconds!';
            } else if (myK.postureState === 'CALM') {
                badge.textContent = 'CALM & OBSERVANT (UPRIGHT)';
                badge.style.color = 'var(--accent-calm)';
                desc.textContent = 'Upright stance • Exhaustion cooling down • Acute sound ripple detection' + heldHint;
            } else if (myK.isKoloss) {
                const topSpeedReached = myK.rageBlend >= 0.75;
                badge.textContent = topSpeedReached
                    ? 'KOLOSS GRUMBLE PURSUIT (MAX SPEED)'
                    : 'KOLOSS GRUMBLING (HUNCHED PURSUIT)';
                badge.style.color = 'var(--accent-grumble)';
                desc.textContent = 'Bipedal Grumble speed (outruns sprinting Fleshlings • No All-4s Rage) • Smashes boulders (+5% exh)' + heldHint;
            } else if (myK.postureState === 'GRUMBLE') {
                badge.textContent = 'GRUMBLING (HUNCHED MOMENTUM)';
                badge.style.color = 'var(--accent-grumble)';
                desc.textContent = `Hunched forward • Faster pursuit & ${obstacleWord} smashing (+5% exh) • Exhaustion building` + heldHint;
            } else {
                badge.textContent = 'ALL-OUT GORILLA RAGE (ALL 4s)';
                badge.style.color = 'var(--accent-rage)';
                desc.textContent = `Galloping on all 4s! Crushing everything (+5% exh/${obstacleWord}) • High Exhaustion buildup!` + heldHint;
            }
        } else if (this.myEntity && this.myEntity.role === 'fleshling') {
            rageVig.style.opacity = '0';
            calmVig.style.opacity = '0';

            // Proximity danger vignette & oppressive screen tremor from the nearest awake Krator/Koloss!
            const nearestAwakeK = this.getNearestKrator(this.myEntity.position, true);
            const allSleeping = this.areAllKratorsSleeping();
            const distToKrator = nearestAwakeK ? this.myEntity.position.distanceTo(nearestAwakeK.position) : 999;
            const danger = (!nearestAwakeK || allSleeping) ? 0 : Math.max(0, 1 - distToKrator / 38);
            const kVoiceIntensity = nearestAwakeK ? Math.max(nearestAwakeK.volume || 0, nearestAwakeK.rageBlend || 0) : 0;
            dangerVig.style.opacity = String(Math.min(0.92, danger * (0.68 + kVoiceIntensity * 0.32)));
            if (danger > 0.15 && kVoiceIntensity > 0.22) {
                this.cameraShake = Math.max(this.cameraShake, danger * kVoiceIntensity * 0.16);
            }

            const maxI = this.myEntity.invisUsesMax || 0;
            const leftI = this.myEntity.invisUsesLeft || 0;
            const cd = this.myEntity.abilityCooldown || 0;
            const myLoadout = this.myEntity.loadout || 'invis';
            const obsWord = isMeadow ? 'Tree' : 'Boulder';
            let powerHint = '';
            if (maxI <= 0) {
                powerHint = ' • Power Disabled';
            } else if (myLoadout === 'morph') {
                const aimLbl = this.morphAimTarget ? ` → ${this.morphAimTarget.label}` : ' (Aim at prop)';
                powerHint = this.myEntity.isMorphed
                    ? ' • [E/RMB] Un-Morph'
                    : (cd > 0 && leftI > 0
                        ? ` • Morph CD (${cd.toFixed(1)}s)`
                        : (leftI > 0 ? ` • [E/RMB] Morph${aimLbl} (${leftI}/${maxI})` : ` • Morph Used (0/${maxI})`));
            } else if (myLoadout === 'rocket') {
                powerHint = this.myEntity.rocketTimer > 0
                    ? ' • 🚀 ACCELERATING!'
                    : (cd > 0 && leftI > 0
                        ? ` • Launch CD (${cd.toFixed(1)}s)`
                        : (leftI > 0 ? ` • [E/RMB] Rocket Launch (${leftI}/${maxI})` : ` • Launch Used (0/${maxI})`));
            } else if (myLoadout === 'litter') {
                powerHint = leftI <= 0
                    ? ` • No ${obsWord}s Left (0/${maxI})`
                    : (cd > 0
                        ? ` • Drop CD (${cd.toFixed(1)}s) • ${leftI}/${maxI}`
                        : ` • [E/RMB] Drop ${obsWord} In Front (${leftI}/${maxI})`);
            } else {
                powerHint = this.myEntity.isInvisible
                    ? ` • INVISIBLE (${this.myEntity.invisTimer.toFixed(1)}s left)`
                    : (cd > 0 && leftI > 0
                        ? ` • Invis CD (${cd.toFixed(1)}s) • ${leftI}/${maxI}`
                        : (leftI > 0 ? ` • [E/RMB] 5s Invis (${leftI}/${maxI})` : ` • Invis Used (0/${maxI})`));
            }
            const invisHint = powerHint;
            const giantLabel = isKolossMode ? 'THE KOLOSS' : 'KRATOR';
            const flowerCover = (isMeadow && this.myEntity.isCrouching && this.map.getFlowerPatchCover)
                ? this.map.getFlowerPatchCover(this.myEntity.position.x, this.myEntity.position.z, this.myEntity.hatColor, true)
                : null;

            if (this.myEntity.heldByKrator) {
                badge.textContent = `GRABBED BY ${giantLabel}!`;
                badge.style.color = 'var(--accent-rage)';
                desc.textContent = `${isKolossMode ? 'A Koloss' : 'Krator'} picked you up! Brace yourself for the throw!` + invisHint;
            } else if (this.myEntity.isThrown) {
                badge.textContent = 'FLYING THROUGH THE AIR!';
                badge.style.color = 'var(--accent-grumble)';
                desc.textContent = `${isKolossMode ? 'A Koloss' : 'Krator'} threw you! Pray for a shallow landing!` + invisHint;
            } else if (this.myEntity.rocketTimer > 0) {
                badge.textContent = '🚀 LAUNCHING — STEER WITH LOOK!';
                badge.style.color = '#fb923c';
                desc.textContent = 'Accelerating in the direction you look! Turn camera to curve your flight path!' + invisHint;
            } else if (this.myEntity.isMorphed) {
                const propNames = { boulder: 'BOULDER', spike: 'STONE SPIKE', crystal: 'CRYSTAL', obelisk: 'OBELISK', tree: 'TREE', flower: 'FLOWER', toadstool: 'TOADSTOOL' };
                const creepPct = Math.max(0, Math.round((1 - (this.myEntity.morphMoveDist || 0) / (this.myEntity.morphMaxMoveDist || 5.5)) * 100));
                badge.textContent = `🎭 ${propNames[this.myEntity.morphPropType] || 'PROP'} • ${creepPct}% CREEP`;
                badge.style.color = '#c4b5fd';
                desc.textContent = 'Disguised! Turning your camera rotates your prop — stay still! Creeping far, sprinting, jumping, or [E/RMB] reverts you!';
            } else if (this.myEntity.isInvisible) {
                badge.textContent = `INVISIBLE CLOAK (${this.myEntity.invisTimer.toFixed(1)}s)`;
                badge.style.color = '#38bdf8';
                desc.textContent = 'Visually cloaked for 5s & immune to LMB grab! Careful: you STILL make noise normally & can still be crushed!';
            } else if (allSleeping) {
                const maxSleep = kratorList.reduce((m, k) => (k && k.isSleeping ? Math.max(m, k.sleepTimer || 0) : m), 0);
                badge.textContent = isOpeningSleep
                    ? `HIDE PHASE — ${giantLabel} SNORING (${Math.ceil(maxSleep)}s)`
                    : `${giantLabel} ASLEEP & SNORING (${maxSleep.toFixed(1)}s)`;
                badge.style.color = '#c084fc';
                desc.textContent = (isOpeningSleep
                    ? `Hear the snoring? ${isKolossMode ? 'The Koloss are' : 'Krator is'} asleep & deafened for 30s — sprint freely to find a hiding spot!`
                    : `${isKolossMode ? 'All Koloss exhausted themselves and are' : 'Krator exhausted himself! He is'} snoring & deafened — relocate while asleep!`) + invisHint;
            } else if (this.myEntity.isSprinting) {
                if (isMeadow) {
                    badge.textContent = 'SPRINTING (SILENT IN MEADOW!)';
                    badge.style.color = '#4ade80';
                    desc.textContent = 'Native Realm bonus: sprinting emits NO sound rings in The Meadow! (Jumping & squeaking still emit rings)' + invisHint;
                } else {
                    badge.textContent = 'SPRINTING (EMITS NOISE RINGS!)';
                    badge.style.color = 'var(--accent-rage)';
                    desc.textContent = `Fast getaway, but sprinting & jumping emit sound rings that Calm ${isKolossMode ? 'Koloss' : 'Krator'} can track!` + invisHint;
                }
            } else if (vol > 0.25) {
                badge.textContent = 'SPEAKING (PROXIMITY VOICE)';
                badge.style.color = 'var(--accent-grumble)';
                desc.textContent = `No noise rings emitted, but ${isKolossMode ? 'Koloss' : 'Krator'} & nearby Fleshlings can hear your voice when close!` + invisHint;
            } else if (this.myEntity.isCrouching) {
                if (flowerCover && flowerCover.inPatch) {
                    if (flowerCover.colorMatch) {
                        badge.textContent = 'CAMOUFLAGED IN MATCHING FLOWERS!';
                        badge.style.color = '#4ade80';
                        desc.textContent = 'Your hat matches these flowers! Blending right into the flower patch — stay crouched & quiet!' + invisHint;
                    } else {
                        badge.textContent = 'HIDDEN IN FLOWER PATCH';
                        badge.style.color = '#a3e635';
                        desc.textContent = 'Crouching inside flowers conceals you (find a flower patch matching your hat color for maximum camouflage!)' + invisHint;
                    }
                } else {
                    badge.textContent = 'CROUCHING & SILENT';
                    badge.style.color = '#4ade80';
                    desc.textContent = 'Low profile behind cover • Completely silent • Press C, Sprint, or Jump to stand' + invisHint;
                }
            } else {
                badge.textContent = 'SNEAKING (QUIET)';
                badge.style.color = 'var(--accent-calm)';
                desc.textContent = isMeadow
                    ? 'Silent walking & sprinting in The Meadow! Crouch inside hat-colored flower patches to hide!' + invisHint
                    : 'No noise rings while walking • Proximity voice audible when close • Press C to toggle crouch' + invisHint;
            }
        }

        // Render Universal 3D Projected Sound Markers & Edge Arrows (and Nametags for Spectators)
        this.renderSoundSenseIndicators(dt, universalRingClarity, hiddenRippleSourceId);
    }

    renderSoundSenseIndicators(dt, ringClarity, hiddenSourceId = null) {
        const worldLayer = document.getElementById('world-markers-layer');
        const edgeLayer = document.getElementById('sound-indicators-layer');
        worldLayer.innerHTML = '';
        edgeLayer.innerHTML = '';

        const halfW = window.innerWidth * 0.5;
        const halfH = window.innerHeight * 0.5;

        // If Spectating, render floating 3D nametags above ALL Krators/Koloss and all living Fleshlings!
        if (this.isSpectating) {
            const projectEntityTag = (ent, offsetY, labelText, dotColor, borderColor) => {
                if (!ent || !ent.alive) return;
                const worldPos = ent.position.clone().add(new THREE.Vector3(0, offsetY, 0));
                const proj = worldPos.project(this.camera);
                if (proj.z >= 1.0) return;
                const sx = (proj.x * halfW) + halfW;
                const sy = -(proj.y * halfH) + halfH;
                if (sx < 20 || sx > window.innerWidth - 20 || sy < 20 || sy > window.innerHeight - 20) return;

                const tag = document.createElement('div');
                tag.className = 'player-nametag';
                tag.style.left = sx + 'px';
                tag.style.top = sy + 'px';
                if (borderColor) tag.style.borderColor = borderColor;
                tag.innerHTML = `<span class="nametag-mic-dot" style="background:${dotColor}; box-shadow:0 0 6px ${dotColor};"></span><span>${this.escapeHtml(labelText)}</span>`;
                worldLayer.appendChild(tag);
            };

            const kratorList = (this.krators && this.krators.length > 0) ? this.krators : (this.krator ? [this.krator] : []);
            kratorList.forEach(k => {
                if (!k) return;
                const kCol = k.postureState === 'RAGE' ? '#ef4444' : k.postureState === 'GRUMBLE' ? '#f59e0b' : k.postureState === 'SLEEPING' ? '#c084fc' : '#4deeea';
                const kSpk = (!k.isAI && ((k.volume > 0.06) || (this.sound && this.sound.isPeerSpeaking(k.id)))) ? ' 🔊' : '';
                projectEntityTag(k, 7.6, `${k.name}${kSpk} • ${k.postureState}`, kCol, kCol);
            });
            this.fleshlings.forEach(f => {
                if (!f.alive) return;
                const fSpk = (!f.isAI && ((f.volume > 0.05) || (this.sound && this.sound.isPeerSpeaking(f.id)))) ? ' 🔊' : '';
                const st = f.isInvisible
                    ? `INVISIBLE ${f.invisTimer.toFixed(1)}s`
                    : (f.isMorphed
                        ? `MORPHED: ${(f.morphPropType || 'prop').toUpperCase()}`
                        : (f.rocketTimer > 0
                            ? 'ROCKET!'
                            : (f.isCrouching ? 'Hiding' : (f.isSprinting ? 'Sprinting' : 'Moving'))));
                const tagBorder = f.isInvisible ? '#38bdf8' : (f.isMorphed ? '#a78bfa' : (f.rocketTimer > 0 ? '#fb923c' : 'rgba(255,255,255,0.25)'));
                projectEntityTag(f, f.isMorphed && f.morphPropType === 'tree' ? 4.8 : 1.65, `${f.name}${fSpk} (${st})`, f.hatColor, tagBorder);
            });
        }

        // Update ping ages
        for (let i = this.uiSoundPings.length - 1; i >= 0; i--) {
            this.uiSoundPings[i].age += dt;
            if (this.uiSoundPings[i].age >= this.uiSoundPings[i].maxAge) {
                this.uiSoundPings.splice(i, 1);
            }
        }

        if (ringClarity <= 0.05) return;

        const myId = this.myEntity ? this.myEntity.id : null;

        this.uiSoundPings.forEach(ping => {
            // Hide Krator/Koloss's own noise rings from himself
            if (hiddenSourceId && ping.sourceId === hiddenSourceId) return;

            const lifeAlpha = (1 - ping.age / ping.maxAge) * ringClarity;
            if (lifeAlpha <= 0.04) return;

            let colorHex = '#4deeea';
            if (ping.label === 'TREMOR') {
                colorHex = '#fbbf24';
            } else if (ping.label === 'SNORE') {
                colorHex = '#c084fc';
            } else if (ping.label === 'GRUMBLE' || ping.label === 'SQUEAK') {
                colorHex = '#f59e0b';
            } else if (ping.sourceRole === 'krator' || ping.label === 'RAGE' || ping.label === 'SQUISHED' || ping.intensity > 0.65) {
                colorHex = '#f87171';
            } else if (ping.intensity > 0.5) {
                colorHex = '#f59e0b';
            }

            const dist = Math.round(this.camera.position.distanceTo(ping.origin));
            const proj = ping.origin.clone().add(new THREE.Vector3(0, 0.8, 0)).project(this.camera);

            const isInFront = proj.z < 1.0;
            const screenX = (proj.x * halfW) + halfW;
            const screenY = -(proj.y * halfH) + halfH;
            const onScreen = isInFront && screenX > 40 && screenX < window.innerWidth - 40 && screenY > 40 && screenY < window.innerHeight - 40;
            const isOwnNearbyPing = !!(myId && ping.sourceId === myId && dist <= 5);

            if (onScreen || isOwnNearbyPing) {
                const marker = document.createElement('div');
                marker.className = 'world-sound-marker';
                const size = 28 + (ping.age / ping.maxAge) * (45 + ping.intensity * 55);
                marker.style.width = size + 'px';
                marker.style.height = size + 'px';
                marker.style.left = (onScreen ? screenX : halfW) + 'px';
                marker.style.top = (onScreen ? screenY : window.innerHeight * 0.78) + 'px';
                marker.style.opacity = String(lifeAlpha);
                marker.style.borderColor = colorHex;
                marker.style.color = colorHex;
                marker.style.boxShadow = `0 0 16px ${colorHex}aa, inset 0 0 10px ${colorHex}55`;
                marker.textContent = isOwnNearbyPing ? `YOUR ${ping.label}` : `${ping.label} ${dist}m`;
                worldLayer.appendChild(marker);
            } else {
                // Render directional arrow around screen perimeter pointing toward the noise!
                const dx = ping.origin.x - this.camera.position.x;
                const dz = ping.origin.z - this.camera.position.z;
                const angleToTarget = Math.atan2(-dx, -dz);
                const relAngle = angleToTarget - this.camYaw;

                const radius = Math.min(halfW, halfH) * 0.78;
                const ex = halfW - Math.sin(relAngle) * radius;
                const ey = halfH - Math.cos(relAngle) * radius;

                const edgeEl = document.createElement('div');
                edgeEl.className = 'sound-edge-ping';
                edgeEl.style.left = ex + 'px';
                edgeEl.style.top = ey + 'px';
                edgeEl.style.opacity = String(lifeAlpha);
                edgeEl.style.transform = `rotate(${-relAngle}rad)`;
                edgeEl.innerHTML = `<div class="sound-edge-arrow" style="border-bottom-color:${colorHex}; filter:drop-shadow(0 0 10px ${colorHex});"></div>`;
                edgeLayer.appendChild(edgeEl);
            }
        });
    }

    formatTime(totalSec) {
        const m = Math.floor(totalSec / 60);
        const s = totalSec % 60;
        return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
    }
}

window.addEventListener('DOMContentLoaded', () => {
    window.gameApp = new GameApp();
});
