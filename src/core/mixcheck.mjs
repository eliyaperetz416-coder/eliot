// OUR DESIGN (1.1.2027): an update must never leave a phone half old and half new (seen once on an iPhone: old workout screen
// code with new texts and styles). The code and the style file each carry the build they came from.
/** True when both builds are known and they differ. */
export const isMixed = (code, style) => !!code && !!style && code !== 'dev' && style !== 'dev' && code !== style;
