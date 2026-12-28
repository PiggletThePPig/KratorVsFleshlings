/* ============================================================================
   AUDIO.JS - Microphone Analyzer, Proximity 3D Voice & Procedural Spatial SFX
   ============================================================================ */

class SoundSystem {
    constructor() {
        this.ctx = null;
        this.micStream = null;
        this.micSource = null;
        this.analyser = null;
        this.timeDomainData = null;
        this.micEnabled = false;
        this.selectedDeviceId = '';

        // Mic loopback test node ("Hear Myself")
        this.micTestLoopback = false;
        this.loopbackGainNode = null;

        // Calibration settings
        this.micGain = 2.0;
        this.noiseGate = 0.03;
        this.masterOutputVolume = 1.0;

        // Volume state (0.0 to 1.0)
        this.rawUngatedMicRms = 0;
        this.rawMicLevel = 0;
        this.smoothedMicLevel = 0;
        this.scrollBaseVolume = 0;
        this.keyHoldVolume = 0;
        this.burstVolume = 0;
        this.effectiveVolume = 0;

        // Peer 3D voice nodes: Map<peerId, { source, preGain, peerAnalyser, peerData, bassBoost, panner, gain, compressor, audioEl, stream }>
        this.peerVoiceNodes = new Map();
        // Each player's personal micGain setting (default 2.0) synced across the network
        this.peerMicGains = new Map();
        // Network-reported speaking activity per peerId (supplements WebRTC stream RMS analyzer)
        this.peerSpeakingMap = new Map();

        // Ambient wind node
        this.ambientStarted = false;
        this.ambientGain = null;
        this.lastRoarSfxTime = 0;
        this.lastSqueakSfxTime = 0;
        this.deafenedToFleshlings = false;
        this.kratorSleepDeafened = false;

        // Global Krator Snore state
        this.snoreTimer = 0;
        this.wasKratorSleeping = false;
        this.activeSnoreGain = null;
    }

