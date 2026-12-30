import { create } from "zustand";

const DEFAULT_MAX_PARTICIPANTS = 8;

const defaultLocalMediaState = () => ({
    isMuted: false,
    isVideoOff: false,
    isScreenSharing: false,
});

const useCallStore = create((set) => ({
    // Calls and logs outside of a live call
    userCalls: [],
    setUserCalls: (calls) => set({ userCalls: calls }),
    callLogs: [],
    setCallLogs: (callLogs) => set({ callLogs }),

    // Where the user currently sits relative to a call
    isWaitingRoom: false,
    setIsWaitingRoom: (isWaitingRoom) => set({ isWaitingRoom }),
    isParticipant: false,
    setIsParticipant: (isParticipant) => set({ isParticipant }),

    // The live call
    currentCall: null,
    setCurrentCall: (call) => set({ currentCall: call }),
    hostId: null,
    maxParticipants: DEFAULT_MAX_PARTICIPANTS,
    // Participant ids in join order, plus a detail record per id:
    // { id, name, is_host, is_muted, is_video_off, is_screen_sharing }
    callParticipants: [],
    participantDetails: {},
    setCallParticipants: (participants) => set({ callParticipants: participants }),

    // Replace the whole roster from a server payload.
    setParticipantDetails: (details) => {
        const list = Array.isArray(details) ? details : [];
        const participantDetails = {};
        list.forEach((detail) => {
            if (detail?.id) participantDetails[detail.id] = detail;
        });
        set({
            participantDetails,
            callParticipants: list.map((detail) => detail.id).filter(Boolean),
        });
    },

    // Insert or merge one participant (join events, media state changes).
    upsertParticipant: (detail) => {
        if (!detail?.id) return;
        set((state) => ({
            participantDetails: {
                ...state.participantDetails,
                [detail.id]: { ...state.participantDetails[detail.id], ...detail },
            },
            callParticipants: state.callParticipants.includes(detail.id)
                ? state.callParticipants
                : [...state.callParticipants, detail.id],
        }));
    },

    removeParticipant: (participantId) =>
        set((state) => {
            const participantDetails = { ...state.participantDetails };
            delete participantDetails[participantId];
            const speakingPeers = { ...state.speakingPeers };
            delete speakingPeers[participantId];
            return {
                participantDetails,
                speakingPeers,
                callParticipants: state.callParticipants.filter(
                    (id) => id !== participantId
                ),
            };
        }),

    // Peer ids currently speaking, from inbound audio levels: { [id]: true }
    speakingPeers: {},
    setSpeakingPeers: (speakingPeers) => set({ speakingPeers }),

    // Our own mute/camera/screen-share state, mirrored to the room with
    // media_state events whenever it changes.
    localMediaState: defaultLocalMediaState(),
    setLocalMediaState: (partial) =>
        set((state) => ({
            localMediaState: { ...state.localMediaState, ...partial },
        })),

    // People asking the host to be let in
    CallWaitlist: [],
    setCallWaitlist: (waitlist) => set({ CallWaitlist: waitlist }),
    newUserInWaitlist: [],
    setNewUserInWaitlist: (user) =>
        set((state) => {
            const exists = state.newUserInWaitlist.some(
                (u) => u.client_id === user.client_id
            );
            if (exists) return state;
            return { newUserInWaitlist: [...state.newUserInWaitlist, user] };
        }),
    removeNewUserFromWaitlist: (userId) =>
        set((state) => ({
            newUserInWaitlist: state.newUserInWaitlist.filter(
                (user) => user.client_id !== userId
            ),
        })),

    // Floating emoji reactions
    activeEmojis: [],
    addEmoji: (emojiData) =>
        set((state) => ({
            activeEmojis: [
                ...state.activeEmojis,
                { id: Date.now() + Math.random(), ...emojiData },
            ],
        })),
    removeEmoji: (id) =>
        set((state) => ({
            activeEmojis: state.activeEmojis.filter((e) => e.id !== id),
        })),

    // In-call chat messages (not saved after the call)
    chatMessages: [],
    addChatMessage: (msg) =>
        set((state) => ({
            chatMessages: [
                ...state.chatMessages,
                { id: Date.now() + Math.random(), ...msg },
            ],
        })),
    clearChatMessages: () => set({ chatMessages: [] }),

    // Back to a clean slate after leaving, being declined, or the host
    // ending the call. Saved calls and logs are kept.
    resetCallState: () =>
        set({
            isWaitingRoom: false,
            isParticipant: false,
            currentCall: null,
            hostId: null,
            maxParticipants: DEFAULT_MAX_PARTICIPANTS,
            callParticipants: [],
            participantDetails: {},
            speakingPeers: {},
            localMediaState: defaultLocalMediaState(),
            CallWaitlist: [],
            newUserInWaitlist: [],
            activeEmojis: [],
            chatMessages: [],
        }),
}));

export default useCallStore;
