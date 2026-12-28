/* ============================================================================
   NETWORK.JS - Multi-Transport Active Lobby Browser & Match Networking
                (MQTT WSS + PeerJS Port-443 Directory Hub + WebRTC P2P + LocalChannel)
   ============================================================================ */

const PEER_PREFIX = 'kvf-realm-2026-';
const TOPIC_PREFIX = 'kvf-realm-2026-v3';
const DIR_HUB_PEER_ID = PEER_PREFIX + 'global-dir-hub';

// Put fast, reliable brokers first; connectNextBroker() automatically fails over in 3.2s if a broker hangs
const WSS_BROKERS = [
    'wss://broker.hivemq.com:8884/mqtt',
    'wss://test.mosquitto.org:8081/mqtt',
    'wss://broker.emqx.io:8084/mqtt'
];

const ICE_SERVERS = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
    {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject'
    },
    {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject'
    },
    {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject'
    }
];

class NetworkManager {
    constructor(soundSystem, callbacks) {
        this.sound = soundSystem;
        this.cb = callbacks || {};

        // Unique session ID for this browser tab
        this.myId = 'p-' + Math.random().toString(36).substring(2, 9);
        this.myName = 'Gnome';
        this.myHatColor = '#3b82f6';
        this.myBling = [];

        this.peer = null;
        this.isHost = false;
        this.inMatch = false;
        this.roomCode = '';
        this.connected = false;

        // Deduplication & sequence ordering for multi-transport messages
        this.msgSeq = 0;
        this.stateSeq = 0;
        this.lastHostSnapshotSeq = 0;
        this.clientStateSeq = new Map();
        this.seenMsgIds = new Set();
        this.lastMqttSnapshotBroadcast = 0;
        this.lastMqttStateSend = 0;

        // 1. MQTT over WSS client (Server Browser + NAT-proof room messaging)
        this.mqttClient = null;
        this.brokerIndex = 0;
        this.mqttConnected = false;
        this.brokerFailoverTimer = null;

        // 2. PeerJS Port-443 Global Directory Hub (works even when port 8884/8081 is blocked!)
        this.dirHubServerPeer = null;
        this.dirHubClientPeer = null;
        this.dirHubConn = null;
        this.dirHubClients = new Map();
        this.isDirHubServer = false;

        // 3. Same-device BroadcastChannel (instant 0ms multi-tab discovery & messaging)
        this.localChannel = null;
        this.initLocalChannel();

        this.activeLobbies = new Map(); // roomCode -> lobbyInfo
        this.clientLastSeen = new Map(); // peerId -> timestamp
        this.disconnectedPlayers = new Map(); // normName -> { id, name, role, hatColor, wins, disconnectedAt }
        this.lastHostMessageTime = Date.now();
        this.lastMatchSyncReqTime = 0;

        // PeerJS connections (direct P2P + Full-Mesh 3D Voice Streams)
        this.clientConns = new Map(); // senderId or peerId -> DataConnection
        this.hostConn = null;
        this.mediaCalls = new Map();
        this.outgoingVoiceCalls = new Map(); // remotePeerJsId -> MediaConnection

        // Lobby State (Host authoritative, synced to clients)
        this.lobbyState = {
            roomCode: '',
            mapId: 'realm',
            kolossCount: 2,
            fleshlingCount: 6,
            roundDuration: 180,
            tremorUsesPerGame: 1,
            invisUsesPerGame: 1,
            isPrivate: false,
            inMatch: false,
            players: [], // { id, name, role: 'krator'|'fleshling'|'spectator', hatColor, bling: [], isLeader, wins }
            chatMessages: [] // { id, senderId, senderName, role, hatColor, text, ts }
        };

        this.joinRetryTimer = null;
        this.initGlobalBus();
        this.initPeerDirectoryHub();

        // Periodic heartbeat & directory pruning
        this.heartbeatInterval = setInterval(() => this.onHeartbeatTick(), 2000);
        window.addEventListener('beforeunload', () => this.cleanup());
    }

    sanitizeBlingList(raw) {
        if (window.KVFCosmetics && typeof window.KVFCosmetics.sanitize === 'function') {
            return window.KVFCosmetics.sanitize(raw);
        }
        const valid = ['sunglasses', 'flower', 'santaHat', 'mustache', 'bowtie', 'halo', 'cape', 'crowns'];
        if (!Array.isArray(raw)) return [];
        const out = [];
        for (let i = 0; i < raw.length; i++) {
            const id = String(raw[i] || '');
            if (valid.includes(id) && !out.includes(id)) {
                out.push(id);
            }
        }
        return out;
    }

    generateRoomCode() {
        const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
        let code = '';
        for (let i = 0; i < 5; i++) {
            code += chars.charAt(Math.floor(Math.random() * chars.length));
        }
        return code;
    }

    makePacketId() {
        this.msgSeq = (this.msgSeq + 1) % 1000000;
        return `${this.myId}_${Date.now()}_${this.msgSeq}`;
    }

    isDuplicatePacket(mid) {
        if (!mid) return false;
        if (this.seenMsgIds.has(mid)) return true;
        this.seenMsgIds.add(mid);
        if (this.seenMsgIds.size > 3000) {
            const first = this.seenMsgIds.values().next().value;
            this.seenMsgIds.delete(first);
        }
        return false;
    }

    /* ========================================================================
       LAYER 0: LOCAL BROADCAST CHANNEL (INSTANT MULTI-TAB DISCOVERY & RELAY)
       ======================================================================== */
    initLocalChannel() {
        try {
            if (typeof BroadcastChannel !== 'undefined') {
                this.localChannel = new BroadcastChannel('kvf_realm_bus_v3');
                this.localChannel.onmessage = (ev) => {
                    const data = ev.data;
                    if (!data || !data.topic || !data.payload) return;
                    this.handleBusMessage(data.topic, data.payload);
                };
            }
        } catch (e) {}
    }

    /* ========================================================================
       LAYER 1: GLOBAL WEBSOCKET MQTT BUS (WITH FAST FAILOVER)
       ======================================================================== */
    initGlobalBus() {
        if (typeof mqtt === 'undefined') {
            return;
        }
        this.connectNextBroker();
    }

    connectNextBroker() {
        const url = WSS_BROKERS[this.brokerIndex % WSS_BROKERS.length];
        try {
            if (this.brokerFailoverTimer) {
                clearTimeout(this.brokerFailoverTimer);
                this.brokerFailoverTimer = null;
            }
            if (this.mqttClient) {
                try { this.mqttClient.end(true); } catch (e) {}
                this.mqttClient = null;
            }
            this.mqttConnected = false;

            this.mqttClient = mqtt.connect(url, {
                clientId: 'kvf_' + this.myId + '_' + Math.floor(Math.random() * 1000),
                clean: true,
                connectTimeout: 3200,
                reconnectPeriod: 0 // Disable infinite retry on a blocked broker so we can fail over cleanly!
            });

            // Explicit failover timer in case a broker hangs on TLS/WebSocket handshake without firing 'error'
            this.brokerFailoverTimer = setTimeout(() => {
                if (!this.mqttConnected) {
                    this.brokerIndex++;
                    this.connectNextBroker();
                }
            }, 3400);

            this.mqttClient.on('connect', () => {
                if (this.brokerFailoverTimer) {
                    clearTimeout(this.brokerFailoverTimer);
                    this.brokerFailoverTimer = null;
                }
                this.mqttConnected = true;
                if (this.cb.onBrowserStatus) {
                    this.cb.onBrowserStatus('ONLINE • LIVE', '#4ade80');
                }
                if (this.cb.onNetStatus && !this.roomCode) {
                    this.cb.onNetStatus('ONLINE READY');
                }

                // Subscribe to live active lobbies directory & directory queries
                this.mqttClient.subscribe(`${TOPIC_PREFIX}/directory/+`);
                this.mqttClient.subscribe(`${TOPIC_PREFIX}/directory-query`);

                // Immediately query all active hosts to publish their lobby listings right now!
                this.mqttClient.publish(`${TOPIC_PREFIX}/directory-query`, JSON.stringify({ type: 'DIR_QUERY', from: this.myId }));

                // Re-subscribe to active room topics if currently in a room
                if (this.roomCode) {
                    this.subscribeRoomTopics(this.roomCode);
                    if (this.isHost) {
                        this.publishDirectoryListing();
                    }
                }
            });

            this.mqttClient.on('message', (topic, payloadBuf) => {
                let data = null;
                try {
                    data = JSON.parse(payloadBuf.toString());
                } catch (e) {
                    return;
                }
                this.handleBusMessage(topic, data);
            });

            const onFail = () => {
                if (this.mqttConnected) {
                    this.mqttConnected = false;
                }
                if (this.brokerFailoverTimer) {
                    clearTimeout(this.brokerFailoverTimer);
                    this.brokerFailoverTimer = null;
                }
                this.brokerIndex++;
                setTimeout(() => this.connectNextBroker(), 400);
            };

            this.mqttClient.on('error', onFail);
            this.mqttClient.on('close', onFail);
        } catch (e) {
            this.brokerIndex++;
            setTimeout(() => this.connectNextBroker(), 800);
        }
    }

    /* ========================================================================
       LAYER 2: PEERJS PORT-443 GLOBAL DIRECTORY HUB (FIREWALL-PROOF DISCOVERY)
       ======================================================================== */
    initPeerDirectoryHub() {
        if (typeof Peer === 'undefined') return;
        this.tryClaimOrConnectDirHub();
    }

    tryClaimOrConnectDirHub() {
        if (typeof Peer === 'undefined') return;
        if (this.isDirHubServer && this.dirHubServerPeer && !this.dirHubServerPeer.destroyed) {
            return;
        }
        if (this.dirHubConn && this.dirHubConn.open) {
            return;
        }

        // Try claiming the global directory hub ID first; if another player tab already holds it, connect to it as a client!
        try {
            const hubPeer = new Peer(DIR_HUB_PEER_ID, {
                debug: 0,
                serialization: 'json',
                config: { iceServers: ICE_SERVERS }
            });

            hubPeer.on('open', () => {
                this.isDirHubServer = true;
                this.dirHubServerPeer = hubPeer;
                if (this.cb.onBrowserStatus) {
                    this.cb.onBrowserStatus('ONLINE • LIVE', '#4ade80');
                }
                if (this.isHost && this.roomCode) {
                    this.publishDirectoryListing();
                }
            });

            hubPeer.on('connection', (conn) => {
                conn.on('open', () => {
                    this.dirHubClients.set(conn.peer, conn);
                    // Immediately send current active lobbies snapshot to the newly connected browser
                    this.sendDirHubSnapshotTo(conn);
                });
                conn.on('data', (data) => {
                    if (!data) return;
                    if (data.type === 'DIR_PUBLISH' && data.listing) {
                        this.ingestDirectoryListing(data.listing);
                        this.broadcastDirHubSnapshot();
                    } else if (data.type === 'DIR_QUERY') {
                        this.sendDirHubSnapshotTo(conn);
                    }
                });
                conn.on('close', () => {
                    this.dirHubClients.delete(conn.peer);
                });
            });

            hubPeer.on('error', (err) => {
                // 'unavailable-id' means another online player is already serving as the Directory Hub! Connect to them!
                try { hubPeer.destroy(); } catch (e) {}
                this.isDirHubServer = false;
                this.dirHubServerPeer = null;
                if (err && err.type === 'unavailable-id') {
                    this.connectToExistingDirHub();
                }
            });
        } catch (e) {}
    }

