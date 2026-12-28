import { fitName } from "./paint/faceLayout";
import { NAME_BOX, NAME_LINES } from "./paint/faces";

/** Average width of a letter of the font, as a share of its size. The real app measures each name. */
const LETTER = 0.58;

/** The lines and the size of a name under the picture of a card. */
export const fitOnCard = (name: string) =>
  fitName(name, { ...NAME_BOX, ...NAME_LINES, measure: (text) => text.length * LETTER });

/** 264 pixels of the face are at least 62 on a phone 390 wide, so this becomes 9. */
export const READABLE_SIZE = 39;
