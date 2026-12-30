import React, { useState } from "react";
import {
    Link2,
    MessageSquare,
    Mic,
    MicOff,
    PhoneOff,
    ScreenShare,
    ScreenShareOff,
    Smile,
    SwitchCamera,
    Users,
    Video,
    VideoOff,
} from "lucide-react";

const EMOJIS = ["😀", "😂", "🤔", "😎", "😭", "😡", "👍", "👎", "❤️", "🔥"];

const ControlButton = ({ onClick, title, active = false, danger = false, badge, children }) => (
    <button
        onClick={onClick}
        title={title}
        aria-label={title}
        className={`relative shrink-0 rounded-full p-3 transition-all active:scale-90 ${
            danger
                ? "bg-red-500 text-white shadow-lg shadow-red-500/30 hover:bg-red-600"
                : active
                  ? "bg-white text-black"
                  : "bg-white/10 text-white hover:bg-white/20"
        }`}
    >
        {children}
        {badge > 0 && (
            <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-emerald-500 px-0.5 text-[10px] font-bold text-white">
                {badge > 9 ? "9+" : badge}
            </span>
        )}
    </button>
);

// The bottom control bar: mic, camera, screen share (desktop) or switch
// camera (mobile), reactions, chat, people, invite link, and leave.
const CallControls = ({
    isMuted,
    isVideoOff,
    isScreenSharing,
    isMobile,
    isSwitchingCamera,
    showChat,
    unreadCount,
    showParticipants,
    participantCount,
    onToggleAudio,
    onToggleVideo,
    onToggleScreenShare,
    onSwitchCamera,
    onSendEmoji,
    onToggleChat,
    onToggleParticipants,
    onCopyInviteLink,
    onLeave,
}) => {
    const [showEmojiPanel, setShowEmojiPanel] = useState(false);

    return (
        <div className="relative flex flex-col items-center">
            {showEmojiPanel && (
                <div className="absolute bottom-full mb-3 flex max-w-[90vw] flex-wrap items-center justify-center gap-1 rounded-3xl border border-white/15 bg-neutral-900/90 p-2 shadow-2xl backdrop-blur-xl">
                    {EMOJIS.map((emoji) => (
                        <button
                            key={emoji}
                            onClick={() => {
                                onSendEmoji(emoji);
                                setShowEmojiPanel(false);
                            }}
                            className="flex h-10 w-10 items-center justify-center rounded-full text-xl transition-all hover:bg-white/10 active:scale-125 md:h-12 md:w-12 md:text-2xl"
                        >
                            {emoji}
                        </button>
                    ))}
                </div>
            )}

            <div className="flex max-w-[96vw] items-center gap-1.5 overflow-x-auto rounded-full border border-white/10 bg-neutral-950/70 px-2 py-2 shadow-2xl backdrop-blur-xl md:gap-2.5 md:px-3">
                <ControlButton
                    onClick={onToggleAudio}
                    title={isMuted ? "Unmute" : "Mute"}
                    active={isMuted}
                >
                    {isMuted ? <MicOff size={20} /> : <Mic size={20} />}
                </ControlButton>

                <ControlButton
                    onClick={onToggleVideo}
                    title={isVideoOff ? "Turn camera on" : "Turn camera off"}
                    active={isVideoOff}
                >
                    {isVideoOff ? <VideoOff size={20} /> : <Video size={20} />}
                </ControlButton>

                {!isMobile && (
                    <ControlButton
                        onClick={onToggleScreenShare}
                        title={isScreenSharing ? "Stop sharing" : "Share your screen"}
                        active={isScreenSharing}
                    >
                        {isScreenSharing ? (
                            <ScreenShareOff size={20} />
                        ) : (
                            <ScreenShare size={20} />
                        )}
                    </ControlButton>
                )}

                {isMobile && (
                    <ControlButton
                        onClick={onSwitchCamera}
                        title="Switch camera"
                    >
                        <SwitchCamera
                            size={20}
                            className={isSwitchingCamera ? "animate-spin" : ""}
                        />
                    </ControlButton>
                )}

                <ControlButton
                    onClick={() => setShowEmojiPanel((prev) => !prev)}
                    title="Send a reaction"
                    active={showEmojiPanel}
                >
                    <Smile size={20} />
                </ControlButton>

                <ControlButton
                    onClick={onToggleChat}
                    title="Chat"
                    active={showChat}
                    badge={showChat ? 0 : unreadCount}
                >
                    <MessageSquare size={20} />
                </ControlButton>

                <ControlButton
                    onClick={onToggleParticipants}
                    title="People in this call"
                    active={showParticipants}
                    badge={participantCount}
                >
                    <Users size={20} />
                </ControlButton>

                <ControlButton onClick={onCopyInviteLink} title="Copy invite link">
                    <Link2 size={20} />
                </ControlButton>

                <ControlButton onClick={onLeave} title="Leave call" danger>
                    <PhoneOff size={22} fill="currentColor" />
                </ControlButton>
            </div>
        </div>
    );
};

export default CallControls;