    connectToExistingDirHub() {
        if (typeof Peer === 'undefined') return;
        try {
            if (!this.dirHubClientPeer || this.dirHubClientPeer.destroyed) {
                this.dirHubClientPeer = new Peer({
                    debug: 0,
                    serialization: 'json',
                    config: { iceServers: ICE_SERVERS }
                });
                this.dirHubClientPeer.on('open', () => {
                    this.openDirHubClientConn();
                });
                this.dirHubClientPeer.on('error', () => {});
            } else if (this.dirHubClientPeer.open) {
                this.openDirHubClientConn();
            }
        } catch (e) {}
    }

    openDirHubClientConn() {
        if (!this.dirHubClientPeer || !this.dirHubClientPeer.open) return;
        try {
            const conn = this.dirHubClientPeer.connect(DIR_HUB_PEER_ID, {
                reliable: true,
                serialization: 'json'
            });
            conn.on('open', () => {
                this.dirHubConn = conn;
                if (this.cb.onBrowserStatus) {
                    this.cb.onBrowserStatus('ONLINE • LIVE', '#4ade80');
                }
                conn.send({ type: 'DIR_QUERY' });
                if (this.isHost && this.roomCode) {
                    this.publishDirectoryListing();
                }
            });
            conn.on('data', (data) => {
                if (data && data.type === 'DIR_SNAPSHOT' && Array.isArray(data.lobbies)) {
                    data.lobbies.forEach(item => this.ingestDirectoryListing(item));
                    this.notifyActiveLobbiesUI();
                }
            });
            conn.on('close', () => {
                this.dirHubConn = null;
            });
        } catch (e) {}
    }

    sendDirHubSnapshotTo(conn) {
        if (!conn || !conn.open) return;
        try {
            const lobbies = Array.from(this.activeLobbies.values());
            conn.send({ type: 'DIR_SNAPSHOT', lobbies });
        } catch (e) {}
    }

    broadcastDirHubSnapshot() {
        if (!this.isDirHubServer) return;
        const lobbies = Array.from(this.activeLobbies.values());
        this.dirHubClients.forEach(conn => {
            if (conn && conn.open) {
                try { conn.send({ type: 'DIR_SNAPSHOT', lobbies }); } catch (e) {}
            }
        });
    }

    ingestDirectoryListing(data) {
        if (!data || !data.roomCode) return;
        const code = data.roomCode;
        if (data.closed) {
            this.activeLobbies.delete(code);
        } else {
            this.activeLobbies.set(code, {
                ...data,
                updatedAt: Date.now()
            });
        }
    }

    /* ========================================================================
       TOPIC SUBSCRIPTION & MESSAGE ROUTING
       ======================================================================== */
    subscribeRoomTopics(code) {
        if (!this.mqttClient || !this.mqttConnected || !code) return;
        if (this.isHost) {
            this.mqttClient.subscribe(`${TOPIC_PREFIX}/room/${code}/to-host`);
        } else {
            this.mqttClient.subscribe(`${TOPIC_PREFIX}/room/${code}/broadcast`);
            this.mqttClient.subscribe(`${TOPIC_PREFIX}/room/${code}/to-client/${this.myId}`);
        }
    }

    unsubscribeRoomTopics(code) {
        if (!this.mqttClient || !code) return;
        try {
            this.mqttClient.unsubscribe(`${TOPIC_PREFIX}/room/${code}/to-host`);
            this.mqttClient.unsubscribe(`${TOPIC_PREFIX}/room/${code}/broadcast`);
            this.mqttClient.unsubscribe(`${TOPIC_PREFIX}/room/${code}/to-client/${this.myId}`);
        } catch (e) {}
    }

    publishBusTopic(topic, payloadObj, retain = false) {
        if (this.localChannel) {
            try { this.localChannel.postMessage({ topic, payload: payloadObj }); } catch (e) {}
        }
        if (this.mqttClient && this.mqttConnected) {
            try {
                this.mqttClient.publish(topic, JSON.stringify(payloadObj), { retain: !!retain });
            } catch (e) {}
        }
    }

    handleBusMessage(topic, data) {
        if (!data) return;

        // 1. Directory Query -> Active Host immediately publishes its public lobby listing!
        if (topic === `${TOPIC_PREFIX}/directory-query`) {
            if (this.isHost && this.roomCode && !(this.lobbyState && this.lobbyState.isPrivate)) {
                this.publishDirectoryListing();
            }
            return;
        }

        // 2. Active Lobbies Directory Update
        const dirPrefix = `${TOPIC_PREFIX}/directory/`;
        if (topic.startsWith(dirPrefix)) {
            const code = topic.slice(dirPrefix.length);
            if (data.closed) {
                this.activeLobbies.delete(code);
            } else if (data.roomCode) {
                // Ignore stale retained MQTT messages older than 15 seconds if timestamp is present
                if (data.publishedAt && Math.abs(Date.now() - data.publishedAt) > 25000) {
                    return;
                }
                this.activeLobbies.set(code, {
                    ...data,
                    updatedAt: Date.now()
                });
            }
            this.notifyActiveLobbiesUI();
            return;
        }

        if (!this.roomCode) return;

        // 3. Room Messages to Host
        if (this.isHost && topic === `${TOPIC_PREFIX}/room/${this.roomCode}/to-host`) {
            if (data.senderId && data.msg) {
                this.clientLastSeen.set(data.senderId, Date.now());
                this.handleMessageFromClient(data.senderId, data.msg);
            }
            return;
        }

        // 4. Room Messages to Client
        if (!this.isHost && (
            topic === `${TOPIC_PREFIX}/room/${this.roomCode}/broadcast` ||
            topic === `${TOPIC_PREFIX}/room/${this.roomCode}/to-client/${this.myId}`
        )) {
            if (data.msg) {
                this.handleMessageFromHost(data.msg);
            }
        }
    }

    onHeartbeatTick() {
        const now = Date.now();

        // Keep PeerJS Directory Hub alive for firewall-proof lobby discovery
        this.tryClaimOrConnectDirHub();

        // Prune stale lobbies (> 8.5 seconds without heartbeat)
        let changed = false;
        this.activeLobbies.forEach((info, code) => {
            if (this.isHost && code === this.roomCode) return;
            if (now - info.updatedAt > 8500) {
                this.activeLobbies.delete(code);
                changed = true;
            }
        });
        if (changed) {
            this.notifyActiveLobbiesUI();
        }

        // If Hosting, publish public lobby directory heartbeat & check for timed-out clients
        if (this.isHost && this.roomCode) {
            if (!(this.lobbyState && this.lobbyState.isPrivate)) {
                this.publishDirectoryListing();
            }
            if (!this.inMatch) {
                this.broadcastToClients({ type: 'HOST_PONG' });
            }

            const timedOutIds = [];
            this.clientLastSeen.forEach((lastTime, clientId) => {
                // 8.5s with zero heartbeats and zero state updates confirms client disconnection
                if (now - lastTime > 8500) {
                    timedOutIds.push(clientId);
                }
            });
            timedOutIds.forEach(clientId => this.handleConfirmedClientDisconnect(clientId));
            this.syncVoiceMesh(false);
        } else if (!this.isHost && this.roomCode && this.connected) {
            // Ensure we are actually registered in lobbyState.players; if missing for any reason, re-send JOIN_REQ!
            const amIInLobby = Array.isArray(this.lobbyState?.players) && this.lobbyState.players.some(p => p.id === this.myId);
            if (!amIInLobby) {
                this.sendToHost({
                    type: 'JOIN_REQ',
                    name: this.myName,
                    hatColor: this.myHatColor,
                    bling: this.sanitizeBlingList(this.myBling),
                    micGain: this.sound ? this.sound.micGain : 2.0,
                    micEnabled: !!(this.sound && this.sound.micEnabled)
                });
            }
            // Client sends lightweight keepalive to host
            this.sendToHost({
                type: 'PING',
                isSpeaking: !!(this.sound && this.sound.rawMicLevel > 0.02)
            });
            this.syncVoiceMesh(false);
            // Check if Host has stopped responding for > 12s
            if (now - this.lastHostMessageTime > 12000) {
                this.cleanup();
                if (this.cb.onHostDisconnected) {
                    this.cb.onHostDisconnected();
                }
            }
        }
    }

    handleConfirmedClientDisconnect(clientId) {
        if (!this.isHost || !clientId) return;
        this.clientLastSeen.delete(clientId);
        this.clientConns.delete(clientId);
        this.clientStateSeq.delete(clientId);
        this.sound.removePeerStream(clientId);
        this.outgoingVoiceCalls.delete(PEER_PREFIX + 'client-' + clientId);

        const p = this.lobbyState.players.find(pl => pl.id === clientId);
        if (!p) return;

        // Save disconnected player record by normalized username so they can rejoin seamlessly
        const normName = (p.name || '').trim().toLowerCase();
        if (normName) {
            this.disconnectedPlayers.set(normName, {
                id: p.id,
                name: p.name,
                role: p.role,
                hatColor: p.hatColor,
                bling: this.sanitizeBlingList(p.bling),
                wins: p.wins || 0,
                disconnectedAt: Date.now()
            });
        }

        this.lobbyState.players = this.lobbyState.players.filter(pl => pl.id !== clientId);
        this.ensureAllLobbyPlayersValid();
        this.appendSystemLobbyChat(`${p.name} left the lobby.`);
        this.broadcastLobbyState();
        this.publishDirectoryListing();

        // If currently in a match, have AI immediately take over their entity!
        if (this.inMatch && this.cb.onPlayerDisconnectedInMatch) {
            this.cb.onPlayerDisconnectedInMatch(p.id, p.name, p.role);
        }
    }

