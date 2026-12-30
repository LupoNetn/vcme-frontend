import React from "react";
import { Mic, MicOff, MonitorUp, Users, Video, VideoOff, X } from "lucide-react";
import { initialsOf } from "./initials";

// Who is in the call, with host/mute/camera/screen-share indicators.
const ParticipantsPanel = ({ participants, maxParticipants, onClose }) => (
    <div className="flex h-full flex-col bg-neutral-950">
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
            <div className="flex items-center gap-2">
                <Users size={16} className="text-emerald-400" />
                <span className="text-sm font-semibold text-white">People</span>
                <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] font-medium text-neutral-300">
                    {participants.length} of {maxParticipants}
                </span>
            </div>
            <button
                onClick={onClose}
                title="Close people panel"
                className="rounded-lg p-1.5 text-neutral-400 transition-all hover:bg-white/10 hover:text-white"
            >
                <X size={16} />
            </button>
        </div>

        <div className="flex-1 space-y-1 overflow-y-auto px-2 py-2">
            {participants.map((participant) => (
                <div
                    key={participant.id}
                    className="flex items-center gap-3 rounded-xl px-2 py-2 hover:bg-white/5"
                >
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-white/10 bg-neutral-800 text-xs font-semibold text-neutral-200">
                        {initialsOf(participant.name)}
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-white">
                            {participant.name || "Guest"}
                            {participant.isLocal ? " (You)" : ""}
                        </p>
                        {participant.is_host && (
                            <p className="text-[11px] font-medium text-emerald-400">Host</p>
                        )}
                    </div>
                    <div className="flex shrink-0 items-center gap-2 text-neutral-400">
                        {participant.is_screen_sharing && (
                            <span title="Sharing their screen" className="text-emerald-400">
                                <MonitorUp size={15} />
                            </span>
                        )}
                        <span title={participant.is_muted ? "Muted" : "Mic on"}>
                            {participant.is_muted ? (
                                <MicOff size={15} className="text-red-400" />
                            ) : (
                                <Mic size={15} />
                            )}
                        </span>
                        <span title={participant.is_video_off ? "Camera off" : "Camera on"}>
                            {participant.is_video_off ? (
                                <VideoOff size={15} className="text-red-400" />
                            ) : (
                                <Video size={15} />
                            )}
                        </span>
                    </div>
                </div>
            ))}
        </div>

        <p className="border-t border-white/10 px-4 py-3 text-center text-[11px] text-neutral-500">
            Calls hold up to {maxParticipants} people, host included.
        </p>
    </div>
);

export default ParticipantsPanel;
