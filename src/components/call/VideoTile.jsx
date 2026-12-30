import React, { useEffect, useRef } from "react";
import { MicOff, MonitorUp, Pin } from "lucide-react";
import { initialsOf } from "./initials";

// One person's tile in the grid: their video (or initials when the camera
// is off), name, host badge, and mute/screen-share indicators. Clicking
// pins the tile to the spotlight; clicking again unpins it.
const VideoTile = ({
    stream,
    name,
    isHost = false,
    isMuted = false,
    isVideoOff = false,
    isScreenSharing = false,
    isLocal = false,
    isSpeaking = false,
    isPinned = false,
    mirrored = false,
    onPin,
}) => {
    const videoRef = useRef(null);

    // No dependency array: the <video> element remounts when the camera
    // toggles, and the fresh element needs the stream attached again.
    useEffect(() => {
        if (videoRef.current && videoRef.current.srcObject !== stream) {
            videoRef.current.srcObject = stream || null;
        }
    });

    // A screen share shows even when the camera is off.
    const showVideo = Boolean(stream) && (isScreenSharing || !isVideoOff);
    const displayName = name || "Guest";

    return (
        <div
            onClick={onPin}
            title={isPinned ? "Click to unpin" : "Click to pin"}
            className={`relative h-full w-full min-h-0 overflow-hidden rounded-2xl border bg-neutral-900 cursor-pointer transition-shadow ${
                isSpeaking
                    ? "border-emerald-400 ring-2 ring-emerald-400/70"
                    : "border-white/10"
            }`}
        >
            {showVideo ? (
                <video
                    ref={videoRef}
                    autoPlay
                    playsInline
                    muted={isLocal}
                    className={`h-full w-full ${
                        isScreenSharing ? "object-contain bg-black" : "object-cover"
                    } ${mirrored ? "-scale-x-100" : ""}`}
                />
            ) : (
                <>
                    {/* Keep the element mounted so remote audio still plays
                        while their camera is off. */}
                    <video ref={videoRef} autoPlay playsInline muted={isLocal} className="hidden" />
                    <div className="flex h-full w-full items-center justify-center bg-neutral-900">
                        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-neutral-800 text-lg font-semibold text-neutral-200 border border-white/10">
                            {initialsOf(displayName)}
                        </div>
                    </div>
                </>
            )}

            {isPinned && (
                <div className="absolute right-2 top-2 rounded-full bg-black/60 p-1.5 text-white">
                    <Pin size={13} />
                </div>
            )}

            <div className="absolute bottom-2 left-2 flex max-w-[calc(100%-1rem)] items-center gap-1.5">
                <span className="flex items-center gap-1.5 truncate rounded-full bg-black/60 px-2.5 py-1 text-xs font-medium text-white backdrop-blur-sm">
                    <span className="truncate">
                        {displayName}
                        {isLocal ? " (You)" : ""}
                    </span>
                    {isHost && (
                        <span className="shrink-0 rounded-full bg-emerald-500/90 px-1.5 py-px text-[10px] font-semibold text-black">
                            Host
                        </span>
                    )}
                </span>
                {isMuted && (
                    <span
                        className="shrink-0 rounded-full bg-red-500/90 p-1.5 text-white"
                        title="Muted"
                    >
                        <MicOff size={12} />
                    </span>
                )}
                {isScreenSharing && (
                    <span className="flex shrink-0 items-center gap-1 rounded-full bg-black/60 px-2 py-1 text-[11px] font-medium text-white backdrop-blur-sm">
                        <MonitorUp size={12} />
                        Sharing screen
                    </span>
                )}
            </div>
        </div>
    );
};

export default VideoTile;