    publishDirectoryListing(closed = false) {
        if (!this.roomCode) return;
        const topic = `${TOPIC_PREFIX}/directory/${this.roomCode}`;

        if (closed || (this.lobbyState && this.lobbyState.isPrivate)) {
            const closePayload = { roomCode: this.roomCode, closed: true, publishedAt: Date.now() };
            this.publishBusTopic(topic, closePayload, true);
            this.activeLobbies.delete(this.roomCode);
            if (this.isDirHubServer) {
                this.broadcastDirHubSnapshot();
            } else if (this.dirHubConn && this.dirHubConn.open) {
                try { this.dirHubConn.send({ type: 'DIR_PUBLISH', listing: closePayload }); } catch (e) {}
            }
            this.notifyActiveLobbiesUI();
            return;
        }

        const leader = this.lobbyState.players.find(p => p.isLeader) || this.lobbyState.players[0];
        const activeCount = this.lobbyState.players.filter(p => p.role === 'krator' || p.role === 'fleshling').length;
        const listing = {
            roomCode: this.roomCode,
            hostName: leader ? leader.name : 'Host',
            mapId: this.lobbyState.mapId || 'realm',
            kolossCount: this.lobbyState.kolossCount || 2,
            humanCount: this.lobbyState.players.length,
            activeCount,
            maxPlayers: this.lobbyState.maxPlayers || 7,
            fleshlingCount: this.lobbyState.fleshlingCount,
            roundDuration: this.lobbyState.roundDuration,
            inMatch: this.inMatch,
            publishedAt: Date.now()
        };

        // Update local active lobbies map as well
        this.activeLobbies.set(this.roomCode, { ...listing, updatedAt: Date.now() });
        this.notifyActiveLobbiesUI();

        // Publish on MQTT + Local BroadcastChannel (with retain=true so new joiners see it immediately)
        this.publishBusTopic(topic, listing, true);

        // Publish on PeerJS Port-443 Directory Hub
        if (this.isDirHubServer) {
            this.broadcastDirHubSnapshot();
        } else if (this.dirHubConn && this.dirHubConn.open) {
            try { this.dirHubConn.send({ type: 'DIR_PUBLISH', listing }); } catch (e) {}
        }
    }

    sortActiveLobbies(items) {
        const getActive = (item) => {
            if (!item) return 0;
            if (typeof item.activeCount === 'number') return item.activeCount;
            const maxP = item.maxPlayers || ((item.fleshlingCount || 6) + 1);
            return Math.min(item.humanCount || 1, maxP);
        };
        const getSize = (item) => (item && (item.maxPlayers || ((item.fleshlingCount || 6) + 1))) || 7;
        return items.sort((a, b) => {
            // 1. Number of players actively in (descending)
            const activeDiff = getActive(b) - getActive(a);
            if (activeDiff !== 0) return activeDiff;
            // 2. Lobby size / max players (descending)
            const sizeDiff = getSize(b) - getSize(a);
            if (sizeDiff !== 0) return sizeDiff;
            // 3. Alphanumerical by room code (ascending)
            return String(a.roomCode || '').localeCompare(String(b.roomCode || ''), undefined, { numeric: true, sensitivity: 'base' });
        });
    }

    notifyActiveLobbiesUI() {
        if (this.cb.onActiveLobbiesChanged) {
            const list = this.sortActiveLobbies(Array.from(this.activeLobbies.values()));
            this.cb.onActiveLobbiesChanged(list);
        }
    }

    cleanup() {
        if (this.joinRetryTimer) {
            clearInterval(this.joinRetryTimer);
            this.joinRetryTimer = null;
        }

        if (!this.isHost && this.roomCode && this.connected) {
            try { this.sendToHost({ type: 'CLIENT_LEAVE' }); } catch (e) {}
        }

        if (this.isHost && this.roomCode) {
            this.publishDirectoryListing(true);
        }
        if (this.roomCode) {
            this.unsubscribeRoomTopics(this.roomCode);
        }

        this.clientConns.forEach(c => {
            try { c.close(); } catch (e) {}
        });
        this.clientConns.clear();
        this.clientLastSeen.clear();
        this.disconnectedPlayers.clear();

        if (this.hostConn) {
            try { this.hostConn.close(); } catch (e) {}
            this.hostConn = null;
        }

        this.mediaCalls.forEach(call => {
            try { call.close(); } catch (e) {}
        });
        this.mediaCalls.clear();
        this.outgoingVoiceCalls.clear();
        this.clientStateSeq.clear();
        this.lastHostSnapshotSeq = 0;

        if (this.peer) {
            try { this.peer.destroy(); } catch (e) {}
            this.peer = null;
        }

        this.roomCode = '';
        this.isHost = false;
        this.inMatch = false;
        this.connected = false;
        if (this.lobbyState) {
            this.lobbyState.chatMessages = [];
        }
    }

    /* ========================================================================
       HOST A NEW GAME LOBBY
       ======================================================================== */
    hostGame(username, hatColor, bling = null) {
        this.cleanup();
        this.isHost = true;
        this.inMatch = false;
        this.roomCode = this.generateRoomCode();
        this.connected = true;
        this.myName = ((username || 'KratorHost').trim() || 'KratorHost').slice(0, 18);
        this.myHatColor = hatColor || '#ef4444';
        if (Array.isArray(bling)) this.myBling = this.sanitizeBlingList(bling);

        this.lobbyState = {
            roomCode: this.roomCode,
            mapId: 'realm',
            kolossCount: 2,
            maxPlayers: 7,
            fleshlingCount: 6,
            roundDuration: 180,
            tremorUsesPerGame: 1,
            invisUsesPerGame: 1,
            isPrivate: false,
            inMatch: false,
            chatMessages: [],
            players: [
                {
                    id: this.myId,
                    name: this.myName,
                    role: 'krator',
                    hatColor: this.myHatColor,
                    bling: this.sanitizeBlingList(this.myBling),
                    isLeader: true,
                    isHostPeer: true,
                    wins: 0,
                    micGain: this.sound ? this.sound.micGain : 2.0,
                    micEnabled: !!(this.sound && this.sound.micEnabled)
                }
            ]
        };

        this.subscribeRoomTopics(this.roomCode);
        this.publishDirectoryListing();

        if (this.cb.onLobbyUpdated) {
            this.cb.onLobbyUpdated(this.lobbyState);
        }
        if (this.cb.onNetStatus) {
            this.cb.onNetStatus('HOSTING • CODE: ' + this.roomCode);
        }

        // Initialize PeerJS with TURN servers for P2P + 3D spatial voice chat
        this.initPeerJS(PEER_PREFIX + this.roomCode);
    }

    /* ========================================================================
       JOIN AN EXISTING GAME LOBBY BY CODE
       ======================================================================== */
    joinGame(code, username, hatColor, onError, bling = null) {
        this.cleanup();
        this.isHost = false;
        this.inMatch = false;
        this.roomCode = (code || '').trim().toUpperCase();
        this.myName = ((username || 'Fleshling').trim() || 'Fleshling').slice(0, 18);
        this.myHatColor = hatColor || '#3b82f6';
        if (Array.isArray(bling)) this.myBling = this.sanitizeBlingList(bling);

        this.joinErrorCb = onError || null;

        if (!this.roomCode || this.roomCode.length < 3) {
            if (onError) onError('Please enter a valid Lobby Code.');
            return;
        }

        this.subscribeRoomTopics(this.roomCode);
        this.initPeerJS(PEER_PREFIX + 'client-' + this.myId);

        let attempts = 0;
        const sendJoinAttempt = () => {
            const amIInLobby = Array.isArray(this.lobbyState?.players) && this.lobbyState.players.some(p => p.id === this.myId);
            if (this.connected && amIInLobby && (!this.lobbyState.inMatch || this.inMatch)) {
                clearInterval(this.joinRetryTimer);
                this.joinRetryTimer = null;
                return;
            }
            attempts++;
            this.sendToHost({
                type: 'JOIN_REQ',
                name: this.myName,
                hatColor: this.myHatColor,
                bling: this.sanitizeBlingList(this.myBling),
                micGain: this.sound ? this.sound.micGain : 2.0,
                micEnabled: !!(this.sound && this.sound.micEnabled)
            });

            if (attempts >= 15 && !this.connected) {
                clearInterval(this.joinRetryTimer);
                this.joinRetryTimer = null;
                if (onError) {
                    onError(`Could not find active lobby "${this.roomCode}". Check the Active Open Lobbies list!`);
                }
            }
        };

        sendJoinAttempt();
        this.joinRetryTimer = setInterval(sendJoinAttempt, 600);
    }

    isLobbyLeader() {
        const players = (this.lobbyState && this.lobbyState.players) || [];
        const me = players.find(p => p.id === this.myId);
        if (me) return !!me.isLeader;
        return !!this.isHost;
    }

    isPlayerLeader(playerId) {
        const players = (this.lobbyState && this.lobbyState.players) || [];
        const p = players.find(pl => pl.id === playerId);
        if (p) return !!p.isLeader;
        return playerId === this.myId && !!this.isHost;
    }

    /* ========================================================================
       PEERJS WEBRTC (WITH STUN/TURN FOR FULL-MESH 3D VOICE & DIRECT P2P)
       ======================================================================== */
    getPeerJsIdForPlayer(player) {
        if (!player || !this.roomCode) return null;
        if (player.isHostPeer || (this.isHost && player.id === this.myId)) {
            return PEER_PREFIX + this.roomCode;
        }
        return PEER_PREFIX + 'client-' + player.id;
    }

    resolvePlayerIdFromPeerJsId(peerJsId) {
        if (!peerJsId) return null;
        const clientPrefix = PEER_PREFIX + 'client-';
        if (peerJsId.startsWith(clientPrefix)) {
            return peerJsId.slice(clientPrefix.length);
        }
        if (this.roomCode && peerJsId === PEER_PREFIX + this.roomCode) {
            const players = (this.lobbyState && this.lobbyState.players) || [];
            const hostPlayer = players.find(p => p.isHostPeer) || players[0];
            return hostPlayer ? hostPlayer.id : peerJsId;
        }
        return peerJsId;
    }

