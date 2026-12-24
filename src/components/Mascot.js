import React from 'react';
import Pangolin from './pangolin/Pangolin';

/**
 * The character, by what the moment needs: Tally the pangolin, which wears its own
 * armour and in a tight month curls up round the money.
 *
 * It appears where a person needs steadying or a nudge: beside the number on
 * Home, on empty screens, in a tight month, at a win, after a failed load. Never
 * beside routine numbers. PNG, not WebP: iOS cannot decode WebP here without
 * another image library.
 */
const MOODS = { safe: 'safe', hello: 'safe', proud: 'safe', caution: 'caution', steady: 'steady', jar: 'saving', categories: 'balancing' };

export default function Mascot({ name = 'hello', height = 120, ...rest }) {
  // Keyed, so a change of mood arrives instead of switching under the reader.
  const mood = MOODS[name];
  return <Pangolin key={mood || name} mood={mood || 'holding'} thing={mood ? undefined : name} height={height} {...rest} />;
}
