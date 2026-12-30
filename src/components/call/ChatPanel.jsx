import React, { useEffect, useRef, useState } from "react";
import { MessageSquare, Send, X } from "lucide-react";

// sent_at comes from the server; show a clock time when it parses as a
// date, otherwise show it as sent.
const formatSentAt = (sentAt) => {
    if (!sentAt) return "";
    const date = new Date(sentAt);
    if (Number.isNaN(date.getTime())) return sentAt;
    return date.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
};

// In-call chat. Messages live only for the length of the call.
const ChatPanel = ({ messages, currentUserId, onSend, onClose }) => {
    const [input, setInput] = useState("");
    const endRef = useRef(null);
    const inputRef = useRef(null);

    useEffect(() => {
        endRef.current?.scrollIntoView({ behavior: "smooth" });
    }, [messages]);

    const sendMessage = () => {
        const text = input.trim();
        if (!text) return;
        onSend(text);
        setInput("");
        inputRef.current?.focus();
    };

    const handleKeyDown = (event) => {
        if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            sendMessage();
        }
    };

    return (
        <div className="flex h-full flex-col bg-neutral-950">
            <div className="flex items-center justify-between border-b border-white/10 px-4 py-3">
                <div className="flex items-center gap-2">
                    <MessageSquare size={16} className="text-emerald-400" />
                    <span className="text-sm font-semibold text-white">Chat</span>
                </div>
                <button
                    onClick={onClose}
                    title="Close chat"
                    className="rounded-lg p-1.5 text-neutral-400 transition-all hover:bg-white/10 hover:text-white"
                >
                    <X size={16} />
                </button>
            </div>

            <div className="flex-1 space-y-3 overflow-y-auto px-3 py-3">
                {messages.length === 0 ? (
                    <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                        <MessageSquare size={32} className="mb-3 text-neutral-600" />
                        <p className="text-sm text-neutral-400">No messages yet.</p>
                        <p className="mt-1 text-xs text-neutral-500">
                            Say hello — everyone in the call will see it.
                        </p>
                    </div>
                ) : (
                    messages.map((msg) => {
                        const isMe = msg.sender_id === currentUserId;
                        return (
                            <div
                                key={msg.id}
                                className={`flex flex-col ${isMe ? "items-end" : "items-start"}`}
                            >
                                {!isMe && (
                                    <span className="mb-1 ml-1 text-[11px] text-neutral-500">
                                        {msg.sender_name}
                                    </span>
                                )}
                                <div
                                    className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-relaxed ${
                                        isMe
                                            ? "rounded-tr-sm bg-emerald-600 text-white"
                                            : "rounded-tl-sm bg-white/10 text-white"
                                    }`}
                                >
                                    {msg.message}
                                </div>
                                <span className="mx-1 mt-1 text-[10px] text-neutral-600">
                                    {formatSentAt(msg.sent_at)}
                                </span>
                            </div>
                        );
                    })
                )}
                <div ref={endRef} />
            </div>

            <div className="border-t border-white/10 px-3 py-3">
                <div className="flex items-end gap-2 rounded-2xl border border-white/10 bg-white/5 px-3 py-2">
                    <textarea
                        ref={inputRef}
                        value={input}
                        onChange={(event) => setInput(event.target.value)}
                        onKeyDown={handleKeyDown}
                        placeholder="Send a message..."
                        rows={1}
                        className="max-h-24 flex-1 resize-none bg-transparent text-sm leading-relaxed text-white outline-none placeholder:text-neutral-600"
                    />
                    <button
                        onClick={sendMessage}
                        disabled={!input.trim()}
                        title="Send"
                        className="shrink-0 rounded-xl p-1.5 text-emerald-400 transition-all hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-30"
                    >
                        <Send size={16} />
                    </button>
                </div>
                <p className="mt-2 text-center text-[10px] text-neutral-600">
                    Messages are not saved after the call ends.
                </p>
            </div>
        </div>
    );
};

export default ChatPanel;