    initPeerJS(customPeerId = null) {
        if (typeof Peer === 'undefined') return;
        try {
            const opts = {
                debug: 0,
                serialization: 'json',
                config: { iceServers: ICE_SERVERS }
            };
            this.peer = customPeerId ? new Peer(customPeerId, opts) : new Peer(opts);

            this.peer.on('open', () => {
                if (!this.isHost && this.roomCode) {
                    const hostPeerId = PEER_PREFIX + this.roomCode;
                    const conn = this.peer.connect(hostPeerId, { reliable: true, serialization: 'json' });
                    this.hostConn = conn;
                    conn.on('open', () => {
                        // Immediately send JOIN_REQ as soon as the direct WebRTC data channel opens!
                        this.sendToHost({
                            type: 'JOIN_REQ',
                            name: this.myName,
                            hatColor: this.myHatColor,
                            bling: this.sanitizeBlingList(this.myBling),
                            micGain: this.sound ? this.sound.micGain : 2.0,
                            micEnabled: !!(this.sound && this.sound.micEnabled)
                        });
                        this.syncVoiceMesh(false);
                    });
                    conn.on('data', (msg) => this.handleMessageFromHost(msg));
                } else if (this.isHost) {
                    this.syncVoiceMesh(false);
                }
            });

            this.peer.on('connection', (conn) => {
                conn.on('open', () => {
                    this.clientConns.set(conn.peer, conn);
                    const logicalId = this.resolvePlayerIdFromPeerJsId(conn.peer);
                    if (logicalId) {
                        this.clientConns.set(logicalId, conn);
                    }
                    if (this.sound && this.sound.micStream) {
                        this.callPeerWithMic(conn.peer, logicalId, false);
                    }
                });
                conn.on('data', (msg) => {
                    const sender = (msg && msg.senderId) || this.resolvePlayerIdFromPeerJsId(conn.peer) || conn.peer;
                    if (sender) {
                        // Map the logical player ID (`p-xxxxxx`) to this PeerJS connection so `sendToClient(playerId)` works over PeerJS!
                        this.clientConns.set(sender, conn);
                    }
                    this.handleMessageFromClient(sender, msg);
                });
            });

            this.peer.on('call', (call) => this.handleIncomingVoiceCall(call));
            this.peer.on('error', () => {});
        } catch (e) {}
    }

    callPeerWithMic(remotePeerId, logicalPlayerId = null, forceRecall = false) {
        if (!this.peer || !this.peer.open || !this.sound || !this.sound.micStream || !remotePeerId) return;
        const myPeerId = this.peer.id;
        if (myPeerId && remotePeerId === myPeerId) return;

        const existingOut = this.outgoingVoiceCalls.get(remotePeerId);
        if (!forceRecall && existingOut && existingOut.open) {
            return;
        }
        try {
            if (existingOut) {
                try { existingOut.close(); } catch (e) {}
                this.outgoingVoiceCalls.delete(remotePeerId);
            }
            const call = this.peer.call(remotePeerId, this.sound.micStream, {
                metadata: {
                    playerId: this.myId,
                    micGain: this.sound ? this.sound.micGain : 2.0
                }
            });
            if (!call) return;
            this.outgoingVoiceCalls.set(remotePeerId, call);
            this.mediaCalls.set(remotePeerId, call);
            call.on('stream', (remoteStream) => {
                const resolvedId = logicalPlayerId || this.resolvePlayerIdFromPeerJsId(remotePeerId);
                this.sound.attachPeerStream(resolvedId, remoteStream);
            });
            const onEnd = () => {
                if (this.outgoingVoiceCalls.get(remotePeerId) === call) {
                    this.outgoingVoiceCalls.delete(remotePeerId);
                }
            };
            call.on('close', onEnd);
            call.on('error', onEnd);
        } catch (e) {}
    }

    handleIncomingVoiceCall(call) {
        try {
            if (this.sound && this.sound.micStream) {
                call.answer(this.sound.micStream);
            } else {
                call.answer();
            }
            this.mediaCalls.set(call.peer, call);
            call.on('stream', (remoteStream) => {
                const callerPlayerId = (call.metadata && call.metadata.playerId) || this.resolvePlayerIdFromPeerJsId(call.peer);
                if (this.sound && callerPlayerId && call.metadata && typeof call.metadata.micGain === 'number') {
                    this.sound.setPeerMicGain(callerPlayerId, call.metadata.micGain);
                }
                this.sound.attachPeerStream(callerPlayerId, remoteStream);
            });
        } catch (e) {}
    }

    syncPeerMicGainsFromLobby() {
        if (!this.sound || !this.lobbyState || !Array.isArray(this.lobbyState.players)) return;
        this.lobbyState.players.forEach(p => {
            if (p && p.id && typeof p.micGain === 'number') {
                this.sound.setPeerMicGain(p.id, p.micGain);
            }
        });
    }

    // Full-mesh voice sync: ensures every player with an active microphone connects to ALL other players in the lobby/match
    syncVoiceMesh(forceRecall = false) {
        if (!this.peer || !this.peer.open || !this.sound || !this.sound.micStream || !this.roomCode) return;

        const players = (this.lobbyState && this.lobbyState.players) || [];
        if (players.length > 0) {
            players.forEach(p => {
                if (!p || p.id === this.myId) return;
                const remotePeerId = this.getPeerJsIdForPlayer(p);
                if (remotePeerId) {
                    this.callPeerWithMic(remotePeerId, p.id, forceRecall);
                }
            });
        } else if (!this.isHost) {
            this.callPeerWithMic(PEER_PREFIX + this.roomCode, null, forceRecall);
        }
    }

    notifyMicEnabled() {
        this.syncVoiceMesh(true);
        this.notifyMicSettingsChanged();
    }

    notifyMicSettingsChanged() {
        const micGain = this.sound ? this.sound.micGain : 2.0;
        const micEnabled = !!(this.sound && this.sound.micEnabled);
        if (!this.roomCode) return;

        if (this.isHost) {
            const me = (this.lobbyState && this.lobbyState.players || []).find(p => p.id === this.myId);
            if (me) {
                me.micGain = micGain;
                me.micEnabled = micEnabled;
            }
            this.broadcastToClients({
                type: 'MIC_SETTINGS_UPDATED',
                playerId: this.myId,
                micGain,
                micEnabled
            });
            if (!this.inMatch && this.cb.onLobbyUpdated) {
                this.cb.onLobbyUpdated(this.lobbyState);
            }
        } else {
            this.sendToHost({
                type: 'MIC_SETTINGS_REQ',
                micGain,
                micEnabled
            });
        }
    }

