import toast from "react-hot-toast";
import useAuthStore from "../store/AuthStore";
import useCallStore from "../store/CallStore";
import useVideoStore from "../store/VideoStore";
import useWebsocketStore from "../store/WebsocketStore";
import {
    addIceCandidate,
    closeAllPeers,
    closePeer,
    connectToPeer,
    handleRemoteAnswer,
    handleRemoteOffer,
    setUpLocalMedia,
} from "./webrtcManager";

// Handlers for every server -> client event. The envelope is
// { EventType, Payload }; routing lives in WebsocketStore.
//
// Join flow: host_joined_room / accepted_into_room set up local media,
// store the roster, then ask for the initiator list. initiator_res comes
// back with everyone already in the room and the newcomer offers to each
// of them. People already in the room get new_participant and only update
// their roster — they answer the newcomer's offer, they never offer first.

const send = (eventType, payload) => {
    useWebsocketStore.getState().send({ event_type: eventType, payload });
};

// Full local teardown: peer connections, camera/mic/screen tracks, roster.
const cleanupCall = () => {
    closeAllPeers();
    useVideoStore.getState().clearStreams();
    useCallStore.getState().resetCallState();
};

// The call page auto-joins from its link, so after a decline or the host
// ending the call we must leave that URL or it would immediately rejoin.
const goHomeIfOnCallRoute = () => {
    const path = window.location.pathname;
    if (path.startsWith("/call") || path.startsWith("/waiting-room")) {
        window.location.assign("/");
    }
};

const applyRoster = (payload) => {
    const callStore = useCallStore.getState();
    if (Array.isArray(payload.participant_details)) {
        callStore.setParticipantDetails(payload.participant_details);
    } else if (Array.isArray(payload.participants)) {
        callStore.setCallParticipants(payload.participants);
    }
    if (payload.host_id) {
        useCallStore.setState({ hostId: payload.host_id });
    }
    if (payload.max_participants) {
        useCallStore.setState({ maxParticipants: payload.max_participants });
    }
};

const enterRoom = async (payload) => {
    const callStore = useCallStore.getState();
    const userId = useAuthStore.getState().user?.id;

    // Already in this call (duplicate event): just refresh the roster.
    if (callStore.isParticipant && callStore.currentCall === payload.call_id) {
        applyRoster(payload);
        return;
    }

    const stream = await setUpLocalMedia();
    if (stream) {
        useVideoStore.getState().setLocalStream(stream);
        callStore.setLocalMediaState({
            isMuted: false,
            isVideoOff: false,
            isScreenSharing: false,
        });
    } else {
        toast.error(
            "We could not access your camera or microphone. You can still join and listen — allow access in your browser and rejoin to be seen and heard.",
            { id: "media_denied", duration: 6000 }
        );
        callStore.setLocalMediaState({
            isMuted: true,
            isVideoOff: true,
            isScreenSharing: false,
        });
    }

    useCallStore.setState({
        isWaitingRoom: false,
        isParticipant: true,
        currentCall: payload.call_id,
    });
    applyRoster(payload);

    if (!stream) {
        // Let the room know we joined without camera/mic.
        send("media_state", {
            call_id: payload.call_id,
            is_muted: true,
            is_video_off: true,
            is_screen_sharing: false,
        });
    }

    // Ask who is already here so we can offer to each of them. For the
    // host this comes back empty, which is fine.
    send("get_initiator", {
        call_id: payload.call_id,
        participant_id: userId,
    });
};

export const handleWaitingRoom = (payload) => {
    useCallStore.setState({
        isWaitingRoom: true,
        currentCall: payload.call_id,
    });
};

export const handleHostJoinedRoom = (payload) => enterRoom(payload);

export const handleAcceptedIntoRoom = (payload) => enterRoom(payload);

export const handleNewParticipantRequest = (payload) => {
    useCallStore.getState().setNewUserInWaitlist(payload);
};

// Someone else was admitted. Update the roster and show their tile; they
// will offer to us, so there is nothing to connect yet.
export const handleNewParticipant = (payload) => {
    const callStore = useCallStore.getState();
    if (Array.isArray(payload.participant_details)) {
        callStore.setParticipantDetails(payload.participant_details);
    } else if (payload.participant) {
        callStore.upsertParticipant(payload.participant);
    } else if (Array.isArray(payload.participants)) {
        callStore.setCallParticipants(payload.participants);
    }

    const name = payload.participant?.name;
    toast(name ? `${name} joined the call` : "Someone joined the call", {
        id: `joined-${payload.new_participant_id || name || "participant"}`,
    });
};

export const handleInitiatorRes = async (payload) => {
    const userId = useAuthStore.getState().user?.id;
    const callStore = useCallStore.getState();

    // Upsert rather than replace: these details cover the people already
    // here and may not include us, and we must not drop ourselves.
    if (Array.isArray(payload.participant_details)) {
        payload.participant_details.forEach((detail) =>
            callStore.upsertParticipant(detail)
        );
    }

    const existingParticipants = (payload.existing_participants || []).filter(
        (id) => id && id !== userId
    );

    // Alone in the room (usually the host): nothing to do, no error.
    // Offer to everyone already here, in parallel.
    await Promise.allSettled(
        existingParticipants.map((peerId) => connectToPeer(peerId, payload.call_id))
    );
};

export const handleOffer = (payload) => {
    handleRemoteOffer(payload.sender_id, payload.call_id, payload.data);
};

export const handleAnswer = (payload) => {
    handleRemoteAnswer(payload.sender_id, payload.data);
};

export const handleIceCandidate = (payload) => {
    addIceCandidate(payload.sender_id, payload.data);
};

export const handleMediaStateChanged = (payload) => {
    const callStore = useCallStore.getState();
    if (payload.participant) {
        callStore.upsertParticipant(payload.participant);
    } else if (payload.participant_id) {
        callStore.upsertParticipant({
            id: payload.participant_id,
            is_muted: payload.is_muted,
            is_video_off: payload.is_video_off,
            is_screen_sharing: payload.is_screen_sharing,
        });
    }
};

export const handleParticipantLeft = (payload) => {
    const callStore = useCallStore.getState();
    const name = callStore.participantDetails[payload.participant_id]?.name;

    closePeer(payload.participant_id);

    if (Array.isArray(payload.participant_details)) {
        callStore.setParticipantDetails(payload.participant_details);
    } else {
        callStore.removeParticipant(payload.participant_id);
        if (Array.isArray(payload.participants)) {
            callStore.setCallParticipants(payload.participants);
        }
    }

    toast(name ? `${name} left the call` : "Someone left the call", {
        id: `left-${payload.participant_id}`,
    });
};

export const handleLeftRoom = () => {
    cleanupCall();
};

export const handleDeclinedFromRoom = () => {
    cleanupCall();
    goHomeIfOnCallRoute();
};

export const handleCallTerminated = () => {
    cleanupCall();
    goHomeIfOnCallRoute();
};

export const handleEmojiReceived = (payload) => {
    useCallStore.getState().addEmoji(payload);
};

export const handleChatMessageReceived = (payload) => {
    useCallStore.getState().addChatMessage(payload);
};
