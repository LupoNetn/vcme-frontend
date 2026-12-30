import { BASE_URL } from "../config";
import useCallStore from "../store/CallStore";
import useVideoStore from "../store/VideoStore";
import useWebsocketStore from "../store/WebsocketStore";

// Mesh peer manager: one RTCPeerConnection per remote participant, keyed by
// peer id. Calls are capped at 8 people, so each browser holds at most 7
// peer connections and uploads its stream to each of them.
//
// Who offers: the person who just joined offers to everyone already in the
// room (see initiator_res). People already in the room only answer, which
// keeps both sides from offering at the same time.

const peers = new Map(); // peerId -> peer entry (see createPeerEntry)

// ---------------------------------------------------------------------------
// Local media
// ---------------------------------------------------------------------------

// Returns the camera/mic stream, or null if the user denied access (or has
// no camera/mic). Callers must handle null: the user can still join the
// call, they just will not be seen or heard.
export const setUpLocalMedia = async () => {
    try {
        return await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: true,
        });
    } catch (error) {
        console.error("Could not access camera/microphone:", error);
        return null;
    }
};

// Returns the screen stream, or null if the user cancelled the picker.
export const setUpScreenMedia = async () => {
    try {
        return await navigator.mediaDevices.getDisplayMedia({ video: true });
    } catch (error) {
        console.error("Could not start screen share:", error);
        return null;
    }
};

// ---------------------------------------------------------------------------
// ICE servers (STUN/TURN)
// ---------------------------------------------------------------------------

// Fallback only, used when the backend has no TURN configured (503) or the
// request fails. The openrelay entries are Metered's public demo relay with
// public demo credentials — fine as a last resort, not a production TURN.
// Real credentials come from the backend endpoint below; no API keys belong
// in this repo.
const FALLBACK_ICE_SERVERS = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
    { urls: "stun:stun3.l.google.com:19302" },
    { urls: "stun:stun4.l.google.com:19302" },
    {
        urls: "turn:standard.relay.metered.ca:80",
        username: "openrelayproject",
        credential: "openrelayproject",
    },
    {
        urls: "turn:standard.relay.metered.ca:80?transport=tcp",
        username: "openrelayproject",
        credential: "openrelayproject",
    },
    {
        urls: "turn:standard.relay.metered.ca:443",
        username: "openrelayproject",
        credential: "openrelayproject",
    },
    {
        urls: "turns:standard.relay.metered.ca:443?transport=tcp",
        username: "openrelayproject",
        credential: "openrelayproject",
    },
];

// One fetch per call, shared by every peer connection created during it.
let iceServersPromise = null;