    /* ========================================================================
       LOBBY & MATCH MESSAGE HANDLING
       ======================================================================== */
    handleMessageFromClient(peerId, msg) {
        if (!msg || !msg.type) return;
        if (msg.type !== 'PING' && this.isDuplicatePacket(msg._mid)) {
            return;
        }

        if (msg.type === 'CLIENT_LEAVE') {
            this.handleConfirmedClientDisconnect(peerId);
            return;
        }

        this.clientLastSeen.set(peerId, Date.now());

        switch (msg.type) {
            case 'PING': {
                if (this.sound && msg.isSpeaking !== undefined) {
                    this.sound.setPeerNetworkSpeaking(peerId, !!msg.isSpeaking);
                }
                const inLobby = Array.isArray(this.lobbyState?.players) && this.lobbyState.players.some(p => p.id === peerId);
                if (!inLobby) {
                    this.sendToClient(peerId, { type: 'NEED_JOIN_REQ' });
                }
                break;
            }

            case 'REQ_MATCH_SYNC':
            case 'JOIN_REQ': {
                let rawName = ((msg.name || 'Gnome').trim() || 'Gnome').slice(0, 18);
                const normName = rawName.toLowerCase();

                const existing = this.lobbyState.players.find(p => p.id === peerId);

                // 1. Check if this player is rejoining with the same username from disconnectedPlayers
                //    or replacing a genuinely timed-out (> 7.5s silent) stale connection
                const savedDisc = !existing ? this.disconnectedPlayers.get(normName) : null;
                const sameNameStale = !existing ? this.lobbyState.players.find(p => {
                    if (p.isHostPeer || p.id === peerId) return false;
                    if ((p.name || '').trim().toLowerCase() !== normName) return false;
                    const lastSeen = this.clientLastSeen.get(p.id) || 0;
                    return (Date.now() - lastSeen) > 7500;
                }) : null;

                if (savedDisc || sameNameStale) {
                    const prev = savedDisc || sameNameStale;
                    const oldId = prev.id;
                    this.disconnectedPlayers.delete(normName);

                    if (sameNameStale) {
                        this.clientLastSeen.delete(oldId);
                        this.clientConns.delete(oldId);
                        this.clientStateSeq.delete(oldId);
                        this.lobbyState.players = this.lobbyState.players.filter(p => p.id !== oldId);
                    }

                    const maxP = this.lobbyState.maxPlayers || 7;
                    const activeCount = this.lobbyState.players.filter(
                        p => p.id !== peerId && (p.role === 'krator' || p.role === 'fleshling')
                    ).length;

                    // Restore previous role if an active slot is open; if active slots are full, join as spectator!
                    let restoredRole = prev.role || 'fleshling';
                    if (activeCount >= maxP) {
                        restoredRole = 'spectator';
                    } else if (restoredRole === 'krator') {
                        if (this.lobbyState.mapId === 'koloss') {
                            const otherKratorsCount = this.lobbyState.players.filter(p => p.role === 'krator' && p.id !== peerId).length;
                            if (otherKratorsCount >= maxP - 1) restoredRole = 'fleshling';
                        } else {
                            const otherKrator = this.lobbyState.players.find(p => p.role === 'krator' && p.id !== peerId);
                            if (otherKrator) restoredRole = 'fleshling';
                        }
                    }

                    const existingSelf = this.lobbyState.players.find(p => p.id === peerId);
                    const joinMicGain = typeof msg.micGain === 'number' ? msg.micGain : (prev.micGain || 2.0);
                    const joinMicEnabled = msg.micEnabled !== undefined ? !!msg.micEnabled : !!prev.micEnabled;
                    const restoredBling = Array.isArray(msg.bling)
                        ? this.sanitizeBlingList(msg.bling)
                        : this.sanitizeBlingList(prev.bling);
                    if (!existingSelf) {
                        this.lobbyState.players.push({
                            id: peerId,
                            name: rawName,
                            role: restoredRole,
                            hatColor: msg.hatColor || prev.hatColor || '#3b82f6',
                            bling: restoredBling,
                            isLeader: false,
                            isHostPeer: false,
                            wins: prev.wins || 0,
                            micGain: joinMicGain,
                            micEnabled: joinMicEnabled
                        });
                    } else {
                        existingSelf.micGain = joinMicGain;
                        existingSelf.micEnabled = joinMicEnabled;
                        existingSelf.bling = restoredBling;
                    }
                    if (this.sound) {
                        this.sound.setPeerMicGain(peerId, joinMicGain);
                    }

                    this.ensureAllLobbyPlayersValid();
                    this.appendSystemLobbyChat(`${rawName} rejoined the lobby.`);
                    this.broadcastLobbyState();
                    this.publishDirectoryListing();

                    // If a match is currently active, immediately rejoin them and give them back control of their entity!
                    if (this.inMatch && this.cb.onPlayerRejoinedInMatch) {
                        this.cb.onPlayerRejoinedInMatch(oldId, peerId, rawName, restoredRole, msg.hatColor || prev.hatColor);
                    }
                    break;
                }

                // 2. Normal join (or duplicate JOIN_REQ / REQ_MATCH_SYNC from an already-registered peerId):
                // If active player slots (maxPlayers) are full, new players automatically join as a Spectator!
                const maxP = this.lobbyState.maxPlayers || 7;

                // Ensure display name does not collide with an already-active player in the lobby
                if (!existing) {
                    rawName = this.resolveUniquePlayerName(rawName, peerId);
                }

                const joinMicGain = typeof msg.micGain === 'number' ? msg.micGain : (existing?.micGain || 2.0);
                const joinMicEnabled = msg.micEnabled !== undefined ? !!msg.micEnabled : !!(existing && existing.micEnabled);
                const joinBling = Array.isArray(msg.bling)
                    ? this.sanitizeBlingList(msg.bling)
                    : (existing ? this.sanitizeBlingList(existing.bling) : []);
                if (!existing) {
                    const activeCount = this.lobbyState.players.filter(
                        p => p.role === 'krator' || p.role === 'fleshling'
                    ).length;
                    const initialRole = (activeCount >= maxP || this.inMatch) ? 'spectator' : 'fleshling';
                    this.lobbyState.players.push({
                        id: peerId,
                        name: rawName,
                        role: initialRole,
                        hatColor: msg.hatColor || '#3b82f6',
                        bling: joinBling,
                        isLeader: false,
                        isHostPeer: false,
                        wins: 0,
                        micGain: joinMicGain,
                        micEnabled: joinMicEnabled
                    });
                } else {
                    existing.micGain = joinMicGain;
                    existing.micEnabled = joinMicEnabled;
                    if (Array.isArray(msg.bling)) {
                        existing.bling = joinBling;
                    }
                }
                if (this.sound) {
                    this.sound.setPeerMicGain(peerId, joinMicGain);
                }
                this.ensureAllLobbyPlayersValid();
                if (!existing) {
                    this.appendSystemLobbyChat(`${rawName} joined the lobby.`);
                }
                this.broadcastLobbyState();
                this.publishDirectoryListing();

                // If a match is in progress, immediately send them the live match state (matching their name/id if they own an entity)!
                if (this.inMatch && this.cb.onPlayerRejoinedInMatch) {
                    const joinedPlayer = this.lobbyState.players.find(p => p.id === peerId);
                    const roleForMatch = joinedPlayer ? joinedPlayer.role : 'spectator';
                    this.cb.onPlayerRejoinedInMatch(peerId, peerId, rawName, roleForMatch, msg.hatColor || '#3b82f6');
                }
                break;
            }

            case 'ROLE_REQ': {
                this.setPlayerRole(peerId, msg.role, msg.hatColor);
                break;
            }

            case 'NAME_REQ': {
                this.setPlayerName(peerId, msg.name);
                break;
            }

            case 'BLING_REQ': {
                this.setPlayerBling(peerId, msg.bling);
                break;
            }

            case 'LOBBY_CHAT_REQ': {
                this.appendLobbyChatAuthority(peerId, msg.text);
                break;
            }

            case 'LEADER_SETTINGS_REQ': {
                if (this.isPlayerLeader(peerId)) {
                    this.applyLeaderSettingsAuthority(
                        msg.maxPlayers,
                        msg.roundDuration,
                        msg.mapId,
                        msg.kolossCount,
                        msg.tremorUsesPerGame,
                        msg.invisUsesPerGame,
                        msg.isPrivate
                    );
                }
                break;
            }

            case 'LEADER_TRANSFER_REQ': {
                if (this.isPlayerLeader(peerId)) {
                    this.applyTransferLeaderAuthority(msg.targetId);
                }
                break;
            }

            case 'LEADER_KICK_REQ': {
                if (this.isPlayerLeader(peerId)) {
                    this.applyKickPlayerAuthority(msg.targetId, !!msg.decreaseMaxPlayers);
                }
                break;
            }

            case 'LEADER_START_MATCH_REQ': {
                if (this.isPlayerLeader(peerId) && this.cb.onLeaderStartMatchReq) {
                    this.cb.onLeaderStartMatchReq();
                }
                break;
            }

            case 'MIC_SETTINGS_REQ': {
                const p = (this.lobbyState && this.lobbyState.players || []).find(pl => pl.id === peerId);
                const newGain = typeof msg.micGain === 'number' ? msg.micGain : 2.0;
                const newEnabled = !!msg.micEnabled;
                if (p) {
                    p.micGain = newGain;
                    p.micEnabled = newEnabled;
                }
                if (this.sound) {
                    this.sound.setPeerMicGain(peerId, newGain);
                }
                this.broadcastToClients({
                    type: 'MIC_SETTINGS_UPDATED',
                    playerId: peerId,
                    micGain: newGain,
                    micEnabled: newEnabled
                });
                if (newEnabled) {
                    this.syncVoiceMesh(false);
                }
                if (!this.inMatch && this.cb.onLobbyUpdated) {
                    this.cb.onLobbyUpdated(this.lobbyState);
                }
                break;
            }

            case 'PLAYER_STATE': {
                if (typeof msg._seq === 'number') {
                    const prevSeq = this.clientStateSeq.get(peerId) || 0;
                    if (msg._seq <= prevSeq && (prevSeq - msg._seq) < 5000) {
                        break;
                    }
                    this.clientStateSeq.set(peerId, msg._seq);
                }
                if (this.cb.onClientStateUpdate) {
                    this.cb.onClientStateUpdate(peerId, msg.state);
                }
                break;
            }

            case 'CLIENT_BOULDER_HIT': {
                if (this.cb.onClientBoulderHit) {
                    this.cb.onClientBoulderHit(msg.boulderId, peerId);
                }
                break;
            }

            case 'CLIENT_KRATOR_ACTION': {
                if (this.cb.onClientKratorAction) {
                    this.cb.onClientKratorAction(peerId, msg.yaw, msg.pitch);
                }
                break;
            }

            case 'CLIENT_KRATOR_TREMOR': {
                if (this.cb.onClientKratorTremor) {
                    this.cb.onClientKratorTremor(peerId);
                }
                break;
            }

            case 'CLIENT_RIPPLE': {
                if (this.cb.onClientRipple) {
                    this.cb.onClientRipple(peerId, msg.pos, msg.intensity, msg.label, msg.sourceRole);
                }
                break;
            }

            case 'CLIENT_WIGGLE_FREE': {
                if (this.cb.onClientWiggleFree) {
                    this.cb.onClientWiggleFree(peerId);
                }
                break;
            }

            case 'CLIENT_PLACE_BOULDER': {
                if (this.cb.onClientPlaceBoulder) {
                    this.cb.onClientPlaceBoulder(peerId, msg.yaw, msg.x, msg.y, msg.z);
                }
                break;
            }
        }
    }

