import React from 'react';
import Tally from './tally/Tally';
import Scene from './tally/Scene';

/**
 * Tally, the character, by what the moment needs.
 *
 * It appears where a person needs steadying or a nudge: beside the number on
 * Home, on empty screens, in a tight month, at a win, after a failed load. Never
 * beside routine numbers. The moods are the puppet; the rest are drawn scenes
 * where it holds something. PNG, not WebP: iOS cannot decode WebP here without
 * another image library.
 */
const MOODS = { safe: 'safe', hello: 'safe', proud: 'safe', caution: 'caution', steady: 'steady' };

export default function Mascot({ name = 'hello', height = 120, win, watch, ...rest }) {
  const mood = MOODS[name];
  // Keyed, so a change of mood arrives instead of switching under the reader.
  return mood
    ? <Tally key={mood} mood={mood} height={height} win={win} watch={watch} {...rest} />
    : <Scene key={name} name={name} height={height} {...rest} />;
}
