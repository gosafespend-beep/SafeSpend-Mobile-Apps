import { useWindowDimensions } from 'react-native';

/**
 * True when the phone's text is set so large that a name and an amount no
 * longer fit side by side. Lists then put the amount under the name, or the
 * name breaks in the middle of a word.
 */
export const useBigText = () => (useWindowDimensions().fontScale || 1) >= 1.3;