    handleMessageFromHost(msg) {
        if (!msg || !msg.type) return;
        // Filter targeted messages intended for a specific client ID
        if (msg.targetClientId && msg.targetClientId !== this.myId) {
            return;
        }
        if (msg.type !== 'HOST_PONG' && this.isDuplicatePacket(msg._mid)) {
            return;
        }

        this.lastHostMessageTime = Date.now();

        switch (msg.type) {
            case 'HOST_PONG':
                break;

            case 'NEED_JOIN_REQ': {
                this.sendToHost({
                    type: 'JOIN_REQ',
                    name: this.myName,
                    hatColor: this.myHatColor,
                    bling: this.sanitizeBlingList(this.myBling),
                    micGain: this.sound ? this.sound.micGain : 2.0,
                    micEnabled: !!(this.sound && this.sound.micEnabled)
                });
                break;
            }

            case 'JOIN_REJECTED': {
                const errReason = msg.reason || 'Lobby is full! No more players can join.';
                const errCb = this.joinErrorCb;
                this.joinErrorCb = null;
                this.cleanup();
                if (errCb) {
                    errCb(errReason);
                }
                if (this.cb.onJoinRejected) {
                    this.cb.onJoinRejected(errReason);
                }
                break;
            }

            case 'KICKED_FROM_LOBBY': {
                const kickReason = msg.reason || 'You were kicked from the lobby by the leader.';
                this.cleanup();
                if (this.cb.onKickedFromLobby) {
                    this.cb.onKickedFromLobby(kickReason);
                }
                break;
            }

            case 'LOBBY_STATE': {
                const amIInLobby = Array.isArray(msg.state?.players) && msg.state.players.some(p => p.id === this.myId);
                if (!amIInLobby) {
                    // We received a broadcast LOBBY_STATE before our JOIN_REQ was processed!
                    // Do NOT mark connected or stop joinRetryTimer — immediately send JOIN_REQ!
                    this.sendToHost({
                        type: 'JOIN_REQ',
                        name: this.myName,
                        hatColor: this.myHatColor,
                        micGain: this.sound ? this.sound.micGain : 2.0,
                        micEnabled: !!(this.sound && this.sound.micEnabled)
                    });
                    break;
                }

                this.connected = true;
                this.lobbyState = msg.state;
                const meRec = (this.lobbyState && this.lobbyState.players || []).find(p => p.id === this.myId);
                if (meRec && meRec.name) {
                    this.myName = meRec.name;
                }

                // Ensure Host voice stream (if attached before LOBBY_STATE arrived) is keyed by Host's logical player ID!
                const hostPlayer = (this.lobbyState && this.lobbyState.players || []).find(p => p.isHostPeer) || (this.lobbyState && this.lobbyState.players || [])[0];
                if (hostPlayer && this.roomCode && this.sound) {
                    this.sound.remapPeerStreamId(PEER_PREFIX + this.roomCode, hostPlayer.id);
                }
                this.syncPeerMicGainsFromLobby();
                this.syncVoiceMesh(false);

                // If the Host is currently in an active match and we haven't entered the match yet,
                // request immediate match sync instead of sitting on "Waiting for leader to start the hunt..."!
                if (msg.state && msg.state.inMatch && !this.inMatch) {
                    this.sendToHost({
                        type: 'REQ_MATCH_SYNC',
                        name: this.myName,
                        hatColor: this.myHatColor,
                        micGain: this.sound ? this.sound.micGain : 2.0,
                        micEnabled: !!(this.sound && this.sound.micEnabled)
                    });
                    break;
                }

                if (this.joinRetryTimer) {
                    clearInterval(this.joinRetryTimer);
                    this.joinRetryTimer = null;
                }
                if (!this.inMatch && this.cb.onLobbyUpdated) {
                    this.cb.onLobbyUpdated(this.lobbyState);
                }
                break;
            }

            case 'MIC_SETTINGS_UPDATED': {
                if (msg.playerId && typeof msg.micGain === 'number' && this.sound) {
                    this.sound.setPeerMicGain(msg.playerId, msg.micGain);
                }
                const p = (this.lobbyState && this.lobbyState.players || []).find(pl => pl.id === msg.playerId);
                if (p) {
                    if (typeof msg.micGain === 'number') p.micGain = msg.micGain;
                    if (msg.micEnabled !== undefined) p.micEnabled = !!msg.micEnabled;
                }
                if (msg.micEnabled && msg.playerId !== this.myId) {
                    this.syncVoiceMesh(false);
                }
                if (!this.inMatch && this.cb.onLobbyUpdated) {
                    this.cb.onLobbyUpdated(this.lobbyState);
                }
                break;
            }

            case 'LOBBY_CHAT_MSG': {
                const entry = msg.entry;
                if (entry && entry.id && typeof entry.text === 'string') {
                    if (!Array.isArray(this.lobbyState.chatMessages)) {
                        this.lobbyState.chatMessages = [];
                    }
                    if (!this.lobbyState.chatMessages.some(m => m.id === entry.id)) {
                        this.lobbyState.chatMessages.push(entry);
                        if (this.lobbyState.chatMessages.length > 60) {
                            this.lobbyState.chatMessages.splice(0, this.lobbyState.chatMessages.length - 60);
                        }
                        if (this.cb.onLobbyChatMessage) {
                            this.cb.onLobbyChatMessage(entry);
                        }
                    }
                }
                break;
            }

            case 'MATCH_START': {
                this.connected = true;
                this.inMatch = true;
                this.lastHostSnapshotSeq = 0;
                if (this.joinRetryTimer) {
                    clearInterval(this.joinRetryTimer);
                    this.joinRetryTimer = null;
                }
                this.syncVoiceMesh(false);
                if (this.cb.onMatchStart) {
                    this.cb.onMatchStart(msg.payload);
                }
                break;
            }

            case 'MATCH_REJOIN': {
                this.connected = true;
                this.inMatch = true;
                this.lastHostSnapshotSeq = 0;
                if (this.joinRetryTimer) {
                    clearInterval(this.joinRetryTimer);
                    this.joinRetryTimer = null;
                }
                this.syncVoiceMesh(false);
                if (this.cb.onMatchRejoin) {
                    this.cb.onMatchRejoin(msg.payload);
                }
                break;
            }

            case 'ENTITY_CONTROL_CHANGED': {
                if (this.cb.onEntityControlChanged) {
                    this.cb.onEntityControlChanged(msg);
                }
                break;
            }

            case 'WORLD_SNAPSHOT': {
                // If we receive a live 25Hz WORLD_SNAPSHOT while still on the Menu/Lobby screen (!this.inMatch),
                // automatically request the full match state from the Host so we join the active game immediately!
                if (!this.inMatch) {
                    const now = Date.now();
                    if (now - this.lastMatchSyncReqTime > 650) {
                        this.lastMatchSyncReqTime = now;
                        this.sendToHost({
                            type: 'REQ_MATCH_SYNC',
                            name: this.myName,
                            hatColor: this.myHatColor
                        });
                    }
                    break;
                }
                if (typeof msg._seq === 'number') {
                    if (msg._seq <= this.lastHostSnapshotSeq && (this.lastHostSnapshotSeq - msg._seq) < 5000) {
                        break;
                    }
                    this.lastHostSnapshotSeq = msg._seq;
                }
                if (this.cb.onWorldSnapshot) {
                    this.cb.onWorldSnapshot(msg.snapshot);
                }
                break;
            }

            case 'BOULDER_DESTROY': {
                if (this.cb.onBoulderDestroy) {
                    this.cb.onBoulderDestroy(msg.boulderId, msg.destroyerId);
                }
                break;
            }

            case 'BOULDER_SPAWNED': {
                if (this.cb.onBoulderSpawned) {
                    this.cb.onBoulderSpawned(msg.boulder, msg.placerId, msg.placerName);
                }
                break;
            }

            case 'FLESHLING_CRUSHED': {
                if (this.cb.onFleshlingCrushed) {
                    this.cb.onFleshlingCrushed(msg.fleshlingId, msg.name, msg.deathType, msg.x, msg.y, msg.z);
                }
                break;
            }

            case 'SOUND_RIPPLE': {
                if (this.cb.onSoundRipple) {
                    this.cb.onSoundRipple(msg.pos, msg.intensity, msg.sourceId, msg.label, msg.sourceRole);
                }
                break;
            }

            case 'KRATOR_TREMOR': {
                if (this.cb.onKratorTremor) {
                    this.cb.onKratorTremor(msg.actorId);
                }
                break;
            }

            case 'FLESHLING_ESCAPED_GRIP': {
                if (this.cb.onFleshlingEscapedGrip) {
                    this.cb.onFleshlingEscapedGrip(msg.fleshlingId, msg.name, msg.reason);
                }
                break;
            }

            case 'ROUND_OVER': {
                this.inMatch = false;
                if (this.lobbyState) this.lobbyState.inMatch = false;
                if (msg.result && Array.isArray(msg.result.lobbyPlayers)) {
                    this.lobbyState.players = msg.result.lobbyPlayers;
                }
                this.syncPeerMicGainsFromLobby();
                if (this.cb.onRoundOver) {
                    this.cb.onRoundOver(msg.result);
                }
                break;
            }
        }
    }

    resolveUniquePlayerName(rawName, excludePlayerId = null) {
        const clean = ((rawName || '').trim() || 'Explorer').slice(0, 18);
        let candidate = clean;
        let suffix = 2;
        const players = (this.lobbyState && this.lobbyState.players) || [];
        while (players.some(p => p.id !== excludePlayerId && (p.name || '').trim().toLowerCase() === candidate.toLowerCase())) {
            const base = clean.slice(0, 14);
            candidate = `${base} (${suffix++})`;
        }
        return candidate;
    }

    requestNameChange(newName) {
        const clean = (newName || '').trim().slice(0, 18);
        if (!clean) return;
        if (this.isHost) {
            this.setPlayerName(this.myId, clean);
        } else {
            this.sendToHost({
                type: 'NAME_REQ',
                name: clean
            });
        }
    }

    setPlayerName(playerId, desiredName) {
        if (!this.isHost || !this.lobbyState) return;
        const player = (this.lobbyState.players || []).find(p => p.id === playerId);
        if (!player) return;

        const clean = (desiredName || '').trim().slice(0, 18);
        if (!clean) return;

        const uniqueName = this.resolveUniquePlayerName(clean, playerId);
        const prevName = player.name;
        player.name = uniqueName;
        if (playerId === this.myId) {
            this.myName = uniqueName;
        }
        this.ensureAllLobbyPlayersValid();
        if (prevName && prevName !== uniqueName) {
            this.appendSystemLobbyChat(`${prevName} is now known as ${uniqueName}.`);
        }
        this.broadcastLobbyState();
        this.publishDirectoryListing();
    }