const fetchIceServers = async () => {
    try {
        const token = localStorage.getItem("accessToken");
        const res = await fetch(`${BASE_URL}/turn/credentials`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (res.ok) {
            const servers = await res.json();
            if (Array.isArray(servers) && servers.length > 0) {
                return servers;
            }
        }
        console.warn(
            `TURN credentials unavailable (status ${res.status}), using fallback ICE servers`
        );
    } catch (error) {
        console.warn("Could not fetch TURN credentials, using fallback ICE servers", error);
    }
    return FALLBACK_ICE_SERVERS;
};

const getIceServers = () => {
    if (!iceServersPromise) {
        iceServersPromise = fetchIceServers();
    }
    return iceServersPromise;
};

// ---------------------------------------------------------------------------
// Peer entries
// ---------------------------------------------------------------------------

const createPeerEntry = (peerId, callId) => ({
    peerId,
    callId,
    pc: null,
    pcPromise: null,
    candidateQueue: [],
    remoteDescriptionSet: false,
    iceRestartTimer: null,
    makingOffer: false,
    closed: false,
});

const sendSignal = (eventType, callId, targetId, data) => {
    useWebsocketStore.getState().send({
        event_type: eventType,
        payload: { call_id: callId, target_id: targetId, data },
    });
};

const addLocalTracks = (pc) => {
    const { localStream, screenStream } = useVideoStore.getState();
    const audioTrack = localStream?.getAudioTracks()[0] || null;
    // While sharing, peers get the screen instead of the camera. Someone
    // joining mid-share should see the screen right away.
    const videoTrack =
        screenStream?.getVideoTracks()[0] ||
        localStream?.getVideoTracks()[0] ||
        null;
    const videoStream = screenStream || localStream;

    if (audioTrack) {
        pc.addTrack(audioTrack, localStream);
    } else {
        // No mic (permission denied): still receive the other side.
        pc.addTransceiver("audio", { direction: "recvonly" });
    }

    if (videoTrack) {
        pc.addTrack(videoTrack, videoStream);
    } else {
        pc.addTransceiver("video", { direction: "recvonly" });
    }
};

const flushCandidateQueue = async (entry) => {
    while (entry.candidateQueue.length > 0 && entry.pc && !entry.closed) {
        const candidate = entry.candidateQueue.shift();
        try {
            await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
        } catch (error) {
            console.warn(`Could not add queued ICE candidate for ${entry.peerId}:`, error);
        }
    }
};

const scheduleIceRestart = (entry) => {
    clearTimeout(entry.iceRestartTimer);
    entry.iceRestartTimer = setTimeout(async () => {
        const pc = entry.pc;
        if (!pc || entry.closed || peers.get(entry.peerId) !== entry) return;
        if (pc.iceConnectionState !== "failed" && pc.iceConnectionState !== "disconnected") {
            return;
        }
        if (pc.signalingState !== "stable" || entry.makingOffer) return;

        try {
            console.warn(`Restarting ICE for peer ${entry.peerId}`);
            pc.restartIce();
            entry.makingOffer = true;
            const offer = await pc.createOffer({ iceRestart: true });
            await pc.setLocalDescription(offer);
            sendSignal("offer", entry.callId, entry.peerId, offer);
        } catch (error) {
            console.error(`ICE restart failed for peer ${entry.peerId}:`, error);
        } finally {
            entry.makingOffer = false;
        }
    }, 2000);
};

const wirePeerEvents = (entry) => {
    const pc = entry.pc;

    pc.ontrack = (event) => {
        const stream = event.streams[0] || new MediaStream([event.track]);
        useVideoStore.getState().setRemoteStream(entry.peerId, stream);
    };

    pc.onicecandidate = (event) => {
        if (event.candidate) {
            const callId = entry.callId || useCallStore.getState().currentCall;
            sendSignal("ice_candidate", callId, entry.peerId, event.candidate);
        }
    };

    pc.oniceconnectionstatechange = () => {
        const state = pc.iceConnectionState;
        if (state === "failed") {
            scheduleIceRestart(entry);
        } else if (state === "disconnected") {
            // Often heals on its own; restart only if it stays down.
            clearTimeout(entry.iceRestartTimer);
            entry.iceRestartTimer = setTimeout(() => {
                if (pc.iceConnectionState === "disconnected") {
                    scheduleIceRestart(entry);
                }
            }, 5000);
        } else if (state === "connected" || state === "completed") {
            clearTimeout(entry.iceRestartTimer);
        }
    };
};

// Get the entry for a peer, creating the RTCPeerConnection if needed.
// Candidates can arrive before the offer/answer that creates the peer, so
// an entry may exist as a placeholder holding only a candidate queue.
const ensurePeer = (peerId, callId) => {
    let entry = peers.get(peerId);
    if (!entry) {
        entry = createPeerEntry(peerId, callId);
        peers.set(peerId, entry);
    }
    if (callId) entry.callId = callId;

    if (!entry.pcPromise) {
        entry.pcPromise = (async () => {
            const iceServers = await getIceServers();
            const pc = new RTCPeerConnection({ iceServers, iceCandidatePoolSize: 10 });
            if (entry.closed) {
                pc.close();
                return pc;
            }
            entry.pc = pc;
            wirePeerEvents(entry);
            addLocalTracks(pc);
            startSpeakingDetection();
            return pc;
        })();
    }
    return entry;
};

// ---------------------------------------------------------------------------
// Speaking detection
// ---------------------------------------------------------------------------

let speakingInterval = null;
let lastSpeakingPeers = {};

const pollSpeakingPeers = async () => {
    const speaking = {};
    await Promise.all(
        [...peers.values()].map(async (entry) => {
            if (!entry.pc || entry.closed) return;
            try {
                const stats = await entry.pc.getStats();
                stats.forEach((report) => {
                    if (
                        report.type === "inbound-rtp" &&
                        report.kind === "audio" &&
                        typeof report.audioLevel === "number" &&
                        report.audioLevel > 0.05
                    ) {
                        speaking[entry.peerId] = true;
                    }
                });
            } catch {
                // Peer closed mid-poll; nothing to mark.
            }
        })
    );

    const changed =
        Object.keys(speaking).length !== Object.keys(lastSpeakingPeers).length ||
        Object.keys(speaking).some((id) => !lastSpeakingPeers[id]);
    if (changed) {
        lastSpeakingPeers = speaking;
        useCallStore.getState().setSpeakingPeers(speaking);
    }
};

const startSpeakingDetection = () => {
    if (speakingInterval) return;
    speakingInterval = setInterval(pollSpeakingPeers, 500);
};

const stopSpeakingDetectionIfIdle = () => {
    const hasLivePeer = [...peers.values()].some((entry) => entry.pc && !entry.closed);
    if (!hasLivePeer && speakingInterval) {
        clearInterval(speakingInterval);
        speakingInterval = null;
        lastSpeakingPeers = {};
        useCallStore.getState().setSpeakingPeers({});
    }
};

// ---------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------

export const getPeerIds = () => [...peers.keys()];

// Offer to one peer. The newcomer calls this for everyone already in the
// room; existing participants never offer to a newcomer.
export const connectToPeer = async (peerId, callId) => {
    if (!peerId) return;
    const entry = ensurePeer(peerId, callId);
    const pc = await entry.pcPromise;
    if (entry.closed || entry.makingOffer) return;
    if (pc.signalingState !== "stable") return;

    try {
        entry.makingOffer = true;
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendSignal("offer", callId, peerId, offer);
    } catch (error) {
        console.error(`Could not create offer for peer ${peerId}:`, error);
    } finally {
        entry.makingOffer = false;
    }
};

export const handleRemoteOffer = async (peerId, callId, offer) => {
    if (!peerId || !offer) return;
    const entry = ensurePeer(peerId, callId);
    const pc = await entry.pcPromise;
    if (entry.closed) return;

    try {
        // Glare: both sides offered at once (can happen on an ICE restart).
        // Roll our offer back and answer theirs instead.
        if (pc.signalingState === "have-local-offer") {
            await pc.setLocalDescription({ type: "rollback" });
        }
        await pc.setRemoteDescription(new RTCSessionDescription(offer));
        entry.remoteDescriptionSet = true;
        await flushCandidateQueue(entry);

        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        sendSignal("answer", callId, peerId, answer);
    } catch (error) {
        console.error(`Could not answer offer from peer ${peerId}:`, error);
    }
};

export const handleRemoteAnswer = async (peerId, answer) => {
    const entry = peers.get(peerId);
    if (!entry || !answer) return;
    const pc = await entry.pcPromise;
    if (entry.closed) return;
    if (pc.signalingState !== "have-local-offer") {
        console.warn(
            `Ignoring answer from ${peerId} in signaling state ${pc.signalingState}`
        );
        return;
    }

    try {
        await pc.setRemoteDescription(new RTCSessionDescription(answer));
        entry.remoteDescriptionSet = true;
        await flushCandidateQueue(entry);
    } catch (error) {
        console.error(`Could not apply answer from peer ${peerId}:`, error);
    }
};

export const addIceCandidate = async (peerId, candidate) => {
    if (!peerId || !candidate) return;
    const entry = ensurePeer(peerId, useCallStore.getState().currentCall);

    if (!entry.pc || !entry.remoteDescriptionSet) {
        entry.candidateQueue.push(candidate);
        return;
    }

    try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(candidate));
    } catch (error) {
        if (!error.message?.includes("closed")) {
            console.warn(`Could not add ICE candidate for ${peerId}:`, error);
        }
    }
};

