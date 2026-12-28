import blakeArt from "../assets/chibi/blake.png";
import cinderArt from "../assets/chibi/cinder.png";
import ozpinArt from "../assets/chibi/ozpin.png";
import rubyArt from "../assets/chibi/ruby.png";
import weissArt from "../assets/chibi/weiss.png";
import yangArt from "../assets/chibi/yang.png";

/**
 * Compressed 512x512 transparent RWBY Chibi character portraits for the built-in
 * 3x3 picture theme.
 */
export const RWBY_CHIBI_FACE_ART = {
  ruby: rubyArt,
  weiss: weissArt,
  blake: blakeArt,
  yang: yangArt,
  cinder: cinderArt,
  ozpin: ozpinArt,
} as const;
