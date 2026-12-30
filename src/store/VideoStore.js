import { create } from "zustand";

// Media streams for the current call. Remote streams are keyed by peer id
// because a group call has one incoming stream per participant.
const useVideoStore = create((set, get) => ({
    localStream: null,
    screenStream: null,
    remoteStreams: {},

    setLocalStream: (stream) => set({ localStream: stream }),
    setScreenStream: (stream) => set({ screenStream: stream }),

    setRemoteStream: (peerId, stream) =>
        set((state) => ({
            remoteStreams: { ...state.remoteStreams, [peerId]: stream },
        })),

    removeRemoteStream: (peerId) =>
        set((state) => {
            if (!(peerId in state.remoteStreams)) return state;
            const remoteStreams = { ...state.remoteStreams };
            delete remoteStreams[peerId];
            return { remoteStreams };
        }),

    // Stops the camera/mic and any screen share so the browser's recording
    // indicators turn off as soon as the call ends.
    clearStreams: () => {
        const { localStream, screenStream } = get();
        localStream?.getTracks().forEach((track) => track.stop());
        screenStream?.getTracks().forEach((track) => track.stop());
        set({ localStream: null, screenStream: null, remoteStreams: {} });
    },
}));

export default useVideoStore;
