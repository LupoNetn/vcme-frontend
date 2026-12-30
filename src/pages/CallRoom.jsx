import React, { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import toast from "react-hot-toast";
import { Users } from "lucide-react";
import WaitingRoomApproval from "../components/WaitingRoomApproval";
import CallControls from "../components/call/CallControls";
import ChatPanel from "../components/call/ChatPanel";
import FloatingEmoji from "../components/call/FloatingEmoji";
import ParticipantGrid from "../components/call/ParticipantGrid";
import ParticipantsPanel from "../components/call/ParticipantsPanel";
import useCall from "../hooks/useCall";
import {
    closeAllPeers,
    replaceVideoTrack,
    setUpScreenMedia,
} from "../lib/webrtcManager";
import useAuthStore from "../store/AuthStore";
import useCallStore from "../store/CallStore";
import useVideoStore from "../store/VideoStore";
import useWebsocketStore from "../store/WebsocketStore.jsx";

const formatDuration = (totalSeconds) => {
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const pad = (num) => num.toString().padStart(2, "0");
    if (hours > 0) return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}`;
    return `${pad(minutes)}:${pad(seconds)}`;
};

// The call screen. Joining, roster, and peer connections are driven by the
// websocket handlers; this page renders the grid and wires the controls.
const CallRoom = () => {
    const params = useParams();
    const callLink = params["*"];
    const navigate = useNavigate();
    const send = useWebsocketStore((state) => state.send);
    const user = useAuthStore((state) => state.user);

    const currentCall = useCallStore((state) => state.currentCall);
    const isParticipant = useCallStore((state) => state.isParticipant);
    const hostId = useCallStore((state) => state.hostId);
    const maxParticipants = useCallStore((state) => state.maxParticipants);
    const callParticipants = useCallStore((state) => state.callParticipants);
    const participantDetails = useCallStore((state) => state.participantDetails);
    const speakingPeers = useCallStore((state) => state.speakingPeers);
    const localMediaState = useCallStore((state) => state.localMediaState);
    const activeEmojis = useCallStore((state) => state.activeEmojis);
    const removeEmoji = useCallStore((state) => state.removeEmoji);
    const chatMessages = useCallStore((state) => state.chatMessages);
    const userCalls = useCallStore((state) => state.userCalls);

    const localStream = useVideoStore((state) => state.localStream);
    const screenStream = useVideoStore((state) => state.screenStream);
    const remoteStreams = useVideoStore((state) => state.remoteStreams);

    const { findCallByLink, endCall } = useCall();

    const [pinnedId, setPinnedId] = useState(null);
    const [showChat, setShowChat] = useState(false);
    const [showParticipants, setShowParticipants] = useState(false);
    const [unreadCount, setUnreadCount] = useState(0);
    const [duration, setDuration] = useState(0);
    const [isMobile, setIsMobile] = useState(false);
    const [isSwitchingCamera, setIsSwitchingCamera] = useState(false);
    const [facingMode, setFacingMode] = useState("user");

    const autoJoinAttemptedFor = useRef(null);
    const previousChatCount = useRef(0);

    const { isMuted, isVideoOff, isScreenSharing } = localMediaState;
    const participantCount = Math.max(callParticipants.length, isParticipant ? 1 : 0);

    // --- Joining from a shared link -------------------------------------
    useEffect(() => {
        if (!callLink || currentCall || !user?.id) return;
        if (autoJoinAttemptedFor.current === callLink) return;
        autoJoinAttemptedFor.current = callLink;

        (async () => {
            const call = await findCallByLink(callLink);
            if (call) {
                send({
                    event_type: "join_room",
                    payload: { call_id: call.id, call_link: call.call_link },
                });
            } else {
                toast.error("That call link does not look right. Check it and try again.");
                navigate("/");
            }
        })();
    }, [callLink, currentCall, user?.id, findCallByLink, send, navigate]);

    // --- Device shape ----------------------------------------------------
    useEffect(() => {
        const hasTouch = window.matchMedia("(pointer: coarse)").matches;
        const hasMobileUA = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
        // Both, so desktop DevTools emulation does not hide screen share.
        setIsMobile(hasTouch && hasMobileUA);
    }, []);

    // --- Call duration ---------------------------------------------------
    useEffect(() => {
        if (!isParticipant || !currentCall) return undefined;
        setDuration(0);
        const interval = setInterval(() => setDuration((prev) => prev + 1), 1000);
        return () => clearInterval(interval);
    }, [isParticipant, currentCall]);

    // --- Unread chat badge (other people's messages only) ----------------
    useEffect(() => {
        const fromOthers = chatMessages.filter(
            (msg) => msg.sender_id !== user?.id
        ).length;
        if (showChat) {
            setUnreadCount(0);
            previousChatCount.current = fromOthers;
            return;
        }
        const arrived = fromOthers - previousChatCount.current;
        if (arrived > 0) setUnreadCount((prev) => prev + arrived);
        previousChatCount.current = fromOthers;
    }, [chatMessages, showChat, user?.id]);

    // --- Unpin someone who left -----------------------------------------
    useEffect(() => {
        if (pinnedId && pinnedId !== user?.id && !callParticipants.includes(pinnedId)) {
            setPinnedId(null);
        }
    }, [pinnedId, callParticipants, user?.id]);

    // --- Media state -----------------------------------------------------
    // Every local toggle updates our own tile/roster entry and tells the
    // room, so everyone else's tile and people list stay honest.
    const publishMediaState = useCallback(
        (next) => {
            const callStore = useCallStore.getState();
            callStore.setLocalMediaState(next);
            if (user?.id) {
                callStore.upsertParticipant({
                    id: user.id,
                    is_muted: next.isMuted,
                    is_video_off: next.isVideoOff,
                    is_screen_sharing: next.isScreenSharing,
                });
            }
            if (currentCall) {
                send({
                    event_type: "media_state",
                    payload: {
                        call_id: currentCall,
                        is_muted: next.isMuted,
                        is_video_off: next.isVideoOff,
                        is_screen_sharing: next.isScreenSharing,
                    },
                });
            }
        },
        [currentCall, send, user?.id]
    );

    const toggleAudio = () => {
        const audioTrack = localStream?.getAudioTracks()[0];
        if (!audioTrack) {
            toast.error("No microphone available. Allow access and rejoin to be heard.");
            return;
        }
        audioTrack.enabled = !audioTrack.enabled;
        publishMediaState({ ...localMediaState, isMuted: !audioTrack.enabled });
    };

    const toggleVideo = () => {
        const videoTrack = localStream?.getVideoTracks()[0];
        if (!videoTrack) {
            toast.error("No camera available. Allow access and rejoin to be seen.");
            return;
        }
        videoTrack.enabled = !videoTrack.enabled;
        publishMediaState({ ...localMediaState, isVideoOff: !videoTrack.enabled });
    };

    // --- Screen share ----------------------------------------------------
    const stopScreenShare = useCallback(async () => {
        const videoStore = useVideoStore.getState();
        const activeScreenStream = videoStore.screenStream;
        if (!activeScreenStream) return;

        const cameraTrack = videoStore.localStream?.getVideoTracks()[0];
        if (cameraTrack) await replaceVideoTrack(cameraTrack);

        activeScreenStream.getTracks().forEach((track) => track.stop());
        videoStore.setScreenStream(null);
        publishMediaState({
            ...useCallStore.getState().localMediaState,
            isScreenSharing: false,
        });
    }, [publishMediaState]);

    const startScreenShare = async () => {
        if (isMobile) {
            toast.error("Screen sharing needs a desktop browser.");
            return;
        }
        const screen = await setUpScreenMedia();
        if (!screen) return; // picker cancelled

        const screenTrack = screen.getVideoTracks()[0];
        useVideoStore.getState().setScreenStream(screen);
        await replaceVideoTrack(screenTrack);
        publishMediaState({ ...localMediaState, isScreenSharing: true });

        // The browser's own "Stop sharing" button ends the track directly.
        screenTrack.onended = () => {
            stopScreenShare();
        };
    };

    const toggleScreenShare = () => {
        if (isScreenSharing) {
            stopScreenShare();
        } else {
            startScreenShare();
        }
    };

    // --- Switch camera (mobile) -----------------------------------------
    const switchCamera = async () => {
        if (!localStream || isSwitchingCamera) return;
        setIsSwitchingCamera(true);
        const nextFacing = facingMode === "user" ? "environment" : "user";
        const oldVideoTrack = localStream.getVideoTracks()[0];

        try {
            // Mobile OSes lock the camera to one stream at a time, so the
            // old track has to stop before the new camera can open.
            if (oldVideoTrack) {
                localStream.removeTrack(oldVideoTrack);
                oldVideoTrack.stop();
            }
            const newStream = await navigator.mediaDevices.getUserMedia({
                video: { facingMode: nextFacing },
                audio: false,
            });
            const newVideoTrack = newStream.getVideoTracks()[0];
            newVideoTrack.enabled = !isVideoOff;
            localStream.addTrack(newVideoTrack);
            // New stream object so the local tile picks up the new track.
            useVideoStore.getState().setLocalStream(new MediaStream(localStream.getTracks()));
            await replaceVideoTrack(newVideoTrack);
            setFacingMode(nextFacing);
        } catch (error) {
            console.error("Could not switch camera:", error);
            try {
                const fallbackStream = await navigator.mediaDevices.getUserMedia({
                    video: { facingMode },
                    audio: false,
                });
                const fallbackTrack = fallbackStream.getVideoTracks()[0];
                localStream.addTrack(fallbackTrack);
                useVideoStore
                    .getState()
                    .setLocalStream(new MediaStream(localStream.getTracks()));
                await replaceVideoTrack(fallbackTrack);
            } catch {
                // Nothing left to fall back to; video stays blank.
            }
            toast.error("Could not switch camera.");
        } finally {
            setIsSwitchingCamera(false);
        }
    };

    // --- Chat, reactions, invite ----------------------------------------
    const sendChatMessage = (text) => {
        if (!currentCall || !user?.id) return;
        send({
            event_type: "send_chat_message",
            payload: {
                call_id: currentCall,
                participant_id: user.id,
                message: text,
            },
        });
    };

    const sendEmoji = (emoji) => {
        if (!currentCall || !user?.id) return;
        send({
            event_type: "send_emoji",
            payload: {
                call_id: currentCall,
                participant_id: user.id,
                emoji,
            },
        });
    };

    const copyInviteLink = async () => {
        const knownCall = userCalls.find((call) => call.id === currentCall);
        const slug = callLink || knownCall?.call_link;
        if (!slug) {
            toast.error("Open this call from its invite link to copy it.");
            return;
        }
        try {
            await navigator.clipboard.writeText(
                `${window.location.origin}/call/${slug}`
            );
            toast.success("Invite link copied. Send it to whoever should join.");
        } catch {
            toast.error("Could not copy the link. Copy it from the address bar.");
        }
    };

    // --- Leave ------------------------------------------------------------
    const leaveCall = async () => {
        if (!currentCall || !user?.id) {
            navigate("/");
            return;
        }
        await endCall({
            user_id: user.id,
            call_id: currentCall,
            participant_count: participantCount,
            time: new Date().toLocaleTimeString(),
            call_title:
                userCalls.find((call) => call.id === currentCall)?.title || "Video Call",
            participant: null,
            duration: formatDuration(duration),
        });
        send({
            event_type: "leave_room",
            payload: { call_id: currentCall, participant_id: user.id },
        });
        // Tear down locally right away instead of waiting on the server:
        // camera and mic should turn off the moment you leave. The
        // left_room handler repeats this harmlessly when it arrives.
        closeAllPeers();
        useVideoStore.getState().clearStreams();
        useCallStore.getState().resetCallState();
        navigate("/");
    };

    // --- Tiles ------------------------------------------------------------
    const myDetail = user?.id ? participantDetails[user.id] : null;
    const tiles = [
        {
            id: user?.id || "local",
            stream: screenStream || localStream,
            name: myDetail?.name || user?.name || "You",
            isHost: Boolean(myDetail?.is_host) || hostId === user?.id,
            isMuted,
            isVideoOff,
            isScreenSharing,
            isLocal: true,
            isSpeaking: false,
            mirrored: !isScreenSharing && facingMode === "user",
        },
        ...callParticipants
            .filter((id) => id !== user?.id)
            .map((id) => {
                const detail = participantDetails[id];
                return {
                    id,
                    stream: remoteStreams[id] || null,
                    name: detail?.name || "Guest",
                    isHost: Boolean(detail?.is_host) || hostId === id,
                    isMuted: Boolean(detail?.is_muted),
                    isVideoOff: Boolean(detail?.is_video_off),
                    isScreenSharing: Boolean(detail?.is_screen_sharing),
                    isLocal: false,
                    isSpeaking: Boolean(speakingPeers[id]),
                    mirrored: false,
                };
            }),
    ];

    const peopleList = tiles.map((tile) => ({
        id: tile.id,
        name: tile.name,
        is_host: tile.isHost,
        is_muted: tile.isMuted,
        is_video_off: tile.isVideoOff,
        is_screen_sharing: tile.isScreenSharing,
        isLocal: tile.isLocal,
    }));

    const panelOpen = showChat || showParticipants;

    return (
        <div className="fixed inset-0 z-50 flex h-[100dvh] w-full overflow-hidden bg-black">
            <WaitingRoomApproval />

            <div className="relative flex min-w-0 flex-1 flex-col">
                {/* Top bar */}
                <div className="flex items-center justify-between gap-2 px-3 pt-3 md:px-4">
                    <div className="flex items-center gap-2">
                        <span className="flex items-center gap-2 rounded-full border border-white/10 bg-neutral-900/80 py-1 pl-1 pr-3 backdrop-blur-sm">
                            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-600 text-[10px] font-bold text-white">
                                V
                            </span>
                            <span className="text-xs font-medium text-neutral-200">VCME</span>
                        </span>
                        <span className="flex items-center gap-1.5 rounded-full border border-white/10 bg-neutral-900/80 px-3 py-1.5 text-xs font-medium text-neutral-200 backdrop-blur-sm">
                            <Users size={13} />
                            {participantCount} of {maxParticipants}
                        </span>
                        <span className="flex items-center gap-2 rounded-full border border-white/10 bg-neutral-900/80 px-3 py-1.5 font-mono text-xs text-neutral-200 backdrop-blur-sm">
                            <span
                                className={`h-2 w-2 rounded-full ${
                                    participantCount > 1
                                        ? "animate-pulse bg-emerald-500"
                                        : "bg-neutral-500"
                                }`}
                            />
                            {formatDuration(duration)}
                        </span>
                    </div>
                </div>

                {participantCount <= 1 && isParticipant && (
                    <p className="px-4 pt-2 text-center text-sm text-neutral-400">
                        You are the only one here so far. Copy the invite link below
                        and admit people as they arrive.
                    </p>
                )}

                {/* Grid */}
                <div className="min-h-0 flex-1 p-3 md:p-4">
                    <ParticipantGrid tiles={tiles} pinnedId={pinnedId} onPin={setPinnedId} />
                </div>

                {/* Controls */}
                <div className="flex justify-center px-2 pb-4 md:pb-6">
                    <CallControls
                        isMuted={isMuted}
                        isVideoOff={isVideoOff}
                        isScreenSharing={isScreenSharing}
                        isMobile={isMobile}
                        isSwitchingCamera={isSwitchingCamera}
                        showChat={showChat}
                        unreadCount={unreadCount}
                        showParticipants={showParticipants}
                        participantCount={participantCount}
                        onToggleAudio={toggleAudio}
                        onToggleVideo={toggleVideo}
                        onToggleScreenShare={toggleScreenShare}
                        onSwitchCamera={switchCamera}
                        onSendEmoji={sendEmoji}
                        onToggleChat={() => {
                            setShowChat((prev) => !prev);
                            setShowParticipants(false);
                        }}
                        onToggleParticipants={() => {
                            setShowParticipants((prev) => !prev);
                            setShowChat(false);
                        }}
                        onCopyInviteLink={copyInviteLink}
                        onLeave={leaveCall}
                    />
                </div>
            </div>

            {/* Side panel: chat or people */}
            {panelOpen && (
                <aside className="absolute inset-y-0 right-0 z-40 w-full max-w-sm border-l border-white/10 md:static md:w-80 md:shrink-0 lg:w-96">
                    {showChat ? (
                        <ChatPanel
                            messages={chatMessages}
                            currentUserId={user?.id}
                            onSend={sendChatMessage}
                            onClose={() => setShowChat(false)}
                        />
                    ) : (
                        <ParticipantsPanel
                            participants={peopleList}
                            maxParticipants={maxParticipants}
                            onClose={() => setShowParticipants(false)}
                        />
                    )}
                </aside>
            )}

            {activeEmojis.map((emoji) => (
                <FloatingEmoji key={emoji.id} emoji={emoji} onComplete={removeEmoji} />
            ))}
        </div>
    );
};

export default CallRoom;
