import React from "react";
import VideoTile from "./VideoTile";

// Lays out 1-8 tiles. Normally an even grid; when someone is pinned or
// sharing their screen, that tile takes the spotlight and everyone else
// moves to a filmstrip along the side (along the bottom on phones).

const gridClassFor = (count) => {
    if (count <= 1) return "grid-cols-1";
    if (count === 2) return "grid-cols-1 sm:grid-cols-2";
    if (count <= 4) return "grid-cols-2";
    if (count <= 6) return "grid-cols-2 lg:grid-cols-3";
    return "grid-cols-2 lg:grid-cols-4";
};

const ParticipantGrid = ({ tiles, pinnedId, onPin }) => {
    const spotlight =
        tiles.find((tile) => tile.id === pinnedId) ||
        tiles.find((tile) => tile.isScreenSharing) ||
        null;
    const showSpotlight = spotlight && tiles.length > 1;

    const renderTile = (tile) => (
        <VideoTile
            {...tile}
            isPinned={tile.id === pinnedId}
            onPin={() => onPin(tile.id === pinnedId ? null : tile.id)}
        />
    );

    if (showSpotlight) {
        const filmstrip = tiles.filter((tile) => tile.id !== spotlight.id);
        return (
            <div className="flex h-full min-h-0 flex-col gap-3 md:flex-row">
                <div className="min-h-0 flex-1">{renderTile(spotlight)}</div>
                <div className="flex shrink-0 gap-3 overflow-x-auto md:w-44 md:flex-col md:overflow-x-hidden md:overflow-y-auto lg:w-52">
                    {filmstrip.map((tile) => (
                        <div
                            key={tile.id}
                            className="aspect-video w-36 shrink-0 md:w-full"
                        >
                            {renderTile(tile)}
                        </div>
                    ))}
                </div>
            </div>
        );
    }

    return (
        <div
            className={`grid h-full min-h-0 auto-rows-fr gap-3 ${gridClassFor(tiles.length)}`}
        >
            {tiles.map((tile) => (
                <div key={tile.id} className="min-h-0">
                    {renderTile(tile)}
                </div>
            ))}
        </div>
    );
};

export default ParticipantGrid;