    sendLobbyChat(rawText) {
        const clean = String(rawText || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (!clean || !this.roomCode) return false;
        const now = Date.now();
        if (this.lastChatSendTime && (now - this.lastChatSendTime) < 220) {
            return false;
        }
        this.lastChatSendTime = now;
        if (this.isHost) {
            this.appendLobbyChatAuthority(this.myId, clean);
        } else {
            this.sendToHost({
                type: 'LOBBY_CHAT_REQ',
                text: clean
            });
        }
        return true;
    }

    appendLobbyChatAuthority(senderId, rawText) {
        if (!this.isHost || !this.lobbyState) return;
        const clean = String(rawText || '').replace(/\s+/g, ' ').trim().slice(0, 200);
        if (!clean) return;
        const player = (this.lobbyState.players || []).find(p => p.id === senderId);
        if (!player) return;

        if (!Array.isArray(this.lobbyState.chatMessages)) {
            this.lobbyState.chatMessages = [];
        }
        const entry = {
            id: 'c-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
            senderId: player.id,
            senderName: player.name || 'Player',
            role: player.role || 'fleshling',
            hatColor: player.hatColor || '#4ade80',
            text: clean,
            ts: Date.now()
        };
        this.lobbyState.chatMessages.push(entry);
        if (this.lobbyState.chatMessages.length > 60) {
            this.lobbyState.chatMessages.splice(0, this.lobbyState.chatMessages.length - 60);
        }
        this.broadcastToClients({
            type: 'LOBBY_CHAT_MSG',
            entry
        });
        if (this.cb.onLobbyChatMessage) {
            this.cb.onLobbyChatMessage(entry);
        }
    }

    appendSystemLobbyChat(rawText) {
        if (!this.isHost || !this.lobbyState) return;
        const clean = String(rawText || '').trim().slice(0, 200);
        if (!clean) return;
        if (!Array.isArray(this.lobbyState.chatMessages)) {
            this.lobbyState.chatMessages = [];
        }
        const entry = {
            id: 's-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 6),
            senderId: 'system',
            senderName: 'Realm',
            role: 'system',
            hatColor: '#c99e52',
            text: clean,
            ts: Date.now()
        };
        this.lobbyState.chatMessages.push(entry);
        if (this.lobbyState.chatMessages.length > 60) {
            this.lobbyState.chatMessages.splice(0, this.lobbyState.chatMessages.length - 60);
        }
        this.broadcastToClients({
            type: 'LOBBY_CHAT_MSG',
            entry
        });
        if (this.cb.onLobbyChatMessage) {
            this.cb.onLobbyChatMessage(entry);
        }
    }

    requestRoleChange(role, hatColor) {
        if (this.isHost) {
            this.setPlayerRole(this.myId, role, hatColor);
        } else {
            this.sendToHost({
                type: 'ROLE_REQ',
                role,
                hatColor
            });
        }
    }

    ensureAllLobbyPlayersValid() {
        if (!this.isHost || !this.lobbyState) return;
        if (!Array.isArray(this.lobbyState.players)) {
            this.lobbyState.players = [];
        }

        // Deduplicate by player ID if any duplicate entries ever occurred
        const seenIds = new Set();
        this.lobbyState.players = this.lobbyState.players.filter(p => {
            if (!p || !p.id || seenIds.has(p.id)) return false;
            seenIds.add(p.id);
            return true;
        });

        // Ensure Host himself is always in the lobby players list
        if (!this.lobbyState.players.some(p => p.id === this.myId)) {
            this.lobbyState.players.unshift({
                id: this.myId,
                name: this.myName || 'Host',
                role: 'fleshling',
                hatColor: this.myHatColor || '#ef4444',
                bling: this.sanitizeBlingList(this.myBling),
                isLeader: false,
                isHostPeer: true,
                wins: 0,
                micGain: this.sound ? this.sound.micGain : 2.0,
                micEnabled: !!(this.sound && this.sound.micEnabled)
            });
        }

        // Ensure at least one player is Leader; if current Leader left, fallback to Host
        const hasLeader = this.lobbyState.players.some(p => p.isLeader);
        if (!hasLeader && this.lobbyState.players.length > 0) {
            const hostP = this.lobbyState.players.find(p => p.id === this.myId) || this.lobbyState.players[0];
            hostP.isLeader = true;
        }

        const validMaps = ['realm', 'meadow', 'koloss'];
        if (!validMaps.includes(this.lobbyState.mapId)) {
            this.lobbyState.mapId = 'realm';
        }
        const isKolossMode = this.lobbyState.mapId === 'koloss';

        const maxP = Math.max(2, Math.min(13, parseInt(this.lobbyState.maxPlayers, 10) || 7));
        this.lobbyState.maxPlayers = maxP;

        const parsedTremor = parseInt(this.lobbyState.tremorUsesPerGame, 10);
        this.lobbyState.tremorUsesPerGame = Number.isFinite(parsedTremor) ? Math.max(0, Math.min(10, parsedTremor)) : 1;
        const parsedInvis = parseInt(this.lobbyState.invisUsesPerGame, 10);
        this.lobbyState.invisUsesPerGame = Number.isFinite(parsedInvis) ? Math.max(0, Math.min(10, parsedInvis)) : 1;
        this.lobbyState.isPrivate = !!this.lobbyState.isPrivate;

        // Ensure valid role strings & bling arrays
        this.lobbyState.players.forEach(p => {
            if (p.id === this.myId) p.isHostPeer = true;
            if (p.role !== 'krator' && p.role !== 'fleshling' && p.role !== 'spectator') {
                p.role = 'fleshling';
            }
            p.bling = this.sanitizeBlingList(p.bling);
        });

        // Enforce active player slot cap (maxPlayers = Krator/Koloss + Fleshlings):
        // If there are more active players than maxPlayers (e.g. after Leader decreases maxPlayers),
        // turn the last active player(s) in the list into a Spectator!
        let activeCount = this.lobbyState.players.filter(p => p.role === 'krator' || p.role === 'fleshling').length;
        for (let i = this.lobbyState.players.length - 1; i >= 0 && activeCount > maxP; i--) {
            const p = this.lobbyState.players[i];
            if (p.role === 'krator' || p.role === 'fleshling') {
                p.role = 'spectator';
                activeCount--;
            }
        }

        if (!isKolossMode) {
            // Classic / Meadow Mode: at most 1 human Krator
            let kratorFound = false;
            this.lobbyState.players.forEach(p => {
                if (p.role === 'krator') {
                    if (kratorFound) {
                        p.role = 'fleshling';
                    } else {
                        kratorFound = true;
                    }
                }
            });
            this.lobbyState.kolossCount = 1;
            this.lobbyState.fleshlingCount = Math.max(1, maxP - 1);
        } else {
            // Koloss Realm Mode: there can be as many Koloss/Fleshlings as the lobby wants, with at least 1 of each!
            let humanKoloss = this.lobbyState.players.filter(p => p.role === 'krator').length;
            for (let i = this.lobbyState.players.length - 1; i >= 0 && humanKoloss > maxP - 1; i--) {
                const p = this.lobbyState.players[i];
                if (p.role === 'krator') {
                    p.role = 'fleshling';
                    humanKoloss--;
                }
            }
            let humanFleshlings = this.lobbyState.players.filter(p => p.role === 'fleshling').length;
            for (let i = this.lobbyState.players.length - 1; i >= 0 && humanFleshlings > maxP - 1; i--) {
                const p = this.lobbyState.players[i];
                if (p.role === 'fleshling') {
                    p.role = 'krator';
                    humanFleshlings--;
                    humanKoloss++;
                }
            }
            const rawKolossTarget = parseInt(this.lobbyState.kolossCount, 10) || 2;
            const minKoloss = Math.max(1, humanKoloss);
            const maxKoloss = Math.max(1, maxP - Math.max(1, humanFleshlings));
            const effectiveKoloss = Math.max(minKoloss, Math.min(maxKoloss, rawKolossTarget));
            this.lobbyState.kolossCount = effectiveKoloss;
            this.lobbyState.fleshlingCount = Math.max(1, maxP - effectiveKoloss);
        }
    }

    setPlayerRole(playerId, desiredRole, hatColor) {
        if (!this.isHost) return;
        const player = this.lobbyState.players.find(p => p.id === playerId);
        if (!player) return;

        if (hatColor) {
            player.hatColor = hatColor;
        }

        const maxP = Math.max(2, Math.min(13, parseInt(this.lobbyState.maxPlayers, 10) || 7));
        const isKolossMode = this.lobbyState.mapId === 'koloss';
        const activeOthersCount = this.lobbyState.players.filter(
            p => p.id !== playerId && (p.role === 'krator' || p.role === 'fleshling')
        ).length;

        if (desiredRole === 'spectator') {
            player.role = 'spectator';
        } else if (desiredRole === 'fleshling') {
            // Allowed if an active slot is free (and in Koloss mode when lobby is full, leaves at least 1 Koloss)
            if (activeOthersCount < maxP) {
                if (isKolossMode) {
                    const otherFleshlings = this.lobbyState.players.filter(p => p.id !== playerId && p.role === 'fleshling').length;
                    if (otherFleshlings < maxP - 1) {
                        player.role = 'fleshling';
                        const newFleshlings = otherFleshlings + 1;
                        if (this.lobbyState.kolossCount > maxP - newFleshlings) {
                            this.lobbyState.kolossCount = Math.max(1, maxP - newFleshlings);
                        }
                    }
                } else {
                    player.role = 'fleshling';
                }
            }
        } else if (desiredRole === 'krator') {
            if (isKolossMode) {
                // In Koloss mode, any number of players can choose Koloss as long as at least 1 slot remains for Fleshling!
                const otherKrators = this.lobbyState.players.filter(p => p.id !== playerId && p.role === 'krator').length;
                if (otherKrators < maxP - 1 && activeOthersCount < maxP) {
                    player.role = 'krator';
                    const newKoloss = otherKrators + 1;
                    if ((this.lobbyState.kolossCount || 1) < newKoloss) {
                        this.lobbyState.kolossCount = newKoloss;
                    }
                }
            } else {
                // Classic / Meadow Mode: Allowed if Krator slot is unclaimed AND an active slot is free
                const currentKrator = this.lobbyState.players.find(p => p.role === 'krator' && p.id !== playerId);
                if (!currentKrator && activeOthersCount < maxP) {
                    player.role = 'krator';
                }
            }
        }

        this.ensureAllLobbyPlayersValid();
        this.broadcastLobbyState();
        this.publishDirectoryListing();
    }

    requestBlingChange(blingList) {
        const clean = this.sanitizeBlingList(blingList);
        this.myBling = clean;
        if (!this.roomCode) return;
        if (this.isHost) {
            this.setPlayerBling(this.myId, clean);
        } else {
            this.sendToHost({
                type: 'BLING_REQ',
                bling: clean
            });
        }
    }

    setPlayerBling(playerId, blingList) {
        if (!this.isHost || !this.lobbyState) return;
        const player = (this.lobbyState.players || []).find(p => p.id === playerId);
        if (!player) return;
        player.bling = this.sanitizeBlingList(blingList);
        if (playerId === this.myId) {
            this.myBling = [...player.bling];
        }
        this.broadcastLobbyState();
    }

    requestUpdateLeaderSettings(maxPlayers, roundDuration, mapId, kolossCount, tremorUsesPerGame, invisUsesPerGame, isPrivate) {
        if (!this.isLobbyLeader()) return;
        const nextTremor = tremorUsesPerGame !== undefined ? tremorUsesPerGame : this.lobbyState.tremorUsesPerGame;
        const nextInvis = invisUsesPerGame !== undefined ? invisUsesPerGame : this.lobbyState.invisUsesPerGame;
        const nextPrivate = isPrivate !== undefined ? !!isPrivate : !!this.lobbyState.isPrivate;
        if (this.isHost) {
            this.applyLeaderSettingsAuthority(maxPlayers, roundDuration, mapId, kolossCount, nextTremor, nextInvis, nextPrivate);
        } else {
            this.sendToHost({
                type: 'LEADER_SETTINGS_REQ',
                maxPlayers,
                roundDuration,
                mapId,
                kolossCount,
                tremorUsesPerGame: nextTremor,
                invisUsesPerGame: nextInvis,
                isPrivate: nextPrivate
            });
        }
    }

    applyLeaderSettingsAuthority(maxPlayers, roundDuration, mapId, kolossCount, tremorUsesPerGame, invisUsesPerGame, isPrivate) {
        if (!this.isHost) return;
        const wasPrivate = !!this.lobbyState.isPrivate;
        if (mapId && ['realm', 'meadow', 'koloss'].includes(mapId)) {
            const prevMap = this.lobbyState.mapId;
            this.lobbyState.mapId = mapId;
            if (mapId === 'koloss' && prevMap !== 'koloss' && (!this.lobbyState.kolossCount || this.lobbyState.kolossCount < 2)) {
                this.lobbyState.kolossCount = Math.min(2, Math.max(1, (parseInt(maxPlayers, 10) || this.lobbyState.maxPlayers || 7) - 1));
            }
        }
        const nextMax = Math.max(2, Math.min(13, parseInt(maxPlayers, 10) || this.lobbyState.maxPlayers || 7));
        this.lobbyState.maxPlayers = nextMax;
        if (kolossCount !== undefined && kolossCount !== null) {
            this.lobbyState.kolossCount = Math.max(1, Math.min(nextMax - 1, parseInt(kolossCount, 10) || 1));
        }
        if (roundDuration !== undefined) {
            this.lobbyState.roundDuration = parseInt(roundDuration, 10) || 180;
        }
        if (tremorUsesPerGame !== undefined && tremorUsesPerGame !== null) {
            const t = parseInt(tremorUsesPerGame, 10);
            if (Number.isFinite(t)) {
                this.lobbyState.tremorUsesPerGame = Math.max(0, Math.min(10, t));
            }
        }
        if (invisUsesPerGame !== undefined && invisUsesPerGame !== null) {
            const iv = parseInt(invisUsesPerGame, 10);
            if (Number.isFinite(iv)) {
                this.lobbyState.invisUsesPerGame = Math.max(0, Math.min(10, iv));
            }
        }
        if (isPrivate !== undefined && isPrivate !== null) {
            this.lobbyState.isPrivate = !!isPrivate;
        }
        // ensureAllLobbyPlayersValid automatically turns the last active player(s) into Spectator if activeCount > nextMax
        this.ensureAllLobbyPlayersValid();
        this.broadcastLobbyState();
        if (this.lobbyState.isPrivate) {
            // Immediately unpublish/evict from Open Lobbies list when switching to Private
            if (!wasPrivate || this.activeLobbies.has(this.roomCode)) {
                this.publishDirectoryListing(true);
            }
        } else {
            this.publishDirectoryListing(false);
        }
    }

    requestTransferLeader(targetPlayerId) {
        if (!this.isLobbyLeader() || !targetPlayerId) return;
        if (this.isHost) {
            this.applyTransferLeaderAuthority(targetPlayerId);
        } else {
            this.sendToHost({
                type: 'LEADER_TRANSFER_REQ',
                targetId: targetPlayerId
            });
        }
    }

    applyTransferLeaderAuthority(targetPlayerId) {
        if (!this.isHost || !targetPlayerId) return;
        const target = (this.lobbyState.players || []).find(p => p.id === targetPlayerId);
        if (!target) return;
        this.lobbyState.players.forEach(p => {
            p.isLeader = (p.id === targetPlayerId);
        });
        this.ensureAllLobbyPlayersValid();
        this.broadcastLobbyState();
        this.publishDirectoryListing();
    }

    requestKickPlayer(targetPlayerId, decreaseMaxPlayers = false) {
        if (!this.isLobbyLeader() || !targetPlayerId) return;
        if (this.isHost) {
            this.applyKickPlayerAuthority(targetPlayerId, decreaseMaxPlayers);
        } else {
            this.sendToHost({
                type: 'LEADER_KICK_REQ',
                targetId: targetPlayerId,
                decreaseMaxPlayers: !!decreaseMaxPlayers
            });
        }
    }

    applyKickPlayerAuthority(targetPlayerId, decreaseMaxPlayers = false) {
        if (!this.isHost || !targetPlayerId || targetPlayerId === this.myId) return;
        const target = (this.lobbyState.players || []).find(p => p.id === targetPlayerId);
        if (!target || target.isHostPeer) return;

        // Notify the kicked client before removing their connection
        this.sendToClient(targetPlayerId, {
            type: 'KICKED_FROM_LOBBY',
            reason: decreaseMaxPlayers
                ? 'You were removed by the lobby leader to reduce the lobby player limit.'
                : 'You were kicked from the lobby by the leader.'
        });

        const normName = (target.name || '').trim().toLowerCase();
        if (normName) {
            this.disconnectedPlayers.delete(normName);
        }

        const conn = this.clientConns.get(targetPlayerId);
        if (conn) {
            setTimeout(() => { try { conn.close(); } catch (e) {} }, 180);
        }
        this.clientLastSeen.delete(targetPlayerId);
        this.clientConns.delete(targetPlayerId);
        this.clientStateSeq.delete(targetPlayerId);
        if (this.sound) {
            this.sound.removePeerStream(targetPlayerId);
        }
        this.outgoingVoiceCalls.delete(PEER_PREFIX + 'client-' + targetPlayerId);

        this.lobbyState.players = this.lobbyState.players.filter(p => p.id !== targetPlayerId);

        // If triggered by clicking Decrease (-) on a full lobby, atomically decrease maxPlayers right now!
        if (decreaseMaxPlayers) {
            const newMax = Math.max(2, Math.max(this.lobbyState.players.length, (this.lobbyState.maxPlayers || 7) - 1));
            this.lobbyState.maxPlayers = newMax;
            this.lobbyState.fleshlingCount = Math.max(1, newMax - 1);
        }

        this.ensureAllLobbyPlayersValid();
        this.broadcastLobbyState();
        this.publishDirectoryListing();
    }

    requestStartMatch() {
        if (!this.isLobbyLeader()) return;
        if (this.isHost) {
            if (this.cb.onLeaderStartMatchReq) {
                this.cb.onLeaderStartMatchReq();
            }
        } else {
            this.sendToHost({
                type: 'LEADER_START_MATCH_REQ'
            });
        }
    }

    broadcastLobbyState() {
        if (!this.isHost) return;
        this.lobbyState.inMatch = this.inMatch;
        const me = (this.lobbyState.players || []).find(p => p.id === this.myId);
        if (me && this.sound) {
            me.micGain = this.sound.micGain;
            me.micEnabled = !!this.sound.micEnabled;
        }
        this.syncPeerMicGainsFromLobby();
        this.broadcastToClients({
            type: 'LOBBY_STATE',
            state: this.lobbyState
        });
        this.syncVoiceMesh(false);
        if (this.cb.onLobbyUpdated) {
            this.cb.onLobbyUpdated(this.lobbyState);
        }
    }

    broadcastToClients(msg) {
        if (!this.isHost || !this.roomCode) return;

        if (msg.type === 'MATCH_START') {
            this.inMatch = true;
            this.lobbyState.inMatch = true;
            this.stateSeq = 0;
            this.publishDirectoryListing();
        } else if (msg.type === 'ROUND_OVER') {
            this.inMatch = false;
            this.lobbyState.inMatch = false;
            this.publishDirectoryListing();
        }

        const isSnapshot = msg.type === 'WORLD_SNAPSHOT';
        const packet = {
            ...msg,
            _mid: this.makePacketId(),
            ...(isSnapshot ? { _seq: ++this.stateSeq } : {})
        };

        // 1. Send over all open PeerJS WebRTC connections
        const sentConns = new Set();
        this.clientConns.forEach(conn => {
            if (conn && conn.open && !sentConns.has(conn)) {
                sentConns.add(conn);
                try { conn.send(packet); } catch (e) {}
            }
        });

        // 2. For high-frequency 25Hz WORLD_SNAPSHOT packets, if every client in the lobby already has a direct open
        //    WebRTC DataConnection, avoid flooding the public MQTT broker on every frame (only send via LocalChannel +
        //    a 1Hz MQTT fallback sync). For all other messages (or if any client lacks an open WebRTC channel), publish to MQTT.
        const topic = `${TOPIC_PREFIX}/room/${this.roomCode}/broadcast`;
        if (isSnapshot) {
            if (this.localChannel) {
                try { this.localChannel.postMessage({ topic, payload: { msg: packet } }); } catch (e) {}
            }
            const clients = (this.lobbyState && this.lobbyState.players || []).filter(p => !p.isLeader && p.id !== this.myId);
            const allClientsHaveWebRTC = clients.length > 0 && clients.every(p => {
                const c = this.clientConns.get(p.id) || this.clientConns.get(PEER_PREFIX + 'client-' + p.id);
                return !!(c && c.open);
            });
            const now = Date.now();
            if (!allClientsHaveWebRTC || (now - this.lastMqttSnapshotBroadcast > 950)) {
                this.lastMqttSnapshotBroadcast = now;
                if (this.mqttClient && this.mqttConnected) {
                    try { this.mqttClient.publish(topic, JSON.stringify({ msg: packet })); } catch (e) {}
                }
            }
        } else {
            this.publishBusTopic(topic, { msg: packet });
        }
    }

    sendToClient(clientId, msg) {
        if (!this.isHost || !this.roomCode || !clientId) return;

        const packet = { ...msg, targetClientId: clientId, _mid: this.makePacketId() };

        // 1. Send over MQTT + Local BroadcastChannel (both direct topic & broadcast topic with targetClientId filter)
        this.publishBusTopic(`${TOPIC_PREFIX}/room/${this.roomCode}/to-client/${clientId}`, { msg: packet });
        this.publishBusTopic(`${TOPIC_PREFIX}/room/${this.roomCode}/broadcast`, { msg: packet });

        // 2. ALSO send over PeerJS connections (filtered by targetClientId on recipient)
        const directConn = this.clientConns.get(clientId);
        if (directConn && directConn.open) {
            try { directConn.send(packet); } catch (e) {}
        }
        const sentConns = new Set(directConn ? [directConn] : []);
        this.clientConns.forEach(conn => {
            if (conn && conn.open && !sentConns.has(conn)) {
                sentConns.add(conn);
                try { conn.send(packet); } catch (e) {}
            }
        });
    }

    sendToHost(msg) {
        if (this.isHost || !this.roomCode) return;

        const isState = msg.type === 'PLAYER_STATE';
        const packet = {
            ...msg,
            senderId: this.myId,
            _mid: this.makePacketId(),
            ...(isState ? { _seq: ++this.stateSeq } : {})
        };

        const hasOpenWebRTC = !!(this.hostConn && this.hostConn.open);
        if (hasOpenWebRTC) {
            try { this.hostConn.send(packet); } catch (e) {}
        }

        const topic = `${TOPIC_PREFIX}/room/${this.roomCode}/to-host`;
        const busPayload = { senderId: this.myId, msg: packet };

        if (isState && hasOpenWebRTC) {
            if (this.localChannel) {
                try { this.localChannel.postMessage({ topic, payload: busPayload }); } catch (e) {}
            }
            const now = Date.now();
            if (now - this.lastMqttStateSend > 1200) {
                this.lastMqttStateSend = now;
                if (this.mqttClient && this.mqttConnected) {
                    try { this.mqttClient.publish(topic, JSON.stringify(busPayload)); } catch (e) {}
                }
            }
        } else {
            this.publishBusTopic(topic, busPayload);
        }
    }
}

window.NetworkManager = NetworkManager;
