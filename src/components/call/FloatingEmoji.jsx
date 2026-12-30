import React, { useEffect } from "react";

// A reaction that floats up the screen and removes itself. The horizontal
// start point is derived from the emoji's id so renders stay predictable.
const FloatingEmoji = ({ emoji, onComplete }) => {
    const { id, emoji: character } = emoji;
    const left = 40 + (Math.floor(id) % 20);

    useEffect(() => {
        const timer = setTimeout(() => onComplete(id), 2500);
        return () => clearTimeout(timer);
    }, [id, onComplete]);

    return (
        <div
            className="animate-emoji-simple pointer-events-none fixed bottom-32 z-[100] select-none text-6xl"
            style={{ left: `${left}%` }}
        >
            <span className="block drop-shadow-[0_10px_20px_rgba(0,0,0,0.5)]">
                {character}
            </span>
        </div>
    );
};

export default FloatingEmoji;