export const closePeer = (peerId) => {
    const entry = peers.get(peerId);
    if (!entry) return;
    entry.closed = true;
    clearTimeout(entry.iceRestartTimer);
    if (entry.pc) {
        entry.pc.ontrack = null;
        entry.pc.onicecandidate = null;
        entry.pc.oniceconnectionstatechange = null;
        entry.pc.close();
        entry.pc = null;
    }
    peers.delete(peerId);
    useVideoStore.getState().removeRemoteStream(peerId);
    stopSpeakingDetectionIfIdle();
};

export const closeAllPeers = () => {
    [...peers.keys()].forEach((peerId) => closePeer(peerId));
    if (speakingInterval) {
        clearInterval(speakingInterval);
        speakingInterval = null;
    }
    lastSpeakingPeers = {};
    useCallStore.getState().setSpeakingPeers({});
    // Fresh TURN credentials next call; they are short-lived.
    iceServersPromise = null;
};

// Swap the outgoing video track on every peer connection: camera -> screen,
// screen -> camera, or front camera -> back camera. No renegotiation needed.
export const replaceVideoTrack = async (track) => {
    if (!track) return;
    await Promise.all(
        [...peers.values()].map(async (entry) => {
            if (!entry.pc || entry.closed) return;
            const sender =
                entry.pc.getSenders().find((s) => s.track?.kind === "video") ||
                entry.pc
                    .getTransceivers()
                    .find((t) => t.receiver.track?.kind === "video")?.sender;
            if (!sender) return;
            try {
                await sender.replaceTrack(track);
            } catch (error) {
                console.error(
                    `Could not replace video track for peer ${entry.peerId}:`,
                    error
                );
            }
        })
    );
};

// Handy in the browser console while debugging a call: window.__vcme_peers
if (typeof window !== "undefined") {
    Object.defineProperty(window, "__vcme_peers", {
        get: () => peers,
        configurable: true,
    });
}