    ensureContext() {
        if (!this.ctx) {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioCtx();
        }
        if (this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
        if (!this.ambientStarted && this.ctx.state === 'running') {
            this.startAmbientWind();
        }
    }

    async listAudioInputDevices() {
        if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
        try {
            const devices = await navigator.mediaDevices.enumerateDevices();
            return devices.filter(d => d.kind === 'audioinput');
        } catch (e) {
            return [];
        }
    }

    async selectAudioInputDevice(deviceId) {
        this.selectedDeviceId = deviceId || '';
        if (this.micEnabled) {
            // Restart microphone stream using the newly selected input device
            await this.enableMicrophoneWithCurrentDevice();
            return true;
        }
        return false;
    }

    async enableMicrophoneWithCurrentDevice() {
        this.ensureContext();
        if (this.micStream) {
            this.micStream.getTracks().forEach(t => t.stop());
            this.micStream = null;
        }
        if (this.micSource) {
            try { this.micSource.disconnect(); } catch (e) {}
            this.micSource = null;
        }
        if (this.loopbackGainNode) {
            try { this.loopbackGainNode.disconnect(); } catch (e) {}
            this.loopbackGainNode = null;
        }

        const audioConstraints = {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true
        };
        if (this.selectedDeviceId) {
            audioConstraints.deviceId = { exact: this.selectedDeviceId };
        }

        try {
            let stream;
            try {
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: audioConstraints,
                    video: false
                });
            } catch (deviceErr) {
                // Fallback to default device if exact deviceId is no longer available
                stream = await navigator.mediaDevices.getUserMedia({
                    audio: {
                        echoCancellation: true,
                        noiseSuppression: true,
                        autoGainControl: true
                    },
                    video: false
                });
            }
            this.micStream = stream;
            const audioTrack = stream.getAudioTracks()[0];
            if (audioTrack && audioTrack.getSettings) {
                const settings = audioTrack.getSettings();
                if (settings && settings.deviceId) {
                    this.selectedDeviceId = settings.deviceId;
                }
            }
            this.micSource = this.ctx.createMediaStreamSource(stream);
            this.analyser = this.ctx.createAnalyser();
            this.analyser.fftSize = 512;
            this.analyser.smoothingTimeConstant = 0.6;
            this.timeDomainData = new Float32Array(this.analyser.fftSize);
            this.micSource.connect(this.analyser);

            this.loopbackGainNode = this.ctx.createGain();
            this.loopbackGainNode.gain.value = 0;
            this.micSource.connect(this.loopbackGainNode);
            this.loopbackGainNode.connect(this.ctx.destination);

            this.micEnabled = true;
            return true;
        } catch (err) {
            console.warn('Microphone access denied or unavailable:', err);
            this.micEnabled = false;
            this.rawMicLevel = 0;
            this.rawUngatedMicRms = 0;
            return false;
        }
    }

    async toggleMicrophone() {
        this.ensureContext();
        if (this.micEnabled && this.micStream) {
            this.micStream.getTracks().forEach(t => t.stop());
            this.micStream = null;
            this.micEnabled = false;
            this.rawMicLevel = 0;
            this.rawUngatedMicRms = 0;
            this.setMicLoopback(false);
            return false;
        }
        return await this.enableMicrophoneWithCurrentDevice();
    }

    setMicLoopback(enabled) {
        this.ensureContext();
        this.micTestLoopback = !!(enabled && this.micEnabled);
        if (this.loopbackGainNode) {
            this.loopbackGainNode.gain.value = this.micTestLoopback ? (this.micGain / 2.0) * this.masterOutputVolume : 0;
        }
        return this.micTestLoopback;
    }

    setMasterOutputVolume(val) {
        this.masterOutputVolume = Math.max(0.1, Math.min(2.0, Number(val) || 1.0));
        this.peerVoiceNodes.forEach((_, peerId) => {
            const node = this.peerVoiceNodes.get(peerId);
            if (node && node.preGain) {
                node.preGain.gain.value = this.getPeerGainMultiplier(peerId);
            }
        });
    }

    playAudioTestTone() {
        this.ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const notes = [
            { freq: 440, pan: -0.75, start: 0.0, dur: 0.22 },
            { freq: 554.37, pan: 0.75, start: 0.24, dur: 0.22 },
            { freq: 659.25, pan: 0.0, start: 0.48, dur: 0.38 }
        ];
        notes.forEach(n => {
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(n.freq, now + n.start);
            const peak = 0.22 * this.masterOutputVolume;
            g.gain.setValueAtTime(0.0001, now + n.start);
            g.gain.exponentialRampToValueAtTime(Math.max(0.01, peak), now + n.start + 0.03);
            g.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
            if (this.ctx.createStereoPanner) {
                const sp = this.ctx.createStereoPanner();
                sp.pan.setValueAtTime(n.pan, now + n.start);
                osc.connect(g);
                g.connect(sp);
                sp.connect(this.ctx.destination);
            } else {
                osc.connect(g);
                g.connect(this.ctx.destination);
            }
            osc.start(now + n.start);
            osc.stop(now + n.start + n.dur + 0.02);
        });
    }

    updateVolume(dt, inputState) {
        // 1. Read real microphone RMS
        let targetMic = 0;
        let rawRms = 0;
        if (this.micEnabled && this.analyser && this.timeDomainData) {
            this.analyser.getFloatTimeDomainData(this.timeDomainData);
            let sumSq = 0;
            for (let i = 0; i < this.timeDomainData.length; i++) {
                const s = this.timeDomainData[i];
                sumSq += s * s;
            }
            rawRms = Math.sqrt(sumSq / this.timeDomainData.length);
            const gated = Math.max(0, rawRms - this.noiseGate);
            targetMic = Math.min(1.0, gated * this.micGain * 3.2);
        }
        this.rawUngatedMicRms = rawRms;
        this.rawMicLevel = targetMic;

        // If Mic Loopback Test ("Hear Myself") is active, gate loopback gain by noiseGate so player hears exact gated result!
        if (this.loopbackGainNode) {
            if (this.micTestLoopback && this.micEnabled && rawRms > this.noiseGate) {
                this.loopbackGainNode.gain.value = (this.micGain / 2.0) * this.masterOutputVolume;
            } else {
                this.loopbackGainNode.gain.value = 0;
            }
        }

        // Smooth attack / release for natural posture responsiveness
        const attackRate = 12.0;
        const releaseRate = 3.8;
        const rate = targetMic > this.smoothedMicLevel ? attackRate : releaseRate;
        this.smoothedMicLevel += (targetMic - this.smoothedMicLevel) * Math.min(1, dt * rate);

        // 2. Keyboard / Mouse fallback volume simulation
        let targetKeyVol = 0;
        if (inputState) {
            if (inputState.holdRage) {
                targetKeyVol = 0.92;
            } else if (inputState.holdGrumble) {
                targetKeyVol = 0.46;
            }
        }
        const keyRate = targetKeyVol > this.keyHoldVolume ? 8.0 : 4.0;
        this.keyHoldVolume += (targetKeyVol - this.keyHoldVolume) * Math.min(1, dt * keyRate);

        // Decay burst volume
        if (this.burstVolume > 0) {
            this.burstVolume = Math.max(0, this.burstVolume - dt * 1.8);
        }

        this.effectiveVolume = Math.min(
            1.0,
            Math.max(this.smoothedMicLevel, this.keyHoldVolume, this.scrollBaseVolume, this.burstVolume)
        );

        return this.effectiveVolume;
    }

    triggerVoiceBurst(amount = 0.85) {
        this.ensureContext();
        this.burstVolume = Math.max(this.burstVolume, amount);
    }

    adjustScrollVolume(deltaY) {
        const step = deltaY < 0 ? 0.08 : -0.08;
        this.scrollBaseVolume = Math.max(0, Math.min(1, this.scrollBaseVolume + step));
    }

    // Update 3D WebAudio Listener to match player's camera
    updateListener(camera) {
        if (!this.ctx || !camera) return;
        const listener = this.ctx.listener;
        const pos = camera.position;
        this.listenerPos = { x: pos.x, y: pos.y, z: pos.z };
        const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
        const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);

        if (listener.positionX) {
            listener.positionX.value = pos.x;
            listener.positionY.value = pos.y;
            listener.positionZ.value = pos.z;
            listener.forwardX.value = forward.x;
            listener.forwardY.value = forward.y;
            listener.forwardZ.value = forward.z;
            listener.upX.value = up.x;
            listener.upY.value = up.y;
            listener.upZ.value = up.z;
        } else if (listener.setPosition) {
            listener.setPosition(pos.x, pos.y, pos.z);
            listener.setOrientation(forward.x, forward.y, forward.z, up.x, up.y, up.z);
        }
    }

    getPeerGainMultiplier(peerId) {
        const g = this.peerMicGains.get(peerId);
        const val = (typeof g === 'number' && !isNaN(g)) ? g : 2.0;
        // 2.0 is the default Mic Gain slider setting (1.0x multiplier); scaled by listener's masterOutputVolume
        return Math.max(0.1, Math.min(5.0, (val / 2.0) * (this.masterOutputVolume || 1.0)));
    }

    setPeerMicGain(peerId, micGain) {
        if (!peerId || typeof micGain !== 'number' || isNaN(micGain)) return;
        const clamped = Math.max(0.2, Math.min(8.0, micGain));
        this.peerMicGains.set(peerId, clamped);
        const node = this.peerVoiceNodes.get(peerId);
        if (node && node.preGain) {
            node.preGain.gain.value = this.getPeerGainMultiplier(peerId);
        }
    }

    setPeerNetworkSpeaking(peerId, isSpeaking) {
        if (!peerId) return;
        if (isSpeaking) {
            this.peerSpeakingMap.set(peerId, performance.now());
        } else {
            this.peerSpeakingMap.delete(peerId);
        }
    }

    getPeerVoiceLevel(peerId) {
        const node = this.peerVoiceNodes.get(peerId);
        if (!node || !node.peerAnalyser || !node.peerData) return 0;
        try {
            node.peerAnalyser.getFloatTimeDomainData(node.peerData);
            let sumSq = 0;
            for (let i = 0; i < node.peerData.length; i++) {
                const s = node.peerData[i];
                sumSq += s * s;
            }
            return Math.sqrt(sumSq / node.peerData.length);
        } catch (e) {
            return 0;
        }
    }

    isPeerSpeaking(peerId) {
        if (!peerId) return false;
        const streamRms = this.getPeerVoiceLevel(peerId);
        if (streamRms > 0.016) return true;
        const netLast = this.peerSpeakingMap.get(peerId);
        if (netLast && (performance.now() - netLast) < 550) return true;
        return false;
    }

    // Attach remote peer WebRTC MediaStream to 3D PannerNode + Bass Shelf & Dynamics Compressor
    attachPeerStream(peerId, stream) {
        if (!peerId || !stream) return;
        this.ensureContext();
        if (this.ctx && this.ctx.state === 'suspended') {
            this.ctx.resume().catch(() => {});
        }
        this.removePeerStream(peerId);

        try {
            // Hidden audio element ensures browser keeps pulling the WebRTC audio track
            const audioEl = new Audio();
            audioEl.srcObject = stream;
            audioEl.muted = true;
            audioEl.play().catch(() => {});

            const source = this.ctx.createMediaStreamSource(stream);

            // Personal speaker gain node: scales the speaker's voice volume by whatever they set their own Mic Gain to
            // (both in the lobby/stat screen and in-game without altering proximity distance thresholds)
            const preGain = this.ctx.createGain();
            preGain.gain.value = this.getPeerGainMultiplier(peerId);

            // Per-peer analyser to detect live incoming voice activity for the visual speaker icon!
            const peerAnalyser = this.ctx.createAnalyser();
            peerAnalyser.fftSize = 256;
            const peerData = new Float32Array(peerAnalyser.fftSize);

            // Low-shelf filter used to give Krator's voice a deep, oppressive booming presence when nearby
            const bassBoost = this.ctx.createBiquadFilter();
            bassBoost.type = 'lowshelf';
            bassBoost.frequency.value = 185;
            bassBoost.gain.value = 0;

            const panner = this.ctx.createPanner();
            panner.panningModel = 'HRTF';
            panner.distanceModel = 'linear';
            panner.refDistance = 10;
            panner.maxDistance = 1000;
            // Keep rolloffFactor = 0 so PannerNode provides 100% accurate 3D directional HRTF cues
            // while updatePeerPosition() applies our custom long-tail / oppressive distance curves on `gain`!
            panner.rolloffFactor = 0;

            const gain = this.ctx.createGain();
            gain.gain.value = this.kratorSleepDeafened ? 0 : 1.5;

            const compressor = this.ctx.createDynamicsCompressor();
            compressor.threshold.value = -16;
            compressor.knee.value = 12;
            compressor.ratio.value = 4;
            compressor.attack.value = 0.005;
            compressor.release.value = 0.15;

            source.connect(preGain);
            preGain.connect(peerAnalyser);
            preGain.connect(bassBoost);
            bassBoost.connect(panner);
            panner.connect(gain);
            gain.connect(compressor);
            compressor.connect(this.ctx.destination);

            this.peerVoiceNodes.set(peerId, { source, preGain, peerAnalyser, peerData, bassBoost, panner, gain, compressor, audioEl, stream });
        } catch (e) {
            console.warn('Failed to spatialize peer stream:', e);
        }
    }

    remapPeerStreamId(oldId, newId) {
        if (!oldId || !newId || oldId === newId) return;
        if (this.peerMicGains.has(oldId)) {
            const g = this.peerMicGains.get(oldId);
            this.peerMicGains.delete(oldId);
            this.peerMicGains.set(newId, g);
        }
        const node = this.peerVoiceNodes.get(oldId);
        if (node) {
            this.peerVoiceNodes.delete(oldId);
            this.peerVoiceNodes.set(newId, node);
            if (node.preGain) {
                node.preGain.gain.value = this.getPeerGainMultiplier(newId);
            }
        }
    }

    updateNonSpatialVoice() {
        const lp = this.listenerPos || { x: 0, y: 0, z: 0 };
        this.peerVoiceNodes.forEach((node, peerId) => {
            if (!node) return;
            const { preGain, panner, gain, bassBoost } = node;
            if (preGain) {
                preGain.gain.value = this.getPeerGainMultiplier(peerId);
            }
            if (panner) {
                panner.panningModel = 'equalpower';
                panner.rolloffFactor = 0;
                if (panner.positionX) {
                    panner.positionX.value = lp.x;
                    panner.positionY.value = lp.y;
                    panner.positionZ.value = lp.z;
                } else if (panner.setPosition) {
                    panner.setPosition(lp.x, lp.y, lp.z);
                }
            }
            if (bassBoost) {
                bassBoost.gain.value = 0;
            }
            if (gain) {
                gain.gain.value = 1.45;
            }
        });
    }

    setPeerSpectatorVoice(peerId, canHear) {
        const node = this.peerVoiceNodes.get(peerId);
        if (!node) return;
        const { preGain, panner, gain, bassBoost } = node;
        if (preGain) {
            preGain.gain.value = this.getPeerGainMultiplier(peerId);
        }
        const lp = this.listenerPos || { x: 0, y: 0, z: 0 };
        if (panner) {
            panner.panningModel = 'equalpower';
            panner.rolloffFactor = 0;
            if (panner.positionX) {
                panner.positionX.value = lp.x;
                panner.positionY.value = lp.y;
                panner.positionZ.value = lp.z;
            } else if (panner.setPosition) {
                panner.setPosition(lp.x, lp.y, lp.z);
            }
        }
        if (bassBoost) {
            bassBoost.gain.value = 0;
        }
        if (gain) {
            gain.gain.value = canHear ? 1.45 : 0.0;
        }
    }

    setKratorSleepDeafened(deafened) {
        const isDeaf = !!deafened;
        this.kratorSleepDeafened = isDeaf;
        this.deafenedToFleshlings = isDeaf;
        if (this.ambientGain && this.ctx) {
            this.ambientGain.gain.setTargetAtTime(isDeaf ? 0.0 : 0.07, this.ctx.currentTime, 0.08);
        }
        if (isDeaf) {
            this.peerVoiceNodes.forEach(node => {
                if (node && node.gain) {
                    node.gain.gain.value = 0;
                }
            });
        }
    }

    updatePeerPosition(peerId, pos, volumeLevel = 0.5, role = 'fleshling') {
        const node = this.peerVoiceNodes.get(peerId);
        if (!node || !pos) return;
        const { preGain, panner, gain, bassBoost } = node;
        if (preGain) {
            preGain.gain.value = this.getPeerGainMultiplier(peerId);
        }
        const voiceY = pos.y + (role === 'krator' ? 4.5 : 0.9);
        panner.panningModel = 'HRTF';
        if (panner.positionX) {
            panner.positionX.value = pos.x;
            panner.positionY.value = voiceY;
            panner.positionZ.value = pos.z;
        } else if (panner.setPosition) {
            panner.setPosition(pos.x, voiceY, pos.z);
        }
        panner.rolloffFactor = 0;

        if (this.kratorSleepDeafened || (this.deafenedToFleshlings && role === 'fleshling')) {
            gain.gain.value = 0;
            return;
        }

        const lp = this.listenerPos || { x: 0, y: 0, z: 0 };
        const dx = pos.x - lp.x;
        const dy = voiceY - lp.y;
        const dz = pos.z - lp.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);

        if (role === 'fleshling') {
            // Fleshlings (Gnomes):
            // - Audible up to 90m away so Krator can hear a faint whisper of their voice from afar if they make noise!
            // - Very quiet at long range (24m–90m), swelling up steeply as Krator gets closer (< 24m).
            if (bassBoost) bassBoost.gain.value = 0;
            const maxGnomeDist = 90.0;
            if (dist >= maxGnomeDist) {
                gain.gain.value = 0;
            } else if (dist <= 6.0) {
                gain.gain.value = 1.65;
            } else if (dist <= 24.0) {
                // Close-to-medium range (6m -> 24m): swells from 0.36 up to 1.65 as Krator closes in
                const t = 1.0 - (dist - 6.0) / 18.0;
                gain.gain.value = 0.36 + 1.29 * Math.pow(t, 1.45);
            } else {
                // Long-range tail (24m -> 90m): quiet murmur (0.36 tapering down to 0) so Krator can faintly hear & track them
                const t = 1.0 - (dist - 24.0) / (maxGnomeDist - 24.0);
                gain.gain.value = 0.36 * Math.pow(t, 2.15);
            }
        } else {
            // Krator:
            // - Pretty loud and clear to ALL Fleshlings across the entire Realm (never drops below 0.95 even at 200m+ away),
            //   with full 3D HRTF directional cues so Fleshlings can always tell where his voice is coming from!
            // - Gets heavy, booming, and OPPRESSIVE when Krator is nearby (< 42m, ramping up to 3.4x gain + +11dB sub-bass)!
            if (dist <= 42.0) {
                const closeFactor = 1.0 - (dist / 42.0);
                if (bassBoost) {
                    bassBoost.gain.value = 4.0 + closeFactor * 7.5;
                }
                gain.gain.value = 1.85 + Math.pow(closeFactor, 1.3) * 1.55;
            } else {
                if (bassBoost) {
                    bassBoost.gain.value = 3.5;
                }
                const farT = Math.min(1.0, (dist - 42.0) / 140.0);
                gain.gain.value = 1.85 - farT * 0.90; // stays >= 0.95 across the entire Realm!
            }
        }
    }

    removePeerStream(peerId) {
        const node = this.peerVoiceNodes.get(peerId);
        if (node) {
            try {
                node.source.disconnect();
                if (node.preGain) node.preGain.disconnect();
                if (node.peerAnalyser) node.peerAnalyser.disconnect();
                if (node.bassBoost) node.bassBoost.disconnect();
                node.panner.disconnect();
                node.gain.disconnect();
                if (node.compressor) node.compressor.disconnect();
                if (node.audioEl) {
                    node.audioEl.pause();
                    node.audioEl.srcObject = null;
                }
            } catch (e) {}
            this.peerVoiceNodes.delete(peerId);
        }
    }

    // Calculate distance attenuation factor (0..1)
    computeProximityGain(sourcePos, listenerPos, refDist = 10, maxDist = 135) {
        if (!sourcePos || !listenerPos) return 0.6;
        const dx = sourcePos.x - listenerPos.x;
        const dy = sourcePos.y - listenerPos.y;
        const dz = sourcePos.z - listenerPos.z;
        const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (dist >= maxDist) return 0;
        if (dist <= refDist) return 1.0;
        const atten = refDist / (refDist + 1.15 * (dist - refDist));
        const fadeOut = 1.0 - Math.pow(dist / maxDist, 2);
        return Math.max(0, Math.min(1, atten * fadeOut));
    }

    // Subtle eternal void ambient wind
    startAmbientWind() {
        if (!this.ctx || this.ambientStarted) return;
        this.ambientStarted = true;
        try {
            const bufferSize = this.ctx.sampleRate * 3;
            const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
            const data = buffer.getChannelData(0);
            let lastOut = 0;
            for (let i = 0; i < bufferSize; i++) {
                const white = Math.random() * 2 - 1;
                data[i] = (lastOut + 0.02 * white) / 1.02;
                lastOut = data[i];
                data[i] *= 0.25;
            }
            const noise = this.ctx.createBufferSource();
            noise.buffer = buffer;
            noise.loop = true;

            const filter = this.ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.value = 180;

            const gain = this.ctx.createGain();
            gain.gain.value = this.kratorSleepDeafened ? 0.0 : 0.07;
            this.ambientGain = gain;

            noise.connect(filter);
            filter.connect(gain);
            gain.connect(this.ctx.destination);
            noise.start();
        } catch (e) {}
    }

    // Global Krator Snoring loop — audible globally at full clarity to Krator himself and all Fleshlings!
    updateKratorSnore(dt, isSleeping) {
        if (!isSleeping) {
            if (this.wasKratorSleeping) {
                this.wasKratorSleeping = false;
                this.snoreTimer = 0;
                this.stopActiveSnore();
            }
            return;
        }

        if (!this.wasKratorSleeping) {
            this.wasKratorSleeping = true;
            this.snoreTimer = 0.05; // Trigger first snore immediately upon falling asleep!
        }

        this.snoreTimer -= dt;
        if (this.snoreTimer <= 0) {
            this.snoreTimer = 2.45;
            this.playKratorSnore();
        }
    }

    stopActiveSnore() {
        if (this.activeSnoreGain && this.ctx) {
            try {
                const now = this.ctx.currentTime;
                this.activeSnoreGain.gain.cancelScheduledValues(now);
                this.activeSnoreGain.gain.setValueAtTime(this.activeSnoreGain.gain.value, now);
                this.activeSnoreGain.gain.linearRampToValueAtTime(0.0001, now + 0.12);
            } catch (e) {}
            this.activeSnoreGain = null;
        }
    }

    playKratorSnore() {
        this.ensureContext();
        if (!this.ctx) return;

        this.stopActiveSnore();

        const now = this.ctx.currentTime;
        const master = this.ctx.createGain();
        master.gain.setValueAtTime(0.42, now);
        master.connect(this.ctx.destination);
        this.activeSnoreGain = master;

        // PHASE 1: Deep guttural stone-giant INHALE SNORT (0.0s -> 0.92s)
        const snortOsc = this.ctx.createOscillator();
        const snortSub = this.ctx.createOscillator();
        const snortFilter = this.ctx.createBiquadFilter();
        const snortGain = this.ctx.createGain();

        snortOsc.type = 'sawtooth';
        snortSub.type = 'triangle';

        snortOsc.frequency.setValueAtTime(48, now);
        snortOsc.frequency.linearRampToValueAtTime(76, now + 0.52);
        snortOsc.frequency.exponentialRampToValueAtTime(54, now + 0.90);

        snortSub.frequency.setValueAtTime(26, now);
        snortSub.frequency.linearRampToValueAtTime(38, now + 0.55);
        snortSub.frequency.exponentialRampToValueAtTime(28, now + 0.90);

        snortFilter.type = 'lowpass';
        snortFilter.frequency.setValueAtTime(160, now);
        snortFilter.frequency.linearRampToValueAtTime(360, now + 0.58);
        snortFilter.frequency.linearRampToValueAtTime(140, now + 0.90);

        snortGain.gain.setValueAtTime(0.001, now);
        snortGain.gain.linearRampToValueAtTime(0.52, now + 0.22);
        snortGain.gain.setValueAtTime(0.48, now + 0.65);
        snortGain.gain.exponentialRampToValueAtTime(0.001, now + 0.92);

        snortOsc.connect(snortFilter);
        snortSub.connect(snortFilter);
        snortFilter.connect(snortGain);
        snortGain.connect(master);

        snortOsc.start(now);
        snortSub.start(now);
        snortOsc.stop(now + 0.94);
        snortSub.stop(now + 0.94);

        // Nasal stone rattle layer during inhale snort
        try {
            const bufLen = Math.floor(this.ctx.sampleRate * 0.85);
            const nBuf = this.ctx.createBuffer(1, bufLen, this.ctx.sampleRate);
            const ch = nBuf.getChannelData(0);
            for (let i = 0; i < bufLen; i++) {
                const t = i / this.ctx.sampleRate;
                // Modulate noise at ~28Hz for classic fluttering snore rattle
                const flutter = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 * 28);
                ch[i] = (Math.random() * 2 - 1) * flutter;
            }
            const nSrc = this.ctx.createBufferSource();
            nSrc.buffer = nBuf;
            const nBand = this.ctx.createBiquadFilter();
            nBand.type = 'bandpass';
            nBand.frequency.value = 340;
            nBand.Q.value = 2.8;
            const nGain = this.ctx.createGain();
            nGain.gain.setValueAtTime(0.001, now);
            nGain.gain.linearRampToValueAtTime(0.28, now + 0.35);
            nGain.gain.exponentialRampToValueAtTime(0.001, now + 0.85);

            nSrc.connect(nBand);
            nBand.connect(nGain);
            nGain.connect(master);
            nSrc.start(now);
            nSrc.stop(now + 0.86);
        } catch (e) {}

        // PHASE 2: Sleepy whistling/sighing EXHALE "Pffiuuu / Zzzz..." (1.12s -> 2.15s)
        const exStart = now + 1.12;
        const exEnd = now + 2.15;

        const whistleOsc = this.ctx.createOscillator();
        const chestOsc = this.ctx.createOscillator();
        const exGain = this.ctx.createGain();

        whistleOsc.type = 'sine';
        whistleOsc.frequency.setValueAtTime(420, exStart);
        whistleOsc.frequency.exponentialRampToValueAtTime(235, exEnd);

        chestOsc.type = 'triangle';
        chestOsc.frequency.setValueAtTime(92, exStart);
        chestOsc.frequency.exponentialRampToValueAtTime(52, exEnd);

        const whistleGain = this.ctx.createGain();
        whistleGain.gain.value = 0.16;
        const chestGain = this.ctx.createGain();
        chestGain.gain.value = 0.32;

        exGain.gain.setValueAtTime(0.001, exStart);
        exGain.gain.linearRampToValueAtTime(0.45, exStart + 0.18);
        exGain.gain.exponentialRampToValueAtTime(0.001, exEnd);

        whistleOsc.connect(whistleGain);
        chestOsc.connect(chestGain);
        whistleGain.connect(exGain);
        chestGain.connect(exGain);
        exGain.connect(master);

        whistleOsc.start(exStart);
        chestOsc.start(exStart);
        whistleOsc.stop(exEnd + 0.02);
        chestOsc.stop(exEnd + 0.02);
    }

    // Heavy stone giant footstep (audible across the Realm, oppressive and ground-shaking when nearby!)
    playKratorStep(sourcePos, listenerPos, rageLevel = 0) {
        if (this.kratorSleepDeafened) return;
        this.ensureContext();
        if (!this.ctx) return;

        const prox = this.computeProximityGain(sourcePos, listenerPos, 22 + rageLevel * 24, 220);
        const effectiveProx = Math.max(rageLevel > 0.25 ? 0.14 : 0.06, prox);
        if (effectiveProx <= 0.01) return;

        let dist = 999;
        if (sourcePos && listenerPos) {
            const dx = sourcePos.x - listenerPos.x;
            const dy = sourcePos.y - listenerPos.y;
            const dz = sourcePos.z - listenerPos.z;
            dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
        }
        const nearBoost = dist < 35 ? (1.0 - dist / 35) * 0.35 : 0;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        const startFreq = 74 + rageLevel * 30;
        osc.frequency.setValueAtTime(startFreq, now);
        osc.frequency.exponentialRampToValueAtTime(22, now + 0.32);

        const vol = Math.min(0.92, effectiveProx * (0.30 + rageLevel * 0.45) + nearBoost);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.38);

        // Add rocky crunch layer on heavy steps or when close
        if (rageLevel > 0.25 || dist < 30) {
            this.playNoiseBurst(0.16, 320 + rageLevel * 400, vol * 0.5);
        }
    }

    // Krator grumble or roar vocal synthesis (booms across the entire Realm, oppressive up close)
    playKratorRoar(sourcePos, listenerPos, volumeLevel = 0.7) {
        if (this.kratorSleepDeafened) return;
        this.ensureContext();
        if (!this.ctx) return;
        const nowMs = performance.now();
        if (nowMs - this.lastRoarSfxTime < 420) return;
        this.lastRoarSfxTime = nowMs;

        const prox = Math.max(0.22, this.computeProximityGain(sourcePos, listenerPos, 28 + volumeLevel * 26, 240));

        const now = this.ctx.currentTime;
        const dur = 0.42 + volumeLevel * 0.28;
        const osc = this.ctx.createOscillator();
        const sub = this.ctx.createOscillator();
        const filter = this.ctx.createBiquadFilter();
        const gain = this.ctx.createGain();

        osc.type = 'sawtooth';
        sub.type = 'triangle';

        const basePitch = volumeLevel > 0.65 ? 105 : 74;
        osc.frequency.setValueAtTime(basePitch, now);
        osc.frequency.linearRampToValueAtTime(basePitch * 1.18, now + dur * 0.35);
        osc.frequency.exponentialRampToValueAtTime(basePitch * 0.70, now + dur);

        sub.frequency.setValueAtTime(basePitch * 0.5, now);
        sub.frequency.exponentialRampToValueAtTime(32, now + dur);

        filter.type = 'lowpass';
        filter.frequency.value = 300 + volumeLevel * 700;

        const amp = Math.min(0.75, prox * (0.24 + volumeLevel * 0.48));
        gain.gain.setValueAtTime(0.01, now);
        gain.gain.linearRampToValueAtTime(amp, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.001, now + dur);

        osc.connect(filter);
        sub.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);

        osc.start(now);
        sub.start(now);
        osc.stop(now + dur + 0.02);
        sub.stop(now + dur + 0.02);
    }

    // Destructible boulder shattering sound
    playBoulderSmash(sourcePos, listenerPos) {
        if (this.kratorSleepDeafened) return;
        this.ensureContext();
        if (!this.ctx) return;
        const prox = this.computeProximityGain(sourcePos, listenerPos, 16, 150);
        if (prox <= 0.01) return;

        const now = this.ctx.currentTime;
        // Low impact boom
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(110, now);
        osc.frequency.exponentialRampToValueAtTime(26, now + 0.42);

        const vol = Math.min(0.7, prox * 0.55);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.46);

        // Falling rocks crackle
        this.playNoiseBurst(0.38, 950, vol * 0.65);
    }

    // Fleshling tiny footstep (very quiet from afar, gets clearer as Krator gets closer)
    playFleshlingStep(sourcePos, listenerPos, isRunning = false) {
        if (this.kratorSleepDeafened || this.deafenedToFleshlings) return;
        this.ensureContext();
        if (!this.ctx) return;
        const prox = this.computeProximityGain(sourcePos, listenerPos, isRunning ? 6.5 : 3.0, isRunning ? 68.0 : 32.0);
        if (prox <= 0.005) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(isRunning ? 300 : 210, now);
        osc.frequency.exponentialRampToValueAtTime(105, now + 0.055);

        const vol = prox * (isRunning ? 0.14 : 0.045);
        gain.gain.setValueAtTime(vol, now);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.065);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.075);
    }

    // Fleshling funny gnome squeak / panic noise (faintly audible from afar up to 85m, loud when close)
    playFleshlingSqueak(sourcePos, listenerPos, intensity = 0.6) {
        if (this.kratorSleepDeafened || this.deafenedToFleshlings) return;
        this.ensureContext();
        if (!this.ctx) return;
        const nowMs = performance.now();
        if (nowMs - this.lastSqueakSfxTime < 340) return;
        this.lastSqueakSfxTime = nowMs;

        const prox = this.computeProximityGain(sourcePos, listenerPos, 5.5, 85.0);
        if (prox <= 0.005) return;

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc.type = 'triangle';
        const base = 540 + Math.random() * 180;
        osc.frequency.setValueAtTime(base, now);
        osc.frequency.exponentialRampToValueAtTime(base * 1.45, now + 0.09);
        osc.frequency.exponentialRampToValueAtTime(base * 0.85, now + 0.22);

        const vol = Math.min(0.32, prox * (0.08 + intensity * 0.18));
        gain.gain.setValueAtTime(0.005, now);
        gain.gain.linearRampToValueAtTime(vol, now + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.24);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.25);
    }

    // Fleshling crushed sound
    playFleshlingCrush(sourcePos, listenerPos) {
        if (this.kratorSleepDeafened) return;
        this.ensureContext();
        if (!this.ctx) return;
        const prox = this.computeProximityGain(sourcePos, listenerPos, 20, 160);
        if (prox <= 0.01) return;

        this.playBoulderSmash(sourcePos, listenerPos);

        const now = this.ctx.currentTime;
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(780, now);
        osc.frequency.exponentialRampToValueAtTime(190, now + 0.35);

        gain.gain.setValueAtTime(prox * 0.32, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.38);
    }

    // Krator's once-per-game 3s Tremor Sense seismic pulse (audible across the Realm)
    playTremorSense() {
        if (this.kratorSleepDeafened) return;
        this.ensureContext();
        if (!this.ctx) return;

        const now = this.ctx.currentTime;

        // 1. Deep seismic sub-bass impact stomp
        const subOsc = this.ctx.createOscillator();
        const subGain = this.ctx.createGain();
        subOsc.type = 'sine';
        subOsc.frequency.setValueAtTime(95, now);
        subOsc.frequency.exponentialRampToValueAtTime(22, now + 0.75);

        subGain.gain.setValueAtTime(0.65, now);
        subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.8);

        subOsc.connect(subGain);
        subGain.connect(this.ctx.destination);
        subOsc.start(now);
        subOsc.stop(now + 0.82);

        // 2. Resonant sonar-like stone tremor rings (3 pulses over 0.6s)
        for (let i = 0; i < 3; i++) {
            const pStart = now + i * 0.18;
            const pingOsc = this.ctx.createOscillator();
            const pingGain = this.ctx.createGain();
            pingOsc.type = 'triangle';
            const f0 = 260 + i * 70;
            pingOsc.frequency.setValueAtTime(f0, pStart);
            pingOsc.frequency.exponentialRampToValueAtTime(f0 * 0.55, pStart + 0.32);

            pingGain.gain.setValueAtTime(0.001, pStart);
            pingGain.gain.linearRampToValueAtTime(0.22, pStart + 0.03);
            pingGain.gain.exponentialRampToValueAtTime(0.001, pStart + 0.34);

            pingOsc.connect(pingGain);
            pingGain.connect(this.ctx.destination);
            pingOsc.start(pStart);
            pingOsc.stop(pStart + 0.36);
        }

        // 3. Low rumbling earth crackle
        this.playNoiseBurst(0.55, 280, 0.38);
    }

    // Soft magical smoke-poof SFX when a Fleshling activates Invisibility
    playInvisibilityPoof(sourcePos, listenerPos) {
        if (this.kratorSleepDeafened) return;
        this.ensureContext();
        if (!this.ctx) return;
        const prox = this.computeProximityGain(sourcePos, listenerPos, 10, 65);
        if (prox <= 0.015) return;

        const now = this.ctx.currentTime;
        // Soft airy puff noise burst
        this.playNoiseBurst(0.26, 1350, prox * 0.24);

        // Subtle shimmering vanish whoosh
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(640, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.24);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(prox * 0.14, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.26);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.28);
    }

    // Playful magical morph/transform SFX when a Morphling shifts into or out of a map prop
    playMorphTransform(sourcePos, listenerPos, entering = true) {
        if (this.kratorSleepDeafened) return;
        this.ensureContext();
        if (!this.ctx) return;
        const prox = this.computeProximityGain(sourcePos, listenerPos, 10, 68);
        if (prox <= 0.015) return;

        const now = this.ctx.currentTime;
        this.playNoiseBurst(0.18, entering ? 980 : 1280, prox * 0.18);

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        if (entering) {
            osc.frequency.setValueAtTime(240, now);
            osc.frequency.exponentialRampToValueAtTime(590, now + 0.14);
            osc.frequency.exponentialRampToValueAtTime(420, now + 0.26);
        } else {
            osc.frequency.setValueAtTime(520, now);
            osc.frequency.exponentialRampToValueAtTime(220, now + 0.16);
            osc.frequency.exponentialRampToValueAtTime(340, now + 0.24);
        }
        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(prox * 0.2, now + 0.025);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.27);
        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.29);
    }

    // Energetic rocket ignition whoosh when an Escapeling blasts off!
    playRocketLaunch(sourcePos, listenerPos) {
        if (this.kratorSleepDeafened) return;
        this.ensureContext();
        if (!this.ctx) return;
        const prox = this.computeProximityGain(sourcePos, listenerPos, 16, 120);
        if (prox <= 0.012) return;

        const now = this.ctx.currentTime;
        // Fiery ignition roar
        this.playNoiseBurst(0.58, 1650, prox * 0.36);

        // Rising rocket whistle
        const whistle = this.ctx.createOscillator();
        const wGain = this.ctx.createGain();
        whistle.type = 'sawtooth';
        whistle.frequency.setValueAtTime(290, now);
        whistle.frequency.exponentialRampToValueAtTime(980, now + 0.28);
        whistle.frequency.exponentialRampToValueAtTime(540, now + 0.56);

        wGain.gain.setValueAtTime(0.001, now);
        wGain.gain.linearRampToValueAtTime(prox * 0.16, now + 0.04);
        wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.58);

        whistle.connect(wGain);
        wGain.connect(this.ctx.destination);
        whistle.start(now);
        whistle.stop(now + 0.6);

        // Launch pop punch
        const thump = this.ctx.createOscillator();
        const tGain = this.ctx.createGain();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(160, now);
        thump.frequency.exponentialRampToValueAtTime(42, now + 0.22);
        tGain.gain.setValueAtTime(prox * 0.34, now);
        tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.24);
        thump.connect(tGain);
        tGain.connect(this.ctx.destination);
        thump.start(now);
        thump.stop(now + 0.26);
    }

    // Solid thud / woody plant SFX when a Litterling drops a destructible rock or tree behind them
    playCoverDrop(sourcePos, listenerPos, isTree = false) {
        if (this.kratorSleepDeafened) return;
        this.ensureContext();
        if (!this.ctx) return;
        const prox = this.computeProximityGain(sourcePos, listenerPos, 12, 85);
        if (prox <= 0.015) return;

        const now = this.ctx.currentTime;
        this.playNoiseBurst(isTree ? 0.24 : 0.18, isTree ? 1200 : 420, prox * 0.24);

        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = isTree ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(isTree ? 185 : 135, now);
        osc.frequency.exponentialRampToValueAtTime(isTree ? 64 : 44, now + 0.2);

        gain.gain.setValueAtTime(0.001, now);
        gain.gain.linearRampToValueAtTime(prox * 0.32, now + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);

        osc.connect(gain);
        gain.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.24);
    }

    // Rising crystal hum + rumble as the Realm Crate shakes before bursting open!
    playCrateShake() {
        this.ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const vol = Math.max(0.25, this.masterOutputVolume);

        // Rising crystalline charge tone
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(160, now);
        osc.frequency.exponentialRampToValueAtTime(520, now + 0.78);
        g.gain.setValueAtTime(0.001, now);
        g.gain.linearRampToValueAtTime(0.09 * vol, now + 0.12);
        g.gain.linearRampToValueAtTime(0.14 * vol, now + 0.72);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.85);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.88);

        // Rapid rattle beats
        for (let i = 0; i < 6; i++) {
            const t = now + i * 0.12;
            const th = this.ctx.createOscillator();
            const tg = this.ctx.createGain();
            th.type = 'sine';
            th.frequency.setValueAtTime(110 + i * 24, t);
            th.frequency.exponentialRampToValueAtTime(55, t + 0.08);
            tg.gain.setValueAtTime(0.08 * vol, t);
            tg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
            th.connect(tg);
            tg.connect(this.ctx.destination);
            th.start(t);
            th.stop(t + 0.1);
        }
    }

    // Crisp mechanical roulette tick as each cosmetic card passes under the pointer!
    playCrateTick(pitchBoost = 0) {
        this.ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const vol = Math.max(0.25, this.masterOutputVolume);
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(640 + pitchBoost * 180, now);
        osc.frequency.exponentialRampToValueAtTime(240, now + 0.032);
        g.gain.setValueAtTime(0.075 * vol, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.038);
        osc.connect(g);
        g.connect(this.ctx.destination);
        osc.start(now);
        osc.stop(now + 0.042);
    }

    // Dramatic rarity-scaled fanfare when a Realm Crate lands on your unlocked cosmetic!
    playCrateReveal(rarity = 'common') {
        this.ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const vol = Math.max(0.25, this.masterOutputVolume);

        if (rarity === 'rare') {
            // Epic golden-amethyst supernova fanfare + sub impact!
            this.playNoiseBurst(0.28, 2200, 0.16 * vol);
            const sub = this.ctx.createOscillator();
            const sg = this.ctx.createGain();
            sub.type = 'sine';
            sub.frequency.setValueAtTime(140, now);
            sub.frequency.exponentialRampToValueAtTime(38, now + 0.42);
            sg.gain.setValueAtTime(0.24 * vol, now);
            sg.gain.exponentialRampToValueAtTime(0.001, now + 0.48);
            sub.connect(sg);
            sg.connect(this.ctx.destination);
            sub.start(now);
            sub.stop(now + 0.5);

            const fanfare = [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0];
            fanfare.forEach((freq, idx) => {
                const t = now + idx * 0.055;
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = idx < 3 ? 'sawtooth' : 'triangle';
                osc.frequency.setValueAtTime(freq, t);
                g.gain.setValueAtTime(0.001, t);
                g.gain.linearRampToValueAtTime((idx < 3 ? 0.08 : 0.12) * vol, t + 0.02);
                g.gain.exponentialRampToValueAtTime(0.0008, t + 0.65);
                osc.connect(g);
                g.connect(this.ctx.destination);
                osc.start(t);
                osc.stop(t + 0.68);
            });
        } else if (rarity === 'uncommon') {
            // Lush sparkling emerald chord
            this.playNoiseBurst(0.18, 1700, 0.1 * vol);
            const notes = [440, 554.37, 659.25, 880, 1108.73];
            notes.forEach((freq, idx) => {
                const t = now + idx * 0.055;
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
                osc.frequency.setValueAtTime(freq, t);
                g.gain.setValueAtTime(0.001, t);
                g.gain.linearRampToValueAtTime(0.105 * vol, t + 0.018);
                g.gain.exponentialRampToValueAtTime(0.0008, t + 0.45);
                osc.connect(g);
                g.connect(this.ctx.destination);
                osc.start(t);
                osc.stop(t + 0.48);
            });
        } else {
            // Crisp crystalline pop chime for Common
            const notes = [523.25, 659.25, 783.99, 1046.5];
            notes.forEach((freq, idx) => {
                const t = now + idx * 0.05;
                const osc = this.ctx.createOscillator();
                const g = this.ctx.createGain();
                osc.type = 'triangle';
                osc.frequency.setValueAtTime(freq, t);
                g.gain.setValueAtTime(0.001, t);
                g.gain.linearRampToValueAtTime(0.09 * vol, t + 0.015);
                g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
                osc.connect(g);
                g.connect(this.ctx.destination);
                osc.start(t);
                osc.stop(t + 0.36);
            });
        }
    }

    // Warm amethyst crystal chime when earning Void Shards for winning a round
    playShardReward() {
        this.ensureContext();
        if (!this.ctx) return;
        const now = this.ctx.currentTime;
        const notes = [523.25, 659.25, 783.99, 1046.5]; // C5-E5-G5-C6
        notes.forEach((freq, idx) => {
            const t = now + idx * 0.065;
            const osc = this.ctx.createOscillator();
            const g = this.ctx.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, t);
            g.gain.setValueAtTime(0.001, t);
            g.gain.linearRampToValueAtTime(0.095 * this.masterOutputVolume, t + 0.02);
            g.gain.exponentialRampToValueAtTime(0.0008, t + 0.42);
            osc.connect(g);
            g.connect(this.ctx.destination);
            osc.start(t);
            osc.stop(t + 0.44);
        });
    }

    playNoiseBurst(duration = 0.2, cutoff = 800, volume = 0.2) {
        if (!this.ctx) return;
        const bufferSize = Math.floor(this.ctx.sampleRate * duration);
        const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < bufferSize; i++) {
            data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufferSize * 0.4));
        }

        const noise = this.ctx.createBufferSource();
        noise.buffer = buffer;

        const filter = this.ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.frequency.value = cutoff;

        const gain = this.ctx.createGain();
        gain.gain.value = volume;

        noise.connect(filter);
        filter.connect(gain);
        gain.connect(this.ctx.destination);
        noise.start();
    }
}

window.SoundSystem = SoundSystem;
